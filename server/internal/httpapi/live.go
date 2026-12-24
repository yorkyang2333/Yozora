package httpapi

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/yorkyang2333/Yozora/server/internal/config"
	"github.com/yorkyang2333/Yozora/server/internal/contracts"
	"github.com/yorkyang2333/Yozora/server/internal/realtime"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

func (s *Server) live(w http.ResponseWriter, r *http.Request) {
	if !s.origin(r) {
		reject(w, forbidden)
		return
	}
	q := request{Request: r, s: s, w: w}
	s.gate.RLock()
	actor, err := q.auth(false)
	var muted bool
	if err == nil {
		err = s.visitors.QueryRow("SELECT EXISTS(SELECT 1 FROM muted WHERE actor_id=?)", actor.ID).Scan(&muted)
	}
	epoch := s.hub.Epoch()
	s.gate.RUnlock()
	if err != nil {
		reject(w, err)
		return
	}
	s.hub.Serve(w, r, actor.ID, epoch, actor.Expires, muted)
}
func sendCue(q *request) (any, error) {
	var c struct {
		EventKey, Type, Zone     string
		ExecuteAtMs, ExpiresAtMs int64
		Payload                  json.RawMessage
	}
	if err := q.decode(&c); err != nil {
		return nil, err
	}
	site := q.s.site.Load()
	if c.EventKey == "" || c.EventKey != site.Event.Key(time.Now(), c.Zone) {
		return nil, invalid("target")
	}
	now := store.Now()
	if c.ExecuteAtMs < now-5000 || c.ExecuteAtMs > now+60000 || c.ExpiresAtMs <= max(now, c.ExecuteAtMs) || c.ExpiresAtMs > c.ExecuteAtMs+300000 {
		return nil, bad
	}
	if !q.allow("cue:"+q.actor.ID, 60) {
		return nil, limited
	}
	cue := realtime.Cue{Type: c.Type}
	switch c.Type {
	case "firework":
		f := realtime.Firework{X: 0.5, Y: 0.24, Shape: "willow", Power: 1, Color: "gold"}
		if json.Unmarshal(c.Payload, &f) != nil || !f.Valid() {
			return nil, bad
		}
		f.ClientID = ""
		f.Randomize()
		cue.Payload = f
	case "meteor":
		cue.Payload = object{}
	case "camera":
		var p struct{ Value float64 }
		if json.Unmarshal(c.Payload, &p) != nil || p.Value < 0 || p.Value > 1 {
			return nil, bad
		}
		cue.Payload = object{"value": p.Value}
	case "scene":
		var p struct{ Scene string }
		if json.Unmarshal(c.Payload, &p) != nil || !config.ValidScene(p.Scene) {
			return nil, bad
		}
		cue.Payload = object{"scene": p.Scene}
	case "weather":
		var p struct{ Weather string }
		if json.Unmarshal(c.Payload, &p) != nil || !config.ValidWeather(p.Weather) {
			return nil, bad
		}
		cue.Payload = object{"weather": p.Weather}
	case "pin":
		var p struct{ ID string }
		if json.Unmarshal(c.Payload, &p) != nil {
			return nil, bad
		}
		var item post
		if err := q.s.visitors.QueryRow(postSelect+" FROM posts p WHERE p.id=? AND state='approved' AND expires_at>?", "", "", p.ID, now).Scan(item.fields()...); err != nil {
			return nil, err
		}
		cue.PostID = item.ID
		cue.Payload = item
	default:
		return nil, bad
	}
	id := q.s.hub.Schedule(c.EventKey, cue, c.ExecuteAtMs, c.ExpiresAtMs)
	if id == "" {
		return nil, limited
	}
	q.status = 202
	return contracts.CueReceipt{CueID: id}, nil
}
