'use strict';

// Build assembles the permanent frame and reusable docks, then adds walls,
// fitted modules and public circulation from the solved design.

function buildGirderDepth(model) {
  return clamp((model.R - model.r) / 16, 0.35, 0.82);
}

function buildRingFrame(model) {
  const width = model.R - model.r;
  return {
    inside: model.r + Math.min(0.42, width * 0.16),
    outside: model.R - Math.min(0.48, width * 0.16),
    ringWidth: Math.min(0.32, width * 0.24)
  };
}

// Bay dividers align the dock jambs, radial beams, stacked columns and gantry
// posts. Lintels carry the modeled upper stacks to either side of a lobby opening.
function buildSupportGrid(model, inner = model.crane?.roofInner ?? buildRingFrame(model).inside) {
  const { inside, outside } = buildRingFrame(model), lobby = lobbyHoles(model.lobby, 0),
    landings = model.circulation.regions.filter(({ kind }) => kind === 'bridgeAccess' || kind === 'elevator'),
    width = Math.min(0.38, (model.R - model.r) * 0.30), pitch = TAU / model.slotN,
    blockedInner = (angle) => landings.some(zone => craneTouchesZone(zone, inner, angle, zone.kind === 'elevator' ? 0.29 : 0.14)),
    axes = Array.from({ length: model.slotN }, (_, j) => {
      const angle = (j + 0.5) * pitch;
      const arch = lobby.findIndex(([a, half]) => angDist(a, angle) < half + 0.34 / inner),
        blocked = blockedInner(angle), active = { inner: arch < 0 && !blocked, outer: arch < 0 };
      return { j, angle, arch, blockedInner: blocked, active, lintel: {} };
    }),
    lobbyTransfers = [];
  if (model.lobby.levels && model.roofPlan) {
    const top = Math.min(model.roofPlan.y, buildStorey(model, model.lobby.levels).base),
      bottom = Math.max(buildStorey(model, 0).base + 2.48, top - 1.36);
    if (top - bottom > 0.38) for (const side of ['inner', 'outer']) {
      for (const [arch, [axis, half]] of lobby.entries()) {
        const overhead = axes.filter(a => a.arch === arch && (side === 'outer' || !a.blockedInner));
        if (!overhead.length) continue;
        const relative = a => Math.atan2(Math.sin(a.angle - axis), Math.cos(a.angle - axis)),
          supports = axes.filter(a => a.active[side]).map(relative),
          left = supports.filter(d => d < -half), right = supports.filter(d => d > half);
        if (!left.length || !right.length) continue;
        const from = axis + Math.max(...left), to = axis + Math.min(...right),
          lintel = { side, from, to, bottom, top, radius: side === 'inner' ? inner : outside };
        lobbyTransfers.push(lintel);
        for (const a of overhead) a.lintel[side] = lintel;
      }
    }
  }
  return { inside, inner, outer: outside, axes, width, pitch, lobbyTransfers };
}

function drawCoreLobbyTransfers(mesh, model, grid, cut, color, showJambs = false) {
  for (const { side, from, to, bottom, top, radius } of grid.lobbyTransfers) {
    const height = Math.min(top, cut) - bottom;
    if (height <= 0.04) continue;
    const half = side === 'outer' ? 0.48 : 0.36;
    mesh.mark('Assembly_Lobby_Transfer_Lintels', `Curved ${side} lintel carries roof bearing loads to the adjacent columns`);
    mesh.sector(radius - half, radius + half, from - 0.20 / radius, to + 0.20 / radius, bottom, height, color);
    if (!showJambs) continue;
    mesh.mark('Crane_Lobby_Transfer_Jambs', 'Continuous pilasters beneath the runway transfer lintel');
    for (const edge of [from, to]) {
      const axis = grid.axes.find(({ angle }) => angDist(angle, edge) < 1e-6);
      if (!axis) continue;
      const base = coreSupportSeat(model, model.siteTransferredColumns?.has(`${axis.j}/${side}`)),
        head = Math.min(bottom + 0.12, cut);
      if (head > base) {
        const [x, , z] = coreSupportPoint(grid, axis, side, 0), size = coreColumnSize(grid, model.crane, axis, side);
        mesh.box(x, base, z, size, head - base, size, edge, color, true);
      }
    }
  }
}

function dockSupportAxis(grid, slot, side) {
  return grid.axes[mod(slot.j + (side < 0 ? -1 : 0), grid.axes.length)];
}

function coreSupportPoint(grid, axis, side, y) {
  return [grid[side] * Math.cos(axis.angle), y, grid[side] * Math.sin(axis.angle)];
}

function coreSupportSeat(model, transferred) {
  const plan = model.sitePlan;
  return transferred && plan ? plan.crossingSoffit - plan.foundation : 0;
}

function coreColumnSize(grid, crane, axis, side) {
  const bent = crane?.roofBents ? crane.roofBents.some(bent => bent.j === axis.j && bent[side]) : crane?.supports.includes(axis.angle);
  if (bent && crane.runway === 'cantilever') return side === 'inner' ? 0.62 : 0.83;
  return bent ? 0.54 : grid.width;
}

function coreLateralBays(model, floor) {
  return model.circulation.regions.flatMap((lift) => {
    if (lift.f !== floor || lift.kind !== 'elevator' || lift.R - lift.r < 0.5) return [];
    const radius = lift.r + 0.28, inset = 0.24 / radius, start = lift.start + inset, end = lift.end - inset;
    return end > start ? [{ key: mod((lift.start + lift.end) / 2, TAU).toFixed(5), radius, start, end }] : [];
  });
}

// Use the same floor datum for the corridor, cassette entry and detail drawings.
// The slab variant sets the depth beneath that walking surface.
function buildStorey(model, floor, thickness = model.slabThickness ?? BUILD_SECTION.slabThickness) {
  const { slabBase, slabThickness } = BUILD_SECTION,
    floorHeight = modelFloorPitch(model);
  const base = slabBase + floor * floorHeight + slabThickness,
    underside = base - thickness,
    soffit =
      floor + 1 === model.layers.length ? model.roofPlan.y - thickness : underside + floorHeight;
  // Both folded leaves fit under the perimeter girder above the opening.
  return { underside, base, soffit, head: soffit - buildGirderDepth(model) - 0.16 };
}

function coreLiftShaftArc({ q }) {
  // Meet the landing wall just behind its shaft face. A slab ending at the
  // bay boundary would project a horizontal strip into the clear shaft.
  const end = q.end + Math.asin((CORE_LIFT_CAB_CLEARANCE + 0.01) / q.r);
  return [(q.start + end) / 2, (end - q.start) / 2];
}

function drawSlabAroundLifts(mesh, { inner, outer, y, thickness, color, outline, openings, shafts }) {
  // Keep the shaft opening circular even when the rest of the slab is faceted.
  const rim = Math.max(inner, ...shafts.map(({ q }) => q.R)),
    slabOutline = rim > inner && outline ? { ...outline, point: (radius, angle, elevation) =>
      radius === rim ? mesh.ringPoint(radius, angle, elevation) : outline.point(radius, angle, elevation) } : outline;
  for (const arc of openArcs(openings))
    mesh.sector(rim, outer, ...arc, y, thickness, color, null, false, null, slabOutline);
  if (rim > inner) for (const arc of openArcs([...openings, ...shafts.map(coreLiftShaftArc)]))
    mesh.sector(inner, rim, ...arc, y, thickness, color, null, false, null, slabOutline);
}

function dockTrussDepth(fraction) {
  const { rootDepth, tipDepth } = BUILD_SECTION;
  return rootDepth + fraction * (tipDepth - rootDepth);
}

const DOCK_STRUCTURES = {
  'side-truss': {
    name: 'Tapered side trusses',
    note: 'The two trusses gain depth beside the module. Diagonals cross the side window zones.'
  },
  'side-portal': {
    name: 'Side frames with open panels',
    note: 'Vierendeel frames leave rectangular window zones between posts. Their deeper chords and rigid joints carry panel bending.'
  },
  'box-floor': {
    name: 'Shallow steel box floor',
    note: 'A 420 mm torsion box fits between stacked modules. The gravity estimate shows how much it would deflect as a free cantilever.',
    depth: 0.42
  },
  'cable-stayed': {
    name: 'Same-storey cable stays',
    note: 'Two stays run from the dock tip to the top of its own storey. Bolted heads meet the perimeter ring, which transfers the reactions into shared radial collectors.'
  },
  'roof-hung': {
    name: 'Roof-hung rods',
    note: 'Vertical rods hang from outboard roof frames. A stiff perimeter root returns the load into a collector below the roof, leaving the public deck clear.'
  },
  columns: {
    name: 'Outer tip columns',
    note: 'Exterior posts carry the tips down to grade with the sides open. The posts need foundations and space at the edge of the plaza.'
  }
};

function stayCollectorSection(model) {
  return {
    beamDepth: buildGirderDepth(model),
    flangeWidth: 0.23,
    flangeThickness: 0.027,
    webThickness: 0.016
  };
}

// Coordinates are relative to the core face in the radial direction and to the dock floor vertically.
function dockStayConnection(model, { base, soffit }) {
  const section = stayCollectorSection(model),
    tipReach = BUILD_SECTION.dockGap + MODULE.depth - 0.6,
    face = 0.025,
    pinReach = 0.27,
    upper = soffit - base - section.beamDepth / 2,
    lower = -0.12;
  return {
    ...section,
    tipReach,
    face,
    pinReach,
    upper,
    lower,
    rise: upper - lower,
    run: tipReach - pinReach,
    cableOffset: MODULE.width / 2 + 0.34,
    cableDiameter: 0.08,
    plateWidth: 0.34,
    plateThickness: 0.035
  };
}

function dockPerimeterFaces(model, offset) {
  const { outside, ringWidth } = buildRingFrame(model),
    reach = (radius) => Math.sqrt(Math.max(0, radius ** 2 - offset ** 2)) - model.R;
  return { inner: reach(outside - ringWidth / 2), outer: reach(outside + ringWidth / 2) };
}

function drawStayIBeam(block, start, end, bottom, section) {
  const { beamDepth, flangeWidth, flangeThickness, webThickness } = section;
  if (end <= start) return;
  block(start, end, bottom, flangeThickness, flangeWidth);
  block(start, end, bottom + beamDepth - flangeThickness, flangeThickness, flangeWidth);
  block(start, end, bottom + flangeThickness, beamDepth - 2 * flangeThickness, webThickness);
}

// The fork opens around the lug. Extrude its two cheeks once in the stay's local frame.
const DOCK_STAY_FORK_CHEEKS = [-0.073, 0.05].flatMap(side => extrudePolygon([
  [-0.057, 0], [-0.028, -0.059], [0.074, -0.073], [0.23, -0.055], [0.257, -0.036],
  [0.257, 0.036], [0.23, 0.055], [0.074, 0.073], [-0.028, 0.059]
], side, side + 0.023));
const DOCK_STAY_SOCKET_END = 0.425;

function drawDockStayFittings(mesh, head, tip, across, stay) {
  const zinc = rgb('#939d9b'), dark = rgb('#647170'),
    tube = (a, b, diameter, paint = zinc, sides = 8) => drawAtriumServiceTube(mesh, [a, b], diameter, paint, sides);
  function socket(pin, toward) {
    const axis = unit(sub(toward, pin)), up = cross(across, axis),
      at = (distance, height = 0, side = 0) =>
        pin.map((value, i) => value + axis[i] * distance + up[i] * height + across[i] * side);
    for (const [a, b, c] of DOCK_STAY_FORK_CHEEKS) mesh.tri(at(...a), at(...b), at(...c), zinc);
    tube(at(0, 0, -0.099), at(0, 0, 0.099), 0.066, dark);
    for (const side of [-1, 1])
      tube(at(0, 0, side * 0.085), at(0, 0, side * 0.106), 0.102);
    tube(at(0.217), at(0.377), 0.123);
    tube(at(0.376), at(DOCK_STAY_SOCKET_END), 0.098, dark);
    return at;
  }
  const fromHead = socket(head, tip);
  socket(tip, head);
  const center = (1.12 - stay.pinReach) * Math.hypot(stay.run, stay.rise) / stay.run;
  tube(fromHead(center - 0.22), fromHead(center + 0.22), 0.147);
  for (const side of [-1, 1])
    tube(fromHead(center + side * 0.219), fromHead(center + side * 0.265), 0.121, dark, 6);
}

// The two sides of a dock land near the dividing grid lines. Neighboring docks
// feed the same divider, so each core floor needs a single collector there.
function stayCollectorAxes(model, dockSlots) {
  const axesByFloor = new Map();
  for (const slot of dockSlots) {
    for (const floor of [slot.f, slot.f + 1]) {
      if (!axesByFloor.has(floor)) axesByFloor.set(floor, new Set());
      const axes = axesByFloor.get(floor);
      axes.add(mod(2 * slot.j - 1, 2 * model.slotN));
      axes.add(2 * slot.j + 1);
    }
  }
  return axesByFloor;
}

// Compare schematic service loads for an enclosed unit, public deck, saturated
// garden and vacant dock. Dimensions are in metres and forces are in kN.
function buildGravityStudy(
  model,
  assignments,
  structure = 'side-truss',
  slabThickness = model.slabThickness ?? BUILD_SECTION.slabThickness
) {
  const { dockGap, rootDepth, chordWidth, chordDepth, chordWall } = BUILD_SECTION,
    span = dockGap + MODULE.depth,
    chordArea = 2 * chordWall * (chordWidth + chordDepth - 2 * chordWall),
    deckArea = MODULE.area,
    shellArea = 2 * (MODULE.width + MODULE.depth) * MODULE.height,
    steelWeight = 105,
    steelModulus = 200e6; // kN/m²
  function moduleDeadLoad({ structure, facade }) {
    const shellMass =
      STRUCTURE_STUDY[structure][0] * deckArea + CLADDING_STUDY[facade][0] * shellArea;
    return shellMass * 0.00981 + 1.4 * deckArea;
  }
  // Keep a reference enclosed module in the comparison even when a variation has no occupied docks.
  let moduleWeight = moduleDeadLoad({ structure: 'steel-frame', facade: 'corrugated' });
  for (const slot of model.slots) {
    if (slot.blocked || (slot.p === EMPTY && slot.use !== 'retail')) continue;
    const { values } = moduleMaterialSelection(model, slot, assignments, state.seed);
    moduleWeight = Math.max(moduleWeight, moduleDeadLoad(values));
  }
  function inertiaAt(fraction) {
    if (structure === 'box-floor') return (3.8 * 0.016 * 0.38 ** 2) / 2;
    return chordArea * dockTrussDepth(fraction) ** 2;
  }
  function reaction(label, distributed, tip = 0) {
    // The frame starts at the face of the core. The module or deck starts beyond the threshold gap.
    function moment(x) {
      const loadedFrom = Math.max(x, dockGap),
        tail = span - loadedFrom;
      return (
        ((steelWeight / span) * (span - x) ** 2) / 2 +
        ((distributed * tail) / MODULE.depth) * (loadedFrom + tail / 2 - x) +
        tip * (span + 0.7 - x)
      );
    }
    let deflection = 0;
    const step = span / 64;
    for (let i = 0; i < 64; i++) {
      const x = (i + 0.5) * step;
      // Two trusses with two equal chords each give I ≈ A × depth². Integrate for a unit tip load.
      const inertia = inertiaAt(x / span);
      deflection += (moment(x) * (span - x) * step) / (steelModulus * inertia);
    }
    const rootMoment = moment(0);
    return {
      label,
      shear: steelWeight + distributed + tip,
      rootMoment,
      chordForce: rootMoment / (2 * rootDepth),
      deflection
    };
  }
  const openDeck = (1.5 + 4.8) * deckArea,
    saturatedSoil = 6 * (1.2 * 4.1) * 6,
    tipBalcony = ((Math.PI * 1.65 ** 2) / 2) * (1.5 + 4.8),
    cases = [
      reaction('Empty dock', 0),
      reaction('Enclosed + tip balcony', moduleWeight + (3 + 1.2) * deckArea, tipBalcony),
      reaction('Public balcony', openDeck),
      reaction('Saturated garden', openDeck + saturatedSoil)
    ];
  // The longest slab strip is at the outer rim between a primary and secondary radial beam.
  const slabSpan = (Math.PI * model.R) / model.slotN,
    slabWeight = slabThickness * 24,
    dryLoad = slabWeight + 1.5 + 4.8,
    slabMoment = (dryLoad * slabSpan ** 2) / 8;
  return { cases, span, moduleWeight, slabSpan, slabMoment, slabWeight, dryLoad };
}

// Idealized service reactions shared by the Build readout and the connection drawings.
function dockSupportDemand(model, assignments, structure, thickness) {
  const study = buildGravityStudy(model, assignments, structure, thickness),
    governing = study.cases.reduce((largest, row) =>
      row.rootMoment > largest.rootMoment ? row : largest
    ),
    arm = study.span - 0.6,
    connections = model.layers.map((_, floor) =>
      dockStayConnection(model, buildStorey(model, floor, thickness))
    ),
    stay = connections.reduce((shallowest, next) =>
      next.rise < shallowest.rise ? next : shallowest
    ),
    slope = stay.rise / stay.run,
    tipPair = governing.rootMoment / arm,
    anchorDown = tipPair / 2,
    anchorOut = anchorDown / slope;
  return {
    ...study,
    governing,
    slope,
    tipPair,
    stay,
    anchorOut,
    anchorDown,
    anchorMoment: anchorDown * (stay.pinReach - stay.face),
    stayTension: Math.hypot(anchorOut, anchorDown),
    deckCompression: 2 * anchorOut,
    stackedSupport: (tipPair * model.layers.length) / 2
  };
}

function showBuildGravityStudy(model, assignments, structure, slabThickness, waterDepth = 1) {
  const demand = dockSupportDemand(model, assignments, structure, slabThickness),
    { cases, span, moduleWeight, slabSpan, slabMoment, slabWeight, dryLoad, governing } = demand,
    { rootDepth, tipDepth, chordWidth, chordDepth, chordWall } = BUILD_SECTION;
  const freeCantilever = structure === 'side-truss' || Boolean(DOCK_STRUCTURES[structure].depth);
  let finding;
  if (structure === 'side-truss') {
    finding = `The trusses taper from ${rootDepth.toFixed(2)} m to ${tipDepth.toFixed(2)} m between ${chordDepth * 1000} × ${chordWidth * 1000} × ${chordWall * 1000} mm box chords. The governing load puts about ${(governing.chordForce / 1000).toFixed(2)} MN into each root chord.`;
  } else if (freeCantilever) {
    finding = `The ${DOCK_STRUCTURES[structure].depth.toFixed(2)} m underfloor frame gives about ${(governing.deflection * 1000).toFixed(0)} mm of idealized tip deflection in the governing case. Compare this with the ${Math.round((span * 1000) / 360)} mm reference of span / 360.`;
  } else if (structure === 'side-portal') {
    finding =
      'The table shows global gravity demand. Portal joints and chords also bend locally, so tip deflection needs a frame analysis.';
  } else {
    if (structure === 'cable-stayed') {
      finding = `At the shallowest same-storey angle, about ${((Math.atan(demand.slope) * 180) / Math.PI).toFixed(1)}°, each stay needs about ${(demand.stayTension / 1000).toFixed(2)} MN in tension under an ideal pinned-root check. Per upper anchor the stay pulls ${Math.round(demand.anchorOut)} kN outward and ${Math.round(demand.anchorDown)} kN down. The pin projection adds about ${Math.round(demand.anchorMoment)} kN·m at the plate. The two stays push ${(demand.deckCompression / 1000).toFixed(2)} MN back through the lower deck rails.`;
    } else if (structure === 'roof-hung') {
      finding = `The ideal tip support carries about ${Math.round(demand.tipPair)} kN per loaded deck. If all ${model.layers.length} floors used the governing case at the same dock, the roof pair could collect ${((2 * demand.stackedSupport) / 1000).toFixed(2)} MN.`;
    } else {
      finding = `The ideal outer post pair carries about ${Math.round(demand.tipPair)} kN per loaded deck. Its footing takes the combined reaction from the floors above.`;
    }
  }
  const waterLoad = waterDepth * 9.81,
    wetMoment = ((dryLoad + waterLoad) * slabSpan ** 2) / 8;
  $('buildEstimate').innerHTML = `
   <p class="hint">Reference gravity loads for an ${span.toFixed(2)} m dock. The estimated enclosed module weighs ${(moduleWeight / 9.81).toFixed(1)} t with fit-out, before occupants and snow. The study uses the heaviest installed assembly or a steel reference module.</p>
   <table class="build-estimate-table">
    <thead><tr><th scope="col">Case</th><th scope="col">Load kN</th><th scope="col">MN·m*</th>${freeCantilever ? '<th scope="col">Tip mm</th>' : ''}</tr></thead>
    <tbody>${cases.map(({ label, shear, rootMoment, deflection }) => `<tr><th scope="row">${label}</th><td>${shear.toFixed(0)}</td><td>${(rootMoment / 1000).toFixed(1)}</td>${freeCantilever ? `<td>${(deflection * 1000).toFixed(0)}</td>` : ''}</tr>`).join('')}</tbody>
   </table>
   <p class="hint">* Moment about the core face before crediting tip supports. ${finding} ${freeCantilever ? 'The tip estimate assumes elastic bending and a fixed root. Core rotation, web and connection movement add deflection.' : ''}</p>
   <h3>Core slab demand</h3>
   <p class="hint">${Math.round(slabThickness * 1000)} mm concrete at a ${slabSpan.toFixed(2)} m reference span between radial beams. At 24 kN/m³, the slab itself contributes ${slabWeight.toFixed(1)} kPa.</p>
   <table class="build-estimate-table"><thead><tr><th scope="col">Service case</th><th scope="col">Load kPa</th><th scope="col">kN·m/m</th></tr></thead>
   <tbody><tr><th scope="row">Dry reference</th><td>${dryLoad.toFixed(1)}</td><td>${slabMoment.toFixed(1)}</td></tr>
   <tr><th scope="row">With ${waterDepth.toFixed(2)} m of water</th><td>${(dryLoad + waterLoad).toFixed(1)}</td><td>${wetMoment.toFixed(1)}</td></tr></tbody></table>
   <p class="hint">Assumed dry loads are 1.5 kPa for finishes and 4.8 kPa for occupancy. The wet case adds ${waterLoad.toFixed(1)} kPa of uniformly distributed water. This is an unfactored one-way strip comparison. Tank weight, concentrated supports, saturated media, pumps, slide reactions and vibration need their own load cases.</p>
   <p class="hint">Slab reinforcement, shear, deflection, crack control, waterproofing and the load path through the beams and foundations still require design. The cable concept uses local receivers at the perimeter. Check combined reactions from adjacent docks, the ring transfer and any steel-to-core transition.</p>
   <p class="hint">Assumptions in kPa include 3.0 occupancy and 1.2 snow for enclosed modules, 4.8 occupancy on open decks and 6.0 saturated planter load over six planter footprints. The comparison uses 105 kN per dock as a common frame-weight allowance. Detailed design would establish actual member weights and check site loads, vibration, connections and load transfer.</p>`;
}

function drawAssemblyMember({ quad }, start, end, width, color, depth = width, angle = 0) {
  const direction = unit(sub(end, start)),
    radial = [Math.cos(angle), 0, Math.sin(angle)],
    side = unit(cross(direction, Math.abs(direction[1]) > 0.97 ? radial : [0, 1, 0])),
    across = cross(direction, side);
  const corners = (p) =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1]
    ].map(([u, v]) => p.map((x, i) => x + (width / 2) * u * side[i] + (depth / 2) * v * across[i]));
  const a = corners(start),
    b = corners(end);
  quad(a[3], a[2], a[1], a[0], color);
  quad(b[0], b[1], b[2], b[3], color);
  for (let i = 0; i < 4; i++) quad(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i], color);
}

function swingBoardingStairLayout(model) {
  const ride = model.feature.ride,
    { stairs, eaveY, stairHalfAngle } = ride.roofPitch,
    heading = model.circulation.bridgeAngle,
    cos = Math.cos(heading),
    sin = Math.sin(heading),
    half = ride.platformRadius * Math.sin(stairHalfAngle),
    start = model.r + 0.85,
    finish = ride.platformRadius - 0.22,
    point = (r, x, y) => [r * cos - x * sin, y, r * sin + x * cos],
    lower = { R:start, r:model.r, y:eaveY, landing:true },
    treads = [lower, ...stairs.slice(0,-1), { ...stairs.at(-1), r:finish, y:stairs.at(-1).y + 0.008 }],
    // The native floor follows the pitch of each flight and levels off at the actual landings.
    // A continuous surface lets the capsule cross nosings and descend without falling onto each riser.
    walk = [{ r:start + 0.15, y:model.roofPlan.y }, { r:start - 0.5, y:eaveY },
      { r:lower.r, y:eaveY }];
  for (const step of treads.slice(1)) {
    if (step.landing || step.r === finish) walk.push({r:step.R,y:step.y},{r:step.r,y:step.y});
  }
  return { heading, half, start, finish, point, treads, walk };
}

// The side trusses take the stair loads to bearings at the public roof edge and the boarding rim.
function drawBuildBoardingStairs(mesh, model, detailed = true) {
  const { heading, half, start, finish, point, treads } = swingBoardingStairLayout(model),
    ride = model.feature.ride,
    top = treads.at(-1).y,
    tread = rgb('#b7b9ad'),
    edge = rgb('#727d75'),
    steel = rgb('#465d56');
  const plate = (outer, inner, bottom, width, depth, color, x = 0) =>
    mesh.box(...point((outer + inner) / 2, x, bottom), width, depth, outer - inner, heading, color);
  mesh.mark('Swing_Boarding_Stairs', 'Folded treads, risers and landings');
  const profile = [{r:start,y:treads[0].y}];
  // A single folded shell shares the nose between the riser and tread. The leading strip
  // is part of the tread surface, so neither the tread nor its edge is drawn twice.
  function face(R, r, low, high, color, flip = true) {
    const vertices = [point(R,-half,low),point(R,half,low),point(r,half,high),point(r,-half,high)];
    mesh.quad(...(flip ? vertices.reverse() : vertices),color);
  }
  for (const [i, step] of treads.entries()) {
    const previous = treads[i-1], next = treads[i+1],
      low = (previous?.y ?? step.y) - 0.055,
      innerLow = step.y - 0.055,
      nose = step.R - Math.min(0.028,(step.R-step.r)*0.15);
    face(step.R,step.R,previous?.y ?? low,step.y,edge);
    face(step.R,nose,step.y,step.y,edge);
    face(nose,step.r,step.y,step.y,tread);
    face(step.R,step.r,low,innerLow,edge,false);
    for (const side of [-half,half]) {
      const sideFace = [point(step.R,side,low),point(step.r,side,innerLow),
        point(step.r,side,step.y),point(step.R,side,step.y)];
      mesh.quad(...(side > 0 ? sideFace.reverse() : sideFace),edge);
    }
    if (!next) face(step.r,step.r,innerLow,step.y,edge,false);
    if (i && (step.landing || i % 5 === 0 || !next) && Math.abs(profile.at(-1).r-step.R)>1e-7)
      profile.push({r:step.R,y:step.y});
    if (!next) {
      const contact = Math.sqrt(ride.platformRadius ** 2 - half ** 2);
      if (contact < profile.at(-1).r && contact > step.r)
        profile.push({r:contact,y:ride.roofLevel+0.16});
    }
    if (step.landing || !next) profile.push({r:step.r,y:step.y});
  }
  mesh.mark('Swing_Boarding_Stair_Bearings', 'Bearings at roof edge and boarding ring');
  for (const side of [-1, 1]) {
    plate(start, start - 0.42, model.roofPlan.y, 0.28, 0.17, steel, side * half);
    plate(finish + 0.19, finish - 0.2, top - 0.16, 0.28, 0.23, steel, side * half);
  }
  mesh.mark('Swing_Boarding_Stair_Trusses', 'Steel side trusses and guards');
  for (const side of [-1, 1]) {
    const foot = ({ r, y }) => point(r, half * side, y + 0.07),
      rail = ({ r, y }) => point(r, half * side, y + 1.1),
      member = (a, b, width) => drawAssemblyMember(mesh, a, b, width, steel, width, heading);
    drawHandrailRun(mesh,profile.map(rail),steel,.065);
    for (const [i, a] of profile.entries()) {
      member(foot(a), rail(a), 0.065);
      const b = profile[i + 1];
      if (!b || Math.abs(b.r - a.r) < 1e-7) continue;
      member(foot(a), foot(b), 0.12);
      if (!detailed) {
        mesh.quad(foot(a),foot(b),rail(b),rail(a),rgb('#c7dbd9'),mesh.glass,.38);
        continue;
      }
      member(i % 2 ? rail(a) : foot(a), i % 2 ? foot(b) : rail(b), 0.06);
      const infill = Math.ceil((a.r - b.r) / 0.14);
      for (let j = 1; j < infill; j++) {
        const share = j / infill,
          point = { r: a.r + (b.r - a.r) * share, y: a.y + (b.y - a.y) * share };
        member(foot(point), rail(point), 0.017);
      }
    }
  }
}

// The removable module sits between permanent side trusses, clear of the bay below.
function drawDockFrame(mesh, model, slot, storey, layer, showReturns = false, openPanels = false, seat = 0.05, grid = null) {
  const { dockGap, chordWidth, chordDepth, dockRailOffset, dockRootPlateWidth, dockRootPlateDepth } = BUILD_SECTION,
    { box, mark } = mesh,
    span = dockGap + MODULE.depth,
    lower = storey.base - chordDepth / 2,
    point = moduleTipPoint(model, slot, lower),
    sideOffset = MODULE.width / 2 + dockRailOffset,
    steel = rgb('#657b76'),
    web = rgb('#7c9088'),
    plates = rgb('#a87e5b'),
    panels = 4;
  const member = (a, b, width, color, depth) =>
    drawAssemblyMember(mesh, a, b, width, color, depth, slot.angle);
  mark(layer, `Slot_${slot.j}`);
  for (const side of [-sideOffset, sideOffset]) {
    const chord = (panel, top = false) => {
      const fraction = panel / panels;
      return point(side, span * (fraction - 1), top ? dockTrussDepth(fraction) : 0);
    };
    for (const top of [false, true])
      member(
        chord(0, top),
        chord(panels, top),
        openPanels ? 0.26 : chordWidth,
        steel,
        openPanels ? 0.42 : chordDepth
      );
    for (let i = 0; i <= panels; i++) {
      member(chord(i), chord(i, true), openPanels ? 0.27 : 0.15, web);
      if (!openPanels && i < panels) member(chord(i, true), chord(i + 1), 0.16, web);
    }
    for (const top of [false, true]) {
      const [x, y, z] = chord(0, top);
      box(x, y - 0.23, z, dockRootPlateWidth, 0.46, dockRootPlateDepth, slot.angle, plates);
    }
  }
  // Recess the crossmember tops to receive the cassette without raising the
  // fixed pedestrian threshold. The primary side chords retain their levels.
  const seatY = storey.base - lower - seat - 0.10;
  for (const depth of [dockGap, span / 2, span])
    member(
      point(-sideOffset, depth - span, seatY),
      point(sideOffset, depth - span, seatY),
      0.16,
      steel,
      0.2
    );
  if (showReturns) {
    // The jamb picks up both chord roots at the perimeter. The existing slab framing
    // carries the transfer inboard, so a second set of members cannot cut across rooms.
    mark(`Assembly_Dock_Perimeter_Receivers_L${slot.f + 1}`, `Slot_${slot.j}`);
    const girder = buildGirderDepth(model),
      foot = storey.underside - lower - girder / 2,
      head = storey.soffit - lower - girder / 2;
    for (const side of [-sideOffset, sideOffset]) {
      const jamb = -span + dockPerimeterFaces(model, side).outer - 0.04;
      member(point(side, jamb, foot), point(side, jamb, head), 0.24, steel);
      for (const height of [0, dockTrussDepth(0)])
        member(point(side, jamb, height), point(side, -span, height), 0.23, steel, 0.23);
    }
    mark(`Assembly_Dock_Node_Links_L${slot.f + 1}`, `Slot_${slot.j}`);
    for (const side of [-sideOffset, sideOffset]) {
      const axis = dockSupportAxis(grid, slot, side), node = -span + dockPerimeterFaces(model, side).outer - 0.04;
      for (const height of [0, dockTrussDepth(0)]) {
        const root = point(side, node, height);
        member(root, coreSupportPoint(grid, axis, 'outer', root[1]), 0.24, steel, 0.24);
      }
    }
  }
}

// Study alternatives retain the docking pitch, door and deck height of the baseline.
function drawAlternativeDock(mesh, model, slot, storey, structure, seat = null, grid = buildSupportGrid(model)) {
  const { dockGap } = BUILD_SECTION,
    { mark, box } = mesh,
    span = dockGap + MODULE.depth,
    point = moduleTipPoint(model, slot, storey.base),
    steel = rgb('#657b76'),
    cable = rgb('#4e595b');
  const member = (a, b, width, color = steel, depth) =>
    drawAssemblyMember(mesh, a, b, width, color, depth, slot.angle);
  mark('Assembly_Dock_Connections', 'L' + (slot.f + 1) + '_Slot_' + slot.j);
  if (structure === 'box-floor') {
    const { depth } = DOCK_STRUCTURES[structure];
    const [x, y, z] = point(0, -span / 2, -depth - (seat ?? 0));
    box(x, y, z, 3.8, depth, span, slot.angle, steel);
    for (const offset of [-1.72, 1.72]) {
      const axis = dockSupportAxis(grid, slot, offset), root = point(offset, -span, -0.16);
      member(root, coreSupportPoint(grid, axis, 'outer', root[1]), 0.27);
    }
    return;
  }

  const side = MODULE.width / 2 + 0.14;
  const stay = structure === 'cable-stayed' ? dockStayConnection(model, storey) : null,
    railY = stay?.lower ?? -0.16;
  for (const offset of [-side, side])
    member(point(offset, -span, railY), point(offset, 0, railY), 0.2, steel, 0.32);
  for (const depth of [-span + dockGap, -span / 2, -0.6])
    member(point(-side, depth, -(seat ?? 0.01) - 0.10),
      point(side, depth, -(seat ?? 0.01) - 0.10), 0.17, steel, 0.2);
  mark(`Assembly_Dock_Node_Links_L${slot.f + 1}`, `Slot_${slot.j}`);
  for (const offset of [-side, side]) {
    const axis = dockSupportAxis(grid, slot, offset);
    for (const height of stay ? [railY, stay.upper] : [railY]) {
      const at = stay && height === stay.upper ? Math.sign(offset) * stay.cableOffset : offset,
        connection = stay ? dockPerimeterFaces(model, at).outer : 0,
        root = point(at, connection - span, height);
      member(root, coreSupportPoint(grid, axis, 'outer', root[1]), 0.23);
    }
  }
  if (!stay) return;
  const pair = [-1, 1].map(sign => {
    const rail = sign * side, offset = sign * stay.cableOffset;
    return { rail, offset, head: point(offset, stay.pinReach - span, stay.upper),
      tip: point(offset, stay.tipReach - span, stay.lower) };
  });
  mark('Assembly_Dock_Stays_L' + (slot.f + 1), 'Slot_' + slot.j);
  for (const { head, tip } of pair) {
    const axis = sub(tip, head), inset = (DOCK_STAY_SOCKET_END - 0.03) / Math.hypot(...axis),
      start = head.map((value, i) => value + axis[i] * inset),
      end = tip.map((value, i) => value - axis[i] * inset);
    // Use enough sides for both the close view and clean silhouettes in the drawing export.
    drawAtriumServiceTube(mesh, [start, end], stay.cableDiameter, cable, 40);
  }

  const block = (offset, start, end, bottom, height, width, color = steel) =>
    box(...point(offset, (start + end) / 2 - span, bottom), width, height, end - start, slot.angle, color);
  mark('Assembly_Dock_Stay_Fittings_L' + (slot.f + 1), 'Slot_' + slot.j);
  const across = [-Math.sin(slot.angle), 0, Math.cos(slot.angle)];
  for (const { rail, offset, head, tip } of pair) {
    // Weld a seat to the outside of the tip rail to keep the loaded cable clear of the chord.
    block((rail + offset) / 2, stay.tipReach - 0.145, stay.tipReach + 0.13, railY - 0.136, 0.09,
      Math.abs(rail - offset) + 0.132);
    block(offset, stay.tipReach - 0.088, stay.tipReach + 0.055, railY - 0.09, 0.14, 0.068);
    drawDockStayFittings(mesh, head, tip, across, stay);
  }

  mark('Assembly_Dock_Stay_Anchors_L' + (slot.f + 1), 'Slot_' + slot.j);
  for (const { rail, offset } of pair) {
    const node = dockPerimeterFaces(model, offset).outer,
      { beamDepth, face, pinReach, upper, plateWidth, plateThickness } = stay;
    // Keep the lug and its short steel receiver in the stay plane. The receiver
    // ends at the outer ring, where the shared radial floor grid takes over.
    const bottom = upper - beamDepth / 2,
      behind = face - plateThickness;
    drawStayIBeam((...args) => block(offset, ...args), node, behind, bottom, stay);
    block(offset, behind, face, bottom, beamDepth, plateWidth);
    block(offset, face, face + plateThickness, bottom, beamDepth, plateWidth, cable);
    block(offset, face + plateThickness, pinReach + 0.047, upper - 0.064, 0.128, 0.068);
    // Bring the lower rail back to the same perimeter line without extending its
    // off-axis compression stub across the floor or into the slab.
    const seatBottom = storey.underside - storey.base - 0.2;
    block(rail, dockPerimeterFaces(model, rail).outer, -0.04, seatBottom, 0.17, 0.23);
    block(rail, -0.04, 0, seatBottom, railY + 0.16 - seatBottom, 0.28);
  }
}

// One shared pair of posts or hangers carries all active decks in a stacked dock line.
function drawSharedDockSupports(mesh, model, slots, structure, slabThickness, grid) {
  const { mark, box } = mesh,
    roof = model.roofPlan.y,
    span = BUILD_SECTION.dockGap + MODULE.depth,
    stacks = new Map(), roofReturns = new Set();
  for (const slot of slots) {
    const pair = stacks.get(slot.j) ?? [slot, slot];
    pair[1] = slot;
    stacks.set(slot.j, pair);
  }
  for (const [bottom, top] of stacks.values()) {
    const point = moduleTipPoint(model, bottom, 0),
      steel = rgb(structure === 'columns' && model.slots[bottom.j].blocked ? '#a2735d' : '#657b76'),
      member = (a, b, width, depth) =>
        drawAssemblyMember(mesh, a, b, width, steel, depth, bottom.angle);
    mark('Assembly_Dock_Stack_Supports', 'Dock_' + bottom.j);
    for (const offset of [-2.39, 2.39]) {
      if (structure === 'columns') {
        const height = buildStorey(model, top.f, slabThickness).base - 0.13;
        const [x, , z] = point(offset, -0.6, 0);
        const grade = model.siteGroundAt?.(x, z), foot = grade ?? 0.14;
        if (grade === undefined) box(x, 0, z, 0.95, foot, 0.95, bottom.angle, steel);
        else box(x, grade - 0.56, z, 1.2, 0.56, 1.2, bottom.angle, rgb('#a6a28f'), true);
        if (height > foot) member(point(offset, -0.6, foot), point(offset, -0.6, height), 0.28);
        continue;
      }
      const bottomDeck = buildStorey(model, bottom.f, slabThickness).base - 0.13,
        anchor = roof + 0.44,
        mast = roof + 3.25,
        root = -span + 0.28,
        collector = roof - slabThickness - buildGirderDepth(model) * 0.65;
      member(point(offset, -0.6, bottomDeck), point(offset, -0.6, anchor), 0.085);
      member(point(offset, root, anchor), point(offset, -0.6, anchor), 0.26, 0.38);
      member(point(offset, root, mast), point(offset, -0.6, anchor), 0.24);
      member(point(offset, root, collector), point(offset, root, mast), 0.36, 0.46);
      // Return the moment into the roof framing below the public deck. The perimeter root is
      // schematic and would need a designed moment joint and an inboard tie to the core.
      mark('Assembly_Dock_Roof_Backspan', 'Dock_' + bottom.j);
      const axis = dockSupportAxis(grid, bottom, offset), outer = coreSupportPoint(grid, axis, 'outer', collector),
        inner = coreSupportPoint(grid, axis, 'inner', collector);
      member(point(offset, root, collector), outer, 0.37, 0.48);
      if (!roofReturns.has(axis.j)) {
        roofReturns.add(axis.j);
        member(outer, inner, 0.37, 0.48);
        member(inner, [inner[0], collector - 0.55, inner[2]], 0.26);
      }
      mark('Assembly_Dock_Stack_Supports', 'Dock_' + bottom.j);
    }
  }
}

// The fixed receiver squares off the jambs and carries an inward-folding bay door.
function drawDockClosure(mesh, model, slot, storey, installed = dockInUse(slot), presentationCassette = false, openContact = false) {
  const { width, half, plane, inner: innerFace, jamb } = dockBayOpening(model, slot),
    floor = dockWalkLevel(storey), openingHead = dockBayHead(storey),
    panelHead = openingHead - DOCK_ENTRY.shutterPocket,
    { point, block } = craneFrame(mesh, slot.angle),
    door = rgb('#84998d'), frame = rgb('#627973'), seam = rgb('#556d61'),
    folded = installed && dockSealMode(model) !== 'secured',
    hinge = plane - 0.05;
  mesh.mark(`Dock_Closure_${folded ? 'Folded' : 'Sealed'}_L${slot.f + 1}`, `Slot_${slot.j}`);
  for (const side of [-1, 1]) {
    const angle = slot.angle + side * half,
      inner = coreBoundaryRadius(model, model.R - facadeThickness(model), angle),
      outer = coreBoundaryRadius(model, model.R, angle),
      profile = [
        [inner * Math.cos(half), side * width / 2],
        [inner * Math.cos(half), side * inner * Math.sin(half)],
        [outer * Math.cos(half), side * outer * Math.sin(half)],
        [plane + 0.035, side * (width / 2 + jamb)],
        [plane + 0.035, side * width / 2]
      ],
      at = (p, y) => point(...p, y),
      ccw = profile.reduce((area,[x,z],i)=>{
        const [u,v] = profile[(i+1)%profile.length];
        return area+x*v-z*u;
      },0)>0;
    for (const y of [storey.base, openingHead])
      for (let i = 1; i < profile.length - 1; i++) {
        const corners = [profile[0],profile[i],profile[i+1]].map(p=>at(p,y));
        mesh.tri(...(ccw===(y===storey.base) ? corners : corners.reverse()),frame);
      }
    for (const [i, a] of profile.entries()) {
      // In the assembled view, the façade already covers this buried joint.
      if (openContact && i===1) continue;
      const b = profile[(i + 1) % profile.length];
      const corners = [at(a,storey.base),at(b,storey.base),at(b,openingHead),at(a,openingHead)];
      mesh.quad(...(ccw ? corners.reverse() : corners),frame);
    }
    block(hinge, side * (width / 2 + 0.012), floor, 0.045, panelHead - floor, 0.115, seam);
  }
  const sillFrom = innerFace - 0.12, sillTo = plane + 0.17;
  block((sillFrom + sillTo) / 2, 0, floor - 0.18, width + 2 * jamb, 0.176,
    sillTo - sillFrom, frame);
  block(plane, 0, openingHead - 0.055, width + 2 * jamb, 0.055, 0.14, frame, true);
  const leaf = (panelHead - floor) / 2;
  if (folded) {
    // Park the two mirrored leaves under the perimeter beam, inside the weather line.
    if (presentationCassette) {
      mesh.mark(`Dock_Closure_Folded_L${slot.f + 1}`, `Slot_${slot.j}`);
      mesh.groups.at(-1).presentationShutter = slot.i;
    }
    for (const [i, color] of [door, seam].entries())
      block(hinge - leaf / 2, 0, panelHead + 0.018 + i * 0.064,
        width - 0.024, 0.057, leaf, color, true);
    return;
  }
  for (const bottom of [floor, floor + leaf])
    block(hinge, 0, bottom + 0.002, width, leaf - 0.004, 0.075, door, true);
  block(hinge, 0, panelHead, width + 0.02, DOCK_ENTRY.shutterPocket - 0.045, 0.075, frame);
  mesh.line(point(hinge + 0.039, -width / 2, floor + leaf),
    point(hinge + 0.039, width / 2, floor + leaf), seam);
}

// The flush sill continues the public corridor into a module or open deck.
// Enclosed units get a fitted collar, and public decks get guards at exposed sides.
function drawDockPassage(mesh, model, slot, storey, enclosed, enclosure) {
  const { coreWidth, coreHeight } = DOCK_ENTRY, clear = coreWidth / 2,
    floor = dockWalkLevel(storey), foot = dockFootRadius(model), bay = dockBayOpening(model, slot),
    from = bay.inner - 0.20, rim = model.R,
    { block, point } = craneFrame(mesh, slot.angle), frame = rgb('#6d837a'), sill = rgb('#c0b5a0');
  mesh.mark(enclosed ? 'Assembly_Module_Dock_Collar' : `Circulation_L${slot.f + 1}_Dock_Thresholds`,
    enclosed ? `${slot.f + 1}/Slot_${slot.j}` : `Dock_${slot.j}`);
  block((from + foot) / 2, 0, storey.base - 0.09, coreWidth + 0.12, 0.09, foot - from, sill);
  // The buried plate bears into the slab. Its visible cover starts at the outer edge.
  const half = clear + 0.06, segments = 8,
    rear = (u) => {
      const offset = Math.asin(u / rim);
      return (coreBoundaryRadius(model, rim, slot.angle + offset) - 0.015) * Math.cos(offset);
    };
  for (let i = 0; i < segments; i++) {
    const a = -half + 2 * half * i / segments, b = -half + 2 * half * (i + 1) / segments;
    mesh.quad(point(rear(a), a, floor), point(rear(b), b, floor), point(foot, b, floor), point(foot, a, floor), sill);
  }
  const collar = bay.plane - 0.046, length = foot - collar, center = (foot + collar) / 2;
  if (enclosed) {
    if (enclosure) {
      for (const side of [-1, 1]) {
        block(center, side * (clear + 0.056), floor, 0.112, coreHeight, length, frame);
        block(foot - 0.027, side * (clear + 0.043), floor, 0.086, coreHeight, 0.052, rgb('#526864'));
      }
      block(center, 0, floor + coreHeight, coreWidth + 0.224, 0.10, length, frame);
      block(foot - 0.027, 0, floor + coreHeight, coreWidth + 0.16, 0.058, 0.052, rgb('#526864'));
      drawDockWeatherScreen(mesh, model, slot, storey, true);
    }
    block(center, 0.56, floor - 0.214, 0.32, 0.14, length, rgb('#526864'));
    return;
  }
  if (enclosure) drawDockWeatherScreen(mesh, model, slot, storey, false);
  mesh.mark(`Assembly_Module_Dock_Threshold_Guards_L${slot.f + 1}`,`Dock_${slot.j}`);
  const { glassGuardRun } = glassGuards(mesh);
  for (const side of [-1, 1]) {
    const path = [point(bay.plane+0.06,side*clear,floor),point(foot,side*clear,floor)];
    if (!slot.siteCanalLookout)
      path.push(point(foot,side*(MODULE.width/2-0.10),floor));
    glassGuardRun(path);
  }
}

// An independent weather line remains in service with the dock shutter raised.
function drawDockWeatherScreen(mesh, model, slot, storey, enclosed) {
  const { width, plane } = dockBayOpening(model, slot), { coreWidth, coreHeight } = DOCK_ENTRY,
    floor = dockWalkLevel(storey), height = dockBayHead(storey) - floor,
    at = plane + 0.066, clear = coreWidth / 2, cheek = (width - coreWidth) / 2,
    { block, point } = craneFrame(mesh, slot.angle), frame = rgb('#657c75'),
    closed = dockSealMode(model) !== 'summer';
  mesh.mark(enclosed ? 'Assembly_Dock_Compression_Seal' : `Assembly_Dock_Deck_Glazing_${closed ? 'Closed' : 'Open'}`,
    `${slot.f + 1}/Slot_${slot.j}`);
  block(at, 0, floor + coreHeight, width + 0.026, height - coreHeight, 0.096, frame);
  for (const side of [-1, 1]) {
    const across = side * (clear + cheek / 2);
    if (enclosed) block(at, across, floor, cheek + 0.026, coreHeight + 0.02, 0.096, frame);
    else {
      const panel = (r, center, span) => {
        const a = center - span / 2, b = center + span / 2, bottom = floor + 0.004,
          top = floor + coreHeight;
        for (const height of [bottom, top - 0.036])
          block(r, center, height, span, 0.036, 0.055, frame);
        for (const edge of [a + 0.018, b - 0.018])
          block(r, edge, bottom, 0.036, top - bottom, 0.055, frame);
        mesh.quad(point(r, a + 0.018, bottom), point(r, b - 0.018, bottom),
          point(r, b - 0.018, top), point(r, a + 0.018, top), rgb('#c2d9d7'), mesh.glass, 0.40);
      };
      panel(at, across, cheek + 0.028);
      const slideWidth = Math.min(clear, cheek - 0.02);
      panel(at + 0.06, side * (closed ? clear / 2 : clear + slideWidth / 2), closed ? clear : slideWidth);
    }
  }
}

// Cutaways use the same solved floors, openings and bay eligibility as the full
// assembly. Render and drawings choose which layers of that assembly to show.
const CORE_ROOM_DOOR = 'Assembly_Core_Room_Door';
const CORE_ROOM_DOOR_SYMBOL = 'Assembly_Core_Room_Door_Symbol';

const CORE_ROOM_WINDOW_PROFILES = {
  bay:       { width:3.75, minimum:2.65, sill:.55, head:2.66 },
  picture:   { width:3.65, minimum:1.85, sill:.48, head:2.76 },
  tall:      { width:1.38, minimum:.86,  sill:.51, head:2.71 },
  ribbon:    { width:2.84, minimum:1.32, sill:1.04, head:2.31 },
  punched:   { width:1.18, minimum:.76,  sill:.91, head:2.33 },
  clerestory:{ width:1.78, minimum:.88,  sill:1.94, head:2.69 }
};

function coreRoomWindows(model, room, use, storey, entryHalf, climbing) {
  if (!model.greenhouse || Math.abs(room.r-model.r) > .002) return [];
  const publicRoom = ['art','play','commons','lounge','reception','water-play','exhibit'].includes(use),
    shared = PROGRAMS[room.id]?.id !== 'love' || use === 'reception',
    bayRoom = shared && ['art','play','commons','lounge','reception','classroom','library','exhibit','cubbies'].includes(use),
    workroom = ['kitchen','classroom','library','grow','lab','repair','filters','pumps','dispatch','slide-pool','slide-launch'].includes(use),
    privateLight = ['laundry','linen','nap','consult','gear'].includes(use),
    styles = !shared ? privateLight ? ['clerestory'] : [] :
      publicRoom ? ['picture','tall','ribbon'] :
        workroom ? ['ribbon','tall','punched'] : privateLight ? ['clerestory'] : use === 'cubbies' ? ['tall','punched'] : [];
  const ceiling = storey.soffit-storey.base, r = room.r,
    center = (room.start+room.end)/2, margin = .50/r, pier = .48/r,
    spans = entryHalf ? [[room.start+margin,center-entryHalf-.30/r],[center+entryHalf+.30/r,room.end-margin]] :
      [[room.start+margin,room.end-margin]], excludes = [];
  if (!styles.length || ceiling < 2.4) return [];
  if (climbing && climbing.top > storey.base) excludes.push([climbing.pad.angle,climbing.pad.half+.3/r]);
  const heat = atriumHeatLayout(model);
  if (room.id === 0) {
    // Work between the actual pipe runs and grilles, including their end connections.
    excludes.push(...atriumRoomServiceSpans(model,heat[room.f],room));
  }
  for (const floor of [room.f,room.f+1]) {
    const planter = atriumIrrigatedPlanter(model,floor,climbing);
    if (planter && planter.base+planter.height-planter.drop-.13 < Math.min(storey.soffit-.18,storey.base+2.76))
      excludes.push([planter.angle,(planter.width/2+planter.spread)/r]);
  }
  const candidates = [];
  for (const [low,high] of intersectRoomArcs(atriumHeatClearArcs(model,room.f),openArcs(excludes)))
    for (const [a,b] of spans) for (const shift of [-TAU,0,TAU]) {
      const start = Math.max(low+shift,a), end = Math.min(high+shift,b);
      if ((end-start)*r >= .76) candidates.push([start,end]);
    }
  candidates.sort((a,b) => (b[1]-b[0])-(a[1]-a[0]));
  const windows = [], frontage = (room.end-room.start)*r,
    count = Math.min(styles.length === 1 ? 2 : 4, Math.max(1,Math.floor((frontage+1)/3.6))),
    vision = styles.length === 1 ? 'obscured' : 'clear';
  let bay = bayRoom && room.f > 0 && r >= 6;
  for (const [from,to] of candidates) {
    const length = (to-from)*r, remaining = count-windows.length;
    if (!remaining) break;
    const useBay = bay && length >= CORE_ROOM_WINDOW_PROFILES.bay.minimum,
      pieces = Math.min(remaining, useBay && length < 5.3 ? 1 : Math.max(1,Math.floor((length+.48)/2.65))),
      pitch = (to-from)/pieces;
    for (let i=0;i<pieces;i++) {
      const available = (pitch-pier)*r,
        preferred = useBay && !i ? 'bay' : styles[windows.length%styles.length],
        style = [preferred,...styles].find(key=>CORE_ROOM_WINDOW_PROFILES[key].minimum<=available) ??
          (vision === 'clear' && available>=.76 ? 'punched' : null);
      if (!style) continue;
      const {width,sill,head} = CORE_ROOM_WINDOW_PROFILES[style], mid = from+(i+.5)*pitch,
        half = Math.min(width,available)/(2*r),
        shape = (room.f+Math.floor(mod(center,TAU)*6))%3 === 0 ? 'box' : 'splayed',
        projection = style === 'bay' ? Math.min(shape === 'box' ? .68 : .95,r*.09) : 0;
      windows.push({start:mid-half,end:mid+half,bottom:storey.base+sill,top:storey.base+Math.min(head,ceiling-.18),
        style,vision,projection,shape});
      if (projection) bay = false;
    }
  }
  return windows.sort((a,b)=>a.start-b.start);
}

function intersectRoomArcs(arcs, clear) {
  return arcs.flatMap(([a,b]) => clear.map(([c,d]) => [Math.max(a,c),Math.min(b,d)]).filter(([c,d]) => d>c));
}

function coreRoomWallCourses(from,to,bottom,top,openings,draw,shift=0) {
  let cursor = from;
  for (const opening of openings) {
    const a = Math.max(cursor,opening.start+shift), b = Math.min(to,opening.end+shift);
    if (b <= a) continue;
    draw(cursor,a,bottom,top);
    draw(a,b,bottom,Math.min(top,opening.bottom));
    draw(a,b,Math.max(bottom,opening.top),top);
    cursor = b;
  }
  draw(cursor,to,bottom,top);
}

// The room fit can leave short residual intervals between neighboring walls.
// Carry the backing across those joints while keeping real circulation gaps.
function coreRoomWallJoints(rooms, radius) {
  const spans = rooms.flatMap(room => {
    const start = mod(room.start, TAU), end = start + room.end - room.start;
    return end > TAU ? [[0, end - TAU], [start, TAU]] : [[start, end]];
  }).sort(([a], [b]) => a - b);
  if (spans.length < 2) return [];
  const joints = [];
  let edge = spans[0][1];
  for (const [start, end] of [...spans.slice(1), [spans[0][0] + TAU, spans[0][1] + TAU]]) {
    const width = (start - edge) * radius;
    if (width > 0.0001 && width <= 0.36) {
      if (edge < TAU) joints.push([edge, Math.min(start, TAU)]);
      if (start > TAU) joints.push([0, start - TAU]);
    }
    edge = Math.max(edge, end);
  }
  return joints;
}

function coreRoomBayFaces(radius, {start,end,projection,shape}, point) {
  const angle = (start+end)/2, back = [point(radius,start,0),point(radius,end,0)],
    inward = [-Math.cos(angle),0,-Math.sin(angle)],
    taper = shape === 'splayed' ? .135 : 0,
    front = [taper,1-taper].map(t=>drawingMix(...back,t).map((n,i)=>n+inward[i]*projection));
  return [back[0],...front,back[1]];
}

function coreRoomOpenings(model, room, detail, storey, climbing) {
  const clearHeight = storey.soffit - storey.base,
    { angle, half } = coreRoomCorridorDoor(room),
    directEntry = !room.sharedLobby || detail?.directEntry,
    doorHead = Math.min(2.15, clearHeight - .08),
    suite = room.f===0 ? rinsePathrooms(model).get(room) : null;
  return {
    doorHead, lobbyHead: Math.min(2.3, clearHeight - .08),
    door: directEntry ? { start: angle - half, end: angle + half,
      bottom: storey.base, top: storey.base + doorHead } : null,
    publicDoor:suite ? {start:suite.angle-suite.halfDoor,end:suite.angle+suite.halfDoor,
      bottom:storey.base,top:storey.base+Math.min(2.55,clearHeight-.16)} : null,
    windows: coreRoomWindows(model, room, detail?.use, storey, room.facadeFacing && directEntry ? half : 0, climbing)
  };
}

function drawCoreRoomBay(mesh,point,low,high,window,name) {
  const {start,end,bottom,top,shape} = window, [left,frontLeft,frontRight,right] = coreRoomBayFaces(low,window,point),
    shell = [point(high,start,0),frontLeft,frontRight,point(high,end,0)],
    sill = bottom+.074, head = top-.093, timber = rgb('#b28b62'), wood = rgb('#82664e'),
    lining = rgb('#d1ac80'), frame = rgb('#415653'), seal = rgb('#283e3b'),
    at = ([x,,z],y) => [x,y,z],
    face = (a,b,y,z,color,glass=false) => mesh.quad(at(a,y),at(b,y),at(b,z),at(a,z),color,
      glass ? mesh.glass : mesh.solid,glass ? .22 : 1),
    member = (a,b,y,z,width,color,depth=width) => drawAssemblyMember(mesh,at(a,y),at(b,z),width,color,depth);
  function slab(y,h) {
    mesh.quad(...shell.map(p=>at(p,y+h)),lining);
    mesh.quad(...[...shell].reverse().map(p=>at(p,y)),wood);
    for (let i=0;i<shell.length;i++) face(shell[i],shell[(i+1)%shell.length],y,y+h,timber);
  }
  mesh.mark('Assembly_Core_Atrium_Window_Bays',name);
  slab(bottom-.16,.23);
  slab(head,.145);
  const fascia = [left,frontLeft,frontRight,right];
  for (const t of [.20,.80]) {
    const a = drawingMix(left,right,t), b = drawingMix(frontLeft,frontRight,t);
    member(a,b,bottom-.36,bottom-.175,.05,frame,.07);
    member(a,a,bottom-.37,bottom-.16,.089,wood,.044);
  }
  mesh.mark('Assembly_Core_Atrium_Window_Frames',name);
  const panes = [];
  for (let i=0;i<3;i++) {
    const a = fascia[i], b = fascia[i+1],
      divisions = i === 1 ? shape === 'box' ? [0,.5,1] : [0,.25,.75,1] : [0,1],
      edges = divisions.map(t=>drawingMix(a,b,t)),
      facing = unit(cross(sub(b,a),[0,1,0]));
    member(a,b,sill,sill,.085,lining,.055);
    member(a,b,head,head,.072,wood,.053);
    if (!i) member(a,a,sill,head,.070,frame);
    for (const p of edges.slice(1)) member(p,p,sill,head,.070,frame);
    for (let j=1;j<edges.length;j++) {
      const p = edges[j-1], q = edges[j], trim = .043/Math.hypot(...sub(q,p)),
        left = drawingMix(p,q,trim), right = drawingMix(q,p,trim),
        glassLine = p=>p.map((v,k)=>v+.018*facing[k]);
      for (const y of [sill+.030,head-.027]) member(glassLine(left),glassLine(right),y,y,.017,seal);
      panes.push([glassLine(left),glassLine(right)]);
    }
  }
  mesh.mark('Assembly_Core_Atrium_Window_Glazing',name);
  for (const [a,b] of panes) face(a,b,sill+.029,head-.028,rgb('#bddad4'),true);
}

function drawCoreRoomWindow(mesh, outline, low, high, window, name) {
  const {start,end,bottom,top,style,vision,projection} = window, point = outline?.point ?? mesh.ringPoint;
  if (projection) return drawCoreRoomBay(mesh,point,low,high,window,name);
  const timber = rgb('#b48d65'), frame = rgb('#49605a'),
    line = (low+high)/2, half = .03/line,
    bar = (a,b,y,h,color=frame) => mesh.sector(line-.047,line+.046,a,b,y,h,color,null,false,null,outline),
    tint = rgb(vision === 'obscured' ? '#c4d6cb' : '#b0ceca'), alpha = vision === 'obscured' ? .72 : .17,
    divisions = style === 'picture' ? [0,.23,.77,1] : style === 'ribbon' ? [0,.34,.67,1] :
      style === 'clerestory' ? [0,.5,1] : [0,1],
    edges = divisions.map(f=>start+(end-start)*f), jamb = .052/low,
    head = top-.065, sill = bottom+.073;
  mesh.mark('Assembly_Core_Atrium_Window_Frames',name);
  bar(start,end,bottom,.073,timber);
  bar(start,end,head,.065,timber);
  for (const angle of edges)
    bar(Math.max(start,angle-half),Math.min(end,angle+half),sill,head-sill);
  for (const arc of [start,end])
    mesh.sector(low-.028,high,Math.max(start,arc-jamb),Math.min(end,arc+jamb),sill,head-sill,timber,null,false,null,outline);
  if (style === 'tall') bar(start,end,sill+.65*(head-sill),.049);
  if (mesh.exploreDetail) {
    const seal = rgb('#353e37');
    for (let i=1;i<edges.length;i++) {
      const a=edges[i-1]+half,b=edges[i]-half;
      if (b <= a) continue;
      for (const y of [sill,head-.016])
        mesh.sector(line-.018,line+.017,a,b,y,.016,seal,null,false,null,outline);
    }
    mesh.sector(line-.072,line+.018,start,end,bottom-.009,.030,timber,null,false,null,outline);
  }
  mesh.mark('Assembly_Core_Atrium_Window_Glazing',name);
  for (let i=1;i<edges.length;i++) {
    const cuts = coreBoundaryAngles(outline,edges[i-1]+half,edges[i]-half);
    for (let j=0; j<cuts.length-1; j++) {
      const a = cuts[j], b = cuts[j+1];
      mesh.quad(point(line,a,sill),point(line,b,sill),point(line,b,head),point(line,a,head),tint,mesh.glass,alpha);
    }
  }
}

function drawCoreRoomDoor(mesh, name, left, right, height, label, planSymbols) {
  // Endpoints run from the hinge to the latch when viewed into the room.
  const center = left.map((n,i) => (n+right[i])/2), width = Math.hypot(right[0]-left[0],right[2]-left[2]),
    yaw = Math.atan2(right[2]-left[2],right[0]-left[0])-Math.PI/2,
    inward = [Math.cos(yaw),0,Math.sin(yaw)], across = [-inward[2],0,inward[0]],
    trim = rgb('#58625a'), timber = rgb('#a38362'), brass = rgb('#bfa77d'),
    jamb = Math.min(.035,width*.1), leafWidth = width-2*jamb-.012,
    at = (from,side,depth,y) => from.map((n,i) => n+across[i]*side+inward[i]*depth+(i===1 ? y : 0)),
    box = (side,depth,y,w,h,d,c) => mesh.box(...at(center,side,depth,y),w,h,d,yaw,c);
  mesh.mark('Assembly_Core_Room_Door_Frame',name);
  for (const side of [-1,1]) box(side*(width-jamb)/2,0,0,jamb,height,.105,trim);
  box(0,0,height-.042,width,.042,.105,trim);
  if (mesh.exploreDetail) {
    const charcoal = rgb('#3b453e');
    for (const side of [-1,1]) box(side*(width/2-.028),-.047,.025,.012,height-.065,.015,charcoal);
    box(0,-.052,.007,width-.024,.016,.137,brass);
  }
  const hinge = at(left,jamb+.006,0,0);
  mesh.mark(CORE_ROOM_DOOR,name,{ roomDoor:{ hinge,sill:center,yaw,width:leafWidth,label },
    finishMap:{kind:'panel',heading:yaw,origin:center} });
  box(0,0,.012,leafWidth,height-.064,.046,timber);
  for (const face of [-1,1]) {
    box(leafWidth/2-.105,face*.026,.93,.036,.142,.014,trim);
    box(leafWidth/2-.151,face*.046,.995,.128,.028,.031,brass);
    if (mesh.exploreDetail) {
      box(0,face*.025,.145,leafWidth-.165,height-.375,.009,rgb('#b49574'));
      box(0,face*.025,.038,leafWidth-.040,.073,.010,trim);
    }
  }
  for (const y of [.25,1.04,height-.29]) box(-leafWidth/2+.01,.018,y,.023,.10,.039,brass);
  if (!planSymbols) return;
  mesh.mark(CORE_ROOM_DOOR_SYMBOL,name,{ doorHeight:height });
  const swing = (a, r = leafWidth) => at(hinge,Math.cos(a)*r,Math.sin(a)*r,.035);
  mesh.line(swing(0,0),swing(Math.PI/2),trim);
  for (let i=0; i<12; i++) mesh.line(swing(i*Math.PI/24),swing((i+1)*Math.PI/24),trim);
}

function buildAssemblyMesh(model, layers, levels, preview) {
  const mesh = meshBuilder(),
    { box, quad, line, sector, ringPoint, mark } = mesh,
    { curvedGlassGuard } = glassGuards(mesh,true),
    floorHeight = modelFloorPitch(model),
    slabThickness = layers.slabThickness ?? model.slabThickness ?? BUILD_SECTION.slabThickness,
    grid = buildSupportGrid(model), { inside, inner, outer: outside, width: column } = grid,
    { ringWidth } = buildRingFrame(model),
    outline = coreOutline(model),
    liftFloors = coreLiftFloors(model, slabThickness),
    concrete = rgb('#c7c8bd'),
    partition = CORE_DLT_WOOD;
  const atrium = atriumMaterialPalette(preview.assignments, preview.renderDetail ? 2 : 1);
  const poolExcavations = layers.slabs && model.greenhouse ?
    atriumFilterExcavations(atriumFilterLayout(model,atrium.pool)) : [],
    poolPlanes = poolExcavations.map(outline=>siteDistrictRegion(outline).planes);
  mesh.atriumPoolExcavations = poolExcavations;
  mesh.atriumPalette = atrium;
  mesh.moduleLightingEnabled = Boolean(preview.moduleLighting);
  mesh.guardDetail = true;
  mesh.exploreDetail = Boolean(preview.walkthrough && !preview.nativeMotion);
  const coreValues = materialValues(preview.assignments, 'core'),
    coreSystem = STRUCTURAL_SYSTEMS[coreValues.structure],
    coreFrame = rgb(coreSystem.group === 'Metal' ? '#5b6468' : coreSystem.color);
  const full = !levels,
    floors = levels || model.layers.length,
    roomUses = layers.walls ? coreProgrammePlans(model) : null,
    showLiftEnclosures = layers.walls || preview.sectionInteriors,
    atriumClimbing = layers.walls && layers.climbing !== false ? planAtriumClimbing(model) : null,
    showInteriors = roomUses && (!full || !preview.liveMotion || preview.walkthrough || preview.renderDetail),
    cutY = full ? Infinity : buildStorey(model, floors - 1, slabThickness).soffit,
    ride = model.feature.ride,
    mastStations = layers.slabs && layers.swings && preview.renderDetail && !preview.structureView && !preview.programColors
      ? atriumMastLampStations(model,slabThickness).filter(({f})=>f<floors) : [],
    wrapRadius = mastStations.length && atrium.mast==='clt' ? atriumMastWrapRadius(model) : 0,
    lampsInTimber = wrapRadius>ride.towerRadius+.215,
    mastLamps = mastStations.map(station=>atriumMastLampRecess(station,lampsInTimber ? wrapRadius : ride.towerRadius+.19)),
    slide = layers.slide && model.feature.slide,
    slideTube = slide ? slideTubeRings(slide, BUILD_SLIDE_SIDES, true) : null,
    slidePortals = slideTube ? buildSlidePortals(model, slideTube) : [],
    dockStructure = layers.dockStructure ?? 'side-truss',
    dockSlots = model.slots.filter((slot) => slot.f < floors && !slot.blocked),
    stayAxes =
      layers.docks && dockStructure === 'cable-stayed' ? stayCollectorAxes(model, dockSlots) : null,
    crane = layers.crane ? model.crane : null,
    cranePose = full && crane ? moduleCranePose(model, crane, preview.craneSettings) : null,
    exchange = full && layers.modules && preview.liveMotion && preview.craneCycle !== false && cranePose
      ? craneExchangePlan(model, cranePose.stage, preview.presentationExchange) : null,
    extent = Math.max(model.plaza.outer + 2, ...(model.plaza.arrivals ?? []).map(({ end }) => end + 3), crane?.extent ?? 0);
  mark('Reference');
  drawCraneGround(mesh, extent * 3, rgb('#e4e8df'), -0.18, crane);
  cutAtriumSolidRegions(mesh,mesh.groups.at(-1).solid,poolPlanes);

  const member = (a, b, width, color, angle) =>
    drawAssemblyMember(mesh, a, b, width, color, width, angle);
  function at(radius, angle, y, w, h, d, color) {
    box(radius * Math.cos(angle), y, radius * Math.sin(angle), w, h, d, angle, color);
  }

  if (layers.slabs) {
    mark('Assembly_Foundation');
    sector(
      model.r - 0.1,
      model.R + 0.1,
      0,
      TAU,
      0,
      buildStorey(model, 0, slabThickness).underside,
      concrete,
      null,
      false,
      null,
      outline
    );
  }
  if (layers.slabs && model.greenhouse) {
    const { base: ground, underside } = buildStorey(model, 0, slabThickness);
    mark('Assembly_Greenhouse_Ground');
    sector(0,model.r,0,TAU,underside,slabThickness-ATRIUM_WALK_FINISH_DEPTH,rgb('#c4b7a1'));
    cutAtriumSolidRegions(mesh,mesh.groups.at(-1).solid,poolPlanes);
    drawGreenhouseGround(mesh, model, ground, atrium);
  }
  // The divider axes are shared by docks, columns and the roof runway. Mid-bay beams share the slab strip.
  const bayCount = model.slotN;
  const girderDepth = buildGirderDepth(model);
  function floorSlab(y, openings, shafts) {
    drawSlabAroundLifts(mesh, { inner: model.r, outer: model.R, y, thickness: slabThickness,
      color: concrete, outline, openings, shafts });
  }
  // Cover the wall-to-slab seam with a continuous fascia. Set its face just
  // ahead of the slab so the two surfaces stay distinct in close-up renders.
  function drawCoreSlabEdge(level, underside, openings) {
    mesh.mark('Assembly_Exterior_Slab_Edge','Concrete floor edge joining the facade panels');
    for (const [start,end] of openArcs(openings))
      sector(model.R-0.16,model.R+0.020,start,end,underside-0.002,level-underside+0.004,concrete,null,false,null,outline);
  }
  function markRoomPartition(layer, room) {
    const finishMap = !preview.structureView && !preview.programColors
      ? {kind:'ringWall',radius:room.r,wood:true} : null;
    mark(layer,undefined,finishMap ? {finishMap} : null);
  }
  function fittedDrawingRoomInterior(room, base, soffit, wall) {
    const side = wall / (room.r + room.R),
      clearOuter = room.facadeFacing ? Math.min(room.R - 0.035, model.R - facadeThickness(model)) : room.R - wall;
    return drawingRoomInterior(mesh, room, outline, room.r + wall, clearOuter,
      room.start + side, room.end - side, base, soffit);
  }
  function drawAtriumSlabEdge(level, underside, openings, shafts) {
    // Follow the actual inner slab edge. The lobby voids have their own deck
    // edges and the lift enclosure closes its own opening through the slab.
    mesh.mark('Assembly_Atrium_Slab_Edge','Continuous concrete edge between atrium storeys');
    for (const [start,end] of openArcs([...openings,...shafts.map(coreLiftShaftArc)]))
      sector(model.r-0.019,model.r+0.13,start,end,underside-0.002,level-underside+0.004,concrete);
  }
  function floorFrame(y, openings, gallery, floor, shafts = []) {
    for (const radius of new Set([inside, inner, outside])) {
      const arcs = openArcs([...(gallery && radius >= gallery ? [] : openings),
        ...shafts.filter(({ q }) => radius < q.R + ringWidth / 2).map(coreLiftShaftArc)]);
      for (const arc of arcs)
        sector(
          radius - ringWidth / 2,
          radius + ringWidth / 2,
          ...arc,
          y - girderDepth,
          girderDepth,
          coreFrame
        );
    }
    if (gallery) {
      for (const [angle, half] of openings)
        sector(
          gallery,
          gallery + 0.24,
          angle - half,
          angle + half,
          y - girderDepth,
          girderDepth,
          coreFrame
        );
    }
    const usedAxes = stayAxes?.get(floor),
      collectors = [],
      // Keep the member caps distinct where a straight beam meets a faceted ring.
      beamBottom = y - girderDepth - (stayAxes ? 0.006 : 0);
    for (let i = 0; i < bayCount * 2; i++) {
      const axis = (i + 1) % (2 * bayCount),
        angle = (axis * TAU) / (2 * bayCount),
        open = openings.some(([a, half]) => angDist(a, angle) < half + 0.015),
        main = axis % 2 !== 0,
        bearing = open ? gallery : main ? inner : inside;
      if (!bearing || bearing >= outside) continue;
      // Stop at the ring faces so the two beam systems do not share the same top surface.
      const shaft = shafts.find(lift => {
        const [center, half] = coreLiftShaftArc(lift);
        return angDist(center, angle) < half + 0.12 / model.r;
      });
      const start = Math.max(shaft ? shaft.q.R + 0.07 : 0,
          stayAxes ? bearing + (open ? 0.24 : ringWidth / 2) : bearing),
        end = stayAxes ? outside - ringWidth / 2 : outside;
      if (end <= start) continue;
      if (usedAxes?.has(axis)) {
        collectors.push({ angle, start, end });
        continue;
      }
      at((start + end) / 2, angle, beamBottom, 0.21, girderDepth, end - start, coreFrame);
    }
    if (collectors.length) {
      const section = stayCollectorSection(model),
        steel = rgb('#657b76');
      mark('Assembly_Dock_Stay_Collectors_L' + (floor + 1));
      for (const { angle, start, end } of collectors) {
        const block = (a, b, bottom, h, w) => at((a + b) / 2, angle, bottom, w, h, b - a, steel);
        drawStayIBeam(block, start, end, beamBottom, section);
      }
    }
  }
  for (let f = 0; f < floors; f++) {
    const storey = buildStorey(model, f, slabThickness),
      { underside: y, base, soffit } = storey,
      openings = f ? lobbyHoles(model.lobby, f) : [],
      lifts = liftFloors.filter(lift => lift.q.f === f),
      shafts = f ? lifts : [];
    if (layers.slabs) {
      mark('Assembly_Floor_' + (f + 1));
      floorSlab(y, openings, shafts);
      if (f) drawAtriumSlabEdge(base,y,openings,shafts);
      if (f === 1 && model.lobby.gallery) {
        mark('Assembly_Lobby_Galleries');
        for (const [angle, half] of openings) {
          sector(
            model.lobby.gallery,
            model.R,
            angle - half,
            angle + half,
            y,
            slabThickness,
            concrete,
            null,
            false,
            null,
            outline
          );
          drawAtriumLobbyGalleryGuards(mesh,model,angle-half,angle+half,base,outline);
        }
      }
      if (f > 0) {
        mark(`Assembly_Atrium_Edge_Railings_L${f + 1}`);
        for (const [start, end] of atriumGuardSpans(model, f))
          curvedGlassGuard(model.r, base, start, end);
      }
    }
    if (layers.frame) {
      mark('Assembly_Ring_Beams_' + (f + 1));
      if (f) floorFrame(y, openings, f === 1 ? model.lobby.gallery : null, f, shafts);
      mark('Assembly_Columns_' + (f + 1));
      for (const axis of grid.axes) for (const side of ['inner', 'outer']) {
        const lintel = axis.lintel[side];
        if (!axis.active[side] && !lintel) continue;
        const seat = coreSupportSeat(model, model.siteTransferredColumns?.has(`${axis.j}/${side}`)),
          bottom = Math.max(f ? y : 0, seat, lintel?.top ?? 0), size = coreColumnSize(grid, model.crane, axis, side);
        if (soffit - bottom > 1e-6) at(grid[side], axis.angle, bottom, size, soffit - bottom, size, coreFrame);
      }
      // Reserve the rear line of each lift for the lateral system and keep its public approach open.
      const lateralBays = coreLateralBays(model, f).map((bay) => ({ ...bay,
        bottom: Math.max(f ? y : 0, coreSupportSeat(model, model.siteTransferredLifts?.has(bay.key)))
      })).filter(({ bottom }) => soffit - bottom > 1e-6);
      if (coreSystem.frame === 'brace') {
        mark(`Assembly_Lift_Core_Posts_L${f + 1}`);
        for (const { radius, start, end, bottom } of lateralBays)
          for (const angle of [start, end]) at(radius, angle, bottom, 0.25, soffit - bottom, 0.24, coreFrame);
        mark(`Assembly_Lift_Core_Bracing_L${f + 1}`);
        for (const { radius, start, end, bottom } of lateralBays) {
          const width = column * 0.41;
          if (soffit - Math.max(base, bottom) > width)
            member(ringPoint(radius, start, Math.max(base, bottom) + width / 2),
              ringPoint(radius, end, soffit - width / 2), width, coreFrame);
        }
      } else {
        mark(`Assembly_Lift_Core_Shear_Walls_L${f + 1}`, 'Paired lateral cores behind the lift openings');
        for (const { radius, start, end, bottom } of lateralBays)
          sector(radius - 0.13, radius + 0.13, start, end, bottom, soffit - bottom, coreFrame);
      }
    }
    if (layers.facade) {
      const facade = coreFacadeSpans(model, f, storey, slidePortals);
      mark('Assembly_Exterior_Walls_' + (f + 1));
      if ((preview.drawingDetail || preview.sectionInteriors) && !layers.walls)
        mesh.groups.at(-1).drawingInteriors = model.rooms.filter(room => room.f === f && room.R - room.r >= 0.16)
          .map(room => fittedDrawingRoomInterior(room, base, soffit, Math.min(0.12, (room.R - room.r) / 4))).filter(Boolean);
      for (const wall of facade)
        drawMaterialFacade(mesh, model, f, wall.span, wall.y, wall.height, preview);
      if (layers.slabs) drawCoreSlabEdge(base,y,coreFacadeTallOpenings(model,f,slidePortals));
      if (layers.walls && !preview.structureView && !preview.programColors) {
        const face = model.R - facadeThickness(model);
        mark('Assembly_Core_Facade_Lining',undefined,{finishMap:{kind:'ringWall',radius:face,wood:true}});
        for (const {span,y,height} of facade)
          if (height > 0) sector(face-.018,face,...span,y,height,partition,null,false,null,outline);
      }
    }
    if (layers.walls) {
      const partitionLayer = 'Assembly_Room_Partitions_' + (f + 1), returns = new Set(), wallRuns = new Map(),
        sconceSites = [], sconceSpans = model.greenhouse && preview.renderDetail &&
          !preview.structureView && !preview.programColors ? atriumSconceSpans(model,f,atriumClimbing) : [],
        point = outline?.point ?? ringPoint;
      for (const [index,room] of model.rooms.entries()) {
        if (room.f !== f || room.R - room.r < 0.16) continue;
        markRoomPartition(partitionLayer, room);
        const wall = Math.min(0.12,(room.R-room.r)/4),
          [low,high] = room.facadeFacing ? [room.r,room.r+wall] : [room.R-wall,room.R],
          detail = roomUses.get(room),
          { door: opening, publicDoor, doorHead, lobbyHead, windows: openings } = coreRoomOpenings(model,room,detail,storey,atriumClimbing),
          wallColor = preview.programColors && PROGRAMS[room.id] ? rgb(PROGRAMS[room.id].color) : partition,
          floorEdge = layers.slabs ? y : base,
          leaf = (a,b,from,to,bottom,top) => {
            if (b>a && to>from && top>bottom) sector(a,b,from,to,bottom,top-bottom,wallColor,null,false,null,outline);
          },
          wallSpan = (a,b,bottom,cuts) => coreRoomWallCourses(room.start,room.end,bottom,soffit,cuts,
            (from,to,sill,head)=>leaf(a,b,from,to,sill,head));
        if (preview.drawingDetail || preview.sectionInteriors)
          mesh.groups.at(-1).drawingInterior = fittedDrawingRoomInterior(room, base, soffit, wall);
        const atriumEdge = Math.abs(room.r-model.r)<.002;
        if (atriumEdge && sconceSpans.length)
          addAtriumSconceSites(sconceSites,room,room.facadeFacing && opening ? [...openings,opening] : openings,sconceSpans,model.r);
        for (const [wallRadius, side] of [[room.r, 'inner'], ...(!room.facadeFacing ? [[room.R, 'outer']] : [])]) {
          const key = side + '/' + wallRadius.toFixed(4);
          if (!wallRuns.has(key)) wallRuns.set(key,{ radius:wallRadius,side,atrium:side === 'inner' && atriumEdge,rooms:[] });
          wallRuns.get(key).rooms.push(room);
        }
        // Extend the backing into the floor joint, including the strip underneath
        // door openings. Keep the room and shared-lobby passages at their fitted sizes.
        if (!room.facadeFacing)
          wallSpan(room.r,room.r+wall,room.r<=model.r+.001 ? floorEdge : base,openings);
        const corridorBase = room.facadeFacing && room.r<=model.r+.001 ? floorEdge : base,
          corridorOpenings = room.facadeFacing ? openings.slice() : [];
        if (opening) corridorOpenings.push(opening);
        if (publicDoor) corridorOpenings.push(publicDoor);
        corridorOpenings.sort((a,b)=>a.start-b.start);
        wallSpan(low,high,corridorBase,corridorOpenings);
        if (opening) {
          const radius = (low+high)/2, ends = [opening.start,opening.end];
          if (!room.facadeFacing) ends.reverse();
          drawCoreRoomDoor(mesh,index+'/corridor',...ends.map(a => point(radius,a,base)),doorHead,
            detail?.name ?? PROGRAMS[room.id]?.name,preview.planSymbols);
        }
        markRoomPartition(partitionLayer, room);
        for (const angle of [room.start,room.end]) {
          const portal = room.sharedLobby, half = wall/(room.r+room.R),
            sideWall = (a,b,bottom,top) => {
              if (b <= a) return;
              const key = [mod(angle,TAU),a,b,bottom,top].map(x=>x.toFixed(6)).join('/');
              if (returns.has(key)) return;
              returns.add(key);
              // Use the same curved or faceted boundary as the wall leaf. A
              // radial return shares its end with the face rather than stopping short of it.
              leaf(a,b,angle-half,angle+half,bottom,top);
            },
            outside = room.facadeFacing ? room.R-0.035 : room.R;
          if (!portal || angDist(angle,portal.angle)>1e-7) {
            sideWall(room.r,outside,base,soffit);
            continue;
          }
          const from = portal.r-portal.width/2, to = portal.r+portal.width/2;
          sideWall(room.r,from,base,soffit);
          sideWall(to,outside,base,soffit);
          const ends = angle === room.start ? [to,from] : [from,to];
          sideWall(from,to,base+lobbyHead,soffit);
          drawCoreRoomDoor(mesh,index+'/lobby',...ends.map(r => point(r,angle,base)),lobbyHead,
            detail?.name ?? PROGRAMS[room.id]?.name,preview.planSymbols);
          markRoomPartition(partitionLayer, room);
        }
        if (openings.length) {
          for (const [i,window] of openings.entries()) drawCoreRoomWindow(mesh,outline,room.r,room.r+wall,window,
            `L${f+1} · ${detail.name} · ${window.projection ? window.shape+' bay' : window.style} ${i+1}`);
        }
      }
      const reserved = atriumHeatClearArcs(model,f);
      for (const {radius,side,atrium:edge,rooms} of wallRuns.values()) {
        mark(partitionLayer,'Opaque backing at room wall joints',!preview.structureView && !preview.programColors
          ? {finishMap:{kind:'ringWall',radius,wood:true}} : null);
        const joints = coreRoomWallJoints(rooms,radius), inner = side === 'inner', bottom = edge && layers.slabs ? y : base;
        for (const [a,b] of edge ? intersectRoomArcs(joints,reserved) : joints)
          sector(inner ? radius : radius-.12,inner ? radius+.12 : radius,a,b,bottom,soffit-bottom,partition,null,false,null,outline);
      }
      drawAtriumHeatServices(mesh, model, f, storey, floors, layers.climbing !== false);
      if (sconceSites.length) drawAtriumSconces(mesh,model,storey,sconceSites);
      if (f===0) for (const suite of rinsePathrooms(model).values()) drawRinsePathroom(mesh,model,suite,storey);
    }
    if (showLiftEnclosures) for (const lift of lifts) drawCoreLiftLandingDoors(mesh,lift);
    if (showInteriors) for (const room of model.rooms)
      if (room.f === f) drawFurnishedCoreRoom(mesh, model, room, roomUses.get(room), base, soffit);
    if (layers.slabs || layers.walls) for (const hub of model.circulation.hubs) {
      if (hub.f !== f || !hub.layout) continue;
      mark(`Circulation_L${f + 1}_Shared_Lobby`, `Lobby ${hub.start.toFixed(3)}`);
      drawSharedLobbyFloor(mesh, hub, base + 0.006);
      drawSharedLobby(mesh, hub, base + 0.006, preview.view?.seed, true, undefined, preview.nativeMotion);
    }
    if (layers.slabs) {
      const floorLayer = `Core_L${f + 1}_Room_Floor_Pattern`;
      mark(floorLayer);
      for (const room of model.rooms) {
        if (room.f !== f) continue;
        sector(room.r, room.R, room.start, room.end, base, 0.006, ROOM_FLOOR_FINISH, null, false, null, outline);
        drawInteriorFloorPattern(mesh, room, base + 0.006, ROOM_FLOOR_FINISH, false, room, outline);
      }
      for (const q of model.circulation.regions) {
        if (q.f !== f || q.kind === 'elevator' || q.kind === 'lobbyDivider') continue;
        const approach = ['lobbyLanding', 'lobbyShoulder', 'lobbyReturn'].includes(q.kind);
        mark(
          approach
            ? `Circulation_L${f + 1}_Shared_Lobby_Approach`
            : `Circulation_L${f + 1}_Floor_Pattern`
        );
        const finish = 0.006;
        sector(q.r, q.R, q.start, q.end, base, finish, CIRCULATION_FLOOR_FINISH, null, false, null, outline);
        drawInteriorFloorPattern(mesh, q, base + finish, CIRCULATION_FLOOR_FINISH, true, q, outline);
      }
    }
    if (preview.nativeMotion) for (const room of model.rooms) {
      const programme = PROGRAMS[room.id];
      if (room.f !== f || !programme || room.R-room.r < .16) continue;
      // The allocation diagram uses the fitted room extents without the walls or slab finishes.
      const gap = .075 / (room.r+room.R), height = Math.min(1.6,(soffit-base)*.54);
      if (room.end-room.start <= 2*gap || height <= .10) continue;
      mark('Desktop_Allocation_Room',programme.name);
      mesh.groups.at(-1).presentationProgramme = programme.id;
      sector(room.r+.045,room.R-.045,room.start+gap,room.end-gap,base+.12,height,rgb(programme.color),null,false,null,outline);
    }
  }
  if (layers.slabs || layers.walls) for (const lounge of bridgeLounges(model)) {
    if (lounge.f < floors)
      drawBridgeLounge(mesh,lounge,buildStorey(model,lounge.f,slabThickness).base+.006,
        layers.slabs ? bridgeLoungeCeiling(model,lounge,floors,slabThickness) : null);
  }
  if (layers.facade) drawLobbyEntrances(mesh, model, slabThickness, cutY, preview.walkthrough);
  if (layers.slabs) drawLobbyChandeliers(mesh,model,slabThickness,cutY);
  const roofLifts = liftFloors.filter(({ q }) => q.f === model.layers.length);
  if (full && layers.slabs) {
    mark('Assembly_Roof_Deck');
    floorSlab(model.roofPlan.y - slabThickness, [], roofLifts);
    if (layers.facade) drawCoreSlabEdge(model.roofPlan.y,model.roofPlan.y-slabThickness,[]);
  }
  if (full && layers.frame) {
    mark('Assembly_Roof_Framing');
    floorFrame(model.roofPlan.y - slabThickness, [], null, floors, roofLifts);
  }
  const visibleLiftShafts = liftFloors.filter(({q,rooftop})=>
    rooftop ? full && layers.facade : showLiftEnclosures && q.f<floors);
  drawCoreLiftShafts(mesh,visibleLiftShafts);
  if (full && layers.facade) for (const lift of roofLifts) drawCoreLiftLandingDoors(mesh,lift);
  if (layers.slabs && showLiftEnclosures) {
    const stagger = (preview.drawingDetail || preview.sectionInteriors) && !preview.walkthrough &&
      !preview.liveMotion && !preview.nativeMotion;
    const cabStops = stagger && full && layers.facade && floors === 1 ? liftFloors : liftFloors.filter(lift => lift.q.f < floors);
    drawCoreLiftCabs(mesh, cabStops, stagger);
  }
  if (layers.climbing !== false) {
    drawExteriorClimbing(mesh, model, cutY);
    drawAtriumClimbing(mesh, model, cutY);
  }
  if (layers.swings) {
    drawSwingMast(mesh, model, Math.min(cutY, ride.height), preview);
    drawAtriumMastTimber(mesh,model,cutY,atrium,lampsInTimber ? mastLamps : []);
    drawAtriumMastLights(mesh,mastLamps,lampsInTimber);
    if (full) drawSwingAboveRoof(mesh, model, true, preview.swingHeight);
  }
  // The boarding deck closes the inner ring when visible. Otherwise the roof shows its glazed cap.
  const pitch = ride.roofPitch;
  if (full && pitch && (layers.frame || layers.facade)) {
    const inner = ride.platformRadius,
      outer = model.r,
      low = pitch.canopyEaveY ?? pitch.eaveY - 0.045,
      high = pitch.ridgeGlazingY ?? pitch.canopyRidgeY ?? low + pitch.rise;
    if (layers.frame) {
      mark('Assembly_Greenhouse_Frame');
      for (const [radius, height] of [
        [inner, high],
        [outer, low]
      ])
        sector(radius - 0.13, radius + 0.13, 0, TAU, height - 0.24, 0.24, coreFrame);
      for (let i = 0; i < 24; i++) {
        const angle = (i * TAU) / 24;
        member(
          ringPoint(inner, angle, high - 0.13),
          ringPoint(outer, angle, low - 0.13),
          0.16,
          coreFrame
        );
      }
    }
    if (layers.facade) {
      const point = (radius, angle) => ringPoint(radius, angle, low + (high - low) * (outer - radius) / (outer - inner));
      drawAtriumRoofPanels(mesh, model, { inner, outer, point, glazeLayer: 'Assembly_Greenhouse_Glazing',
        alpha: 0.38, cap: layers.swings ? null : [0, high, 0] });
    }
    if (layers.swings && pitch.ridgeGlazingY != null) {
      mark('Assembly_Greenhouse_Ridge_Curb', 'Sealed upstand below the boarding deck');
      sector(inner - 0.19, inner + 0.12, 0, TAU, high - 0.08, pitch.canopyRidgeY - high + 0.08, coreFrame);
    }
  }
  if (full && layers.roofRetail) drawCommercialPavilions(mesh, model.roofPlan, preview);
  if (full && layers.slabs) drawRoofPromenadeGuards(mesh, model, Boolean(layers.swings));
  if (full && layers.slabs && preview.assignments.moduleDesign?.enabled)
    drawVariedRoofGardens(mesh, model.roofPlan, preview.view.seed);

  const exterior = layers.modules ? moduleExteriorDetails(model, preview.view.seed) : null,
    hungCassettes = preview.nativeMotion && layers.modules && layers.facade ? new Map() : null,
    tagStudy = preview.nativeMotion || preview.presentationStudy;

  // Dock plates, paired cantilevers and their tie-back show the relationship to the ring.
  for (const slot of dockSlots) {
    const storey = buildStorey(model, slot.f, slabThickness),
      slotStructure = dockStructure === 'columns' && model.siteWetBays?.has(slot.j) ? 'side-truss' : dockStructure,
      occupied = slot.p !== EMPTY || slot.use === 'retail',
      angle = slot.angle,
      base = storey.base,
      dx = Math.cos(angle),
      dz = Math.sin(angle),
      foot = dockFootRadius(model),
      front = foot + MODULE.depth;
    const location = (radius, side, y) => [radius * dx - side * dz, y, radius * dz + side * dx];
    if (layers.docks) {
      if (slotStructure === 'side-truss' || slotStructure === 'side-portal')
        drawDockFrame(
          mesh,
          model,
          slot,
          storey,
          'Assembly_Dock_Connections',
          true,
          slotStructure === 'side-portal',
          MODULE_CASSETTE_DEPTH,
          grid
        );
      else drawAlternativeDock(mesh, model, slot, storey, slotStructure, MODULE_CASSETTE_DEPTH, grid);
      if (crane) drawDockInsertionGuides(mesh, model, slot, base);
    }
    const installed = dockInUse(slot) && cranePose?.slot?.i !== slot.i;
    if (layers.facade || layers.docks) drawDockClosure(mesh, model, slot, storey, installed,
      Boolean(hungCassettes && occupied && !slot.siteCanalLookout),
      Boolean(layers.facade && (preview.walkthrough || preview.nativeMotion)));
    if (!installed) continue;
    if (!layers.modules) {
      if (layers.facade) drawDockWeatherScreen(mesh, model, slot, storey, occupied);
      continue;
    }
    const cutPlan = occupied && Boolean(preview.moduleCutPlans && !full && slot.f === floors - 1);
    drawDockPassage(cutPlan ? modulePlanMesh(mesh, modulePlanCutHeight(base)) : mesh,
      model, slot, storey, occupied, layers.facade || cutPlan || preview.furnishedModules);
    if (slot.siteCanalLookout) continue;
    const moduleStart = mesh.groups.length,
      cassette = { id:slot.i, programme:P[slot.p]?.id ?? slot.use, study:true };
    if (!occupied) {
      if (slot.use !== 'empty') {
        const [x, , z] = location((foot + front) / 2, 0, base),
          deckColor = rgb(VACANCY.find((use) => use.id === slot.use).color);
        mark(`Assembly_Open_${slot.use}_L${slot.f + 1}`, `Slot_${slot.j}`);
        if (preview.assignments.moduleDesign?.enabled) drawVariedDockDeck(mesh, slot, x, base, z, preview.view.seed);
        else drawDockDeck(mesh, slot, x, base, z, angle, deckColor);
        if (tagStudy)
          for (const group of mesh.groups.slice(moduleStart)) group.presentationCassette = cassette;
      }
      continue;
    }
    const plan = furnishedModulePlan(model, slot, preview.assignments, preview.view.seed,
      exterior.balconies.has(slot.i));
    if (hungCassettes && !cutPlan) hungCassettes.set(slot.i, { slot, plan, storey });
    const [x, , z] = location(foot, 0, base);
    const furnished = cutPlan || preview.furnishedModules;
    drawFittedModule(mesh, slot, x, base, z, preview, plan, {
      assembly: true,
      cutPlan,
      planSymbols: preview.furnishedModules,
      enclosure: furnished || layers.facade,
      entryClosed: dockSealMode(model) !== 'summer',
      privateEntry: preview.nativeMotion,
      autoEntry: preview.walkthrough && dockSealMode(model) === 'winter',
      craneLifting: Boolean(model.crane),
      interiors: furnished || (layers.moduleInteriors ?? layers.walls),
      lighting: preview.moduleLighting,
      cover: layers.moduleRoofs ?? true
    });
    if (plan.balcony) drawModuleBalcony(mesh, model, slot, base, null, false, plan);
    if (tagStudy && !cutPlan) {
      for (const group of mesh.groups.slice(moduleStart)) group.presentationCassette = cassette;
    }
    if (exchange?.candidates.some(candidate => candidate.slot.i === slot.i)) tagCraneCycleModules(mesh, moduleStart, slot);
  }
  if (hungCassettes) {
    drawStudioCassetteHangings(mesh, model, hungCassettes, dockStructure, preview.view.seed);
  } else if (layers.modules && layers.facade && preview.assignments.moduleDesign?.enabled) {
    for (const span of exterior.laundry)
      if (span.slot.f < floors && ![span.slot.i, span.neighbor.i].includes(cranePose?.slot?.i)) drawModuleLaundry(mesh, model, span,
        buildStorey(model, span.slot.f, slabThickness).base, preview);
  }
  if (layers.docks && (dockStructure === 'roof-hung' || dockStructure === 'columns'))
    drawSharedDockSupports(mesh, model, dockStructure === 'columns' && model.siteWetBays
      ? dockSlots.filter((slot) => !model.siteWetBays.has(slot.j)) : dockSlots, dockStructure, slabThickness, grid);

  if (layers.frame) drawCoreLobbyTransfers(mesh, model, grid, cutY, coreFrame);
  if (layers.slabs) drawRinseLobbySigns(mesh,model,slabThickness);

  // The guard glazing belongs to the walking surfaces, independent of façade visibility.
  if (layers.slabs) {
    for (const bridge of model.circulation.bridges ?? []) {
      if (bridge.f >= floors) continue;
      const { base } = buildStorey(model, bridge.f, slabThickness);
      mark('Assembly_Atrium_Bridges');
      drawAtriumBridge(mesh, model.r, bridge, base, atrium.boards[0], bridge.f === 1 ? model.siteCanalLookouts : undefined,
        atrium,preview.renderDetail && !preview.structureView && !preview.programColors);
    }
    if (floors > 1) drawCanalLookouts(mesh, model.siteCanalLookouts, buildStorey(model, 1, slabThickness).base);
    mark('Assembly_Atrium_Bearings');
    for (const bridge of model.circulation.bridges ?? []) {
      if (bridge.f >= floors) continue;
      drawAtriumBridgeBearing(mesh, model.r, bridge, buildStorey(model, bridge.f, slabThickness).base, coreFrame, atrium,
        mastLamps.filter(({f})=>f===bridge.f));
    }
    for (const stair of model.circulation.stairs ?? []) {
      if (stair.f >= floors) continue;
      mark(stair.canal ? 'Assembly_Atrium_Canal_Stair_L2' : `Assembly_Atrium_Stair_L${stair.f + 1}`,
        stair.canal ? 'Dry canal-side stair between the atrium and Level 2' : `Bridge stair to level ${stair.f}`);
      drawAtriumStair(mesh, model.r, stair, buildStorey(model, stair.f, slabThickness).base,
        buildStorey(model, stair.f - 1, slabThickness).base, atrium.boards[0], atrium,
        Boolean(model.greenhouse && stair.f === 1));
    }
  }
  if (slide) {
    drawWaterSlide(mesh, slide, preview, cutY, model.R + slide.tubeRadius + 0.22, slideTube);
    for (const portal of slidePortals)
      if (portal.floor < floors)
        drawSlidePortal(
          mesh,
          portal,
          buildStorey(model, portal.floor, slabThickness),
          layers.facade
        );
    drawSlideLandings(mesh, model, slideTube, floors, slabThickness);
  }
  if (crane) {
    const paint = rgb(cranePaint(preview.assignments)),
      infrastructurePose = cranePose ?? (crane.runway === 'moat'
        ? moduleCranePose(model, crane, { ...preview.craneSettings, craneStage: 'parked' }) : null);
    const liveCrane = preview.liveMotion && full &&
      (infrastructurePose?.stage === 'parked' || craneTravelStage(infrastructurePose?.stage) || infrastructurePose?.logistics);
    drawCraneInfrastructure(mesh, model, crane, paint, full, cutY, infrastructurePose, liveCrane, !layers.frame);
    if (exchange) drawCraneExchange(mesh, model, crane, exchange, paint);
    else if (cranePose) {
      const nativeStation = preview.nativeMotion && crane.runway === 'elevated' && craneRideStage(cranePose.stage)
        ? crane.boarding : null;
      drawCraneGantry(mesh, crane, nativeStation ? { ...cranePose, angle: nativeStation.angle, boarding: 1 } : cranePose, paint);
    }
  }
  if (layers.slabs) drawElevatedArrivals(mesh, model);
  const H = full ? Math.max((floors+1)*floorHeight,layers.swings ? ride.height : 0,
    crane ? craneBoomCrown(crane) : 0) : floors*floorHeight;
  connectGuardEnds(mesh);
  delete mesh.guardPosts;
  return { ...mesh, H, extent, craneMoat: craneMoatBounds(crane) };
}

const BUILD_LAYERS = {
  frame: 'buildFrame',
  slabs: 'buildSlabs',
  walls: 'buildWalls',
  facade: 'buildFacade',
  docks: 'buildDocks',
  modules: 'buildModules',
  moduleInteriors: 'buildModuleInteriors',
  moduleRoofs: 'buildModuleRoofs',
  slide: 'buildSlide',
  climbing: 'buildClimbing',
  swings: 'buildSwings',
  crane: 'buildCrane',
  roofRetail: 'buildRoofRetail'
};
function buildViewLayers() {
  return {
    ...Object.fromEntries(
      Object.entries(BUILD_LAYERS).map(([field, id]) => [field, $(id).checked])
    ),
    dockStructure: $('buildDockStructure').value || 'side-truss',
    slabThickness: state.slabThickness
  };
}

const openBuildWorkspace = (() => {
  const panel = $('buildPhase'),
    canvas = $('buildCanvas'),
    level = $('buildLevel'),
    moduleCuts = $('buildModuleCutPlans'),
    dockStructure = $('buildDockStructure'),
    slabThickness = $('buildSlabThickness'),
    waterDepth = $('buildWaterDepth'),
    dockKey = 'poly-nation-build-dock-structure',
    layerKey = 'poly-nation-build-visible-layers',
    view = { az: -0.84, el: 0.57, zoom: 1, pan: 0, panX: 0 };
  let retainedLevels = 0, importedCamera = false;
  for (const [value, { name }] of Object.entries(DOCK_STRUCTURES))
    dockStructure.add(new Option(name, value));
  try {
    const savedDock = localStorage.getItem(dockKey);
    if (Object.hasOwn(DOCK_STRUCTURES, savedDock)) dockStructure.value = savedDock;
    const savedLayers = JSON.parse(localStorage.getItem(layerKey));
    for (const [field, id] of Object.entries(BUILD_LAYERS)) {
      if (typeof savedLayers?.[field] === 'boolean') $(id).checked = savedLayers[field];
    }
    if (Number.isInteger(savedLayers?.level) && savedLayers.level >= 0)
      retainedLevels = savedLayers.level;
    if (Number.isFinite(savedLayers?.waterDepth)) waterDepth.value = clamp(savedLayers.waterDepth, 0, 10);
  } catch {
    // The selector still works when browser storage is unavailable.
  }
  let source = null,
    assignments = {},
    signature = '',
    copy = null,
    assembly = null,
    context = null,
    renderer = null,
    fallback = null;

  let cut = Infinity;
  registerModelMotion(panel, () => assembly ? { mesh: assembly, context, renderer, cut, present } : null);
  function present() {
    if (panel.hidden || !assembly) return;
    if (renderer) paintWebGL(canvas, context, renderer, view);
    else if (fallback) paintSoftware(assembly, fallback, view);
  }
  function updateEstimate() {
    const depth = Number.isFinite(waterDepth.valueAsNumber)
      ? clamp(waterDepth.valueAsNumber, 0, 10)
      : 1;
    showBuildGravityStudy(copy, assignments, dockStructure.value, copy.slabThickness, depth);
    $('buildCraneStudy').hidden = !copy.crane;
    if (!copy.crane) return;
    const load = craneLoadStudy(copy, copy.crane, assignments), rig = craneCassetteRig(),
      cantilever = copy.crane.runway === 'cantilever',
      supportRows = cantilever
        ? `<div class="readout"><span>Outer rail to boom tip</span><b>${load.span.toFixed(1)} m</b></div>
          <div class="readout"><span>Roof rail separation</span><b>${load.backspan.toFixed(1)} m</b></div>
          <div class="readout"><span>Inner rail ${load.inner < 0 ? 'hold-down demand' : 'compression'}</span><b>${Math.round(Math.abs(load.inner))} kN</b></div>
          <div class="readout"><span>Outer rail compression</span><b>${Math.round(load.rim)} kN</b></div>`
        : `<div class="readout"><span>Outer roof rail to outboard tower</span><b>${load.span.toFixed(1)} m</b></div>
          <div class="readout"><span>Outer roof rail reaction</span><b>${Math.round(load.rim)} kN</b></div>
          <div class="readout"><span>Outboard tower reaction</span><b>${Math.round(load.outer)} kN</b></div>`,
      loadPath = cantilever
        ? `The study assumes ${Math.round(load.ballast / 9.81)} t of ballast. Captured rollers engage the inner rail when the boom lifts that side. The deep collectors route uplift and compression to ring piers and tied pile caps.`
        : `Twin roof rails distribute the roof-side reaction to annular collectors and piers. ${copy.crane.runway === 'moat' ? 'The raised rail beams and piers in the moat' : 'The elevated runway beams and piers'} carry the outboard reaction.`;
    $('buildCraneEstimate').innerHTML = `
      <div class="crane-load-values">
        <div class="readout"><span>Reference cassette and rig</span><b>${(load.load / 9.81).toFixed(0)} t</b></div>
        <div class="readout"><span>Chassis pickup stations</span><b>${(2 * rig.pickupOffset).toFixed(1)} m apart</b></div>
        ${supportRows}
        <div class="readout"><span>${cantilever ? 'Reference cantilever root bending' : 'Reference bridge bending'}</span><b>${(load.moment / 1000).toFixed(1)} MN·m</b></div>
      </div>
      <p class="hint">Static comparison with ${load.bridgeWeight.toFixed(0)} kN/m for the bridge. ${loadPath} A full study needs moving loads, lateral restraint, braking, wind and site foundations.</p>`;
  }
  function saveDockStructure() {
    try {
      localStorage.setItem(dockKey, dockStructure.value);
    } catch {
      // Switching structures can continue without browser storage.
    }
  }
  function saveLayers() {
    // Keep both checked and unchecked choices. Older settings still inherit the defaults.
    try {
      const layers = Object.fromEntries(
        Object.entries(BUILD_LAYERS).map(([field, id]) => [field, $(id).checked])
      );
      localStorage.setItem(layerKey, JSON.stringify({ ...layers, level: retainedLevels, waterDepth: waterDepth.valueAsNumber }));
    } catch {
      // Visibility controls are also usable with browser storage disabled.
    }
  }
  function rebuild(center = false) {
    const layers = buildViewLayers(),
      visibleLevels = Number(level.value),
      choice = DOCK_STRUCTURES[layers.dockStructure];
    moduleCuts.disabled = !visibleLevels || !layers.modules;
    moduleCuts.checked = state.moduleCutPlans;
    const placed = siteWorkspace.designModel(copy);
    assembly = siteWorkspace.composeDesign(buildAssemblyMesh(placed, layers, visibleLevels, {
      assignments,
      view: { seed: state.seed },
      programColors: false,
      structureView: false,
      moduleCutPlans: state.moduleCutPlans,
      finishJoints: Boolean(renderer),
      craneSettings: state, liveMotion: true
    }), copy);
    cut = visibleLevels ? buildStorey(placed, visibleLevels - 1, layers.slabThickness).soffit : Infinity;
    prepareCompanionMotion(assembly, placed, context, renderer, cut);
    if (center && assembly.groups.length > 1) fitModel(assembly, view, canvas);
    let note = choice.note;
    if (layers.dockStructure === 'columns')
      note += ' Brown posts flag alignment with a reserved ground bay.';
    $('dockStructureNote').textContent = note;
    present();
  }
  dockStructure.onchange = () => {
    saveDockStructure();
    $('buildDocks').checked = true;
    saveLayers();
    updateEstimate();
    rebuild(true);
  };
  slabThickness.onchange = () => {
    state.slabThickness = Number(slabThickness.value);
    scheduleUpdate();
  };
  waterDepth.oninput = () => {
    if (copy) updateEstimate();
  };
  waterDepth.onchange = saveLayers;
  level.onchange = () => {
    retainedLevels = Number(level.value);
    saveLayers();
    rebuild(true);
  };
  moduleCuts.onchange = () => {
    saveModuleCutPlanView(moduleCuts.checked);
    rebuild();
  };
  for (const id of Object.values(BUILD_LAYERS))
    $(id).onchange = () => {
      saveLayers();
      rebuild(id === 'buildSwings');
    };
  bindModelCamera({
    canvas,
    getCamera: () => view,
    getMesh: () => assembly,
    onChange: present,
    minimumZoom: DETAIL_CAMERA_ZOOM,
    zoomToPointer: true,
    buttons: { axo: 'buildAxo', plan: 'buildPlan', side: 'buildSide', fit: 'buildFit' }
  });
  new ResizeObserver(present).observe(canvas);
  document.addEventListener('west-village-change', (event) => {
    if (panel.hidden || !copy) return;
    openBuildWorkspace(event.detail?.model ?? source, assignments, false);
  });

  function open(model, materialAssignments, fit = true) {
    if (!renderer && !fallback) {
      context = canvas.getContext('webgl', { antialias: true, alpha: false });
      renderer = createWebGLRenderer(context);
      if (!renderer) fallback = createSoftwareRenderer(canvas);
    }
    const next = JSON.stringify([materialAssignments, siteWorkspace.revision, state.craneStage,
      state.craneBearing, state.craneFloor, state.moduleCutPlans,
      atriumFinClock(model)]);
    if (source === model) {
      if (assembly && signature === next) present();
      else {
        assignments = materialAssignments;
        signature = next;
        updateEstimate();
        rebuild();
      }
      return;
    }
    source = model;
    assignments = materialAssignments;
    signature = next;
    copy = model;
    updateEstimate();
    level.replaceChildren(
      new Option('All levels', '0'),
      ...copy.layers.map(
        (_, i) => new Option(i === 0 ? 'Ground only' : 'Ground through L' + (i + 1), String(i + 1))
      )
    );
    level.value = retainedLevels <= copy.layers.length ? String(retainedLevels) : '0';
    rebuild(fit && !importedCamera);
    importedCamera = false;
  }
  open.exportDesign = () => ({
    layers: buildViewLayers(), level: retainedLevels, waterDepth: waterDepth.valueAsNumber, camera: { ...view }
  });
  open.restoreDesign = (saved) => {
    restoreProjectSelect(dockStructure, saved.layers?.dockStructure);
    for (const [field, id] of Object.entries(BUILD_LAYERS))
      if (typeof saved.layers?.[field] === 'boolean') $(id).checked = saved.layers[field];
    retainedLevels = Number.isInteger(saved.level) ? clamp(saved.level, 0, 10) : 0;
    if (Number.isFinite(saved.waterDepth)) waterDepth.value = clamp(saved.waterDepth, 0, 10);
    importedCamera = restoreProjectCamera(view, saved.camera);
    saveDockStructure();
    saveLayers();
  };
  open.close = () => {
    releaseModelRenderer(canvas, context, renderer, fallback);
    assembly = context = renderer = fallback = null;
  };
  return open;
})();
