# Simulation and scoring — V3.6

## Studio visitor motion

Studio routes human visitors along the fitted site and building graph. Its movement controller reads actor positions together at each physics tick and commits one accepted position for each walker, wheelchair user or cyclist. It checks predicted encounters, body clearance and floor support before accepting steps. The bicycle clearance includes its wheelbase and room for the handlebars during a turn. Visitors can stop entirely, with waiting time and stable ordering resolving competing requests. Wider returns use a checked curve. A confined reversal slows to a stop before reorienting.

Visitors keep their destinations during brief avoidance. Fitted activity and ride positions keep stationary visitors clear of passages. After a sustained blockage, a visitor can retrace part of its fitted route to a junction and take another route. Accepted travel advances the captured pose, and Studio interpolates the displayed position and pose between ticks. Explore records the live simulation. Authored exchanges identify sampled people in their playback controls.

The movement controller uses schematic body and clearance dimensions. The rehearsals cover controlled cases and a reconstructed 609 glazed façade view. Confined turns use a stationary reorientation with the idle blend. Captured pivots, captured starts and stops, and arbitrary stair foot placement remain separate animation work.

## Research intent
The user wants to compare how architectural distributions affect opportunities for cross-pollination across people and non-human occupants, rather than optimizing a static count of lobbies. Shared lobbies have highest encounter value, room co-occupation next, public gathering higher than passing. Room memories and recent fun should increase value. The implemented numerical model is an experimental hypothesis, not empirically validated social interaction, accessibility, crowd flow or animal behavior.

## Mechanics
`buildNavigation(m)` constructs nodes and edges from program rooms, modules, thresholds, circulation and hubs, lifts, greenhouse, roof, balconies and gardens, entry and plaza, activity islands and recreation. `makeOccupancy(m)` creates seeded human and animal populations. Humans visit rooms, modules, public destinations and rides. Dogs use public routes. The district has exterior and roof wildlife, and a subset of live visitors use dedicated bird flight and squirrel climbing routes in the atrium. The mast-climbing squirrel alternates short vertical stretches with diagonal runs fitted around the mast and away from bridge bearings. Humans and dogs enter and leave via the plaza. Lift passengers approach the fitted door, wait in arrival order, board the car and leave at the requested landing. A continuous group of lift edges makes one trip. Explore animates the matching cab and doors and gives the viewer access after the current passenger's trip. Dwell, destination choice, pathfinding, room and program memory, and temporary attraction toward feasible hubs drive movement. Wheelchair geometry and speeds do not constitute accessibility verification.

Default seed 606; 36 human visitors; live study speed 3×; fixed simulation increments 0.25 s, score sample each simulated second. `advanceScored` integrates both. Web Explore advances the live occupancy in real time so its building visitors walk at normal pace. Visual toggles don't change population counts. Building changes restart the live simulation. Simulation continues in rationale view unless paused.

A furnished shared lobby connects its two programme rooms and routes the local corridor through both arches. Room footprints and corridor strips swap sides at the approaches. The corridor openings set the direction of the aisle and its furniture. On two-band floors both openings at each end meet at the same arch. The programme doors share these end approaches, and casework fills the space behind the seats. Any dock threshold taken by a façade-facing room is reserved, and the other docks stay on the public route. For Attract pairs the solver can try a shorter lobby and alternate room packings. It keeps the aisle width and room minimums and counts lobby area as circulation. It can trade one module for an additional through-lobby, or try a second when no lobby fits. Encounters in the furnished space retain the shared-lobby weight. The planner tries to connect one full shared lobby to a nearby lift core or bridge end. A direct corridor return can link the approach to that junction, and the lobby keeps the same dwell and encounter rules as other shared lobbies. Shared program lobbies come from Attract pairs.

The crane installation stages, unloaded travel and Caterpillar motion preview use a fixed module inventory. The ride preview runs independently of the occupancy trial. For the elevated runway, the public network extends the two lobby walks past the track to the outer forecourts. Walking and gathering there use the existing public-space weights.

At occupied docks the route follows the center of the rendered sill from the outer corridor to the module or public deck. The route uses the same finished floor level as the threshold.

Core room routes use the same fitted doorway as the rendered room partition. Shared lobby rooms keep their side-door approaches, and the fitted care commons can also open onto its corridor. Saved trials from before this routing correction remain in the log. Their scores are only compared with trials using the same routing method.

When West Village is linked, live visitors enter along the modeled grade walks and use the available docks. Ground-level links over the canal opening are removed. Comparison trials and optimization use the same site-adapted layout and routes. The trial signature includes the placement and site study inputs so comparisons retain their site context.

In the live linked study, a building visitor can leave via a fitted lobby landing, walk on the connected district routes and return through a connected entrance. The same figure and mobility aid carry across the change. The building count covers the building's programme and approaches. The district count adds people on these outings to the public walkers set by the Site slider, including passers-by on the public atrium crossing. The two counts include each person once. District outings sit outside the encounter score and its time denominator. Independent trials and optimization retain the original building arrival and departure cycle.

The visual district population distributes part of the Site visitor budget to fitted seats and public canal trips. That population also uses varying lateral positions and slows behind other people on paths. The summer scenes show public electric boats and paddlecraft. Winter scenes have walkers, skaters, skiers and winter vehicles on clearance-checked runs. Ride passengers follow their carriage. These are visual occupancy and travel studies, with no individual queuing or boarding model. They are outside the encounter calculation.

Figures use distance-based poses for the stance and swing phases of each step. Their visual positions interpolate within the current route segment between live simulation updates. The Explore renderer draws one silhouette per visitor and fades a short trail based on their travel. The encounter calculation still samples the original simulation positions at fixed intervals.

Human and dog routes can enter either ground-floor lobby from the public promenade and cross the biofiltration greenhouse on straight approaches joined by a circular walk. Agents can take either side of the swing mast. The crossing uses the same geometry as the modeled paving. Encounters there use the existing greenhouse scoring weights.

Live browser views fit dogs around nearby people and the pool rims after sampling their routes. The displayed pose uses the length of the dog's body, including its muzzle and tail. Studio dogs share the walking visitors' local avoidance, and the encounter study uses the original route samples and timing.

Ground-floor visitors can also take the fitted aisles between the filtration pools, stop by the cushioned pool rims and return to the crossing or perimeter. Each new link is tested against the buffered pool footprints, the canal and stair approaches. The integrated seating stays within the basin footprint. The separate bathing court is included when switched on. Studio bakes these same links against the rendered walking surfaces and records which links admit wheelchairs in the simulation. Trial records distinguish the new routing method and retain the existing greenhouse encounter weights.

Optional upper-floor atrium bridges give agents a shortcut between sectors of the same floor. The routes connect both ends to the outer corridor, use the existing corridor weights and participate in shortest-path routing. Where a down-stair can meet clear landings, it connects the bridge approach to the level below. It uses the same stair restriction as the swing boarding route. Optional bridge seating fits in inward-facing groups alongside existing paths. A short spur connects the corridor to each group’s center, then leads to the open front of each capsule. Passing routes and the corridor encounter weight continue to apply. Trials record the seating setting and fitted cluster count alongside the bridges, stairs and shared lobbies. Stairs above the glazing connect the public roof to the swing platform at the ridge. Simulated visitors who use wheelchairs stay on routes without stairs.

Climb: ascend then descend to base, completion records fun; wall max 19.8 m. Slide: direct upper/lower IR landings, travel along swept path, recreation memory. Swing: `SWING_CYCLE`, `swingPose`, `buildSwing`, `advanceRide` follow 136 s cycle (18 boarding, 22 ascend, 60 cruise, 26 descend, 10 unload), 18 seats; modeled 40 km/h cruise and 12 m reference radius. Chain angle quasi-static speed-dependent. Queue at roof-level platform, stay seated in motion, unload onto same platform and accrue recent fun upon completion. The code's cycle offset starts at cruise rather than empty boarding. Durations except user-defined 60 s top dwell are implementation defaults.

## Score definition (checked in source)
`scoreSample(s,dt)` checks active pair distance ≤ 2.5 m and compatible zones: same floor, same zone or connected eligible adjacent like-category cells (corridor/plaza/roof/garden/greenhouse, excluding lift edges). Transit without an eligible zone does not score. Pair encounter is fresh if last eligible contact was >8 s ago. Each continuous encounter has ≤15 credited seconds. Counts and bonuses tracked; different human/non-human and different-kind encounters distinguished. The multiplier uses different agent kinds. Time denominator includes all active human and non-human agents. Editable base weights per ten credited seconds:

| Context | Default |
|---|---:|
| Shared lobby | 5 |
| Room/module/retail and slide landing | 3 |
| Garden/gazebo/outdoor | 2.5 |
| Plaza/entry/lobby | 2.5 |
| Balcony | 2.5 |
| Greenhouse | 2.5 |
| Ride / swing / climbing destination | 2.5 |
| Roof | 2 |
| Corridor/lift link | 0.5 |

Points = base weight × credited seconds/10 × applicable multipliers. Different remembered rooms (both non-null) ×1.5; different remembered programs (both non-null) ×1.2; different kinds ×1.3; either agent completed fun within 90 simulated seconds ×1.4. Example: ten seconds of a shared lobby encounter with different prior rooms/programs and recent fun = 5 × 1.5 × 1.2 × 1.4 = 12.6 points. Normalized rate = total weighted points × 100 / active-agent-minutes. Not a percentage or capped score. Live dashboard warms up before displaying the rate. Treat as modeled co-presence, not proof conversations occurred.

## Compare
**Run Pollination Trial** opens the trial log and advances five simulated minutes as fast as the browser can compute them. It uses an independent population while the live simulation continues at its selected speed. The oldest retained entry shows the baseline. Later entries show changed settings first, followed by differences in the generated layout and encounters. Each row highlights its new value. Score differences are displayed when the seed, visitor count, and scoring weights and multipliers match. A change of at least 10% and 5 points is flagged as major. The five-point minimum also applies when the prior score is zero. These labels describe the size of an individual result. Change one variable at a time and repeat across seeds to assess consistency. The eight most recent trials are saved locally and included in JSON exports with their model thumbnails.

**Optimize layout** tests up to eight alternative placements for the existing modules. It keeps the core rooms, program areas, module counts, visitor count, scoring weights, and topology rules fixed. Candidates must preserve manual module assignments and meet the Firehall and same-floor Repel rules. It ranks placements by their average score over three five-minute trials using the same simulation seeds for every candidate. The search previews the best sampled layout if it improves on the current one. **Apply layout** runs a fast trial on the applied layout and saves the result in the trial log.

**Optimize allocation** compares up to eight built core-to-module splits. It exchanges one to three 81 m² modules between programs and moves a shared core partition to transfer exactly the same area in the opposite direction. This keeps each program’s total floor area, the building’s enclosed area, and the total module count fixed. Candidates honor room minimums, reserved docks, manual assignments, Firehall stacking, and same-floor Repel. The search uses the same matched trials as Optimize layout. The preview shows the core share for each affected program. **Apply allocation** saves the exchange and runs a pollination trial. Changing a core-share preference or generating a new variation clears the exchanges.

## Known limitations
Heuristic topology and room connectivity, schematic ride loading and elevator use, no validated pedestrian accessibility, wildlife ethology, crowd capacity or ride safety. Score threshold and weights selected by AI to operationalize student priorities, not calibrated by data. Need sensitivity analysis and real-world evidence for any performance claim. Current code is authority if docs and implementation diverge; reconcile openly rather than silently changing model.

## Connected Firehall

At a linked site, the marine workshop opens directly onto the ground-floor ring corridor. Staff can reach Firehall modules through the same dock and lift network used elsewhere in the core. The workshop is outside the simulated public destination pool.

On open water, a schematic manoeuvre cycles through the fitted slips. An amber beacon flashes about six seconds before the fireboat moves. The sectional door rolls up its tracks and stays raised while the craft leaves and returns along the same launch lane. The boats remain on cradles in winter, and the beacons stay idle. The manoeuvre follows the site's motion setting and leaves the visitor simulation and its scoring alone.

The Marine Firehall presentation uses a fitted eastbound route where the hull fits. It waits for the door, keeps the craft straight until its stern clears, then shows the turn with roll, running trim and a short wake. The red and white light bar flashes during the departure. Its timing and motion are visual study assumptions.
