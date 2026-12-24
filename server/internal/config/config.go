// Package config describes the persisted, inert site configuration.
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"
	"time"
	_ "time/tzdata"
	"unicode"
	"unicode/utf8"
)

type Event struct {
	ID        string `json:"id"`
	Mode      string `json:"mode"`
	Zone      string `json:"zone"`
	Name      string `json:"name,omitempty"`
	TargetMS  int64  `json:"targetMs,omitempty"`
	EndText   string `json:"endText,omitempty"`
	ScriptRev int64  `json:"scriptRev,omitempty"`
}
type Defaults struct {
	Scene     string `json:"scene"`
	Weather   string `json:"weather"`
	Character bool   `json:"character"`
	Sound     bool   `json:"sound"`
}
type Features struct {
	Interaction bool `json:"interaction"`
	Wishes      bool `json:"wishes"`
	Fireworks   bool `json:"fireworks"`
}
type Cue struct {
	ID       string         `json:"id"`
	At       int            `json:"atMs"`
	Duration int            `json:"durationMs"`
	Track    string         `json:"track"`
	Action   string         `json:"action"`
	Args     map[string]any `json:"args"`
}
type Script struct {
	ID       string `json:"id"`
	Version  int    `json:"version"`
	Duration int    `json:"durationMs"`
	Cues     []Cue  `json:"cues"`
}
type Settings struct {
	Revision   int64             `json:"revision"`
	Event      Event             `json:"event"`
	Defaults   Defaults          `json:"defaults"`
	Features   Features          `json:"features"`
	Moderation string            `json:"moderation,omitempty"`
	Keywords   []string          `json:"keywords,omitempty"`
	Script     *Script           `json:"script,omitempty"`
	Assets     map[string]string `json:"assets,omitempty"`
	AssetRev   int64             `json:"assetRev"`
}

func Initial() Settings {
	return Settings{Revision: 1, Event: Event{ID: "ny", Mode: "annual", Zone: "Asia/Shanghai", ScriptRev: 1}, Defaults: Defaults{Scene: "winter", Weather: "snow", Character: true}, Features: Features{true, true, true}, Moderation: "keyword", AssetRev: 1}
}
func (s Settings) Public() Settings { s.Moderation = ""; s.Keywords = nil; return s }
func (s Settings) JSON() []byte     { b, _ := json.Marshal(s); return b }
func ValidScene(v string) bool      { return v == "winter" || v == "coast" }
func ValidWeather(v string) bool    { return v == "clear" || v == "snow" || v == "rain" }
func (s Settings) Validate() string {
	e := s.Event
	if !id.MatchString(e.ID) || e.Zone == "" || e.Zone == "Local" {
		return "target"
	}
	if _, err := time.LoadLocation(e.Zone); err != nil {
		return "target"
	}
	if e.Mode != "annual" && (e.Mode != "fixed" || e.TargetMS < 1 || e.TargetMS > 253402300799999 || strings.TrimSpace(e.Name) == "") {
		return "target"
	}
	if utf8.RuneCountInString(e.Name) > 80 || utf8.RuneCountInString(e.EndText) > 160 {
		return "target"
	}
	if !ValidScene(s.Defaults.Scene) || !ValidWeather(s.Defaults.Weather) {
		return "invalid"
	}
	if !slices.Contains([]string{"manual", "keyword"}, s.Moderation) || len(s.Keywords) > 512 {
		return "keyword"
	}
	for _, w := range s.Keywords {
		if strings.TrimSpace(w) == "" || len(w) > 256 {
			return "keyword"
		}
	}
	if s.Script != nil && !s.Script.Valid() {
		return "script"
	}
	return ""
}

var id = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)
var actions = map[string]string{"pan": "camera", "flash": "light", "firework": "fx", "meteor": "fx", "bell": "audio", "tick": "audio", "caption": "text"}

func (s Script) Valid() bool {
	if s.Version != 1 || s.Duration != 180000 || !id.MatchString(s.ID) || s.Cues == nil || len(s.Cues) > 256 {
		return false
	}
	for i, c := range s.Cues {
		if !id.MatchString(c.ID) || c.At < 0 || c.At >= s.Duration || c.Duration < 0 || c.Duration > s.Duration-c.At || c.Track == "" || actions[c.Action] != c.Track || c.Args == nil {
			return false
		}
		if c.Action == "caption" {
			t, ok := c.Args["text"].(string)
			if !ok || len(c.Args) != 1 || strings.TrimSpace(t) == "" || utf8.RuneCountInString(t) > 80 || strings.IndexFunc(t, unicode.IsControl) >= 0 {
				return false
			}
		} else {
			for k, v := range c.Args {
				n, ok := v.(float64)
				if k != "value" || !ok || math.IsNaN(n) || n < 0 || n > 1 {
					return false
				}
			}
		}
		for _, prev := range s.Cues[:i] {
			if prev.ID == c.ID || (prev.Track == c.Track && c.At < prev.At+max(prev.Duration, 1) && prev.At < c.At+max(c.Duration, 1)) {
				return false
			}
		}
	}
	return true
}

// Target returns a zone's active New Year until its full 24-hour celebration ends.
func (e Event) Target(now time.Time, zone string) (int64, error) {
	if e.Mode == "fixed" {
		return e.TargetMS, nil
	}
	if zone == "" {
		zone = e.Zone
	}
	if zone == "Local" {
		return 0, fmt.Errorf("invalid zone")
	}
	loc, err := time.LoadLocation(zone)
	if err != nil {
		return 0, err
	}
	year := now.In(loc).Year()
	t := time.Date(year, 1, 1, 0, 0, 0, 0, loc)
	if !now.Before(t.Add(24 * time.Hour)) {
		t = time.Date(year+1, 1, 1, 0, 0, 0, 0, loc)
	}
	return t.UnixMilli(), nil
}
func (e Event) Key(now time.Time, zone string) string {
	target, err := e.Target(now, zone)
	if err != nil {
		return ""
	}
	return fmt.Sprintf("%s@%d", e.ID, target)
}

var ErrScript = errors.New("invalid script")

// Replace script data as a single value. In-place JSON merging would keep
// omitted args from the preceding revision in the same cue slot.
func (s *Script) UnmarshalJSON(data []byte) error {
	type script Script
	var next script
	d := json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if d.Decode(&next) != nil {
		return ErrScript
	}
	*s = Script(next)
	return nil
}
func (c *Cue) UnmarshalJSON(data []byte) error {
	type cue Cue
	next := cue{At: -1, Duration: -1}
	d := json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if d.Decode(&next) != nil {
		return ErrScript
	}
	*c = Cue(next)
	return nil
}
