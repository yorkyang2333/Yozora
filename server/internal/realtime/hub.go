// Package realtime manages a single-instance lobby and event-scoped effects.
package realtime

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"regexp"
	"slices"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"github.com/yorkyang2333/Yozora/server/internal/config"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

type Firework struct {
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	Power    float64 `json:"power"`
	Color    string  `json:"color"`
	Shape    string  `json:"shape"`
	Seed     uint32  `json:"seed"`
	ClientID string  `json:"clientId,omitempty"`
}

var color = regexp.MustCompile(`^(#[0-9a-fA-F]{6}|[a-zA-Z]{1,16})$`)

func (f Firework) Valid() bool {
	return f.X >= 0 && f.X <= 1 && f.Y >= 0 && f.Y <= 1 && f.Power >= 0 && f.Power <= 1 && color.MatchString(f.Color) && slices.Contains([]string{"chrysanthemum", "willow", "star", "heart"}, f.Shape)
}
func (f *Firework) Randomize() {
	var b [4]byte
	_, _ = rand.Read(b[:])
	f.Seed = binary.LittleEndian.Uint32(b[:])
}

type Cue struct {
	PostID  string `json:"-"`
	Type    string `json:"type"`
	Payload any    `json:"payload"`
}
type Frame struct {
	Version  int              `json:"v"`
	Type     string           `json:"type"`
	ID       string           `json:"id"`
	Seq      uint64           `json:"seq"`
	EventKey string           `json:"eventKey"`
	Execute  int64            `json:"executeAtMs"`
	Expires  int64            `json:"expiresAtMs"`
	Payload  any              `json:"payload"`
	Online   *int             `json:"online,omitempty"`
	Settings *config.Settings `json:"effectiveSettings,omitempty"`
	Cues     *[]Frame         `json:"activeCues,omitempty"`
}

func frame(typ, key string, payload any) Frame {
	now := store.Now()
	return Frame{Version: 1, Type: typ, ID: store.ID(), EventKey: key, Execute: now, Expires: now + 60000, Payload: payload}
}

type peer struct {
	actor, key, zone  string
	cancel            context.CancelFunc
	out               chan Frame
	seq               uint64
	maxQueue, dropped int
	muted             bool
}
type account struct {
	count  int
	tokens float64
	last   time.Time
}
type Hub struct {
	mu         sync.Mutex
	peers      map[*peer]struct{}
	actors     map[string]*account
	generation uint64
	settings   func() config.Settings
	active     []Frame
	pending    []Frame
	limit      map[string][]int64
	changed    bool
	recent     map[string]*account
}

func New(settings func() config.Settings) *Hub {
	return &Hub{recent: map[string]*account{}, peers: map[*peer]struct{}{}, actors: map[string]*account{}, settings: settings, limit: map[string][]int64{}}
}
func (h *Hub) Epoch() uint64 { h.mu.Lock(); defer h.mu.Unlock(); return h.generation }
func (h *Hub) Reset() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.generation++
	for p := range h.peers {
		p.cancel()
	}
	clear(h.peers)
	clear(h.actors)
	clear(h.limit)
	clear(h.recent)
	h.pending = nil
	h.active = nil
	h.changed = false
}
func (h *Hub) Online() int { h.mu.Lock(); defer h.mu.Unlock(); return len(h.actors) }
func (h *Hub) join(p *peer, zone string, epoch uint64) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	settings := h.settings().Public()
	if p.key == "" || p.key != settings.Event.Key(time.Now(), zone) || h.generation != epoch {
		return false
	}
	a := h.actors[p.actor]
	if a == nil {
		a = h.recent[p.actor]
		if a == nil {
			a = &account{tokens: 3, last: time.Now()}
		} else {
			delete(h.recent, p.actor)
		}
		h.actors[p.actor] = a
		h.changed = true
	}
	if a.count >= 8 {
		return false
	}
	a.count++
	h.peers[p] = struct{}{}
	n := len(h.actors)
	active := []Frame{}
	for _, c := range h.active {
		if c.EventKey == p.key && c.Expires > store.Now() {
			active = append(active, c)
		}
	}
	f := frame("snapshot", p.key, map[string]any{"online": n, "activeCues": active, "effectiveSettings": settings})
	f.Online = &n
	f.Cues = &active
	f.Settings = &settings
	p.send(f)
	return true
}
func (h *Hub) leave(p *peer) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.peers[p]; !ok {
		return
	}
	delete(h.peers, p)
	a := h.actors[p.actor]
	a.count--
	if a.count == 0 {
		delete(h.actors, p.actor)
		if time.Since(a.last) < 3*time.Second && a.tokens < 3 {
			h.recent[p.actor] = a
		}
		h.changed = true
	}
}

// All sends are serialized by the hub. A per-connection sequence avoids false
// gaps when a different timezone gets a cue. A slow reader never blocks peers.
func (p *peer) send(f Frame) {
	if f.Type == "firework" && len(p.out) > cap(p.out)/2 {
		p.dropped++
		return
	}
	f.Seq = p.seq + 1
	select {
	case p.out <- f:
		p.seq = f.Seq
		p.maxQueue = max(p.maxQueue, len(p.out))
	default:
		p.cancel()
	}
}
func (h *Hub) broadcast(f Frame) {
	for p := range h.peers {
		if f.EventKey == "global" || p.key == f.EventKey {
			p.send(f)
		}
	}
}
func (h *Hub) Global(typ string, payload any) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.broadcast(frame(typ, "global", payload))
}
func (h *Hub) Schedule(key string, c Cue, start, end int64) string {
	h.mu.Lock()
	defer h.mu.Unlock()
	now := store.Now()
	h.active = slices.DeleteFunc(h.active, func(f Frame) bool { return f.Expires <= now })
	if len(h.active) >= 128 {
		return ""
	}
	f := frame("cue", key, c)
	f.Execute = start
	f.Expires = end
	h.active = append(h.active, f)
	h.broadcast(f)
	return f.ID
}
func (h *Hub) intent(p *peer, clientID string, f Firework) {
	if len(clientID) < 1 || len(clientID) > 80 || !f.Valid() {
		return
	}
	settings := h.settings()
	if !settings.Features.Interaction || !settings.Features.Fireworks || settings.Event.Key(time.Now(), p.zone) != p.key {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.peers[p]; !ok || p.muted {
		return
	}
	now := time.Now()
	ms := now.UnixMilli()
	a := h.actors[p.actor]
	a.tokens = min(3, a.tokens+now.Sub(a.last).Seconds())
	a.last = now
	if a.tokens < 1 {
		return
	}
	a.tokens--
	recent := dropOld(h.limit[p.key], ms)
	if len(recent) >= 8 {
		return
	}
	h.limit[p.key] = append(recent, ms)
	f.ClientID = clientID
	f.Randomize()
	msg := frame("firework", p.key, f)
	msg.Execute = ms + 80
	msg.Expires = msg.Execute + 2500
	h.pending = append(h.pending, msg)
}
func dropOld(times []int64, ms int64) []int64 {
	for len(times) > 0 && times[0] <= ms-1000 {
		times = times[1:]
	}
	return times
}
func (h *Hub) Run(stop <-chan struct{}) {
	ticker := time.NewTicker(50 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-stop:
			h.Reset()
			return
		case t := <-ticker.C:
			h.flush(t.UnixMilli())
		}
	}
}
func (h *Hub) flush(ms int64) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.active = slices.DeleteFunc(h.active, func(f Frame) bool { return f.Expires <= ms })
	for actor, a := range h.recent {
		if ms-a.last.UnixMilli() >= 3000 {
			delete(h.recent, actor)
		}
	}
	if h.changed {
		h.changed = false
		n := len(h.actors)
		f := frame("presence", "global", map[string]int{"online": n})
		f.Online = &n
		h.broadcast(f)
	}
	for _, f := range h.pending {
		if f.Expires > ms && h.settings().Features.Interaction && h.settings().Features.Fireworks {
			h.broadcast(f)
		}
	}
	h.pending = h.pending[:0]
	for k, recent := range h.limit {
		if len(dropOld(recent, ms)) == 0 {
			delete(h.limit, k)
		}
	}
}

func (h *Hub) Serve(w http.ResponseWriter, r *http.Request, actor string, epoch uint64, expires int64, muted bool) {
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(4096)
	ctx, cancel := context.WithDeadline(r.Context(), time.UnixMilli(expires))
	defer cancel()
	helloCtx, finish := context.WithTimeout(ctx, 5*time.Second)
	var hello struct {
		V                    int
		Type, EventKey, Zone string
	}
	err = wsjson.Read(helloCtx, conn, &hello)
	finish()
	if err != nil || hello.Type != "hello" || hello.V != 1 {
		return
	}
	p := &peer{zone: hello.Zone, muted: muted, actor: actor, key: hello.EventKey, cancel: cancel, out: make(chan Frame, 64)}
	if !h.join(p, hello.Zone, epoch) {
		_ = conn.Close(websocket.StatusPolicyViolation, "invalid event key")
		return
	}
	defer h.leave(p)
	go func() {
		defer cancel()
		for {
			var m struct {
				Type, ClientID string
				Payload        json.RawMessage
			}
			if wsjson.Read(ctx, conn, &m) != nil {
				return
			}
			switch m.Type {
			case "intent":
				var f Firework
				if json.Unmarshal(m.Payload, &f) == nil {
					h.intent(p, m.ClientID, f)
				}
			case "ping":
				h.mu.Lock()
				p.send(frame("pong", p.key, nil))
				h.mu.Unlock()
			}
		}
	}()
	ticker := time.NewTicker(20 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			ping, stop := context.WithTimeout(ctx, 40*time.Second)
			err := conn.Ping(ping)
			stop()
			if err != nil {
				return
			}
		case msg := <-p.out:
			write, stop := context.WithTimeout(ctx, 3*time.Second)
			err := wsjson.Write(write, conn, msg)
			stop()
			if err != nil {
				return
			}
		}
	}
}

// TargetOnline counts active sessions once even when several tabs share a visitor.
func (h *Hub) TargetOnline(key string) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	unique := make(map[string]struct{})
	for p := range h.peers {
		if p.key == key {
			unique[p.actor] = struct{}{}
		}
	}
	return len(unique)
}

// Post makes ownership available only to the author, including after manual approval.
func (h *Hub) Post(owner string, public, mine any) {
	h.mu.Lock()
	defer h.mu.Unlock()
	f := frame("post.add", "global", public)
	for p := range h.peers {
		if p.actor == owner {
			f.Payload = mine
		} else {
			f.Payload = public
		}
		p.send(f)
	}
}
func (h *Hub) RemovePost(id, kind string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.active = slices.DeleteFunc(h.active, func(f Frame) bool { cue, ok := f.Payload.(Cue); return ok && cue.PostID == id })
	h.broadcast(frame("post.remove", "global", map[string]string{"id": id, "kind": kind}))
}
func (h *Hub) Mute(actor string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for p := range h.peers {
		if p.actor == actor {
			p.muted = true
		}
	}
}

// QueueStats reports the high-water mark and decorative drops among open peers.
func (h *Hub) QueueStats() (maxQueued, dropped int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for p := range h.peers {
		maxQueued = max(maxQueued, p.maxQueue)
		dropped += p.dropped
	}
	return
}
