//go:build linux || darwin

package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"github.com/yorkyang2333/Yozora/server/internal/realtime"
)

// This is explicitly opt-in. There is no external URL option. Each stage uses
// its own httptest loopback server, SQLite database and anonymous Cookie jars.
func TestLobbyLoad(t *testing.T) {
	duration := os.Getenv("YOZORA_LOAD_SECONDS")
	if duration == "" {
		t.Skip("set YOZORA_LOAD_SECONDS to run the loopback fan-out test")
	}
	seconds, err := strconv.Atoi(duration)
	if err != nil || seconds < 2 || seconds > 600 {
		t.Fatal("expected 2..600 seconds per stage")
	}
	for _, n := range []int{100, 500, 1000} {
		t.Run(strconv.Itoa(n), func(t *testing.T) { exerciseLobby(t, n, seconds) })
	}
}
func usage(t *testing.T) (float64, float64) {
	t.Helper()
	var r syscall.Rusage
	if err := syscall.Getrusage(syscall.RUSAGE_SELF, &r); err != nil {
		t.Fatal(err)
	}
	rss := float64(r.Maxrss)
	if runtime.GOOS == "linux" {
		rss *= 1024
	}
	return float64(r.Utime.Nano()+r.Stime.Nano()) / 1e9, rss / (1024 * 1024)
}
func exerciseLobby(t *testing.T, n, seconds int) {
	h := start(t, t.TempDir())
	conns := make([]*websocket.Conn, n)
	var disconnected, bytesIn, packets atomic.Int64
	var running atomic.Bool
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var readers sync.WaitGroup
	// Each reader owns its slice. Latencies are recorded before decoding,
	// from the client's send timestamp to application receipt on all peers.
	times := make([][]int64, n)
	for i := range conns {
		conn := h.visitor().dial("Asia/Shanghai")
		conns[i] = conn
		receive(t, conn, "snapshot")
		readers.Add(1)
		go func() {
			defer readers.Done()
			for {
				_, b, err := conn.Read(ctx)
				if err != nil {
					if ctx.Err() == nil {
						disconnected.Add(1)
					}
					return
				}
				end := time.Now().UnixMicro()
				if !running.Load() {
					continue
				}
				bytesIn.Add(int64(len(b)))
				var f struct {
					Type    string
					Payload struct{ ClientID string }
				}
				if json.Unmarshal(b, &f) != nil || f.Type != "firework" {
					continue
				}
				sent, _, _ := strings.Cut(f.Payload.ClientID, "-")
				stamp, err := strconv.ParseInt(sent, 10, 64)
				if err != nil {
					continue
				}
				times[i] = append(times[i], end-stamp)
				packets.Add(1)
			}
		}()
	}
	if h.s.hub.Online() != n {
		t.Fatal("wrong unique visitor count")
	}
	time.Sleep(100 * time.Millisecond)
	cpu0, _ := usage(t)
	start := time.Now()
	running.Store(true)
	senders := n / 10
	for msg := 0; msg < senders*seconds; msg++ {
		wake := start.Add(time.Second * time.Duration(msg) / time.Duration(senders))
		time.Sleep(time.Until(wake))
		i := msg % senders
		intent := object{"type": "intent", "clientId": fmt.Sprintf("%d-%d", time.Now().UnixMicro(), i), "payload": realtime.Firework{X: .5, Y: .25, Power: .8, Color: "gold", Shape: "star"}}
		if err := wsjson.Write(ctx, conns[i], intent); err != nil {
			t.Fatal(err)
		}
	}
	time.Sleep(time.Until(start.Add(time.Second*time.Duration(seconds) + 150*time.Millisecond)))
	elapsed := time.Since(start).Seconds()
	cpu1, rss := usage(t)
	high, drops := h.s.hub.QueueStats()
	running.Store(false)
	cancel()
	readers.Wait()
	var all []int64
	for _, batch := range times {
		all = append(all, batch...)
	}
	slices.Sort(all)
	if len(all) == 0 {
		t.Fatal("no broadcasts delivered")
	}
	p95 := float64(all[int(math.Ceil(.95*float64(len(all))))-1]) / 1000
	t.Logf("peers=%d seconds=%d senders=%d sent=%d deliveries=%d payloadMiBps=%.3f p95ms=%.2f cpuCores=%.2f peakRSSMiB=%.1f disconnects=%d queueHighWater=%d dropped=%d", n, seconds, senders, senders*seconds, packets.Load(), float64(bytesIn.Load())/elapsed/(1024*1024), p95, (cpu1-cpu0)/elapsed, rss, disconnected.Load(), high, drops)
	if disconnected.Load() != 0 || drops != 0 || len(all) < n*seconds {
		t.Fatal("lost peers or unexpected deliveries")
	}
}
