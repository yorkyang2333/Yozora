package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"github.com/yorkyang2333/Yozora/server/internal/config"
	"github.com/yorkyang2333/Yozora/server/internal/realtime"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

func (h *harness) visitor() *browser {
	b := h.browser()
	b.call("POST", "/session", object{}, 200)
	return b
}
func (b *browser) dial(zone string) *websocket.Conn {
	b.t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(b.web.URL, "http")+"/api/v1/ws", &websocket.DialOptions{HTTPClient: b.c, HTTPHeader: http.Header{"Origin": []string{b.web.URL}}})
	if err != nil {
		b.t.Fatal(err)
	}
	b.t.Cleanup(func() { conn.CloseNow() })
	if err := wsjson.Write(ctx, conn, object{"v": 1, "type": "hello", "eventKey": config.Initial().Event.Key(time.Now(), zone), "zone": zone, "lastSeq": 0}); err != nil {
		b.t.Fatal(err)
	}
	return conn
}
func receive(t *testing.T, c *websocket.Conn, kind string) realtime.Frame {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	for {
		var f realtime.Frame
		if err := wsjson.Read(ctx, c, &f); err != nil {
			t.Fatal(err)
		}
		if f.Type == kind {
			return f
		}
		if f.Type != "presence" {
			t.Fatalf("unexpected %s awaiting %s", f.Type, kind)
		}
	}
}
func TestRealtimeIsolation(t *testing.T) {
	h := start(t, t.TempDir())
	owner := h.owner()
	a, b := h.visitor(), h.visitor()
	one := a.dial("Asia/Shanghai")
	if got := receive(t, one, "snapshot"); *got.Online != 1 || got.Seq != 1 {
		t.Fatal("expected one visitor")
	}
	twin := a.dial("Asia/Shanghai")
	if got := receive(t, twin, "snapshot"); *got.Online != 1 {
		t.Fatal("counted repeat connection")
	}
	other := b.dial("Asia/Tokyo")
	if got := receive(t, other, "snapshot"); *got.Online != 2 {
		t.Fatal("counted wrong sessions")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	msg := object{"type": "intent", "clientId": "first", "payload": object{"shape": "star", "color": "gold", "power": .45, "x": .3, "y": .4, "seed": 12}}
	if err := wsjson.Write(ctx, one, msg); err != nil {
		t.Fatal(err)
	}
	f := receive(t, twin, "firework")
	if f.Payload.(map[string]any)["clientId"] != "first" || f.Expires-f.Execute != 2500 {
		t.Fatal("invalid echo")
	}
	now := store.Now()
	owner.call("POST", "/admin/cues", object{"eventKey": f.EventKey, "type": "meteor", "payload": object{}, "executeAtMs": now + 300, "expiresAtMs": now + 5000}, 202)
	receive(t, twin, "cue")
	a.call("POST", "/posts", object{"kind": "wish", "body": "希望安好"}, 201)
	// A firework or cue leaked from Shanghai would arrive before the public post.
	if got := receive(t, other, "post.add"); got.EventKey != "global" {
		t.Fatal("missing global post")
	}
}
func TestModerationAndIdempotency(t *testing.T) {
	h := start(t, t.TempDir())
	owner := h.owner()
	a, b := h.visitor(), h.visitor()
	owner.call("PATCH", "/admin/settings", object{"keywords": []string{"人工"}}, 200, "If-Match", "1")
	msg := object{"kind": "wish", "body": "人工确认", "alias": "Star"}
	key := store.ID()
	p := a.call("POST", "/posts", msg, 202, "Idempotency-Key", key)
	if a.call("POST", "/posts", msg, 202, "Idempotency-Key", key)["id"] != p["id"] {
		t.Fatal("duplicate post")
	}
	a.call("POST", "/posts", object{"kind": "wish", "body": "other"}, 409, "Idempotency-Key", key)
	public := func(n int) object {
		t.Helper()
		v := b.call("GET", "/posts?kind=wish", nil, 200)
		if int(v["total"].(float64)) != n {
			t.Fatal(v)
		}
		return v
	}
	public(0)
	queue := func() []any { return owner.call("GET", "/admin/queue", nil, 200)["items"].([]any) }
	if items := queue(); len(items) != 1 || items[0].(map[string]any)["body"] != "人工确认" {
		t.Fatal(items)
	}
	path := "/posts/" + p["id"].(string)
	b.call("PUT", path+"/like", nil, 404)
	owner.call("POST", "/admin"+path+"/decision", object{"decision": "approve", "reason": "OK"}, 204)
	public(1)
	for i := 0; i < 2; i++ {
		v := b.call("PUT", path+"/like", nil, 200)
		if v["count"] != float64(1) {
			t.Fatal(v)
		}
		b.call("POST", path+"/reports", object{"reason": "review"}, 202)
	}
	if items := queue(); len(items) != 1 || len(items[0].(map[string]any)["reports"].([]any)) != 1 {
		t.Fatal(items)
	}
	b.call("DELETE", path, nil, 403)
	a.call("DELETE", path, nil, 204)
	public(0)
	if len(queue()) > 0 {
		t.Fatal("orphaned report")
	}
	for i := 0; i < 2; i++ {
		a.call("POST", "/posts", object{"kind": "wish", "body": fmt.Sprint(i)}, 201)
	}
	a.call("POST", "/posts", msg, 429)
	page := b.call("GET", "/posts?kind=wish&limit=1", nil, 200)
	next := b.call("GET", "/posts?kind=wish&limit=1&cursor="+page["nextCursor"].(string), nil, 200)
	if fmt.Sprint(page["items"]) == fmt.Sprint(next["items"]) || next["nextCursor"] != "" {
		t.Fatal("pagination unstable")
	}
}

func TestReconnectAndRetractedPin(t *testing.T) {
	h := start(t, t.TempDir())
	v, admin := h.visitor(), h.owner()
	c := v.dial("Asia/Shanghai")
	snap := receive(t, c, "snapshot")
	k := store.ID()
	input := object{"kind": "blessing", "body": "撤回测试"}
	p := v.call("POST", "/posts", input, 201, "Idempotency-Key", k)
	if f := receive(t, c, "post.add"); f.Payload.(map[string]any)["mine"] != true {
		t.Fatal("author lost ownership")
	}
	now := store.Now()
	admin.call("POST", "/admin/cues", object{"eventKey": snap.EventKey, "type": "pin", "payload": object{"id": p["id"]}, "executeAtMs": now, "expiresAtMs": now + 30000}, 202)
	receive(t, c, "cue")
	v.call("DELETE", "/posts/"+p["id"].(string), nil, 204)
	receive(t, c, "post.remove")
	v.call("POST", "/posts", input, 409, "Idempotency-Key", k)
	c.CloseNow()
	v.call("POST", "/session", object{}, 200)
	after := receive(t, v.dial("Asia/Shanghai"), "snapshot")
	if len(*after.Cues) != 0 || *after.Online != 1 || after.Seq != 1 {
		t.Fatal("wrong reconnect state")
	}
}
func TestConfiguredOriginAndCookies(t *testing.T) {
	app, _, err := Open(t.TempDir(), "https://newyear.example")
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	for _, origin := range []string{"", "null", "https://newyear.example.evil", "https://newyear.example:1234", "http://newyear.example", "https://newyear.example"} {
		req := httptest.NewRequest("POST", "http://127.0.0.1/api/v1/session", strings.NewReader("{}"))
		req.Header.Set("Origin", origin)
		req.Header.Set("Idempotency-Key", store.ID())
		req.Header.Set("X-Forwarded-Proto", "https")
		req.Header.Set("X-Forwarded-Host", "newyear.example")
		res := httptest.NewRecorder()
		app.ServeHTTP(res, req)
		if origin != "https://newyear.example" {
			if res.Code != 403 {
				t.Fatal("unexpected origin", origin)
			}
			continue
		}
		cookies := res.Result().Cookies()
		if res.Code != 200 || len(cookies) != 1 || !cookies[0].Secure || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteLaxMode {
			t.Fatal("insecure session Cookie")
		}
	}
}
