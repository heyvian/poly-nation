//go:build !windows

package main

import "errors"

func runEmbedded(_, _ string) error {
	return errors.New("WebView2 is only available on Windows")
}
