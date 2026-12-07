# Poly Nation Studio

Poly Nation Studio runs as a native application on Windows 11 x64. Run **Poly-Nation-Studio-Setup.exe** to install from the official release feed for your Windows account. Open Studio from the Start menu. The portable ZIP is also available. Use the native file picker or drop an exported Poly Nation project JSON into the window. No server account is needed. [Studio releases](https://github.com/heyvian/poly-nation/tree/desktop-distribution)

The directions below cover the current Godot download. The source for the Unreal edition includes its own Windows packager, feature coverage and separate update feed. [Unreal edition](unreal/README.md)

## Workspaces

- **Model** is the orbitable 3D building and site. **Plan** shows the same scene from above.
- **NE axonometric floor cuts** frames the building from the northeast and isolates a selected level at the furnished module plan’s 1.20 m cut height. Choose a floor, drag to pan, scroll to zoom, or choose **Fit** to reframe. Save screenshot captures the view.
- **Explore** uses physical floors, stairs and guardrails. Public lobby doors open on approach. Press **E** to open or close a solid private module door. Click the viewport to capture the mouse. Walk with **WASD** and tap **Shift** to cycle 1×, 2×, 3× and 5×. Press **E** at a lift and choose a destination inside its cabin.
- Press **E** at a boarding platform for the tower swings, Ferris wheel, roller coaster, Ocean Motion, elevated gantry ride, bumper hovercraft or waterslide where fitted. A boarding request waits for the next stop. Use **E** aboard a circulating ride to request the next available exit. The tower swing boards you on the right, with a striped-knit rider beside you and a blonde rider in a black halter dress in the next pair. The seats and rider view bank together as the chairs swing out. At a dock, **E** boards an available craft for a guided canal trip. Winter docks use fitted sleds, ice bicycles and electric snowmobiles.
- **Photo** or **P** freezes the scene, including water, riders and visitors. Adjust lens focal length, aperture, shutter time, ISO, neutral density and focus in the camera panel. Select **Take photo** in the bottom bar or press **F12** to preview the shot. Choose **Save photo…** to write a PNG or **Back to camera** to reframe. Studio remembers the last successful save folder across restarts.
- For light trails, choose **Play time**, set a long shutter up to 30 seconds and take the photo. The exposure holds the camera steady and records moving lights and scenery. Use a distant viewpoint or the drone camera to frame several rides in one photograph.
- In Photo mode, click the viewport and use **WASD**, **Q** and **E** to nudge the camera up to 3 m from your viewpoint. Move the mouse to reframe while keeping the viewpoint's bank steady. **Reset to POV** removes those adjustments and returns to your viewpoint, including your seat on a ride. **Drone camera** gives you unrestricted flight with the same controls. Hold **Shift** to move faster. **Esc** releases the mouse. **Exit photo mode** restores the original camera and lens.
- Use **Pick focus point** and click a subject in the viewport to enable depth of field at that distance. Clear glazing stays out of the focus selection. The **Focus distance** field allows finer adjustment.
- In **Explore camera**, play a full day in 30 seconds, 1 minute, 2 minutes or 5 minutes. **Paused** holds the preview. Choose **Normal** or a 2×, 4×, 8× or 16× hyperlapse and select **Record video…**. Choose a destination, walk or board a ride, then press **F9** to save the clean viewport as a 24 fps MJPEG AVI at up to 720p.
- Studio visitors use textured human meshes with a permanent soft fade and a directional trail as they move. Walk cycles follow distance travelled. Cyclists pedal, and wheelchair users push the rims. The same rendering applies to ride and canal passengers and in Photo mode. Distant visitors use simpler silhouettes.
- **Daylight and season** has a date field, a live Calgary time slider, Day and Night presets, and a Summer or Winter selector. The first switch prepares the full seasonal site in the background. The current camera and daylight settings carry across the change. Studio keeps both prepared seasons available until the project changes.
- Coloured cattail in-pipes follow the northern Bow River edge of West Village. The larger splash court becomes practice ice beside a sheltered warming bench. The smaller splash park becomes a snow-play court.
- **Site life** controls the rides and blimp, people and cyclists, and wildlife. Studio reads the project's saved motion and visibility choices. The tower swings cycle on their own when motion is enabled. The Ferris wheel, coaster, Ocean Motion, bumper hovercraft and cargo blimp follow fitted routes. The elevated gantry in automatic mode runs two laps, unloads passengers and exchanges a module through two dry cribs. Photo mode freezes the exchange with the rest of the scene. The gantry runs the ride in winter or when a freight berth and cribs cannot be fitted.
- Under **Site life → Character appearance**, adjust **Blur intensity**, **Trail length** and **Character opacity** live for people, their equipment and wildlife. Zero blur gives sharp figures at the chosen opacity. Trail length can extend to twice the standard length. The default character opacity is 65%. These settings carry into Photo mode and are remembered across projects and launches.
- **Presentation mode** opens the rationale beside the live Godot model. Change topics with the menu, arrow keys or Page Up and Page Down. Fitted shots fly through clear space and fade briefly across large jumps. **Rehearse all views** loads slide images and takes the native renderer through every camera before returning to your selected view. Use **F11** to toggle full screen in either workspace. Escape returns to Studio.
- Select **Drone** beside the live view to frame a shot for the current slide. Click the view, look with the mouse, move with **WASD**, and change height with **Q/E**. Hold **Shift** to fly faster. Press **Enter** to set the view, or **Esc** to release the mouse and click **Set view**. **Cancel** returns to the view you started from. Studio opens the saved view when you return to that slide in the same project on this computer. Use the live view menu for fitted views or **Reset** to remove the saved view.
- Studio reopens your last project on launch. **Recent projects** lists previously opened or saved JSON files. Compatible releases reuse the local scene. Generator changes trigger a local rebuild from the remembered project. The Windows installer registers Studio in Installed apps. Uninstalling keeps project files and Studio settings.
- **Show Calgary context** displays the mapped blocks surrounding a placed West Village project, with shorter draw distances for street blocks and a longer view of the skyline. Registered master plan footprints fill gaps along the western edge, using estimated heights where the drawing gives none. The full registered study boundary excludes city massing, including footprints that cross its edge. The western skyline uses actual mountain bearings and elevations, with estimated ridgelines between known summits. See [summit source and coordinates](../assets/site/rockies-summits.json).
- The left panel opens **Project settings**, the bundled editor with the full set of web authoring controls. **Apply and rebuild** fits the edited project in the native viewer. Model and Plan retain their framing around the building on rebuild. Explore starts again at the entry to use the new geometry. **Save project as** writes the edited project JSON for Studio and the web app.
- Tracking atrium fins follow Calgary daylight when scrubbing the clock or running Explore’s daylight cycle. Choose whether they admit or block direct light under **Solar fins under glazing** in the editor.
- Neighboring homes share fitted clotheslines with draped garments and bedding. Daycare lines also carry children's artwork, pennants and birthday banners. Some lines span neighboring terraces on deck-edge posts, leaving the gantry exchange bays clear.
- **Ultra** adds indirect lighting and screen-space reflections to the dynamic shadows, lighting and physically based surface finishes. **Smooth** uses a lower internal resolution. Use **Save screenshot** to capture the 3D viewport.
- Press **E** at a core room door in Explore. Selected common and work rooms have tall or sill-height windows to the atrium.

## Realistic surfaces and site lighting

Studio assigns physical surface profiles from the fitted project, including the unique cassette finishes, individual material overrides, painted vehicle shells and roof materials. Wood, concrete, paving, metals, fabric, grass, and snow have their own scale, surface relief and reflection response. Ferris wheel glazing is clear face-on, with stronger reflections at grazing angles. The cabin framework, wheel bearings and coaster bogies have their own modeled hardware. Open water travels from northwest to southeast, with a faster surface pattern on the Bow River than in the canals. Winter ice stays still.

A local diffuse fill represents skylight scattered by the greenhouse surfaces. It changes with sun height, weather, roof glazing coverage and fin mode, and fades at night. This is a rendering approximation for the glazed interior.

After dark, warm light falls from the existing hooded fixtures onto paths, balconies, bridges and ride platforms. Studio prioritizes shadowed lights near the current view. Soft warm pools stay visible on the paths and decks when you look down from the tower swings or fly the Photo Mode drone. They fade in at dusk and follow the same fitted footprint as the shielded fixtures. Use **Ultra** on a dedicated GPU to see the stronger indirect light and water reflections.

Cassette windows and ceiling lights follow the local project clock and the fitted room use. Daycare dimming follows closing time, hotel rooms become more active toward evening, and watch and pump rooms keep some overnight lighting. Studio and the web app use the same seeded room schedules, including while running an Explore daylight cycle.

Small ride lenses add steady amber, peach and rose details below eaves, railings and the coaster station canopy. They brighten automatically at dusk, with the colour confined to the hooded openings.

Building visitors and district users keep their saved counts. Walkers and wheelchair users prefer fitted circulation, with clearance-checked detours across dry grass and the open atrium floor. Wheelchair routes avoid stair treads and headroom obstructions. Cyclists use the shared paths and bridges. Hares and squirrels use dry outdoor pockets. Magpies and Canada geese fly beyond the occupied ring, and dogs use public routes. Studio animates the figures on the fitted routes and uses instanced meshes for visitors. [Visitor assets and credits](licenses/STUDIO-VISITORS.txt)

The Studio walk-through and floor cuts use the same fitted module partitions, doors, fixtures and furniture as the drawings. Studio models the wet-room grout joints for closer views. Shared lobbies have stocked book and game shelves, ceramic vessels, candles, speakers and storage baskets. The seating uses woven finishes and throws. Where a timber lattice shelters the seating, the paper pendant casts warm light from its hanging position.

Studio generates ordinary visitors from the project seed. Each person draws from eleven MakeHuman meshes with variations in height, build, skin tone, hair and clothing. Reopening the same project gives the same crowd appearances. The two tower-swing companions have authored bodies, clothing and hair.

The offline Calgary context is based on an October 2026 map archive of central Calgary. It combines mapped outlines with City LiDAR heights, OpenStreetMap heights or levels, and an estimated height where the archive gives no measurement. Near West Village the model keeps more individual footprints. It simplifies outlines farther away and draws small buildings only within 2.45 km of the camera. Downtown towers remain visible out to 5.7 km. Surveyed building grades extend the terrain beyond the saved site, with mapped river outlines continuing across the extension. Coverage is strongest toward the city centre. The farther west neighborhoods have partial coverage. [Archive and attribution](https://github.com/edwinzhng/slop-calgary/blob/4831e7f026f50a91b341e924b86c81c604e20c42/THIRD_PARTY.md)

Map data © OpenStreetMap contributors under ODbL 1.0. Contains information licensed under the Open Government Licence – City of Calgary. The compact context dataset and its source references are included with Studio. [Context dataset](../assets/site/calgary-massing.json) · [OpenStreetMap attribution](https://www.openstreetmap.org/copyright) · [City of Calgary Buildings](https://data.calgary.ca/d/uc4c-6kbd) · [City of Calgary 3D Buildings](https://data.calgary.ca/d/cchr-krqg)

## Project and release handling

The native renderer, controls and physics run in Godot. The bundled Poly Nation generator runs the existing solver in the Windows WebView2 Runtime, with a temporary headless browser as a fallback. It uses an authenticated loopback connection while the scene is prepared, applies the saved project’s materials and site placement, then writes a local GLB cache. It closes before rendering begins. The first opening of a large site can take longer than opening its cached scene.

Studio checks the official GitHub distribution feed at launch and hourly while open. The left panel shows the installed version, download progress and **Check for updates**. Studio verifies the release archive against the published SHA-256 digest, then stages it in the Windows user data folder. **Restart to update** carries the open project into the new version. A staged update also starts the next time you open Studio. The prior executable remains available and project files stay where you saved them. Windows binaries in this preview are unsigned.

The native release covers core modeling, authoring, rendering, walking, boarding fitted rides and photography. The web app carries the full drawing sets, pollination studies, detailed site placement, moat gantry gate choreography and video recording.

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

The check opens the generated meshes and materials, tests floor isolation, daylight, site activity, private door collision and opening, lift travel, and ride boarding and return. It also checks the Photo clock and lens. Pass a winter cache after the summer cache to check switching between prepared seasonal scenes.

The **Weather, daylight and season** controls include bright blue sky, partially overcast, overcast, windy and precipitation. The current season determines whether precipitation falls as rain or snow. The renderer uses the fitted roof and glazing elevations to shelter the rooms and atrium. Moving skies and precipitation follow the Photo clock.
