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
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const maxProject = 384 << 20
const maxScene = 800 << 20

func main() {
	if len(os.Args) == 4 && os.Args[1] == "--update" {
		if err := stageUpdate(os.Args[2], os.Args[3]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(os.Args) != 3 {
		log.Fatal("usage: poly-nation-baker project.json scene-folder")
	}
	out := os.Args[2]
	if err := os.MkdirAll(out, 0700); err != nil {
		log.Fatal(err)
	}
	if err := bake(os.Args[1], out); err != nil {
		_ = os.WriteFile(filepath.Join(out, "error.txt"), []byte(err.Error()), 0600)
		log.Fatal(err)
	}
}

func findBrowser() (string, error) {
	if path := os.Getenv("POLY_NATION_BROWSER"); path != "" {
		return filepath.Abs(path)
	}
	var choices []string
	if runtime.GOOS == "windows" {
		for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			if root := os.Getenv(env); root != "" {
				for _, file := range []string{"Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"} {
					choices = append(choices, filepath.Join(root, filepath.FromSlash(file)))
				}
			}
		}
	} else {
		choices = []string{"chromium", "google-chrome", "microsoft-edge"}
	}
	for _, path := range choices {
		if found, err := exec.LookPath(path); err == nil {
			return found, nil
		}
	}
	return "", errors.New("Install or repair Microsoft Edge or Google Chrome to open Poly Nation project files.")
}

func bake(project, out string) error {
	project, err := filepath.Abs(project)
	if err != nil {
		return err
	}
	info, err := os.Stat(project)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxProject {
		return errors.New("Choose a readable Poly Nation JSON project under 384 MB.")
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	root := filepath.Join(filepath.Dir(exe), "generator")
	if env := os.Getenv("POLY_NATION_GENERATOR"); env != "" {
		root = env
	}
	index, err := os.ReadFile(filepath.Join(root, "index.html"))
	if err != nil {
		return fmt.Errorf("The project generator is missing from the application folder: %w", err)
	}
	index = bytes.Replace(index, []byte("<title>"), []byte("<script>window.polyNationSceneBake=true;</script><title>"), 1)
	index = bytes.Replace(index, []byte("</body>"), []byte("<script defer src=\"desktop/baker/scene.js\"></script></body>"), 1)
	browser, err := findBrowser()
	if err != nil {
		return err
	}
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
			if strings.HasPrefix(r.URL.Path, "/src/") || strings.HasPrefix(r.URL.Path, "/assets/") || r.URL.Path == "/desktop/baker/scene.js" {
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
		f, err := os.Open(project)
		if err != nil {
			http.Error(w, "Project unavailable", 404)
			return
		}
		defer f.Close()
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.Copy(w, f)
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
			if name == "scene.glb" {
				complete(os.WriteFile(filepath.Join(out, "ready"), []byte("1"), 0600))
			}
		})
	}
	mux.HandleFunc("/__metadata", save("scene.json", 32<<20))
	mux.HandleFunc("/__save", save("project.json", maxProject))
	mux.HandleFunc("/__scene", save("scene.glb", maxScene))
	mux.HandleFunc("/__error", private("POST", func(w http.ResponseWriter, r *http.Request) {
		message, _ := io.ReadAll(io.LimitReader(r.Body, 8192))
		complete(errors.New(string(message)))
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
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	args := []string{"--headless=new", "--disable-gpu", "--disable-extensions", "--no-first-run",
		"--disable-background-networking", "--disk-cache-size=1048576", "--no-default-browser-check",
		"--user-data-dir=" + viewDir, "http://" + listener.Addr().String() + "/?key=" + key}
	if runtime.GOOS != "windows" {
		args = append([]string{"--disable-dev-shm-usage"}, args...)
		if os.Geteuid() == 0 || os.Getenv("POLY_NATION_BAKE_NO_SANDBOX") == "1" {
			args = append([]string{"--no-sandbox"}, args...)
		}
	}
	cmd := exec.CommandContext(ctx, browser, args...)
	if os.Getenv("POLY_NATION_BAKE_DEBUG") == "1" {
		cmd.Stderr = os.Stderr
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	exited := make(chan error, 1)
	go func() { exited <- cmd.Wait() }()
	select {
	case err = <-finished:
		cancel()
		<-exited
	case err = <-exited:
		err = fmt.Errorf("The browser project generator closed before finishing: %v", err)
	case <-ctx.Done():
		err = errors.New("The project took more than five minutes to generate.")
		<-exited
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
