package httpapi

import (
	"crypto/rand"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/yorkyang2333/Yozora/server/internal/contracts"
	"github.com/yorkyang2333/Yozora/server/internal/store"
	"golang.org/x/crypto/argon2"
)

type session struct {
	ID, Hash, Role, Username, CSRF string
	Expires                        int64
}

func cookieName(admin bool) string {
	if admin {
		return "yozora_admin"
	}
	return "yozora_visitor"
}
func (q *request) setCookie(admin bool, t string, expiry time.Time) {
	http.SetCookie(q.w, &http.Cookie{Name: cookieName(admin), Value: t, Path: "/", Expires: expiry, HttpOnly: true, Secure: q.TLS != nil || strings.HasPrefix(q.s.base, "https://"), SameSite: http.SameSiteLaxMode})
}
func (s *Server) sessions(admin bool) *sql.DB {
	if admin {
		return s.db
	}
	return s.visitors
}
func (q *request) auth(admin bool) (session, error) {
	var a session
	c, err := q.Cookie(cookieName(admin))
	if err != nil || c.Value == "" {
		return a, unauthorized
	}
	a.Hash = store.Digest(c.Value)
	a.CSRF = store.Digest("csrf:" + c.Value)
	err = q.s.sessions(admin).QueryRow(`SELECT s.actor_id,s.expires_at,COALESCE(a.role,''),COALESCE(a.username,'') FROM sessions s LEFT JOIN admins a ON s.actor_id=a.id AND s.admin=1 WHERE s.id_hash=? AND s.admin=? AND s.expires_at>?`, a.Hash, admin, store.Now()).Scan(&a.ID, &a.Expires, &a.Role, &a.Username)
	if errors.Is(err, sql.ErrNoRows) || admin && a.Role == "" {
		return a, unauthorized
	}
	return a, err
}
func (q *request) issue(actor string, admin bool) error {
	ttl := 365 * 24 * time.Hour
	if admin {
		ttl = 12 * time.Hour
	}
	t := store.Token()
	expiry := time.Now().Add(ttl)
	_, err := q.s.sessions(admin).Exec("INSERT INTO sessions VALUES(?,?,?,?)", store.Digest(t), actor, expiry.UnixMilli(), admin)
	if err != nil {
		return err
	}
	q.setCookie(admin, t, expiry)
	q.AddCookie(&http.Cookie{Name: cookieName(admin), Value: t})
	return nil
}
func visitor(q *request) (any, error) {
	a, err := q.auth(false)
	if errors.Is(err, unauthorized) {
		if !q.allow("visitor:"+q.clientKey(), 1500) {
			return nil, limited
		}
		q.Header.Del("Cookie")
		if err = q.issue(store.ID(), false); err != nil {
			return nil, err
		}
		a, err = q.auth(false)
	}
	if err != nil {
		return nil, err
	}
	return contracts.VisitorSession{CSRF: a.CSRF, ExpiresAt: a.Expires, Alias: alias(a.ID)}, nil
}
func alias(actor string) string {
	n := (int(actor[0])*256+int(actor[1]))%900 + 100
	return fmt.Sprintf("观星者 %d", n)
}
func adminSession(q *request) (any, error) {
	initialized, err := store.Initialized(q.s.db)
	if err != nil {
		return nil, err
	}
	result := object{"initialized": initialized, "online": q.s.hub.Online(), "targetOnline": q.s.hub.TargetOnline(q.s.site.Load().Event.Key(time.Now(), ""))}
	a, err := q.auth(true)
	if err == nil {
		result["username"] = a.Username
		result["role"] = a.Role
		result["csrf"] = a.CSRF
		result["expiresAt"] = a.Expires
	}
	return result, nil
}

const passwordFormat = "$argon2id$v=19$m=65536,t=3,p=2$"

func passwordHash(password string) string {
	salt := make([]byte, 16)
	_, _ = rand.Read(salt)
	hash := argon2.IDKey([]byte(password), salt, 3, 64*1024, 2, 32)
	return passwordFormat + base64.RawStdEncoding.EncodeToString(salt) + "$" + base64.RawStdEncoding.EncodeToString(hash)
}
func credentialParts(hash string) (salt, digest []byte) {
	if !strings.HasPrefix(hash, passwordFormat) {
		return nil, nil
	}
	saltText, digestText, ok := strings.Cut(strings.TrimPrefix(hash, passwordFormat), "$")
	if !ok {
		return nil, nil
	}
	salt, e1 := base64.RawStdEncoding.DecodeString(saltText)
	digest, e2 := base64.RawStdEncoding.DecodeString(digestText)
	if e1 != nil || e2 != nil || len(salt) != 16 || len(digest) != 32 {
		return nil, nil
	}
	return salt, digest
}
func verify(hash, password string) bool {
	salt, digest := credentialParts(hash)
	if salt == nil {
		return false
	}
	return subtle.ConstantTimeCompare(argon2.IDKey([]byte(password), salt, 3, 64*1024, 2, 32), digest) == 1
}

type credentials struct{ Username, Password, Token, Role string }

func (q *request) credentials() (credentials, error) {
	var c credentials
	if err := q.decode(&c); err != nil {
		return c, err
	}
	c.Username = strings.TrimSpace(c.Username)
	if c.Username == "" {
		c.Username = "admin"
	}
	if utf8.RuneCountInString(c.Username) > 32 || strings.ContainsAny(c.Username, "\n\r\t\x00") {
		return c, invalid("username")
	}
	if utf8.RuneCountInString(c.Password) < 10 || utf8.RuneCountInString(c.Password) > 128 {
		return c, invalid("password")
	}
	return c, nil
}
func adminLogin(q *request) (any, error) {
	if !q.allow("login:"+q.clientKey(), 10) {
		return nil, limited
	}
	c, err := q.credentials()
	if err != nil {
		return nil, err
	}
	var actor string
	if strings.HasSuffix(q.URL.Path, "/setup") {
		actor = store.ID()
		err = store.Transaction(q.s.db, func(tx *sql.Tx) error {
			result, err := tx.Exec("DELETE FROM setup WHERE digest=? AND expires_at>? AND NOT EXISTS(SELECT 1 FROM admins)", store.Digest(c.Token), store.Now())
			if err != nil {
				return err
			}
			if n, _ := result.RowsAffected(); n != 1 {
				return failure{403, "token"}
			}
			if _, err := tx.Exec("INSERT INTO admins VALUES(?,?,?,?)", actor, c.Username, "owner", passwordHash(c.Password)); err != nil {
				return err
			}
			return store.Audit(tx, actor, "setup", actor)
		})
		if err != nil {
			return nil, err
		}
	} else {
		var hash string
		err = q.s.db.QueryRow("SELECT id,credential_hash FROM admins WHERE username=?", c.Username).Scan(&actor, &hash)
		if errors.Is(err, sql.ErrNoRows) {
			_ = passwordHash(c.Password)
			return nil, unauthorized
		}
		if err != nil {
			return nil, err
		}
		if !verify(hash, c.Password) {
			return nil, unauthorized
		}
	}
	q.Header.Del("Cookie")
	if err = q.issue(actor, true); err != nil {
		return nil, err
	}
	return adminSession(q)
}
func logout(q *request) (any, error) {
	if _, err := q.s.db.Exec("DELETE FROM sessions WHERE id_hash=?", q.actor.Hash); err != nil {
		return nil, err
	}
	q.setCookie(true, "", time.Unix(1, 0))
	q.status = 204
	return nil, nil
}
func listUsers(q *request) (any, error) {
	rows, err := q.s.db.Query("SELECT username,role FROM admins ORDER BY username")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	users := []object{}
	for rows.Next() {
		var name, role string
		if err := rows.Scan(&name, &role); err != nil {
			return nil, err
		}
		users = append(users, object{"username": name, "role": role})
	}
	return object{"items": users}, rows.Err()
}
func addUser(q *request) (any, error) {
	c, err := q.credentials()
	if err != nil {
		return nil, err
	}
	if c.Role != "moderator" && c.Role != "director" {
		return nil, invalid("role")
	}
	actor := store.ID()
	err = store.Transaction(q.s.db, func(tx *sql.Tx) error {
		result, err := tx.Exec("INSERT OR IGNORE INTO admins VALUES(?,?,?,?)", actor, c.Username, c.Role, passwordHash(c.Password))
		if err != nil {
			return err
		}
		if n, _ := result.RowsAffected(); n == 0 {
			return conflict
		}
		return store.Audit(tx, q.actor.ID, "user.create", actor)
	})
	q.status = 201
	return object{"role": c.Role, "username": c.Username}, err
}
