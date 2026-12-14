package main

import (
	"errors"
	"os"
	"strconv"
	"unsafe"

	webview "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/pkg/edge"
	"golang.org/x/sys/windows"
)

func runDrawingWindow(url, profile string) error {
	view := webview.NewWithOptions(webview.WebViewOptions{
		DataPath: profile, AutoFocus: true,
		WindowOptions: webview.WindowOptions{
			Title: "Poly Nation Drawings", Width: 1500, Height: 950, Center: true,
		},
	})
	if view == nil {
		return errors.New("Poly Nation Drawings needs the Microsoft Edge WebView2 Runtime.")
	}
	view.Navigate(url)
	view.Run()
	return nil
}

func reportDrawingStartup(err error) {
	user32 := windows.NewLazySystemDLL("user32.dll")
	title, _ := windows.UTF16PtrFromString("Poly Nation Drawings")
	message, _ := windows.UTF16PtrFromString(err.Error())
	user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(title)), 0x10)
}

func runProjectEditor(url, profile, owner string, finished <-chan struct{}) error {
	view := webview.NewWithOptions(webview.WebViewOptions{
		DataPath: profile, AutoFocus: true,
		WindowOptions: webview.WindowOptions{
			Title: "Poly Nation Studio · Project settings", Width: 1360, Height: 900, Center: true,
		},
	})
	if view == nil {
		return errors.New("Project settings need the Microsoft Edge WebView2 Runtime.")
	}
	if parent, err := strconv.ParseUint(owner, 10, 64); err == nil && parent != 0 {
		user32 := windows.NewLazySystemDLL("user32.dll")
		const windowParent = ^uintptr(7) // GWLP_HWNDPARENT (-8)
		user32.NewProc("SetWindowLongPtrW").Call(uintptr(view.Window()), windowParent, uintptr(parent))
	}
	closed := make(chan struct{})
	defer close(closed)
	go func() {
		select {
		case <-finished:
			view.Destroy()
		case <-closed:
		}
	}()
	view.Navigate(url)
	view.Run()
	return nil
}

// Generate the project in the Windows WebView2 Runtime with an invisible host
// window. A separate process keeps COM and the renderer out of Studio itself.
func runEmbedded(url, profile string) error {
	if err := os.Setenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
		"--disable-gpu --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows"); err != nil {
		return err
	}
	user32 := windows.NewLazySystemDLL("user32.dll")
	class, _ := windows.UTF16PtrFromString("STATIC")
	destroy := user32.NewProc("DestroyWindow")
	hwnd, _, err := user32.NewProc("CreateWindowExW").Call(0x08000080, uintptr(unsafe.Pointer(class)), 0, 0x80000000,
		0, 0, 640, 400, 0, 0, 0, 0)
	if hwnd == 0 {
		return err
	}
	defer destroy.Call(hwnd)
	quit := user32.NewProc("PostQuitMessage")
	view := edge.NewChromium()
	view.DataPath = profile
	view.MessageCallback = func(message string) {
		if message == "poly-nation-bake-done" {
			quit.Call(0)
		}
	}
	if !view.Embed(hwnd) {
		return errors.New("could not initialize Windows WebView2")
	}
	view.Resize()
	view.Navigate(url)
	var msg struct {
		hwnd           uintptr
		id             uint32
		wParam, lParam uintptr
		time           uint32
		x, y           int32
		private        uint32
	}
	get := user32.NewProc("GetMessageW")
	translate := user32.NewProc("TranslateMessage")
	dispatch := user32.NewProc("DispatchMessageW")
	for {
		result, _, _ := get.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(result) <= 0 {
			break
		}
		translate.Call(uintptr(unsafe.Pointer(&msg)))
		dispatch.Call(uintptr(unsafe.Pointer(&msg)))
	}
	return nil
}
