package httpapi

import (
	"database/sql"
	"encoding/json"
	"reflect"
	"strconv"
	"strings"
	"time"

	"github.com/yorkyang2333/Yozora/server/internal/config"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

func getSettings(q *request) (any, error) {
	s := *q.s.site.Load()
	if q.actor.Role == "director" {
		return s.Public(), nil
	}
	return s, nil
}
func (q *request) publish(next config.Settings) {
	q.s.site.Store(&next)
	q.s.hub.Global("settings.changed", next.Public())
}
func frozen(s config.Settings) bool {
	t, _ := s.Event.Target(time.Now(), "")
	diff := store.Now() - t
	return diff >= -120000 && diff < 60000
}
func patchSettings(q *request) (any, error) {
	current := *q.s.site.Load()
	if strings.Trim(q.Header.Get("If-Match"), `"`) != strconv.FormatInt(current.Revision, 10) {
		return nil, conflict
	}
	var next config.Settings
	if err := json.Unmarshal(current.JSON(), &next); err != nil {
		return nil, err
	}
	if err := q.decode(&next); err != nil {
		return nil, err
	}
	next.Revision = current.Revision + 1
	next.Assets = current.Assets
	next.AssetRev = current.AssetRev
	next.Event.ScriptRev = current.Event.ScriptRev
	if q.actor.Role == "director" {
		// Directors may change show data, never the site policy, event or permissions.
		if next.Event != current.Event || next.Defaults != current.Defaults || next.Features != current.Features || next.Moderation != current.Moderation || !reflect.DeepEqual(next.Keywords, current.Keywords) {
			return nil, forbidden
		}
	}
	if code := next.Validate(); code != "" {
		return nil, invalid(code)
	}
	if !reflect.DeepEqual(current.Script, next.Script) {
		next.Event.ScriptRev++
	}
	if current.Event != next.Event && frozen(current) {
		return nil, conflict
	}
	err := store.Transaction(q.s.db, func(tx *sql.Tx) error {
		if err := store.Write(tx, next); err != nil {
			return err
		}
		return store.Audit(tx, q.actor.ID, "settings.update", strconv.FormatInt(next.Revision, 10))
	})
	if err != nil {
		return nil, err
	}
	q.publish(next)
	return getSettings(q)
}
