//go:build !windows

package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/exec"
	"strings"
)

func runDrawingWindow(url, profile string) error {
	return runProjectEditor(url, profile, "", nil)
}

func reportDrawingStartup(err error) { log.Fatal(err) }

func runEmbedded(_, _ string) error {
	return errors.New("WebView2 is only available on Windows")
}

func runProjectEditor(url, profile, _ string, finished <-chan struct{}) error {
	browser := os.Getenv("POLY_NATION_BROWSER")
	if browser == "" {
		browser, _ = exec.LookPath("chromium")
	}
	if browser == "" {
		return errors.New("Project settings need a Chromium runtime.")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	runner := browserRunner(browser, profile, url)
	args := []string{"--app=" + url}
	for _, arg := range runner.args {
		if arg != url && !strings.HasPrefix(arg, "--headless") && !strings.HasPrefix(arg, "--remote-debugging") {
			args = append(args, arg)
		}
	}
	cmd := exec.CommandContext(ctx, runner.program, args...)
	if err := cmd.Start(); err != nil {
		return err
	}
	exited := make(chan error, 1)
	go func() { exited <- cmd.Wait() }()
	select {
	case <-finished:
		cancel()
		<-exited
		return nil
	case err := <-exited:
		return err
	}
}
