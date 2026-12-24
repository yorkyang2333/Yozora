package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/yorkyang2333/Yozora/server/internal/httpapi"
	"github.com/yorkyang2333/Yozora/server/internal/store"
)

func main() {
	if err := run(os.Args[1:]); err != nil {
		log.Fatal(err)
	}
}
func env(name, fallback string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return fallback
}
func run(args []string) error {
	flags := flag.NewFlagSet("yozora", flag.ContinueOnError)
	dataDir := flags.String("data-dir", env("YOZORA_DATA_DIR", "/data"), "data directory")
	addr := flags.String("listen", env("YOZORA_LISTEN", ":8080"), "HTTP listen address")
	command := ""
	if len(args) > 0 && args[0] == "healthcheck" {
		command = "healthcheck"
		args = args[1:]
	}
	if len(args) > 1 && args[0] == "setup" && args[1] == "reset" {
		command = "reset"
		args = args[2:]
	}
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return errors.New("usage: yozora [healthcheck | setup reset] [--listen addr] [--data-dir dir]")
	}
	_, port, err := net.SplitHostPort(*addr)
	if err != nil {
		return err
	}
	if command == "healthcheck" {
		c := http.Client{Timeout: 2500 * time.Millisecond}
		res, err := c.Get("http://127.0.0.1:" + port + "/readyz")
		if err != nil {
			return err
		}
		defer res.Body.Close()
		if res.StatusCode != 200 {
			return errors.New("not ready")
		}
		return nil
	}
	base := strings.TrimSuffix(os.Getenv("YOZORA_BASE_URL"), "/")
	printSetup := func(token string) {
		if token == "" {
			return
		}
		origin := base
		if origin == "" {
			origin = "http://localhost:" + port
		}
		fmt.Printf("Owner setup (valid for 15 minutes): %s/admin#setup=%s\n", origin, token)
	}
	if command == "reset" {
		db, err := store.Open(*dataDir)
		if err != nil {
			return err
		}
		defer db.Close()
		token, err := store.RenewSetup(db)
		if err != nil {
			return err
		}
		printSetup(token)
		return nil
	}
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		return err
	}
	defer listener.Close()
	_, port, _ = net.SplitHostPort(listener.Addr().String())
	ephemeral, err := strconv.ParseBool(env("YOZORA_EPHEMERAL_VISITORS", "false"))
	if err != nil {
		return errors.New("invalid YOZORA_EPHEMERAL_VISITORS")
	}
	app, token, err := httpapi.OpenWithMode(*dataDir, base, ephemeral)
	if err != nil {
		return err
	}
	defer app.Close()
	printSetup(token)
	srv := &http.Server{Handler: app, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 60 * time.Second, WriteTimeout: 90 * time.Second, IdleTimeout: 75 * time.Second, ErrorLog: log.New(io.Discard, "", 0)}
	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- srv.Serve(listener) }()
	log.Printf("Yozora listening on %s", listener.Addr())
	select {
	case <-ctx.Done():
		shutdown, finish := context.WithTimeout(context.Background(), 8*time.Second)
		defer finish()
		return srv.Shutdown(shutdown)
	case err := <-done:
		return err
	}
}
