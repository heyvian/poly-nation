//go:build !windows

package main

import "log"

func setupStudio() { log.Fatal("Studio Setup is available for Windows.") }
