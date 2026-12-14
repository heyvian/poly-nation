# Optional browser regression tests
Portable copies of the V3.6 development tests. They use Python Playwright, not app dependencies. Install `python -m pip install playwright` and `python -m playwright install chromium`. Run from the project directory:

```
python tests/test_poly36.py
python tests/test_poly36_features.py
python tests/test_materials_editing.py
python tests/test_settings_search.py
python tests/test_workspace_memory.py
python tests/test_windows_studio_link.py
python tests/test_project_portability.py
python tests/test_default_project.py
python tests/test_explore.py
python tests/test_module_design.py
python tests/test_module_crane.py
python tests/test_site_and_plan.py
python tests/test_site_editor.py
python tests/test_coaster_line.py
python tests/test_coaster_track.py
python tests/test_connections.py
python tests/test_shared_lobbies.py
python tests/test_atrium_render.py
python tests/test_climate.py
python tests/test_print_kit.py
python tests/test_phase3_drawings.py
python tests/test_rationale_presentation.py
```

Set `CHROMIUM_PATH` to use a particular Chromium executable. The suites serve the real static app over localhost. Most use software rendering, and the module suite also exercises WebGL. Screenshots go to `tests/output/`. The suites cover workspace and drawing exports, storage, responsive layouts, ride boarding and unloading, outdoor encounters, area caps, topology rules, clustering, Materials and direct programming edits. `test_site_and_plan.py` checks overhead projection, PDF placement, canal excavation, raised foundations and dry-bank supports, approach slopes and vector sections using controlled elevations, map fallback and service failure responses. `test_connections.py` checks all six dock support systems, exterior fitting layers, and visibility behind a thin façade at 1:2000.

Run `node --test tests/test_desktop_crowd_routes.js` to exercise the Studio route exporter with isolated ground fixtures. It checks retained bends around an obstacle, checked junctions at walls, floor support, rolling and bicycle clearance, and distinct off-lane activity positions.

Run `node --test tests/test_desktop_guard_collision.js` to check that guard glass keeps its appearance and exports with two-sided collision metadata, while horizontal panes and intentional openings retain their own behavior.

`test_shared_lobbies.py` checks lobby fit for smaller programme pairs, aisle alignment on one- and two-corridor floors, stocked and wall-fitted shelves, furniture clearances, visitor routes, the lobby plan and section presets, lens stops, crop anchoring, black cut fills with open voids, and the contextual lobby drawing set with its local compass, scale, print pages and vector SVG export.

`test_atrium_render.py` checks full shared lobbies on core and bridge routes, casework-supported quarter domes, wall-scribed benches, paper pendant placement, shared program lobbies, capsule fit, two inward-facing groups of five, open bridge routes and the seating toggle in the six-level seed 609 layout, migration of saved Materials corridors, close zoom, reachable atrium stairs, bridge bearings, small railing joins around clear openings, lighting controls and Render restoration.

`test_site_editor.py` checks selecting numbered markers, rejecting crossed outlines, cancelling a redraw, plan pan and zoom, deleting a single grove and restoring it with Undo, JSON-backed storage restoration, and mobile controls.

`test_coaster_line.py` checks two-point generation, a saved boundary with a supported closed circuit, undo, area input across the west parcel line, and mobile guide placement. The coaster fit checks in `test_site_and_plan.py` exercise a tight circuit with a corkscrew, a separated crossing, smooth frames and both pier and braced supports.

`test_coaster_track.py` uses the Site controls to sketch a crossover, pin each type of inversion, restore the project, undo an edit, and reject a pin on the boarding straight.

`test_settings_search.py` checks keyboard navigation, shared and workspace settings, a collapsed sidebar and details group, module solar prerequisites, the Site plan mode, and focus on mobile.

`test_workspace_memory.py` checks WebGL resource release and canvas size after switching workspaces, drawing preview cleanup, Site plan/terrain switching and preservation of camera and visitor state.

`test_project_portability.py` exports a customized project and imports it into a clean mobile browser profile. It compares the editable workspace settings, module details, site placement data, custom wheel and attached evidence, then checks legacy import, terrain clearing, an import that supersedes a live terrain request, and crane phase restoration after reload.

`test_default_project.py` uses the published 609 starting project. It checks first launch, preservation of returning work, reset confirmation and restored site data, saved Explore position, and the CLT mast's fit and staggered seams. The other suites seed a neutral, unplaced project for their layout fixtures.

`test_module_design.py` checks entrance spacing and perimeter bay counts, all three enclosure lengths, sixteen roof families, mirrored slopes, structure and cladding variety, skylights, window shades, patio door types, the fixed dock interface, window and roof bounds, area takeoff and Materials and Build restoration.

`test_module_crane.py` checks chassis pin fit, the lift and insertion stages, all three support systems, roof and swing clearances, roof-only reaction equilibrium, live positioning, 10 m bascule geometry and interlock, park-in-place, Drawings support and bearing overrides and the vector crane document set.

`test_climate.py` exercises the shared envelope settings, the fitted atrium and canal section, both Calgary stress days, the hourly heat and daylight model, the CSV and mobile layout.

`test_print_kit.py` opens the print workspace, compares a previewed plate download with the complete kit, and validates STL shells, dimensions, print-bed contact, packed plate separation, assembly transforms, canal clearance, section closure and vector acrylic templates.

`test_phase3_drawings.py` checks the assignment register, required view counts, attachment appendix, actual A0 PDF page size and switching to other drawing sets.

`test_rationale_presentation.py` checks that saved split views relight both seasons and that an exposure adjustment preserves the active dock study sequence.

`test_explore.py` checks first-person movement and viewpoint, solid walls and gaps, lift travel, ride boarding and unloading, video capture, view cleanup, and mobile controls.

The native Studio locomotion fixtures drive the production population controller at 60 Hz on measured synthetic collision geometry. They cover a straight walk, a stopped 180° reversal, a wider return arc, 45° and 90° changes, mirrored and crossing walks, two visitors requesting the same graph spawn, two widths of portal approach, a closed barrier that reopens, a bicycle passing a walker, cane and wheelchair travel, a drop edge, and separate floors. An oriented capsule follows each actor's plan footprint. The fixtures record centre spacing, footprint gap, sideways travel, idle and turn timing, and accepted stride distance. The animation lab separately compares the source capture and GPU character.

```bash
godot --headless --path desktop/viewer --script ../../tests/studio_locomotion_scenarios.gd -- --output /tmp/studio-locomotion.json
```

For a graphical run, omit `--headless` and use `--scenario reversal --frames /tmp/studio-reversal` after the `--` separator to record an opaque numbered view at 12 frames per second. Pass `--baseline` with an earlier Studio worktree to measure its results without enforcing the updated targets. Keep the same seed, fixture version, and command for before and after recordings.

`studio_locomotion_diagnostics.gd` verifies the diagnostic traces and the GPU opacity and trail toggle and restoration. Run it with a graphical Forward+ viewport.
