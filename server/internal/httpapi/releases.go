package httpapi

import (
	"database/sql"
	"encoding/json"
	"errors"
	"maps"
	"strconv"

	"github.com/yorkyang2333/Yozora/server/internal/assets"
	"github.com/yorkyang2333/Yozora/server/internal/contracts"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

// Each revision records the complete active set. Retaining dependency edges
// prevents a later single-kind operation from leaving a dangling reference.
type assetPlan map[string]contracts.ManifestItem
type catalog map[string]asset

func releaseKey(rev int64) string { return "release:" + strconv.FormatInt(rev, 10) }
func historyRevisions(db *sql.DB, current int64) ([]int64, error) {
	rows, err := db.Query("SELECT revision FROM settings WHERE key LIKE 'release:%' AND revision<? ORDER BY revision DESC", current)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	revisions := []int64{}
	for rows.Next() {
		var n int64
		if err := rows.Scan(&n); err != nil {
			return nil, err
		}
		revisions = append(revisions, n)
	}
	return revisions, rows.Err()
}
func readCatalog(db *sql.DB) (catalog, error) {
	rows, err := db.Query("SELECT id,kind,digest,path,state,size FROM assets")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	c := catalog{}
	for rows.Next() {
		var a asset
		if err = rows.Scan(&a.ID, &a.Kind, &a.Digest, &a.URL, &a.State, &a.Size); err != nil {
			return nil, err
		}
		if a.ID == "" || len(a.ID) > 64 || !assets.ValidKind(a.Kind) || !assets.ValidName(a.URL) || a.Digest != a.URL[:64] || a.Size < 1 || a.Size > assets.MaxAudio {
			return nil, invalid("asset")
		}
		switch a.State {
		case "active", "archived", "staged":
		default:
			return nil, invalid("asset")
		}
		c[a.ID] = a
	}
	return c, rows.Err()
}
func item(a asset) contracts.ManifestItem {
	return contracts.ManifestItem{Kind: contracts.AssetKind(a.Kind), ID: a.ID, Sha256: a.Digest}
}
func (c catalog) active() assetPlan {
	plan := assetPlan{}
	for _, a := range c {
		if a.State == "active" {
			plan[a.Kind] = item(a)
		}
	}
	return plan
}

// A manifest is self-contained, even if other kinds are already active.
func (p assetPlan) valid(c catalog) bool {
	if p == nil || len(p) > 7 {
		return false
	}
	byID := map[string][]string{}
	for kind, ref := range p {
		a, ok := c[ref.ID]
		if !ok || a.Kind != kind || string(ref.Kind) != kind || ref.Sha256 != a.Digest || len(ref.DependsOn) > 6 {
			return false
		}
		byID[ref.ID] = ref.DependsOn
	}
	visiting, done := map[string]bool{}, map[string]bool{}
	var walk func(string) bool
	walk = func(id string) bool {
		if done[id] {
			return true
		}
		deps, ok := byID[id]
		if !ok || visiting[id] {
			return false
		}
		visiting[id] = true
		seen := map[string]bool{}
		for _, dep := range deps {
			if seen[dep] || !walk(dep) {
				return false
			}
			seen[dep] = true
		}
		done[id] = true
		return true
	}
	for id := range byID {
		if !walk(id) {
			return false
		}
	}
	return true
}
func readPlan(db *sql.DB, rev int64) (assetPlan, error) {
	var b []byte
	if err := db.QueryRow("SELECT json FROM settings WHERE key=? AND revision=?", releaseKey(rev), rev).Scan(&b); err != nil {
		return nil, err
	}
	var p assetPlan
	if err := json.Unmarshal(b, &p); err != nil {
		return nil, invalid("asset")
	}
	return p, nil
}
func validateHistory(db *sql.DB, current int64) error {
	if current < 1 {
		return store.ErrSnapshot
	}
	c, err := readCatalog(db)
	if err != nil {
		return err
	}
	rows, err := db.Query("SELECT key,json,revision FROM settings WHERE key!='site'")
	if err != nil {
		return err
	}
	defer rows.Close()
	active := c.active()
	for rows.Next() {
		var key string
		var b []byte
		var rev int64
		if err := rows.Scan(&key, &b, &rev); err != nil {
			return err
		}
		var p assetPlan
		if rev < 1 || rev > current || key != releaseKey(rev) || json.Unmarshal(b, &p) != nil || !p.valid(c) || rev == 1 && len(p) != 0 {
			return store.ErrSnapshot
		}
		if rev == current {
			if len(p) != len(active) {
				return store.ErrSnapshot
			}
			for kind, ref := range p {
				if active[kind].ID != ref.ID {
					return store.ErrSnapshot
				}
			}
		}
	}
	return rows.Err()
}
func planChange(db *sql.DB, c catalog, rev int64, in contracts.Release) (assetPlan, assetPlan, error) {
	old, err := readPlan(db, rev)
	if errors.Is(err, sql.ErrNoRows) {
		// Pre-manifest databases contain only the current active rows.
		old = c.active()
	} else if err != nil {
		return nil, nil, err
	}
	if !old.valid(c) {
		return nil, nil, invalid("asset")
	}
	choices := 0
	for _, set := range []bool{in.ID != nil, in.Kind != nil, in.RollbackTo != nil, in.Manifest != nil} {
		if set {
			choices++
		}
	}
	if choices != 1 {
		return nil, nil, invalid("asset")
	}
	next := maps.Clone(old)
	switch {
	case in.RollbackTo != nil:
		if *in.RollbackTo < 1 || *in.RollbackTo >= rev {
			return nil, nil, invalid("asset")
		}
		next, err = readPlan(db, *in.RollbackTo)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, invalid("asset")
		}
		if err != nil {
			return nil, nil, err
		}
	case in.Manifest != nil:
		m := in.Manifest
		if m.BaseAssetRev != nil && *m.BaseAssetRev != rev {
			return nil, nil, conflict
		}
		if len(m.Items) < 1 || len(m.Items) > 7 {
			return nil, nil, invalid("asset")
		}
		patch := assetPlan{}
		for _, ref := range m.Items {
			k := string(ref.Kind)
			if _, dup := patch[k]; dup {
				return nil, nil, invalid("asset")
			}
			patch[k] = ref
		}
		if !patch.valid(c) {
			return nil, nil, invalid("asset")
		}
		maps.Copy(next, patch)
	case in.Kind != nil:
		if !assets.ValidKind(string(*in.Kind)) {
			return nil, nil, invalid("asset")
		}
		delete(next, string(*in.Kind))
	case in.ID != nil:
		a, ok := c[*in.ID]
		if !ok {
			return nil, nil, missing
		}
		next[a.Kind] = item(a)
	}
	if !next.valid(c) {
		return nil, nil, invalid("asset")
	}
	return old, next, nil
}

func release(q *request) (any, error) {
	var in contracts.Release
	if err := q.decode(&in); err != nil {
		return nil, err
	}
	current := *q.s.site.Load()
	if frozen(current) {
		return nil, conflict
	}
	c, err := readCatalog(q.s.db)
	if err != nil {
		return nil, err
	}
	old, plan, err := planChange(q.s.db, c, current.AssetRev, in)
	if err != nil {
		return nil, err
	}
	next := current
	next.Revision++
	next.AssetRev++
	next.Assets = map[string]string{}
	for k, r := range plan {
		a := c[r.ID]
		data, err := assets.Read(q.s.dir, a.URL)
		if err != nil || int64(len(data)) != a.Size {
			return nil, invalid("asset")
		}
		if name, err := assets.Inspect(k, data); err != nil || name != a.URL {
			return nil, invalid("asset")
		}
		next.Assets[k] = "/uploads/" + a.URL
	}
	previous, _ := json.Marshal(old)
	updated, _ := json.Marshal(plan)
	err = store.Transaction(q.s.db, func(tx *sql.Tx) error {
		if _, err := tx.Exec("INSERT OR IGNORE INTO settings VALUES(?,?,?)", releaseKey(current.AssetRev), string(previous), current.AssetRev); err != nil {
			return err
		}
		if _, err := tx.Exec("INSERT INTO settings VALUES(?,?,?)", releaseKey(next.AssetRev), string(updated), next.AssetRev); err != nil {
			return err
		}
		if _, err := tx.Exec("UPDATE assets SET state='archived' WHERE state='active'"); err != nil {
			return err
		}
		for _, r := range plan {
			result, err := tx.Exec("UPDATE assets SET state='active' WHERE id=? AND kind=? AND digest=?", r.ID, string(r.Kind), r.Sha256)
			if err != nil {
				return err
			}
			if n, _ := result.RowsAffected(); n != 1 {
				return conflict
			}
		}
		// Decoding large files can cross T−120. Recheck before the atomic switch.
		if frozen(current) {
			return conflict
		}
		if err := store.Write(tx, next); err != nil {
			return err
		}
		return store.Audit(tx, q.actor.ID, "asset.release", releaseKey(next.AssetRev))
	})
	if err != nil {
		return nil, err
	}
	q.publish(next)
	return next, nil
}
