package httpapi

import (
	"database/sql"
	"io"
	"net/http"
	"os"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/yorkyang2333/Yozora/server/internal/assets"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

type asset struct {
	ID     string `json:"id"`
	Kind   string `json:"kind"`
	Digest string `json:"digest"`
	URL    string `json:"url"`
	State  string `json:"state"`
	Size   int64  `json:"size"`
}

func listAssets(q *request) (any, error) {
	q.s.writes.Lock()
	defer q.s.writes.Unlock()
	current := q.s.site.Load().AssetRev
	history, err := historyRevisions(q.s.db, current)
	if err != nil {
		return nil, err
	}
	rows, err := q.s.db.Query("SELECT id,kind,digest,path,state,size FROM assets ORDER BY rowid DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []asset{}
	for rows.Next() {
		var a asset
		if err = rows.Scan(&a.ID, &a.Kind, &a.Digest, &a.URL, &a.State, &a.Size); err != nil {
			return nil, err
		}
		a.URL = "/uploads/" + a.URL
		items = append(items, a)
	}
	return object{"items": items, "assetRev": current, "history": history}, rows.Err()
}
func (q *request) file(limit int64) ([]byte, error) {
	if err := q.ParseMultipartForm(limit); err != nil {
		return nil, bad
	}
	defer q.MultipartForm.RemoveAll()
	f, h, err := q.FormFile("file")
	if err != nil {
		return nil, bad
	}
	defer f.Close()
	if h.Size > limit {
		return nil, tooLarge
	}
	return io.ReadAll(f)
}
func uploadAsset(q *request) (any, error) {
	data, err := q.file(assets.MaxAudio)
	if err != nil {
		return nil, err
	}
	kind := q.PostFormValue("kind")
	if kind != "music" && len(data) > assets.MaxImage {
		return nil, tooLarge
	}
	name, err := assets.Inspect(kind, data)
	if err != nil {
		return nil, invalid("asset")
	}
	var used, count int64
	if err = q.s.db.QueryRow("SELECT coalesce(sum(size),0),count(*) FROM assets").Scan(&used, &count); err != nil {
		return nil, err
	}
	if used+int64(len(data)) > assets.MaxTotal || count >= 256 {
		return nil, tooLarge
	}
	if err = assets.Put(q.s.dir, name, data); err != nil {
		return nil, err
	}
	a := asset{store.ID(), kind, name[:64], "/uploads/" + name, "staged", int64(len(data))}
	err = store.Transaction(q.s.db, func(tx *sql.Tx) error {
		if _, err := tx.Exec("INSERT INTO assets VALUES(?,?,?,?,?,?)", a.ID, a.Kind, a.Digest, name, a.State, a.Size); err != nil {
			return err
		}
		return store.Audit(tx, q.actor.ID, "asset.stage", a.ID)
	})
	q.status = 201
	return a, err
}
func (s *Server) serveAsset(w http.ResponseWriter, r *http.Request) {
	name := chi.URLParam(r, "file")
	if !assets.ValidName(name) {
		http.NotFound(w, r)
		return
	}
	s.gate.RLock()
	defer s.gate.RUnlock()
	var visible bool
	if err := s.db.QueryRow("SELECT EXISTS(SELECT 1 FROM assets WHERE path=? AND state!='staged')", name).Scan(&visible); err != nil {
		reject(w, err)
		return
	}
	if !visible {
		q := request{Request: r, s: s, w: w}
		a, err := q.auth(true)
		if err != nil || (a.Role != "owner" && a.Role != "director") {
			http.NotFound(w, r)
			return
		}
		var staged bool
		if err := s.db.QueryRow("SELECT EXISTS(SELECT 1 FROM assets WHERE path=?)", name).Scan(&staged); err != nil || !staged {
			http.NotFound(w, r)
			return
		}
	}
	f, err := os.Open(assets.Path(s.dir, name))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	if visible {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	}
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	if strings.HasSuffix(name, ".mp3") {
		w.Header().Set("Content-Type", "audio/mpeg")
	}
	http.ServeContent(w, r, name, info.ModTime(), f)
}
