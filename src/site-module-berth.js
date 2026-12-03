'use strict';

// The transport float is wider than the cassette to leave clearance beside the hull.
const MODULE_FLOAT = { width: 5.9, length: 20.3, freeboard: 0.48, draft: 0.58 };

function siteModuleBerth(model, plan, preferred, context, canalDepth) {
  const { crane, water, position, angle: bearing, foundation } = plan;
  if (!crane || !plan.surface?.proposed?.length || canalDepth < MODULE_FLOAT.draft + 0.32) return null;
  // Fit the float at the gantry's pickup radius so the same berth can serve arrivals and departures.
  const reach = crane.liftCenter, target = preferred ?? [position[0] + reach, position[1] - 6],
    deck = water.level + MODULE_FLOAT.freeboard, step = 2 * Math.PI / 144,
    targetAngle = Math.atan2(target[1] - position[1], target[0] - position[0]),
    widest = Math.max(MODULE_FLOAT.width, craneCassetteRig().jawHalfWidth * 2 + 0.34),
    angles = Array.from({ length: 144 }, (_, i) => targetAngle + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * step);
  function floats(p, heading) {
    const samples = [-0.50, -0.22, 0, 0.22, 0.50];
    if (!samples.every(u => [-0.50, 0, 0.50].every(v =>
      water.overlaps(siteLine(p, heading, v * widest)(u * MODULE_FLOAT.length))))) return false;
    const hull = siteFootprintAt(p, widest + 0.28, MODULE_FLOAT.length + 0.45, heading);
    return !context?.(hull, water.level - MODULE_FLOAT.draft, deck + MODULE.height + 0.16, false);
  }
  const canal = siteFoundationWater({ proposed: plan.surface.proposed }, position, reach + 120);
  const headings = [0, 0.26, -0.26, 0.52, -0.52, 0.79, -0.79, 1.05, -1.05, 1.32, -1.32, Math.PI / 2];
  for (const angle of angles) for (const station of [reach, reach - 1.10, reach + 1.10]) {
    const point = siteLine(position, angle)(station);
    if (preferred && Math.hypot(...sub(point, target)) > 46 || !canal.overlaps(point)) continue;
    for (const yaw of headings) {
      const heading = angle + yaw;
      const liftShaft = siteFootprintAt(point, widest + 0.58, MODULE_FLOAT.length + 0.75, heading),
        liftTop = foundation + craneBoomUnderside(crane, station) - 0.72;
      if (!floats(point, heading) || context?.(liftShaft, deck, liftTop, false)) continue;
      // Check a length of the canal approach with the float in motion, as well as the pickup position.
      let launch = null;
      for (const length of [30, 21, 14, 8, 4.5]) {
        for (const turn of [0, Math.PI, -0.30, 0.30, Math.PI - 0.30, Math.PI + 0.30]) {
          const route = siteLine(point, heading + turn), count = Math.ceil(length / 1.8);
          if (Array.from({ length: count }, (_, i) => route(length * (i + 1) / count)).every(p => floats(p, heading))) {
            launch = route(length);
            break;
          }
        }
        if (launch) break;
      }
      if (!launch) continue;
      const c = Math.cos(bearing), s = Math.sin(bearing),
        local = ([x, z]) => [(x - position[0]) * c + (z - position[1]) * s, (z - position[1]) * c - (x - position[0]) * s];
      // Keep the suspended load above mapped bridge and building envelopes during the swing.
      let obstacle = -Infinity;
      if (context) for (let i = 0; i < 52; i++) {
        const a = i * TAU / 52, p = siteLine(position, a)(reach);
        obstacle = Math.max(obstacle, context.highest(siteFootprintAt(p, widest + 0.85, MODULE_FLOAT.length, a)));
      }
      return { point, launch, angle, heading, yaw, localPoint: local(point), localLaunch: local(launch),
        bearing: mod(angle - bearing, TAU), cargoBearing: mod(heading - bearing, TAU), deck,
        floatLevel: deck - foundation, reach: station, carryFloor: obstacle + 0.70 - foundation };
    }
  }
  return null;
}

function drawModuleFloat(mesh, center, angle, waterline, layer = 'Site_Module_Transfer_Float') {
  const hull = rgb('#596b68'), tread = rgb('#a79b7f'), steel = rgb('#6e7567'), buffer = rgb('#c89a64'),
    deck = waterline + MODULE_FLOAT.freeboard,
    at = (u, v, y) => {
      const [x, z] = siteLine(center, angle, v)(u);
      return [x, y, z];
    },
    outline = [[-10.15,-1.75],[-8.90,-2.95],[8.90,-2.95],[10.15,-1.75],
      [10.15,1.75],[8.90,2.95],[-8.90,2.95],[-10.15,1.75]];
  mesh.mark(layer, 'Shallow transfer pontoon with rail cribs and fenders');
  for (const [i, a] of outline.entries()) {
    const b = outline[(i + 1) % outline.length];
    mesh.quad(at(...a, deck), at(...b, deck), at(b[0] * 0.98, b[1] * 0.90, waterline - MODULE_FLOAT.draft),
      at(a[0] * 0.98, a[1] * 0.90, waterline - MODULE_FLOAT.draft), hull);
    mesh.tri(at(0,0,deck), at(...b,deck), at(...a,deck), tread);
  }
  for (const side of [-1,1]) {
    drawAssemblyMember(mesh, at(-8.75, side * 1.70, deck + 0.06), at(8.75, side * 1.70, deck + 0.06), 0.13, steel);
    for (const u of [-7.8, 0, 7.8]) drawAssemblyMember(mesh,
      at(u, side * 2.92, deck - 0.12), at(u, side * 3.02, deck + 0.24), 0.21, buffer);
  }
}

function drawSiteModuleBerth(mesh, plan, winter, showFloat = true) {
  const berth = plan.moduleBerth;
  if (!berth) return;
  const paint = rgb('#aa8b5b'), steel = rgb('#69746a'), low = plan.water.level;
  mesh.mark('Site_Module_Transfer_Moorings', 'Canal module loading and unloading point beneath the gantry');
  for (const side of [-1,1]) {
    const [x, z] = siteLine(berth.point, berth.heading, side * 3.4)(-7.4);
    if (!plan.water.overlaps([x,z], 0.28)) continue;
    mesh.box(x, low - 0.18, z, 0.45, 0.56, 0.45, berth.angle, steel);
    mesh.box(x, low + 0.38, z, 0.53, 0.16, 0.53, berth.angle, paint);
  }
  if (showFloat && !winter && !craneLogisticsStage(state.craneStage)) drawModuleFloat(mesh, berth.point, berth.heading, low);
}
