package main

import (
	"archive/zip"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const projectReleases = "https://api.github.com/repos/heyvian/poly-nation/releases/latest"
const distribution = "Poly-Nation-Studio-Windows-x64.zip"
const studioExe = "Poly Nation Studio.exe"

type releaseInfo struct {
	Tag    string `json:"tag_name"`
	Assets []struct {
		Name   string `json:"name"`
		URL    string `json:"browser_download_url"`
		Digest string `json:"digest"`
	} `json:"assets"`
}

func version(s string) [3]int {
	var output [3]int
	for i, field := range strings.Split(strings.TrimPrefix(s, "desktop-v"), ".") {
		if i == 3 {
			return [3]int{}
		}
		n, err := strconv.Atoi(field)
		if err != nil || n < 0 {
			return [3]int{}
		}
		output[i] = n
	}
	return output
}

func newer(next, installed string) bool {
	a, b := version(next), version(installed)
	for i := range a {
		if a[i] != b[i] {
			return a[i] > b[i]
		}
	}
	return false
}

// Stage a complete version in user storage. A running Windows executable can
// stay where it is, and the previous version remains available for recovery.
func stageUpdate(installed, storage string) error {
	if runtime.GOOS != "windows" {
		return nil
	}
	client := &http.Client{Timeout: 2 * time.Minute}
	req, err := http.NewRequest("GET", projectReleases, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	response, err := client.Do(req)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode == 404 {
		return nil
	}
	if response.StatusCode != 200 {
		return fmt.Errorf("release lookup returned %s", response.Status)
	}
	var release releaseInfo
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&release); err != nil {
		return err
	}
	if !strings.HasPrefix(release.Tag, "desktop-v") || !newer(release.Tag, installed) {
		return nil
	}
	for _, asset := range release.Assets {
		origin := "https://github.com/heyvian/poly-nation/releases/download/" + release.Tag + "/"
		if asset.Name != distribution || asset.URL != origin+distribution ||
			!strings.HasPrefix(asset.Digest, "sha256:") || len(asset.Digest) != 71 {
			continue
		}
		target := filepath.Join(storage, "versions", release.Tag)
		entry := filepath.Join(target, studioExe)
		if _, err := os.Stat(entry); err == nil {
			return os.WriteFile(filepath.Join(storage, "next-version.txt"), []byte(release.Tag), 0600)
		}
		if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
			return err
		}
		draft, err := os.MkdirTemp(filepath.Dir(target), ".update-")
		if err != nil {
			return err
		}
		defer os.RemoveAll(draft)
		download, err := client.Get(asset.URL)
		if err != nil {
			return err
		}
		defer download.Body.Close()
		if download.StatusCode != 200 || download.Request.URL.Scheme != "https" ||
			(download.Request.URL.Host != "release-assets.githubusercontent.com" && download.Request.URL.Host != "github.com") {
			return fmt.Errorf("the release archive could not be retrieved securely")
		}
		archive := filepath.Join(draft, "release.zip")
		if err := receive(archive, io.LimitReader(download.Body, 240<<20)); err != nil {
			return err
		}
		if digest, err := sha256File(archive); err != nil || digest != asset.Digest {
			return fmt.Errorf("the release archive did not match its published SHA-256 digest")
		}
		unpacked := filepath.Join(draft, "app")
		if err := unpackRelease(archive, unpacked); err != nil {
			return err
		}
		if _, err := os.Stat(filepath.Join(unpacked, studioExe)); err != nil {
			return fmt.Errorf("the release archive is missing the Studio executable")
		}
		if err := os.Rename(unpacked, target); err != nil {
			return err
		}
		return os.WriteFile(filepath.Join(storage, "next-version.txt"), []byte(release.Tag), 0600)
	}
	return nil
}

func unpackRelease(archive, destination string) error {
	bundle, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer bundle.Close()
	var size uint64
	for _, entry := range bundle.File {
		name := filepath.FromSlash(entry.Name)
		size += entry.UncompressedSize64
		if !filepath.IsLocal(name) || size > 800<<20 || entry.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("the release archive contains an invalid entry")
		}
		path := filepath.Join(destination, name)
		if entry.FileInfo().IsDir() {
			if err := os.MkdirAll(path, 0700); err != nil {
				return err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return err
		}
		source, err := entry.Open()
		if err != nil {
			return err
		}
		err = receive(path, source)
		source.Close()
		if err != nil {
			return err
		}
	}
	return nil
}
