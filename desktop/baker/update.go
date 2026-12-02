package main

import (
	"archive/zip"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const studioChannel = "https://raw.githubusercontent.com/heyvian/poly-nation/desktop-distribution/"

type releaseChannel struct {
	manifest, prefix, archiveBase, archive, executable string
	compressedLimit                                    int64
	installedLimit                                     uint64
}

var godotRelease = releaseChannel{
	"windows-latest.json", "desktop-v", studioChannel,
	"Poly-Nation-Studio-Windows-x64.zip", "Poly Nation Studio.exe", 240 << 20, 800 << 20,
}

// Each engine has its own update channel so a Studio update never silently changes engines.
var unrealRelease = releaseChannel{
	"unreal-windows-latest.json", "unreal-v", "https://github.com/heyvian/poly-nation/releases/download/",
	"Poly-Nation-Studio-Unreal-Windows-x64.zip", "PolyNationUnreal.exe", 2 << 30, 12 << 30,
}

var releaseVersion = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+$`)

type releaseInfo struct {
	Tag    string `json:"tag"`
	Digest string `json:"digest"`
}

func version(s string) [3]int {
	var output [3]int
	for i, field := range strings.Split(s, ".") {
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
func stageUpdate(installed, storage string, channel releaseChannel) error {
	if runtime.GOOS != "windows" {
		return nil
	}
	client := &http.Client{Timeout: 15 * time.Second}
	req, err := http.NewRequest("GET", studioChannel+channel.manifest+"?t="+strconv.FormatInt(time.Now().Unix(), 10), nil)
	if err != nil {
		return err
	}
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
	releaseNumber := strings.TrimPrefix(release.Tag, channel.prefix)
	if releaseNumber == release.Tag || !releaseVersion.MatchString(releaseNumber) || !newer(releaseNumber, installed) {
		return nil
	}
	if !strings.HasPrefix(release.Digest, "sha256:") || len(release.Digest) != 71 {
		return fmt.Errorf("the release feed did not contain a SHA-256 digest")
	}
	target := filepath.Join(storage, "versions", release.Tag)
	entry := filepath.Join(target, channel.executable)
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
	download, err := (&http.Client{Timeout: 20 * time.Minute}).Get(channel.archiveBase + release.Tag + "/" + channel.archive)
	if err != nil {
		return err
	}
	defer download.Body.Close()
	host := download.Request.URL.Hostname()
	if download.StatusCode != 200 || download.Request.URL.Scheme != "https" ||
		(host != "raw.githubusercontent.com" && host != "github.com" && host != "release-assets.githubusercontent.com" && host != "objects.githubusercontent.com") {
		return fmt.Errorf("the release archive could not be retrieved securely")
	}
	archive := filepath.Join(draft, "release.zip")
	if err := receive(archive, io.LimitReader(download.Body, channel.compressedLimit)); err != nil {
		return err
	}
	if digest, err := sha256File(archive); err != nil || digest != release.Digest {
		return fmt.Errorf("the release archive did not match its published SHA-256 digest")
	}
	unpacked := filepath.Join(draft, "app")
	if err := unpackRelease(archive, unpacked, channel.installedLimit); err != nil {
		return err
	}
	if _, err := os.Stat(filepath.Join(unpacked, channel.executable)); err != nil {
		return fmt.Errorf("the release archive is missing the Studio executable")
	}
	if err := os.Rename(unpacked, target); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(storage, "next-version.txt"), []byte(release.Tag), 0600)
}

func unpackRelease(archive, destination string, limit uint64) error {
	bundle, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer bundle.Close()
	var size uint64
	for _, entry := range bundle.File {
		name := filepath.FromSlash(entry.Name)
		if !filepath.IsLocal(name) || entry.UncompressedSize64 > limit-size || entry.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("the release archive contains an invalid entry")
		}
		size += entry.UncompressedSize64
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
