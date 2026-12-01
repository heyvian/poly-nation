# Code map

`index.html` holds the workspace markup and loads the JavaScript in dependency order with deferred scripts. The source lives in `src/`, with no build step. `workspaces.js` starts the app after the model, tools and workspace controls are available. The stylesheets and digitized site plan live under `assets/`. Source comments explain the design intent at the point where the model applies it. The [design rationale](DESIGN_RATIONALE.md) and [Parcel 4 design record](PARCEL4_DESIGN_RECORD.md) explain how the design decisions developed. The archived lab versions preserve the state of earlier studies.

| Source | Responsibility |
| --- | --- |
| `model.js` | Saved design settings, derived geometry, program allocation and topology |
| `geometry.js`, `lab-ui.js` | Shared mesh and projection, rendering, camera input, Massing controls and geometry export |
| `simulation.js` | Circulation graph, occupancy, scoring, trials and optimization |
| `materials-catalog.js`, `materials.js` | Material assignments, estimates, snapshot controls and the Materials canvas |
| `workspaces.js` | Startup, workspace navigation and visible-view refresh |
| `explore.js`, `explore-ground.js`, `explore-rides.js` | Eye-level controls and recording, walkable surface index, and fitted ride boarding |
| `module-design.js`, `module-envelope.js`, `module-facade.js`, `module-mesh.js` | Seeded forms and finishes, shared enclosure profiles and takeoff, fitted façades and module interiors |
| `module-crane.js` | Gantry and runway geometry, cassette transfer stages, load study and travel preview |
| `build.js` | Experimental assembly, dock support and slab studies |
| `render.js` | Render workspace, floor-by-floor interior fixture layout and light fields |
| `atrium-envelope.js`, `climate.js` | Canal enclosure and roof panels, solar fins, hourly heat and daylight study |
| `print-geometry.js`, `print-building.js`, `print-atrium.js`, `print-gantry.js`, `print-package.js`, `print-workspace.js` | Printable part generation, fit and mesh checks, previews, STL and ZIP exports, assembly and clear-sheet guides |
| `drawing-geometry.js`, `drawing-documents.js`, `drawings.js` | Projected geometry, architectural and Illustrator exports, drawing controls |
| `connection-details.js` | Scaled connection contexts, exterior fitting profiles and demand annotations shared by both drawing outputs |
| `site-plan.js`, `site.js` | West Village landmark registration, Parcel 4 placement, study controls and persistence |
| `site-terrain.js`, `site-water.js`, `site-circulation.js` | Elevation sources, district mesh, proposed excavation, shared water surface and non-motorized paths and bridges |
| `site-canal-graffiti.js` | Seeded paint and buffed patches on the detailed concrete canal lining |
| `site-coaster.js`, `site-coaster-compact.js`, `site-coaster-supports.js` | Outline-fitted track, compact crossovers, corkscrews, train poses, founded supports and transfer spans |
| `site-foundation.js`, `site-boat-hall.js` | Site grades and approach walks, canal transfer spans, fitted marine hall and section geometry |
| `rationale.js`, `rationale-page.js` | Shared deck controls and the standalone page entry point |

- `defaults`, `state`, `PROGRAMS`, `MODULE`, `applySaved`: controls/defaults and backward-compatible persistence. Storage key `poly-nation-massing-lab-v2.5`; the current portable export uses schema 19.
- `derive`, `circulationPlan`, `roomLayout`, `clusterAngle`, `clusterRoomBias`, `place`: annular area sizing, program inventory, room/threshold arrangement and seeded topology. `refineRoomPlacement` prioritizes same-floor separation, then angular concentration and attraction. `place` keeps module counts fixed and rewards stacks for selected programs. `relationMode` defaults to neutral.
- `designRideAndSlide`, `designClimbing`, `connectSlide`, `designPlaza`, `designRoof`: features, physical reservations, public spaces and area accounting. Slide/room modifications affect layout before slot assignment.
- `meshBuilder`, `buildMesh`, `buildSwing`, `swingPose`, `prepareSwingMesh`, `rotateSwingMesh`, `animateSwingFrame`: geometry and animation. `draw`, `drawSoftware`, `upload`, `refreshView`: renderer and view-only state. Software fallback depth-sorts triangles; it can exhibit overlap artifacts.
- `buildNavigation`, `makeOccupancy`, `advanceOccupancy`, `advanceRide`: visitor paths, memory and behavior. `advanceScored`, `scoreSample`, `crossRate`, `renderCrossScore`, `renderTrials`, `cpSignature`: scoring and comparisons.
- `exportGeometry`: full mesh/line groups, meter units and Rhino Z-up coordinate conversion. Native 3DM loader uses pinned rhino3dm 8.17.0 CDN; offline Python script export retained. Inspect actual code for options and error handling.
- `update`: design regeneration, readouts, model upload and state save. `applyProgramEdit` validates a trial layout before committing a manual room or dock assignment. `refreshView` should not reset the score on display changes.
- The workspace controller closes the previous preview before opening the next. Each preview owns its meshes, graphics buffers or generated sheets. Shared project inputs, view settings and live occupancy stay available. Independent pollination trials use the programme and navigation model and draw a small programme thumbnail for the record.
- Materials uses the current linked design or a captured standalone model. `materialValues` resolves inherited assignments from separate browser storage and `buildMesh` adds the schematic material preview. The embedded design record preserves massing state. Update the embedded `designRationale` view and standalone Design_Rationale.html together when documenting decisions; no runtime external dependencies for rationale.
- `slideSurface` resolves tube paint and sheen and supplies both 3D renderers through the mesh. `receivingPoolPlan` fits the basin along the terminal tube heading inside the annular room. These details belong to the assembly and drawing study.
- `floorPitch` adds slab depth while preserving typical clear height. `derive` shares that pitch with the level-dependent model features, and `buildStorey` computes slab and soffit datums from it. `buildGravityStudy` compares dock reactions and the core slab strip. `drawSharedDockSupports` places the roof-hung return below the deck.
- `drawingGeometry` carries model-layer names into drawing components and identifies surface-joint strokes. `renderDrawing` finds visible strokes, assigns physical pen widths and adds sketch marks. `traceDrawingFills` traces visible colour regions into closed paths. `vectorDrawingSheet` moves the drawing into named root groups with independent crops and keeps each floor-plan tile aligned. The optional Illustrator script promotes the named groups while preserving their stack order.
- `drawConnectionContext` draws the 1:25 context. `drawFittingPanels` uses the same exterior profiles in the scaled connection sheets and the printed structure set. `dockSupportDemand` feeds Build and the drawing annotations from one service-load estimate.
- `westVillageLandmarkRegistration` fits a uniform scale and rotation from the three supplied GPS controls. `westVillageToGround` maps the saved Parcel 4 pin into the district terrain. `loadWestVillageTerrain` requests Mapzen tiles with an Open-Meteo fallback. `terrainOutsideSiteWater` cuts the DEM along the digitized channel boundaries. `siteAssemblyMesh` places the building and can shift the combined scene to the building datum for Drawings.
- `initRationaleSlides` gives each jury topic its own view. Print styles show the full deck. Keep the embedded and standalone deck content synchronized with the Markdown companion.

Exact controls, default paths and export semantics should be verified against source and tested after changes. No major framework migration was performed in the handoff.
