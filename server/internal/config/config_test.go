package config

import (
	"encoding/json"
	"testing"
	"time"
)

func TestBoundaries(t *testing.T) {
	e := Initial().Event
	midnight := time.Date(2026, 12, 31, 16, 0, 0, 0, time.UTC)
	for _, offset := range []time.Duration{-time.Hour, -time.Millisecond, 0, time.Hour*24 - time.Millisecond} {
		if got := e.Key(midnight.Add(offset), ""); got != "ny@1798732800000" {
			t.Fatal(offset, got)
		}
	}
	if got := e.Key(midnight.Add(time.Hour*24), ""); got != "ny@1830268800000" {
		t.Fatal(got)
	}
	if target, _ := e.Target(midnight.Add(-time.Hour), "Asia/Tokyo"); target != midnight.Add(-time.Hour).UnixMilli() {
		t.Fatal(target)
	}
	e.Mode = "fixed"
	e.TargetMS = midnight.UnixMilli()
	if e.Key(midnight, "Asia/Tokyo") != e.Key(midnight, "Asia/Shanghai") {
		t.Fatal("fixed event should be global")
	}
}
func TestScriptReplacementAndValidation(t *testing.T) {
	var s Script
	const prefix = `{"id":"test","version":1,"durationMs":180000,"cues":[`
	const fx = `{"id":"fx","track":"fx","action":"firework","atMs":120000,"durationMs":5,"args":{}}`
	good := prefix + fx + "]}"
	if err := json.Unmarshal([]byte(good), &s); err != nil || !s.Valid() {
		t.Fatal("rejected valid script")
	}
	s.Cues[0].Args["value"] = 0.8
	if err := json.Unmarshal([]byte(good), &s); err != nil || len(s.Cues[0].Args) != 0 {
		t.Fatal("inherited obsolete argument")
	}
	for _, cue := range []string{
		fx + "," + fx,
		fx + `,{"id":"other","track":"fx","action":"meteor","atMs":120001,"durationMs":10,"args":{}}`,
		`{"id":"a","track":"fx","action":"code","atMs":10,"durationMs":0,"args":{}}`,
		`{"id":"a","track":"fx","action":"meteor","atMs":10,"args":{}}`,
		`{"id":"a","track":"fx","action":"meteor","atMs":10,"durationMs":0,"args":{"value":2}}`,
		`{"id":"a","track":"text","action":"caption","atMs":10,"durationMs":0,"args":{"text":"a\nb"}}`,
	} {
		if err := json.Unmarshal([]byte(prefix+cue+"]}"), &s); err == nil && s.Valid() {
			t.Fatal("accepted invalid script", cue)
		}
	}
}
