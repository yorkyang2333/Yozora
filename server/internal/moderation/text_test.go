package moderation

import "testing"

func TestNormalize(t *testing.T) {
	if s, ok := Clean(" e\u0301\u0000👩‍🚀 ", 2); !ok || s != "é👩‍🚀" {
		t.Fatal(s)
	}
	if _, ok := Clean("  ", 2); ok {
		t.Fatal("blank accepted")
	}
	if !Blocked("name", "ＡbC", []string{"abc"}) {
		t.Fatal("missed compatibility forms")
	}
}
