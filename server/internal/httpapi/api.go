// Package httpapi serves the embedded SPA and the same-origin v1 API.
package httpapi

import (
	"bytes"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"embed"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/url"
	"path"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/yorkyang2333/Yozora/server/internal/config"
	"github.com/yorkyang2333/Yozora/server/internal/realtime"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

//go:embed all:dist*
var web embed.FS

type object = map[string]any
type Server struct {
	http.Handler
	dir, base string
	db        *sql.DB
	site      atomic.Pointer[config.Settings]
	gate      sync.RWMutex
	writes    sync.Mutex
	cache     map[string]cached
	rates     map[string]rate
	salt      string
	stop      chan struct{}
	done      chan struct{}
	pending   *pendingRestore
	hub       *realtime.Hub
	notify    func(string, any)
}
type request struct {
	*http.Request
	s      *Server
	w      http.ResponseWriter
	actor  session
	status int
}
type endpoint func(*request) (any, error)
type failure struct {
	status int
	code   string
}

func (e failure) Error() string { return e.code }
func invalid(code string) error { return failure{422, code} }

var (
	bad          = failure{400, "invalid"}
	forbidden    = failure{403, "forbidden"}
	unauthorized = failure{401, "unauthorized"}
	conflict     = failure{409, "conflict"}
	missing      = failure{404, "not_found"}
	tooLarge     = failure{413, "too_large"}
	limited      = failure{429, "rate_limited"}
)

type cached struct {
	hash   [32]byte
	status int
	result any
	until  int64
}
type rate struct {
	count int
	until int64
}

func Open(dir, base string) (*Server, string, error) {
	base = strings.TrimSuffix(base, "/")
	if base != "" {
		u, err := url.Parse(base)
		if err != nil || u.Host == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || (u.Scheme != "https" && u.Scheme != "http") {
			return nil, "", errors.New("invalid YOZORA_BASE_URL")
		}
	}
	db, err := store.Open(dir)
	if err != nil {
		return nil, "", err
	}
	settings, err := store.Read(db)
	if err != nil || settings.Validate() != "" {
		db.Close()
		return nil, "", errors.New("invalid saved settings")
	}
	t, err := store.RenewSetup(db)
	if err != nil && !errors.Is(err, store.ErrInitialized) {
		db.Close()
		return nil, "", err
	}
	s := &Server{dir: dir, base: base, db: db, cache: make(map[string]cached), rates: make(map[string]rate), salt: store.Token(), stop: make(chan struct{}), done: make(chan struct{})}
	s.site.Store(&settings)
	s.hub = realtime.New(func() config.Settings { return *s.site.Load() })
	s.notify = s.hub.Global
	go s.hub.Run(s.stop)
	r := chi.NewRouter()
	r.Use(headers)
	r.Get("/healthz", func(w http.ResponseWriter, r *http.Request) { reply(w, 200, object{"ok": true}) })
	r.Get("/readyz", s.ready)
	r.Route("/api/v1", s.routes)
	r.Get("/uploads/{file}", s.serveAsset)
	r.Get("/*", serveWeb)
	s.Handler = r
	go s.clean()
	return s, t, nil
}
func (s *Server) Close() error {
	close(s.stop)
	<-s.done
	s.gate.Lock()
	defer s.gate.Unlock()
	s.discardRestore()
	return s.db.Close()
}
func (s *Server) clean() {
	defer close(s.done)
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-s.stop:
			return
		case t := <-ticker.C:
			s.gate.RLock()
			s.writes.Lock()
			if s.pending != nil && s.pending.until <= t.UnixMilli() {
				s.discardRestore()
			}
			for k, v := range s.cache {
				if v.until <= t.UnixMilli() {
					delete(s.cache, k)
				}
			}
			for k, v := range s.rates {
				if v.until <= t.UnixMilli() {
					delete(s.rates, k)
				}
			}
			_, _ = s.db.Exec("DELETE FROM sessions WHERE expires_at<=?", t.UnixMilli())
			_, _ = s.db.Exec("DELETE FROM posts WHERE expires_at<=?", t.UnixMilli())
			s.writes.Unlock()
			s.gate.RUnlock()
		}
	}
}
func headers(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("Content-Security-Policy", "frame-ancestors 'self'; object-src 'none'; base-uri 'self'")
		next.ServeHTTP(w, r)
	})
}
func (s *Server) ready(w http.ResponseWriter, r *http.Request) {
	s.gate.RLock()
	defer s.gate.RUnlock()
	var v int
	_, err := fs.Stat(web, "dist/index.html")
	if err != nil || s.db.QueryRowContext(r.Context(), "SELECT MAX(version) FROM schema_migrations").Scan(&v) != nil || v != store.Version {
		reply(w, 503, object{"ok": false})
		return
	}
	reply(w, 200, object{"ok": true})
}
func serveWeb(w http.ResponseWriter, r *http.Request) {
	p := path.Clean(r.URL.Path)
	if p == "/api" || strings.HasPrefix(p, "/api/") || strings.HasPrefix(p, "/uploads/") {
		http.NotFound(w, r)
		return
	}
	if p == "/" || path.Ext(p) == "" {
		p = "/index.html"
	}
	f, err := web.Open("dist" + p)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	if strings.HasPrefix(p, "/assets/") {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	}
	http.ServeContent(w, r, p, time.Time{}, f.(io.ReadSeeker))
}
func (s *Server) routes(r chi.Router) {
	r.NotFound(func(w http.ResponseWriter, r *http.Request) { reject(w, missing) })
	r.Get("/time", func(w http.ResponseWriter, r *http.Request) {
		s1 := store.Now()
		reply(w, 200, object{"s1": s1, "s2": store.Now()})
	})
	r.Get("/bootstrap", func(w http.ResponseWriter, r *http.Request) {
		reply(w, 200, struct {
			config.Settings
			Scenes  []string `json:"scenes"`
			ShowURL string   `json:"showUrl"`
			BaseURL string   `json:"baseUrl"`
		}{s.site.Load().Public(), []string{"winter", "coast"}, "/api/v1/show", s.base})
	})
	r.Get("/show", func(w http.ResponseWriter, r *http.Request) { reply(w, 200, s.site.Load().Script) })
	r.Get("/ws", s.live)
	r.Post("/admin/cues", s.handle("owner director", sendCue))
	r.Get("/posts", s.handle("open", posts))
	r.Post("/posts", s.handle("visitor", createPost))
	r.Delete("/posts/{id}", s.handle("author", deletePost))
	r.Put("/posts/{id}/like", s.handle("visitor", like))
	r.Delete("/posts/{id}/like", s.handle("visitor", like))
	r.Post("/posts/{id}/reports", s.handle("visitor", report))
	r.Get("/admin/queue", s.handle("owner moderator", queue))
	r.Get("/admin/posts", s.handle("admin", posts))
	r.Post("/admin/posts/{id}/decision", s.handle("owner moderator", decision))
	r.Post("/session", s.handle("open", visitor))
	r.Get("/admin/session", s.handle("open", adminSession))
	r.Post("/admin/setup", s.handle("open", adminLogin))
	r.Post("/admin/login", s.handle("open", adminLogin))
	r.Post("/admin/logout", s.handle("admin", logout))
	r.Get("/admin/settings", s.handle("admin", getSettings))
	r.Patch("/admin/settings", s.handle("owner director", patchSettings))
	r.Post("/admin/backups", s.handle("owner", backup))
	r.Post("/admin/restore", s.handle("owner", restore))
	r.Get("/admin/assets", s.handle("owner director", listAssets))
	r.Post("/admin/assets", s.handle("owner director", uploadAsset))
	r.Post("/admin/releases", s.handle("owner", release))
	r.Get("/admin/users", s.handle("owner", listUsers))
	r.Post("/admin/users", s.handle("owner", addUser))
}

func reply(w http.ResponseWriter, status int, data any) {
	if status == 204 {
		w.WriteHeader(status)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}
func reject(w http.ResponseWriter, err error) {
	e := failure{503, "unavailable"}
	switch {
	case errors.Is(err, store.ErrConflict):
		e = conflict
	case errors.Is(err, sql.ErrNoRows):
		e = missing
	case errors.As(err, &e):
	default:
		log.Printf("request failed (%T)", err)
	}
	data := object{"code": e.code, "messageKey": "error." + e.code, "requestId": store.ID()}
	if e.status == 429 {
		w.Header().Set("Retry-After", "60")
		data["retryAfterMs"] = 60000
	}
	reply(w, e.status, data)
}
func (q *request) decode(dst any) error {
	d := json.NewDecoder(q.Body)
	d.DisallowUnknownFields()
	if d.Decode(dst) != nil || d.Decode(new(any)) != io.EOF {
		return bad
	}
	return nil
}
func (q *request) allow(key string, maxCount int) bool {
	now := store.Now()
	b := q.s.rates[key]
	if b.until <= now {
		b = rate{until: now + 60000}
	}
	if b.count >= maxCount || len(q.s.rates) > 100000 {
		return false
	}
	b.count++
	q.s.rates[key] = b
	return true
}
func (q *request) clientKey() string {
	host, _, _ := net.SplitHostPort(q.RemoteAddr)
	return store.Digest(q.s.salt + time.Now().UTC().Format("2006010215") + host)
}
func (s *Server) origin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return r.Header.Get("Sec-Fetch-Site") == ""
	}
	if s.base != "" {
		return origin == s.base
	}
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	return strings.EqualFold(origin, scheme+"://"+r.Host)
}
func (s *Server) handle(role string, fn endpoint) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v1/admin/restore" {
			s.gate.Lock()
			defer s.gate.Unlock()
		} else {
			s.gate.RLock()
			defer s.gate.RUnlock()
		}
		q := &request{Request: r, s: s, w: w, status: 200}
		write := r.Method != "GET"
		if write && !s.origin(r) {
			reject(w, forbidden)
			return
		}
		if role != "open" {
			actor, err := q.auth(role != "visitor" && role != "author")
			if role == "author" && (err != nil || actor.CSRF != r.Header.Get("X-CSRF-Token")) {
				actor, err = q.auth(true)
			}
			if err != nil {
				reject(w, err)
				return
			}
			if role != "author" && role != "visitor" && role != "admin" && !strings.Contains(" "+role+" ", " "+actor.Role+" ") {
				reject(w, forbidden)
				return
			}
			if write && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-CSRF-Token")), []byte(actor.CSRF)) != 1 {
				reject(w, forbidden)
				return
			}
			q.actor = actor
		}
		var key string
		var digest [32]byte
		if write {
			k := r.Header.Get("Idempotency-Key")
			if len(k) > 128 || strings.TrimSpace(k) == "" {
				reject(w, bad)
				return
			}
			var limit int64 = 128 << 10
			switch r.URL.Path {
			case "/api/v1/admin/assets":
				limit = 21 << 20
			case "/api/v1/admin/restore":
				limit = 130 << 20
			}
			b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
			if err != nil {
				reject(w, tooLarge)
				return
			}
			r.Body = io.NopCloser(bytes.NewReader(b))
			digest = sha256.Sum256(b)
			s.writes.Lock()
			defer s.writes.Unlock()
			if role != "open" {
				key = q.actor.Hash + "|" + r.Method + "|" + r.URL.Path + "|" + k
				if hit, ok := s.cache[key]; ok && hit.until > store.Now() {
					if hit.hash != digest {
						reject(w, conflict)
					} else {
						reply(w, hit.status, hit.result)
					}
					return
				}
			}
		}
		data, err := fn(q)
		if err != nil {
			reject(w, err)
			return
		}
		if q.status == 0 {
			return
		}
		if key != "" && len(s.cache) < 10000 {
			s.cache[key] = cached{digest, q.status, data, store.Now() + 5*60000}
		}
		reply(w, q.status, data)
	}
}
