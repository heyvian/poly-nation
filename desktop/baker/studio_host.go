package main

import (
	"bytes"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

func generatorRoot() (exe, root string, err error) {
	exe, err = os.Executable()
	root = os.Getenv("POLY_NATION_GENERATOR")
	if root == "" {
		root = filepath.Join(filepath.Dir(exe), "generator")
	}
	return
}

// Both desktop views use the same bundled workspace. Only the authenticated
// loopback page can read the current project or apply changes to it.
func hostStudio(session, owner string) error {
	_, root, err := generatorRoot()
	if err != nil {
		return err
	}
	index, err := os.ReadFile(filepath.Join(root, "index.html"))
	if err != nil {
		return err
	}
	index = bytes.Replace(index, []byte("</body>"), []byte("<script defer src=\"desktop/baker/studio_host.js\"></script></body>"), 1)
	editing := owner != ""
	if editing {
		index = bytes.Replace(index, []byte("<title>"), []byte("<script>window.polyNationProjectEditor=true;</script><title>"), 1)
	}
	id := make([]byte, 24)
	if _, err := rand.Read(id); err != nil {
		return err
	}
	token := hex.EncodeToString(id)
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer listener.Close()
	mux := http.NewServeMux()
	finished := make(chan struct{})
	var finish sync.Once
	files := http.FileServer(http.Dir(root))
	valid := func(req *http.Request, method string) bool {
		return req.Method == method && subtle.ConstantTimeCompare([]byte(req.URL.Query().Get("key")), []byte(token)) == 1
	}
	mux.HandleFunc("/", func(out http.ResponseWriter, req *http.Request) {
		out.Header().Set("Referrer-Policy", "no-referrer")
		switch req.URL.Path {
		case "/", "/index.html":
			if !valid(req, "GET") {
				http.NotFound(out, req)
				return
			}
			out.Header().Set("Cache-Control", "no-store")
			out.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = out.Write(index)
		default:
			if strings.HasPrefix(req.URL.Path, "/assets/") || strings.HasPrefix(req.URL.Path, "/src/") ||
				strings.HasPrefix(req.URL.Path, "/references/") || strings.HasPrefix(req.URL.Path, "/tools/") ||
				req.URL.Path == "/desktop/baker/studio_host.js" || req.URL.Path == "/desktop/viewer/version.txt" ||
				req.URL.Path == "/favicon.png" {
				files.ServeHTTP(out, req)
			} else {
				http.NotFound(out, req)
			}
		}
	})
	mux.HandleFunc("/__incoming_project", func(out http.ResponseWriter, req *http.Request) {
		if !valid(req, "GET") {
			http.NotFound(out, req)
			return
		}
		out.Header().Set("Cache-Control", "no-store")
		out.Header().Set("Content-Type", "application/json")
		http.ServeFile(out, req, filepath.Join(session, "incoming.json"))
	})
	apply := "/__view_in_unreal"
	if editing {
		apply = "/__apply_project"
	}
	mux.HandleFunc(apply, func(out http.ResponseWriter, req *http.Request) {
		if !valid(req, "POST") {
			http.NotFound(out, req)
			return
		}
		if err := receive(filepath.Join(session, "scene-request.json"), http.MaxBytesReader(out, req.Body, maxProject)); err != nil {
			http.Error(out, "Could not queue the project.", http.StatusBadRequest)
			return
		}
		out.WriteHeader(http.StatusNoContent)
		if editing {
			finish.Do(func() { close(finished) })
		}
	})
	if editing {
		mux.HandleFunc("/__cancel_project", func(out http.ResponseWriter, req *http.Request) {
			if !valid(req, "POST") {
				http.NotFound(out, req)
				return
			}
			out.WriteHeader(http.StatusNoContent)
			finish.Do(func() { close(finished) })
		})
	}
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	url := fmt.Sprintf("http://%s/?key=%s", listener.Addr(), token)
	if editing {
		url += "&load=1&engine=studio"
	}
	if err := os.WriteFile(filepath.Join(session, "workspace-url.txt"), []byte(url), 0600); err != nil {
		return err
	}
	if !editing {
		return server.Serve(listener)
	}
	go server.Serve(listener)
	defer server.Close()
	return runProjectEditor(url, filepath.Join(filepath.Dir(session), "project-editor-runtime"), owner, finished)
}
