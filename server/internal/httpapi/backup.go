package httpapi

import (
	"archive/zip"
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/yorkyang2333/Yozora/server/internal/assets"
	"github.com/yorkyang2333/Yozora/server/internal/config"
	"github.com/yorkyang2333/Yozora/server/internal/contracts"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

const (
	maxSnapshot  = 32 << 20
	maxArchive   = 129 << 20
	backupSchema = 1
)

type manifest struct {
	Version   int               `json:"version"`
	Schema    int               `json:"schema"`
	CreatedAt int64             `json:"createdAt"`
	SHA256    map[string]string `json:"sha256"`
}
type pendingRestore struct {
	dir, owner, hash string
	until            int64
}

func (s *Server) discardRestore() {
	if s.pending != nil {
		os.RemoveAll(s.pending.dir)
		s.pending = nil
	}
}

func (s *Server) writeBackup(w io.Writer) error {
	dump, err := store.Export(s.db, s.visitors != s.db)
	if err != nil {
		return err
	}
	body, err := json.Marshal(dump)
	if err != nil {
		return err
	}
	if len(body) > maxSnapshot {
		return tooLarge
	}
	z := zip.NewWriter(w)
	manifest := manifest{backupSchema, store.Version, store.Now(), map[string]string{}}
	add := func(name string, data []byte) error {
		part, err := z.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Store})
		if err != nil {
			return err
		}
		if _, err := part.Write(data); err != nil {
			return err
		}
		manifest.SHA256[name] = assets.Sum(data)
		return nil
	}
	if err := add("database.json", body); err != nil {
		return err
	}
	for _, row := range dump["assets"] {
		name, ok := row[3].(string)
		if !ok || !assets.ValidName(name) {
			return assets.ErrMedia
		}
		if _, ok := manifest.SHA256["uploads/"+name]; ok {
			continue
		}
		data, err := assets.Read(s.dir, name)
		if err != nil {
			return err
		}
		if err = add("uploads/"+name, data); err != nil {
			return err
		}
	}
	meta, err := json.Marshal(manifest)
	if err != nil {
		return err
	}
	if err = add("manifest.json", meta); err != nil {
		return err
	}
	return z.Close()
}
func backup(q *request) (any, error) {
	f, err := os.CreateTemp(q.s.dir, ".snapshot-*")
	if err != nil {
		return nil, err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	if err = q.s.writeBackup(f); err != nil {
		return nil, err
	}
	if _, err = f.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	q.w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="yozora-%d.zip"`, store.Now()))
	q.w.Header().Set("Content-Type", "application/zip")
	q.status = 0
	_, _ = io.Copy(q.w, f)
	return nil, nil
}

// Validate paths, duplicate members, expansion and digests before opening any
// database. No archive entry controls a table name, SQL string or output path.
func unpack(data []byte, dir string) (store.Snapshot, error) {
	r, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(r.File) > 258 {
		return nil, store.ErrSnapshot
	}
	var meta manifest
	var dump store.Snapshot
	sums := map[string]string{}
	var total int64
	seenManifest := false
	for _, f := range r.File {
		if !f.Mode().IsRegular() {
			return nil, store.ErrSnapshot
		}
		if _, ok := sums[f.Name]; ok {
			return nil, store.ErrSnapshot
		}
		limit := int64(assets.MaxAudio)
		switch f.Name {
		case "manifest.json":
			if seenManifest {
				return nil, store.ErrSnapshot
			}
			seenManifest = true
			limit = 65536
		case "database.json":
			limit = maxSnapshot
		default:
			if !strings.HasPrefix(f.Name, "uploads/") || !assets.ValidName(strings.TrimPrefix(f.Name, "uploads/")) {
				return nil, store.ErrSnapshot
			}
		}
		if f.UncompressedSize64 > uint64(limit) {
			return nil, store.ErrSnapshot
		}
		rc, err := f.Open()
		if err != nil {
			return nil, err
		}
		b, err := io.ReadAll(io.LimitReader(rc, limit+1))
		rc.Close()
		total += int64(len(b))
		if err != nil || int64(len(b)) > limit || total > maxArchive {
			return nil, store.ErrSnapshot
		}
		switch f.Name {
		case "manifest.json":
			if err := json.Unmarshal(b, &meta); err != nil {
				return nil, err
			}
			continue
		case "database.json":
			d := json.NewDecoder(bytes.NewReader(b))
			d.UseNumber()
			if d.Decode(&dump) != nil || d.Decode(new(any)) != io.EOF {
				return nil, store.ErrSnapshot
			}
		default:
			if err := assets.Put(dir, strings.TrimPrefix(f.Name, "uploads/"), b); err != nil {
				return nil, err
			}
		}
		sums[f.Name] = assets.Sum(b)
	}
	if !seenManifest || meta.Version != backupSchema || meta.Schema != store.Version || dump == nil || len(meta.SHA256) != len(sums) {
		return nil, store.ErrSnapshot
	}
	for k, v := range sums {
		if meta.SHA256[k] != v {
			return nil, store.ErrSnapshot
		}
	}
	names := map[string]bool{}
	for _, row := range dump["assets"] {
		if len(row) != 6 {
			return nil, store.ErrSnapshot
		}
		path, ok := row[3].(string)
		if !ok || sums["uploads/"+path] == "" {
			return nil, store.ErrSnapshot
		}
		names[path] = true
	}
	if len(names)+1 != len(sums) {
		return nil, store.ErrSnapshot
	}
	return dump, nil
}
func checkSnapshot(db *sql.DB, dir string) (config.Settings, error) {
	var ok string
	if err := db.QueryRow("PRAGMA integrity_check").Scan(&ok); err != nil || ok != "ok" {
		return config.Settings{}, store.ErrSnapshot
	}
	s, err := store.Read(db)
	if err != nil || s.Validate() != "" || s.Revision < 1 {
		return s, store.ErrSnapshot
	}
	if err := checkAccounts(db); err != nil {
		return s, err
	}
	var revision int64
	if err = db.QueryRow("SELECT revision FROM settings WHERE key='site'").Scan(&revision); err != nil || s.Revision != revision {
		return s, store.ErrSnapshot
	}
	rows, err := db.Query("SELECT kind,digest,path,state,size FROM assets")
	if err != nil {
		return s, err
	}
	defer rows.Close()
	active, n, size := 0, 0, int64(0)
	for rows.Next() {
		n++
		var a asset
		if err = rows.Scan(&a.Kind, &a.Digest, &a.URL, &a.State, &a.Size); err != nil {
			return s, err
		}
		size += a.Size
		if n > 256 || size > assets.MaxTotal || a.Size < 1 {
			return s, store.ErrSnapshot
		}
		data, err := assets.Read(dir, a.URL)
		if err != nil || int64(len(data)) != a.Size || a.Digest != a.URL[:64] {
			return s, store.ErrSnapshot
		}
		if name, err := assets.Inspect(a.Kind, data); err != nil || name != a.URL {
			return s, assets.ErrMedia
		}
		switch a.State {
		case "active":
			if s.Assets[a.Kind] != "/uploads/"+a.URL {
				return s, store.ErrSnapshot
			}
			active++
		case "archived", "staged":
		default:
			return s, store.ErrSnapshot
		}
	}
	if active != len(s.Assets) {
		return s, store.ErrSnapshot
	}
	if err := rows.Err(); err != nil {
		return s, err
	}
	return s, validateHistory(db, s.AssetRev)
}
func previewRestore(q *request) (any, error) {
	data, err := q.file(maxArchive)
	if err != nil {
		return nil, err
	}
	if q.PostFormValue("dryRun") != "true" {
		return nil, bad
	}
	dir, err := os.MkdirTemp(q.s.dir, ".restore-*")
	if err != nil {
		return nil, err
	}
	keep := false
	defer func() {
		if !keep {
			os.RemoveAll(dir)
		}
	}()
	snapshot, err := unpack(data, dir)
	if err != nil {
		return nil, invalid("backup")
	}
	db, err := store.Open(dir)
	if err != nil {
		return nil, err
	}
	defer db.Close()
	if q.s.visitors != q.s.db && snapshot.ContainsGuests() {
		return nil, invalid("backup")
	}
	if err = store.Restore(db, snapshot, "", false); err != nil {
		return nil, invalid("backup")
	}
	settings, err := checkSnapshot(db, dir)
	if err != nil {
		return nil, invalid("backup")
	}
	q.s.discardRestore()
	t := store.Token()
	q.s.pending = &pendingRestore{dir, q.actor.Hash, store.Digest(t), time.Now().Add(3 * time.Minute).UnixMilli()}
	keep = true
	return contracts.RestorePreview{ConfirmToken: t, Revision: settings.Revision, Posts: int64(len(snapshot["posts"])), Assets: int64(len(snapshot["assets"])), Admins: int64(len(snapshot["admins"]))}, nil
}
func (s *Server) safetyBackup() error {
	f, err := os.CreateTemp(s.dir, ".rollback-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if err = s.writeBackup(f); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), filepath.Join(s.dir, "before-restore.zip"))
}
func restore(q *request) (any, error) {
	if strings.HasPrefix(q.Header.Get("Content-Type"), "multipart/form-data") {
		return previewRestore(q)
	}
	var in struct{ ConfirmToken string }
	if err := q.decode(&in); err != nil {
		return nil, err
	}
	s := q.s
	p := s.pending
	if p == nil || p.owner != q.actor.Hash || p.until <= store.Now() || p.hash != store.Digest(in.ConfirmToken) {
		return nil, forbidden
	}
	if frozen(*s.site.Load()) {
		return nil, conflict
	}
	defer s.discardRestore()
	tmp, err := store.Open(p.dir)
	if err != nil {
		return nil, err
	}
	defer tmp.Close()
	settings, err := checkSnapshot(tmp, p.dir)
	if err != nil {
		return nil, invalid("backup")
	}
	snapshot, err := store.Export(tmp, false)
	if err != nil {
		return nil, err
	}
	if err = s.safetyBackup(); err != nil {
		return nil, err
	}
	// Immutable, digest-named blobs can safely be placed before the single
	// SQLite commit. If that fails, only the previous release stays reachable.
	for _, row := range snapshot["assets"] {
		name := row[3].(string)
		data, err := assets.Read(p.dir, name)
		if err != nil {
			return nil, err
		}
		if err = assets.Put(s.dir, name, data); err != nil {
			return nil, err
		}
	}
	var fresh *sql.DB
	if s.visitors != s.db {
		fresh, err = store.Volatile()
		if err != nil {
			return nil, err
		}
	}
	if err = store.Restore(s.db, snapshot, q.actor.ID, fresh != nil); err != nil {
		if fresh != nil {
			fresh.Close()
		}
		return nil, err
	}
	if fresh != nil {
		s.visitors.Close()
		s.visitors = fresh
	}
	s.site.Store(&settings)
	s.hub.Reset()
	clear(s.cache)
	clear(s.rates)
	q.setCookie(true, "", time.Unix(1, 0))
	q.setCookie(false, "", time.Unix(1, 0))
	q.status = 204
	return nil, nil
}

func checkAccounts(db *sql.DB) error {
	rows, err := db.Query("SELECT username,role,credential_hash FROM admins")
	if err != nil {
		return err
	}
	defer rows.Close()
	owner := false
	for rows.Next() {
		var name, role, hash string
		if err := rows.Scan(&name, &role, &hash); err != nil {
			return err
		}
		if salt, _ := credentialParts(hash); salt == nil || name == "" || strings.TrimSpace(name) != name || len([]rune(name)) > 32 || strings.ContainsAny(name, "\n\r\t\x00") {
			return store.ErrSnapshot
		}
		switch role {
		case "owner":
			owner = true
		case "director", "moderator":
		default:
			return store.ErrSnapshot
		}
	}
	if !owner {
		return store.ErrSnapshot
	}
	return rows.Err()
}
