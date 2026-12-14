package main

import (
	"bytes"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

var windowsDrawings string

// A consistent loopback origin lets the existing workspace reopen its saved
// project and drawings through WebView2's normal persistent profile.
const drawingAddress = "127.0.0.1:46176"

func launchDrawings() error {
	_, root, err := generatorRoot()
	if err != nil {
		return err
	}
	cache, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp4", drawingAddress)
	if err != nil {
		return errors.New("Poly Nation Drawings is already open or its local port is in use.")
	}
	defer listener.Close()
	server, url, err := drawingApplication(root, listener.Addr().String())
	if err != nil {
		return err
	}
	go server.Serve(listener)
	defer server.Close()
	return runDrawingWindow(url, filepath.Join(cache, "Poly Nation Drawings", "WebView2"))
}

func drawingApplication(root, address string) (*http.Server, string, error) {
	index, err := os.ReadFile(filepath.Join(root, "index.html"))
	if err != nil {
		return nil, "", fmt.Errorf("Keep the generator folder beside Poly Nation Drawings.exe: %w", err)
	}
	id := make([]byte, 24)
	if _, err := rand.Read(id); err != nil {
		return nil, "", err
	}
	token := hex.EncodeToString(id)
	flag := `<script>window.polyNationNativeDrawing="/__drawing_fills?key=` + token + `";</script><title>`
	index = bytes.Replace(index, []byte("<title>"), []byte(flag), 1)
	mux := http.NewServeMux()
	files := http.FileServer(http.Dir(root))
	valid := func(r *http.Request) bool {
		return r.Host == address && subtle.ConstantTimeCompare([]byte(r.URL.Query().Get("key")), []byte(token)) == 1
	}
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Referrer-Policy", "no-referrer")
		if r.Host != address || r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.NotFound(w, r)
			return
		}
		switch r.URL.Path {
		case "/", "/index.html":
			if !valid(r) {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(index)
		case "/desktop/viewer/version.txt", "/favicon.png", "/Design_Rationale.html", "/Design_Record.html":
			files.ServeHTTP(w, r)
		default:
			if strings.HasPrefix(r.URL.Path, "/src/") || strings.HasPrefix(r.URL.Path, "/assets/") ||
				strings.HasPrefix(r.URL.Path, "/references/") || strings.HasPrefix(r.URL.Path, "/tools/") {
				files.ServeHTTP(w, r)
			} else {
				http.NotFound(w, r)
			}
		}
	})
	slot := make(chan struct{}, 1)
	mux.HandleFunc("/__drawing_fills", func(w http.ResponseWriter, r *http.Request) {
		if !valid(r) || r.Method != http.MethodPost {
			http.NotFound(w, r)
			return
		}
		select {
		case slot <- struct{}{}:
			defer func() { <-slot }()
		case <-r.Context().Done():
			return
		}
		serveNativeFills(w, r)
	})
	return &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second},
		fmt.Sprintf("http://%s/?key=%s", address, token), nil
}
