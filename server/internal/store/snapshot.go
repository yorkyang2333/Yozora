package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"strings"
)

// Snapshots are logical SQLite dumps. Only these tables can be imported. The
// fixed order preserves foreign keys and excludes sessions and setup secrets.
var tables = []string{"settings", "events", "scripts", "assets", "admins", "posts", "likes", "reports", "muted", "audit"}

type Snapshot map[string][][]any

var ErrSnapshot = errors.New("invalid snapshot")

var guestTables = []string{"posts", "reports", "likes", "muted"}

func (data Snapshot) ContainsGuests() bool {
	for _, table := range guestTables {
		if len(data[table]) > 0 {
			return true
		}
	}
	return false
}
func Export(db *sql.DB, siteOnly bool) (Snapshot, error) {
	out := Snapshot{}
	err := Transaction(db, func(tx *sql.Tx) error {
		for _, table := range tables {
			if siteOnly && slices.Contains(guestTables, table) {
				out[table] = [][]any{}
				continue
			}
			rows, err := tx.Query("SELECT * FROM " + table + " ORDER BY rowid")
			if err != nil {
				return err
			}
			cols, err := rows.Columns()
			if err != nil {
				rows.Close()
				return err
			}
			out[table] = [][]any{}
			for rows.Next() {
				vals := make([]any, len(cols))
				ptrs := make([]any, len(cols))
				for i := range vals {
					ptrs[i] = &vals[i]
				}
				if err := rows.Scan(ptrs...); err != nil {
					rows.Close()
					return err
				}
				out[table] = append(out[table], vals)
			}
			rows.Close()
			if err := rows.Err(); err != nil {
				return err
			}
		}
		return nil
	})
	return out, err
}
func Restore(db *sql.DB, data Snapshot, actor string, siteOnly bool) error {
	if len(data) != len(tables) || len(data["settings"]) != 1 || len(data["admins"]) == 0 {
		return ErrSnapshot
	}
	return Transaction(db, func(tx *sql.Tx) error {
		for _, table := range append(slices.Clone(tables), "sessions", "setup") {
			if siteOnly && slices.Contains(guestTables, table) {
				continue
			}
			if _, err := tx.Exec("DELETE FROM " + table); err != nil {
				return err
			}
		}
		for _, table := range tables {
			if siteOnly && slices.Contains(guestTables, table) {
				continue
			}
			rows, ok := data[table]
			if !ok || rows == nil {
				return ErrSnapshot
			}
			if len(rows) == 0 {
				continue
			}
			cols := len(rows[0])
			if cols == 0 || cols > 32 {
				return ErrSnapshot
			}
			stmt, err := tx.Prepare("INSERT INTO " + table + " VALUES(" + strings.Repeat("?,", cols-1) + "?)")
			if err != nil {
				return err
			}
			defer stmt.Close()
			for _, row := range rows {
				if len(row) != cols {
					return ErrSnapshot
				}
				for i, v := range row {
					switch x := v.(type) {
					case json.Number:
						n, err := x.Int64()
						if err != nil {
							return ErrSnapshot
						}
						row[i] = n
					case int64, string:
					default:
						return ErrSnapshot
					}
				}
				if _, err := stmt.Exec(row...); err != nil {
					return err
				}
			}
		}
		if actor != "" {
			return Audit(tx, actor, "backup.restore", "site")
		}
		return nil
	})
}
