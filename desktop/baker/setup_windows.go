package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const setupName = "Poly-Nation-Studio-Setup.exe"
const uninstallKey = `Software\Microsoft\Windows\CurrentVersion\Uninstall\Poly Nation Studio`

func studioMessage(text string, flags uintptr) uintptr {
	title, _ := windows.UTF16PtrFromString("Poly Nation Studio Setup")
	message, _ := windows.UTF16PtrFromString(text)
	dialog := windows.NewLazySystemDLL("user32.dll").NewProc("MessageBoxW")
	result, _, _ := dialog.Call(0, uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(title)), flags)
	return result
}

func studioInstallLocation() (string, string, error) {
	local := os.Getenv("LOCALAPPDATA")
	config, err := os.UserConfigDir()
	if err != nil || !filepath.IsAbs(local) {
		return "", "", fmt.Errorf("Windows could not locate your application folders")
	}
	root := filepath.Join(local, "Programs", "Poly Nation Studio")
	link := filepath.Join(config, "Microsoft", "Windows", "Start Menu", "Programs", "Poly Nation Studio.lnk")
	return root, link, nil
}

func installedStudio(root string) (string, string) {
	value, _ := os.ReadFile(filepath.Join(root, "next-version.txt"))
	tag := strings.TrimSpace(string(value))
	number := strings.TrimPrefix(tag, godotRelease.prefix)
	if number == tag || !releaseVersion.MatchString(number) {
		return "", ""
	}
	folder := filepath.Join(root, "versions", tag)
	if !readyRelease(folder, godotRelease) {
		return "", ""
	}
	return filepath.Join(folder, godotRelease.executable), number
}

func studioShell(script, root, link, launcher string) *exec.Cmd {
	powershell := filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
	job := exec.Command(powershell, "-NoProfile", "-NonInteractive", "-Command", script)
	job.Env = append(os.Environ(), "PN_INSTALL_ROOT="+root, "PN_INSTALL_LINK="+link, "PN_INSTALL_LAUNCHER="+launcher,
		fmt.Sprintf("PN_SETUP_PID=%d", os.Getpid()))
	job.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	return job
}

func registerStudio(root, link, launcher, version, icon string) error {
	if err := os.MkdirAll(filepath.Dir(link), 0700); err != nil {
		return err
	}
	job := studioShell(`$ErrorActionPreference='Stop'; $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($env:PN_INSTALL_LINK); $shortcut.TargetPath = $env:PN_INSTALL_LAUNCHER; $shortcut.Arguments = '--launch'; $shortcut.WorkingDirectory = $env:PN_INSTALL_ROOT; $shortcut.IconLocation = $env:PN_INSTALL_ICON; $shortcut.Save()`,
		root, link, launcher)
	job.Env = append(job.Env, "PN_INSTALL_ICON="+icon)
	if err := job.Run(); err != nil {
		return fmt.Errorf("Windows could not create the Start menu shortcut: %w", err)
	}
	key, _, err := registry.CreateKey(registry.CURRENT_USER, uninstallKey, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer key.Close()
	values := map[string]string{
		"DisplayName": "Poly Nation Studio", "DisplayVersion": version, "DisplayIcon": icon, "InstallLocation": root,
		"UninstallString": fmt.Sprintf(`"%s" --uninstall`, launcher),
	}
	for name, value := range values {
		if err := key.SetStringValue(name, value); err != nil {
			return err
		}
	}
	if err := key.SetDWordValue("NoModify", 1); err != nil {
		return err
	}
	return key.SetDWordValue("NoRepair", 1)
}

func runStudioSetup() error {
	root, link, err := studioInstallLocation()
	if err != nil {
		return err
	}
	launcher := filepath.Join(root, setupName)
	path, version := installedStudio(root)
	action := ""
	if len(os.Args) > 1 {
		action = os.Args[1]
	}
	switch action {
	case "--launch":
		if path == "" {
			return fmt.Errorf("Studio's installed files are missing. Run Setup again to restore them")
		}
		job := exec.Command(path)
		job.Dir = filepath.Dir(path)
		return job.Start()
	case "--uninstall":
		if studioMessage("Remove Poly Nation Studio from this computer? Your project files and Studio settings will be kept.", 0x24) != 6 {
			return nil
		}
		return studioShell(`$ErrorActionPreference='Stop'; Wait-Process -Id $env:PN_SETUP_PID -ErrorAction SilentlyContinue; Remove-Item -LiteralPath $env:PN_INSTALL_ROOT -Recurse -Force; Remove-Item -LiteralPath $env:PN_INSTALL_LINK -ErrorAction SilentlyContinue; Remove-Item -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Poly Nation Studio' -ErrorAction SilentlyContinue`,
			root, link, launcher).Start()
	}
	if studioMessage("Install Poly Nation Studio for this Windows account? Setup downloads the current application and adds it to the Start menu.", 0x21) != 1 {
		return nil
	}
	if err := stageUpdate("0.0.0", root, godotRelease, nil); err != nil {
		return fmt.Errorf("Studio could not be downloaded: %w", err)
	}
	path, version = installedStudio(root)
	if path == "" {
		return fmt.Errorf("Studio's release could not be installed")
	}
	current, err := os.Executable()
	if err != nil {
		return err
	}
	if !strings.EqualFold(launcher, current) {
		binary, err := os.Open(current)
		if err != nil {
			return err
		}
		err = receive(launcher, binary)
		binary.Close()
		if err != nil {
			return err
		}
	}
	if err := registerStudio(root, link, launcher, version, path); err != nil {
		return err
	}
	job := exec.Command(path)
	job.Dir = filepath.Dir(path)
	return job.Start()
}

func setupStudio() {
	if err := runStudioSetup(); err != nil {
		studioMessage(err.Error(), 0x10)
		os.Exit(1)
	}
}
