// Package store owns a single SQLite writer and its transactional migrations.
package store

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"time"

	"github.com/yorkyang2333/Yozora/server/internal/config"
	_ "modernc.org/sqlite"
)

const Filename = "yozora.db"
const Version = 1

var ErrInitialized = errors.New("site already initialized")
var ErrConflict = errors.New("revision conflict")

//go:embed schema.sql
var schema string

func ID() string { return rand.Text() }
func Token() string {
	var p [32]byte
	_, _ = rand.Read(p[:])
	return base64.RawURLEncoding.EncodeToString(p[:])
}
func Digest(s string) string { sum := sha256.Sum256([]byte(s)); return hex.EncodeToString(sum[:]) }
func Now() int64             { return time.Now().UnixMilli() }
func Open(dir string) (*sql.DB, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	path, err := filepath.Abs(filepath.Join(dir, Filename))
	if err != nil {
		return nil, err
	}
	u := url.URL{Scheme: "file", Path: path}
	return openSQLite(u.String() + "?_pragma=journal_mode(WAL)")
}
func Volatile() (*sql.DB, error) {
	return openSQLite(":memory:?_pragma=temp_store(MEMORY)")
}
func openSQLite(dsn string) (*sql.DB, error) {
	db, err := sql.Open("sqlite", dsn+"&_pragma=busy_timeout(3000)&_pragma=foreign_keys(1)&_pragma=trusted_schema(0)&_pragma=secure_delete(1)&_txlock=immediate")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if err = migrate(db); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}
func migrate(db *sql.DB) error {
	var version int
	if err := db.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	if version == Version {
		return nil
	}
	if version != 0 {
		return fmt.Errorf("unsupported schema %d", version)
	}
	// v1 only initializes empty databases. Never adopt or overwrite an unknown schema.
	var objects int
	if err := db.QueryRow("SELECT count(*) FROM sqlite_schema").Scan(&objects); err != nil {
		return err
	}
	if objects > 0 {
		return errors.New("unrecognized database")
	}
	return Transaction(db, func(tx *sql.Tx) error {
		if _, err := tx.Exec(schema); err != nil {
			return err
		}
		if _, err := tx.Exec("INSERT INTO schema_migrations VALUES(?,?)", Version, Now()); err != nil {
			return err
		}
		s := config.Initial()
		if _, err := tx.Exec("INSERT INTO settings VALUES('site',?,?)", string(s.JSON()), s.Revision); err != nil {
			return err
		}
		return saveEvent(tx, s)
	})
}
func Transaction(db *sql.DB, fn func(*sql.Tx) error) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = fn(tx); err != nil {
		return err
	}
	return tx.Commit()
}
func Initialized(db *sql.DB) (bool, error) {
	var exists bool
	err := db.QueryRow("SELECT EXISTS(SELECT 1 FROM admins)").Scan(&exists)
	return exists, err
}
func RenewSetup(db *sql.DB) (string, error) {
	t := Token()
	result, err := db.Exec("INSERT OR REPLACE INTO setup SELECT 1,?,? WHERE NOT EXISTS(SELECT 1 FROM admins)", Digest(t), time.Now().Add(15*time.Minute).UnixMilli())
	if err != nil {
		return "", err
	}
	if n, _ := result.RowsAffected(); n != 1 {
		return "", ErrInitialized
	}
	return t, nil
}
func Read(db *sql.DB) (config.Settings, error) {
	var b []byte
	var s config.Settings
	if err := db.QueryRow("SELECT json FROM settings WHERE key='site'").Scan(&b); err != nil {
		return s, err
	}
	err := json.Unmarshal(b, &s)
	return s, err
}
func Write(tx *sql.Tx, s config.Settings) error {
	result, err := tx.Exec("UPDATE settings SET json=?,revision=? WHERE key='site' AND revision=?", string(s.JSON()), s.Revision, s.Revision-1)
	if err != nil {
		return err
	}
	if n, _ := result.RowsAffected(); n != 1 {
		return ErrConflict
	}
	return saveEvent(tx, s)
}
func saveEvent(tx *sql.Tx, s config.Settings) error {
	e := s.Event
	if _, err := tx.Exec("INSERT OR REPLACE INTO events VALUES(?,?,?,?,?)", e.ID, e.Mode, e.Zone, e.TargetMS, e.ScriptRev); err != nil {
		return err
	}
	if s.Script != nil {
		b, _ := json.Marshal(s.Script)
		_, err := tx.Exec("INSERT OR IGNORE INTO scripts VALUES(?,?,?)", s.Script.ID, e.ScriptRev, string(b))
		return err
	}
	return nil
}
func Audit(tx *sql.Tx, actor, action, object string) error {
	_, err := tx.Exec("INSERT INTO audit VALUES(?,?,?,?,?)", ID(), actor, action, object, Now())
	return err
}
