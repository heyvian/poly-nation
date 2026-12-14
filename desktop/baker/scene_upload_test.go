package main

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestSceneUpload(t *testing.T) {
	folder := t.TempDir()
	for _, name := range []string{"scene.json", "project.json"} {
		if err := os.WriteFile(filepath.Join(folder, name), []byte("{}"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	upload := &sceneUpload{folder: folder}
	defer upload.close()
	payload := []byte("geometry bytes")
	scene := make([]byte, 12+len(payload))
	copy(scene, "glTF")
	binary.LittleEndian.PutUint32(scene[4:8], 2)
	copy(scene[12:], payload)
	binary.LittleEndian.PutUint32(scene[8:12], uint32(len(scene)))
	send := func(offset, total int, body []byte, status int) {
		t.Helper()
		testResponse := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, fmt.Sprintf("/?offset=%d&total=%d", offset, total), bytes.NewReader(body))
		upload.writeChunk(testResponse, request)
		if testResponse.Code != status {
			t.Fatalf("Chunk at %d returned %d, expected %d: %s", offset, testResponse.Code, status, testResponse.Body.String())
		}
	}
	send(12, len(scene), scene[12:], http.StatusConflict)
	send(0, maxScene+1, scene, http.StatusRequestEntityTooLarge)
	send(0, len(scene), scene[:12], http.StatusNoContent)
	send(0, len(scene), scene[:12], http.StatusNoContent)
	send(8, len(scene), scene[8:], http.StatusConflict)
	if err := upload.publish(); err == nil {
		t.Fatal("Incomplete transfer was accepted")
	}
	if _, err := os.Stat(filepath.Join(folder, "ready")); !os.IsNotExist(err) {
		t.Fatalf("Incomplete transfer wrote the ready marker: %v", err)
	}
	upload.close()
	send(0, len(scene), scene[:12], http.StatusNoContent)
	send(12, len(scene), scene[12:], http.StatusNoContent)
	if err := upload.publish(); err != nil {
		t.Fatal(err)
	}
	result, err := os.ReadFile(filepath.Join(folder, "scene.glb"))
	if err != nil || !bytes.Equal(result, scene) {
		t.Fatalf("Native scene changed during transfer: %v", err)
	}
	if marker, err := os.ReadFile(filepath.Join(folder, "ready")); err != nil || string(marker) != "1" {
		t.Fatalf("Complete transfer did not write the ready marker: %v", err)
	}
}
