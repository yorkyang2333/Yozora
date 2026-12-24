package httpapi

import (
	"fmt"
	"image/color"
	"io"
	"os"
	"strings"
	"testing"

	"github.com/yorkyang2333/Yozora/server/internal/assets"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

func TestAtomicRelease(t *testing.T) {
	dir := t.TempDir()
	h := start(t, dir)
	owner := h.owner()
	upload := func(kind string, c color.Color) object {
		return owner.upload("/admin/assets", "kind", kind, sample(t, c), 201)
	}
	a, b := upload("winter", color.White), upload("coast", color.Black)
	ref := func(a object, dependencies ...any) object {
		entry := object{"id": a["id"], "kind": a["kind"], "sha256": a["digest"]}
		if len(dependencies) > 0 {
			entry["dependsOn"] = dependencies
		}
		return entry
	}
	group := func(base int, entries ...object) object {
		return object{"manifest": object{"items": entries, "baseAssetRev": base}}
	}
	post := func(data object, code int) object {
		t.Helper()
		return owner.call("POST", "/admin/releases", data, code)
	}
	catalog := func() object { return owner.call("GET", "/admin/assets", nil, 200) }
	initial := fmt.Sprint(catalog())
	badHash := ref(b)
	badHash["sha256"] = strings.Repeat("0", 64)
	badKind := ref(b)
	badKind["kind"] = "unknown"
	wrongKind := ref(b)
	wrongKind["kind"] = "winter-mobile"
	badID := ref(b)
	badID["id"] = "../../other"
	extraURL := ref(b)
	extraURL["src"] = "https://example.invalid/data"
	post(group(1, ref(a), extraURL), 400)
	for _, bad := range []object{
		group(1), group(1, ref(a), ref(a)), group(1, ref(a), badHash), group(1, ref(a), badKind),
		group(1, ref(a), wrongKind), group(1, ref(a), badID),
		group(1, ref(a, b["id"])), group(1, ref(a, b["id"]), ref(b, a["id"])),
		group(1, ref(a), ref(b, a["id"], a["id"])),
		{"id": a["id"], "manifest": object{"items": []object{ref(a)}}},
		{"rollbackTo": 50},
	} {
		post(bad, 422)
		if fmt.Sprint(catalog()) != initial {
			t.Fatal("failed validation changed active assets")
		}
	}
	post(group(2, ref(a), ref(b)), 409)
	data := group(1, ref(b, a["id"]), ref(a))
	// Force failure after the row updates. SQLite must restore the previous
	// state and history, and the in-memory active revision must not advance.
	if _, err := h.s.db.Exec("CREATE TRIGGER fail_audit BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT,'injected'); END"); err != nil {
		t.Fatal(err)
	}
	post(data, 503)
	if _, err := h.s.db.Exec("DROP TRIGGER fail_audit"); err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(catalog()) != initial {
		t.Fatal("failed write leaked partial state")
	}
	v2 := post(data, 200)
	if v2["assetRev"] != float64(2) || v2["revision"] != float64(2) || len(v2["assets"].(map[string]any)) != 2 {
		t.Fatal("expected both kinds in one revision")
	}
	if fmt.Sprint(catalog()["history"]) != "[1]" {
		t.Fatal("missing builtin revision")
	}
	post(data, 409)
	post(object{"kind": "winter"}, 422)
	v3 := post(object{"rollbackTo": 1}, 200)
	if v3["assets"] != nil || v3["assetRev"] != float64(3) {
		t.Fatal("failed builtin rollback")
	}
	if fmt.Sprint(catalog()["history"]) != "[2 1]" {
		t.Fatal("failed to retain revision 2")
	}
	// Missing or corrupt blobs in a historical group must not reactivate it.
	path := assets.Path(dir, strings.TrimPrefix(b["url"].(string), "/uploads/"))
	if err := os.WriteFile(path, []byte("broken"), 0600); err != nil {
		t.Fatal(err)
	}
	post(object{"rollbackTo": 2}, 422)
	if got := catalog(); got["assetRev"] != float64(3) {
		t.Fatal("corrupt resource advanced the pointer")
	}
	if err := os.WriteFile(path, sample(t, color.Black), 0600); err != nil {
		t.Fatal(err)
	}
	res := owner.raw("POST", "/admin/backups", "application/json", []byte("{}"), 200)
	zip, err := io.ReadAll(res.Body)
	res.Body.Close()
	if err != nil {
		t.Fatal(err)
	}
	h.close()
	h = start(t, dir)
	owner = h.browser()
	owner.call("POST", "/admin/login", object{"password": "test only secret"}, 200)
	if got := post(object{"rollbackTo": 2}, 200); fmt.Sprint(got["assets"]) != fmt.Sprint(v2["assets"]) {
		t.Fatal("history lost on restart")
	}
	report := owner.upload("/admin/restore", "dryRun", "true", zip, 200)
	owner.call("POST", "/admin/restore", object{"confirmToken": report["confirmToken"]}, 204)
	owner.call("POST", "/admin/login", object{"password": "test only secret"}, 200)
	if got := post(object{"rollbackTo": 2}, 200); fmt.Sprint(got["assets"]) != fmt.Sprint(v2["assets"]) {
		t.Fatal("history lost on restore")
	}
	owner.call("PATCH", "/admin/settings", object{"event": object{"name": "locked", "mode": "fixed", "targetMs": store.Now() + 30000}}, 200, "If-Match", "4")
	post(object{"rollbackTo": 1}, 409)
	post(group(4, ref(a), ref(b)), 409)
	if catalog()["assetRev"] != float64(4) {
		t.Fatal("show lock bypassed")
	}
}
