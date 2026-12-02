# Poly Nation Studio for Unreal Engine

This source tree is the Unreal Engine 5.6 edition of Poly Nation Studio for Windows 11. The Unreal build and packaging steps require a Windows installation of Unreal. The current Windows download uses the existing Godot edition until a verified Unreal package is published.

## Windows launcher preview

Save `Poly-Nation-Unreal.bat` and double-click it. The launcher downloads and opens the published Windows app when the Unreal release is available. Until then, it finds Unreal Engine 5.6 on your PC, checks for or offers to install the Microsoft Windows build tools, downloads local copies of its other dependencies, and builds and opens the app. Install Unreal Engine 5.6 through Epic Games Launcher once for this first-time build. The launcher reopens the same build on later runs. A Windows Unreal run is still needed to verify the local build path. [Download the Unreal launcher](https://raw.githubusercontent.com/heyvian/poly-nation/main/Poly-Nation-Unreal.bat)

Run the launcher with `--refresh` to explicitly fetch or build again. If setup stops, it shows the location of its log. Build files and portable tools are stored under `%LOCALAPPDATA%\PolyNationUnrealLauncher`.

## Project workflow

Open a Poly Nation project JSON. The bundled solver resolves the saved layout, module and material choices, site placement, buildings, waterways, rides and landscape. Unreal loads that scene into **Model**, **Plan** and **Explore**. The baked mesh keeps the chosen colours and the native materials use the project's grain for paths, grass, snow, concrete and cladding. Unreal supplies dynamic sky, Lumen, physically based materials and local downward-facing lighting.

**Project tools** opens the existing project authoring, analysis and drawing workspaces inside Studio. After editing the project, select **View in Unreal** to rebuild the native scene. The solver reconstructs the project from the same export schema used by the web app. The native time slider and date, Day and Night presets, and Summer and Winter buttons control the scene. Changing the season prepares its geometry and preserves the current view. **Save JSON** in an Unreal view exports the prepared design with the selected season and time. Save through **Project tools** to carry authoring edits forward immediately.

In Explore, click the view to capture the mouse. Use WASD to walk, Shift to walk faster and Esc to release the mouse. Use E at a lift landing, choose a floor with Q inside the cabin and use E to travel. Approaching a fitted module opens its animated door. The tower swings board at the public roof platform. Press E to ride and again to request an exit when the ride docks.

The native views cover scene inspection and walking. The existing editing and drawing interface runs in an embedded browser. Its GPU and export behavior, the native scene build, and the DLSS and update flows need verification in the packaged application. Native video recording and additional ride boarding remain to be implemented.

## Build a Windows package

Install Unreal Engine 5.6, the Visual Studio C++ game development workload and Windows SDK, Go 1.23 or newer, Node.js, and the Microsoft Edge WebView2 Runtime. Open PowerShell at the repository root. Use your installed Unreal Engine path for `-UnrealRoot`.

```powershell
.\desktop\scripts\package-unreal-windows.ps1 -UnrealRoot 'C:\Program Files\Epic Games\UE_5.6' -OutputDirectory .\out
```

The script builds the editor target, cooks the project's material assets, packages Win64, and bundles the solver with the authoring workspace. Extract `Poly-Nation-Studio-Unreal-Windows-x64.zip` and run `PolyNationUnreal.exe`. The standard build uses Unreal Temporal Super Resolution. To build with DLSS, supply the matching licensed NVIDIA plugin bundle with `-DLSSPluginDirectory`. Studio checks hardware support before offering the DLSS control. [NVIDIA DLSS SDK](https://developer.nvidia.com/rtx/dlss/get-started)

## Publish a verified build

Publish source to `main` first. On Windows, check with a current project JSON that the authoring handoff, both seasons, lift destinations including the public roof, module thresholds, swing boarding, drawings, and GPU options work in the cooked application. Upload the verified ZIP to a GitHub release tagged `unreal-vX.Y.Z`, matching `ProjectVersion` in `Config/DefaultGame.ini`. Write `unreal-windows-latest.json` to `desktop-distribution` with the tag and the package's `sha256:<lowercase digest>`. Studio verifies the archive digest, stages it in the user settings folder, and opens the staged version on a subsequent launch.
