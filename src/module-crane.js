'use strict';

// The gantry moves reference modules between the canal and the core.
// Between transfers, the elevated version carries public ride cars on both sides.

const CRANE_STAGES = {
  idle: 'Automatic ride and module exchange', parked: 'Parked', pickup: '1 · Pick up at grade', hoist: '2 · Hoist beyond the stack',
  transfer: '3 · Engage the dock guides', insert: '4 · Feed into the dock', travel: 'Unloaded gantry travel',
  caterpillar: 'Caterpillar ride', delivery: 'Canal delivery preview', removal: 'Canal removal preview'
};
const CRANE_PAINT = '#5d7971';
const CRANE_RUNWAYS = {
  elevated: 'Elevated outboard runway', moat: 'Moat with drawbridges', cantilever: 'Roof-only cantilever'
};
const MOAT_BRIDGE_WIDTH = 10;
const MOAT_SEGMENTS = 144;
const MOAT_WATER_LEVEL = -0.84;
const MOAT_BED_DEPTH = 0.59;
const MOAT_HINGE_HEIGHT = 0.24;
const MOAT_BARRIER_HEIGHT = 0.92;
const MOAT_BARRIER_POST = MOAT_BRIDGE_WIDTH / 2 + 0.25;
const CRANE_BALLAST = 245; // kN, conceptual ballast over the inner bogies
const CRANE_ELEVATED_GIRDER_DEPTH = 1.28;
const CRANE_BOOM_PANEL_SPAN = 3.9;
const ELEVATED_ARRIVAL_WIDTH = 10.4;
const CATERPILLAR_COLOURS = ['#b96c58', '#cf9e59', '#899872', '#5f8882', '#ab7b7d'];
const CRANE_TRANSFER_SECONDS = 27;
const craneLogisticsStage = stage => stage === 'delivery' || stage === 'removal';
const craneRideStage = stage => stage === 'idle' || stage === 'caterpillar';
const craneTravelStage = stage => stage === 'travel' || craneRideStage(stage);

function elevatedRunwaySupports(crane) {
  const count = Math.ceil(TAU * crane.tower / 12), pitch = TAU / count,
    half = Math.asin((ELEVATED_ARRIVAL_WIDTH / 2 + 0.9) / (crane.tower - crane.groundGauge / 2)),
    regular = Array.from({ length: count }, (_, i) => (i + 0.5) * pitch)
      .filter((angle) => crane.gateAngles.every((gate) => angDist(gate, angle) > half + pitch * 0.25));
  return [...regular, ...crane.gateAngles.flatMap((gate) => [mod(gate - half, TAU), mod(gate + half, TAU)])].sort((a, b) => a - b);
}

function craneCassetteRig() {
  return { pickupOffset: MODULE.depth * 0.30, jawHalfWidth: MODULE.width / 2 + 0.70, pinHeight: -MODULE_CASSETTE_DEPTH / 2 };
}

function craneStagingEnvelope(radius, slideLimit = 0) {
  const dockTip = radius + BUILD_SECTION.dockGap + MODULE.depth,
    liftInner = Math.max(dockTip + 2.75, slideLimit + 1.15);
  return { dockTip, liftInner, liftOuter: liftInner + MODULE.depth };
}

function cranePaint(assignments) {
  return paintHex(assignments?.mast?.paintHex) || CRANE_PAINT;
}

function craneTouchesZone(zone, radius, angle, buffer) {
  return radius >= zone.r - buffer && radius <= zone.R + buffer &&
    angDist(angle, (zone.start + zone.end) / 2) <= (zone.end - zone.start) / 2 + buffer / radius;
}

function craneAtriumRoofSlope(model) {
  const ride = model.feature.ride, pitch = ride?.roofPitch;
  if (!pitch || !(model.r > ride.platformRadius)) return 0;
  // Match the glazed cone between the eave and ridge glazing, below the boarding curb.
  const eave = pitch.canopyEaveY ?? pitch.eaveY - 0.045,
    ridge = pitch.ridgeGlazingY ?? pitch.canopyRidgeY ?? eave + pitch.rise;
  return Number.isFinite(ridge - eave) ? (ridge - eave) / (model.r - ride.platformRadius) : 0;
}

function planModuleCrane(model, runway = 'elevated') {
  const { r, R, roofPlan, slotN } = model,
    slide = model.feature.slide,
    slideLimit = slide ? Math.max(...slide.points.map(([x, , z]) => Math.hypot(x, z))) + slide.tubeRadius : 0,
    // The cassette stays wholly outside the balcony tips throughout the lift.
    { dockTip, liftInner, liftOuter } = craneStagingEnvelope(R, slideLimit),
    tower = liftOuter + 2.75,
    cantilever = runway === 'cantilever',
    rings = buildRingFrame(model),
    flightRadius = model.feature.ride?.flightRadius ?? 12,
    // Keep the whole hold-down assembly outside the glazing edge and the full swing radius.
    atriumClearRadius = Math.max(r + 0.26,
      flightRadius + Math.hypot(SWING_SEAT_WIDTH / 2, SWING_SEAT_DEPTH / 2) + 0.70),
    roofInner = cantilever ? Math.max(rings.inside, atriumClearRadius + 1.15) : rings.inside,
    roofOuter = rings.outside,
    roofHeight = Math.max(3.45, ...roofPlan.lifts.map((lift) => lift.accessHeight + lift.serviceHeight + 0.12),
      ...roofPlan.pavilions.map((pavilion) => pavilion.upper ? 6.45 : 3.45)),
    roofRail = roofPlan.y + Math.max(7.4, roofHeight + (cantilever ? 2.05 : 0.96) + 0.48),
    atriumRoofSlope = craneAtriumRoofSlope(model),
    head = roofRail + 1.16,
    groundRail = cantilever ? null : runway === 'moat' ? -0.25 : 6.08,
    supports = [], roofBents = [], roofTies = [],
    swingAngle = model.circulation.bridgeAngle,
    swingHalf = Math.atan2(2.65, r),
    roofObstacles = [...roofPlan.pavilions, ...roofPlan.lifts, ...roofPlan.garden.filter((zone) => zone.kind === 'gazebo')],
    approaches = model.circulation.regions.filter((zone) => zone.kind === 'bridgeAccess' || zone.kind === 'elevator'),
    blockedPost = (radius, angle) => roofObstacles.some((zone) => craneTouchesZone(zone, radius, angle, 0.79)) ||
      angDist(angle, swingAngle) < Math.asin(Math.min(1, 1.70 / radius)) ||
      cantilever && (approaches.some((zone) => craneTouchesZone(zone, radius, angle, 0.52)) ||
        model.circulation.doors.some((door) => Math.abs(door.r - radius) < 0.72 && angDist(door.angle, angle) * radius < 1.40));
  if (roofOuter - roofInner < 1.8 || roofInner < 3.18) return null;
  for (const { j, angle, active, lintel } of buildSupportGrid(model, roofInner).axes) {
    const inner = (active.inner || lintel.inner) && angDist(angle, swingAngle) >= swingHalf && !blockedPost(roofInner, angle),
      outer = (active.outer || lintel.outer) && !blockedPost(roofOuter, angle);
    roofTies.push(angle);
    if (inner || outer) {
      supports.push(angle);
      roofBents.push({ j, angle, inner: Boolean(inner), outer: Boolean(outer), lintel });
    }
  }
  if (['inner', 'outer'].some(side => roofBents.filter(bent => bent[side]).length < 3)) return null;
  // Each rail uses the available stack or lobby lintel below it. Where a roof
  // obstruction interrupts the posts, a ring truss spans between adjacent legs.
  const roofTransfers = ['inner', 'outer'].flatMap(side => {
    const legs = roofBents.filter(bent => bent[side]), pitch = TAU / slotN;
    return legs.flatMap(({ angle: from }, i) => {
      const to = legs[i + 1]?.angle ?? legs[0].angle + TAU, gap = to - from;
      return gap > 1.25 * pitch ? [{ side, from, to, panels: Math.ceil(gap / pitch - 1e-5) }] : [];
    });
  });
  return {
    dockTip, liftInner, liftOuter, liftCenter: (liftInner + liftOuter) / 2,
    tower, runway, extent: tower + (runway === 'moat' ? 7.1 : runway === 'elevated' ? 6 : 3.2), groundRail, groundGauge: 3.1, roofRail, head,
    atriumRoofSlope, roofInnerRail: roofRail + atriumRoofSlope * (roofOuter - roofInner),
    supports, roofBents, roofTies, roofTransfers,
    moatHalf: 4.25, gateAngles: [model.lobby.angle, model.lobby.angle + Math.PI],
    roofInner, roofOuter, atriumClearRadius, roofTransferClearance: roofPlan.y + roofHeight + 0.22, solar: model.solarGantry === true,
    width: 5.7, depth: cantilever ? clamp((tower - rings.outside) / 5.6, 6.5, 9.0) :
      clamp((tower - rings.outside) / 10, 3.75, 5.75)
  };
}

function craneRoofTrackLevel(crane, side) {
  return side === 'inner' ? crane.roofInnerRail ?? crane.roofRail : crane.roofRail;
}

function craneBoomCrown(crane) {
  return Math.max(craneBoomUnderside(crane, crane.roofInner),
    craneBoomTop(crane, craneBoomShoulder(crane)), craneBoomTop(crane, crane.tower)) + 0.30;
}

function runwayRoofBents(crane, model) {
  return crane.roofBents ?? buildSupportGrid(model, crane.roofInner).axes
    .filter(({ angle }) => crane.supports.includes(angle))
    .map(({ j, angle }) => ({ j, angle, inner: true, outer: true }));
}

// The horizontal move is available on a dock only if the whole cassette can
// pass from the lift column to the core. The existing reservations cover
// entrance voids and climbing. Check the rest of the sweep against the slide.
function craneDockClear(model, crane, slot) {
  if (slot.blocked) return false;
  if (crane.runway === 'moat' && crane.gateAngles.some((axis) =>
    angDist(axis, slot.angle) * (crane.tower - crane.moatHalf) < moatLiftFullyOpenAt(crane))) return false;
  const slide = model.feature.slide;
  if (!slide) return true;
  const y = buildStorey(model, slot.f).base, c = Math.cos(slot.angle), s = Math.sin(slot.angle),
    { jawHalfWidth } = craneCassetteRig(),
    pad = slide.tubeRadius + 0.56;
  return !slide.points.some(([x, h, z]) => {
    if (h < y - pad - 0.66 || h > crane.head + pad) return false;
    const along = x * c + z * s, across = -x * s + z * c;
    return along >= model.R + BUILD_SECTION.dockGap - pad && along <= crane.liftOuter + pad &&
      Math.abs(across) <= jawHalfWidth + 0.50 + pad;
  });
}

// Resolve the selected operating mode to a pose. Freight previews choose the
// closest eligible dock by bearing on the requested floor.
function moduleCranePose(model, crane, settings = {}) {
  const requested = settings.craneStage, stage = requested === 'caterpillar' && crane.runway !== 'elevated'
      ? 'travel' : Object.hasOwn(CRANE_STAGES, requested) ? requested : 'parked',
    floor = clamp((settings.craneFloor || 1) - 1, 0, model.layers.length - 1),
    bearing = mod((settings.craneBearing ?? 316) * Math.PI / 180, TAU),
    install = ['pickup', 'hoist', 'transfer', 'insert'].includes(stage);
  if (craneLogisticsStage(stage)) {
    const berth = model.sitePlan?.moduleBerth, winter = typeof siteWorkspace !== 'undefined' && siteWorkspace.renderConditions().winter;
    if (!berth || winter) return { stage: 'parked', angle: bearing, blocked: true,
      reason: winter ? 'The canal transfer float operates in summer.' : 'Fit a transfer berth from the Site plan first.' };
    const candidates = model.slots.filter(slot => slot.f === floor && !slot.siteCanalLookout &&
      (stage !== 'removal' || slot.p !== EMPTY || slot.use === 'retail') && craneDockClear(model, crane, slot)),
      slot = candidates.sort((a, b) => angDist(a.angle, bearing) - angDist(b.angle, bearing))[0];
    if (!slot) return { stage: 'parked', angle: bearing, blocked: true,
      reason: stage === 'removal' ? 'Choose a level and bearing with a removable module.' : 'This level has no clear insertion lane.' };
    const dockFloor = buildStorey(model, slot.f).base,
      carry = Math.max(dockFloor + 1.15, berth.carryFloor, (crane.groundRail ?? 0) + 4.7),
      limit = craneBoomUnderside(crane, crane.liftCenter) - MODULE.height - 0.8;
    if (carry > limit) return { stage: 'parked', angle: bearing, blocked: true, reason: 'The suspended route needs more overhead clearance.' };
    return craneBerthPose(crane, { stage, berth, slot, dockFloor, carry,
      installed: coreBoundaryRadius(model, model.R, slot.angle) + BUILD_SECTION.dockGap }, craneAnimation.elapsed);
  }
  if (!install)
    return { stage, angle: bearing, slot: null };
  const slots = model.slots.filter((slot) => slot.f === floor && !slot.siteCanalLookout && craneDockClear(model, crane, slot)),
    slot = slots.sort((a, b) => angDist(a.angle, bearing) - angDist(b.angle, bearing))[0];
  if (!slot) return { stage: 'parked', angle: bearing, slot: null, blocked: true };
  const floorY = buildStorey(model, slot.f).base, onDock = stage === 'transfer' || stage === 'insert',
    overlap = stage === 'insert' ? MODULE.depth * 0.60 : MODULE.depth * 0.15;
  return {
    stage, angle: slot.angle, slot, floorY,
    payloadY: stage === 'pickup' ? 0.36 : stage === 'hoist' ? floorY + 1.65 : floorY,
    payloadStart: onDock ? crane.dockTip - overlap : crane.liftInner,
    onDock, inboardHook: stage !== 'insert'
  };
}

// Delivery phases are float approach, lift beyond the stack, rotation, alignment
// and radial insertion. Removal runs through the same poses in reverse.
function craneBerthPose(crane, logistics, elapsed) {
  const { stage, berth, slot, dockFloor, carry, installed } = logistics,
    value = clamp(elapsed / CRANE_TRANSFER_SECONDS, 0, 1), progress = stage === 'removal' ? 1 - value : value,
    blend = (low, high) => {
      const t = clamp((progress - low) / (high - low), 0, 1);
      return t * t * (3 - 2 * t);
    },
    angleDelta = Math.atan2(Math.sin(slot.angle - berth.bearing), Math.cos(slot.angle - berth.bearing)),
    angle = berth.bearing + angleDelta * blend(0.49, 0.67),
    float = berth.localLaunch.map((p, i) => p + (berth.localPoint[i] - p) * blend(0, 0.22)),
    board = berth.floatLevel + MODULE_CASSETTE_DEPTH + 0.14,
    payloadY = board + (carry - board) * blend(0.22, 0.43) + (dockFloor - carry) * blend(0.67, 0.82),
    staging = berth.reach - MODULE.depth / 2 + (crane.liftCenter - berth.reach) * blend(0.39, 0.49),
    payloadStart = staging + (installed - staging) * blend(0.82, 1),
    cargoAngle = angle + berth.yaw * (1 - blend(0.36, 0.49)),
    center = progress <= 0.22 ? float : siteLine([0, 0], angle)(payloadStart + MODULE.depth / 2),
    action = progress < 0.22 ? 'Float in the canal' : progress < 0.43 ? 'At the transfer berth' :
      progress < 0.67 ? 'Suspended on the gantry' : progress < 0.82 ? 'Align at the dock' : 'Through the dock guides';
  return { stage, angle, slot, floorY: dockFloor, logistics, float, center, cargoAngle, payloadY, payloadStart,
    onDock: progress > 0.81, inboardHook: true, cargoConnected: progress >= 0.22 && progress < 0.997, action };
}

function craneLoadStudy(model, crane, assignments = {}) {
  const { moduleWeight } = buildGravityStudy(model, assignments),
    load = Math.max(30 * 9.81, moduleWeight) + 3 * 9.81,
    span = crane.tower - crane.roofOuter,
    x = crane.liftCenter - crane.roofOuter;
  if (crane.runway === 'cantilever') {
    const bridgeWeight = 13, backspan = crane.roofOuter - crane.roofInner,
      moment = load * x + bridgeWeight * span ** 2 / 2,
      inner = CRANE_BALLAST + bridgeWeight * backspan / 2 - moment / backspan,
      rim = load + bridgeWeight * (span + backspan) + CRANE_BALLAST - inner;
    return { load, span, backspan, liftRadius: x, inner, rim, bridgeWeight, moment, ballast: CRANE_BALLAST };
  }
  const bridgeWeight = 8,
    outer = load * x / span + bridgeWeight * span / 2,
    rim = load + bridgeWeight * span - outer;
  return { load, span, liftRadius: x, outer, rim, bridgeWeight,
    moment: load * x * (span - x) / span + bridgeWeight * span ** 2 / 8 };
}

function craneFrame(mesh, angle) {
  const c = Math.cos(angle), s = Math.sin(angle),
    point = (r, t, y) => [r * c - t * s, y, r * s + t * c],
    block = (r, t, y, width, height, length, color, outline = false) => {
      const [x, , z] = point(r, t, y);
      mesh.box(x, y, z, width, height, length, angle, color, outline);
    },
    member = (a, b, width, color, depth) =>
      drawAssemblyMember(mesh, point(...a), point(...b), width, color, depth ?? width, angle);
  return { point, block, member };
}

function drawCraneInfrastructure(mesh, model, crane, paint, roofVisible, cutY = Infinity, pose = null, animate = false, showCore = true) {
  const { sector, mark } = mesh,
    { roofInner, roofOuter, roofTies } = crane, bents = runwayRoofBents(crane, model),
    rings = ['inner','outer'].map(side=>({ side, radius:side==='inner' ? roofInner : roofOuter,
      level:craneRoofTrackLevel(crane,side) })),
    tread = rgb('#3e5552'), cantilever = crane.runway === 'cantilever';
  if (crane.runway === 'moat') drawCraneMoat(mesh, model, crane, paint, pose?.angle ?? 316 * Math.PI / 180, animate);
  if (crane.runway === 'elevated') drawElevatedCraneRunway(mesh, crane, paint, cutY);
  // The full Build frame already contains these column stacks. Massing shows only the crane's stacks.
  if (cantilever) drawCantileverAnchorage(mesh, model, crane, paint, cutY, showCore);
  else if (showCore) {
    drawCoreLobbyTransfers(mesh, model, buildSupportGrid(model, roofInner), cutY, paint, true);
    mark('Crane_Core_Piers', 'Runway load path to the core foundations');
    for (const axis of bents) {
      const { angle } = axis;
      const { block } = craneFrame(mesh, angle);
      for (const side of ['inner', 'outer']) {
        if (!axis[side]) continue;
        const radius = side === 'inner' ? roofInner : roofOuter;
        const bottom = axis.lintel?.[side]?.top ?? coreSupportSeat(model, model.siteTransferredColumns?.has(`${axis.j}/${side}`)),
          top = Math.min(model.roofPlan.y, cutY);
        if (top > bottom) block(radius, 0, bottom, 0.54, top - bottom, 0.54, paint);
      }
    }
  }
  if (!roofVisible) return;
  const belt = cantilever ? 0.64 : 0.36, girder = cantilever ? 1.84 : 0.75,
    tieDrop = cantilever ? 1.12 : 0.69, innerRail = craneRoofTrackLevel(crane,'inner'),
    tieLevel = radius => innerRail+(crane.roofRail-innerRail)*(radius-roofInner)/(roofOuter-roofInner)-tieDrop;
  mark('Crane_Roof_Collectors', 'Roof ring collectors above the permanent core');
  for (const { side, radius, level } of rings) {
    sector(radius - belt, radius + belt, 0, TAU, model.roofPlan.y - (cantilever ? 1.37 : 0.80),
      cantilever ? 1.22 : 0.58, paint);
    const half = cantilever && side==='inner' ? 0.20 : 0.42;
    sector(radius-half,radius+half,0,TAU,level-0.21-girder,girder,paint);
  }
  mark('Crane_Roof_Bents', 'Steel runway posts and knee braces');
  for (const bent of bents) {
    const { angle } = bent;
    const { block, member } = craneFrame(mesh, angle);
    const base = model.roofPlan.y;
    for (const { side, radius, level } of rings) {
      if (!bent[side]) continue;
      const size = cantilever ? 0.85 : 0.51, seat = level-0.21-girder,
        reach = Math.min(0.92,(roofOuter-roofInner)*0.34), toward = radius+(side==='inner' ? reach : -reach),
        rise = tieLevel(toward);
      block(radius, 0, base, size, seat-base, size, paint, true);
      block(radius, 0, base, size + 0.14, 0.15, size + 0.14, tread);
      member([radius,0,Math.min(seat-0.15,rise-1.34)],[toward,0,rise],cantilever ? 0.28 : 0.16,paint);
    }
  }
  mark('Crane_Roof_Transfer_Trusses', 'High ring trusses carry reactions to the adjacent stacked columns at roof openings');
  for (const { side, from, to, panels } of crane.roofTransfers ?? []) {
    const { radius, level } = rings.find(ring=>ring.side===side), upper = level - 0.32,
      lower = Math.max(level - (cantilever ? 2.68 : 1.56), crane.roofTransferClearance ?? 0),
      point = (i, height) => mesh.ringPoint(radius, from + (to - from) * i / panels, height);
    sector(radius - 0.11, radius + 0.11, from, to, lower - 0.095, 0.18, paint);
    for (let i = 0; i < panels; i++)
      drawAssemblyMember(mesh, point(i, i % 2 ? upper : lower), point(i+1, i % 2 ? lower : upper), 0.17, paint);
    for (const i of [0, panels]) drawAssemblyMember(mesh, point(i, lower), point(i, upper), 0.22, paint);
  }
  mark('Crane_Roof_Ties', 'Overhead radial ties between roof collectors');
  for (const angle of roofTies) {
    const { member } = craneFrame(mesh, angle);
    member([roofInner,0,tieLevel(roofInner)],[roofOuter,0,tieLevel(roofOuter)],
      cantilever ? 0.44 : 0.24, paint, cantilever ? 0.56 : 0.33);
    if (cantilever) member([roofInner,0,innerRail-1.78],[roofOuter,0,crane.roofRail-1.78],0.31,paint,0.40);
  }
  mark('Crane_Roof_Rails', 'Concentric rack and flanged wheel runways');
  for (const { radius, level } of rings) {
    sector(radius - 0.24, radius + 0.24, 0, TAU, level - 0.23, 0.075, tread);
    sector(radius - 0.065, radius + 0.065, 0, TAU, level - 0.155, 0.11, paint);
    sector(radius - 0.115, radius + 0.115, 0, TAU, level - 0.045, 0.045, tread);
  }
  if (cantilever) {
    mark('Crane_Cantilever_Hold_Down_Rail', 'Continuous inner hold-down flange for the captured rollers');
    sector(roofInner - 0.59, roofInner + 0.59, 0, TAU, innerRail - 0.47, 0.16, tread);
  }
}

function drawCantileverAnchorage(mesh, model, crane, paint, cutY, showCore) {
  const { roofInner, roofOuter } = crane, bents = runwayRoofBents(crane, model),
    concrete = rgb('#aab0a3'), steel = rgb('#526663');
  mesh.mark('Crane_Cantilever_Pile_Caps', 'Tied pile caps beneath both annular load paths');
  for (const radius of [roofInner, roofOuter])
    mesh.sector(radius - 0.72, radius + 0.72, 0, TAU, -0.86, 0.66, concrete);
  for (const { angle } of bents) {
    const { block } = craneFrame(mesh, angle);
    block((roofOuter + roofInner) / 2, 0, -0.83, 0.78, 0.62, roofOuter - roofInner, concrete);
    for (const radius of [roofInner, roofOuter]) for (const side of [-1, 1])
      block(radius, side * 0.46, -2.50, 0.42, 1.85, 0.42, concrete);
  }
  if (!showCore) return;
  drawCoreLobbyTransfers(mesh, model, buildSupportGrid(model, roofInner), cutY, paint, true);
  mesh.mark('Crane_Cantilever_Core_Frames', 'Outer compression piers and inner tension frames tied into the floor levels');
  const top = Math.min(model.roofPlan.y, cutY);
  if (top <= 0) return;
  for (const axis of bents) {
    const { angle } = axis;
    const { block, member } = craneFrame(mesh, angle);
    const bottom = side => axis.lintel?.[side]?.top ??
      coreSupportSeat(model, model.siteTransferredColumns?.has(`${axis.j}/${side}`)),
      inner = bottom('inner'), outer = bottom('outer');
    if (axis.outer && top > outer) block(roofOuter, 0, outer, 0.83, top - outer, 0.83, paint, true);
    if (axis.inner && top > inner) {
      block(roofInner, 0, inner, 0.62, top - inner, 0.62, paint, true);
      for (const side of [-1, 1])
        block(roofInner, side * 0.34, inner, 0.11, top - inner, 0.11, steel);
    }
    if (top !== model.roofPlan.y) continue;
    const z = Math.max(top - 1.7, 0.4), gauge = roofOuter - roofInner;
    if (axis.inner) member([roofInner, 0, z], [roofInner + Math.min(1.65, gauge / 3), 0, top - 0.26], 0.31, paint);
    if (axis.outer) member([roofOuter, 0, z], [roofOuter - Math.min(1.65, gauge / 3), 0, top - 0.26], 0.31, paint);
  }
}

function craneBoomUnderside(crane, radius) {
  const { head, roofInner, roofOuter, tower } = crane,
    original = head + 0.25*(radius-roofInner)/(tower-roofInner);
  if (radius>=roofOuter) return original;
  const rise = craneRoofTrackLevel(crane,'inner')-crane.roofRail;
  return original + rise*clamp((roofOuter-radius)/(roofOuter-roofInner),0,1);
}

function craneBoomShoulder({ roofInner, roofOuter, runway }) {
  if (runway === 'cantilever') return roofInner;
  const span = roofOuter - roofInner, bays = Math.ceil(span / CRANE_BOOM_PANEL_SPAN);
  return bays === 1 ? roofOuter : roofInner + span / bays;
}

function craneBoomTop(crane, radius) {
  const { roofInner, roofOuter, tower, depth, runway } = crane,
    cantilever = runway === 'cantilever',
    innerBottom = craneBoomUnderside(crane, roofInner),
    innerTop = innerBottom + depth * (cantilever ? 0.60 : 0.55),
    tipTop = craneBoomUnderside(crane, tower) + depth * (cantilever ? 0.32 : 0.55),
    slope = (tipTop - innerTop) / (tower - roofInner),
    bearingTop = craneBoomUnderside(crane, roofOuter) + depth,
    chord = Math.max(innerTop, bearingTop - slope * (roofOuter - roofInner)),
    shoulder = craneBoomShoulder(crane);
  // Taper the first bay to the inner bogie node on outboard-supported bridges.
  // The cantilever needs the full bay for its ballast.
  if (shoulder > roofInner && radius < shoulder) {
    const fraction = (radius - roofInner) / (shoulder - roofInner);
    return innerBottom + fraction * (chord + slope * (shoulder - roofInner) - innerBottom);
  }
  return chord + slope * (radius - roofInner);
}

function craneBoomStations(crane, start = crane.roofInner, end = crane.tower, maxSpan = CRANE_BOOM_PANEL_SPAN) {
  const corners = [craneBoomShoulder(crane), crane.roofOuter];
  const cuts = [...new Set([start, ...corners.filter(radius => start < radius && radius < end), end])];
  return [start,...cuts.slice(1).flatMap((last,i)=>{
    const first = cuts[i], count = Math.max(1,Math.ceil((last-first)/maxSpan - 1e-9));
    return Array.from({length:count},(_,i)=>i===count-1 ? last : first+(last-first)*(i+1)/count);
  })];
}

function craneHoistStations(crane, pose) {
  const { pickupOffset, pinHeight } = craneCassetteRig(),
    center = pose.slot && (!pose.logistics || pose.cargoConnected) ? pose.payloadStart + MODULE.depth / 2 : crane.liftCenter;
  return [-pickupOffset, pickupOffset].map((offset) => {
    const radius = center + offset, boomY = craneBoomUnderside(crane, radius),
      swivel = pose.logistics ? transferSwivelY(crane, pose) + 0.34 : null,
      engaged = Boolean(pose.slot && (!pose.logistics || pose.cargoConnected) && (offset > 0 || pose.inboardHook));
    return { radius, boomY, pinY: swivel ?? (engaged ? pose.payloadY + pinHeight : boomY - (pose.stage === 'caterpillar' ? 0.97 : 1.45)), engaged };
  });
}

function drawCraneGantry(mesh, crane, pose, paint) {
  const { angle } = pose, { mark } = mesh,
    { block, member } = craneFrame(mesh, angle),
    dark = rgb('#3f5652'), steel = materialTint(paint, 1.24),
    amber = rgb('#d2a771'),
    { roofInner, roofOuter, tower, groundRail, groundGauge, head } = crane,
    cantilever = crane.runway === 'cantilever', cross = crane.width / 2, foot = (groundRail ?? 0) + 0.47,
    bottom = (r) => craneBoomUnderside(crane, r),
    top = (r) => craneBoomTop(crane,r),
    towerLeg = (radius, y) => radius + (tower - radius) * (y - foot) / (head - foot),
    innerLeg = (y) => towerLeg(tower - groundGauge / 2, y),
    stations = craneBoomStations(crane);
  mark('Crane_Traveling_Gantry', cantilever ? 'Deep cantilever and inboard backspan' : 'Traveling double lattice bridge');
  for (const t of [-cross, cross]) {
    // Chords and a Warren web on both sides give the hoist a wide torsion box.
    for (const [i, r] of stations.entries()) {
      const next = stations[i + 1], atRoot = r === roofOuter, nose = i === 0 && !cantilever;
      if (!nose) member([r,t,bottom(r)],[r,t,top(r)],atRoot ? cantilever ? 0.46 : 0.36 : 0.23,paint);
      if (t < 0) {
        if (!nose) member([r, -cross, top(r)], [r, cross, top(r)], 0.22, paint);
        member([r, -cross, bottom(r)], [r, cross, bottom(r)], 0.24, dark);
      }
      if (next == null) break;
      for (const h of [bottom, top]) member([r, t, h(r)], [next, t, h(next)], cantilever ? 0.46 : 0.31, paint,
        cantilever ? 0.55 : 0.38);
      if (!nose) member([r, t, i % 2 ? top(r) : bottom(r)], [next, t, i % 2 ? bottom(next) : top(next)], cantilever ? 0.31 : 0.23, paint);
      if (t < 0) member([r, -cross, top(r)], [next, cross, top(next)], 0.14, steel);
    }
    // The paired outboard legs carry vertical load into bogies on the two
    // grade rings. Leave the lift path open on the building side of this mast.
    for (const radius of cantilever ? [] : [tower - groundGauge / 2, tower + groundGauge / 2]) {
      const leg = (y) => towerLeg(radius, y);
      member([leg(foot), t, foot], [leg(head), t, head], 0.42, paint, 0.48);
      for (let y = foot; y < head; y += 3.65) {
        const above = Math.min(head, y + 3.65);
        if (radius > tower) {
          if (t > 0) member([leg(y), -cross, y], [leg(above), cross, above], 0.20, paint);
          member([leg(y), t, y], [innerLeg(above), t, above], 0.21, paint);
          member([leg(y), t, y], [innerLeg(y), t, y], 0.23, paint);
        }
      }
      bogie(radius, t, groundRail, 0.54);
    }
    if (!cantilever) block(tower, t, head - 0.12, 0.63, bottom(tower) - head + 0.16, 0.66, paint, true);
    for (const side of ['inner','outer']) {
      const radius = side==='inner' ? roofInner : roofOuter, level = craneRoofTrackLevel(crane,side);
      bogie(radius,t,level,cantilever && side==='outer' ? 0.52 : 0.43);
      member([Math.sqrt(radius**2-t**2),t,level+0.39],[radius,t,bottom(radius)],cantilever ? 0.61 : 0.35,paint);
    }
  }
  if (cantilever) {
    mark('Crane_Cantilever_Restraints', 'Inboard ballast and hook rollers beneath the rail flange');
    const level = craneRoofTrackLevel(crane, 'inner'), ballastSeat = bottom(roofInner) + 0.23;
    for (const r of [roofInner + 0.16, roofInner + 0.98]) {
      const y = ballastSeat - 0.10;
      member([r, -cross, y], [r, cross, y], 0.28, dark, 0.22);
      for (const t of [-cross, cross]) member([r, t, bottom(r)], [r, t, y], 0.28, dark);
    }
    block(roofInner + 0.45, 0, ballastSeat, crane.width - 0.24, 1.38, 2.05, dark, true);
    for (const t of [-cross, cross]) {
      const r = Math.sqrt(roofInner ** 2 - t ** 2);
      // Keep the hanger outside the flange and bring the roller in below it.
      for (const side of [-1, 1]) {
        const hanger = Math.sqrt((roofInner + side * 0.80) ** 2 - t ** 2);
        block(hanger, t, level - 0.65, 0.65, 0.96, 0.20, paint, true);
        block(r + side * 0.62, t, level - 0.66, 0.28, 0.18, 0.34, dark);
      }
      block(r, t, level + 0.25, 0.68, 0.20, 1.86, paint, true);
    }
  }
  function bogie(radius, t, y, width) {
    block(Math.sqrt(radius ** 2 - t ** 2), t, y + 0.21, width + 0.33, 0.29, 0.52, paint);
    for (const offset of [-0.27, 0.27]) {
      const at = t + offset, r = Math.sqrt(radius ** 2 - at ** 2);
      const { block: wheel } = craneFrame(mesh, angle + Math.atan2(at, r));
      wheel(radius, 0, y, 0.28, 0.28, width, dark);
      wheel(radius + width * 0.45, 0, y - 0.052, 0.31, 0.315, 0.09, dark);
    }
  }
  if (crane.solar) {
    mark('Crane_Gantry_Photovoltaics', 'Panels seated above the traveling truss top chords');
    const { point } = craneFrame(mesh, angle);
    for (const r of gantrySolarStations(crane)) {
      const at = (distance, cross) => point(distance, cross, top(distance) + 0.10);
      for (const [left, right] of [[-1.66, -0.35], [0.35, 1.66]])
        drawPhotovoltaicPanel(mesh, [at(r,left), at(r,right), at(r+1.2,right), at(r+1.2,left)]);
      for (const s of [r + 0.08, r + 1.12]) member([s,-cross,top(s)+0.05], [s,cross,top(s)+0.05], 0.10, steel);
    }
  }
  drawCraneHoist(mesh, block, member, crane, pose, dark, steel, amber);

  if (pose.logistics) {
    mesh.craneLogistics = { logistics: pose.logistics, paint };
    drawModuleFloat(mesh, pose.float, pose.logistics.berth.cargoBearing,
      pose.logistics.berth.floatLevel - MODULE_FLOAT.freeboard, 'Crane_Module_Transfer_Float');
    const first = mesh.solid.length;
    drawCraneCassette(mesh, pose.cargoAngle, { ...pose, payloadStart: -MODULE.depth / 2 }, amber);
    for (let i = first; i < mesh.solid.length; i += 10) {
      mesh.solid[i] += pose.center[0];
      mesh.solid[i + 2] += pose.center[1];
    }
    drawTransferSwivel(mesh, crane, pose, steel);
  } else if (pose.slot) drawCraneCassette(mesh, angle, pose, amber);
  if (craneRideStage(pose.stage) && crane.runway !== 'elevated')
    drawCraneScenicCabin(mesh, crane, pose, paint, steel);
  mark('Crane_Motion_End');
  if (craneRideStage(pose.stage) && crane.runway === 'elevated') drawCraneCaterpillar(mesh, crane, angle, pose.boarding ?? 0);
}

function transferSwivelY(crane, pose) {
  const stowed = Math.min(pose.logistics.carry + MODULE.height + 1.35,
    craneBoomUnderside(crane, crane.liftCenter) - 1.72);
  return pose.cargoConnected ? pose.payloadY + MODULE.height + 0.55 : stowed;
}

function drawTransferSwivel(mesh, crane, pose, steel) {
  const { pickupOffset, jawHalfWidth, pinHeight } = craneCassetteRig(), r = pose.payloadStart + MODULE.depth / 2,
    pivot = siteLine([0, 0], pose.angle)(r), active = pose.cargoConnected,
    y = transferSwivelY(crane, pose),
    at = (station, offset, height) => {
      const [x, z] = siteLine(active ? pose.center : pivot, pose.cargoAngle, offset)(station);
      return [x, height, z];
    },
    length = active ? pickupOffset * 2 : 0.70,
    offset = active ? MODULE.width / 2 - 0.07 : 0.29,
    { member } = craneFrame(mesh, pose.angle), center = active ? r : crane.liftCenter;
  mesh.mark('Crane_Canal_Transfer_Swivel', 'Rotating spreader connects the float alignment to the radial dock guides');
  mesh.box(pivot[0], y + 0.04, pivot[1], 0.80, 0.37, 0.80, pose.angle, steel, true);
  for (const side of [-1,1]) {
    drawAssemblyMember(mesh, at(-length / 2, side * offset, y), at(length / 2, side * offset, y), 0.20, steel);
    drawAssemblyMember(mesh, at(side * length / 2, -offset, y), at(side * length / 2, offset, y), 0.20, steel);
    member([center - pickupOffset, side * jawHalfWidth, y + 0.33],
      [center + pickupOffset, side * jawHalfWidth, y + 0.33], 0.125, steel);
    member([center + side * pickupOffset, -jawHalfWidth, y + 0.33],
      [center + side * pickupOffset, jawHalfWidth, y + 0.33], 0.125, steel);
    for (const end of [-1,1]) drawAssemblyMember(mesh, at(end * length / 2, side * offset, y),
      at(end * length / 2, side * offset, active ? pose.payloadY + pinHeight : y - 0.24), 0.061, steel);
  }
}

function drawCraneScenicCabin(mesh, crane, pose, paint, steel) {
  const { block, point, member } = craneFrame(mesh, pose.angle), radial = crane.liftOuter - 1.85,
    top = craneBoomUnderside(crane, radial) - 0.42, deck = top - 2.82,
    halfBoom = crane.width / 2, hangers = [radial - 1.12, radial + 1.12],
    amber = rgb('#b89163'), glass = rgb('#8eaeb0');
  mesh.mark('Crane_Public_Ride_Cabin_Bearings', 'Transverse headers connect the cabin hangers to both lower chords');
  for (const r of hangers) {
    const y = craneBoomUnderside(crane, r);
    member([r, -halfBoom, y], [r, halfBoom, y], 0.26, paint);
    for (const t of [-1.06, 1.06]) member([r, t, deck], [r, t, y], 0.12, steel);
  }
  mesh.mark('Crane_Public_Ride_Cabin', 'Covered passenger ride carried below the outboard gantry');
  for (const r of [radial - 0.79, radial + 0.79]) block(r, 0, deck + 0.16, 1.80, 0.46, 0.46, paint);
  block(radial, 0, deck, 2.44, 0.20, 3.28, amber, true);
  block(radial, 0, deck + 2.16, 2.52, 0.20, 3.36, paint, true);
  for (const side of [-1.08, 1.08]) {
    const [a,b,c,d] = [point(radial - 1.46, side, deck + 0.33), point(radial + 1.46, side, deck + 0.33),
      point(radial + 1.46, side, deck + 1.99), point(radial - 1.46, side, deck + 1.99)];
    mesh.quad(a,b,c,d,glass,mesh.glass,0.40);
    mesh.line(a,b,steel);
  }
  for (const [i,end] of [-1.15,0,1.15].entries())
    drawFixedRideMarker(mesh,point(radial+end,0,deck+2.16),pose.angle,i,0.21);
}

function gantrySolarStations(crane) {
  if (!crane?.solar) return [];
  return Array.from({length:Math.max(0,Math.floor((crane.tower - crane.roofOuter - 3.4)/1.52))},
    (_,i) => crane.roofOuter + 1.8 + i*1.52);
}

function craneCaterpillarPose(crane, heading, boarding = 0) {
  return [-1, 1].flatMap(side => CATERPILLAR_COLOURS.slice(0, crane.boarding?.cars ?? 5).map((colour, i) => {
    const angle = mod(heading + side * (7.0 + i * 3.95) / crane.tower, TAU), wave = angle * 16, sway = angle * 11 + 0.35,
      clearance = crane.boarding ? clamp((angDist(angle, crane.boarding.angle) * crane.tower - 26) / 7, 0, 1) : 1,
      normalShift = 2.65 * Math.sin(sway) * clearance,
      normalLift = 2.10 + 1.08 * Math.sin(wave) + 0.16 * Math.sin(wave * 2 + 0.70),
      shift = normalShift * (1 - boarding) + 1.71 * boarding,
      lift = normalLift * (1 - boarding) + 0.65 * boarding;
    return { side, angle, colour, shift, lift, boarding,
      pitch: 0.18 * Math.cos(wave) * clearance * (1 - boarding),
      roll: -0.17 * Math.sin(sway) * clearance * (1 - boarding) };
  }));
}

function drawCraneCaterpillar(mesh, crane, heading, boarding = 0) {
  const { tower, groundRail: track, groundGauge } = crane, steel = rgb('#50635b'), dark = rgb('#394a43'),
    pale = rgb('#d5bd91'), bronze = rgb('#a78c61'), cars = craneCaterpillarPose(crane, heading, boarding),
    at = (angle, along) => craneFrame(mesh, angle).point(tower, along, track + 0.40);
  function wheel(point, radius, along, y, size, width, paint) {
    const rim = (side, i) => point(radius + width * side / 2,
      along + size * Math.cos(i * TAU / 10), y + size * Math.sin(i * TAU / 10));
    for (let i = 0; i < 10; i++) {
      mesh.quad(rim(-1,i),rim(1,i),rim(1,i+1),rim(-1,i+1),paint);
      mesh.tri(point(radius-width/2,along,y),rim(-1,i),rim(-1,i+1),paint);
      mesh.tri(point(radius+width/2,along,y),rim(1,i+1),rim(1,i),paint);
    }
  }
  mesh.mark('Crane_Caterpillar_Pusher', 'Passenger cars coupled on both sides of the gantry');
  for (const [i, car] of cars.entries()) {
    const previous = cars[i - 1], side = car.side;
    drawAssemblyMember(mesh, previous?.side === side ? at(previous.angle, side * 1.29) : at(heading, side * crane.width / 2),
      at(car.angle, -side * 1.29), 0.15, steel);
  }
  for (const [i, car] of cars.entries()) {
    const { angle, shift, lift, pitch, roll } = car, { block, point } = craneFrame(mesh, angle),
      frame = track + 0.48, height = track + lift;
    mesh.mark('Crane_Caterpillar_Bogies', `Car ${i + 1} · captured rail chassis`);
    block(tower, 0, track + 0.29, 2.72, 0.19, groundGauge + 0.54, steel);
    // Show the running wheel, axle and keepers as separate pieces so the moving load reads at the rail.
    for (const radius of [tower - groundGauge / 2, tower + groundGauge / 2]) for (const t of [-0.96, 0.96]) {
      const r = Math.sqrt(radius ** 2 - t ** 2);
      wheel(point,r,t,track+0.18,0.18,0.17,dark);
      wheel(point,r,t,track+0.18,0.061,0.32,bronze);
      for (const side of [-1,1]) {
        block(r+side*0.182,t,track-0.13,0.30,0.44,0.087,steel);
        wheel(point,r+side*0.117,t,track-0.11,0.046,0.11,dark);
      }
    }
    mesh.mark('Crane_Caterpillar_Linkages', `Car ${i + 1} · lift and cross-slide`);
    for (const side of [-1, 1]) {
      const t = side * 0.68, joint = point(tower + shift * 0.45, t, (frame + height) / 2);
      block(tower,t,frame-0.02,0.22,0.14,1.10,dark);
      for (const r of [-0.45, 0.45])
        drawAssemblyMember(mesh, point(tower + r, t, frame), joint, 0.15, steel);
      const pin = point(tower + shift, t, height + Math.sin(pitch) * t + 0.08),
        cylinderEnd = drawingMix(joint,pin,0.57);
      drawAssemblyMember(mesh, joint, cylinderEnd, 0.24, dark);
      drawAssemblyMember(mesh, cylinderEnd, pin, 0.13, bronze);
    }
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll),
      cabin = (u, y, t) => point(tower + shift + u * cr - (y * cp + t * sp) * sr,
        t * cp - y * sp, height + u * sr + (y * cp + t * sp) * cr),
      hull = [[-0.84,-1.40], [0.84,-1.40], [1.17,-0.92], [1.17,0.91], [0.80,1.48],
        [-0.80,1.48], [-1.17,0.91], [-1.17,-0.92]], shell = rgb(car.colour);
    mesh.mark('Crane_Caterpillar_Cars', `Car ${i + 1} · articulated cabin`);
    for (let k = 0; k < hull.length; k++) {
      const [u, t] = hull[k], [v, q] = hull[(k + 1) % hull.length];
      mesh.quad(cabin(u*0.89,0,t*0.90),cabin(v*0.89,0,q*0.90),cabin(v*0.94,0.24,q*0.95),cabin(u*0.94,0.24,t*0.95),steel);
      mesh.quad(cabin(u*0.94,0.24,t*0.95),cabin(v*0.94,0.24,q*0.95),cabin(v,0.51,q),cabin(u,0.51,t),shell);
      mesh.tri(cabin(0, 0.51, 0), cabin(u, 0.51, t), cabin(v, 0.51, q), pale);
    }
    for (const row of [-0.63, 0.56]) {
      mesh.quad(cabin(-0.93, 0.65, row - 0.44), cabin(0.93, 0.65, row - 0.44),
        cabin(0.93, 0.65, row + 0.03), cabin(-0.93, 0.65, row + 0.03), steel);
      mesh.quad(cabin(-0.93, 0.51, row - 0.43), cabin(-0.93, 1.20, row - 0.47),
        cabin(0.93, 1.20, row - 0.47), cabin(0.93, 0.51, row - 0.43), shell);
    }
    for (const side of [-1, 1]) {
      for (const t of [-0.99, 0.97])
        drawAssemblyMember(mesh, cabin(side * 1.09, 0.44, t), cabin(side * 1.09, 1.03, t), 0.055, dark);
      drawAssemblyMember(mesh, cabin(side * 1.09, 1.03, -0.99), cabin(side * 1.09, 1.03, 0.97), 0.06, dark);
      drawRideMarker(mesh,(u,v,h)=>cabin(side*0.98+v,0.99+h,0.08+u),i,0.20);
    }
    mesh.quad(cabin(-0.79, 0.77, 1.42), cabin(0.79, 0.77, 1.42), cabin(0.80, 0.50, 1.48), cabin(-0.80, 0.50, 1.48), shell);
    const step = 1.13 + 0.26 * boarding;
    mesh.quad(cabin(1.06, 0.503, -0.39), cabin(step, 0.503, -0.39),
      cabin(step, 0.503, 0.39), cabin(1.06, 0.503, 0.39), pale);
  }
  mesh.mark('Crane_Caterpillar_End');
}

function drawCraneHoist(mesh, block, member, crane, pose, dark, steel, amber) {
  const { jawHalfWidth } = craneCassetteRig(), stations = craneHoistStations(crane, pose);
  mesh.mark('Crane_Hoist_Rails', 'Continuous radial trolley rails below the boom');
  for (const t of [-crane.width / 2, crane.width / 2]) {
    const start = crane.dockTip - MODULE.depth * (pose.suspendedDock ? 0.55 : 0.43), end = crane.liftOuter - 1.6;
    member([start, t, craneBoomUnderside(crane, start) - 0.34],
      [end, t, craneBoomUnderside(crane, end) - 0.34], 0.21, dark, 0.38);
  }
  if (pose.exchange) return;
  mesh.mark('Crane_Hoist', 'Two traveling crossheads with independently reeling side hoists');
  for (const { radius: r, boomY: y } of stations) {
    const width = jawHalfWidth * 2 + 0.36;
    block(r, 0, y - 0.75, width, 0.34, 0.64, steel, true);
    for (const t of [-jawHalfWidth, jawHalfWidth]) {
      block(r, t, y - 0.40, 0.38, 0.43, 0.78, dark, true);
      block(r, t, y - 0.72, 0.43, 0.48, 0.55, amber, true);
    }
  }
  mesh.mark('Crane_Hoist_Lines', 'Four vertical hoist lines outside the cassette width');
  for (const { radius: r, boomY, pinY } of stations)
    for (const t of [-jawHalfWidth, jawHalfWidth])
      member([r, t, boomY - 0.69], [r, t, pinY + 0.14], 0.047, dark);
  mesh.mark('Crane_Lifting_Jaws', 'Independent side heads with retracting chassis pins');
  for (const { radius: r, pinY, engaged } of stations) {
    for (const side of [-1, 1]) {
      const t = side * jawHalfWidth;
      block(r, t, pinY - 0.10, 0.22, 0.27, 0.30, amber, true);
      if (engaged || pose.logistics) member([r, t, pinY],
        [r, engaged ? side * (MODULE.width / 2 - 0.07) : t + side * 0.065, pinY], 0.11, dark, 0.10);
    }
  }
}

function drawCraneLiftSockets(mesh, angle, [x, y, z]) {
  const { pickupOffset, pinHeight } = craneCassetteRig(), color = rgb('#394c48'),
    cos = Math.cos(angle), sin = Math.sin(angle);
  for (const d of [-pickupOffset, pickupOffset]) for (const side of [-1, 1]) {
    const t = side * (MODULE.width / 2 - 0.05);
    mesh.box(x + d * cos - t * sin, y + pinHeight - 0.07, z + d * sin + t * cos,
      0.12, 0.14, 0.28, angle, color, true);
  }
}

// The canal crane and airship handle the same cassette and four pickup sockets.
function drawModuleDeliveryCassette(mesh, angle, [x, y, z], roof, layer) {
  const shell = rgb('#d7c398'), glazing = rgb('#91aca8'), frame = rgb('#626e66'),
    block = (along, across, height, width, thickness, depth, color) => {
      const [u, v] = siteLine([x, z], angle, across)(along);
      mesh.box(u, height, v, width, thickness, depth, angle, color, true);
    };
  mesh.mark(layer, '18 m reference cassette');
  block(0, 0, y - MODULE_CASSETTE_DEPTH, MODULE.width, MODULE_CASSETTE_DEPTH, MODULE.depth, frame);
  block(0, 0, y, MODULE.width - 0.06, MODULE.height - 0.19, MODULE.depth - 0.08, shell);
  block(0, 0, y + MODULE.height - 0.19, MODULE.width - 0.03, 0.19, MODULE.depth, roof);
  for (const s of [-1, 1]) for (const offset of [-5.2, -1.7, 1.9, 5.5])
    block(offset, s * (MODULE.width / 2 - 0.02), y + 1.02, 0.025, 1.27, 1.55, glazing);
  drawCraneLiftSockets(mesh, angle, [x, y, z]);
}

function drawCraneCassette(mesh, angle, pose, amber) {
  const { block, point } = craneFrame(mesh, angle), r = pose.payloadStart + MODULE.depth / 2;
  drawModuleDeliveryCassette(mesh, angle, point(r, 0, pose.payloadY), amber, 'Crane_Demonstration_Module');
  if (pose.stage === 'pickup') {
    // The ground pickup uses removable crib rails on the service apron.
    for (const d of [-6.1, 6.1]) block(r + d, 0, 0.02, 4.94, 0.16, 0.48, rgb('#626e66'));
  }
}

const craneAnimation = { angle: 0, last: 0, paused: false, exchangeTime: 0, elapsed: 0, boarding: 0, dwell: 0 };

function craneTravelPreview() {
  return { craneStage: state.craneStage, craneBearing: craneDegrees(state.craneBearing * Math.PI / 180 + craneAnimation.angle) };
}

function craneDegrees(angle) {
  return mod(Math.round(angle * 180 / Math.PI), 360);
}

function showCranePosition(model, pose) {
  const crane = model.crane;
  $('craneBearingValue').value = craneDegrees(pose.angle) + '°';
  const above = pose.slot && model.slots.some((slot) => slot.f > pose.slot.f && slot.j === pose.slot.j && !slot.blocked && slot.p !== EMPTY);
  let message = pose.exchangeAction ?? (pose.blocked ? pose.reason ?? 'This level has no clear insertion lane.'
    : pose.logistics ? `${pose.action} · Level ${pose.slot.f + 1}, bay ${pose.slot.j + 1}`
      : pose.slot ? `Level ${pose.slot.f + 1} · Bay ${pose.slot.j + 1}${above ? ' · Occupied above' : ''}`
      : craneRideStage(pose.stage) ? (craneAnimation.paused ? 'Public gantry ride paused' :
        crane.runway === 'elevated' ? craneAnimation.dwell ? 'Caterpillar ride · Boarding' : 'Caterpillar ride · Cars on both sides' : 'Public gantry ride · Scenic cabin')
        : pose.stage === 'travel' ? 'Unloaded gantry travel' : 'Parked');
  if (crane.runway === 'moat') {
    const axis = crane.gateAngles.find((a) => barrierLift(crane, a, pose.angle) < Math.PI / 2);
    if (axis != null) {
      const lift = gateLift(crane, axis, pose.angle);
      message += lift === Math.PI / 2 ? ' · Drawbridge raised'
        : lift > 0 ? ' · Drawbridge between positions' : ' · Approach barriers active';
    }
  }
  const notice = $('craneStatus');
  if (notice.textContent !== message) notice.textContent = message;
}

function refreshCraneControls(model) {
  const current = model && craneLogisticsStage(state.craneStage) ? siteWorkspace.placedModel(model) : model,
    crane = current?.crane, control = $('craneStage'), floor = $('craneFloor'), park = $('parkCrane'),
    elevated = state.craneRunway === 'elevated';
  if (!control.options.length || Boolean(control.querySelector('option[value="caterpillar"]')) !== elevated)
    control.replaceChildren(...Object.entries(CRANE_STAGES).filter(([stage]) => stage !== 'caterpillar' || elevated)
      .map(([key, label]) => new Option(label, key)));
  $('craneRunway').value = state.craneRunway;
  control.value = state.craneStage;
  for (const id of ['craneStage', 'craneBearing', 'craneBearingDegrees', 'focusCrane']) $(id).disabled = !crane;
  const pose = crane && moduleCranePose(current, crane, state);
  park.hidden = !crane || !craneTravelStage(state.craneStage) && !pose?.logistics;
  park.textContent = pose?.logistics ? (craneAnimation.elapsed >= CRANE_TRANSFER_SECONDS ? 'Replay transfer' :
      craneAnimation.paused ? 'Resume transfer' : 'Pause transfer') : craneRideStage(state.craneStage) ? (craneAnimation.paused ? 'Resume ride' : 'Pause ride') : 'Park here';
  $('craneBearing').value = $('craneBearingDegrees').value = String(state.craneBearing);
  floor.max = String(model?.layers.length ?? 1);
  floor.value = String(clamp(state.craneFloor, 1, model?.layers.length ?? 1));
  floor.disabled = !crane || state.craneStage === 'parked' || craneTravelStage(state.craneStage);
  if (!crane) {
    $('craneBearingValue').value = '—';
    $('craneStatus').textContent = state.craneRunway === 'cantilever'
      ? 'The roof-only crane needs room for two rails and piers clear of the atrium, swing and approaches.'
      : 'Two roof runways need 1.8 m between rails and at least three clear pier locations.';
    return;
  }
  const exchange = state.craneStage === 'idle' && craneExchangePlan(siteWorkspace.designModel(model),'idle');
  if (exchange) {
    const frame = craneCycleFrame(craneCycleTimetable(exchange,crane,model),craneAnimation.exchangeTime);
    park.textContent = craneAnimation.paused ? 'Resume cycle' : 'Pause cycle';
    showCranePosition(model,{ ...pose, exchangeAction:frame.action, angle:frame.poses.gantry[3] });
  } else showCranePosition(model, pose);
}

function elevatedArrivalWidth(arrival, station) {
  const progress = clamp((station - arrival.mouth) / 3, 0, 1);
  return arrival.throat + (arrival.width - arrival.throat) * progress;
}

function drawElevatedArrivalCourt(mesh, arrival, heightAt, position = [0, 0], prefix = 'Entrance_Plaza', court = 'Outer') {
  const { angle, courtStart, end, width, courtWidth } = arrival,
    { point } = craneFrame(mesh, angle), lawn = rgb('#8b9c79'), stone = rgb('#b6afa0'), seat = rgb('#a97e58'),
    at = (r, t, offset) => {
      const [x, y, z] = point(r, t, heightAt(r) + offset);
      return [x + position[0], y, z + position[1]];
    },
    block = (r, t, offset, width, height, depth, material) => {
      const [x, y, z] = at(r, t, offset);
      mesh.box(x, y, z, width, height, depth, angle, material, true);
    };
  if (end - courtStart < 4.5) return;
  mesh.mark(`${prefix}_${court}_Court`, court === 'Outer' ? 'Gathering terraces beyond the gantry' : 'Planted seating between the gantry and lobby');
  for (const side of [-1, 1]) {
    const t = side * width / 2, edge = side * courtWidth / 2;
    const left = Math.min(t, edge), right = Math.max(t, edge);
    mesh.quad(at(courtStart, left, 0), at(courtStart, right, 0), at(end, right, 0), at(end, left, 0), stone);
    const middle = (courtStart + end) / 2;
    block(middle, side * (width / 2 + 2.1), 0.01, 2.45, 0.42, Math.min(4.2, (end - courtStart) / 3), stone);
    block(middle, side * (width / 2 + 2.1), 0.43, 2.15, 0.12, Math.min(3.9, (end - courtStart) / 3), lawn);
    for (const r of [courtStart + 1.9, end - 1.9]) {
      const offset = side * (width / 2 + 1.35);
      block(r, offset, 0.01, 0.38, 0.41, 2.65, stone);
      block(r, offset, 0.42, 0.72, 0.11, 2.9, seat);
    }
    for (const r of [courtStart + 0.3, end - 0.3])
      mesh.line(at(r, t, 0.026), at(r, edge, 0.026), lawn);
  }
}

function drawElevatedArrivals(mesh, model) {
  for (const [index, arrival] of (model.plaza?.arrivals ?? []).entries()) {
    const { angle, mouth, end } = arrival, start = model.R,
      prefix = index ? 'Opposite_Lobby_Plaza' : 'Entrance_Plaza',
      { point } = craneFrame(mesh, angle), threshold = buildStorey(model, 0).base,
      flat = 0.21, landing = Math.min(start + 9.5, mouth),
      heightAt = (radius) => flat + (threshold - flat) * clamp((landing - radius) / (landing - start), 0, 1),
      paving = rgb('#dcc29c'), border = rgb('#a88c68'), stations = [start, landing, mouth, mouth + 3, end];
    drawElevatedArrivalCourt(mesh, arrival, heightAt, undefined, prefix);
    drawElevatedArrivalCourt(mesh, { ...arrival, ...arrival.innerCourt }, heightAt, undefined, prefix, 'Inner');
    mesh.mark(`${prefix}_Elevated_Walk`, 'Continuous walk from the outer forecourt through the runway portal');
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1], b = stations[i];
      if (b - a < 0.01) continue;
      const halfA = elevatedArrivalWidth(arrival, a) / 2, halfB = elevatedArrivalWidth(arrival, b) / 2,
        vertex = (r, t) => point(r, t, heightAt(r) + 0.008);
      mesh.quad(vertex(a, -halfA), vertex(a, halfA), vertex(b, halfB), vertex(b, -halfB), paving);
      for (const side of [-1, 1]) mesh.line(vertex(a, side * halfA), vertex(b, side * halfB), border);
    }
  }
}

function refreshCraneView(model) {
  if (!$('massingPhase').hidden) upload(model);
  else {
    massingMeshDirty = true;
    document.dispatchEvent(new Event('poly-nation-crane-change'));
  }
}

function initCraneControls() {
  const select = $('craneStage');
  const runway = $('craneRunway');
  runway.replaceChildren(...Object.entries(CRANE_RUNWAYS).map(([key, label]) => new Option(label, key)));
  runway.onchange = () => {
    state.craneRunway = runway.value;
    if (state.craneRunway !== 'elevated' && state.craneStage === 'caterpillar') state.craneStage = 'travel';
    craneAnimation.angle = 0;
    craneAnimation.exchangeTime = craneAnimation.elapsed = craneAnimation.dwell = craneAnimation.boarding = 0;
    craneAnimation.last = 0;
    craneAnimation.paused = false;
    scheduleUpdate();
  };
  let frame = 0;
  const change = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    state.craneStage = select.value;
    state.craneFloor = clamp(Math.round($('craneFloor').valueAsNumber || 1), 1, model?.layers.length ?? 10);
    state.craneBearing = Number($('craneBearing').value);
    craneAnimation.angle = 0;
    craneAnimation.exchangeTime = craneAnimation.elapsed = craneAnimation.dwell = craneAnimation.boarding = 0;
    craneAnimation.last = 0;
    craneAnimation.paused = false;
    refreshCraneControls(model);
    if (model && !pending) refreshCraneView(model);
    queueSave();
  };
  for (const id of ['craneStage', 'craneFloor']) $(id).onchange = change;
  function setBearing(degrees) {
    if (!model?.crane) return;
    state.craneBearing = Number.isFinite(degrees) ? clamp(Math.round(degrees), 0, 359) : state.craneBearing;
    $('craneBearing').value = $('craneBearingDegrees').value = String(state.craneBearing);
    craneAnimation.angle = 0;
    craneAnimation.exchangeTime = craneAnimation.elapsed = craneAnimation.dwell = craneAnimation.boarding = 0;
    craneAnimation.last = 0;
    const current = craneLogisticsStage(state.craneStage) ? siteWorkspace.placedModel(model) : model,
      mesh = software ? softwareMesh : gpu?.mesh, pose = moduleCranePose(current, current.crane, state);
    showCranePosition(model, pose);
    if (!pending && !$('massingPhase').hidden && mesh?.craneMotion && !craneLogisticsStage(state.craneStage)) {
      moveCraneTo(mesh, pose.angle, software ? null : gl, gpu);
      draw();
    } else if (!pending && !frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!pending) refreshCraneView(model);
      });
    }
    queueSave();
  }
  $('craneBearing').oninput = (event) => setBearing(event.target.valueAsNumber);
  $('craneBearingDegrees').onchange = (event) => setBearing(event.target.valueAsNumber);
  $('parkCrane').onclick = () => {
    const requested = state.craneBearing * Math.PI / 180 + craneAnimation.angle;
    if (craneLogisticsStage(state.craneStage)) {
      if (craneAnimation.elapsed >= CRANE_TRANSFER_SECONDS) {
        craneAnimation.elapsed = 0;
        craneAnimation.paused = false;
      } else craneAnimation.paused = !craneAnimation.paused;
      craneAnimation.last = 0;
      refreshCraneControls(model);
      queueSave();
      return;
    }
    if (craneRideStage(state.craneStage)) {
      craneAnimation.paused = !craneAnimation.paused;
      craneAnimation.last = 0;
      refreshCraneControls(model);
      queueSave();
      return;
    }
    $('craneBearing').value = String(craneDegrees(requested));
    select.value = 'parked';
    change();
  };
  $('focusCrane').onclick = () => {
    if (state.inspect || !state.showRoofDeck) {
      state.inspect = 0;
      state.showRoofDeck = true;
      syncControls();
      massingMeshDirty = true;
    }
    // This camera belongs to Massing. Open its view before fitting the crane.
    if ($('massingPhase').hidden) $('openMassing').click();
    if (pending) update();
    else if (massingMeshDirty) upload(model);
    const current = software ? softwareMesh : gpu?.mesh, crane = model?.crane;
    if (!current || !crane) return;
    const design = craneLogisticsStage(state.craneStage) ? siteWorkspace.placedModel(model) : model,
      pose = moduleCranePose(design, design.crane, state),
      angle = pose.angle + (craneTravelStage(pose.stage) ? craneAnimation.angle : 0),
      { point } = craneFrame(current, angle), aspect = canvas.clientWidth / canvas.clientHeight,
      pivot = modelViewPivot(current), corners = [], ride = craneRideStage(pose.stage) && crane.runway === 'elevated';
    // A side-on oblique reads the lift column and insertion direction in one view.
    camera.az = angle + 0.96;
    camera.el = 0.34;
    const { right, up } = orbitBasis(camera);
    for (const radius of [ride ? crane.tower - 6 : crane.roofInner - 2, crane.tower + (ride ? 6 : 3)])
      for (const t of [ride ? -26 : -4, ride ? 26 : 4]) for (const y of [0,ride ? crane.groundRail+12 : craneBoomCrown(crane)+0.7])
        corners.push(sub(point(radius, t, y), pivot));
    const x = corners.map((p) => dot(p, right)), y = corners.map((p) => dot(p, up)),
      half = Math.max((Math.max(...x) - Math.min(...x)) / aspect, Math.max(...y) - Math.min(...y)) * 0.59;
    camera.panX = (Math.max(...x) + Math.min(...x)) / 2;
    camera.pan = (Math.max(...y) + Math.min(...y)) / 2;
    camera.zoom = half / baseViewHalf(current, camera, aspect);
    draw();
    queueSave();
  };
}

// Record the traveling geometry's spans within the mesh buffers so animation
// can update them in place while the rails and permanent building stay fixed.
function prepareCraneMotion(mesh, crane = model?.crane) {
  if (prepareCraneExchange(mesh)) return;
  if (!(state.craneStage === 'parked' || craneTravelStage(state.craneStage) || mesh.craneLogistics) || !crane) return;
  const start = mesh.groups.find((g) => g.layer === 'Crane_Traveling_Gantry'),
    end = mesh.groups.find((g) => g.layer === 'Crane_Motion_End');
  if (!start || !end) return;
  mesh.craneMotion = ['solid', 'lines', 'glass'].map((kind) => ({ kind, start: start[kind],
    source: mesh[kind].slice(start[kind], end[kind]) }));
  mesh.cranePlan = crane;
  mesh.craneBaseBearing = state.craneBearing * Math.PI / 180;
  const train = mesh.groups.find(({ layer }) => layer === 'Crane_Caterpillar_Pusher');
  if (train) mesh.craneCaterpillar = { crane, start: train.solid };
  if (crane.runway === 'moat') {
    mesh.craneGateMotion = crane.gateAngles.map((axis, i) => {
      const capture = (layer) => {
        const index = mesh.groups.findIndex((group) => group.layer === `${layer}_${i + 1}`);
        return captureCraneRanges(mesh, mesh.groups[index], mesh.groups[index + 1]);
      };
      const range = (side) => {
        const index = mesh.groups.findIndex((group) => group.layer === `Crane_Moat_Barrier_${i + 1}_${side}`);
        return { side, mesh: captureCraneRanges(mesh, mesh.groups[index], mesh.groups[index + 1]) };
      };
      return { axis, ranges: capture('Crane_Drawbridge'), barriers: [-1, 1].map(range) };
    });
  }
  if (!mesh.craneLogistics) moveCraneTo(mesh, mesh.craneBaseBearing + (craneTravelStage(state.craneStage) ? craneAnimation.angle : 0));
}

function animateCraneMotion(mesh, dt, gl, renderer) {
  if (mesh.craneExchange) {
    if (!mesh.craneExchange.hold?.()) craneAnimation.exchangeTime += dt;
    const frame = paintCraneExchange(mesh, craneAnimation.exchangeTime, gl, renderer);
    if ($('moduleCraneControls')?.open) showCranePosition(model, {
      angle: frame.poses.gantry[3], stage: 'idle', exchangeAction: frame.action
    });
    return;
  }
  if (mesh.craneLogistics) {
    const { logistics, paint } = mesh.craneLogistics;
    craneAnimation.elapsed = Math.min(CRANE_TRANSFER_SECONDS, craneAnimation.elapsed + dt);
    const pose = craneBerthPose(mesh.cranePlan, logistics, craneAnimation.elapsed), updated = meshBuilder();
    drawCraneGantry(updated, mesh.cranePlan, pose, paint);
    for (const { kind, start, source } of mesh.craneMotion) {
      const vertices = updated[kind];
      if (vertices.length !== source.length) continue;
      if (mesh.motionPlacement) placeMotionVertices(vertices, 0, vertices.length, mesh.motionPlacement);
      for (let i = 0; i < vertices.length; i++) mesh[kind][start + i] = vertices[i];
      if (gl && renderer && vertices.length) {
        gl.bindBuffer(gl.ARRAY_BUFFER, renderer.buffers[kind]);
        gl.bufferSubData(gl.ARRAY_BUFFER, start * 4, new Float32Array(vertices));
      }
    }
    moveAnimatedMoatGates(mesh, pose.angle, gl, renderer);
    showCranePosition(model, pose);
    if (craneAnimation.elapsed >= CRANE_TRANSFER_SECONDS) {
      craneAnimation.paused = true;
      refreshCraneControls(model);
    }
    return;
  }
  const period = state.craneStage === 'idle' ? 82 : 58, advance = dt * TAU / period,
    start = state.craneBearing * Math.PI / 180,
    station = craneRideStage(state.craneStage) ? mesh.cranePlan.boarding : null;
  // Pause at the fitted boarding station and bring the cars toward its deck
  // during the dwell, then return them to their travel motion before departure.
  if (station) {
    const distance = mod(station.angle - (start + craneAnimation.angle), TAU);
    if (craneAnimation.dwell > 0) {
      craneAnimation.dwell = Math.max(0, craneAnimation.dwell - dt);
      if (!craneAnimation.dwell) craneAnimation.angle = mod(craneAnimation.angle + advance, TAU);
    } else if (distance <= advance || distance > TAU - 1e-7) {
      craneAnimation.angle = mod(station.angle - start, TAU);
      craneAnimation.dwell = 8.5;
    } else craneAnimation.angle = mod(craneAnimation.angle + advance, TAU);
    craneAnimation.boarding = clamp(Math.min(craneAnimation.dwell, 8.5 - craneAnimation.dwell) / 1.0, 0, 1);
  } else {
    craneAnimation.dwell = craneAnimation.boarding = 0;
    craneAnimation.angle = mod(craneAnimation.angle + advance, TAU);
  }
  const angle = start + craneAnimation.angle;
  moveCraneTo(mesh, angle, gl, renderer);
  if ($('moduleCraneControls').open) showCranePosition(model, { angle, stage: state.craneStage });
}

function moveCraneTo(mesh, angle, gl, renderer) {
  const turn = angle - mesh.craneBaseBearing, c = Math.cos(turn), s = Math.sin(turn);
  moveAnimatedMoatGates(mesh, angle, gl, renderer);
  for (const { kind, start, source } of mesh.craneMotion) {
    const target = mesh[kind], [x, z] = mesh.motionPlacement?.position ?? [0, 0];
    for (let i = 0; i < source.length; i += 10) {
      const u = source[i] - x, v = source[i + 2] - z;
      target[start + i] = u * c - v * s + x;
      target[start + i + 2] = u * s + v * c + z;
      target[start + i + 3] = source[i + 3] * c - source[i + 5] * s;
      target[start + i + 5] = source[i + 3] * s + source[i + 5] * c;
    }
    if (gl && renderer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, renderer.buffers[kind]);
      gl.bufferSubData(gl.ARRAY_BUFFER, start * 4, new Float32Array(target.slice(start, start + source.length)));
    }
  }
  if (mesh.craneCaterpillar) {
    const { crane, start } = mesh.craneCaterpillar, train = meshBuilder();
    drawCraneCaterpillar(train, crane, angle, craneAnimation.boarding);
    if (mesh.motionPlacement) placeMotionVertices(train.solid, 0, train.solid.length, mesh.motionPlacement);
    for (let i = 0; i < train.solid.length; i++) mesh.solid[start + i] = train.solid[i];
    if (gl && renderer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, renderer.buffers.solid);
      gl.bufferSubData(gl.ARRAY_BUFFER, start * 4, new Float32Array(train.solid));
    }
  }
}

// The elevated pair carries both bogie lines on continuous steel girders.
// Discrete columns leave openings between the grade footings for the approach.
function drawElevatedCraneRunway(mesh, crane, paint, cutY) {
  const { sector, mark } = mesh, { tower, groundGauge, groundRail } = crane,
    dark = rgb('#3c5854'), concrete = rgb('#b4b8ac'), gauge = groundGauge / 2,
    soffit = groundRail - CRANE_ELEVATED_GIRDER_DEPTH;
  mark('Crane_Elevated_Runway_Columns', 'Spaced pier pairs and independent footings');
  const count = Math.ceil(TAU * tower / 12);
  for (const angle of elevatedRunwaySupports(crane)) {
    const { block } = craneFrame(mesh, angle);
    for (const radius of [tower - gauge, tower + gauge]) {
      block(radius, 0, -0.07, 1.32, 0.31, 1.21, concrete);
      block(radius, 0, 0.24, 0.64, Math.max(0, Math.min(soffit, cutY) - 0.24), 0.62, paint, true);
    }
  }
  if (cutY < soffit) return;
  mark('Crane_Elevated_Runway', 'Twin ring girders with clear crossings below');
  for (const radius of [tower - gauge, tower + gauge]) {
    sector(radius - 0.34, radius + 0.34, 0, TAU, soffit, 0.22, dark);
    sector(radius - 0.22, radius + 0.22, 0, TAU, soffit + 0.22, 0.84, paint);
    sector(radius - 0.38, radius + 0.38, 0, TAU, groundRail - 0.22, 0.16, paint);
    sector(radius - 0.097, radius + 0.097, 0, TAU, groundRail - 0.07, 0.07, dark);
  }
  for (let i = 0; i < count * 2; i++) {
    const angle = (i + 0.5) * TAU / (count * 2), { block, member } = craneFrame(mesh, angle);
    block(tower, 0, soffit + 0.23, 0.33, 0.61, groundGauge, paint);
    if (i % 2 === 0) member([tower - gauge, 0, soffit + 0.63], [tower + gauge, 1.9, soffit + 0.63], 0.19, dark);
  }
}

function drawCraneGround(mesh, extent, ground, height, crane) {
  const moat = craneMoatBounds(crane);
  if (!moat) {
    mesh.quad([-extent, height, -extent], [-extent, height, extent], [extent, height, extent], [extent, height, -extent], ground);
    return;
  }
  for (const [r, R] of [[0, moat.inner], [moat.outer, extent * Math.SQRT2]]) {
    for (let i = 0; i < MOAT_SEGMENTS; i++) {
      const a = i * TAU / MOAT_SEGMENTS, b = (i + 1) * TAU / MOAT_SEGMENTS, pt = (radius, az) => mesh.ringPoint(radius, az, height);
      if (!r) mesh.tri(pt(0, a), pt(R, b), pt(R, a), ground);
      else mesh.quad(pt(r, a), pt(r, b), pt(R, b), pt(R, a), ground);
    }
  }
}

function craneMoatBounds(crane) {
  return crane?.runway === 'moat' ? { inner: crane.tower - crane.moatHalf, outer: crane.tower + crane.moatHalf } : null;
}

function drawCraneMoat(mesh, model, crane, paint, angle, animate) {
  const { tower, groundRail, groundGauge, gateAngles } = crane,
    { sector, mark, box } = mesh, { inner, outer } = craneMoatBounds(crane),
    bank = rgb('#b2b6a6'), wet = rgb('#79a8b0'), steel = rgb('#516763'), wood = rgb('#c2ac89'),
    waterLevel = MOAT_WATER_LEVEL, beamBase = groundRail - 0.32, basinTop = waterLevel - MOAT_BED_DEPTH + 0.24,
    walkway = MOAT_BRIDGE_WIDTH, deckWidth = walkway + 0.32;
  mark('Crane_Moat', 'Basin and retaining banks');
  sector(inner, outer, 0, TAU, waterLevel - MOAT_BED_DEPTH, 0.24, bank);
  for (const radius of [inner + 0.20, outer - 0.20])
    sector(radius - 0.24, radius + 0.24, 0, TAU, -1.2, 1.40, bank);
  mark('Crane_Moat_Water', 'Continuous water below the runway');
  sector(inner + 0.40, outer - 0.40, 0, TAU, waterLevel - 0.025, 0.025, wet);
  mark('Crane_Moat_Runway', 'Raised rail beams');
  const piers = Math.ceil(TAU * tower / 4.8);
  const rails = [tower - groundGauge / 2, tower + groundGauge / 2];
  for (const radius of rails) {
    sector(radius - 0.21, radius + 0.21, 0, TAU, beamBase, groundRail - 0.10 - beamBase, paint);
    sector(radius - 0.10, radius + 0.10, 0, TAU, groundRail - 0.10, 0.10, steel);
  }
  mark('Crane_Moat_Runway_Piers', 'Discrete piers beneath the moat rail beams');
  for (const radius of rails) {
    for (let i = 0; i < piers; i++) {
      const theta = (i + 0.5) * TAU / piers, [x, , z] = mesh.ringPoint(radius, theta, basinTop);
      box(x, basinTop, z, 0.48, beamBase - basinTop, 0.44, theta, bank);
    }
  }
  mark('Crane_Moat_Guards', 'Bank guards with openings at the drawbridges');
  for (const radius of [inner - 0.10, outer + 0.10])
    for (const [a, b] of openArcs(gateAngles.map((axis) => [axis, Math.asin((deckWidth / 2 + 0.20) / radius)]))) {
      const count = Math.ceil((b - a) * radius / 3.1),
        stations = Array.from({ length:count+1 }, (_,i)=>a+(b-a)*i/count);
      for (const angle of stations) {
        const [x,y,z] = mesh.ringPoint(radius,angle,0.16);
        box(x,y,z,0.068,1.06,0.07,angle,steel);
      }
      for (const height of [0.61,1.21])
        drawHandrailRun(mesh,stations.map(angle=>mesh.ringPoint(radius,angle,height)),steel,0.047,height===1.21);
    }

  for (const [i, axis] of gateAngles.entries()) {
    const { block, member } = craneFrame(mesh, axis), from = Math.min(inner - 2.12, model.plaza.outer - 0.75),
      leaf = outer - inner + 0.12, mid = inner + leaf / 2, girderLines = [-4.33, -1.44, 1.44, 4.33],
      approach = [inner - 1.64, outer + 1.10], pin = MOAT_HINGE_HEIGHT;
    mark('Crane_Moat_Crossings', 'Lobby walks, reinforced bascule pocket and end bearings');
    block((from + inner) / 2, 0, 0.17, walkway, 0.14, inner - from, wood, true);
    block(outer + 1.24, 0, 0.17, walkway, 0.14, 2.40, wood, true);
    block(inner - 0.46, 0, -1.45, deckWidth + 0.56, 1.60, 0.78, bank, true);
    block(outer - 0.03, 0, -1.45, deckWidth + 0.56, 1.42, 0.76, bank, true);
    for (const t of girderLines) {
      block(inner - 0.10, t, -0.04, 0.58, 0.37, 0.42, steel, true);
      block(outer - 0.06, t, -0.10, 0.48, 0.14, 0.37, steel, true);
    }
    member([inner, -deckWidth / 2 - 0.21, pin], [inner, deckWidth / 2 + 0.21, pin], 0.17, steel);
    for (const side of [-1, 1])
      block(inner - 0.23, side * (deckWidth / 2 + 0.16), -0.01, 0.43, 0.64, 0.68, steel, true);
    for (const r of approach) for (const side of [-1, 1])
      block(r, side * MOAT_BARRIER_POST, 0.18, 0.25, 0.84, 0.27, steel, true);
    for (const side of [-1, 1]) {
      const start = { solid: mesh.solid.length, lines: mesh.lines.length };
      mark(`Crane_Moat_Barrier_${i + 1}_${side}`, 'Paired pedestrian barriers close before the leaf rises');
      for (const r of approach) {
        const t = side * (MOAT_BARRIER_POST + 0.045) / 2;
        block(r, t, MOAT_BARRIER_HEIGHT - 0.059, MOAT_BARRIER_POST - 0.045, 0.118, 0.088, rgb('#bc8b5f'), true);
        for (const band of [1.1, 2.6, 4.1])
          block(r, side * band, MOAT_BARRIER_HEIGHT + 0.032, 0.19, 0.034, 0.093, steel);
      }
      mark('Crane_Moat_Barrier_Stop');
      if (!animate) rotateMoatGate(mesh, axis - side * Math.PI / 2, -MOAT_BARRIER_POST, barrierLift(crane, axis, angle),
        captureCraneRanges(mesh, start, mesh.groups.at(-1)), null, null, MOAT_BARRIER_HEIGHT);
    }
    const start = { solid: mesh.solid.length, lines: mesh.lines.length };
    mark(`Crane_Drawbridge_${i + 1}`, '10 m clear single-leaf bascule drawbridge');
    block(mid, 0, 0.20, deckWidth, 0.11, leaf, wood, true);
    for (const t of girderLines) {
      // A shallow welded box clears the rail heads when the leaf is seated.
      block(mid, t, -0.10, 0.24, 0.32, leaf - 0.10, paint);
      block(mid, t, -0.12, 0.38, 0.065, leaf - 0.14, steel);
      block(inner - 0.80, t, -0.11, 0.34, 0.29, 1.58, paint);
      block(inner - 1.55, t, -0.42, 0.91, 0.57, 0.74, steel, true);
    }
    for (let r = inner + 0.19; r < outer; r += 1.35)
      block(r, 0, -0.075, deckWidth - 0.34, 0.26, 0.18, paint);
    for (const t of [-1, 1].map((side) => side * (walkway / 2 + 0.055))) {
      block(mid, t, 1.31, 0.11, 0.082, leaf, steel);
      for (let r = inner + 0.13; r < outer; r += 1.48) block(r, t, 0.31, 0.072, 1.00, 0.070, steel);
      for (const y of [0.63, 0.96]) member([inner, t, y], [inner + leaf, t, y], 0.029, steel);
    }
    mark('Crane_Drawbridge_Stop');
    if (!animate)
      rotateMoatGate(mesh, axis, inner, gateLift(crane, axis, angle),
        captureCraneRanges(mesh, start, mesh.groups.at(-1)), null, null, pin);
  }
}

function moatLiftFullyOpenAt(crane) {
  return MOAT_BRIDGE_WIDTH / 2 + crane.width / 2 + 2.4;
}

// The modeled approach barrier closes ahead of the rising bridge and reopens
// after the gantry passes and the leaf returns to its seat.
function gateLift(crane, axis, angle) {
  const distance = angDist(axis, angle) * (crane.tower - crane.moatHalf),
    t = clamp((moatLiftFullyOpenAt(crane) + 12 - distance) / 12, 0, 1);
  return (Math.PI / 2) * t * t * (3 - 2 * t);
}

function barrierLift(crane, axis, angle) {
  const distance = angDist(axis, angle) * (crane.tower - crane.moatHalf),
    t = clamp((distance - moatLiftFullyOpenAt(crane) - 14) / 8, 0, 1);
  return (Math.PI / 2) * t * t * (3 - 2 * t);
}

function captureCraneRanges(mesh, start, end) {
  if (!start || !end) return [];
  return ['solid', 'lines'].map(kind => {
    const source = mesh[kind].slice(start[kind], end[kind]);
    if (mesh.motionPlacement) placeMotionVertices(source, 0, source.length, mesh.motionPlacement, true);
    return { kind, start: start[kind], source };
  });
}

function rotateMoatGate(mesh, axis, hinge, rise, ranges, gl = null, renderer = null, y = 0.19) {
  const c = Math.cos(axis), s = Math.sin(axis), u = Math.cos(rise), v = Math.sin(rise);
  for (const { kind, start, source } of ranges) {
    const target = mesh[kind];
    for (let i = 0; i < source.length; i += 10) {
      const radial = source[i] * c + source[i + 2] * s - hinge,
        height = source[i + 1] - y, dr = radial * (u - 1) - height * v,
        nr = source[i + 3] * c + source[i + 5] * s, ny = source[i + 4], N = nr * (u - 1) - ny * v;
      target[start + i] = source[i] + dr * c;
      target[start + i + 1] = y + radial * v + height * u;
      target[start + i + 2] = source[i + 2] + dr * s;
      target[start + i + 3] = source[i + 3] + N * c;
      target[start + i + 4] = nr * v + ny * u;
      target[start + i + 5] = source[i + 5] + N * s;
    }
    if (mesh.motionPlacement) placeMotionVertices(target, start, source.length, mesh.motionPlacement);
    if (gl && renderer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, renderer.buffers[kind]);
      gl.bufferSubData(gl.ARRAY_BUFFER, start * 4, new Float32Array(target.slice(start, start + source.length)));
    }
  }
}

function moveAnimatedMoatGates(mesh, angle, gl = null, renderer = null) {
  if (!mesh.craneGateMotion) return;
  const crane = mesh.cranePlan;
  for (const gate of mesh.craneGateMotion) {
    const height = gateLift(crane, gate.axis, angle), barrier = barrierLift(crane, gate.axis, angle);
    if (gate.rise !== height) {
      rotateMoatGate(mesh, gate.axis, crane.tower - crane.moatHalf, height, gate.ranges, gl, renderer, MOAT_HINGE_HEIGHT);
      gate.rise = height;
    }
    if (gate.barrierAngle !== barrier) {
      for (const { side, mesh: parts } of gate.barriers)
        rotateMoatGate(mesh, gate.axis - side * Math.PI / 2, -MOAT_BARRIER_POST, barrier, parts, gl, renderer, MOAT_BARRIER_HEIGHT);
      gate.barrierAngle = barrier;
    }
  }
}

// Twin shallow guides align the cassette shoes with the receiving tray.
// The channel crowns stay at the existing underside datum of the cassette.
function drawDockInsertionGuides(mesh, model, slot, base) {
  const { block } = craneFrame(mesh, slot.angle),
    foot = model.R + BUILD_SECTION.dockGap, tip = foot + MODULE.depth,
    underside = base - MODULE_CASSETTE_DEPTH, steel = rgb('#566c62'), keys = rgb('#ab8c66');
  mesh.mark(`Crane_Dock_Guides_L${slot.f + 1}`, `Dock ${slot.j + 1} · receiving guides`);
  for (const t of [-1.74, 1.74]) {
    block((foot + tip) / 2, t, underside - 0.18, 0.20, 0.10, MODULE.depth, steel);
    for (const inset of [0.25, 2.05, 4.3, 6.55, 8.8, 11.05, 13.3, 15.55, 17.5])
      block(tip - inset, t, underside - 0.083, 0.26, 0.083, 0.18, keys);
    block(tip - 0.20, t, underside - 0.18, 0.51, 0.10, 0.40, steel, true);
  }
}
