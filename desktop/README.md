# Poly Nation Studio

Poly Nation Studio runs as a native application on Windows 11 x64. Download the ZIP, extract it into one folder, and open **Poly Nation Studio.exe**. Use the native file picker or drop an exported Poly Nation project JSON into the window. No server account is needed. [Studio releases](https://github.com/heyvian/poly-nation/tree/desktop-distribution)

The directions below cover the current Godot download. The source for the Unreal edition includes its own Windows packager, feature coverage and separate update feed. [Unreal edition](unreal/README.md)

## Workspaces

- **Model** is the orbitable 3D building and site. **Plan** shows the same scene from above.
- **Explore** uses physical floors, stairs and guardrails. The glazed public lobby doors and winter module doors open on approach. Click the viewport to capture the mouse. Walk with WASD. Use **Enter lift** or **E**, then choose a destination inside the enclosed cabin. Walk up from the public roof to the swing boarding platform and use **Board Tower swings** or **E** to ride.
- **Daylight and season** has a date field, a live Calgary time slider, Day and Night presets, and a Summer or Winter selector. The first switch prepares the full seasonal site in the background. The current camera and daylight settings carry across the change. Studio keeps both prepared seasons available until the project changes.
- **Site life** controls the rides and blimp, people and cyclists, and wildlife. Studio reads the project's saved motion and visibility choices. The tower swings cycle on their own when motion is enabled. The Ferris wheel, coaster, Ocean Motion, bumper hovercraft and cargo blimp follow fitted routes. The traveling gantry follows continuous runways in the saved travel or ride modes.
- The left panel edits storeys, module count, variation, area cap, ring width, lobby area, programme shares, site bearing, dock state and atrium bridges. **Apply and rebuild** recomputes the fitted project. **Save project as** exports a fresh project JSON for both Studio and the web app.
- **Ultra** adds indirect lighting and screen-space reflections to the dynamic shadows, lighting and physically based surface finishes. **Smooth** uses a lower internal resolution. Use **Save screenshot** to capture the 3D viewport.

## Realistic surfaces and site lighting

Studio assigns physical surface profiles from the fitted project, including the unique cassette finishes, individual material overrides, painted vehicle shells and roof materials. Wood, concrete, paving, metals, fabric, grass, and snow have their own scale, surface relief and reflection response. Glass responds to the viewing angle. Open water has moving ripples, while winter ice has a static surface. These render treatments use the saved geometry, site placement, seasonal details, colours and murals.

After dark, warm light falls from the existing hooded fixtures onto paths, balconies, bridges and ride platforms. Studio prioritizes lights near the current view to limit rendering cost. Use **Ultra** on a dedicated GPU to see the stronger indirect light and water reflections.

Small ride lenses add steady amber, peach and rose details below eaves, railings and the coaster station canopy. They brighten automatically at dusk, with the colour confined to the hooded openings.

Building visitors and district users keep their saved counts. Walkers and wheelchair users use fitted circulation, and cyclists use the shared paths and bridges. Hares and squirrels use dry outdoor pockets. Magpies and Canada geese fly beyond the occupied ring, and dogs use public routes. Studio uses lightweight native figures and separate route animation for these scenes.

## Project and release handling

The native renderer, controls and physics run in Godot. The bundled Poly Nation generator runs the existing solver in the Windows WebView2 Runtime, with a temporary headless browser as a fallback. It uses an authenticated loopback connection while the scene is prepared, applies the saved project’s materials and site placement, then writes a local GLB cache. It closes before rendering begins. The first opening of a large site can take longer than opening its cached scene.

Studio checks the official GitHub distribution feed on startup. It compares the app version and verifies the archive against the SHA-256 digest recorded in the distribution feed, then stages the new version in the Windows user data folder. The staged version starts on the next launch. The prior executable remains available. Project files stay in the location selected by the designer. Windows binaries in this preview are unsigned.

The current native release covers the core modeling, authoring, rendering and walking workflow, animated site rides and tower swing boarding. Full drawing sets, pollination studies, detailed site placement, moat gantry gate choreography, boarding other rides and video recording are available in the web app.

## Build

Use the Godot 4.6.3 editor and its matching Windows x64 release template, Go 1.23 or newer, and ZIP tooling. The script cross-compiles the local generator and packages the native executable, Godot data, and project solver.

```sh
desktop/scripts/package-windows.sh /path/to/windows_release_x86_64.exe /path/to/output
```

The release tag follows `desktop-vX.Y.Z` and matches `desktop/viewer/version.txt`. The release archive has the stable filename `Poly-Nation-Studio-Windows-x64.zip`. Publish the ZIP and its checksum to the dedicated `desktop-distribution` branch using `desktop/scripts/publish-windows.sh`. The updater reads `windows-latest.json` on that branch.

For a local Linux verification pass, compile the baker from `desktop/baker`, run it with `POLY_NATION_GENERATOR` set to the repository root, pass `--live` after the project and cache paths, and use the resulting cache folder with Godot.

```sh
godot --headless --path desktop/viewer -- --smoke /path/to/native-scene-folder
```

The check opens the generated meshes and materials, tests daylight, moving site parts, population visibility, the entrance and winter module threshold, follows the cabin and its doors to the top landing, and boards and unloads the swings. Pass a winter cache after the summer cache to check switching between prepared seasonal scenes.
