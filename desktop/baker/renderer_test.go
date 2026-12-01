//go:build !windows

package main

import (
	"context"
	"testing"
	"time"
)

func TestCleanLauncherHandoff(t *testing.T) {
	// A system browser launcher may return successfully before its child
	// fetches the project. The HTTP result is the completion signal.
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	opened, finished := make(chan struct{}, 1), make(chan error, 1)
	go func() {
		time.Sleep(50 * time.Millisecond)
		opened <- struct{}{}
		finished <- nil
	}()
	complete, err := runSceneRenderer(ctx, sceneRunner{program: "sh", args: []string{"-c", "exit 0"}}, opened, finished)
	if !complete || err != nil {
		t.Fatalf("clean handoff rejected: complete=%t error=%v", complete, err)
	}
}
