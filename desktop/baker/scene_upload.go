package main

import (
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
)

// Keep this limit aligned with desktopSceneChunkBytes in scene.js.
const sceneChunkLimit = 8 << 20

type sceneUpload struct {
	folder          string
	mu              sync.Mutex
	file            *os.File
	received, total int64
}

func (s *sceneUpload) writeChunk(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	offset, offsetErr := strconv.ParseInt(query.Get("offset"), 10, 64)
	total, totalErr := strconv.ParseInt(query.Get("total"), 10, 64)
	if total > maxScene {
		http.Error(w, "The native scene exceeds the 800 MiB cache limit.", http.StatusRequestEntityTooLarge)
		return
	}
	if offsetErr != nil || totalErr != nil || offset < 0 || total < 12 || offset >= total {
		http.Error(w, "Invalid native scene range.", http.StatusBadRequest)
		return
	}
	chunk, err := io.ReadAll(http.MaxBytesReader(w, r.Body, sceneChunkLimit))
	if err != nil || len(chunk) == 0 || int64(len(chunk)) > total-offset {
		http.Error(w, "Invalid native scene chunk.", http.StatusBadRequest)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	end := offset + int64(len(chunk))
	if s.total != 0 && s.total != total || offset > s.received || offset < s.received && end > s.received {
		http.Error(w, "Unexpected native scene offset.", http.StatusConflict)
		return
	}
	// A lost response may cause the client to resend a completed chunk.
	if end <= s.received {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if s.file == nil {
		s.file, err = os.CreateTemp(s.folder, ".scene-*.glb")
		if err != nil {
			http.Error(w, fmt.Sprintf("The native scene cache could not be opened: %v", err), http.StatusInternalServerError)
			return
		}
		s.total = total
	}
	if _, err := s.file.WriteAt(chunk, offset); err != nil {
		http.Error(w, fmt.Sprintf("The native scene cache could not be written: %v", err), http.StatusInternalServerError)
		return
	}
	s.received = end
	w.WriteHeader(http.StatusNoContent)
}

func (s *sceneUpload) publish() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.file == nil || s.received != s.total {
		return errors.New("The native scene transfer did not finish.")
	}
	for _, name := range []string{"scene.json", "project.json"} {
		info, err := os.Stat(filepath.Join(s.folder, name))
		if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
			return fmt.Errorf("The native scene cache is missing %s.", name)
		}
	}
	var header [12]byte
	if _, err := s.file.ReadAt(header[:], 0); err != nil ||
		string(header[:4]) != "glTF" || binary.LittleEndian.Uint32(header[4:8]) != 2 ||
		int64(binary.LittleEndian.Uint32(header[8:12])) != s.total {
		return errors.New("The native scene file is incomplete or invalid.")
	}
	path := s.file.Name()
	defer os.Remove(path)
	if err := s.file.Close(); err != nil {
		return err
	}
	s.file = nil
	if err := os.Rename(path, filepath.Join(s.folder, "scene.glb")); err != nil {
		return fmt.Errorf("The complete native scene could not be saved: %w", err)
	}
	if err := receive(filepath.Join(s.folder, "ready"), strings.NewReader("1")); err != nil {
		return fmt.Errorf("The scene cache could not be marked ready: %w", err)
	}
	return nil
}

func (s *sceneUpload) close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.file != nil {
		path := s.file.Name()
		_ = s.file.Close()
		_ = os.Remove(path)
		s.file = nil
	}
	s.received, s.total = 0, 0
}
