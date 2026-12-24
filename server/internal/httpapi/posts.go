package httpapi

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/yorkyang2333/Yozora/server/internal/contracts"
	"github.com/yorkyang2333/Yozora/server/internal/moderation"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

type post struct {
	ID         string `json:"id"`
	Kind       string `json:"kind"`
	Alias      string `json:"alias"`
	Body       string `json:"body"`
	Trajectory string `json:"trajectory,omitempty"`
	State      string `json:"state"`
	CreatedAt  int64  `json:"createdAt"`
	Liked      bool   `json:"liked"`
	Count      int    `json:"count"`
	Mine       bool   `json:"mine"`
}

const postSelect = `SELECT p.id,p.kind,p.alias,p.body,p.trajectory,p.state,p.created_at,
 EXISTS(SELECT 1 FROM likes WHERE post_id=p.id AND actor_id=?),
 (SELECT count(*) FROM likes WHERE post_id=p.id),p.owner_id=?`

func (p *post) fields() []any {
	return []any{&p.ID, &p.Kind, &p.Alias, &p.Body, &p.Trajectory, &p.State, &p.CreatedAt, &p.Liked, &p.Count, &p.Mine}
}

func posts(q *request) (any, error) {
	values := q.URL.Query()
	kind := values.Get("kind")
	if kind != "wish" && kind != "blessing" {
		return nil, bad
	}
	limit := 30
	if v := values.Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n <= 0 {
			return nil, bad
		}
		limit = min(n, 50)
	}
	var actor string
	if visitor, err := q.auth(false); err == nil {
		actor = visitor.ID
	}
	now := store.Now()
	cond := " FROM posts p WHERE p.kind=? AND p.state='approved' AND p.expires_at>?"
	var total int
	if err := q.s.visitors.QueryRow("SELECT count(*)"+cond, kind, now).Scan(&total); err != nil {
		return nil, err
	}
	args := []any{actor, actor, kind, now}
	if c := values.Get("cursor"); c != "" {
		ms, id, ok := strings.Cut(c, ".")
		ts, err := strconv.ParseInt(ms, 10, 64)
		if !ok || err != nil || id == "" || len(id) > 64 {
			return nil, bad
		}
		cond += " AND (p.created_at,p.id)<(?,?)"
		args = append(args, ts, id)
	}
	rows, err := q.s.visitors.Query(postSelect+cond+" ORDER BY p.created_at DESC,p.id DESC LIMIT ?", append(args, limit+1)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []post{}
	var cursor string
	for rows.Next() {
		if len(items) == limit {
			last := items[limit-1]
			cursor = fmt.Sprintf("%d.%s", last.CreatedAt, last.ID)
			break
		}
		var p post
		if err := rows.Scan(p.fields()...); err != nil {
			return nil, err
		}
		items = append(items, p)
	}
	return object{"items": items, "nextCursor": cursor, "total": total}, rows.Err()
}
func (q *request) interactive() error {
	if !q.s.site.Load().Features.Interaction {
		return forbidden
	}
	var muted bool
	if err := q.s.visitors.QueryRow("SELECT EXISTS(SELECT 1 FROM muted WHERE actor_id=?)", q.actor.ID).Scan(&muted); err != nil {
		return err
	}
	if muted {
		return forbidden
	}
	return nil
}
func createPost(q *request) (any, error) {
	if err := q.interactive(); err != nil {
		return nil, err
	}
	var in struct {
		Kind, Alias, Body, Trajectory string
		Anonymous                     bool
	}
	if err := q.decode(&in); err != nil {
		return nil, err
	}
	settings := q.s.site.Load()
	now := time.Now()
	expires := now.Add(24 * time.Hour)
	limit := 80
	switch in.Kind {
	case "wish":
		if !settings.Features.Wishes {
			return nil, forbidden
		}
		limit = 160
		loc, _ := time.LoadLocation(settings.Event.Zone)
		expires = time.Date(now.In(loc).Year()+1, 1, 1, 0, 0, 0, 0, loc).Add(24 * time.Hour)
	case "blessing":
	default:
		return nil, bad
	}
	if in.Anonymous {
		in.Alias = "匿名"
	} else if in.Alias == "" {
		in.Alias = alias(q.actor.ID)
	}
	name, ok := moderation.Clean(in.Alias, 20)
	if !ok {
		return nil, invalid("alias")
	}
	body, ok := moderation.Clean(in.Body, limit)
	if !ok {
		return nil, invalid("body")
	}
	if in.Trajectory != "" {
		if in.Trajectory, ok = moderation.Clean(in.Trajectory, 24); !ok {
			return nil, invalid("trajectory")
		}
	}
	if !q.allow("post:"+q.actor.ID, 3) {
		return nil, limited
	}
	p := post{ID: store.ID(), Kind: in.Kind, Alias: name, Body: body, Trajectory: in.Trajectory, CreatedAt: now.UnixMilli(), Mine: true, State: "approved"}
	if settings.Moderation == "manual" || moderation.Blocked(name, body, settings.Keywords) {
		p.State = "pending"
	}
	_, err := q.s.visitors.Exec("INSERT INTO posts VALUES(?,?,?,?,?,?,?,?,?)", p.ID, p.Kind, q.actor.ID, p.Alias, p.Body, p.Trajectory, p.State, p.CreatedAt, expires.UnixMilli())
	if err != nil {
		return nil, err
	}
	if p.State == "approved" {
		q.status = 201
		q.s.addPost(q.actor.ID, p)
	} else {
		q.status = 202
	}
	return p, nil
}
func deletePost(q *request) (any, error) {
	id := chi.URLParam(q.Request, "id")
	var kind, owner, state string
	err := q.s.visitors.QueryRow("SELECT kind,owner_id,state FROM posts WHERE id=?", id).Scan(&kind, &owner, &state)
	if err != nil {
		return nil, err
	}
	if q.actor.ID != owner && q.actor.Role != "owner" && q.actor.Role != "moderator" {
		return nil, forbidden
	}
	err = store.Transaction(q.s.visitors, func(tx *sql.Tx) error {
		if _, err := tx.Exec("DELETE FROM posts WHERE id=?", id); err != nil {
			return err
		}
		if q.actor.Role != "" {
			return store.Audit(tx, q.actor.ID, "post.remove", id)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	q.s.removePost(id, kind, state)
	q.status = 204
	return nil, nil
}
func (q *request) published() (string, error) {
	id := chi.URLParam(q.Request, "id")
	var found bool
	err := q.s.visitors.QueryRow("SELECT EXISTS(SELECT 1 FROM posts WHERE id=? AND state='approved' AND expires_at>?)", id, store.Now()).Scan(&found)
	if err != nil {
		return "", err
	}
	if !found {
		return "", missing
	}
	return id, nil
}
func like(q *request) (any, error) {
	if err := q.interactive(); err != nil {
		return nil, err
	}
	id, err := q.published()
	if err != nil {
		return nil, err
	}
	if !q.allow("likes:"+q.actor.ID, 60) {
		return nil, limited
	}
	liked := q.Method == "PUT"
	query := "DELETE FROM likes WHERE post_id=? AND actor_id=?"
	if liked {
		query = "INSERT OR IGNORE INTO likes VALUES(?,?)"
	}
	result, err := q.s.visitors.Exec(query, id, q.actor.ID)
	if err != nil {
		return nil, err
	}
	var count int
	if err := q.s.visitors.QueryRow("SELECT count(*) FROM likes WHERE post_id=?", id).Scan(&count); err != nil {
		return nil, err
	}
	if n, _ := result.RowsAffected(); n == 1 {
		q.s.hub.Global("like.update", object{"id": id, "count": count})
	}
	return contracts.Like{Liked: liked, Count: int64(count)}, nil
}
func report(q *request) (any, error) {
	id, err := q.published()
	if err != nil {
		return nil, err
	}
	var in struct{ Reason string }
	if err = q.decode(&in); err != nil {
		return nil, err
	}
	reason, ok := moderation.Clean(in.Reason, 160)
	if !ok {
		return nil, invalid("reason")
	}
	if !q.allow("report:"+q.actor.ID, 20) {
		return nil, limited
	}
	_, err = q.s.visitors.Exec("INSERT OR IGNORE INTO reports VALUES(?,?,?,?,'open')", store.ID(), id, q.actor.ID, reason)
	q.status = 202
	return contracts.ReportReceipt{Accepted: true}, err
}
func queue(q *request) (any, error) {
	rows, err := q.s.visitors.Query(postSelect+`,(SELECT json_group_array(reason) FROM reports WHERE post_id=p.id AND state='open') FROM posts p
 WHERE p.expires_at>? AND (p.state='pending' OR EXISTS(SELECT 1 FROM reports WHERE post_id=p.id AND state='open')) ORDER BY p.created_at,p.id LIMIT 100`, "", "", store.Now())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []any{}
	for rows.Next() {
		var it struct {
			post
			Reports []string `json:"reports"`
		}
		var data []byte
		if err := rows.Scan(append(it.fields(), &data)...); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(data, &it.Reports); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	return object{"items": items}, rows.Err()
}
func decision(q *request) (any, error) {
	var in struct{ Decision, Reason string }
	if err := q.decode(&in); err != nil {
		return nil, err
	}
	reason, ok := moderation.Clean(in.Reason, 160)
	if !ok {
		return nil, invalid("reason")
	}
	switch in.Decision {
	case "approve", "reject", "remove", "mute":
	default:
		return nil, bad
	}
	id := chi.URLParam(q.Request, "id")
	var p post
	var owner string
	err := q.s.visitors.QueryRow(postSelect+",p.owner_id FROM posts p WHERE p.id=? AND p.expires_at>?", "", "", id, store.Now()).Scan(append(p.fields(), &owner)...)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, missing
	}
	if err != nil {
		return nil, err
	}
	err = store.Transaction(q.s.visitors, func(tx *sql.Tx) error {
		if in.Decision == "approve" {
			if _, err := tx.Exec("UPDATE posts SET state='approved' WHERE id=?", id); err != nil {
				return err
			}
			if _, err := tx.Exec("UPDATE reports SET state='resolved' WHERE post_id=?", id); err != nil {
				return err
			}
		} else {
			if in.Decision == "mute" {
				if _, err := tx.Exec("INSERT OR IGNORE INTO muted VALUES(?)", owner); err != nil {
					return err
				}
			}
			if _, err := tx.Exec("DELETE FROM posts WHERE id=?", id); err != nil {
				return err
			}
		}
		return store.Audit(tx, q.actor.ID, "post."+in.Decision, id+" "+reason)
	})
	if err != nil {
		return nil, err
	}
	if in.Decision == "approve" {
		if p.State == "pending" {
			p.State = "approved"
			q.s.addPost(owner, p)
		}
	} else {
		q.s.removePost(id, p.Kind, p.State)
		if in.Decision == "mute" {
			q.s.hub.Mute(owner)
		}
	}
	q.status = 204
	return nil, nil
}

func (s *Server) addPost(actor string, p post) {
	public, mine := p, p
	public.Mine = false
	mine.Mine = true
	s.hub.Post(actor, public, mine)
}
func (s *Server) removePost(id, kind, state string) {
	// Keep a tombstone until the retry window closes. A retry must neither
	// resurrect the text in memory nor create a second copy in the database.
	for key, c := range s.cache {
		if p, ok := c.result.(post); ok && p.ID == id {
			c.result = nil
			c.status = 0
			s.cache[key] = c
		}
	}
	if state == "approved" {
		s.hub.RemovePost(id, kind)
	}
}
func (s *Server) expirePosts(ms int64) {
	rows, err := s.visitors.Query("DELETE FROM posts WHERE expires_at<=? RETURNING id,kind,state", ms)
	if err != nil {
		return
	}
	defer rows.Close()
	for rows.Next() {
		var id, kind, state string
		if rows.Scan(&id, &kind, &state) == nil {
			s.removePost(id, kind, state)
		}
	}
}
