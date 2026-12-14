package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

type sceneRunner struct {
	name, program string
	args          []string
	embedded      bool
}

type rendererConnectionError struct{ message string }

func (e *rendererConnectionError) Error() string { return e.message }

func sceneRunners(exe, profiles, url string) []sceneRunner {
	if override := os.Getenv("POLY_NATION_BROWSER"); override != "" {
		return []sceneRunner{browserRunner(override, filepath.Join(profiles, "override"), url)}
	}
	var runners []sceneRunner
	var browsers []string
	if runtime.GOOS == "windows" {
		runners = append(runners, sceneRunner{
			name: "WebView2", program: exe, embedded: true,
			args: []string{"--webview-bake", url, filepath.Join(profiles, "webview")},
		})
		for _, env := range []string{"ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"} {
			if root := os.Getenv(env); root != "" {
				for _, app := range []string{"Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"} {
					browsers = append(browsers, filepath.Join(root, filepath.FromSlash(app)))
				}
			}
		}
	} else {
		browsers = []string{"chromium", "google-chrome", "microsoft-edge"}
	}
	seen := make(map[string]bool)
	for _, path := range browsers {
		if found, err := exec.LookPath(path); err == nil && !seen[found] {
			seen[found] = true
			runners = append(runners, browserRunner(found, filepath.Join(profiles, fmt.Sprint(len(runners))), url))
		}
	}
	return runners
}

func browserRunner(path, profile, url string) sceneRunner {
	args := []string{"--headless=new", "--disable-gpu", "--disable-extensions", "--no-first-run",
		"--disable-background-networking", "--no-default-browser-check", "--disable-background-timer-throttling",
		"--disable-renderer-backgrounding",
		"--remote-debugging-port=0", "--user-data-dir=" + profile, url}
	if runtime.GOOS != "windows" {
		args = append([]string{"--disable-dev-shm-usage"}, args...)
		if os.Geteuid() == 0 || os.Getenv("POLY_NATION_BAKE_NO_SANDBOX") == "1" {
			args = append([]string{"--no-sandbox"}, args...)
		}
	}
	return sceneRunner{name: filepath.Base(path), program: path, args: args}
}

func waitForProject(ctx context.Context, exe, profiles, url string, opened <-chan struct{}, finished <-chan error) error {
	var failures []string
	hadConnectionError := false
	for _, runner := range sceneRunners(exe, profiles, url) {
		complete, err := runSceneRenderer(ctx, runner, opened, finished)
		var connection *rendererConnectionError
		if complete && !errors.As(err, &connection) {
			return err
		}
		hadConnectionError = hadConnectionError || connection != nil
		failures = append(failures, runner.name+": "+err.Error())
		select {
		case <-opened:
		default:
		}
	}
	if len(failures) == 0 {
		return errors.New("No local project runtime was found.")
	}
	if hadConnectionError {
		return fmt.Errorf("Studio could not finish transferring the scene. %s", strings.Join(failures, " / "))
	}
	return fmt.Errorf("No local project runtime completed the import. Install or repair the Microsoft Edge WebView2 Runtime, then try again. %s", strings.Join(failures, " / "))
}

func runSceneRenderer(ctx context.Context, runner sceneRunner, opened <-chan struct{}, finished <-chan error) (bool, error) {
	runCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	cmd := exec.CommandContext(runCtx, runner.program, runner.args...)
	if os.Getenv("POLY_NATION_BAKE_DEBUG") == "1" {
		cmd.Stderr = os.Stderr
	}
	if err := cmd.Start(); err != nil {
		return false, err
	}
	exited := make(chan error, 1)
	go func() { exited <- cmd.Wait() }()
	// A renderer that never reads the project should yield to the next candidate.
	startup := time.NewTimer(25 * time.Second)
	defer startup.Stop()
	defer func() {
		if exited != nil {
			cancel()
			<-exited
		}
	}()
	connected := false
	for {
		select {
		case err := <-finished:
			if runner.embedded && exited != nil {
				// The WebView2 child closes when its script posts the result.
				select {
				case <-exited:
					exited = nil
				case <-time.After(750 * time.Millisecond):
				}
			}
			return true, err
		case <-opened:
			connected = true
			startup.Stop()
		case err := <-exited:
			exited = nil
			if ctx.Err() != nil {
				return true, ctx.Err()
			}
			if runner.embedded || err != nil {
				select {
				case result := <-finished:
					return true, result
				default:
				}
				if err != nil {
					return false, err
				}
				return false, errors.New("the engine closed before delivering a scene")
			}
			if !connected {
				// Edge and Chrome may hand off to a child and exit successfully.
				startup.Reset(9 * time.Second)
			}
		case <-startup.C:
			return false, errors.New("the engine did not start reading the project")
		case <-ctx.Done():
			return true, ctx.Err()
		}
	}
}
