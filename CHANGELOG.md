# Changelog

## Poly Nation presentation sequence

- Introduce the permanent ring and docking bays before module placement, programme allocation and the exchange sequence. Explain the atrium, climate, public routes and rides before the encounter metric and placement experiments.
- Studio releases the hidden module exchange scenes when you leave the timelapse and keeps their baked geometry on disk. Switching away while a scene loads skips installing it in memory.
- If the web presentation’s live view fails during a transition, the slide and its navigation stay visible. Reframe retries the live view.

## Studio standby for the ARCH 606 Crit Desk

- Linking the Crit Desk minimizes Studio and pauses scene updates and rendering until Parcel 4 starts. Finishing or leaving the linked deck returns Studio to standby.

## Poly Nation Drawings for Windows

- Open the drawing workspace in its own Windows app. Single sheets use a multicore Go engine to clip material fills against projected geometry. The app uses the same project files, controls, SVG paths and print layout as the web workspace.
- Keep the building hidden behind foreground site surfaces when the site fill colour fades. **Hide site** removes site geometry from the drawing.

## Studio Ultra edge stability

- Soften the live upscaler's sharpening to reduce flicker along thin railings, cables and facade details. Ultra retains temporal antialiasing, indirect light, reflections and its existing resolution budget.

## Custom drawing sheets and print-resolution photography

- Set a custom sheet width and height in millimetres or inches. Preview, SVG, PDF and the tiled-print master use the same format.
- Keep district geometry in separate compact buffers, reduce mesh-building allocations and release drawing visibility data after each sheet.
- Render a print-resolution still from Photo mode and save the DPI-tagged PNG in the background. The live camera and display resolution stay available while the image saves.

## Geometry-based fills, live poses and drawing recovery

- Use a lightweight shaded preview while setting ride poses. Leaving **Poses** updates the vector sheet once.
- Scale the building and site pen widths independently in **Layers**, with optional line-colour overrides for each group.
- Build coloured vector paths directly from projected model faces. Resolve visible colour at overlaps and close hairline antialias seams in SVG and PDF output.
- Recover an interrupted drawing at its saved crop on refresh, including in the Studio project editor. Reuse the preview's fill paths at export to avoid a second geometry pass.

## Drawing ride poses

- Choose a fixed gantry bearing, tower swing height, Ocean Motion angle, coaster train position and Ferris wheel rotation in the **Poses** tab. The sheet and its exports use the same pose. Saved drawing views recall those settings.
- Show the release number beside the Poly Nation wordmark in the web header and the bundled project editor.

## Drawing orbit and colour edges

- Double-click a single drawing to orbit within the sheet, then apply the new framing or cancel. Append the local date and time to SVG exports and suggested PDF names.
- Align sampled fill boundaries with the projected faces so diagonal members keep crisp colour edges in the preview, SVG and PDF.

## Studio frame pacing, gantry and bridge decks

- Use a 60 fps default, keep visible windows animating when another app has focus, and show measured fps and physics time in View → Rendering. Use fixed-width live sun shadows to reduce shimmer around moving steelwork.
- Use the same four-cable chassis clips for module removal and installation. The trolley reaches the fixed dock in both directions.
- Align pedestrian bridge boards and timber grain across the fitted deck, using each span’s bearing.

## Continuous drawing linework

- Resolve hidden-line breaks against the projected faces and join connected strokes that share a pen. Keep intersections and genuinely hidden spans readable in the preview, SVG and PDF.
- Expose **Technical linework** in the rendering selector. Colour modes use filled SVG paths in the preview, with simplified shared boundaries in the preview, SVG and PDF.

## Winter roof snow in Drawings

- Include the seasonal snow on module roofs and the roof promenade in model drawings and their SVG and PDF output. Roof snow follows the building's appearance settings.

## Drawing workspace

- Keep the sheet beside a Layers panel and a Pens & fills panel. Put rendering and Reset styles in the top bar and make preview zoom independent of print scale.
- Use one treatment for building and site materials. Give both groups independent line and fill opacity, including ground, water and canal lining on site sections.
- Show width in millimetres, colour, opacity and a stroke sample in the project pen table. Reset styles with an undo and keep the current drawing setup.

## Softer blimp shadows

- Give the cargo blimp a filled shadow with a soft edge that widens at altitude. The shadow follows the sun and the airship in Studio.

## Swing rider reaction

- Animate the seatmate’s head turn through consecutive rigged poses. Her eyes widen and her smile drops as she starts to look forward and down.
- Lift the ambient shadows on the seated night ride so the rider and site are easier to see.

## Presentation graphics

- Redraw the cover from the Phase 2 sketchbook’s programme overlaps and faceted form studies. The coloured faces show the allocated floor areas in Variation 609.
- Lay out the module placement flowchart as readable text cards that reflow with the slide width.
- Stack the atrium canal sections at full slide width so their annotations are easier to read.

## Smoother swing seatmate

- Blend the seatmate’s gaze, smile and bracing poses through the Play scene. Sample the expression on each rendered Studio frame and pace the browser ride with its chosen frame rate.
- Loop from the seatmate to Poly Nation, to the blonde rider, down to the site again and back to the seatmate. Keep each rider at the edge of their site shot and pull focus between faces and ground in Studio.
- Fit both of the seatmate’s hands to the gondola restraint, with shoulder and elbow movement around the fixed grip.

## Shared presentation settings and design record

- Share the latest presentation views between Studio and the web. Studio saves publish to GitHub with a recoverable history.
- Match the sound to each saved camera, vary intermittent cues and show the current Sound switch state.
- Add subtle 3D grass to nearby summer lawns in Studio.
- Open the design record into an illustrated timeline, with a section sidebar and styled source pages.

## Presentation and waterfront details

- Sweep the seasonal split over the same visitors as the splash court becomes a rink and the bicycle becomes a ski-bike. Stage a seated couple, checkers and passersby in the shared lobby.
- Cycle the dock study through its fitted generated cassettes with programme colours. Ride the gantry between installs and adjust depth of field on the closing shot.
- Give Topology a detailed placement flowchart, frame the Materials exterior in its site and link the design reflection to the searchable decision record.
- Bring dock undersides to the waterline, begin the rescue launch turn earlier and add shielded lights at the ride platforms and under selected coaster spans.

## Studio Allocation and water

- Hide the core walls, slabs and roof surfaces in Allocation. Show colour-coded volumes fitted to the core rooms alongside the modules.
- Give the Bow and canal continuous ripples that remain visible from the roof and soften at a distance.

## Rounded Studio cattails

- Use finer round profiles and smooth shading on the riverbank in-pipes, splash court heaters and cattail planting in the atrium.

## Seated swing presentation

- Hold the seatmate’s opening look a little longer, then return from the rider ahead for a brief smile. The seatmate braces as the camera looks back down over Poly Nation, with a gradual shift in focus.
- Keep the seat beside the blonde rider empty in the next gondola.

## Smoother Studio playback in Crit Desk

- Render the live view when the browser needs another frame. Encode stream images on a background thread so slide navigation and camera controls can continue during compression.

## Large Studio project imports

- Write native geometry in bounded pieces with retries for lost local connections. Open the scene once the geometry and project files are complete.
- Include the import stage in messages for failed transfers.

## Windows Studio download

- Link the web app's Windows download menu to the current Studio installer feed so it can retrieve multipart releases larger than the old 240 MiB limit.

## Module and dock surface mapping

- Run terrace and open-deck boards along the fitted cassette axis. Match the grain direction in the browser and Studio, and remove the chassis face beneath the exposed terrace finish.
- Unroll curved and pitched module roofs across their fitted profiles. Keep gables, soffits and skylight frames on their own finishes and preserve the cladding direction on oblique faces.
- Align the board grain on the atrium dock and outdoor boarding floats with their modeled board joints.

## Fireboat clearance and swing cable lights

- Fit each fireboat exit against the full hull footprint, the atrium and outdoor docking structures, moored boats, and the freight float's travel envelope. Keep public boat trips clear of the presentation's eastbound course.
- Suspend the tower swing chairs from steel wire ropes with small warm LEDs on a wrapped lead. Studio retains the pooled rider lighting at dusk with the light fixtures integrated into the cable.

## Site path junctions and boarding guards

- Round the mouths of side paths and match the small seating terraces to the adjoining concrete paving. Remove decorative outlines across paths and bridge approaches.
- Join the Caterpillar platform guards to the stair and lift landings and wrap the platform ends. Line up the boarding openings with the stopped cars.

## Browser-sized Studio presentations

- Render the Crit Desk deck offscreen at the browser stage’s aspect ratio. Keep the deck and its controls fitted through window resizes and full screen, with a stop control in Studio.

## Play Studio in ARCH 606 Crit Desk

- Stream the native Studio presentation into the browser’s Parcel 4 frame using the selected Studio rendering preset. Route slide navigation and deck clicks back to Studio and return to the desk when the presentation ends.

## Tapered gantry end

- Join the upper and lower chords at the inner roof bearing of the elevated and moat gantries. The print panels use a solid tip at that joint.

## Continuous gantry upper chord

- Run the upper chord straight through the outer roof bearing. Keep the deeper web over that bearing and the sloping lower chord toward the raised inner rail.
- Seat the scenic cabin hangers, cantilever ballast and solar panels on their respective crossmembers. Align the wheels with the rail tangent and give the hold-down hangers clearance around the fixed flange.

## Roof gantry pitch

- Match the rise between the two roof gantry rails to the radial slope of the atrium glazing. Use the spacing between the rails to set the rise for each runway layout.

## Smooth tower swing playback on the web

- Advance the displayed tower swings on a separate ride clock and limit each rendered step to less than half a gondola spacing. Interactive boarding samples that same pose, while independent trials use their deterministic simulation clock.

## Raised inner roof gantry rail

- Raise the inner roof rail 2 m above the outer rail. Fit the inner posts, collectors, bearing, hold-down and inboard backspan to the raised level in the roof runway variants.
- Carry the two running levels into model-based drawings, geometry bounds and generated gantry print parts.

## Drawing contrast controls

- Bring independent site lines, site wash and building wash together in Style with three site contrast presets. Group site pen, graffiti and entourage settings apart from façade and interior detail, while keeping section hatches and shared project pens easy to find.
- Preserve the assigned project line weights when fading site ink. Keep building material opacity independent of site fills in the preview and vector exports.

## Across the canal through the mast preset

- Set the Project 609 preset to 189° at 0.0 m to cut through the dock deck, the mast centre and both lift shafts.

## Lift car between floors in drawings

- Centre the upper lift car between adjacent landings in model-based drawings. Show the lower car at its landing.

## Lift walls in lengthwise sections

- Hatch broad cuts along a lift shaft wall lightly so the entire shaft profile does not read as a solid black column. Narrow shaft-wall cuts keep the shared structural poché.

## Lift shafts and cabin sections

- Model the lift shaft walls continuously across storeys with nominal 300 mm walls, fitted clearance beside the cars, and openings at the landing doors. Use the hollow shafts for both drawing sources.
- Show the two cars at different served landings in building drawings. Model the car sill, floor pan, roof edge and glazed door panels in the shared cabin.

## Cleaner sections and independent hatch ink

- Keep buried Infinite Rinse pipes on dedicated infrastructure sheets and omit their isolated profiles from general sections.
- Keep ground and water hatch strokes and the water surface line visible when the Site context line pen is faded.

## Firehall slip-mouth foundations

- Continue the solid Firehall piers at the slip doors through the modeled water and below the canal bed. Align their schematic piles with the pier footprints and keep the boat openings clear.

## Canal graffiti in drawings

- Add a graffiti opacity control for hybrid drawings and canal bank elevations. Fade tags, murals, lettering and overpaint independently of the retaining walls and their section poché.

## Module and core room section poché

- Give cut module interiors and core rooms independent options for a shared poché or a style by program. Screen projected interior detail inside the cut room and preserve the structural cut pens.

## Atrium dock waterline and section poché

- Set the public atrium dock deck at the modelled canal waterline and refit its stair flights and landings. Keep summer water and winter ice clear of the finished deck surface.
- Use the same section poché for the cut building structure and concrete canal lining. Keep individual hatches for ground, water and the enclosed mast.

## Workspace navigation and section editing

- Group navigation into Design and Studies & output. Keep the shared project rail open in Massing and offer it separately in the workspaces that have their own tools.
- Organize Drawings into View, Section, Sheet and Style, with Contents for document-specific controls. Open paper settings from the preview and find conditional controls or pen settings through search.
- Position cut planes on an uncut plan or elevation and return to the original sheet. Add section presets for the atrium dock stair and the perpendicular cut through the mast.
- Keep the exposed ground profile visible at the front cut and give its pen independent opacity. Give the mast service-zone hatch editable patterns, colours, opacity and line weight.

## Drawing context and canal sections

- Fade site context, façade detail and interior detail with independent line and fill opacity. Give adjustable drawing pens a black default, editable hex colours and seven grayscale swatches.
- Carry the same context styling into single drawings, site sections, SVG and PDF output. Show the concrete canal walls and a schematic lining below the mapped canal invert.
- Give the cut ground profile its own pen, with the heaviest project weight as its default.
- Release retired 3D scenes even when sound is muted. Discard stale print markup when starting a new drawing and skip unused material preview images in vector-only output.
- Store drawing triangle indices inline to reduce the memory needed to open a large drawing.

## Cut-plane editing and drawing reliability

- Show the selected cut plane in plan and elevation and move or turn it directly on the drawing. Keep the guides out of exports.
- Centre the drawing progress card on the paper preview.
- Bound memory used for large drawings and release working data before switching drawing types or rebuilding the model. Pause an interrupted drawing on reload so the sheet settings can be adjusted before retrying.
- Store the drawing mesh adjacency more compactly and release CPU scene data when closing a 3D viewport.
- Group cut fills in Style, with a shortcut from Cuts. Give tiled output its own print label and group the paper sizes by standard.
- Continue the soil hatch below the atrium pool footings. Give exposed terrain and cut water surfaces subtle line styles.
- Add linked West Village site sections through the Infinite Rinse injection network and bank collector, with sourced notes on the local and regional ground conditions.
- Use a light service-zone hatch to simplify the enclosed atrium mast in sections.

## Drawing hatches, detail and tiled printing

- Add independent soil and water patterns, solid fills, colours and hatch weights. Sections hatch cut terrain automatically and follow the modeled canal bed.
- Control furniture, surface joints and entourage independently, with editable pens for site context, façade detail and interior detail.
- Add ARCH A through E and ARCH E1 to Drawings for portrait and landscape output.
- Print oversized drawings across smaller sheets at their original scale, with selectable overlap, margins and trim guides.

## West Village paths and approaches

- Ease district path bends and join nearby branches into the receiving pavement. Fit the graded approaches to lobbies, public spaces, moorings and ride landings.
- Clear the Firehall stair landing and roof shop entries, seat the Pumphouse forecourt into grade, and give the atrium canal stair an intermediate landing.
- Check bridge guards and share the fitted floor and guard geometry with Web Explore and Studio, including fixed glass and walk-on surfaces.

## ARCH 606 Crit Desk handoff

- Studio can open the current Godot deck from Parcel 4 of the Crit Desk and advance the browser when the linked deck closes. The connection is opt-in and local to the presentation computer.

## Connected railings

- Meet the adjoining guards at bridge ends, stair landings, galleries, roof approaches and dock thresholds. Shape continuous caps and returns along site bridges, ramps and exposed deck edges while keeping paths and gates open.
- Close small adjoining cap offsets on the same edge. Studio uses the shared fitted guard geometry and blocks movement from either side of the guard glazing.

## Coaster corkscrews and supports

- Concentrate the corkscrew's full roll in a short helix with eased entries and exits. Saved track-element pins drive placement, and the boarding straight stays clear of new pins.
- Use slim tubular posts and smaller footings where they clear the site and track. Keep braced frames and transfer trusses at taller or obstructed reaches.

## Studio 1.0.73

- Darken the striped-knit swing rider’s hair to near-black brown with a muted red undertone in Studio and on the web.

## Studio 1.0.72

- Set the striped-knit swing rider’s hair to a deep reddish brown in Studio and Web.

## Swing ride reactions and Studio 1.0.71

- Give the knit rider a few brief glances across a full ride, with small bracing reactions as the swing accelerates and begins to descend.
- Relax her eyelids, soften the lash line, and keep the guided view on the site after the opening look at her.

## Swing seatmate and Studio 1.0.70

- Give the striped-knit swing rider one brief glance when the seated view begins. Ease her back toward the view ahead with restrained blinks and a relaxed mouth.
- Move the guided camera on sooner and keep the Web companion, seat and passenger camera on the same rendered swing pose.

## Translucent swing boarding floor

- Set flush frosted glass panels between radial steel ribs at the canopy ridge. Retain a solid stair landing and count the glazed area in the atrium daylight study.

## Compact section plates

- Open all 15 section beds in a single Bambu Studio project using the stock X1 Carbon and 0.28 mm Extra Draft presets, with each part inheriting the project defaults.
- Fit the 1:200 section wood parts on one plate and the silver parts on two. The section download includes individual geometry-only 3MF plate layouts with editable, named parts.

## Web X1 Carbon print kits

- Arrange the 1:200 canal section and full 609 kits on X1 Carbon plates. Print longer gantry track runs upside down with integrated piers and keyed seams. Fit two complete upper mast tubes on separate beds.
- Print the pitched atrium roof as one frame and locate the basins in recesses. Index core floor seams with underside tongues and seats. Nest the prepared X1 Carbon plates by part outline and export native Bambu Studio projects.

## Web print kit

- Publish prepared 1:200 section and full 609 kits for the Prusa MINI, with three filament groups, floor-down core sectors, a canal-cut atrium floor and pools.
- Join the dock and module in Assembly. Use four cassette shapes and widen the sliding tongue to 95% of the dock width.
- Provide a hollow silver truss mast and separately printed gantry, tracks and glazing frames. Include a two-piece mast option for taller beds.

## Studio 1.0.69

- Use the lighter FSR spatial upscaler with temporal antialiasing in Ultra live views.

## Studio 1.0.68 and web

- Fit warm ceiling diffusers in both lift cabs. The light follows the moving cab and illuminates its lining, floor and doors.
- Use temporal upscaling and half-resolution global illumination in Ultra. Limit distant low-rise blocks and the sun-shadow range in Ultra Explore, and keep moving geometry out of the indirect light bake.

## Studio 1.0.67 and web

- Rebuild the tower-swing stair tread and riser as one surface. Give Studio's walking controller a continuous floor across each flight and its landings.
- Show a lift waiting card from the call through boarding. Replace it with the destination selector once inside the cab.
- Cut Smooth's shadow passes from four to two and use lighter antialiasing. Update live crowds at 30 Hz with interpolated drawing. Limit distant low-rise city geometry in Explore while retaining the skyline and the full aerial views.

## Studio 1.0.66 and web

- Replace the dock-stair bollards with low tread-edge lights that clear the timber and glass guards.

## Studio 1.0.65 and web

- Narrow the lift shaft glazing to a 0.5 m strip, two glass blocks across, with a matching opening in each moving cab.
- Light the ring corridors and their approaches with closer-spaced warm-white diffusers.
- Preserve the atrium's wall services and fitted guards through the canal cut. Widen the flush dock stair approach and join the landing and stair handrails.

## Studio 1.0.64 and web

- Give atrium birds curved flights with changes in altitude and direct approaches to clear perches. Vary outdoor magpie flights and angle the birds as they climb or descend.
- Speed up Studio's native geometry packing. Show the active build stage, allow more time for large saved sites, and refresh the updater's release feed on every check.

## Studio 1.0.63 and web

- Vary fitted timber grain across the atrium so the small texture tile is less visible on long walls and the curved mast.

## Studio 1.0.62 and web

- Fit the suspended Infinite Rinse washroom signs below the lobby beams and attach each hanger to the structure directly above it.

## Studio 1.0.61 and web

- Recess the four mast downlights at each walkway bearing in sloped pockets, and shift the timber joints to clear the openings.
- Shield the atrium wall downlights with shaped timber shades. Aim both sets of fixtures down and hide their diffusers from level sightlines.

## Studio 1.0.60 and web

- Print the atrium-facing walls separately from the core. Give them their own filament plates in full and section kits at every listed scale.
- Recess four evenly spaced lights into the mast at each walkway bearing height.

## Studio 1.0.59 and web

- Vary squirrel climbs around the mast with short straight runs and gradual diagonal turns. Match the squirrel's body angle to the curved surface.

## Studio 1.0.58 and web

- Move the blue Infinite Rinse pipe to a filtration pool across the atrium lobby. Keep the yellow pipe in its original pool.

## Studio 1.0.57 and web

- Fit the closed end of the atrium's canal stair landing to the curved floor edge and return its timber-and-glass guard to the wall.

## Studio 1.0.56 and web

- Coordinate the Firehall's sectional doors and boat lanes with the quay piers. Move the canal transfer girders onto the pier lines where the crossing meets the hall.

## Studio 1.0.55 and web

- Map timber grain to the fitted bridge decks, soffit ribs, stair treads, radial walks and curved wall panels. Soften the colour variation of frosted glass blocks.
- Keep exterior cladding aligned to the core and cassettes. Use the specified finish for each fitted facade segment.

## Studio 1.0.54 and web

- Give both climbing walls a matte grit finish and a consistent face colour on the atrium wall.

## Studio 1.0.53 and web

- Extend the warm light channels beneath each bridge. Add low pool-side lights, mast lamps aligned with the storey heads, and brighter interior lighting.
- Fit dogs around walkers, mobility aids and the atrium pool rims. Include the upholstery and ceramic pool details in Explore and Studio collision geometry.
- Arrange print plates by assembly group and material, with more space for handling and brims. Give upright mast sections dedicated plates and place slide pieces in assembly order.

## Studio 1.0.52 and web

- Model the atrium climbing mats as 320 mm deep stitched pads with a tapered entry contained within the fitted belay bay.

## Studio 1.0.51 and web

- Recess warm strips beneath the atrium bridge edges and fit shielded bronze sconces to clear sections of the timber walls. Short washes soften the wood around each fixture while preserving the atrium’s semi-outdoor light.

## Studio 1.0.50 and web

- Hang large, warm-lit chandeliers in both double-height public lobbies. Steel rings and suspended opal capsules echo the circular building and the site's cattail forms.
- Fit two public washroom vestibules into the ground-floor Infinite Rinse corridor, each with two private washrooms. Add all-gender signs at the entrances, directories at both lobbies and an inlay near each threshold.

## Studio 1.0.49 and web

- Add a spatial soundscape to Explore and live presentations. Fountain and water sounds follow their fitted locations, ride sounds follow the moving equipment, and wildlife calls follow the animals. Distant crowds and wind respond to camera height. Footsteps follow walking distance and surface.
- Add supervised toddler groups that walk in single file between the fitted daycare rooms and core circulation.
- Add taller upholstered backrests to half the seats around each filtration pool. Keep the stalks and leaf tips on the water side of the seating.
- Connect the fitted Infinite Rinse room to the ends of a filtration pool with overhead supply and return pipes. Run climbing plants up the drops and show water entering at the supply spout.

## Studio 1.0.48 and web

- Build continuous cushioned seating into the coping of the larger filtration pools. The low timber surround carries the seating above the water without taking space from the aisles.
- Double the basin outline resolution so the rounded ends, coping and recessed floor openings share a smoother curve.

## Studio 1.0.47 and web

- Fit cushioned timber benches against the atrium filtration pool walls where a 1.65 m clear aisle fits in front. Add checked approaches to the seating beside the existing pool walks.

## Studio 1.0.46 and web

- Merge the atrium’s small filtration cells into larger basins with a modeled water depth of 1 m. Recess them into the floor so the coping stays low. Fit smaller polishing pools where the approaches stay clear. Add animated fountains, ripples and taller stands of cattails that echo the district monuments.
- Link the paths beside and between the pools to the atrium crossing and perimeter. Visitors can pause beside the water. Their routes use the fitted basin edges and keep to dry ground.

## Studio 1.0.45

- Rebuild existing scene caches so saved projects pick up the building finishes, fitted geometry and wildlife behaviour.

## Studio 1.0.44 and web

- Give the building its own surface relief profiles for horizontal DLT, vertical shaft boards, deck and railing timber, exposed steel, formed concrete, rammed earth, cladding and the composite waterslide. WebGL uses one shared normal atlas. Studio uses baked height and roughness maps.
- Model the module door trim proud of the cladding. Remove collapsed triangles around shaped module windows, shared slide support plate duplicates and doubled reed blades.
- Reduce squirrel model size by 40%. Birds choose and reserve fitted perches, and squirrels use wall, mast and rail routes. Wildlife on dry outdoor ground has separate territories. Birds, squirrels and hares respond when people approach.

## Web presentation

- Apply the supplied Studio export for the web slide sequence, camera views and seasonal settings.
- Replace the atrium wall tile bands with horizontal dowel-laminated timber. Add vertical shaft cladding, glass-block strips and aligned windows on the moving lift cabs.
- Set frosted, walk-on glass blocks into the atrium bridges in staggered bands with scattered blocks between them. Frame the glazed guards in dark timber. Vary irrigated plants with spreading foliage, long trails and flowers.
- Carry the glass block pattern through to the bridge soffits and stop the timber ribs at the glazing.

## Web Explore

- Limit web 3D views to 30 FPS by default, with a saved 60 FPS option in Explore Display.
- Run building visitors in real time in Explore so their distance-driven walk cycles play at normal pedestrian pace.

## Studio 1.0.43 and web atrium

- Use warm horizontal DLT on atrium rooms, vertical timber on lift shafts, and dark timber on the glazed guards. Carry the frosted bridge blocks and their staggered pattern through to the underside.
- Round the atrium handrails and carve shallow flutes into their timber posts. Join the stair and landing handrails through the slope changes.
- Increase the separation of the exposed heat runs from the room walls and deepen their visible wall sleeves. Vary hanging plants with spreading, trailing and flowering forms.
- Route visitors through the fitted lift landings. Web visitors share a queue per shaft, and Studio has lift passengers on fitted floor-to-floor routes. Both let an active passenger finish before the viewer takes the car.
- Give atrium birds flight paths between elevated perches on rails, bays and pipes. Add dedicated squirrel routes on the walls, mast and railings.

## Studio 1.0.42

- Give the Topology slide a larger view of the saved programme circles with full names and the Attract, Neutral and Repel line key in Studio and web presentations.

## Web fabrication kit

- Build Assembly room partitions, corridor and shared-lobby openings, window bays, atrium guards and heat pipes from the fitted design. Print the curved atrium stairs between their actual landing levels.
- Add raised X-bracing to the Assembly mast above the roof and identify the retained climbing wall in the section preview.

## Studio 1.0.41

- Add printable half-section models with two perpendicular cuts and a choice of retained side. Include the fitted atrium bridges and, where available, the canal stair and dock.
- Preview pre-filled print plates and download one plate or the plate set directly. Add planter beds to garden trays and divide the fitted waterslide into numbered hollow print pieces.
- Store captured walk textures with lossless frame differences to fit the update archive under the former 240 MiB downloader limit.

## Studio 1.0.40

- Route room visits through modeled doorways and shared lobby openings. Identify saved trial comparisons from the previous route model, and skip zone compatibility checks for out-of-range pairs.
- Keep Studio visitors yielding through a retreat, preserve live swing seats during presentation sampling, and return riders near a cleared landing. Reuse navigation queries and skip unused spawn reservations.
- Reduce browser rendering work for software Orbit views and release city geometry when city context is disabled. Keep the wheel and other moving attractions animating during a gantry blimp exchange.
- Preserve imported terrain when an earlier live refresh completes, and restore the crane's paused phase after a browser reload.
- Match lighting and weather across both presentation seasons, keep winter canal activities on the winter side, and preserve active ride and transfer beats when refreshing their surroundings.
- Align precast canal corner profiles where connected moat banks meet. Prefer localized climbing overhangs when a mostly wall-mounted fit finishes within one storey of the taller fit. Reduce print export memory while preserving the generated STL.
- Rebuild an unreadable Studio scene cache on open, let failed presentation views retry, and keep the Low shadow range through changes in daylight. Support releases larger than 240 MiB with the existing split-package format.
- Keep facial comparison playback synchronized through speed changes. Accept sparse coefficient CSV rows and release webcam capture on setup failure.
- Drive Studio visitors from accepted movement on fixed physics ticks. Give them room to pass, let them stop at occupied paths, and fit an arc where a reversal has enough space. Keep the full captured stride and interpolate the displayed poses.
- Preserve the fitted points in Studio route exports. Check shared junctions, assign distinct activity positions, and replan through checked links after a sustained blockage. Add opaque locomotion inspection with F8.
- Fit multiple atrium-facing windows to the rooms and their services. Add splayed and square bays with glazed sides, boxed sills and head panels, and give selected Infinite Rinse planters much fuller, longer trails.
- Use one inscribed edge for the canal opening so the site cut leaves the curved room walls intact. Close the dock landing corner and join the quay stair guards to the open atrium bank.
- Rotate the Studio cyclists' cranks forward in step with their foot poses and roll the wheels at the distance travelled.
- Use the complete Mixamo Male Standard Walk cycle across all 15 Studio walking rigs and fit the same capture to Explorer’s walkers.
- Add close-up detail to Explorer’s visitors, boats, atrium windows, doors and summer verges. Simplify distant figures and skip crowd geometry beyond the view’s pedestrian detail range.
- Add a locomotion lab with original FBX playback, retargeted Studio walks, a prior walk comparison, and contact and loop measurements.
- Correct wrist orientation in walking captures whose skeleton ends at the wrists.
- Centre the private Studio walk's head direction on the route while preserving the captured head movement.
- Keep the capture floor level when transferring the private Studio walk between rigs, so the shoe contact alternates more evenly.
- Add an isolated facial capture and rigging study for the striped-knit rider. Compare a recorded performance with the previous rider take and inspect individual and combined ARKit channels.
- Retarget shoulder, arm and torso motion from the supplied ordinary walk capture. Preserve the fitted foot contacts and let the upper body lead into turns.
- Interpolate the Studio walk camera between physics updates and smooth acceleration, stair rises and changes of direction. Match visitor stride length to their movement and ease their pace around sharp turns.
- Let Studio visitors remember recent stops, queue in arrival order and wait before choosing another ride. Add two fitted walking routes to canal seats in the saved variation 609 summer layout and show seated conversations, drinks and occasional kisses along the canal.
- Fit canal stems, footings and coping to shared corner joints. Keep the 4 m stock panels on straight runs and use shorter closures at turns.
- Add a shared credits list to Studio and the web app.

## Studio 1.0.39

- Grade the Bow River banks down to a continuous riverbed and fill the missing strips of surrounding terrain.
- Bring the waterslide nearer the ring where its existing wall sleeves, bend and grade limits allow. Use a single 4 m precast panel width with visible joints across the canal coping.
- Remove broad material mottling from browser views and shade the painted blimp envelope smoothly.

## Studio 1.0.38

- Extend mapped tree cover east through downtown. Join both ends of the drawn Bow River to the survey and give the river a continuous water surface at the West Village study elevation.
- Use a smaller Calgary survey in the browser, focused on West Village and the downtown skyline.

## Studio 1.0.37

- Put the final review question immediately before the closing view. An annotated axonometric pairs play built into the freight gantry with plug-ins that future builders can change.

## Studio 1.0.36

- Add a closing view after the design record. The reader slides away as the live camera takes the full frame. Save the closing composition with Drone and export it with the other web views.

## Studio 1.0.35

- Reframe Materials around the changing industrial exterior and the warm, planted atrium.
- Vary the atrium-facing core-room windows and give selected public rooms projecting glazed bays. Fit clay troughs and trailing plants below selected Infinite Rinse pipes, with visible treated-water drip feeds.

## Studio 1.0.34

- Pair the original dock section with a plan cut through a different module. Match the drawing keys across the permanent ring, dock threshold and removable bay.

## Studio 1.0.33

- Give Marine Firehall its own presentation slide with a fitted crew-access and launch plan. The rescue boat waits for the bay door, clears the slip, then banks and accelerates east with a flashing light bar and a surface wake.

## Studio 1.0.32

- Illustrate the cross-pollination method and two matched comparisons from the saved variation 609 trial log. The Experiments view cycles programme modules, open balconies, gardens and empty bays without rerunning the simulation or changing the project.

## Studio 1.0.31

- Fit the Encounters chart, worked example and notes on one 1920×1080 screen in Studio and on the web. Pair related drawings, tighten spacing and fit figures to the reading pane where space allows. Longer slides and smaller windows retain scrolling.

## Studio 1.0.30

- Remove the repeated Occupation slide from Studio and the web presentation. Seasons and Comfort now leads directly into Encounters.

## Studio 1.0.29

- Compare summer and winter from one aligned camera on Seasons and Comfort. Walkers and conversations share one simulation across the split. Replace the overview captures with paired sections through the court, promenade and dock.
- Move or tilt the seasonal split. Add one hydronic cattail at each splash park, using Infinite Rinse hot water for winter warmth.
- Give the court heaters solar thermal collectors and run clean-water misters at the courts and around the district in summer.
- Give Studio visitors winter coats, sleeves and scarves while retaining their gait and identity.
- Retarget the supplied nervous smile to the left swing rider, with a longer close-up for the startled breath and returning grin.
- Open the web rationale in its live presentation. Share slide artwork and lighting defaults with Studio and export Studio camera settings for a published web presentation.

## Studio 1.0.27

- Model the tower-swing suspension as interlocking steel links from crown to chair, with simpler strands at a distance.

## Studio 1.0.26

- Light the tower swings with three fixed warm fills near the crown. Chairs move through the overlapping beams as they turn, and presentation focus still falls away behind the rider ahead.
- Fit the supplied closed-mouth smile, sideways glance and blinks to the left rider. Replay starts the expression with the guided close-up.

## Studio 1.0.25

- Show how six rides share Parcel 4’s rails, water and public circulation in one axonometric Play drawing.
- Give the seated night scene a slightly brighter exposure, small head movements and selective focus. Hold longest on the seatmate and keep both featured riders opaque.
- Spread arriving walkers along their paths, smooth passing turns and limit long waits at each ride landing.

## Studio 1.0.24

- Update **Public realm** with a ground-floor plan tracing the fitted district path through both lobbies and the atrium. Mark the proposed public washrooms in Infinite Rinse.

## Studio 1.0.23

- Pair an architectural section along the atrium stair and dock with a perpendicular cut across the canal. Show the enclosed semi-conditioned atrium, exposed galleries and dock route using the fitted variation 609 study.

## Studio 1.0.22

- Fit a warm domed table to the bridge-landing seat groups. Perforations cast oval patches onto the mat, and a flared overhead light attaches to the available slab. Visitors approach their seats around the table.

## Studio 1.0.21

- Draw the Programme and Area chart from the open project’s fitted core rooms and installed modules. Fade the ring enclosure to reveal the colour-coded room floors and partitions alongside the modules.

## Studio 1.0.20

- Show variation 609’s four saved programme relationships and Marine Firehall clustering on a full-width Topology diagram. Explain how the settings guide room, module and lobby placement.
- Model the waterslide as an open tube with a nominal 12 mm shell. Section cuts show the wall and joint thickness around the open interior.

## Studio 1.0.19

- Use continuous slide numbering after the cover and remove the older numbers from slide headers and menus.
- Fade the surrounding site on **Framework** while the building, moving modules and folding bay doors stay opaque.

## Studio 1.0.18

- Count Water City as slide 1 and Site and water as slide 2 after the cover. Fit both water graphics into the opening screen area and mark geographic north on each.
- Give both visitors by the cattail silver or white hair and more pronounced elderly facial features, with the kiss fitted to the new meshes.

## Studio 1.0.17

- Open the design presentation with the Water City manifesto and urine-filtration lingerie prototype, then connect them to the water systems at Parcel 4. The new chapter loads with existing project caches.

## Studio 1.0.16

- Seat two visitors on a warming bench beside the practice rink to chat on **Seasons and comfort**.

## Studio 1.0.15

- Give Studio walkers and wheelchair users destinations across the building and site. Spread pedestrians across the usable path width, yield to visitors and the walking camera, and open doors as visitors approach.
- Fit a cane gait with a tracked hand grip and a planted tip. Let visitors queue for the tower swings and fitted Ferris wheel landing.
- Seat adult pairs and trios on clear summer canal edges. Add animated players and a ball to fitted summer volleyball courts.
- Show when a presentation is building a seasonal site, loading saved geometry or preparing its materials.
- Hold the first swing glance longer, look toward the blonde friend ahead, then ease down toward the site.
- Keep the web project tabs visible in Explore and wrap their descriptions across two lines.

## Studio 1.0.14

- Follow the Bow River's traced downstream bends. Connected canals share that downstream flow, with quieter water in blind branches and basins.
- Reduce vertical bounce in the captured walks. Fit pedestrians along a wider range of path positions and let them slow or step around other walkers where the floor is clear.
- Start an eastbound fireboat dispatch when the Programme placement slide opens. Add a striped hull, framed pilothouse, rails and working-deck equipment to the rescue boats.
- Shorten the seated swing's opening glance. Put skaters or snow play in the framed winter court on Seasons and comfort.
- Detail individual path trees and planters, and animate the summer splash-court spray.

## Studio 1.0.13

- Hold the rendered presentation view while the first module timelapse scene loads, and show whether Studio is building the site, reading geometry or preparing materials.
- Keep loaded timelapse scenes available through the presentation. Rehearsal waits for them to load before moving on.
- Prepare presentation materials in short, time-budgeted batches so cached scenes load faster at lower frame rates.
- Load the opposite seasonal site when a view requests it.

## Studio 1.0.12

- Start in Smooth quality at 30 fps. Save graphics quality and the frame rate limit separately from each project.
- Pause scene motion and lower the frame rate when Studio loses focus. Suspend rendering when minimized between captures.
- Limit Smooth rendering resolution on large displays and carry it into presentation mode, including the module exchange.

## Studio 1.0.11

- Use the captured ankle motion during each walking step and the CMU walk’s knee flex after heel strike while keeping the shoe fitted to the ground.
- Fit standing kisses to each pair’s faces, ease their approach and release together, and add a seated shoulder lean at benches.

## Studio 1.0.10

- Fit walking motion from the twelve supplied FBX takes to the Studio cast. Adapt two paired kisses and a blown kiss for standing encounters. Stage an older couple on the widened footing of an in-pipe visible in the **Site and water** presentation shot.
- Add seated clapping, cheering and drinking, a crouching picnic visitor and a soccer ball stall from the supplied FBX motions.
- Give slower and faster walkers different stride lengths. Fit riders' shoes to the pedals and their hands to the grips. Align joined hands as couples walk and let seated trios take turns leaning in.
- Download large Windows updates in parts and verify the complete archive before installation.
- Keep Arrival, Departure and lens labels legible in the presentation editor at narrow window widths.

## Studio 1.0.5

- Light the under-core mooring dock, stairs, firehall canopy, and interior work areas with shielded warm fixtures. In summer, each bay's amber beacon flashes before its door opens for a short fireboat departure and return manoeuvre.
- Move the canal transfer bearings out of the firehall openings and keep winter equipment beside the hall wall. Widen retaining-wall openings at waterfront stairs, keep ride fixtures clear of the walking routes, and make the under-core stairs and dock walkable in Explore.
- Set presentation slide 12, Cross-pollination, to clear summer evening light at 9:00 p.m. Calgary time and retain its saved camera.
- Separate Present from Edit presentation. Save each slide's lens angle, season, weather and time with its drone framing, or leave individual conditions on their slide presets.
- Set Fly or Fade independently on arrival and departure. A departure override takes precedence during the move between slides.

## Studio 1.0.4

- Attach the gantry and blimp to the module chassis with visible retracting pins. Keep the gantry attached during the dock slide and use a wider sling in the presentation exchange.
- Frame the first core transfer side-on and continue through a seeded selection of fitted bays. Point the dock-section leaders to structure on the retained side of the cut.

## Studio 1.0.3

- Draw dock members in front of the section plane with a translucent wash and dashed outlines.

## Studio 1.0.2

- Loop the Dock structure timelapse through summer barge and blimp exchanges and winter blimp exchanges. Vary the fitted dock, daylight and weather across the sequence. Preserve saved camera framing.
- Keep the permanent receiving rails, dock frame and cable stays visible in the Dock structure section cut.

## Studio 1.0.1

- Stagger the Framework slide’s module cycles around the ring so nearby modules slide into and out of their bays at the same time.
- Keep the Dock structure timelapse running from a saved camera. For elevated gantries in a manual pose, prepare the summer exchange as a presentation view using the fitted dock and barge.

## Studio 1.0.0

- Mark the first stable Windows release of Poly Nation Studio. It includes the native model and floor studies, first-person exploration and rides, photography, and the live architectural presentation.
- Existing project files and saved views open in 1.0.0 through the regular Windows update channel.

## Studio 0.3.79

- Colour the entire installed module by programme on Allocation, including windows, fittings and snow-covered roofs. The overlay appears immediately with fitted or saved cameras and clears when leaving the slide.
- Start the staggered 60 m module movement and bay doors on Framework in either season. Keep the animation running while the preferred season loads.
- Smooth the Dock structure timelapse shadows with a focused shadow map, fixed-width filtering and temporal antialiasing at native viewport resolution. Use “module” consistently in the presentation.

## Web Explore

- Bring Orbit, Walk, Drone and the architectural cutaways into Explore. Site retains its placement, terrain and amenity editing workflow. Add short descriptions to the main navigation and group Explore controls by task.
- Use the same lit scene across cameras with less repetitive material sampling and without the fine-grain shading layer. Delay walk collision setup until Walk is selected, cull geometry in Orbit and reduce rendering resolution during camera movement in Automatic mode.
- Load the full Calgary buildings, Bow River and canopy in first-person Explore when the site terrain is available. Pack the city vertices and draw only the batches the perspective camera can see.

## Studio 0.3.77

- Join the drawn Bow River to the City’s mapped water across the West Village terrain edge. Add low-detail western tree crowns sampled from Calgary’s 2024 canopy survey and carry the site terrain finish across the tile boundary.

## Studio 0.3.76

- Extend the shared Calgary context west of West Village using the City’s surveyed roof outlines and elevations. The municipal hydrology continues the Bow River through the western neighborhoods. City batches use consistent distance limits and fade at their outer ranges. Studio refreshes the fitted scene once for existing projects.

## Studio 0.3.75

- Keep the population value on one line beside the People on site slider.

## Studio 0.3.74

- Restore **Restart to update**. Studio checks for an open editor or active build, saves the current project session, and launches the staged release. The update area explains what needs attention if a restart is blocked.
- Reorganize the Studio sidebar around **View**, **Environment**, and **People**. Keep project actions at the top, move open and save commands into **File**, and pin update controls at the bottom. Explore adds video recording and the daylight cycle to their relevant tabs.

## Studio 0.3.73

- Shorten the companion glance and turn down toward the site in one continuous diagonal movement. The seated swing view always opens on a clear summer night.
- Give the live slides distinct Calgary lighting and weather, including sunny days, overcast light, summer rain, winter snowfall, and dusk.
- Filter the cassette exchange’s sun shadows spatially at native viewport resolution to keep their edges stable through the stepped timelapse.
- Choose Fly or Fade for each presentation slide. Fly is the default and includes the live swing and cassette exchange. An obstructed path uses a short fade between clear flight segments.
- Highlight each fitted cassette by programme on Allocation. On Framework, stagger 60 m pulls and returns for about a third of the modules and close each core bay while its cassette is out. Both scenes use the slide’s saved camera when set.
- Set a single Studio crowd of up to 400 people across the building, grounds, activities, and rides. The tower swings draw their other passengers from that crowd while keeping both authored chairs in Explore and Presentation. Studio refreshes the remembered project’s scene once to fit the new routes and cassette parts.

## Studio 0.3.72

- Frame the adjacent rider on the left of the seated Presentation shot. Lean over the chair's front corner on the right to see the rides, river, and Calgary skyline. The outward look holds through a revolution with a gentler horizon tilt and a more readable night exposure.
- Refit the dark-haired swing companion’s torso and hips from agency digitals and published measurements at the character’s existing height. The fit carries through the walking and seated animations.

## Studio 0.3.71

- Refit the dark-haired swing companion from front, three-quarter and profile photos. Narrow the cheeks, blend them into the jaw, soften the chin and refine the nose, eyelids, brows and hair around the temples. The neck and shoulders carry the fit through the same walking and seated animation.

## Studio 0.3.70

- Repair the dark-haired rider’s cheek contour in seated and walking poses. The cheekbones blend into the lower face through the base rig’s sculpted shapes.

## Studio 0.3.69

- Fit the dark-haired swing companion’s face proportions more closely to the supplied Chloe Bechini references. Round the hair crown and define the cheekbones and hollows. Lower the knit neckline and finish the sleeves just past the elbows.

## Studio 0.3.68

- Refine the black-haired swing companion from the supplied face references. Give her a longer oval face, less rounded eyelids, subtle lashes, finer brows and a wider, relaxed mouth. The same mesh appears aboard the swing and along her walking route.

## Studio 0.3.67

- Set the seated tower swing presentation to a clear Calgary night.
- Fit recessed coloured lights behind both seats, beneath the rotating truss and along the forward chains. The lenses fade in at dusk. Short downward beams light nearby riders and hardware in all Studio views. Existing project caches can use the new lights.
- Refine both riders’ faces. Give the black-haired rider a softer tapered jaw, narrow her head, restore her relaxed expression and slightly lengthen her brows. Fit the knit dress closer at the shoulders and give the Estonian rider blonde brows. Anchor the hair cap at the scalp while the loose lengths keep their volume.

## Studio 0.3.66

- Add public activity groups to the fitted district. Adult couples and trios gather on benches and by walls, and pairs hold hands along wider routes. The cast varies in age, size and styling.
- Fit slacklines, frisbee and football tosses, and picnics in clear lawn pockets in the warm-season scene. Seats, wall groups and walking pairs can also appear in winter. The Studio People toggle and character exposure settings include all of these groups.
- Animate the seated swing companions in Explore and Presentation. Fit a relaxed grip and resting hand to the chair, add shifts in posture and gaze, and clean up the knit shoulder and close-up hair. Shorten and slim the knit rider’s brows and give them a neutral black finish. Animate a fuller smile as she glances over. Set the dress’s horizontal colour bands to about two inches.
- Studio refreshes the remembered project’s scene once to generate activity locations.

## Studio 0.3.65

- Put both swing companions on seeded public walk routes. Give the dark-haired runner and the athletic blonde their authored proportions, and use a more relaxed seated pose fitted to the chair and lap bar.
- Rework Studio’s walk cycles using a whole-body motion-capture reference and heel-to-toe contact fitted to each shoe. Ease out-and-back turns on the fitted routes.
- Show the cassette transfer more side-on at the same axonometric elevation. Give the shot a finer shadow map and a four-minute background swing cycle with a longer stop at the platform.
- Reuse the prepared project scene from 0.3.64.

## Studio 0.3.64

- Add a live seated tower-swing view with a guided look and manual camera controls.
- Present a fitted cassette exchange in orthographic timelapse, with separate cassette markers, stepped visitor movement and Calgary sun. Show 150 modeled minutes in 24 seconds.
- Give presentation shots their own day, night, summer, winter and weather conditions. Keep the original project and ride state when returning to Studio. Reuse the existing primary scene cache.

## Studio 0.3.63

- Give the black-haired swing companion fuller eyebrows with less taper at the outer ends, and shorten her striped knit dress in the seated pose.
- Reuse the scene cache from 0.3.62.

## Studio 0.3.62

- Anchor the two tower-swing companions’ hair at the scalp, cover the hairline seams and keep the loose lengths wind-driven. Give nearby riders a clearer silhouette while preserving the character opacity controls.
- Reuse the scene cache from 0.3.61.

## Studio 0.3.61

- Fill in missing western context with 325 footprints from the registered master plan and estimated building heights.
- Fit approximately twice as many cattail in-pipes along the north bank.
- Reserve entire stair approaches for waterfront access when fitting terraces and their paths. Set the Ferris wheel landing clear of the rotating rims and match the retractable threshold to the new gap.

## Studio 0.3.60

- Fly the live camera in Presentation and save a view for each slide. Saved views open automatically for that project. Fitted views stay in the view menu, and **Reset** removes an override.
- Reuse the scene cache from 0.3.59.

## Studio 0.3.59

- Lay out the presentation with diagrams, bar charts, comparisons and separate source notes. Add full-screen Studio and presentation with **F11**, plus short fades for camera cuts.
- Give walkers a slower, grounded stride. Include animals and visitor equipment in the exposure settings. Let visitors take clearance-checked detours on dry grass and through the atrium. Keep wheelchair routes clear of stair flights.
- Refine both swing companions’ seated fit and wind-driven hair. Extend the western Calgary context with 595 surveyed buildings and add a weather-responsive Rocky Mountain horizon based on mapped summit coordinates and elevations.
- Fit denser pairs of taller, staggered cattail in-pipes along the north bank. Seat snow drifts into the grade and roof deck.
- Back narrow room-wall joints, keep dock landings and stairs clear of gantry footing envelopes, and use straight canal panels in three stock widths and five stock heights.

## Studio 0.3.58

- Fit the complete north-bank line in the native presentation, clip markers to the live view, and improve text contrast for keyboard navigation. Reuse the scene cache from 0.3.57.

## Studio 0.3.57

- Add a native split-screen presentation with the design rationale, topic-specific cameras, a ground-level view up through the atrium, and a rehearsal pass.
- Add a Windows installer, Start menu entry, recent projects and automatic reopening. Keep the scene cache across compatible releases.
- Place staggered coloured cattail in-pipes along the northern West Village river edge. Show incoming flow toward Poly Nation and reserve in-pipe footprints in site and ride generation.
- Bring the shared Calgary massing dataset to the web Site workspace.

## Infinite Rinse monuments and seasonal play courts

- Fit four staggered water towers and two path-connected splash courts on Parcel 4. Show the tower court as practice ice and the smaller court as snow play in winter.
- Add a sheltered warming stop with a schematic secondary heat-recovery loop beside the towers. Show the same layouts in Site, Render, Drawings and Studio 0.3.56.
- Reserve tower, court and approach envelopes before fitting site rides, paths, add-on plazas and planting.

## Live design rationale presentation

- Add a split-screen presentation with all existing topics, a topic picker and animated camera views derived from the current project. Keep the standalone rationale and PDF layout available.
- Clarify the architectural proposition and show the separate groundwater, play-water and heat circuits alongside the fitted Parcel 4 plan.

## Character appearance labels in Studio 0.3.55

- Keep slider values on one line in the Site life sidebar, including at 200% trail length.

## Character exposure controls in Studio 0.3.54

- Add live blur intensity, trail length and opacity controls under Site life. Studio remembers the settings across projects and launches.
- Refine the directional shader trail for walkers, cyclists, wheelchair users and ride passengers. Keep one animated pose per person and a crisp silhouette at zero blur.

## Furnished floor cuts and shared lobbies in Studio 0.3.53

- Frame one furnished level at a time in a northeast orthographic floor cut. Share the modeled partitions, fixtures and furniture between the cut and the walk-through.
- Fill shared lobby shelves and cabinet tops with books, board games, candlesticks, vases, speakers and baskets. Give the seating woven upholstery and throws, with warm light fitted to the paper pendant.

## Generated visitors in Studio 0.3.52

- Generate the ordinary crowd from the project seed using eleven MakeHuman body meshes. Vary height, build, skin tone, hair colour and clothing for walkers, riders and passengers.
- Keep both tower-swing companions’ authored appearances and the blonde rider’s wind-driven hair.

## Architectural entourage in Studio 0.3.51

- Give Studio’s walkers, cyclists, wheelchair users and passengers textured human meshes with a range of ages, builds, hair and skin tones. Pace the walking cycle to the distance each visitor travels.
- Apply a soft fade and directional exposure trail only to the people. Share animated meshes across visitors and simplify distant figures.
- Keep the blonde passenger’s halter dress and moving hair, and give the companion beside the player a striped knit dress.

## Tower swing companion in Studio 0.3.50

- Give the blonde rider in the next chair a black halter dress with bare shoulders and a skirt fitted to her seated pose.

## Material intensity in Drawings

- Fade material fills and surface texture from the shared Style tab. Floor patterns and coloured furniture recede while the drawing keeps its pen weights and cut fills. The setting carries into SVG and PDF output.

## Photo Mode controls in Studio 0.3.49

- Group lens, exposure and focus controls in a high-contrast camera panel. Keep **Take photo** in the bottom bar and add **F12** as a shortcut.
- Keep **Save photo…** readable while focused in the full-image review. Make the photo controls easier to read in smaller windows.

## Core room doors and atrium daylight in Studio 0.3.48 and on the web

- Fit hinged core room doors to corridor and shared-lobby openings. Use **E** to open or close a room door in Explore. Show the leaf and its swing in detailed cut plans.
- Add tall and sill-height atrium windows to selected rooms. Fit the wall finish around the openings and draw glazing with lighter cut linework than the wall.
- Give the Studio atrium a diffuse daylight fill that varies with the sun, clouds, glazing coverage and fins. The fill fades after sunset.

## Calgary context in Studio 0.3.47

- Expand the surroundings using an October 2026 building-outline archive and reported or estimated roof heights. Add mapped neighboring blocks, downtown massing and an extended river and terrain backdrop.
- Batch buildings in 320 m cells and limit their draw distance by height. Shorter buildings stop drawing sooner than the skyline.

## Clothing details in Studio 0.3.46

- Vary the garments on each line and add visible shirt collars and pockets, trouser stitching and dress hems.

## Cassette clotheslines in Studio 0.3.45

- Fit sagging lines between more neighboring cassettes. Hang draped shirts, trousers, dresses, socks, towels, quilts and sheets with clothespins.
- Add daycare birthday banners, party pennants and children's artwork on the facing walls or terrace posts. Reserve the cassettes served by the gantry exchange.

## Structural sections in Studio 0.3.44 and on the web

- Generate the load arrows when a site section passes directly through an outboard runway pier.

## Winter geometry cleanup in Studio 0.3.43 and on the web

- Share the four corner posts between the walls of each winter patio shelter.

## Site geometry cleanup in Studio 0.3.42 and on the web

- Draw the visible pavement aggregate once where paths, furniture pads and bridge approaches share the same surface.
- Share posts at pedestrian bridge rail joints and canal lookout corners. Keep the continuous guard and transition to the deck.

## Web recording and workspace switching in Studio 0.3.41 and on the web

- Capture the first hyperlapse frame when recording starts. Hold the last available frame through a slow render so short clips save and retain the chosen playback speed.
- Clear vertex attributes when closing a WebGL workspace so the sky draws correctly on reopening.
- Apply Alberta’s year-round UTC−6 in both solvers from June 18, 2026. [Official Time Act](https://kings-printer.alberta.ca/Documents/Acts/O05p7.pdf)

## Geometry and project state review in Studio 0.3.40 and on the web

- Fit the Studio river-wheel bolts to their bearing housings. Reject non-finite positions or normals in the native export and omit triangles that collapse after conversion to GLB precision.
- Triangulate the round foundations and mast caps as solid discs without collapsed faces or internal seams. Join stair and dock guards at shared posts and trim overlapping swing collars and zero-width module faces.
- Keep the loaded project's filename after a failed open. Preserve ride and visitor settings across seasonal reloads and use the same Calgary clock in Studio and the web app at the fall daylight-saving transition.

## Project editing and solar fins in Studio 0.3.39 and on the web

- Open the full local authoring workspace from **Project settings** in Studio. Edit the building, materials, site and other project settings, then apply and rebuild the native scene. Cancel closes the editor without changing the loaded project.
- Follow the Calgary sun using the selected project date and local time. The atrium fins can track to admit or block direct light, stay fixed open, or be removed. Scrub the clock or run Explore’s daylight cycle to see the blades move in both apps.

## Calgary context and drawing formats in Studio 0.3.38 and on the web

- Show low-poly Calgary context in Studio using public building outlines and roof heights. Omit buildings that touch the registered West Village study boundary.
- Keep paper and orientation controls above the Drawings preview, with format choices across drawing and document modes. Fit module floor sheets to one paper size, grid, orientation and scale across the entire set.
- Save and recall named drawing views with project JSON. Use concise SVG filenames and PDF print titles with the view, direction or floor, saved name and scale where applicable.
- Centre building and site drawings on the mast. Printed floor plans use the mast centre when selected.

## Ride details, night photography and materials in Studio 0.3.37

- Keep the warm footprints of shielded path, bridge, roof and ride-platform lights visible from the tower swings and drone camera. The footprints fade in at dusk while real spotlights serve the near view and keep their rendering budget.
- Keep Photo mode panning level with the established viewpoint. Review each photograph before saving a PNG and restore the last successful save folder across sessions.
- Add exposures up to 30 seconds. Hold the camera steady while time runs, accumulate the moving scene in floating-point buffers and let the coaster's recessed carriage lights follow the train.
- Move the Ferris wheel rims and spokes to either side of the cabin sweep. Add a pivot and hanger above each gondola, fit floors and benches inside the shell, and bridge the boarding gap with a retractable threshold.
- Align the coaster's running and guide wheels with the rail profile and shape the lap restraints around the seats.
- Blend offset texture samples on broad landscape and building surfaces to reduce obvious repeats while preserving directional materials.

## Banked tower swings and Studio 0.3.36

- Reverse the tower swings and bank each paired seat with its suspension as speed changes. The passenger view follows the chair’s position, direction and bank.
- Board the right seat in Explore. Place the tall, dark-haired rider in the mid-thigh striped knit dress to the left and the blonde rider in the right seat of the pair ahead. Animate the blonde hair with the ride’s speed.

## Drawings startup fix

- Version the Drawings scripts and workspace stylesheet together so a cached script cannot attach handlers to the previous layout’s controls.

## Drawing workspace and Studio 0.3.35

- Make the sheet preview the focus of Drawings. Group single-view settings into View and Cuts, expose only each set’s options in Document, and keep the Sheet and Style tabs available across modes.
- Share one pen palette across technical drawings and apply the same controls proportionally to authored vector diagrams. Add Letter, Legal, Tabloid and A0–A5 for drawings with flexible layouts.
- Allow close-range framing in Studio Photo mode while the scene is frozen. Pick a focus point on the visible geometry. Reset to POV and exit restore the camera angle and player viewpoint. Drone flight remains available.

## Registered module floor sheets and process interiors in 0.3.34

- Fit all tabloid module floor sheets at the same scale, based on the most constrained floor. Use that ratio in the preview, individual SVG and PDF exports, and the printed set.
- Fit industrial process skids, connected supply and return pipes, and floor drains in Infinite Rinse’s treatment and plant cassettes. Use the detailed furnishing library in fitted core rooms and plant spaces.

## Module cut plans by floor

- Fit all furnished cassettes on the selected floor to one 11 × 17 landscape sheet at a shared scale. Export a layered SVG or print one sheet per occupied floor, including the Firehall roof.

## Site weather and Studio 0.3.33

- Share bright blue sky, partially overcast, overcast, windy and precipitation presets across Site, Render, Explore and Studio. Save the selection with the project.
- Match the rain or snow to the scene's season. Adjust direct sunlight, cloud cover, haze and wind. Keep precipitation above fitted roofs and glazing, and pause Studio weather with Photo mode.

## Furnished module plans and Studio 0.3.32

- Develop distinct plans and detailed fittings for the five programmes, using the original residential and firehall sheets as references. Fit scaled-down layouts in shorter and reused shells.
- Add dimensioned module sheets with room keys and door symbols in the web app. Include Firehall roof cassettes and carry the fitted furniture into cutaways, Render, Explore and Studio.
- Print a single bound set of every installed enclosed module, ordered by floor and bay and followed by the Firehall roof sheets.

## Whole-site drawing extent

- Choose a close building context, Parcel 4 with the fitted rides, or the whole mapped West Village site in Drawings. Changing the extent fits the new view to the sheet.
- Use the entered plan centre in the tiled floor preview and on every printed floor sheet.

## Reassembled marine firehall and drawing controls in 0.3.31

- Rebuild the firehall shell from framed cladding sections. Fit shortened workshop roof cassettes for watch and crew space, connect their roof deck by a stair, and include the added rooms in permanent programme area and drawings.
- Find a dock-divider cut through the runway piers where available. Show the nearest support behind the cut when no pier shares a suitable axis. Keep whole boats and figures behind plan cuts and join district path surfaces at intersections.
- Give occupied programme volumes a 1.5 m cut, with shallow park, terrace and balcony decks. Use the detailed visitor geometry in the shared lobby views. Add independent ground cut fill and numeric project-relative plan centres.

## Scheduled module lighting and Windows Studio 0.3.30

- Fit ceiling lights to the individual rooms in each cassette. Use the project clock and seeded programme schedules to light windows and floors in Site, Render and Explore, and the same room circuits for Studio’s interior spotlights.

## Studio updates, branding and drone camera in 0.3.29

- Check for Windows updates at launch and hourly in the background. Show download and restart status in Studio, verify the release archive, and reopen the current project when restarting from the app.
- Use the Poly Nation ring mark in the Windows executable and Studio toolbar. Carry the web app’s cream surfaces and green controls into the desktop workspace.
- Add a free-flying drone camera to Photo mode. It works while time is paused and uses the same lens, exposure and PNG capture controls as the main camera.

## Gantry exchange clearance and Windows Studio 0.3.28

- Use four outboard vertical hoist lines and retractable chassis pins. A telescoping underfloor guide moves the cassette between the dock and the open lift zone. Keep the two dry staging cribs and select a new seeded order among the fitted docks each round.
- Check transfer heights and freight paths against the runway, dock stack and mapped site obstacles. Keep the cassette and hoist aligned through the gantry’s angular wrap in the browser and Studio.

## Coaster track sketches and Windows Studio 0.3.27

- Fit closed tracks from hand-drawn centre lines, preserving planned crossovers and checking their vertical separation, boarding and supports.
- Add inversion preferences and snap loop and corkscrew pins to a fitted track. Keep the previous ride when the requested layout fails. Save sketches and pins in project JSON for the shared model and Studio.

## People, wildlife and Windows Studio 0.3.26

- Shape the web figures with distinct hair, faces, fitted clothing and jointed limbs. Drive the walking pose from distance, with planted feet and opposite arm swing. Add species-specific faces, paws, wings and tails to the wildlife.
- Give Studio smoother close-up meshes, shaped clothing, more detailed wildlife and lighter meshes at a distance. Draw Explore motion trails from one figure mesh per pose in both apps.

## Coaster area drawing and Windows Studio 0.3.25

- Accept plan clicks across the visible map at any zoom so reverse-L coaster outlines can reach into the lower-left area. Keep counting corners while the temporary closing edge crosses the draft.
- Try compact curves along concave outlines in both directions when the initial circuits fail. Check the new layouts for a boarding straight, rail clearance and supported spans.

## Atrium timber geometry and Windows Studio 0.3.24

- Separate the ground timber finish from the slab and trim the straight boards, circular walks and their joints to meet without overlap. Back the staggered CLT mast joints with a recessed timber liner.

## Parallel Infinite Rinse pipework and Windows Studio 0.3.23

- Group atrium supply and return pipes into parallel runs with staggered elbows and separate wall sleeves. Add smaller returns alongside longer mains and fit the climbing wall around the grouped pipes.

## Parcel 4 blimp route and Windows Studio 0.3.22

- Give the cargo blimp three distinct passes around Parcel 4 with gradual changes in altitude, turning and distance from the centre. Use the same seeded route in the browser and Studio.

## Little Wien mural and Windows Studio 0.3.21

- Paint “I miss my crush” in larger rose lettering with a dark outline. Enlarge the yellow spade, club and diamond to sit alongside the three-V heart at a similar scale.

## Explore crowd exposure and Windows Studio 0.3.20

- Render Explore visitors at 65% opacity with directional shutter trails. The treatment includes ride passengers and canal visitors in both Explore views.
- Vary ages, body sizes, skin tones, hair and mobility aids. Give people who use wheelchairs the existing accessible routes.

## Coordinated foundation and transfer drawings and Windows Studio 0.3.19

- Seat the first storey of the canal-side columns and lift-core frames on the fitted transfer deck. The frame uses the correct bearing height for both level and raised canal crossings.
- Find an additional dry pier pair in the longest outboard runway opening on the default project. Mark the remaining spans beyond the study's 42 m support-layout limit in the foundation plan.
- Add a fitted foundation and transfer plan and a section through the canal-side column seats. Carry the same fitted geometry into the Phase 3 structural sheet and Studio.

## Cable-stayed dock details and Windows Studio 0.3.18

- Model the same-storey stays as round steel cables with pinned fork sockets and upper tensioners. Use outboard seats at the dock tips to clear the side rails.
- Share the cable geometry with the Build, Render, Explore and Site views, model-based drawings and Studio. Show the cable and its end fittings with steel finishes in detailed views.

## Explore daylight and hyperlapse and Windows Studio 0.3.17

- Play the Explore daylight loop in 30 seconds, 1 minute, 2 minutes or 5 minutes. Record walks at normal speed or as a 2×, 4×, 8× or 16× hyperlapse.
- Move the main canal footbridge west of the gantry and reconnect the district path across the peninsula and branch canal. Check the vertical pickup space above the module barge against the mapped bridges.

## Automatic gantry exchange and Windows Studio 0.3.16

- Run two public gantry laps, unload the riders, and swap a fitted dock module with an incoming canal load. Stage the two modules on separate dry cribs, then return the outgoing module to the barge. The sequence picks among eligible docks in seeded order and loops across the animated study views and Studio.
- Hold freight during the final stop while an Explore visitor is inside the selected unit. Keep the dock entrance closed through the exchange. The ride remains available in winter and on layouts without a fitted exchange.

## Windows Studio 0.3.15 photography and ride access

- Freeze time in Photo mode and set lens, aperture, shutter, ISO, focus and neutral density. Resume motion and save a frame-accumulated long exposure as PNG.
- Board fitted rides and guided canal craft with E. Add clearer gondola glazing, modeled bearings and glazing retainers, and captured coaster bogie details. Drive the Bow River's visible southeast current faster than the canal surface.
- Fit operable solid doors to private module entrances. Tap Shift to cycle through 1×, 2×, 3× and 5× while walking.

## Saved 609 defaults and curved CLT mast

- Use the designer's 609 project on first web launch. Reset to it from Files & export while keeping local autosave for returning sessions.
- Wrap the fixed swing mast in stacked three-piece curved CLT rings. Stagger adjacent courses by 60°. Show the fitted rings in 3D study views, drawings and Windows Studio 0.3.14.

## Furnished module cut plans

- Add a Module cut plans switch to floor cutaways in Massing, Build and Render. Cut the modules on the highest visible floor 1.20 m above their finished floor, exposing partitions, door and window openings, furnishings and terraces.
- Include fitted modules on project plans and add a printable drawing for any installed enclosed module, with layered SVG export.

## Close unintended wall joints

- Continue lift shaft enclosure through the slab depth and join the walls under each sill. Fit room returns to the same curved or faceted boundary as their wall faces.
- Close slab-edge joints on the atrium perimeter and exterior façade around the fitted openings and add a continuous mortar backing to the atrium tiles. The shared assembly carries these fixes into Build, Explore, drawings and Windows Studio 0.3.13.

## Atrium climbing wall and Infinite Rinse services

- Mount most of the climbing panels close to the atrium wall. Fit local overhangs over real service runs, with separate brackets and ties to the core. Keep the dry belay area and the bridge and stair clearance checks.
- Lay out Infinite Rinse mains, returns and risers as straight lengths joined by elbows, with wall sleeves and clamp supports. Carry the revised geometry into drawings and Windows Studio 0.3.12.

## Inhabited canals, Pumphouse arrival and Infinite Rinse infrastructure

- Fit a Pumphouse forecourt with a low timber stage and freestanding seating beside the nearby lobby approach. Model the north-bank injection wellheads and lower-core recovery pipework, with a dedicated site cut and drawing.
- Show people on fitted ride seats and in public summer boats. Add winter walkers, skaters, cross-country skiers and small vehicles on proposed canal ice, with dock-to-ice access where it fits. Give paths more varied walking lines, spacing and better-proportioned dogs.
- Detail guards with solid handrails, post plates, glass panels and metal pickets at the main public and module edges. Carry the site changes into Windows Studio 0.3.11.

## Firehall drawing coverage and glazed lobby entrances

- Include the fitted Firehall and its enclosed area in the programme schedule, plans, programme axonometrics and circulation diagrams. Show the crew hallway and the lower quay, and add a dedicated quay plan to the Phase 3 packet.
- Enclose both public lobbies with wide glazed panels, solid bases and upper panels. Show the paired glazed doors in the assembly and drawings, and open them on approach in Explore.
- Fix the wrapping date label and sidebar spacing in Windows Studio 0.3.10. Carry the glazed entrances and their door motion into the native viewer.

## Site life in Windows Studio 0.3.9

- Drive fitted ride motion and cargo blimp flight in the native scene. Give the tower swings continuous cycles and keep the boarding interaction at the roof platform.
- Add walkers, cyclists, wheelchair users and dogs on fitted routes, plus hares, squirrels and regional birds. Add native controls for ride motion, people and wildlife and retain their project settings.

## Below-grade Firehall views

- Add a north-up Site and Render cutaway with adjustable height for the canal launch, rescue slips and quay access. Project the ground-floor crew hallway as a dashed outline when it sits above the cut.
- Add an adjustable below-grade vector plan for standalone SVG and PDF export. Include the standard cut in the West Village site sections.

## Planted Infinite Rinse atrium and heat-recovery rooms

- Give the detailed atrium planted filtration cells, wet planting media, ceramic overflow pieces and layered ground finishes. Wrap the interior mast in curved laminated timber and give the crossings timber treads, soffits and bearings. Massing keeps the schematic beds.
- Add saved Materials controls for the mast wrap, walkways, wall finish and filtration. A small bathing court is optional and fits only in an available dry pocket.
- Fit saunas and steam rooms into suitable Infinite Rinse core rooms and cassettes, with bench tiers, warm service fittings and clean secondary heat transfer. Carry the detailed atrium and fitted programme into Windows Studio 0.3.8.

## Firehall on the south bank

- Fit the hall on the south bank of the primary canal before considering other banks. Fit compact parallel lanes and a dry repair room where the bank widens. Use the first eligible nearby ground-floor bay for an enclosed crew hallway.
- Close the wall between garage doors and around the workshop. Keep piers outside the launch apron and door tracks overhead, add roof lanterns and carry the new hall into site views, sections, exports and Windows Studio 0.3.7.

## Two climbing walls

- Carry the outdoor wall and holds from Massing into the shared detailed assembly. Show both walls in site views, drawings, exports and Windows Studio 0.3.6, with flat-backed parts for the print kit.
- Fit a climbing wall inside the atrium with a dry ground-level belay bay. Vary the lean and width as it rises, protect bridges, stairs and outlooks, and bring painted supply and return branches through its frame where an Infinite Rinse wall can serve it.

## Infinite Rinse heat services and fibre art

- Fit several sizes of exposed pipe and warm-air outlet to the atrium-facing rooms. Route horizontal mains between nearby rooms and risers where rooms stack, with openings and stair approaches kept clear.
- Show painted supply and return lines, round and rectangular vents, striped yarn sleeves and hanging fibre pieces. Carry the fitted services into the shared assembly and Windows Studio 0.3.5.

## Forward-facing paired tower swings

- Keep the tower swing phase continuous as the visitor simulation pauses, resumes or rebuilds. Use the same direction of travel for the seats, riders and passenger camera.
- Give each gondola two individual seats on a shared yoke, with four chain lines, modeled end links, clevises and individual lap bars. Fit the number of gondolas to the clear width at the roof platform.
- Use the updated swing assembly in the browser and Windows Studio 0.3.4. Keep the paired silhouette in the print kit.

## Windows Studio download in the web app

- Add the latest Windows Studio download to the Files & export menu, using the same release feed as the desktop updater.

## Furnished core rooms and complementary module interiors

- Fit private Love Hotel suites, small Senior Care homes, specialized Daycare modules, Firehall crew and response spaces, and an expanded Infinite Rinse programme inside the generated shells and reused vehicles.
- Furnish permanent rooms with laundry, kitchens, workrooms and shared gathering spaces. Fit a Daycare and Senior Care commons when their rooms have a compatible approach.
- Include the fitted uses in the Programme and Phase 3 documents and the portable project JSON. Use the same furnished assembly in Build, Render, Explore and Windows Studio 0.3.3.

## Connected ground-floor circulation in Parcel 4

- Remove the façade apron and the disconnected outer path arcs. Stop the graded lobby approaches at the mapped junctions, and use a crossing through the atrium where both thresholds fit.
- Give the climbing wall and fitted outdoor terraces short connections to the public paths. Use the same connections for the site plan and animated visitors. Draw the elevated gantry runway in broken line on the Phase 3 site plans.
- Carry the revised ground-floor geometry into Poly Nation Studio 0.3.2.

## Parcel 4 ride lights in Godot Studio 0.3.1 and on the web

- Add steady amber, peach and rose accents under ride canopies, handrails and eaves. The lenses brighten at dusk and sit behind opaque hoods. The coaster's coloured lighting runs along its covered boarding area.

## Godot Studio 0.3.0 material and lighting upgrade

- Shade fitted module cladding and reuse shells with the distinct grain, roughness and sheen of the authored finish. Apply metre-scale grass, paving, concrete, timber and snow detail throughout the model.
- Distinguish static ice from rippling open water and show reflections on glazing. Add subtle atmospheric depth to the district view.
- Use the fitted exterior fixtures as downward-facing warm lights after dark. Keep the fitted site, module geometry, seasonal pieces and saved project settings.
- Fit small canal outlooks, cycle repair stops, shelters and shared tables in the gaps along Parcel 4's paths. Add planting, winter wind screens and low lights with clear links off the through routes.

## One-file Unreal launcher preview

- Add a Windows launcher that opens a cached or published Unreal build and can build from `main` when Unreal Engine 5.6 is installed. The current ready-to-run download remains the Godot edition.

## Unreal Engine Windows Studio source

- Add Unreal Model, Plan and Explore views backed by the existing fitted project and its saved material, programme and site settings. Reuse the Render workspace's material grain with Unreal lighting.
- Add live Calgary daylight and seasonal scenes, moving lift cabs with a floor choice, module doors and a roof swing ride to the Unreal implementation.
- Embed the existing authoring workspace and add a Win64 packager with optional DLSS and a separate update channel. Unreal packaging and runtime verification are pending on Windows.

## Live seasons, cabin doors and tower swings in Windows Studio

- Change Calgary date and time with a live slider and Day and Night presets. Switch between the site's summer and winter geometry without leaving the view. Each prepared season stays available for quick switching.
- Close the lift cab while it moves. The car doors travel with the cabin and slide open with the landing doors.
- Board the tower swings at the elevated roof platform. The desktop crown, seats, paired chains and passenger view follow the same cycle as web Explore.

## Windows Studio import and layout repair

- Keep the Studio toolbar compact and the title on one line at launch and after project import.
- Fit projects in a hidden Windows WebView2 process and retry with a supported browser if that runtime cannot start. Accept browser launcher handoffs until the renderer delivers the scene.

## Poly Nation Studio for Windows 11

- Open project JSON in a native Godot Forward+ workspace with Model, Plan and Explore views. Use physical walking surfaces, fitted modules and dynamic lifts, tune the rendering quality, and capture PNGs.
- Edit the main building dimensions, programme shares, site orientation, season and daylight time. Save a regenerated project JSON for both applications.
- Cache generated scenes locally. Check the Studio release channel for updates and stage checksum-verified packages for launch.
- Board the cab first and choose a floor inside in both web and desktop Explore.

## Single viewport during workspace switches

- Keep inactive workspaces out of the layout even when the browser has cached an older stylesheet.

## Lift and module access in Explore

- Show lift doors at fitted core landings and lift enclosures on the public roof in the detailed model. In Explore, choose a floor and ride the animated cab from the door on your level.
- Open winter module doors as the visitor approaches. Walk through the dock into the furnished cassette, with secured docks still closed.

## Generate the Phase 3 packet on demand

- Open or restore the Phase 3 document set immediately. Select **Generate Phase 3 packet** to build the preview and enable printing. Project or photo changes clear the previous preview until you generate again.
- Keep the inactive Explore panel hidden in Drawings and in the printed packet.

## Visible heat recovery at the atrium edge

- Fit exposed heating supply and return pipes and louvred warm-air registers to Infinite Rinse walls facing the atrium. The assemblies follow the room layout and leave landings, stairs and door openings clear.

## First-person Explore workspace

- Walk the Render scene at eye height using mouse and keyboard or touch. Walkable surfaces follow the modeled paths, terrain, thresholds, bridges and stairs.
- Use the fitted lift stops and ride loading platforms. Wait for loading, follow the rendered carriage, and return to the platform when it stops.
- Record the viewport and save a local video. Project JSON carries the walking viewpoint.

## Portable project files

- Save and restore materials, individual module designs, site assets and placements, drawings and attached evidence, Build and Render settings, climate and print selections, and workspace framing in one JSON file.
- Apply the restored settings before rebuilding the active view. Keep older JSON imports compatible with the settings they contain.

## More compact coaster circuits

- Fit tighter eased turns, mirrored corkscrews and stacked crossings where the outline and site clearances allow. Animate the slower turns at a reduced speed. Use muted tubular piers on low spans and keep larger frames where the track rises or crosses an obstruction.
- Accept coaster outlines and guides across the Parcel 4 boundary on the mapped site, including clicks west of the parcel.

## Generate coasters from a drawn line

- Draw a line on the Site plan by dragging or placing points, then choose **Generate coaster**. The fitter searches around the guide for a closed circuit with a station and supports. Save the fitted area with the project so the coaster can refit when the site changes.

## Release inactive workspace previews

- Release a workspace’s scene, graphics buffers and canvas backing store when switching away. Site also releases its terrain preview when returning to Place on plan.
- Keep the project, live visitor state, camera framing, drawing options and attached evidence. Rebuild a previously generated 3D print preview on return when the project is unchanged.

## More variety on the canal walls

- Use “Fuck Cars” about a third as often and draw from a wider mix of slogans, tags and palettes. Add original painted kingfishers, prairie crocuses and bees, paper boats, moths, and hands holding a seedling. Let the illustrations span concrete joints and keep the named murals on clear concrete.

## Settings search

- Find settings from the header by label, keyword, or option. Results show where each control lives and open its workspace, tab, and section. When a control depends on another setting, the result explains how to reveal it.

## Materials sidebar spacing

- Restore the sidebar inset and give the dropdowns, swatches, and display toggles more room. Let the swatch grid use fewer columns when the labels need the space.

## Mountains mural at Ocean Motion

- Fit the mountains mural to a visible canal face near the generated Ocean Motion swing boat. It follows the first fitted boat when there are several placements.

## Repeatable coaster curves

- Assemble the route from true straights and a standard set of turn radii, with gradual changes in curvature and banking at the joins. Use broader vertical ramps at site crossings and keep the station level.
- Compare several inset alignments of narrow or irregular site outlines, and check the rails, footings, and transfer spans against the route and obstacles before accepting a fit.

## Closer detail views and protected murals

- Zoom toward the cursor or pinch midpoint in Site and Render, with a close-up range based on real dimensions at every site extent.
- Keep the designer’s named murals and messages clear of overlapping tags, older paint and roller buffs. Hand-draw the three Vs inside the yellow heart, with two above and one below.

## Firehall berths and canal murals

- Search both banks of the main canal before choosing a branch for the Firehall. Fit a shallow workshop pad where it preserves a dry link to the ring. Show sectional slip doors, with one in three raised, and keep the marine service walls clear of canal graffiti.
- Fit the yellow card suits at the Little Wien fork, a flowered heart by Pumphouse, a mountain piece and a single coaster mural with a goose and monkey flanking the lettering.

## Building visitors on district routes

- Continue a live visitor's trip from a fitted lobby walk onto the connected district paths. The same visitor can return through a connected lobby. Public walkers can change paths at junctions and use the public route through the atrium where it fits.
- Show separate building and district counts. Keep public walkers on their own slider and keep independent pollination trials on the building graph.

## Parcel 4 lettering and air deliveries

- Fit the designer's new graffiti inside the registered parcel. Give the housing and Crowchild pieces bank faces near the core and an exportable elevation sheet in the West Village site drawings.
- Show an animated cargo blimp with a full-size module suspended from its pickup sockets. The Site activity control pauses the flight along with the rides.

## Firehall fit on higher canal banks

- Keep the Firehall workshop at the core entrance level and fit a switchback stair and service lift down to the crew quay. The saved Parcel 4 placement now fits its requested six enclosed berths.
- Allocate permanent Firehall rooms in the ring when the canal wing cannot fit.

## Seasonal public docks

- Fit electric launches, rowboats, kayaks and canoes beside public docks and the atrium quay in summer. Stage sleds, ice bicycles and electric snowmobiles at the same edges in winter.
- Extend floats along clear reaches as needed. Keep the gangway and walkable deck open, and route bumper hovercraft around the parked equipment.

## Site placement editor

- Keep the tool, placed-object list and selected-object actions beside the plan. Match numbered markers to the list. Add plan zoom, drag-to-pan and Locate.
- Show the outline while drawing, allow individual points to be undone, and return to selection on cancellation. Make Delete and Undo operate on the selected saved object.
- Preserve the existing placement when a move fails. Keep accepted fits with their saved requests, and show which objects need a new location or a terrain check.

## Render finishes and shielded exterior lighting

- Give grass, paving, concrete, timber cladding, painted steel, water and snow procedural finishes at world scale. Fade fine texture at distance and cast directional daylight shadows from the permanent structures and landscape.
- Fit warm cutoff streetlights to dry path edges. Add recessed lighting to lobby entries, the ring promenade, terraces, bridge landings and ride boarding areas. Keep each light pool on its receiving surface.
- Apply the material and light treatment in both WebGL and software Render, including PNG snapshots.

## Ride structure and drawing review

- Give the canal swing ship bank-side A-frames, a clear overhead axle and a hinged boarding threshold. Show guide collars and seat suspension on the tower swings and captured running wheels and articulated mounts on the gantry cars.
- Make drawing details readable at phone and desktop sizes. Add keyed structural cuts, a site section legend, and the fitted district arrival route to the presentation and review packet.
- Capture the placed site views before building the Phase 3 sections, and release the terrain meshes once the still images are ready.

## Coaster turns and trains

- Compose the plan with straight, eased-radius and reverse turns fitted to the outline. Roll the running rails gradually into banks and keep the station level.
- Fit up to seven cars on longer boarding straights. Give the train teal shells, timber bands, programme colours and a Poly Nation ring on the lead car.

## Diagram legibility and cross-reference

- Separate water, paths, project footprint and site limits on the registered plan. Plot the actual atrium through-route and show where the two building sections are cut.
- Use one measured chart for programme allocations and studio targets. Key the circulation axonometrics, atrium and docking sections, and pair the frame and enclosure at the same view.
- Rewrite the visitor, topology and score examples as readable diagrams, including a worked encounter. Match the heat and daylight plan to its section and label the temperature scale.

## Wider Infinite Rinse slide turns

- Take the exterior run farther out to fit broad turns and ease their curvature into the wall sleeves. Ramp the grade at the launch and receiving pool.
- Deepen the column-mounted brackets for the longer reach and keep their members clear of the modular bay envelopes.

## Site rides and waterslide bearings

- Fit a coaster around its station, chain lift, first drop, lower course and brakes. Use an infield return where the footprint allows and a terrain-following profile in constrained canal reaches.
- Draw conspicuous lift and brake equipment, longer trains and a roof over the side-loading platform. Open up the splayed tower supports and time the train from the modeled track sections.
- Fit a shore-connected bumper hovercraft launch dock. Let the craft roam the canal and animate cushioned collisions over water and winter ice. Ease the river wheel between boarding positions and bring the swing boat back to a rest at its dock.
- Join the waterslide sleeves to the exterior run with tangent bends. Fit steel saddles and brackets to the facade columns and reserve their sweeps before assigning docks.

## Current drawings and canal wall artwork

- Lay out photographs and historical evidence on the final Phase 3 sheets. Use current building views for the assembly references and show the self-reflection text in the appendix.
- Use the same circulation graphics in Drawings, Phase 3 and Design Rationale. Emphasize lobbies and fitted stair flights, and keep modules light. Show the registered site, atrium cut, dock assembly and fitted gantry access in the presentation.
- Model layers of canal wall graffiti across casting joints, including aged pieces, roller buffs and newer tags. Distribute the designer’s anti-car messages and affirmations of pleasure and older sexuality along the canal network.

## Site path finishes

- Give the district paving, bridge approaches, promenade and local ties a muted concrete finish with fine aggregate and seasonal tones. Use narrow surface joints on the walking routes and bridge decks. Keep finish details in the drawing wash and out of the cut linework.

## Current project images for Drawings and Design Rationale

- Render the current placement, terrain, materials, district objects and seasons for Phase 3 sheets and presentation images. Use the registered plan where terrain is unavailable and label supplied variation 609 reference captures.
- Refresh the programme schedule from the active model when opening its document set, including after changes made outside Massing.

## ARCH 606 Phase 3 drawing packet

- Add **All deliverables · Phase 3** to the Drawings document sets. Print or save one A0 landscape PDF with the assignment index, scaled live drawings, earlier studies, review slides and appendices.
- Include the registered Parcel 4 plan, representative building plans, two sections, four elevations and current perspective studies. Attach photographs under the applicable physical model or process requirement.

## Roller coaster profile and structure

- Fit a smooth, banked circuit to the drawn region. Scale the lift and drop with the available space, and add upright loops where the profile has room for broad entrances and exits.
- Use low steel portals, founded braced towers, and fitted transfer trusses. Check whole members as well as footings against canals, public routes, buildings, and earlier rides.
- Report the fitted track length, height, and inversion count. Preview the train slowing at the station and lift and picking up speed on the descents.

## Engineered canal edge

- Model the proposed canals with concrete retaining stems, footings, and coping. Continue that finish at recessed access stairs, and keep the walls open at water connections.
- Use seed-stable graffiti and painted-over patches on exposed canal walls in the detailed site and building views and their drawings. Massing uses a plain concrete face.
- Show coping on the overhead plan. Add casting seams, layered graffiti styles and wave pieces, and a **Canal walls** close-up in 3D Site.

## On-demand workspaces and Massing trials

- Defer geometry, drawings and study calculations until their workspace opens. Keep the shared project settings and apply them to the selected view on entry.
- Run Pollination Trials and layout searches from the programme and circulation model. Record lightweight programme thumbnails and reuse the circulation graph across matched seeds.
- Cancel pending drawing preparation when leaving Drawings. Invalidate Print kit downloads when the project geometry inputs change and generate a replacement on request.

## Source comments for the architectural studies

- Explain the architectural intent behind the active model, simulation, site, assembly, drawings, climate, and fabrication code. Document design constraints and study assumptions beside the code that applies them.

## Poly Nation design rationale and decision record

- Reframe the jury deck around the original civic proposition and the decisions visible in the current building and district. Give the public gantry and canal module transfer their own illustrated treatment in Play.
- Add an illustrated 32-part design record, with the original sketchbook and Phase 2 site, earlier gantry options, current model views, and source links. The embedded and standalone decks support expanding and printing the full record.

## Portable West Village placement

- Include the Parcel 4 building pin, orientation, study settings, cached elevations and placed site objects in the project JSON. Loading an older JSON keeps the current site setup.
- Export the positioned building and the Parcel 4 surroundings to 3DM or the offline Rhino script when terrain is loaded.

## Site placement, winter patios and the Parcel 4 design record

- Keep walking and cycling routes visible in Place view. Select, move or redraw, and delete individual saved site objects. Place seasonal gardens, fountain plazas, patios, deck chairs and courts.
- Follow irregular coaster outlines with longer routes, taller drops and site clearance checks. Fit gantry platforms and reserve space for stairs, lift access and supports before landscaping the station.
- Show deeper snow at roof edges and beside cleared paths. Add temporary glazed winter enclosures on balcony and garden modules.
- Project existing buildings, planted groves and placed attractions into the Parcel 4 section in Drawings, with adjustable line strength preserved in SVG and print.
- Remove mapped vegetation and its OpenStreetMap lookup. Juniper groves and path planting are generated from the site design.
- Use softer aggregate tones and wider joint spacing on district paths, with a muted grass palette for summer terrain.
- Add a live north arrow and eight compass viewpoints to Site 3D terrain.
- Add a Parcel 4 design rationale and a detailed record of how the designer revised the project and its public spaces.

## Canal module logistics and district visitors

- Fit a floating canal transfer berth and preview the complete module delivery and removal sequence. Use a swivel spreader to change from the canal angle to the receiving dock. Winter turns off float operations.
- Run articulated passenger cars on both sides of the gantry and fit a ground-connected boarding station with a timed dwell.
- Animate scenario pedestrians on Site and Render paths, stairs, forecourts and bridges with a separate Site visitor count.

## Public gantry ride

- Run the gantry as a public ride by default between installations. Animate the caterpillar cars on the elevated runway and the scenic cabin on the other supports. Keep the parked and installation poses available in every live view.

## Atrium canal and public dock

- Connect landings to existing atrium paths, set planting beds back from the connectors, and fit a longer bank-side dock with two access stairs where they clear the structure. Show summer moorings where the channel is wide enough.
- Use flat ground-level glazing and roofed entry vestibules. Draw only transfer girders carrying the core, lateral bearings or swing mast.

## Runway load paths

- Route the water slide between permanent columns. Continue roof runway posts above lobbies and transfer their reactions through curved lintels to jamb columns. Preserve necessary lift, bridge and stair openings.

## Public ring, rooftops and winter evenings

- Fit an at-grade district route through both lobbies when a mapped path can be reconnected at both ends. Restore dry promenade links, climbing-wall seating and compact public terraces.
- Check every module insertion and withdrawal lane against terrain. Excavate and grade dry, unobstructed lanes and reserve the affected docks when the cut cannot fit.
- Cover exposed module and annular core roofs with continuous snow. Keep the roof paths, skylights and photovoltaic surfaces clear.
- Distribute junipers over each full region and fit a canal-side berry collection and storage building near circulation toward Parcel 1.
- Mount mast photovoltaics on edge rails inside an expanded swing collar. Add hooded lights and winter heaters to public routes and decks, with dim ride markers and downward light pools after dusk.

## District paths, bridges and Ferris wheel

- Build terrain-following concrete walks from the mapped centerlines and widths, with surface joints, native trees, seating and no outline borders. Fit full-width abutments and continuous approaches to both bridge ends.
- Cut a continuous stair recess for each fitted dock. Add a short connector to the district walk where it can fit on dry ground.
- Board the river wheel from the side with a retractable threshold. Add irregular ice edges and an upstream ice deflector.

## Site and Render

- Render now follows Site in the workspace bar. It opens on Parcel 4 with the same terrain, attractions, season and Calgary sunlight. It can also frame the full study district or the building, and download the current frame as a PNG.

## Seasonal landscape and bank access

- Add seasonal snow drifts beside cleared paths and on upper modules and the rooftop promenade. Give the river and canals a shared water and ice palette, with ripples in open water and fine seams in ice.
- Draw continuous roof promenade guards in Massing and the full assembly views. Recess dock stairs into retained banks and place the floats against the shore.
- Add pavement edges and planted medians to broad shared-use routes. Draw and save multiple juniper groves in the Site plan.

## Roof runway bearings and converted vehicles

- Support both roof rails from every available stacked column. Show independently supported sides and high ring transfers at roof openings.
- Generate railway and CTrain sections, school buses, motorhomes and intercity coaches on the standard module cassette. Retain the core-side dock entry.

## Solar panels and a tempered atrium

- Generate flush roof photovoltaics on compatible module roofs, with separate controls for the fixed swing mast and traveling gantry.
- Apply independent comfort targets to enclosed rooms and optional low background heat to the atrium and its open circulation. Compare clear-sky photovoltaic output with the simultaneous background heating load.

## Site seasons, accessible climate readouts and fitted attractions

- Fit the Site plan and 3D view to Parcel 4. Add Calgary solar angles for a selected date and time, summer and winter terrain, river ice with a wheel opening, and lights and heaters at public terraces.
- Share the live occupants, swings and traveling crane across Massing, Materials, Build, Render and Site. Keep static drawing and fabrication exports independent of animation.
- Show the temperature and daylight study in a selected-floor plan and section. Explain what the results imply for walking, lingering and heating or cooling.
- Preserve a ground-level public bridge when canal clearance permits. Fit a public landing and dock on a usable bank. Compare open water, walk-on glass and seasonal glazing.
- Test dock locations against the entire insertion and withdrawal lane as well as the installed structure.
- Fit attraction boarding approaches to terrain, keep ride supports clear of paths and water, and add larger round gondolas, a detailed swing boat and three recreational craft. Fit coaster lift hills and inversions around clearance envelopes.

## Gantry clearance and public approaches

- Route level elevated rails above the theatre, bridges and walks. Move pier pairs clear of district paths and lobby plazas.
- Bring lobby paths into the mapped non-motorized network and fit landscape programmes onto dry land up to 20 m beyond the elevated runway.

## Site attractions

- Add a movable Bow River paddle wheel, canal swing boats and canoe docks. Generate a coaster loop, station and cars inside a user-drawn area. Preview motion and import a local wheel OBJ.

## Canal clearance and district circulation

- Keep the level ground floor across the canal when the deepest transfer girder clears the study water by 3.5 m. Use the first elevated floor and a minimal datum adjustment when the lower span falls short. Preserve the atrium opening.
- Fit terrain-following walking and cycling routes before allocating docks. Give mapped bridges distinct arch, covered, truss, beam and cable configurations.

## Firehall core wing

- Extend the lower core directly along the canal for the marine workshop and berths. Continue the first elevated slab and match the opaque façade thickness. Reserve intersecting docks and move elevated runway supports clear of the wing.

## Connected Firehall and site clearances

- Place the marine hall within the permanent Firehall programme and favour nearby bays in the Firehall's ground-first module allocation.
- Show Pumphouse Theatre in plan and 3D using the registered vector footprint and a provisional 9 m height. Omit docks where the theatre or a mapped pedestrian bridge intersects their floor-specific envelope. Prefer those blank façade spans for climbing where clearance and dry access permit.

## Parcel 4 site registration and paths

- Align the West Village sheets to the three supplied PumpHouse Theatre and former Greyhound station GPS controls.
- Highlight Parcel 4 for placement and use it as the origin of the west-facing district section.
- Bring in the combined water and circulation sheet and the labelled parcel sheet. Draw the non-motorized paths at their mapped widths and add pedestrian bridges at water crossings.

## 3D Print kits

- Generate scaled Massing, Assembly and Structure kits from the current model. Preview the assembled parts and their bed orientations, and download individual STLs or the numbered ZIP with vector assembly and clear-sheet cut guides.
- Include the core, modules, mast, simplified swings and selected gantry. Split large assemblies for the X1 Carbon build volume and supply rail and clip samples where moving hardware fits.

## Loading feedback

- Show a full-page loading indicator during building recalculations, terrain loads and drawing generation.

## Site-linked programme and envelope studies

- Edit the West Village placement from Massing or Site. Reserve wet ground bays before module allocation, fit ground rooms to dry space, and recalculate circulation and recreation. Use the placed design in area schedules, programme drawings and occupancy trials.
- Compare recessed or projecting round-core dock frames and a faceted perimeter, with folding bay shutters and separate seasonal deck and module closures.
- Compare an open canal atrium and sloped glazing with public water access where it fits. Adjust insulated roof coverage and solar fins in the model and the heat and daylight study.
- Compare Calgary airport extreme days by floor, with an ideal HVAC case, a free-running case and estimated atrium daylight. Export the hourly results as CSV using modeled weather profiles anchored to observed daily temperatures.
- Fit three or six enclosed fireboat berths, a service quay and a marine workshop alongside the canal. Keep the new site space in a separate area schedule and show both directions of section through the hall.

## Linked West Village placement
- Carry the selected terrain and site-adapted building through Massing, Materials, Build, Render and regular Drawings.
- Route live occupancy along the graded site walks and reserve the nominal schedule and comparison trials for the base design.

## Aligned module entrances
- Coordinate the core jambs, folding closure, collar, level sill and module doorway across Massing, Materials, Build and Drawings.
- Guard the public-deck thresholds and reserve bays where the circulation cannot serve the full opening.

## Public canal lookouts
- Compare an atrium viewing bay, an open-air dock over the canal, or both. The solid walking strip, panels and adjoining floor share a finished level.
- Add a vector section of each active lookout type to the West Village site set.

## Caterpillar ride and elevated-track entrances
- Add five linked, articulated passenger cars and a pause control for the motion study on the level elevated rails.
- Clear both lobby axes beneath the runway and extend them through planted forecourts beyond the track. Adapt the walks to dry terrain in Site.
- Add a vector crane sheet for the ride and entrance portal.

## Ground-floor lobby entries
- Grade the dry public lobby approaches to meet the ground floor with level landings and a maximum 1:20 study slope. Show those walks in the site sections and flag entrances needing realignment.

## Continuous structural load paths
- Share dock-divider axes between the straight radial frame, roof crane bents and site bearings. Dock collectors, roof tie-backs and paired lift cores show the vertical and lateral load paths.
- Keep canal-interrupted stacks on steel crossheads and bank-to-bank girders. Give the dry mast a separate anchored pile-cap study and the greenhouse a ground-bearing slab on granular subbase.
- Add vector site sheets for the dock-to-foundation section and the greenhouse and mast foundation detail. The support grid drawing shows active stacks and roof runway bents.

## One-storey canal crossing
- Set the dry ground floor near grade. Open its footprint over the canal and move the bank-to-bank transfer grid to the first elevated deck.
- Clear intersecting ground-level dock bays in Site and site-inclusive drawings. Show the measured opening in the vector section set.

## West Village water and lower level
- Join the crane moat to intersecting waterways at the district study level. Keep the elevated rails level over terrain-adjusted supports and strengthen ring spans at channel openings.
- Fit separate lower-level programme into usable landward bays. Add a canal-fed firehall boat garage where the placement admits one. Show both in the vector site sections without changing the building programme totals.
- Show piled bank bearings below the canal transfer girders. The support model remains schematic.

## Landward West Village foundations
- Show continuous concrete stem walls and schematic piled grade beams beyond a 5 m horizontal setback from modeled waterways. Keep the canal bearings and clear spans open and add a landward foundation detail to the site section set.
- Include an 11 × 17 vector cutaway axonometric of the foundations with local water and a full-building inset.

## West Village district section
- Increase clearance over district water to 5 m and keep entry crossings level above the channel before descending to grade.
- Show the full building in pale linework and add an automatically scaled west-facing district section from the Bow River to 10 Avenue SW.

## Terrain-responsive West Village foundations
- Raise the ground floor over the sampled module envelope. Step foundations to dry ground, span canal crossings between bank bearings, and connect the raised lobby entrances to grade.
- Generate vector sections through the foundations, canal crossings and entrance approaches from the active Site placement.

## Programme document set
- Merge the programme schedule, floor and roof plans and axonometrics into one 11 × 17 landscape document. Pair plans at a common scale and restore saved Programme diagrams selections to the merged set.

## Larger shared lobby drawings
- Tighten the crop around adjoining rooms and corridor approaches and add intermediate architectural scales. Populate every lobby axonometric with a walker and seated activities, including a reclining reader where the casework provides enough space.

## Crane study drawing set
- Use a wide four-point hoist and a handoff to fixed receiving guides. The inboard heads release first while the outboard pair supports the tail.
- Print vector 11 × 17 landscape sheets for the elevated, moat and roof-only cranes. Use one shared cassette installation sheet with the retracted and attached hoist lines called out. Include the moat drawbridge sequence when selected.

## Continuous moat water
- End plaza paving and move amenities inside the inner bank. Fill the excavated ring with one continuous water surface under the pier-supported rails. Keep the moat clear where it meets the live terrain.

## Adjustable module spacing
- Fit the perimeter bay count to a minimum gap measured at the ring-side doors. Show the fitted gap and per-floor bay count in Massing and record them in exports and trials.

## Three crane supports and live positioning
- Scrub or enter a gantry bearing, park during unloaded travel, and choose a separate bearing and support on a drawing.
- Widened the moat drawbridges to 10 m clear and modeled the girder deck, hinge bearings, counterweights and approach interlock.
- Added the roof-only cantilever, hold-down rail, roof collectors and tied foundations. Reserved clearance at the atrium, swing, boarding stair, lifts and roof pavilions.

## Module façades, roofs and openings
- Use conventional cladding joints instead of colour bands. Added timber panels, protected exposed CLT, milled and reclaimed boards, rounded timber courses, cedar shakes, diamond zinc shingles and stamped tin shingles.
- Added five shell families, including a stacked-timber cabin, and independent roof handedness at each dock.
- Added optional window awnings and shades, modeled skylights and five patio door types. The chassis and dock-side entry retain their standard fit.

## Round mats for capsule groups
- Give each inward-facing bridge seating group one round mat.

## Gantry connections and cassette pickup
- Tied the hoist heads and carriage guides into the traveling steelwork and kept overhead ties across gaps in the roof piers.
- Matched four locking jaws to pickup sockets in the standard cassette chassis. Removed the rear couch swings and retained unloaded gantry travel.

## Shared seating at bridge landings
- Prioritize groups of three to five inward-facing capsules and fit a continuous rug to the seat openings. Smaller pockets can fit pairs.
- Verified the saved six-storey study and a two-group landing. Through routes keep their original paths and seating groups have their own approaches.

## Greater plug-in variety
- Generate eleven module forms including rounded trailers, vaults, stepped lofts and sawtooth monitors. Added lightweight stucco, vinyl, painted tin and riveted aluminum to the façade study.
- Similarity now aligns form before finish, colour and fenestration. The material area readout uses generated footprints and the chassis retains its standard dock interface.

## Traveling module crane
- Added a roof gantry with an outboard tower, pickup and cradle-transfer stages, recessed dock guides, and an unloaded couch-swing preview.
- Added elevated and moat runway studies, interlocked lobby drawbridges, a drawing override, and common paint for the crane and fixed steel swing mast.

## Seating pockets at bridge landings
- Fit three-seat capsules beside bridge approaches. Where space allows, up to five turn inward around a woven centre, with room for multiple independent groups. The route, door clearances and stairs stay open.
- Added a bridge seating toggle and optional simulation stops at the open side of each capsule.

## Program-led shared lobbies
- Removed standalone public lobbies from vacant bridge approaches and restored those bays to circulation, including in saved Materials studies. Shared lobbies still form where attracted programs can meet.

## Individual plug-in modules
- Added program similarity controls for seeded enclosures, claddings, openings, roof forms and short units with full-chassis terraces. Materials reports realized enclosed area and keeps the nominal massing allowances visible.
- Shared the generated openings and dock interface with Build. Added room partitions and program-specific furniture, separate interior and roof visibility, and varied garden, balcony and shop details.

## Full bridge lobbies
- Replaced side pockets with full two-sided public lobbies on feasible bridge approaches. Both arches align with the direct walk from the bridge to the outer corridor.
- Fitted shallow cabinet returns to the bay edges and routed simulated bridge arrivals through the furnished aisle.

## Public lobbies in open core bays
- Fitted furnished lobbies into large leftover core bays and gave bridge-side arrivals first choice of orientation. Each bay keeps a full-width radial lane and connections at both ends.
- Added the public lobbies to floor-area reporting, visitor routing, lighting and lobby drawings.

## Fitted lobby benches and paper lights
- Filled the clear gaps between the curved casework and programme walls with continuous, wall-scribed upholstered benches. The fit respects the planters and routes through each arch.
- Densified the overhead timber lattice while keeping the same support locations. Hung a paper ring pendant above the table, with coloured tabs inspired by the building's docking bays.

## Shared lobby locations and quarter domes
- Prioritized fitting a full shared lobby near a lift core or bridge approach, with a preference for connecting its corridor return directly to the junction. Removed the earlier freestanding landing furniture.
- Rebuilt the timber lattice as a quarter dome over one semicircular seating bay, with uprights that extend the generated casework and two intermediate supports.
- Increased maximum magnification fivefold in Massing and Build. Scroll and pinch now keep the detail under the cursor or pinch midpoint in view.

## Atrium stairs, landing lounges and lighting study
- Added furnished core and bridge landing lounges off the clear aisle. Shared through-lobbies use the continuous corridor floor under the rug, with fitted nook benches and occasional open timber canopies.
- Deepened the bridge decks and added a schematic midspan bearing at the fixed mast sleeve. Curved down-stairs use clear landings with optional short corridor links. Their area and navigation are included in the model.
- Added Render after Build with independent daylight and interior-light controls, assembled materials, and level cutaways.

## Vector PDFs and continuous floors
- Print and Save as PDF now use the layered SVG artwork for single sheets and drawing sets.
- Replaced the room tile hatch with a continuous exposed-aggregate finish and gave circulation a lighter, brushed surface.

## Room tiles and lobby details
- Rescaled the staggered room hatch to nominal 450 × 600 mm tiles and softened the joints. Paired paving bands continue to identify circulation.
- Extended one patterned rug beneath both lobby seating areas and across the aisle.
- Generated a crown profile and coloured inlay for each lobby arch from the programme of the room it serves.

## Lobby finishes and clear interiors
- Gave shared lobbies green upholstery and seeded violet rug patterns based on the ring, plug-in docks and opposing entrances.
- Added paired paving bands to circulation and staggered tile joints to room floors in Build, cutaway views and contextual lobby drawings.
- Confined diagonal core bracing to the lift enclosures and shortened side-frame receivers to the perimeter ring.

## Shared lobby drawing set
- Added automatically scaled axonometrics and plans for every shared lobby, with adjoining programme rooms and corridor approaches or a furniture-only view.
- Added a lobby-relative compass with the building centre as south, per-sheet vector SVG export and PDF printing for the complete set.

## Shared lobby fit and atrium guards
- Tried more room packings and a shorter lobby footprint for Attract pairs while preserving room minimums, the clear aisle, assigned docks and the area accounting.
- Added one to three shelf levels to selected bays behind the couches and stocked the open shelves with books, games and ceramics. Thickened the sofa cushions and added throw pillows.
- Added glazing and handrails to Build's upper atrium edges, lobby galleries and both sides of the optional atrium bridges. Bridge decks now follow the curved slab edges.

## Lobby approaches and built-in storage
- Aligned each shared lobby's clear aisle, arches and furniture to the corridor openings in its generated floor plan.
- Extended shelving and cupboards to the enclosing walls behind the seating, with clear approaches for the corridor and programme doors.

## Shared lobbies integrated into the plan
- Reshaped neighbouring programme rooms and public corridor strips to route visitors through the furnished lobby. Removed the former divider and screens from new layouts.
- Fitted mixed-height timber shelves and cupboards to the space behind the couches, with cushioned reading seats in deeper bays.

## Lobby circulation, planting and ride stairs
- Shared lobby planters now grow varied, seeded foliage about 2.2–2.75 m tall near the arch crowns. The foliage stays outside the clear passage and matches across Massing, Build and Drawings.
- Local main-corridor routes pass through both lobby arches. A divider closes the straight bypass while preserving access to docks on both sides.
- Lobby casework rises above the couch backs in varied open bays. Build adds fabric seams, timber grain and laminated arches. Per-pixel depth corrects overlapping triangles in the software canvas.
- Build shows folded stair treads, side trusses and end bearings above the glazed greenhouse roof. A solid sealed curb meets the boarding deck.

## Shared lobby plans and cut fills
- Added a focused horizontal cut at the selected shared lobby, with an adjustable height, an orthographic or perspective view, and a crop that stays anchored through scale changes.
- Added optional solid black fill at clipping planes. Closed cut contours retain their holes, respect visibility and export on a separate SVG layer.

## Drawing placement and section linework
- Added a lightening slider for strokes behind the perspective section cut. Preview, SVG and print retain the selected fade and the existing printed pen widths.
- Kept the same crop centre as scale changes. Added Centre at the current scale, used the clipped geometry for Fit and retained the Ground datum alignment.

## Walk-through shared lobbies and section perspective
- Attraction now participates in room ordering on its own. Fitted shared lobbies preserve the room minimums and link each pair through planted archways, half-round furniture and a clear passage set to 80% of the corridor width.
- Added centred lobby sections and a section perspective with adjustable focal length. The cut stays at the same physical scale in preview, print and SVG.

## Cable-stay floor framing
- Shortened the stay receivers and lower compression seats to the perimeter ring. Shared radial collectors now replace ordinary beams on their grid lines, resolving the crossing spans in Build and its drawing source.

## Cable stay connection and Site orbit
- Reworked the upper cable stay as a bolted paired-end-plate joint on a radial I-beam collector. Build and Drawings now share the pin geometry and show the idealized anchor forces and pin-offset moment.
- Set the Site orbit pivot to the placed project in the district and building views.

## Plan-led West Village study
- Replaced general GPS placement with a shared building pin on the supplied master, water and circulation sheets.
- Added an existing/proposed comparison on the district elevation grid, editable canal depth, and independent water and contour visibility. The PDF river and canal geometry can display with live elevations when map services are unavailable.
- Added a coarser elevation fallback and a Drawings switch for including the placed building and site.

## Structural fittings and Site fallbacks
- Added enlarged exterior fitting elevations to the 1:25 connection sheets, with separate SVG layers and service demand from the current dock study. Added the selected fittings to the structural document set.
- Improved architectural line visibility at small scales by comparing each stroke to the occluding face at the same subpixel position.
- Added the standard OpenStreetMap map API as a keyless fallback for the two Overpass hosts. Site now remembers the terrain contour visibility setting.

## West Village site study and overhead cameras
- Added mapped OpenStreetMap waterways, woodland and trees to Site. The West Village preset matches two Bow River crossings to the supplied drawings and cuts the proposed canals into the DEM at a shared river study elevation.
- Set Plan to a true vertical orthographic projection in the model viewers and plan drawings.
- Moved application scripts, styles and study data out of the main HTML. Browser suites now exercise the same asset loading as GitHub Pages.

## Slab depth and storey height
- Keep the ground-floor datum and typical clear height fixed when slab depth changes. The working model raises upper floors and the roof, with the revised datums shared by geometry, navigation, drawing cuts and exports.

## Connection drawings, terrain and document sets
- Saved Build visibility and level selections. Added a configurable Infinite Rinse water-load comparison to the core slab estimate.
- Added three layered 1:25 concept details tied to the selected dock system, including the module bearing and a proposed 500 mm service zone.
- Added a Site workspace for decimal coordinates and public elevation tiles, plus printable programme, circulation and structural drawing sets.
- Increased the contrast among five stable cladding tones on repeated modules to make the variation visible in whole-building views.
- Moved the roof-hung dock backspan below the public deck to clear rooftop circulation and rooms.

## Drawing outlines and Illustrator import
- Added independent overall silhouette and key component outline emphasis. Both work with distance-based line weights and export to named SVG layers.
- Updated the Illustrator import script to identify artwork using the SVG's layer list and temporary text markers that it removes after import.

## Scale-aware drawing pens
- Added an optional adjustment for pen weights at the current drawing scale. Fixed printed widths remain the default. Preview, SVG and print all use the effective widths shown in the line-weight panel.
- Put paper and pen colour pickers on one row. Replaced the footer’s paper-size label with a metric scale bar alongside the drawing ratio and added a ring-inspired north arrow to plans and axonometrics.

## Illustrator export and jury diagrams
- Reorganized exported SVGs into named top-level groups and added an optional Illustrator script to promote them to native layers. Hybrid shading is exported as editable vector fills.
- Made the pencil overlay more visible, added geometry-based construction lines and introduced subtle pressure variation within each pen layer.
- Added illustrated site, atrium, programme allocation and jury review slides. Every rationale slide now has a visual.

## Runout pool, drawing pens and jury rationale
- Extended the receiving pool along the slide exit and added a slide paint picker, hex field and sheen control.
- Added one to five physical line weights, distance and component assignments, a pen-over-pencil style and adjustable ink and paper colours. SVG drawings carry separate colour, texture, pencil and pen layers.
- Reworked the architectural rationale as an ARCH 606 jury deck and added diagrams of the dock closure, structural alternatives and slide landing.

## Slide wall joints, rooftop shops and paint
- Added a 36-sided Build slide with sleeves, flanges and fitted flashing at both façade crossings, plus an upper boarding platform and lower receiving pool.
- Modeled straight-sided prefabricated rooftop shops on skids and added an independent Materials scope for their structure and exterior finish.
- Added module paint palettes with editable custom colours and matte, satin and gloss options. Daycare starts with glossy bright colours varied by dock.

## Build rides and dock refinements
- Added the swing assembly and a waterslide with bolted section joints to Build and its drawings.
- Moved cable stays to the top of their own dock storey, removed the deep underfloor systems from the stacked layout, and added 220, 260 and 300 mm slab studies.
- Aligned framing sections to each bay. The Modules toggle controls the chassis, cladding and balcony or garden decks together.

## Dock structure comparisons
- Added eight Build dock systems, including underfloor frames, cable stays, roof hangers and tip columns. The selection carries through to Build-source drawings.
- Added a gravity comparison and flagged underfloor systems that enter grade or an occupied or reserved bay below.

## Shared model controls
- Matched orbit, two-axis pan, zoom, and the 3D, Plan, Side and Fit shortcuts across Massing, Materials and Build. Touch uses one finger to orbit and two fingers to pan or pinch-zoom.

## Dock structure and slab study
- Extended Build partitions to the slab above and kept door openings below their lintels.
- Replaced the shallow docking rails in Massing and Build with paired tapered steel trusses. Open decks, gardens and empty bays share the frame. Reserved bays stay clear.
- Added sealed or overhead-folded dock closures and aligned Build's girders, columns and dock ties to the bay grid.
- Added a conceptual gravity check for dock reactions, tip deflection and the beam-supported concrete slab.

## Module balconies and laundry
- Added semicircular balconies at the outer ends of Senior care, Love hotel, upper-floor Marine firehall, and about one fifth of Infinite Rinse modules.
- Added seeded laundry lines between Senior care modules and adjacent enclosed modules on the same floor. Balcony and laundry geometry appears in the Massing model, material previews, and Massing drawing and geometry exports.
- Included the module balconies in the Build assembly and its drawings.

## Material-led build and floor drawings
- Ordered the navigation from Massing through Materials and Build to Drawings.
- Added a compass and horizontal orbit for Elevation, floor-relative horizontal cuts, and a center snap for vertical cuts.
- Added a shared-scale floor-plan sheet and a printable set with one page per floor.
- Added material choices for commercial enclosures, the water slide, and the swing mast.
- Carried material assignments into the Build assembly, with a separate facade toggle. Drawings can use the Massing or Build geometry with the same assignments.

## Drawing composition and assembly studies
- Added drawing pan, Fit and Ground placement, axonometric compass directions, and hybrid linework with program colors or material textures.
- Grouped material presets by family, added core options for steel framing with rammed-earth cladding, and restricted module palettes to lightweight assemblies. Added stable variation to repeated module finishes.
- Added an independent experimental Build canvas for framing, slabs, walls, module chassis, and dock connections.
- Replaced the swing crown's upright ring bracing with tapered radial trusses based on the designer's section sketch.

## Drawings and atrium details
- Added a Drawings workspace with orthographic SVG linework and movable horizontal and vertical clipping planes.
- Added Letter and Tabloid drawing sheets in either orientation, with architectural scales and physical dimensions in SVG and print output.
- Straightened both lobby approaches and joined them to a circular path around the swing mast.
- Added a vertically braced truss profile to the moving swing crown.

## Model framing and swing boarding
- Fit now centers the visible model and adjusts zoom for the current angle and available space in Massing and Materials.
- Widened the swing boarding platform to leave 1 m beyond the parked chairs where space allows. Added a glass railing with a clear opening at the stair landing.

## Atrium and roofline
- Moved the Atrium bridges selector into Building and kept the selected view while changing the layout.
- Moved radial and aligned bridges closer to the swing mast with a fixed 0.65 m modeled gap.
- Matched the open atrium floor-edge railings to the bridge railings and kept the bridge landings clear.
- Oriented swing chairs and seated riders in the direction of rotation.
- Raised the conical glass roof ridge up to 8.4 m above the public deck. The boarding platform closes the roof at the top, with stairs above the glazing.
- Put the opposing lobbies, bridge arrangements, pitched glass roof and two-storey pavilions at the front of the design rationale. Detailed ride mechanics remain in the simulation notes.

## Material snapshots and circulation
- Added a PNG snapshot of the current material model with all six assembly cards and their material variants.
- Added persistent Massing and Materials navigation alongside Design rationale.
- Modeled two opposing lobby atriums and a walkable greenhouse crossing between their plaza approaches. Recorded the designer's cross-pollination intent in the design rationale.
- Added optional radial or vertically aligned atrium bridges to the upper-floor geometry, walking graph and trial comparison log.
- Pitched the glass greenhouse roof and added a ramp to the raised swing platform. Seeded roof heights now include occasional two-storey pavilions within the area cap.

## Allocation search
- Added **Optimize allocation** to compare built core-to-module ratios while preserving the total area of each program.
- Renamed the comparison button **Run Pollination Trial**.

## Programming and layout trials
- Removed the location dropdown. Select a room, module, or available dock on the model to open its program editor.
- Applying an optimized layout automatically runs a fast trial and adds the result to the trial log.

## Massing controls and navigation
- Promoted Materials in the header and moved New variation and Reset design beside Edit programming on the model.

## Layout optimization and trial comparisons
- Added **Optimize layout** to the trial drawer. It compares alternate module placements under the current program areas, manual assignments, and topology rules, then offers a preview before applying a better-scoring result.
- Put changed settings first in trial comparisons and highlight the new values. Layout and encounter changes follow.

## Trial log and Massing controls
- Moved fast trials into a collapsible right-hand drawer shared with Area Schedule. The baseline records the design and scoring inputs, and later runs show changes from the preceding result with a model thumbnail per run.
- Flagged comparable trial scores as minor or major increases or decreases.
- Removed duplicate relationship controls, the solver cost, and the clustered-program list from Topology Designer. Moved programming edits to the lower-right of the model and removed the viewport badge and seed label.
- Renamed the live encounter counter to Different prior rooms and explained which encounters it counts.

## Massing settings
- Made the settings rail roomier and increased tab, label, and input sizes. The Topology Designer can collapse to give the settings more vertical space.

## Fast comparison trials
- Both trial buttons use the latest massing edits and show progress, results, or cancellation in place.
- The trial processes five simulated minutes at browser speed using the existing fixed time steps and scoring.

## Design Rationale and workspace restoration
- Refocused the illustrated and text rationale on architectural programming, module placement, circulation, and materials. Showed how the Topology Designer shapes a generated ground-floor plan.
- Reloading a browser tab restores the active Massing, Materials, or Design Rationale view.

## Programming preview
- Highlighted editable rooms, modules, and docks on hover with the location and program shown before selection.

## Materials rendering and identity
- Added visible material names to the palettes and used depth-tested Materials rendering to clean up overlapping surfaces.
- Added a Poly Nation wordmark and an SVG mark based on the radial plan.

## Materials workspace
- Kept the live model visible above six collapsible, scope-highlighted assembly cards. Replaced material selectors with swatches and removed individual module editing.
- Added editable CAD benchmarks, an assembly takeoff with per-unit and total estimates, and a live summary of structural behavior and material diversity.

## Assembly schedule and Firehall placement
- Added exploded axonometrics for the core and module programs, with material variants, comparative mass and cost, and a qualitative strength profile.
- Firehall modules now fill compatible ground-floor docks first, with each upper floor capped by the count below.

## Materials and manual programming
- Added an independent Materials workspace with a refreshable massing snapshot, structural and exterior assignments, and saved rationale notes.
- Added room and module program editing and dock insertion in the massing model, with solver validation before applying an edit.

## Topology Designer
- Selected programs now cluster at 0% strength, with the slider adding emphasis.
- Widened the relationship diagram within the existing height.

## Topology and Materials
- Improved clustering for any selected program, including Firehall, with better core room alignment and a stronger preference for vertical module stacks.
- Repel now prioritizes separating same-floor room and module neighbors while allowing vertical neighbors. The topology panel reports any same-floor conflicts left by packing.
- Added a Materials phase placeholder with space for a future design rationale.
- Reformatted and documented the active JavaScript for easier maintenance.

## Topology controls
- Renamed Relationship strength to Clustering strength. The slider adjusts grouping and alignment for the selected programs. Attract, Neutral and Repel keep their own weights in the core, at module docks and in visitor routing.

## Swing ride refinement
- Doubled the time at the top from 30 to 60 seconds, for a 136-second cycle. Reduced cruise radius from 15 to 12 m and cruise speed from 60 to 40 km/h to lessen outward chain tilt.

## Codex handoff — V3.6 unchanged
- Packaged exact current index and illustrated rationale, prior HTML snapshots, previews, context, and portable regression tests. No app behavior changed during packaging.

## V3.6
- Integrated printable Design Rationale (11 illustrated sections), standalone companion.
- Full exterior promenade with program-influenced amenity zones and entry/climb approaches; outdoor area excluded from enclosed cap.
- Fully cyclic swing animation and visitor queue/load/ride/unload; 30-second top dwell, speed-dependent chain angle.
- Added navigation to exterior destinations and completed ride memory. No scoring formula change.

## V3.5
- Single sidebar, persistent Topology Designer + relationship strength, taller model viewport and score below canvas.

## V3.4
- Persistent cross-pollination dashboard, quick independent comparison trial; initially above canvas.

## V3.3
- Climbing wall width slider, 19.8 m height cap, reserved docks, outward slide crossing, climbing round trip scoring.

## V3.1–V3.2
- Furnished shared lobbies and per-program clustering; agent-based navigation; weighted encounter score, memory/fun bonuses and comparative trials.

## V3.0
- Grouped settings, numeric inputs, budget indicator, responsive UI, visibility and population geometry fixes.

## V2.x
- Core/module allocation, cap, dynamic circular room packing, topology, vacancies, entrance and circulation, roof, slide and swing, opaque façade, room minimum, cutaways, avatar placeholders, persistence and Rhino interchange. See COPILOT.md for exact version notes and docs/DESIGN_HISTORY.md for student direction.
- Include a downloadable PDF assembly guide and actual-size SVG and DXF acrylic cutting files in eligible 3D Print kits.
