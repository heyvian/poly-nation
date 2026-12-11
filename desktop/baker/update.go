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
const studioReleaseAssets = "https://github.com/heyvian/poly-nation/releases/download/"
const studioArchiveParts = 8

type releaseChannel struct {
	manifest, prefix, archiveBase, archive, executable string
	compressedLimit                                    int64
	installedLimit                                     uint64
}

var godotRelease = releaseChannel{
	"windows-package-latest.json", "desktop-v", studioChannel,
	"Poly-Nation-Studio-Windows-x64.zip", "Poly Nation Studio.exe", studioArchiveParts * 75 << 20, 800 << 20,
}

// Each engine has its own update channel so a Studio update never silently changes engines.
var unrealRelease = releaseChannel{
	"unreal-windows-latest.json", "unreal-v", studioReleaseAssets,
	"Poly-Nation-Studio-Unreal-Windows-x64.zip", "PolyNationUnreal.exe", 2 << 30, 12 << 30,
}

var releaseVersion = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+$`)
var releaseDigest = regexp.MustCompile(`^sha256:[a-f0-9]{64}$`)

type releaseInfo struct {
	Tag    string `json:"tag"`
	Digest string `json:"digest"`
	Parts  int    `json:"parts,omitempty"`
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
func stageUpdate(installed, storage string, channel releaseChannel, report func(string)) error {
	if runtime.GOOS != "windows" {
		return nil
	}
	return fetchUpdate(installed, storage, channel, &http.Client{Timeout: 15 * time.Second},
		&http.Client{Timeout: 20 * time.Minute}, report)
}

func fetchUpdate(installed, storage string, channel releaseChannel, manifestClient, archiveClient *http.Client, report func(string)) error {
	req, err := http.NewRequest("GET", studioChannel+channel.manifest, nil)
	if err != nil {
		return err
	}
	// A manual check should bypass a CDN response cached before the release landed.
	req.URL.RawQuery = "check=" + strconv.FormatInt(time.Now().Unix(), 10)
	req.Header.Set("Cache-Control", "no-cache")
	response, err := manifestClient.Do(req)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode == 404 && channel.prefix == unrealRelease.prefix {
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
	if releaseNumber == release.Tag || !releaseVersion.MatchString(releaseNumber) {
		return fmt.Errorf("the release feed did not contain a valid version")
	}
	if !newer(releaseNumber, installed) {
		return nil
	}
	if !releaseDigest.MatchString(release.Digest) {
		return fmt.Errorf("the release feed did not contain a SHA-256 digest")
	}
	if release.Parts < 0 || release.Parts > studioArchiveParts || (release.Parts != 0 && channel.archiveBase != studioChannel) {
		return fmt.Errorf("the release feed contained an invalid archive part count")
	}
	target := filepath.Join(storage, "versions", release.Tag)
	activate := func() error {
		return receive(filepath.Join(storage, "next-version.txt"), strings.NewReader(release.Tag))
	}
	if readyRelease(target, channel) {
		return activate()
	}
	if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
		return err
	}
	draft, err := os.MkdirTemp(filepath.Dir(target), ".update-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(draft)
	if report != nil {
		report("Downloading Studio " + releaseNumber + "…")
	}
	archive := filepath.Join(draft, "release.zip")
	if err := downloadRelease(archiveClient, archive, channel, release); err != nil {
		return err
	}
	if digest, err := sha256File(archive); err != nil || digest != release.Digest {
		return fmt.Errorf("the release archive did not match its published SHA-256 digest")
	}
	if report != nil {
		report("Preparing Studio " + releaseNumber + "…")
	}
	unpacked := filepath.Join(draft, "app")
	if err := unpackRelease(archive, unpacked, channel.installedLimit); err != nil {
		return err
	}
	if !readyRelease(unpacked, channel) {
		return fmt.Errorf("the release archive is missing Studio application files")
	}
	if err := os.Rename(unpacked, target); err != nil && !readyRelease(target, channel) {
		return err
	}
	return activate()
}

func downloadRelease(client *http.Client, path string, channel releaseChannel, release releaseInfo) error {
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	defer file.Close()
	base := channel.archiveBase + release.Tag + "/" + channel.archive
	remaining := channel.compressedLimit
	for part := 1; part <= max(1, release.Parts); part++ {
		url := base
		if release.Parts > 0 {
			url = fmt.Sprintf("%s.part-%02d", base, part)
		}
		download, err := client.Get(url)
		if err != nil {
			return err
		}
		host := download.Request.URL.Hostname()
		if download.StatusCode != http.StatusOK || download.Request.URL.Scheme != "https" ||
			(host != "raw.githubusercontent.com" && host != "github.com" && host != "release-assets.githubusercontent.com" && host != "objects.githubusercontent.com") {
			download.Body.Close()
			return fmt.Errorf("the release archive could not be retrieved securely (HTTP %d)", download.StatusCode)
		}
		count, err := io.Copy(file, io.LimitReader(download.Body, remaining+1))
		download.Body.Close()
		if err != nil {
			return err
		}
		if count == 0 || count > remaining {
			return fmt.Errorf("the release archive contained an invalid part size")
		}
		remaining -= count
	}
	return file.Close()
}

func readyRelease(root string, channel releaseChannel) bool {
	files := []string{channel.executable}
	if channel.prefix == godotRelease.prefix {
		files = append(files, "Poly Nation Studio.pck", "poly-nation-baker.exe", "generator/index.html")
	}
	for _, name := range files {
		info, err := os.Stat(filepath.Join(root, filepath.FromSlash(name)))
		if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
			return false
		}
	}
	return true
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
