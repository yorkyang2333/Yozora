// Package moderation applies the same plain-text rules to names and posts.
package moderation

import (
	"strings"
	"unicode"

	"github.com/rivo/uniseg"
	"golang.org/x/text/unicode/norm"
)

func Clean(s string, limit int) (string, bool) {
	if len(s) > limit*128 {
		return "", false
	}
	s = norm.NFC.String(strings.TrimSpace(strings.Map(func(r rune) rune {
		switch {
		case r == '\n' || r == '\r' || r == '\t':
			return ' '
		case unicode.IsControl(r) || unicode.In(r, unicode.Cf) && r != '\u200d':
			return -1
		}
		return r
	}, s)))
	if strings.Trim(s, " \u200d") == "" || uniseg.GraphemeClusterCount(s) > limit {
		return "", false
	}
	return s, true
}
func Blocked(alias, body string, keywords []string) bool {
	normalized := strings.ToLower(norm.NFKC.String(alias + " " + body))
	for _, k := range keywords {
		if strings.Contains(normalized, strings.ToLower(norm.NFKC.String(strings.TrimSpace(k)))) {
			return true
		}
	}
	return false
}
