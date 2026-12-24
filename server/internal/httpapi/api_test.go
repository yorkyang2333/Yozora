package httpapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/yorkyang2333/Yozora/server/internal/store"
)

type harness struct {
	t     *testing.T
	s     *Server
	web   *httptest.Server
	token string
}
type browser struct {
	*harness
	c    *http.Client
	csrf string
}

func start(t *testing.T, dir string) *harness {
	t.Helper()
	s, token, err := Open(dir, "")
	if err != nil {
		t.Fatal(err)
	}
	h := &harness{t, s, httptest.NewServer(s), token}
	t.Cleanup(func() {
		if h.web != nil {
			h.close()
		}
	})
	return h
}
func (h *harness) close() {
	h.web.Close()
	h.web = nil
	if err := h.s.Close(); err != nil {
		h.t.Error(err)
	}
}
func (h *harness) browser() *browser {
	jar, _ := cookiejar.New(nil)
	return &browser{h, &http.Client{Jar: jar}, ""}
}
func (b *browser) call(method, path string, body any, want int, headers ...string) object {
	b.t.Helper()
	payload, _ := json.Marshal(body)
	res := b.raw(method, path, "application/json", payload, want, headers...)
	defer res.Body.Close()
	data := object{}
	if want != 204 {
		if err := json.NewDecoder(res.Body).Decode(&data); err != nil {
			b.t.Fatal(err)
		}
	}
	if csrf, ok := data["csrf"].(string); ok {
		b.csrf = csrf
	}
	return data
}
func (b *browser) raw(method, path, content string, payload []byte, want int, headers ...string) *http.Response {
	b.t.Helper()
	req, _ := http.NewRequest(method, b.web.URL+"/api/v1"+path, bytes.NewReader(payload))
	req.Header.Set("Origin", b.web.URL)
	req.Header.Set("Idempotency-Key", store.ID())
	req.Header.Set("Content-Type", content)
	req.Header.Set("X-CSRF-Token", b.csrf)
	for i := 0; i < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	res, err := b.c.Do(req)
	if err != nil {
		b.t.Fatal(err)
	}
	if res.StatusCode != want {
		p, _ := io.ReadAll(res.Body)
		res.Body.Close()
		b.t.Fatalf("%s %s want %d received %d %s", method, path, want, res.StatusCode, p)
	}
	if res.Header.Get("Cache-Control") != "no-store" {
		b.t.Fatal("cacheable API response")
	}
	return res
}
func (h *harness) owner() *browser {
	b := h.browser()
	b.call("POST", "/admin/setup", object{"password": "test only secret", "token": h.token}, 200)
	return b
}
func TestInitializeAndRestart(t *testing.T) {
	dir := t.TempDir()
	first := start(t, dir)
	token := first.token
	first.close()
	h := start(t, dir)
	b := h.browser()
	b.call("POST", "/admin/setup", object{"password": "test only secret", "token": token}, 403)
	ts := b.call("GET", "/time", nil, 200)
	if ts["s1"].(float64) > ts["s2"].(float64) {
		t.Fatal(ts)
	}
	b.call("GET", "/admin/settings", nil, 401)
	b.call("POST", "/session", object{}, 403, "Origin", "https://other.test")
	b.call("POST", "/session", object{}, 400, "Idempotency-Key", "")
	b.call("POST", "/session", object{}, 200)
	b.call("GET", "/admin/settings", nil, 401)
	a := h.owner()
	b.call("POST", "/admin/setup", object{"password": "test only secret", "token": h.token}, 403)
	if _, err := store.RenewSetup(h.s.db); err != store.ErrInitialized {
		t.Fatal("setup should be locked")
	}
	a.call("PATCH", "/admin/settings", object{}, 403, "X-CSRF-Token", "")
	a.call("PATCH", "/admin/settings", object{"defaults": object{"scene": "invalid"}}, 422, "If-Match", "1")
	update := object{"defaults": object{"scene": "coast"}, "keywords": []string{"private filter"}}
	a.call("PATCH", "/admin/settings", update, 200, "If-Match", "1")
	a.call("PATCH", "/admin/settings", update, 409, "If-Match", "1")
	a.call("POST", "/admin/users", object{"username": "mod", "password": "moderation only", "role": "moderator"}, 201)
	b.call("POST", "/admin/login", object{"username": "mod", "password": "moderation only"}, 200)
	b.call("PATCH", "/admin/settings", update, 403, "If-Match", "2")
	a.call("POST", "/admin/logout", object{}, 204)
	a.call("GET", "/admin/settings", nil, 401)
	h.close()
	next := start(t, dir)
	if next.token != "" {
		t.Fatal("setup printed after initialization")
	}
	a = next.browser()
	bootstrap := a.call("GET", "/bootstrap", nil, 200)
	if strings.Contains(fmt.Sprint(bootstrap), "private filter") || bootstrap["defaults"].(map[string]any)["scene"] != "coast" {
		t.Fatal("invalid public defaults")
	}
	a.call("POST", "/admin/login", object{"password": "test only secret"}, 200)
	a.call("GET", "/admin/settings", nil, 200)
}
