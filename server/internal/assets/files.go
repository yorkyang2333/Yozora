// Package assets stores decoded, content-addressed media under a single root.
package assets

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"

	"github.com/hajimehoshi/go-mp3"
	_ "golang.org/x/image/webp"
)

const MaxAudio = 20 << 20
const MaxImage = 12 << 20
const MaxTotal = 96 << 20

var ErrMedia = errors.New("invalid media")
var filename = regexp.MustCompile(`^[0-9a-f]{64}\.(png|jpeg|webp|mp3)$`)

func ValidName(name string) bool { return filename.MatchString(name) }
func ValidKind(kind string) bool {
	return slices.Contains([]string{"winter", "winter-mobile", "coast", "coast-mobile", "girl", "girl-coast", "music"}, kind)
}
func Sum(data []byte) string { sum := sha256.Sum256(data); return hex.EncodeToString(sum[:]) }
func Inspect(kind string, data []byte) (string, error) {
	if !ValidKind(kind) || len(data) == 0 {
		return "", ErrMedia
	}
	if kind == "music" {
		if len(data) > MaxAudio {
			return "", ErrMedia
		}
		d, err := mp3.NewDecoder(bytes.NewReader(data))
		if err != nil || d.SampleRate() <= 0 {
			return "", ErrMedia
		}
		limit := int64(4 * d.SampleRate() * 30 * 60)
		if d.Length() <= 0 || d.Length() > limit {
			return "", ErrMedia
		}
		n, err := io.Copy(io.Discard, io.LimitReader(d, limit+1))
		if err != nil || n <= 0 || n > limit {
			return "", ErrMedia
		}
		return Sum(data) + ".mp3", nil
	}
	if len(data) > MaxImage {
		return "", ErrMedia
	}
	meta, f, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || !slices.Contains([]string{"png", "jpeg", "webp"}, f) {
		return "", ErrMedia
	}
	if meta.Width <= 0 || meta.Height <= 0 || meta.Width > 8192 || meta.Height > 8192 || meta.Width*meta.Height > 16*1024*1024 {
		return "", ErrMedia
	}
	if _, _, err = image.Decode(bytes.NewReader(data)); err != nil {
		return "", ErrMedia
	}
	return Sum(data) + "." + f, nil
}
func Path(dir, name string) string { return filepath.Join(dir, "uploads", name) }
func Put(dir, name string, data []byte) error {
	if !ValidName(name) || Sum(data) != name[:64] {
		return ErrMedia
	}
	target := Path(dir, name)
	if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(target), ".upload-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), target)
}
func Read(dir, name string) ([]byte, error) {
	if !ValidName(name) {
		return nil, ErrMedia
	}
	f, err := os.Open(Path(dir, name))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, MaxAudio+1))
	if err != nil || len(data) > MaxAudio || Sum(data) != name[:64] {
		return nil, ErrMedia
	}
	return data, nil
}
