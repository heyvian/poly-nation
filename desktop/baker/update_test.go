package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type updateTransport func(*http.Request) (*http.Response, error)

func (f updateTransport) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func TestStudioUpdateStaging(t *testing.T) {
	for _, parts := range []int{0, 2} {
		t.Run(fmt.Sprintf("%d-parts", parts), func(t *testing.T) {
			testStudioUpdateStaging(t, parts)
		})
	}
}

func testStudioUpdateStaging(t *testing.T, parts int) {
	t.Helper()
	var bundle bytes.Buffer
	archive := zip.NewWriter(&bundle)
	for _, name := range []string{"Poly Nation Studio.exe", "Poly Nation Studio.pck", "poly-nation-baker.exe", "generator/index.html"} {
		entry, err := archive.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := io.WriteString(entry, name); err != nil {
			t.Fatal(err)
		}
	}
	if err := archive.Close(); err != nil {
		t.Fatal(err)
	}
	release := releaseInfo{Tag: "desktop-v1.10.0", Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(bundle.Bytes())), Parts: parts}
	chunks := map[string][]byte{godotRelease.archive: bundle.Bytes()}
	if parts == 2 {
		half := bundle.Len() / 2
		chunks = map[string][]byte{
			godotRelease.archive + ".part-01": bundle.Bytes()[:half],
			godotRelease.archive + ".part-02": bundle.Bytes()[half:],
		}
	}
	downloads := 0
	client := &http.Client{Transport: updateTransport(func(req *http.Request) (*http.Response, error) {
		var body io.Reader
		if strings.HasSuffix(req.URL.Path, godotRelease.manifest) {
			feed, err := json.Marshal(release)
			if err != nil {
				return nil, err
			}
			body = bytes.NewReader(feed)
		} else {
			downloads++
			chunk, ok := chunks[filepath.Base(req.URL.Path)]
			if !ok {
				return nil, fmt.Errorf("unexpected archive URL %s", req.URL)
			}
			body = bytes.NewReader(chunk)
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(body), Request: req}, nil
	})}
	storage := t.TempDir()
	marker := filepath.Join(storage, "next-version.txt")
	var status []string
	run := func(version string) error {
		return fetchUpdate(version, storage, godotRelease, client, client, func(message string) {
			status = append(status, message)
		})
	}
	if err := run("1.11.0"); err != nil || downloads != 0 {
		t.Fatalf("A downgrade should never download the release: %v", err)
	}
	digest := release.Digest
	release.Digest = "sha256:" + strings.Repeat("0", 64)
	if err := run("1.9.0"); err == nil {
		t.Fatal("An archive with a bad digest was accepted")
	}
	if _, err := os.Stat(marker); !os.IsNotExist(err) {
		t.Fatalf("A rejected update wrote the activation marker: %v", err)
	}
	release.Digest = digest
	status = nil
	if err := run("1.9.0"); err != nil {
		t.Fatal(err)
	}
	tag, err := os.ReadFile(marker)
	if err != nil || string(tag) != release.Tag || !readyRelease(filepath.Join(storage, "versions", release.Tag), godotRelease) {
		t.Fatalf("The verified release was not staged: %s, %v", tag, err)
	}
	if len(status) != 2 {
		t.Fatalf("Missing progress feedback: %v", status)
	}
	if err := run("1.9.0"); err != nil || downloads != 2*len(chunks) {
		t.Fatalf("The already staged release was downloaded again: %v", err)
	}
}
