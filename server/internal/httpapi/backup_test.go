package httpapi

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"mime/multipart"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/yorkyang2333/Yozora/server/internal/assets"
)

func (b *browser) upload(path, field, value string, content []byte, want int) object {
	b.t.Helper()
	var buf bytes.Buffer
	m := multipart.NewWriter(&buf)
	if err := m.WriteField(field, value); err != nil {
		b.t.Fatal(err)
	}
	file, err := m.CreateFormFile("file", "example")
	if err != nil {
		b.t.Fatal(err)
	}
	file.Write(content)
	m.Close()
	res := b.raw("POST", path, m.FormDataContentType(), buf.Bytes(), want)
	defer res.Body.Close()
	var data object
	if err = json.NewDecoder(res.Body).Decode(&data); err != nil {
		b.t.Fatal(err)
	}
	return data
}
func sample(t *testing.T, c color.Color) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 2, 3))
	img.Set(1, 1, c)
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}
func TestAssetAndRestore(t *testing.T) {
	dir := t.TempDir()
	h := start(t, dir)
	a := h.owner()
	v := h.visitor()
	a.upload("/admin/assets", "kind", "winter", []byte("<script>invalid</script>"), 422)
	a.upload("/admin/assets", "kind", "winter", sample(t, color.Black)[:42], 422)
	first := a.upload("/admin/assets", "kind", "winter", sample(t, color.White), 201)
	path := first["url"].(string)
	get := func(b *browser, status int) {
		t.Helper()
		res, err := b.c.Get(h.web.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != status {
			t.Fatalf("asset got %d expected %d", res.StatusCode, status)
		}
	}
	get(a, 200)
	get(v, 404)
	a.call("POST", "/admin/releases", object{"id": first["id"]}, 200)
	get(v, 200)
	second := a.upload("/admin/assets", "kind", "winter", sample(t, color.Black), 201)
	a.call("POST", "/admin/releases", object{"id": second["id"]}, 200)
	a.call("POST", "/admin/releases", object{"id": first["id"]}, 200)
	v.call("POST", "/posts", object{"kind": "wish", "body": "backup test"}, 201)
	res := a.raw("POST", "/admin/backups", "application/json", []byte("{}"), 200)
	data, err := io.ReadAll(res.Body)
	res.Body.Close()
	if err != nil {
		t.Fatal(err)
	}
	if len(data) == 0 || bytes.Contains(data, []byte(`"sessions"`)) || bytes.Contains(data, []byte(a.csrf)) || bytes.Contains(data, []byte(h.token)) {
		t.Fatal("expected a redacted archive")
	}
	a.call("POST", "/admin/releases", object{"kind": "winter"}, 200)
	v.call("POST", "/posts", object{"kind": "blessing", "body": "after backup"}, 201)
	tampered := bytes.Replace(data, []byte("backup test"), []byte("changed txt"), 1)
	a.upload("/admin/restore", "dryRun", "true", tampered, 422)
	preview := a.upload("/admin/restore", "dryRun", "true", data, 200)
	if preview["posts"] != float64(1) || preview["assets"] != float64(2) {
		t.Fatal("invalid preview")
	}
	a.call("POST", "/admin/restore", object{"confirmToken": "bad"}, 403)
	if st := a.call("GET", "/admin/settings", nil, 200); st["revision"] != float64(5) {
		t.Fatal("dry run modified live data")
	}
	a.call("POST", "/admin/restore", object{"confirmToken": preview["confirmToken"]}, 204)
	a.call("GET", "/admin/settings", nil, 401)
	v.call("POST", "/posts", object{"kind": "wish", "body": "expired"}, 401)
	a.call("POST", "/admin/login", object{"password": "test only secret"}, 200)
	restored := a.call("GET", "/admin/settings", nil, 200)
	if restored["revision"] != float64(4) || restored["assets"].(map[string]any)["winter"] != path {
		t.Fatal("lost settings")
	}
	if post := a.call("GET", "/posts?kind=blessing", nil, 200); post["total"] != float64(0) {
		t.Fatal("lost transactional restore")
	}
	if _, err = os.Stat(filepath.Join(dir, "before-restore.zip")); err != nil {
		t.Fatal(err)
	}
	corrupt := strings.TrimPrefix(second["url"].(string), "/uploads/")
	if err = os.WriteFile(assets.Path(dir, corrupt), []byte("corrupt"), 0600); err != nil {
		t.Fatal(err)
	}
	a.call("POST", "/admin/releases", object{"id": second["id"]}, 422)
	get(v, 200)
}
func TestArchiveRejectsTraversal(t *testing.T) {
	dir := t.TempDir()
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	f, _ := z.Create("uploads/../../bad")
	f.Write([]byte("bad"))
	z.Close()
	if _, err := unpack(buf.Bytes(), dir); err == nil {
		t.Fatal("archive traversal accepted")
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 0 {
		t.Fatal("invalid archive wrote files")
	}
}

func TestEphemeralVisitors(t *testing.T) {
	dir := t.TempDir()
	open := func() *harness {
		s, token, err := OpenWithMode(dir, "", true)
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
	h := open()
	owner, v := h.owner(), h.visitor()
	v.call("POST", "/posts", object{"kind": "wish", "body": "memory-only-wish"}, 201)
	if v.call("GET", "/posts?kind=wish", nil, 200)["total"] != float64(1) {
		t.Fatal("in-memory post unavailable")
	}
	var count int
	if err := h.s.db.QueryRow("SELECT (SELECT count(*) FROM posts)+(SELECT count(*) FROM sessions WHERE admin=0)").Scan(&count); err != nil || count != 0 {
		t.Fatal("guest records persisted")
	}
	res := owner.raw("POST", "/admin/backups", "application/json", []byte("{}"), 200)
	data, err := io.ReadAll(res.Body)
	res.Body.Close()
	if err != nil || bytes.Contains(data, []byte("memory-only-wish")) {
		t.Fatal("visitor leaked into backup")
	}
	report := owner.upload("/admin/restore", "dryRun", "true", data, 200)
	if report["posts"] != float64(0) {
		t.Fatal("unexpected archived posts")
	}
	owner.call("POST", "/admin/restore", object{"confirmToken": report["confirmToken"]}, 204)
	v.call("POST", "/posts", object{"kind": "wish", "body": "old session"}, 401)
	h.visitor().call("POST", "/posts", object{"kind": "wish", "body": "until restart"}, 201)
	h.close()
	next := open()
	if next.token != "" {
		t.Fatal("lost owner")
	}
	b := next.browser()
	b.call("POST", "/admin/login", object{"password": "test only secret"}, 200)
	if b.call("GET", "/posts?kind=wish", nil, 200)["total"] != float64(0) {
		t.Fatal("post survived restart")
	}
}
