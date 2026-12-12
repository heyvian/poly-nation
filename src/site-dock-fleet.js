'use strict';

// Public docks change use with the canal. These dimensions bound each parked model and its gear.
const SITE_DOCK_FLEETS = {
  summer: [
    { kind: 'electric', label: 'Electric launch', width: 1.38, length: 3.64, height: 0.96, color: '#597e79' },
    { kind: 'rowboat', label: 'Rowboat', width: 0.96, length: 2.75, height: 0.32, color: '#ad755d' },
    { kind: 'kayak', label: 'Kayak', width: 0.52, length: 2.94, height: 0.30, color: '#5d8a9d' },
    { kind: 'canoe', label: 'Canoe', width: 0.84, length: 3.80, height: 0.30, color: '#c89555' }
  ],
  winter: [
    { kind: 'sled', label: 'Timber runner sled', width: 0.72, length: 1.76, height: 0.34, color: '#ac704f' },
    { kind: 'iceBike', label: 'Ice bicycle', width: 0.72, length: 1.96, height: 1.24, color: '#558681' },
    { kind: 'snowmobile', label: 'Electric snowmobile', width: 1.18, length: 2.78, height: 1.20, color: '#b68551' }
  ]
};
// Hold the bank-side pontoon clear of quay coping and the irregular shore.
const SITE_DOCK_FLOAT_SETBACK = 1.23;

// Check the full length of a berth against the fitted edge, including the inboard and outboard sides.
function siteDockWaterRoom(at, wet, along, across, length, width) {
  const divisions = Math.max(1, Math.ceil(length / 0.6));
  for (let i = 0; i <= divisions; i++) {
    const u = along + length * (i / divisions - 0.5);
    if (![across - width / 2, across, across + width / 2].every(v => wet(at(u, v)))) return false;
  }
  return true;
}

function fitSiteDockFleet({ at, angle, start, end, edge, water, wet, clear, overhang = 0, variation = 0 }) {
  // Keep one row directly beside the quay. The dock surface and the channel beyond stay available.
  const layout = (equipment, winter) => {
    const fleet = [];
    let next = start - overhang + 0.14;
    for (const item of equipment) {
      const { length, width, height } = item,
        offset = edge + width / 2 + 0.18, y = water + (winter ? 0.023 : 0.045);
      for (let station = Math.max(next + length / 2, start + 0.52);
        station <= Math.min(end + overhang - length / 2 - 0.14, end - 0.52); station += 0.24) {
        const point = at(station, offset), footprint = siteFootprintAt(point, width + 0.12, length + 0.12, angle);
        if (!clear(footprint, y, height) || !siteDockWaterRoom(at, wet, station, offset, length + 0.12, width + 0.12)) continue;
        const tie = at(station, edge - 0.12);
        fleet.push({ ...item, point, angle, footprint, tie, y });
        next = station + length / 2 + 0.26;
        break;
      }
    }
    return fleet;
  };
  // Nearby public docks can offer different paddlecraft where there is room for only one or two.
  const [launch, ...paddlecraft] = SITE_DOCK_FLEETS.summer, offset = variation % paddlecraft.length,
    boats = [launch, ...paddlecraft.slice(offset), ...paddlecraft.slice(0, offset)];
  return { summer: layout(boats, false), winter: layout(SITE_DOCK_FLEETS.winter, true) };
}

function siteDockFloatFit(dock, clear, terrain, variation = 0, reserveOnly = false) {
  const { at, tangent: angle, water, from, landing, approach } = dock,
    width = 1.68, deck = water + 0.35, across = from + SITE_DOCK_FLOAT_SETBACK, wet = p => approach.water.overlaps(p),
    [stationEnd, deckEnd] = approach.levels.at(-1),
    forward = [Math.cos(approach.axis), Math.sin(approach.axis)],
    tangent = [Math.cos(angle), Math.sin(angle)], normal = [-tangent[1], tangent[0]],
    mouth = [-1, 1].flatMap(side => {
      const [x, , z] = siteRideEdge(approach, [stationEnd, deckEnd], side);
      return [[x, z], [x + 0.22 * forward[0], z + 0.22 * forward[1]]];
    }),
    lengths = [14.60, 12.15, 10.10, 8.10, 6.10, 5.15, 4.25, 3.40];
  if (Math.abs(deckEnd - deck) > 0.01) return null;
  let best = null;
  for (const length of reserveOnly ? lengths.slice().reverse() : lengths) {
    for (const station of length > 6.10 ? [0, -1.8, 1.8, -3.2, 3.2] : [0, -0.55, 0.55]) {
      const center = station === 0 ? landing : at(station, across),
        footprint = siteFootprintAt(center, width, length, angle), start = station - length / 2, end = station + length / 2;
      // The full gangway opening lands on the deck, with space for a step beyond its end.
      if (!mouth.every(point => {
        const offset = sub(point, center);
        return Math.abs(dot(offset, tangent)) <= length / 2 - 0.08 && Math.abs(dot(offset, normal)) <= width / 2 + 0.01;
      })) continue;
      if (!clear(footprint, water - 0.14, deck - water + 0.17) ||
          ![-0.56, 0.56].every(side => siteDockWaterRoom(at, wet, station, across + side, length - 0.24, 0.40)) ||
          !siteDockWaterRoom(at, p => wet(p) || siteTerrainHeight(terrain, ...p) < deck - 0.27, station, across, length, width)) continue;
      if (reserveOnly) return { center, length, width, footprint };
      const fleet = fitSiteDockFleet({ at, angle, start, end, edge: across + width / 2, water, wet, clear, overhang: 1.05, variation }),
        score = fleet.summer.length + fleet.winter.length;
      if (!best || score > best.score || score === best.score && length < best.length)
        best = { center, length, width, footprint, fleet, score };
    }
  }
  return best;
}

function drawSiteDockFleet(mesh, fleet, winter, deck, layer, wood, steel, nativeDock = null) {
  for (const item of fleet?.[winter ? 'winter' : 'summer'] ?? []) {
    const { kind, label, point: [x, z], y, angle, length, color, tie } = item;
    mesh.mark(layer + (winter ? '_Winter_Equipment' : '_Moored_Boats'),label,{entourage:true});
    if (nativeDock !== null) mesh.groups.at(-1).nativeMotion = `dock-${nativeDock}-${kind}`;
    if (winter) {
      drawSiteIceEquipment(mesh, item, wood, steel);
    } else {
      drawSiteSmallBoat(mesh, [x, z], y, angle, length, rgb(color), wood, 0, kind, nativeDock !== null);
      // A short line to the quay edge keeps the middle of the walk clear.
      if (nativeDock === null) mesh.line([x, y + 0.21, z], [tie[0], deck + 0.025, tie[1]], steel);
    }
  }
}

function drawSiteIceEquipment(mesh, { kind, point, y, angle, color }, wood, steel) {
  const paint = rgb(color), rubber = rgb('#3b4547'), trim = rgb('#daddd3'), glass = rgb('#9db8bd'),
    at = (u, v, h) => { const [x, z] = siteLine(point, angle, v)(u); return [x, y + h, z]; },
    member = (a, b, width, col) => drawAssemblyMember(mesh, at(...a), at(...b), width, col),
    box = (u, v, h, width, height, length, col) =>
      siteRideBox(mesh, siteLine(point, angle, v)(u), y + h, width, height, length, angle, col),
    ski = (u, v, length, width, col) => {
      box(u - length * 0.08, v, 0, width, 0.06, length * 0.84, col);
      drawAssemblyMember(mesh, at(u + length * 0.31, v, 0.033), at(u + length * 0.46, v, 0.12), width, col, 0.05);
    };
  if (kind === 'sled') {
    // Grain, runners and a tow loop make the winter sled distinct from the timber quay.
    for (const v of [-0.27, 0.27]) {
      ski(0, v, 1.65, 0.08, steel);
      for (const u of [-0.51, 0.46]) member([u, v, 0.05], [u, v, 0.23], 0.07, paint);
    }
    for (const v of [-0.24, -0.12, 0, 0.12, 0.24]) box(-0.06, v, 0.21, 0.10, 0.06, 1.35, wood);
    for (const v of [-0.24, 0.24])
      mesh.line(at(0.59, v, 0.23), at(0.84, 0, 0.14), trim);
  } else if (kind === 'iceBike') {
    // Rear studded wheel, front skate and articulated fork give the ice bicycle its profile.
    const hub = [-0.61, 0, 0.36], crank = [-0.06, 0, 0.46], seat = [-0.26, 0, 0.96], head = [0.39, 0, 0.93],
      rim = i => at(hub[0] + 0.325 * Math.cos(i * TAU / 12), 0, hub[2] + 0.325 * Math.sin(i * TAU / 12));
    for (let i = 0; i < 12; i++) {
      drawAssemblyMember(mesh, rim(i), rim(i + 1), 0.065, rubber);
      if (!(i % 2)) drawAssemblyMember(mesh, at(...hub), rim(i), 0.019, trim);
    }
    for (const [a, b] of [[hub, crank], [hub, seat], [crank, seat], [seat, head], [crank, head]]) member(a, b, 0.061, paint);
    ski(0.53, 0, 0.88, 0.14, steel);
    for (const v of [-0.10, 0.10]) member(head, [0.55, v * 0.6, 0.14], 0.045, steel);
    member(head, [0.29, 0, 1.13], 0.045, steel);
    member([0.29, -0.32, 1.13], [0.29, 0.32, 1.13], 0.045, rubber);
    member([-0.06, -0.19, 0.46], [-0.06, 0.19, 0.46], 0.042, steel);
    box(-0.31, 0, 0.98, 0.19, 0.072, 0.26, rubber);
  } else {
    // The battery cowl sits above the track, with two sprung steering skis ahead of the seat.
    box(-0.53, 0, 0.03, 0.47, 0.31, 1.62, rubber);
    for (let u = -1.26; u < 0.23; u += 0.18) box(u, 0, 0.025, 0.51, 0.04, 0.058, steel);
    box(-0.14, 0, 0.34, 0.78, 0.15, 2.20, steel);
    box(-0.49, 0, 0.49, 0.44, 0.18, 1.07, rubber);
    const a = at(0.02, -0.36, 0.48), b = at(0.96, -0.27, 0.47),
      c = at(0.96, 0.27, 0.47), d = at(0.02, 0.36, 0.48),
      e = at(0.11, -0.35, 0.84), f = at(0.92, -0.23, 0.64),
      g = at(0.92, 0.23, 0.64), h = at(0.11, 0.35, 0.84);
    mesh.quad(e,f,b,a,paint);
    mesh.quad(c,g,h,d,paint);
    mesh.quad(h,g,f,e,paint);
    mesh.quad(f,g,c,b,paint);
    mesh.quad(d,h,e,a,paint);
    mesh.quad(at(0.40,-0.27,0.77), at(0.40,0.27,0.77), at(0.13,0.22,1.12), at(0.13,-0.22,1.12), glass);
    mesh.quad(at(0.13,-0.22,1.12), at(0.13,0.22,1.12), at(0.40,0.27,0.77), at(0.40,-0.27,0.77), glass);
    member([0.10,-0.32,0.97], [0.10,0.32,0.97], 0.052, rubber);
    for (const v of [-0.47, 0.47]) {
      ski(0.75, v, 1.20, 0.18, steel);
      member([0.54, v, 0.07], [0.39, v * 0.61, 0.46], 0.065, rubber);
      member([0.92, v * 0.42, 0.57], [0.96, v * 0.27, 0.58], 0.072, trim);
    }
  }
}
