// The project solver runs once in an isolated browser process. The Windows
// viewer owns rendering, physics, files and interaction after the bake.
package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"
)

const maxProject = 384 << 20
const maxScene = 800 << 20
const bakeTimeout = 12 * time.Minute

var bakeStages = map[string]string{
	"layout":       "fitting the building and site",
	"routes":       "routing visitors and wildlife",
	"context":      "preparing the city context",
	"geometry":     "packing the native geometry",
	"presentation": "preparing plans and presentation views",
	"save":         "writing the scene cache",
}

var windowsSetup string

func main() {
	if windowsDrawings == "yes" {
		if err := launchDrawings(); err != nil {
			reportDrawingStartup(err)
		}
		return
	}
	if windowsSetup == "yes" {
		setupStudio()
		return
	}
	if (len(os.Args) == 3 && os.Args[1] == "--studio-host") ||
		(len(os.Args) == 4 && os.Args[1] == "--edit-project") {
		owner := ""
		if os.Args[1] == "--edit-project" {
			owner = os.Args[3]
		}
		if err := hostStudio(os.Args[2], owner); err != nil {
			_ = os.WriteFile(filepath.Join(os.Args[2], "host-error.txt"), []byte(err.Error()), 0600)
			log.Fatal(err)
		}
		return
	}
	if len(os.Args) == 4 && os.Args[1] == "--webview-bake" {
		if err := runEmbedded(os.Args[2], os.Args[3]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if (len(os.Args) == 4 || len(os.Args) == 5) && os.Args[1] == "--update" {
		var report func(string)
		if len(os.Args) == 5 {
			report = func(message string) { _ = os.WriteFile(os.Args[4], []byte(message), 0600) }
		}
		if err := stageUpdate(os.Args[2], os.Args[3], godotRelease, report); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(os.Args) == 4 && os.Args[1] == "--update-unreal" {
		if err := stageUpdate(os.Args[2], os.Args[3], unrealRelease, nil); err != nil {
			log.Fatal(err)
		}
		return
	}
	exchange := len(os.Args) == 4 && os.Args[3] == "--exchange"
	live := exchange || len(os.Args) == 4 && os.Args[3] == "--live"
	if len(os.Args) != 3 && !live {
		log.Fatal("usage: poly-nation-baker project.json scene-folder [--live|--exchange]")
	}
	out := os.Args[2]
	if err := os.MkdirAll(out, 0700); err != nil {
		log.Fatal(err)
	}
	if err := bake(os.Args[1], out, live, exchange); err != nil {
		_ = os.WriteFile(filepath.Join(out, "error.txt"), []byte(err.Error()), 0600)
		log.Fatal(err)
	}
}

func bake(project, out string, live, exchange bool) error {
	project, err := filepath.Abs(project)
	if err != nil {
		return err
	}
	info, err := os.Stat(project)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxProject {
		return errors.New("Choose a readable Poly Nation JSON project under 384 MB.")
	}
	exe, root, err := generatorRoot()
	if err != nil {
		return err
	}
	index, err := os.ReadFile(filepath.Join(root, "index.html"))
	if err != nil {
		return fmt.Errorf("The project generator is missing from the application folder: %w", err)
	}
	index = bytes.Replace(index, []byte("<title>"), []byte("<script>window.polyNationSceneBake=true;</script><title>"), 1)
	if live {
		index = bytes.Replace(index, []byte("</body>"), []byte("<script>window.polyNationNativeLife=true;</script><script defer src=\"desktop/baker/life.js\"></script></body>"), 1)
	}
	if exchange {
		index = bytes.Replace(index, []byte("</body>"), []byte("<script>window.polyNationPresentationExchange=true;</script></body>"), 1)
	}
	index = bytes.Replace(index, []byte("</body>"), []byte("<script defer src=\"desktop/baker/scene.js\"></script></body>"), 1)
	secret := make([]byte, 24)
	if _, err := rand.Read(secret); err != nil {
		return err
	}
	key := hex.EncodeToString(secret)
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	finished := make(chan error, 1)
	opened := make(chan struct{}, 1)
	var phase atomic.Pointer[string]
	progress := filepath.Join(out, "progress.txt")
	_ = os.Remove(progress)
	defer os.Remove(progress)
	scene := &sceneUpload{folder: out}
	defer scene.close()
	complete := func(err error) {
		select {
		case finished <- err:
		default:
		}
	}
	mux := http.NewServeMux()
	files := http.FileServer(http.Dir(root))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/", "/index.html":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Content-Security-Policy", "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'")
			_, _ = w.Write(index)
		default:
			if strings.HasPrefix(r.URL.Path, "/src/") || strings.HasPrefix(r.URL.Path, "/assets/") ||
				r.URL.Path == "/desktop/baker/scene.js" || (live && r.URL.Path == "/desktop/baker/life.js") {
				files.ServeHTTP(w, r)
			} else {
				http.NotFound(w, r)
			}
		}
	})
	private := func(method string, handler http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Method != method || subtle.ConstantTimeCompare([]byte(r.URL.Query().Get("key")), []byte(key)) != 1 {
				http.NotFound(w, r)
				return
			}
			handler(w, r)
		}
	}
	mux.HandleFunc("/__project", private("GET", func(w http.ResponseWriter, r *http.Request) {
		// A fallback browser must begin with an empty geometry transfer.
		scene.close()
		select {
		case opened <- struct{}{}:
		default:
		}
		f, err := os.Open(project)
		if err != nil {
			http.Error(w, "Project unavailable", 404)
			return
		}
		defer f.Close()
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.Copy(w, f)
	}))
	mux.HandleFunc("/__stage", private("POST", func(w http.ResponseWriter, r *http.Request) {
		name, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 32))
		label, known := bakeStages[string(name)]
		if err != nil || !known {
			http.Error(w, "Unknown build stage", http.StatusBadRequest)
			return
		}
		phase.Store(&label)
		_ = os.WriteFile(progress, []byte(label), 0600)
		w.WriteHeader(http.StatusNoContent)
	}))
	save := func(name string, limit int64) http.HandlerFunc {
		return private("POST", func(w http.ResponseWriter, r *http.Request) {
			err := receive(filepath.Join(out, name), http.MaxBytesReader(w, r.Body, limit))
			if err != nil {
				http.Error(w, "Write failed", 500)
				complete(err)
				return
			}
			w.WriteHeader(http.StatusNoContent)
		})
	}
	mux.HandleFunc("/__metadata", save("scene.json", 32<<20))
	mux.HandleFunc("/__save", save("project.json", maxProject))
	mux.HandleFunc("/__scene", private("POST", scene.writeChunk))
	mux.HandleFunc("/__ready", private("POST", func(w http.ResponseWriter, r *http.Request) {
		if err := scene.publish(); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			complete(err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		complete(nil)
	}))
	mux.HandleFunc("/__error", private("POST", func(w http.ResponseWriter, r *http.Request) {
		message, _ := io.ReadAll(io.LimitReader(r.Body, 8192))
		if r.URL.Query().Get("kind") == "connection" {
			complete(&rendererConnectionError{message: string(message)})
		} else {
			complete(errors.New(string(message)))
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	defer server.Close()
	go func() { _ = server.Serve(listener) }()

	viewDir, err := os.MkdirTemp("", "polynation-bake-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(viewDir)
	ctx, cancel := context.WithTimeout(context.Background(), bakeTimeout)
	defer cancel()
	err = waitForProject(ctx, exe, viewDir, "http://"+listener.Addr().String()+"/?key="+key, opened, finished)
	if errors.Is(err, context.DeadlineExceeded) {
		if stage := phase.Load(); stage != nil {
			return fmt.Errorf("Generation timed out while %s.", *stage)
		}
		return errors.New("Generation timed out while reading the project.")
	}
	return err
}

func receive(path string, source io.Reader) error {
	file, err := os.CreateTemp(filepath.Dir(path), "receive-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, copyErr := io.Copy(file, source)
	closeErr := file.Close()
	if copyErr != nil {
		return copyErr
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(file.Name(), path)
}

// Match the integrity check of a release asset before staging it for restart.
func sha256File(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	hash := sha256.New()
	_, err = io.Copy(hash, f)
	return "sha256:" + hex.EncodeToString(hash.Sum(nil)), err
}
