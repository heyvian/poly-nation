'use strict';

const SITE_WHEEL_RADIUS = 31;
const STUDIO_WHEEL_CABIN_RADIUS = SITE_WHEEL_RADIUS - 2.24;
const STUDIO_WHEEL_CABIN_DROP = 2.778;
const STUDIO_WHEEL_LANDING = 3.88;
const SITE_WHEEL_LANDING_WIDTH = 2.60;
const SITE_WHEEL_LANDING_HALF_DEPTH = 0.63;
const SITE_WHEEL_STEP_TRAVEL = [1.09, 2.19];
const SITE_SWING_LANDING_WIDTH = 1.55;
const SITE_SWING_LANDING_LENGTH = 7.30;
const SITE_ATTRACTION_NAMES = { wheel: 'River wheel', coaster: 'Roller coaster', swing: 'Swing boat', dock: 'Boat dock',
  bumper: 'Bumper hovercraft dock', juniper: 'Juniper grove', plaza: 'Public plaza', freight: 'Module transfer berth' };

function siteInsideOutline(point, outline) {
  return outline.reduce((inside, [ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    return ((az > point[1]) !== (bz > point[1]) && point[0] < (bx - ax) * (point[1] - az) / (bz - az) + ax) ? !inside : inside;
  }, false);
}

function siteRideAccess(terrain, water, start, finish, high, width, clear = () => true, context = null, finishLanding = 0) {
  // Canal docks and the swing boat can recess stairs into the bank. Other approaches fit over the existing grade.
  const bankCut = Boolean(context);
  const axis = Math.atan2(finish[1] - start[1], finish[0] - start[0]), run = Math.hypot(...sub(finish, start)),
    at = siteLine(start, axis), startLevel = Math.max(...[-0.45, 0, 0.45].map(side =>
      siteTerrainHeight(terrain, ...siteLine(start, axis, side * width)(0)))) + 0.09,
    rise = high - startLevel;
  if (run < 1.4) return null;
  // Keep the first landing level until the gangway clears the bank, then fit the flight.
  let land = 1.05;
  while (!bankCut && water && land < run - 1.35 && ![-0.44, 0, 0.44].every(side =>
    water.overlaps(siteLine(start, axis, side * width)(land)))) land += 0.32;
  const usable = run - land - finishLanding, stair = Math.abs(rise) > usable * 0.063,
    n = stair ? Math.ceil(Math.abs(rise) / 0.168) : 1,
    breaks = Math.floor((n - 1) / 12), flight = Math.min(0.46, (usable - breaks * 1.25) / n);
  if (usable < 0.65 || stair && flight < 0.28) return null;
  const levels = [[0, startLevel], [land, startLevel]], guardLevels = [...levels];
  if (stair) for (let i = 0; i < n; i++) {
    const offset = Math.floor(i / 12) * 1.25 + land + i * flight, top = startLevel + rise * i / n,
      next = [offset + flight, startLevel + rise * (i + 1) / n];
    if (i && i % 12 === 0) {
      levels.push([offset, top]);
      guardLevels.push([offset, top]);
    }
    levels.push([offset + flight, top], next);
    if (i === n - 1 || (i + 1) % 12 === 0) guardLevels.push(next);
  }
  if (!stair && finishLanding) {
    levels.push([run - finishLanding, high]);
    guardLevels.push(levels.at(-1));
  }
  if (levels.at(-1)[0] < run - 1e-6) {
    levels.push([run, high]);
    guardLevels.push([run, high]);
  }
  const checks = levels.every(([s, h], i) => {
    const a = levels[i - 1] ?? levels[i], count = Math.ceil(Math.abs(s - a[0]) / 0.32);
    return Array.from({length:count + 1}, (_, k) => count ? k / count : 1).every(t => {
      const station = a[0] + (s - a[0]) * t, y = a[1] + (h - a[1]) * t;
      return [-0.46, 0, 0.46].every(side => {
        const p = siteLine(start, axis, side * width)(station);
        const ground = siteTerrainHeight(terrain, ...p);
        if (!clear(p, 0.12)) return false;
        if (!water || !water.overlaps(p)) {
          if (ground > y + (bankCut ? 9.5 : 0.025)) return false;
          if (bankCut && ground - y > 0.22 && context(siteFootprintAt(p,0.68), y, ground + 0.65)) return false;
        }
        return true;
      });
    });
  });
  if (!checks) return null;
  const bottom = levels.at(-1)[0],
    cutStart = bankCut ? levels.slice(1).findIndex(([end, h], i) => {
      const [from, y] = levels[i];
      if (end - from < 1e-5) return false;
      const station = (from + end) / 2;
      return [-0.5, 0, 0.5].some(side => {
        const p = siteLine(start, axis, side * (width + 0.16))(station);
        return !water.overlaps(p) && siteTerrainHeight(terrain, ...p) > (h + y) / 2 + 0.035;
      });
    }) : -1,
    cutLength = cutStart >= 0 ? bottom - levels[cutStart][0] : 0,
    cutCenter = at(bottom - cutLength/2),
    cuts = cutLength > 0 ? [{
      ...siteDistrictRegion(siteFootprintAt(cutCenter,width+0.16,cutLength+0.025,axis)),
      // Cut the full depth of the precast coping and stem, including oblique bank intersections.
      wallOpening:siteDistrictRegion(siteFootprintAt(cutCenter,width+1.18,cutLength+1.12,axis))
    }] : [];
  return { at, width, axis, levels, guardLevels, stair, cuts, terrain: bankCut ? terrain : null, water };
}

function siteWaterRideAccessFootprint(start, finish, width) {
  return siteFootprintAt(drawingMix(start,finish,0.5),width+0.28,
    Math.hypot(...sub(finish,start))+0.26,Math.atan2(finish[1]-start[1],finish[0]-start[0]));
}

function siteWaterRideAccessRegions({wheel,docks = [],swings = [],bumpers = []}) {
  return [wheel,...docks,...swings,...bumpers].filter(Boolean).flatMap(({approach}) => {
    const {at,levels,width,tie} = approach,
      footprints = [siteWaterRideAccessFootprint(at(0),at(levels.at(-1)[0]),width)];
    if (tie?.outline) footprints.push(tie.outline);
    return footprints.map(siteDistrictRegion);
  });
}

// Meet an existing public path at its walking level and approach the landing from its open end.
function siteRidePathTie(access, network, terrain, water, context, clearAccess, reach = 28) {
  const start = access.at(0), low = access.levels[0][1], nearest = network.nearest(start, reach);
  if (!nearest) return null;
  const width = Math.min(access.width, nearest.width);
  if (nearest.distance <= (nearest.width - width) / 2 - 0.08 &&
      Math.abs(low - (nearest.level ?? siteTerrainHeight(terrain, ...start) + SITE_PATH_SURFACE)) <= 0.10)
    return { joined:true, cost:0 };
  const obstruction = (footprint, floor, crown) =>
    !clearAccess(footprint, floor, crown) || context?.(footprint, floor, crown, false);
  const connect = arrival => {
    const distance = Math.hypot(...sub(arrival.point,start));
    if (distance > reach) return null;
    const link = sitePublicPathLink(start,arrival.point,Math.min(access.width,arrival.width),terrain,water,obstruction,
      low,arrival.level,{ startHeading:access.axis + Math.PI, arrival });
    return link && { ...link, cost:Math.max(0,distance-arrival.width/2) };
  };
  const direct = connect(nearest);
  if (direct) return direct;
  // Where a tight turn or an obstacle blocks the closest projection, join the same walk farther along.
  const along = [Math.cos(nearest.heading),Math.sin(nearest.heading)];
  for (const offset of [-4,4,-8,8]) {
    const probe = nearest.point.map((value,i)=>value+along[i]*offset), candidate = network.nearest(probe,3.5);
    if (candidate?.id !== nearest.id || Math.hypot(...sub(candidate.point,nearest.point)) < 0.60) continue;
    const link = connect(candidate);
    if (link) return link;
  }
  const other = network.nearest(start,reach,nearest.id);
  return other ? connect(other) : null;
}

function siteWaterRideApproach(terrain, water, geometry, width, elevation, clear, context, network, clearAccess) {
  const { at, from, to, center, bank, kind } = geometry,
    cutBank = kind !== 'wheel',
    fixed = kind === 'wheel' ? center - STUDIO_WHEEL_LANDING - 0.23 : kind === 'swing' ? (from + to) / 2 - 2.11 :
      from + (kind === 'dock' ? SITE_DOCK_FLOAT_SETBACK : 0.81),
    platform = kind === 'wheel' ? siteFootprintAt(at(0, center - STUDIO_WHEEL_LANDING), SITE_WHEEL_LANDING_WIDTH,
      SITE_WHEEL_LANDING_HALF_DEPTH * 2, geometry.normal) : kind === 'swing' ?
      siteFootprintAt(at(0, fixed), SITE_SWING_LANDING_WIDTH, SITE_SWING_LANDING_LENGTH, geometry.tangent) : null;
  let best = null;
  for (const shore of cutBank ? [bank-1.4, bank-3.4, bank-6.75, bank-11, bank-16, bank-23] : [bank - 0.35, from - 1.25, bank - 1.8, bank - 4.4]) {
    for (const along of [0, -3, 3, -5.5, 5.5, -8, 8, -11, 11, -15, 15, -19, 19]) {
      const start = at(along, shore), finish = at(0, fixed);
      if (water.overlaps(start, 0.68) || !clearAccess(siteWaterRideAccessFootprint(start,finish,width))) continue;
      const approach = siteRideAccess(terrain, water, start, finish, elevation, width, clear, cutBank ? context : null);
      if (!approach) continue;
      // An oblique stair must still meet the fixed deck across its full clear width.
      if (platform && !siteRideDeckFits(approach,platform)) continue;
      if (kind === 'swing' && !siteSwingBoatApproachClear(geometry,terrain,approach)) continue;
      const tie = siteRidePathTie(approach, network, terrain, water, context, clearAccess),
        score = approach.levels.at(-1)[0] + Math.abs(along) * 0.22 + (tie?.cost ?? 32);
      if (tie) approach.tie = tie;
      if (!best || score < best.score) best = { approach, landing: finish, score };
      if (tie && tie.cost < 0.35) return best;
    }
    if (best && best.score < Math.abs(shore - fixed) + 6) break;
  }
  return best;
}

function siteWheelAccessClear(wheel, terrain, points) {
  const [nx,nz] = [Math.cos(wheel.normal),Math.sin(wheel.normal)],
    [cx,cz] = wheel.at(0,wheel.center),
    plane = -STUDIO_WHEEL_LANDING+SITE_WHEEL_LANDING_HALF_DEPTH;
  if (points.some(([x,z]) => (x-cx)*nx+(z-cz)*nz > plane+0.002)) return false;
  const face = points.map(([x,z]) => [x,0,z]),
    head = Math.max(wheel.water+.47,...points.map(p=>siteTerrainHeight(terrain,...p)))+2.10,
    members = wheel.piers.map((point,i) => {
      const [x,z] = point, base = siteTerrainHeight(terrain,x,z)+.30,
        shoulder = wheel.at((i%2 ? 1 : -1)*6.5,wheel.bank-2),
        t = clamp((head+.45-base)/(wheel.y+1.45-base),0,1), end = drawingMix(point,shoulder,t),
        angle = Math.atan2(end[1]-z,end[0]-x);
      return [siteFootprintAt(point,3.55),siteFootprintAt(drawingMix(point,end,.5),1.04,Math.hypot(...sub(end,point))+1.04,angle)];
    }).flat();
  members.push(siteFootprintAt(wheel.at(0,wheel.bank-3.2),2.45,2.45,wheel.normal));
  return !members.some(bounds => trimDrawingFace(face,siteDistrictRegion(bounds).planes).length>=3);
}

function siteWaterRideFit(kind, point, terrain, water, surface, registration, clear, pierClear, context, network,
  clearAccess, accept = ride => ride) {
  // The river wheel boards from the Bow River bank. The smaller rides use the proposed canal branches.
  const river = kind === 'wheel', floating = kind === 'dock' || kind === 'bumper',
    proposed = river ? surface?.existing : surface?.proposed;
  if (!proposed?.length) return null;
  const range = river ? 95 : 63, level = surface.level - terrain.datum;
  for (const { origin, angle: normal } of siteBoatBankSamples(proposed, point, range)) {
    const page = westVillageToPage(origin, registration);
    if (!westVillageInside(page) && (!river || westVillageParcelEdge(page) > 6 / westVillageScale(registration))) continue;
    const line = siteLine(origin, normal),
      wet = water.spans(line, -2, river ? 100 : 60).find(([from, to]) => from <= 2.2 && to > (river ? 12 : 3.0));
    if (!wet) continue;
    const [from, to] = wet, tangent = normal + Math.PI / 2,
      at = (along, across = 0) => siteLine(origin, normal, along)(across),
      dry = (p, pad = 0.9) => pierClear(p, pad) && !water.overlaps(p, pad),
      bank = from - (kind === 'wheel' ? 5.8 : 2.0),
      width = kind === 'wheel' ? 9.5 : kind === 'swing' ? 4.9 : 1.65,
      supports = [-width, width].map(side => at(side, bank));
    if (river) {
      const base = level + SITE_WHEEL_RADIUS + 0.56;
      const piers = [];
      for (const back of [0, 6]) for (const side of [-1, 1]) {
        const foot = [0, 2, 4, 6, -2, -4, 8, 10, 12].flatMap(along =>
          [0, -2, -4, -7, -10, -14, -20, -26, 1.65, 2.8].map(setback => at(side * (width + along), bank - back + setback)))
          .find(candidate => dry(candidate, 1.67) && piers.every(p => Math.hypot(...sub(p, candidate)) > 4.3));
        if (foot) piers.push(foot);
      }
      if (piers.length !== 4) continue;
      // Let the wheel move slightly riverward if the stair needs more run
      // between the bank and the landing outside the rotating rims.
      for (const setback of [6.2,8.5,10.4,12.5]) {
        const center = from+setback;
        if (!clear(at(0,center),7) || ![-32,-20,0,20,32].every(side =>
          water.overlaps(at(side,center),0.5) && clear(at(side,center),1))) continue;
        if (Array.from({length:21},(_,i) => -30+i*3).some(side =>
          context.highest(siteFootprintAt(at(side,center),5.2,3.4,tangent)) >
            base-Math.sqrt(SITE_WHEEL_RADIUS**2-side**2)-2.2)) continue;
        const position = { kind, origin, normal, tangent, center, water: level, y: base, at, piers, bank, from, to },
          landing = siteFootprintAt(at(0,center-STUDIO_WHEEL_LANDING),SITE_WHEEL_LANDING_WIDTH+0.10,2*SITE_WHEEL_LANDING_HALF_DEPTH,normal);
        if (!clearAccess(landing) || !siteWheelAccessClear(position,terrain,landing)) continue;
        const access = siteWaterRideApproach(terrain,water,position,SITE_WHEEL_LANDING_WIDTH,level+.47,clear,context,network,
          corners=>clearAccess(corners) && siteWheelAccessClear(position,terrain,corners));
        if (access) return { ...position, ...access };
      }
      continue;
    }
    if (!supports.every(p => dry(p, 0.65))) continue;
    if (kind === 'swing' && (to - from < 4.8 || to - from > 32 || ![-width, width].every(side => dry(at(side, to + 2.1), 0.85)))) continue;
    if (floating && (to-from < 4.25 || ![-3.6,0,3.6].every(station => water.overlaps(at(station,from+2.05))))) continue;
    const center = at(0, floating ? from + 1.05 : (from+to)/2);
    if (context(siteFootprintAt(center, Math.min(to-from, 5.2), kind === 'swing' ? 19.6 : 6.5, tangent),
      level - 0.2, level + (kind === 'swing' ? 13 : 2.4), false)) continue;
    // Keep the entire stair cut, upper approach and guards away from the ride's own footings.
    const feet = kind === 'swing' ? [-4.9, 4.9].map(along => siteFootprintAt(at(along,bank), 2.1)) :
      supports.map(point => siteFootprintAt(point, 1.02));
    const position = { kind, origin, normal, tangent, from, to, bank, water: level, at, supports },
      access = siteWaterRideApproach(terrain, water, position, kind === 'swing' ? 1.95 : 1.62,
        level + (kind === 'swing' ? 0.64 : 0.35), clear, context, network, points =>
          clearAccess(points) && !feet.some(foot => trimDrawingFace(points.map(([x,z]) => [x,0,z]),
            siteDistrictRegion(foot).planes).length >= 3));
    if (!access) continue;
    let control = null;
    if (kind === 'swing') {
      const reserved = siteWaterRideAccessRegions({ swings: [access] });
      control = [3.3, -3.3, 6.5, -6.5, 8, -8].flatMap(along => [-0.8,-2.8,-5].map(depth => at(along,bank+depth)))
        .find(point => {
          const foot = siteFootprintAt(point, 1.85, 1.90, tangent), corners = foot.map(([x,z]) => [x,0,z]);
          return dry(point,1.2) && ![...reserved, ...feet.map(siteDistrictRegion)].some(({planes}) =>
            trimDrawingFace(corners,planes).length >= 3);
        });
    }
    const fit = accept({ ...position, ...access, control });
    if (fit) return fit;
  }
  return null;
}

// Reserve the swept rail, station, approach, and complete support members of each already placed coaster.
function siteCoasterVolume(a, b, halfWidth, below, above) {
  const dx = b[0] - a[0], dz = b[2] - a[2], center = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2],
    footprint = siteFootprintAt(center, 2 * halfWidth, Math.hypot(dx, dz) + 2 * halfWidth, Math.atan2(dz, dx));
  return { ...siteDistrictRegion(footprint), footprint, center, low: Math.min(a[1], b[1]) - below,
    high: Math.max(a[1], b[1]) + above };
}

function siteCoasterOccupied(fit, includeAccess = true) {
  const { track, structure, station, stationAngle, stationLength = 6.2, approach } = fit,
    y = track[0][1], stationLine = siteLine(station, stationAngle),
    at = (point, height) => [point[0], height, point[1]],
    occupied = track.map((point, i) => siteCoasterVolume(point, track[(i + 1) % track.length], 1.30, 1.2, 1.85));
  occupied.push(siteCoasterVolume(at(stationLine(-stationLength / 2), y), at(stationLine(stationLength / 2), y), 1.52, 0.75, 3.25));
  if (includeAccess) {
    for (let i = 1; i < approach.levels.length; i++) {
      const [s, a] = approach.levels[i - 1], [t, b] = approach.levels[i];
      occupied.push(siteCoasterVolume(at(approach.at(s), a), at(approach.at(t), b), approach.width / 2 + 0.15, 0.22, 2.35));
    }
    if (approach.tie?.outline) occupied.push({ ...siteDistrictRegion(approach.tie.outline),
      low:Math.min(approach.tie.low,approach.tie.high)-0.22, high:Math.max(approach.tie.low,approach.tie.high)+2.35 });
  }
  for (const bent of structure.bents) for (const foot of bent.feet)
    occupied.push(siteCoasterVolume(foot, foot, (bent.footingWidth ?? 1.2) / 2, 0.42, 0.28));
  for (const { members } of [...structure.bents, ...structure.spans]) for (const { a, b, width } of members ?? [])
    occupied.push(siteCoasterVolume(a, b, width / 2 + 0.12, width / 2, width / 2));
  return siteDistrictIndex(occupied, 13);
}

function planSiteAttractions(options, terrain, surface, registration, project = null, coasterDraft = null) {
  const empty = { swings: [], docks: [], bumpers: [], coasters: [], plazas: [], rinseParks: [] };
  if (!terrain || !surface || !options) return empty;
  const outlines = options.coasters ?? (options.coaster ? [options.coaster] : []);
  if (!project && !options.wheel && !outlines.length && !options.swings?.length && !options.docks?.length && !options.bumpers?.length && !options.plazas?.length) return empty;
  const water = siteFoundationWater(surface, [0, 0], terrain.size * Math.SQRT1_2),
    waterLevel = surface.level - terrain.datum,
    convert = p => westVillageToGround(p, registration),
    wing = project?.boatBay?.outline && siteDistrictRegion(project.boatBay.outline),
    rinseParks = project?.rinseParks ?? [], rinseVolumes = siteRinseVolumes(project),
    context = siteRinseContext(siteDistrictObstacles(registration,terrain,surface),rinseVolumes),
    district = siteDistrictReroutedVectors(siteDistrictVectors(registration, WEST_VILLAGE_CIRCULATION), project?.reroute),
    network = project?.accesses ? sitePublicApproachNetwork(project, district) : district,
    accessObstacles = siteDistrictIndex([...siteRunwayPierFootprints(project), ...(project?.gantryBoarding?.protection ?? []),
      ...[...(project?.publicZones ?? []),...rinseParks,project?.pumphousePlaza,project?.climbingPlaza]
        .filter(Boolean).flatMap(zone => [zone.bounds,zone.link?.outline,zone.tie?.outline].filter(Boolean).map(siteDistrictRegion))]),
    clearAccess = points => !accessObstacles(siteDistrictRegion(points)).some(({planes}) =>
      trimDrawingFace(points.map(([x,z]) => [x,0,z]),planes).length >= 3),
    stationRegions = siteDistrictIndex(project?.gantryBoarding?.protection ?? []),
    onRinseWorks = (p,padding) => rinseVolumes.some(region=>overlapsDockRegion(region,p,padding)),
    clear = (p, padding) => p.every(value => Math.abs(value) < terrain.size / 2 - 2) &&
      (!project?.position || Math.hypot(...sub(p, project.position)) > project.radius + MODULE.depth + 1.4 + padding) &&
      (!wing || !wing.planes.every(plane => drawingDistance([p[0], 0, p[1]], plane) <= padding * Math.hypot(plane.x, plane.z))) &&
      westVillagePumphouseDistance(p, registration) > padding + 1.2 && !onRinseWorks(p,padding),
    // Reuse the fitted waterfront and coaster envelopes as context for later placements.
    rideZones = [], coasterObstacles = [], dockObstacles = [],
    overlapsDockRegion = (region, [x,z], pad) => region.planes.every(plane =>
      drawingDistance([x,0,z], plane) <= pad * Math.hypot(plane.x, plane.z)),
    avoidsRides = (p, pad) => rideZones.every(({ point, radius }) => Math.hypot(...sub(point,p)) > radius + pad),
    pierClear = (p, padding) => {
      if (!clear(p, padding) || !avoidsRides(p, padding)) return false;
      const foot = siteFootprintAt(p, 2 * padding + 0.45), region = siteDistrictRegion(foot);
      return !context(foot) && !stationRegions(region).some(({ planes }) => trimDrawingFace(foot.map(([x,z]) => [x,0,z]), planes).length >= 3) &&
        (!project?.runway || Math.abs(Math.hypot(...sub(p,project.position))-project.crane.tower) > project.crane.groundGauge / 2 + padding + 1.0);
    },
    waterfront = (kind, p) => {
      const ride = siteWaterRideFit(kind, convert(p), terrain, water, surface, registration,
        (p,pad) => clear(p,pad) && avoidsRides(p,pad), pierClear, context, network, clearAccess,
        kind === 'dock' ? candidate => {
          const float = siteDockFloatFit(candidate, (foot, y, height) => !context(foot, y, y + height, false), terrain, 0, true);
          return float ? { ...candidate, float } : null;
        } : undefined);
      if (ride) {
        const center = ride.center ?? (ride.from + ride.to) / 2;
        rideZones.push({point:ride.at(0,center), radius:kind === 'wheel' ? 31 : kind === 'swing' ? 8.5 : 4,
          top:kind === 'wheel' ? ride.y + SITE_WHEEL_RADIUS + 2 : ride.water + (kind === 'swing' ? 13 : 2.2)});
      }
      return ride;
    },
    wheel = options.wheel && waterfront('wheel', options.wheel),
    swings = options.swings?.map(p => waterfront('swing', p)) ?? [],
    docks = options.docks?.map(p => waterfront('dock', p)) ?? [],
    proposed = options.bumpers?.length && siteFoundationWater({proposed:surface.proposed ?? []},[0,0],terrain.size*Math.SQRT1_2),
    bumpers = (options.bumpers ?? []).map(p => {
      const fixed = [...docks,...swings].filter(Boolean).map(ride=>ride.landing),
        fit = siteWaterRideFit('bumper',convert(p),terrain,water,surface,registration,
          (q,pad)=>clear(q,pad)&&avoidsRides(q,pad),pierClear,context,network,clearAccess,
          dock=>siteBumperFit(dock,proposed,context,fixed,project?.moduleBerth,
            point => dockObstacles.some(region => overlapsDockRegion(region, point, 1.18))));
      if (fit) rideZones.push({point:fit.landing,radius:4.2,top:fit.water+1.2});
      return fit;
    }),
    fitTerrain = project?.terrain ?? terrain,
    gradeAt = p => siteTerrainHeight(fitTerrain, ...p),
    publicRegions = [
      ...siteLobbyGroundRegions(project?.accesses ?? []),
      ...(project?.publicZones ?? []).flatMap(zone=>[zone.bounds,zone.link?.outline].filter(Boolean).map(siteDistrictRegion)),
      ...(project?.climbingPlaza ? [siteDistrictRegion(project.climbingPlaza.bounds)] : [])
    ].filter(Boolean).map(region => {
      const grades = region.points.map(gradeAt);
      return { ...region, low: Math.min(...grades) - 0.12, high: Math.max(...grades) + 2.7 };
    }),
    publicSpace = (publicRegions.length || rinseVolumes.length) && siteDistrictIndex([...publicRegions,...rinseVolumes],13),
    matchesVolume = (footprint, queries, low = -Infinity, high = Infinity) => {
      if (!queries.length || !footprint) return [];
      const points = footprint.points.map(([x,z]) => [x,0,z]);
      return queries.flatMap(query => query(footprint).filter(box => box.high >= low && box.low <= high &&
        trimDrawingFace(points, box.planes).length >= 3));
    },
    matchesCoaster = (footprint, low, high) => matchesVolume(footprint, coasterObstacles, low, high),
    matchesPublic = (footprint, low, high) => publicSpace ? matchesVolume(footprint, [publicSpace], low, high) : [],
    projectTop = (p, pad = 0) => {
      if (!project) return -Infinity;
      const r = Math.hypot(...sub(p, project.position)), crane = project.crane, floor = project.foundation;
      let top = r <= project.radius + MODULE.depth + 1.2 + pad ? floor + project.roofLevel + 1.7 : -Infinity;
      if (project.mastRadius && r < project.mastRadius + 6.5 + pad) top = Math.max(top, floor + project.rideHeight + 1.4);
      if (crane && r < crane.extent + 1.0 + pad && r > crane.roofInner - 1.9 - pad)
        top = Math.max(top,floor+craneBoomCrown(crane));
      return top;
    },
    wetAt = (p, pad) => water.overlaps(p,pad) || Boolean(project?.moat?.footprint.overlaps(p,pad)),
    levels = new Map(),
    clearance = p => {
      const key = p.map(value => Math.round(value * 2)).join('/');
      if (levels.has(key)) return levels.get(key);
      const grade = gradeAt(p), fit = siteFootprintAt(p, 2.7),
        waterTop = project?.moat?.footprint.overlaps(p, 1.2) ? Math.max(waterLevel, project.moat.level) : waterLevel;
      // Reserve room beneath the track for a spine or a deeper transfer at an overhead crossing.
      let top = Math.max(grade + 1.07, wetAt(p, 1.2) ? waterTop + 6.5 : -Infinity,
        context.highest(fit) + 2.85, projectTop(p, 1.25) + 2.85);
      for (const ride of rideZones) if (Math.hypot(...sub(p,ride.point)) <= ride.radius + 1.5) top = Math.max(top, ride.top + 2.85);
      const region = siteDistrictRegion(fit);
      for (const part of [...matchesCoaster(region), ...matchesPublic(region)]) top = Math.max(top, part.high + 2.85);
      levels.set(key, top);
      return top;
    },
    dry = (p, padding) => pierClear(p,padding) && !wetAt(p,padding),
    dryArea = (p, padding, height) => {
      if (!dry(p, padding)) return false;
      const footprint = siteDistrictRegion(siteFootprintAt(p, 2 * padding + 0.2)), grade = gradeAt(p);
      return !matchesCoaster(footprint, grade - 0.28, grade + height).length &&
        !matchesPublic(footprint, grade - 0.28, grade + height).length;
    },
    supportClear = (p, padding) => dryArea(p, padding, 0.85),
    stationClear = (p, padding) => dryArea(p, padding, 4.8),
    memberClear = (a, b, padding) => {
      // Resolve diagonal legs and chords in short 3D pieces. A footing check alone misses paths and rails crossed above grade.
      const run = Math.hypot(b[0] - a[0], b[2] - a[2]), steps = Math.max(1, Math.ceil(run / 2.6));
      for (let i = 0; i < steps; i++) {
        const p = drawingMix(a, b, i / steps), q = drawingMix(a, b, (i + 1) / steps),
          part = siteCoasterVolume(p, q, padding, padding, padding), reach = run / (2 * steps) + padding,
          waterTop = project?.moat?.footprint.overlaps(part.center, reach) ? Math.max(waterLevel, project.moat.level) : waterLevel;
        if (context(part.footprint, part.low, part.high) || matchesCoaster(part, part.low, part.high).length ||
            matchesPublic(part, part.low, part.high).length ||
            part.low < projectTop(part.center, reach) + 0.25 || rideZones.some(ride => part.low < ride.top + 0.25 &&
              Math.hypot(...sub(part.center, ride.point)) < ride.radius + reach)) return false;
        if (part.low < waterTop + SITE_CANAL_MINIMUM_CLEARANCE && wetAt(part.center, reach) &&
            (water.overlapsFootprint(part.footprint) || project?.moat?.footprint.overlapsFootprint(part.footprint))) return false;
      }
      return true;
    },
    coasters = outlines.map((outline, index) => {
      levels.clear();
      const candidates = coasterDraft?.index === index ? coasterDraft.areas : [outline];
      const source = options.coasterDesigns?.[index],
        design = source && { ...source, sketch:source.sketch?.map(convert), alignment:source.alignment?.map(convert),
          pins:source.pins.map(({kind,point,heading}) => {
            const ground = convert(point), forward = convert(point.map((value,i)=>value+heading[i]));
            return { kind, point:ground, heading:unit(sub(forward,ground)) };
          }) };
      for (const candidate of candidates) {
        const fit = siteCoasterFit(candidate.map(convert), fitTerrain, stationClear, clearance, supportClear, memberClear, design);
        if (!fit) continue;
        const coaster = siteCoasterOccupied(fit,false);
        // Keep the fitted station and rail. Connect its lower landing through room left by the bents.
        fit.approach.tie = siteRidePathTie(fit.approach,network,fitTerrain,water,context,(points,low,high) => {
          const region = siteDistrictRegion(points);
          return clearAccess(points) && !matchesVolume(region,[coaster,...coasterObstacles],low,high).length;
        });
        coasterObstacles.push(siteCoasterOccupied(fit));
        return { ...fit, pageOutline: candidate };
      }
      return null;
    }),
    waterfrontAccess = siteDistrictIndex(siteWaterRideAccessRegions({docks,swings,bumpers,wheel})),
    plazas = sitePlacedPlazas(options.plazas, project, fitTerrain, registration, network, (foot, ...height) => {
      if (context(foot, ...height)) return true;
      const footprint = siteDistrictRegion(foot), points = foot.map(([x,z]) => [x,0,z]), grades = foot.map(gradeAt);
      return waterfrontAccess(footprint).some(({ planes }) => trimDrawingFace(points, planes).length >= 3) ||
        matchesCoaster(footprint, typeof height[0] === 'number' ? height[0] : Math.min(...grades) - 0.15,
          height[1] ?? Math.max(...grades) + 2.7).length > 0;
    });
  // Fit the dock furniture against accepted rides and bridges. Never move a saved landing to make room for a vessel.
  const berth = project?.moduleBerth,
    floatRoute = berth ? siteCoasterVolume([berth.point[0], berth.deck, berth.point[1]], [berth.launch[0], berth.deck, berth.launch[1]],
      MODULE_FLOAT.width / 2 + 0.16, 1.1, 4.2) : null,
    reserves = [
      ...docks.filter(Boolean).map(dock => [dock, dock.float.footprint]),
      ...bumpers.filter(Boolean).map(ride => [ride, siteFootprintAt(ride.at(0, ride.from + 1.18), 2.25, 6.25, ride.tangent)]),
      ...swings.filter(Boolean).map(ride => [ride, siteFootprintAt(ride.at(0, (ride.from + ride.to) / 2), ride.to - ride.from, 19.6, ride.tangent)]),
      ...(floatRoute ? [[null, floatRoute.footprint], ...[berth.point, berth.launch].map(point =>
        [null, siteFootprintAt(point, MODULE_FLOAT.width + 0.2, MODULE_FLOAT.length + 0.2, berth.heading)])] : [])
    ].map(([owner, corners]) => ({ owner, region: siteDistrictRegion(corners) }));
  for (const [index, dock] of docks.entries()) if (dock) {
    const clearFleet = (footprint, y, height) => {
      const region = siteDistrictRegion(footprint), vertices = footprint.map(([x,z]) => [x,0,z]);
      return !context(footprint, y - 0.17, y + height, false) && !matchesCoaster(region, y - 0.17, y + height).length &&
        !reserves.some(reserve => reserve.owner !== dock && trimDrawingFace(vertices, reserve.region.planes).length >= 3) &&
        !bumpers.some(ride => ride?.launch.some(point => overlapsDockRegion(region, point, 1.25)));
    };
    const fitted = siteDockFloatFit(dock, clearFleet, fitTerrain, index);
    if (!fitted) {
      docks[index] = null;
      continue;
    }
    dock.float = fitted;
    for (const corners of [dock.float.footprint, ...Object.values(dock.float.fleet).flatMap(fleet => fleet.map(item => item.footprint))]) {
      const region = siteDistrictRegion(corners);
      reserves.push({ owner: dock, region });
      dockObstacles.push(region);
    }
  }
  return { wheel, swings, docks, bumpers, coaster: coasters.find(Boolean) ?? null, coasters, plazas, rinseParks, water };
}

function readSiteWheelOBJ(source) {
  const points = [], faces = [];
  for (const line of source.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/), tag = fields[0];
    if (tag === 'v' && fields.length >= 4) {
      const coordinates = fields.slice(1, 4).map(Number);
      if (!coordinates.every(Number.isFinite)) throw Error('The OBJ contains an invalid vertex.');
      points.push(coordinates);
    } else if (tag === 'f' && fields.length >= 4) {
      const face = fields.slice(1).filter(field => !field.startsWith('#')).map(field => {
        const index = Number(field.split('/')[0]);
        return index < 0 ? points.length + index : index - 1;
      });
      for (let i = 1; i + 1 < face.length; i++) faces.push([face[0], face[i], face[i + 1]]);
    }
    if (points.length > 100000 || faces.length > 45000) throw Error('Choose a simplified OBJ with fewer than 45,000 triangles.');
  }
  if (!points.length || !faces.length || faces.some(face => face.some(i => !points[i])))
    throw Error('Choose an OBJ with valid vertices and faces.');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) for (let axis = 0; axis < 3; axis++) {
    min[axis] = Math.min(min[axis], point[axis]); max[axis] = Math.max(max[axis], point[axis]);
  }
  const axes = [0, 1, 2].sort((a, b) => (max[b] - min[b]) - (max[a] - min[a])),
    up = axes[0] === 2 || axes[1] === 2 ? 2 : 1, width = axes.slice(0, 2).find(axis => axis !== up),
    depth = axes[2], scale = 2 * SITE_WHEEL_RADIUS / Math.max(max[up] - min[up], max[width] - min[width]);
  if (!Number.isFinite(scale)) throw Error('The OBJ has no measurable wheel diameter.');
  const depthScale = Math.min(scale, 3.2 / Math.max(0.001, max[depth] - min[depth]));
  return { faces, points: points.map(p => [width, up, depth]
    .map(axis => (p[axis] - (max[axis] + min[axis]) / 2) * (axis === depth ? depthScale : scale))) };
}

function siteRideBox(mesh, point, y, width, height, length, bearing, color) {
  mesh.box(point[0], y, point[1], width, height, length, bearing, color, true);
}

function siteBoarding(mesh, a, b, low, high, width, wood, steel) {
  const axis = Math.atan2(b[1] - a[1], b[0] - a[0]), length = Math.hypot(...sub(b, a)), at = siteLine(a, axis),
    bands = Math.max(1, Math.ceil(length / 0.7)), across = (station, side, y) => {
      const [x, z] = siteLine(a, axis, side * width / 2)(station);
      return [x, y, z];
    };
  for (let i = 0; i < bands; i++) {
    const start = i * length / bands, end = (i + 1) * length / bands,
      y = low + i * (high - low) / bands, h = low + (i + 1) * (high - low) / bands;
    mesh.quad(across(start, -1, y), across(start, 1, y), across(end, 1, h), across(end, -1, h), wood);
  }
  for (const side of [-1, 1]) {
    drawAssemblyMember(mesh, across(0, side, low - 0.12), across(length, side, high - 0.12), 0.16, steel);
    if (length > 2.1) {
      drawAssemblyMember(mesh, across(0, side, low + 0.95), across(length, side, high + 0.95), 0.07, steel);
      for (const t of [0.04, 0.50, 0.96]) {
        const p = across(length * t, side, low + (high - low) * t);
        drawAssemblyMember(mesh, p, [p[0], p[1] + 0.95, p[2]], 0.07, steel);
      }
    }
  }
}

function siteRideEdge({ at, width, axis }, [station, y], side, raise = 0) {
  const [x, z] = at(station);
  return [x - Math.sin(axis) * side * width / 2, y + raise, z + Math.cos(axis) * side * width / 2];
}

function siteRideDeckFits(approach, outline) {
  const { planes } = siteDistrictRegion(outline), landing = approach.levels.at(-1);
  return [-1, 1].every(side => {
    const edge = siteRideEdge(approach,landing,side);
    return planes.every(plane => drawingDistance(edge,plane) <= 0.012 * Math.hypot(plane.x,plane.z));
  });
}

function drawSiteRideAccess(mesh, access, wood, steel, winter = false) {
  if (!access) return;
  const { at, width, axis, levels, stair, terrain, water } = access,
    edge = (node, side, raise = 0) => siteRideEdge(access, node, side, raise);
  mesh.mark(terrain ? 'Site_Attraction_Cut_Bank_Stairs' : stair ? 'Site_Attraction_Fitted_Stairs' : 'Site_Attraction_Fitted_Gangway',
    terrain ? 'Recessed access following the bank cut' : 'Site-fitted access and guardrails');
  for (let i = 1; i < levels.length; i++) {
    const previous = levels[i - 1], next = levels[i];
    mesh.quad(edge(previous, -1), edge(previous, 1), edge(next, 1), edge(next, -1), wood);
    if (next[0] - previous[0] < 1e-5) continue;
    for (const side of [-1, 1])
      drawAssemblyMember(mesh, edge(previous, side, -0.12), edge(next, side, -0.12), 0.13, steel);
  }
  drawSiteLobbyTie(mesh, access.tie, winter);
  if (terrain && access.cuts.length) {
    const wall = rgb('#aeb4b4'), cap = rgb('#bdc2bf');
    mesh.mark('Site_Attraction_Bank_Retaining_Walls', 'Concrete cheek walls continue the retaining edge at the stair cut');
    for (let i = 1; i < levels.length; i++) for (const side of [-1,1]) {
      const a = levels[i-1], b = levels[i];
      if (b[0] - a[0] < 1e-6) continue;
      const atEdge = station => edge(station, side * (1 + 0.16 / width)),
        p = atEdge(a), q = atEdge(b),
        top = ([x,y,z]) => [x, water.overlaps([x,z]) ? y : Math.max(y,siteTerrainHeight(terrain,x,z)), z],
        upperA = top(p), upperB = top(q);
      if (Math.max(upperA[1]-p[1],upperB[1]-q[1]) < 0.015) continue;
      mesh.quad(p,q,upperB,upperA,wall);
      mesh.quad(upperA,upperB,q,p,wall);
      drawAssemblyMember(mesh, upperA, upperB, 0.11, cap);
      mesh.quad(edge(a,side),edge(b,side),q,p,wall);
    }
  }
  mesh.mark('Site_Attraction_Ride_Approach_Guards', 'Continuous guards follow the stair flights and the landing');
  for (const side of [-1, 1]) {
    const hand = access.guardLevels ?? levels,
      [ox, oz] = at(0), c = Math.cos(axis), s = Math.sin(axis),
      postBase = ([x, , z]) => siteWalkHeight(levels, (x - ox) * c + (z - oz) * s);
    drawGuardRun(mesh, hand.map(point => edge(point, side)), steel, { postBase });
  }
}

function drawSiteSmallBoat(mesh, point, y, angle, length, color, wood, pitch = 0, kind = 'canoe', clearScreen = false) {
  const c = Math.cos(pitch), s = Math.sin(pitch);
  const at = (u, v, h) => {
    const [x, z] = siteLine(point, angle, v)(u * c - h * s);
    return [x, y + u * s + h * c, z];
  }, half = length / 2, electric = kind === 'electric',
    beam = length * (electric ? 0.181 : kind === 'rowboat' ? 0.17 : kind === 'kayak' ? 0.073 : 0.11),
    stern = electric ? beam * 0.78 : kind === 'rowboat' ? beam * 0.62 : 0, gunwale = electric ? 0.38 : 0.19,
    liner = kind === 'kayak' ? color : wood.map(value => value * 0.83),
    rim = [[-half, -stern], [-half * 0.62, -beam], [half * 0.54, -beam], [half, 0],
      [half * 0.54, beam], [-half * 0.62, beam], [-half, stern]];
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i], b = rim[(i + 1) % rim.length];
    mesh.quad(at(a[0], a[1], gunwale), at(b[0], b[1], gunwale), at(b[0] * 0.82, b[1] * 0.56, -0.08), at(a[0] * 0.82, a[1] * 0.56, -0.08), color);
    mesh.tri(at(b[0], b[1], gunwale - 0.04), at(a[0], a[1], gunwale - 0.04),
      at(0, 0, kind === 'kayak' ? 0.18 : electric ? 0.19 : 0.02), liner);
    mesh.line(at(a[0],a[1],gunwale + 0.01),at(b[0],b[1],gunwale + 0.01),wood);
    if (mesh.exploreDetail) drawAssemblyMember(mesh,at(a[0],a[1],gunwale),at(b[0],b[1],gunwale),.025,
      liner.map(value=>value*.79),.020);
  }
  if (electric) {
    // A shallow electric launch has a square transom, stern drive and a compact helm.
    const trim = rgb('#e3d7bb'), motor = rgb('#424d4e'), screen = rgb('#9bb8bb');
    for (const u of [-0.69, 0.68]) drawAssemblyMember(mesh, at(u,-0.46,0.38), at(u,0.46,0.38), 0.22, trim, 0.14);
    drawAssemblyMember(mesh, at(-1.70,0,0.05), at(-1.70,0,0.47), 0.25, motor, 0.19);
    drawAssemblyMember(mesh, at(0.31,0.22,0.22), at(0.31,0.22,0.63), 0.30, color, 0.25);
    const pane = [at(0.43,-0.10,0.56), at(0.43,0.49,0.56), at(0.24,0.44,0.85), at(0.24,-0.04,0.85)];
    if (clearScreen || mesh.exploreDetail) mesh.quad(...pane,screen,mesh.glass,0.40);
    else {
      mesh.quad(...pane,screen);
      mesh.quad(...pane.reverse(),screen);
    }
    drawAssemblyMember(mesh, at(0.24,-0.04,0.85), at(0.24,0.44,0.85), 0.027, trim);
    if (mesh.exploreDetail) {
      for (let i=0;i<pane.length;i++) drawAssemblyMember(mesh,pane[i],pane[(i+1)%pane.length],.021,motor);
      for (const side of [-1,1]) {
        const v=side*beam*.81;
        drawAssemblyMember(mesh,at(-.85,v,.37),at(-.85,v,.55),.025,trim);
        drawAssemblyMember(mesh,at(.91,v,.37),at(.91,v,.55),.025,trim);
        drawAssemblyMember(mesh,at(-.85,v,.55),at(.91,v,.55),.021,trim);
        drawAssemblyMember(mesh,at(-1.38,side*.30,.403),at(-1.21,side*.30,.403),.043,motor);
      }
      drawAssemblyMember(mesh,at(.311,.16,.615),at(.311,.32,.66),.034,motor);
    }
    return;
  }
  if (kind === 'kayak') {
    const ink = rgb('#424e4d'), point = (i, scale = 1) => at(0.44 * scale * Math.cos(i * TAU / 10), beam * 0.68 * scale * Math.sin(i * TAU / 10), 0.22);
    for (let i = 0; i < 10; i++) mesh.tri(at(0,0,0.222),point(i+1),point(i),ink);
    const paddle = rgb('#cf9d60');
    drawAssemblyMember(mesh, at(-0.84,0.15,0.26), at(0.87,0.10,0.26), 0.029, wood);
    drawAssemblyMember(mesh, at(-1.08,0.14,0.26), at(-0.82,0.15,0.26), 0.105, paddle, 0.027);
    drawAssemblyMember(mesh, at(0.85,0.10,0.26), at(1.11,0.09,0.26), 0.105, paddle, 0.027);
    return;
  }
  for (const station of [-0.24, 0.25]) {
    const u = half * station, v = beam * 0.86;
    mesh.quad(at(u - 0.10, -v, 0.22), at(u - 0.10, v, 0.22), at(u + 0.10, v, 0.22), at(u + 0.10, -v, 0.22), wood);
  }
  if (kind === 'rowboat') for (const side of [-1, 1]) {
    drawAssemblyMember(mesh, at(0.82,side*0.18,0.25), at(-0.65,side*0.24,0.25), 0.035, wood);
    mesh.quad(at(-0.59,side*0.21,0.26),at(-0.59,side*0.27,0.26),
      at(-0.99,side*0.31,0.26),at(-0.99,side*0.18,0.26),wood);
  }
}

function drawOceanMotionBoat(mesh, point, height, axis, pitch, shell, steel, wood) {
  const c = Math.cos(pitch), s = Math.sin(pitch),
    at = (u,v,h) => {
      const [x,z] = siteLine(point, axis, v)(u*c-h*s);
      return [x, height + u*s+h*c,z];
    },
    profile = [[-4.1,0.21,1.16],[-3.15,0.93,0.89],[-1.95,1.08,0.69],[-0.82,1.13,0.62],
      [0.82,1.11,0.62],[1.85,1.02,0.68],[3.10,0.78,0.93],[4.45,0.025,1.38]];
  for (let i = 1; i < profile.length; i++) {
    const [a, wa, ha] = profile[i-1], [b, wb, hb] = profile[i];
    for (const side of [-1,1]) {
      const doorway = side > 0 && Math.abs(a + b) < 0.04;
      mesh.quad(at(a,side*wa,doorway ? 0.43 : ha),at(b,side*wb,doorway ? 0.43 : hb),
        at(b,side*wb*0.55,0.12),at(a,side*wa*0.55,0.12),shell);
      if (!doorway)
        drawAssemblyMember(mesh, at(a,side*wa,ha),at(b,side*wb,hb),0.11,wood);
    }
    mesh.quad(at(a,-wa*0.87,0.42),at(b,-wb*0.87,0.42),at(b,wb*0.87,0.42),at(a,wa*0.87,0.42),wood);
  }
  for (const u of [-2.9,-1.9,-0.94,0.94,1.95,2.94]) {
    const facing = u < 0 ? 1 : -1;
    mesh.quad(at(u-0.27,-0.88,0.77),at(u+0.24,-0.88,0.77),at(u+0.24,0.88,0.77),at(u-0.27,0.88,0.77),wood);
    for (const side of [-1,1]) {
      drawAssemblyMember(mesh,at(u-0.23*facing,side*0.82,0.48),at(u-0.23*facing,side*0.82,1.31),0.085,steel);
      drawAssemblyMember(mesh,at(u-0.23*facing,side*0.82,1.11),at(u+0.25*facing,side*0.84,1.11),0.062,steel);
    }
    mesh.quad(at(u-0.23*facing,-0.83,0.77),at(u-0.23*facing,0.83,0.77),
      at(u-0.23*facing,0.83,1.27),at(u-0.23*facing,-0.83,1.27),shell);
  }
  for (const end of [-1,1]) {
    const length = end > 0 ? 4.22 : 3.94;
    drawAssemblyMember(mesh,at(end*length,0,0.64),at(end*length,0,1.48),0.12,steel);
    drawAssemblyMember(mesh,at(end*length,0,1.48),at(end*(length-0.53),0,1.78),0.13,wood);
  }
}

// The boarding interaction and the rendered cars read the same cycle and carriage positions.
function siteWheelPose(time) {
  const spokes = 22, phase = mod(time, 31), turn = Math.floor(time / 31) + coasterEase((phase - 5) / 26);
  return { spokes, phase, angle: turn * TAU / spokes, docked: phase < 5 };
}

function siteSwingBoatPose(ride, terrain, time, angle) {
  const { bank, to, from, at, water } = ride, banks = [bank, to + 2.1], middle = (from + to) / 2,
    axle = Math.max(water + 7.8, ...banks.map(station => siteTerrainHeight(terrain, ...at(0, station)) + 5.2)),
    phase = mod(time, 34), amplitude = coasterEase((phase-5)/9)*(1-coasterEase((phase-23)/6)),
    pitch = angle === undefined ? Math.sin((phase-5)*TAU/6.4)*amplitude*0.91 : clamp(angle,-0.91,0.91),
    arm = axle - water - 0.35, c = Math.cos(pitch), sin = Math.sin(pitch),
    center = at(arm*sin,middle), base = axle - arm*c,
    point = (along, across, height) => {
      const [x,z] = at((arm-height)*sin + along*c,middle+across);
      return [x,base + along*sin + height*c,z];
    };
  return { middle, banks, axle, phase, pitch, arm, center, base, point, docked: phase < 5 || phase >= 29 };
}

// Shared A-frame endpoints let the fitted stairs clear the built diagonals at walking height.
function siteSwingBoatBankFrame(ride, terrain, bank, axle) {
  const at = (along, y) => {
    const point = ride.at(along,bank);
    return [point[0],y ?? siteTerrainHeight(terrain,...point)+0.30,point[1]];
  }, head = at(0,axle), feet = [-4.9,4.9].map(along=>at(along)),
    shoulders = feet.map(foot=>drawingMix(foot,head,0.67));
  return { feet, members:[
    ...feet.map(foot=>[foot,head,0.43]),
    ...shoulders.map(shoulder=>[shoulder,at(0,axle-0.64),0.17]),
    [...shoulders,0.23]
  ] };
}

function siteSwingBoatApproachClear(ride, terrain, approach) {
  const { banks, axle } = siteSwingBoatPose(ride,terrain,0),
    walking = approach.levels.slice(1).flatMap(([b,high],i)=>{
      const [a,low] = approach.levels[i];
      if (b-a < 1e-6) return [];
      const point = (s,y) => { const [x,z] = approach.at(s); return [x,y,z]; };
      return [siteCoasterVolume(point(a,low),point(b,high),approach.width/2-0.15,0.05,2.10)];
    }),
    check = siteDistrictIndex(walking,4);
  for (const bank of banks) for (const [a,b,width] of siteSwingBoatBankFrame(ride,terrain,bank,axle).members) {
    const steps = Math.max(1,Math.ceil(Math.hypot(...sub(b,a))/0.46));
    for (let i=0; i<steps; i++) {
      const solid = siteCoasterVolume(drawingMix(a,b,i/steps),drawingMix(a,b,(i+1)/steps),width/2,width/2,width/2);
      if (check(solid).some(walk => solid.low < walk.high && solid.high > walk.low &&
          trimDrawingFace(solid.footprint.map(([x,z])=>[x,0,z]),walk.planes).length >= 3)) return false;
    }
  }
  return true;
}

// Boarding gates close before the boat leaves its landing on either renderer.
function siteSwingBoatGate(time) {
  const phase = mod(time,34);
  return phase < 5 || phase >= 29 ? coasterEase(Math.min(Math.abs(phase-5),Math.abs(phase-29))/0.8) : 0;
}

function siteCoasterTrainPose(coaster, time, trackPosition) {
  const { track, sections, frames, cars } = coaster, count = track.length;
  coaster.trainTiming ??= siteCoasterTiming(track,sections);
  function interval(values, value) {
    let a = 0, b = values.length - 1;
    while (b - a > 1) {
      const middle = (a + b) >> 1;
      if (values[middle] <= value) a = middle;
      else b = middle;
    }
    return a;
  }
  const { distances, times, total } = coaster.trainTiming, dwell = 6.5,
    phase = mod(time, times.at(-1) + dwell), elapsed = Math.max(0, phase - dwell), segment = interval(times, elapsed),
    distance = trackPosition === undefined
      ? distances[segment] + (distances[segment + 1] - distances[segment]) *
        (elapsed - times[segment]) / Math.max(1e-6, times[segment + 1] - times[segment])
      : total * clamp(trackPosition / 100,0,1);
  function car(index) {
    const carDistance = mod(distance + ((cars-1)/2 - index) * SITE_COASTER_CAR_PITCH, total),
      k = interval(distances, carDistance), next = (k + 1) % count,
      t = (carDistance - distances[k]) / Math.max(1e-6, distances[k + 1] - distances[k]),
      p = drawingMix(track[k], track[next], t), forward = unit(drawingMix(frames[k].forward, frames[next].forward, t)),
      blended = drawingMix(frames[k].side, frames[next].side, t),
      side = unit(sub(blended, forward.map(value => value * dot(blended, forward))));
    return { p, forward, side, up: cross(forward, side) };
  }
  return { car, docked: trackPosition === undefined ? phase < dwell : distance === 0 || distance === total };
}

// Native viewers bind separate rigid parts while the web still updates its contiguous moving buffer.
function markSiteMotionPart(mesh, layer, id, nativeMotion) {
  if (!nativeMotion) return;
  mesh.mark(layer);
  mesh.groups.at(-1).nativeMotion = id;
}

function drawSiteAttractions(mesh, plans, terrain, time, moving = false, wheelOBJ = null, winter = false, nativeMotion = false, poses, posePreview = false) {
  const steel = rgb('#54746a'), dark = rgb('#405b57'), wood = rgb('#b89a70'), concrete = rgb('#b9beb3'),
    accent = rgb('#b37661'), cream = rgb('#e2d8c4'), glass = rgb('#8aaeb0'), orange = rgb('#d2a267'),
    at3 = ([x, z], y) => [x, y, z],
    footing = (p, width) => {
      const h = siteTerrainHeight(terrain, ...p);
      siteRideBox(mesh, p, h - 0.24, width, 0.57, width, 0, concrete);
      return [p[0], h + 0.3, p[1]];
    },
    member = (a, b, width = 0.18, paint = steel) => drawAssemblyMember(mesh, a, b, width, paint);
  if (plans.wheel) {
    const p = plans.wheel, rotor = (x, y, depth = 0) => at3(p.at(x, p.center + depth), p.y + y),
      r = SITE_WHEEL_RADIUS, { spokes, phase, angle: cycleAngle } = siteWheelPose(time),
      angle = poses ? poses.wheel * Math.PI / 180 : cycleAngle;
    if (!moving) {
      mesh.mark('Site_Attraction_River_Wheel_Structure', 'Dry south-bank trussed cantilever and axle');
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1, a = footing(p.piers[i], 3.15), b = footing(p.piers[i + 2], 3.15),
          end = nativeMotion ? rotor(side*0.64,0,-3.32) : rotor(0,0,side*1.85),
          shoulder = at3(p.at(side * 6.5, p.bank - 2), p.y + 1.45);
        member(a, shoulder, 0.82); member(b, shoulder, 0.65); member(shoulder, end, 0.81);
        for (const t of [0.26, 0.5, 0.74]) {
          const at = (u, q) => a.map((value, j) => value + (shoulder[j] - value) * u + (b[j] - value) * q * (1 - u));
          member(at(t - 0.17, 0), at(t + 0.03, 1), 0.28);
          member(at(t - 0.17, 1), at(t + 0.03, 0), 0.24);
        }
      }
      member(rotor(0, 0, -5), rotor(0, 0, 5), 1.35, dark);
      if (nativeMotion) for (const bearingDepth of [-4.12,-3.32]) {
        const bearing = rotor(0,-0.13,bearingDepth);
        siteRideBox(mesh,[bearing[0],bearing[2]],bearing[1]-0.74,1.38,1.52,1.62,p.normal,steel);
        for (const x of [-0.48,0.48]) for (const offset of [-0.41,0.41]) {
          const bolt = rotor(x,-0.72,bearingDepth+offset);
          siteRideBox(mesh,[bolt[0],bolt[2]],bolt[1],0.13,0.105,0.15,p.normal,dark);
        }
      }
      // The boarding platform approaches the side of a cabin and the step extends only during the stop.
      const bank = p.at(0, p.from - 3.2);
      drawSiteRideAccess(mesh, p.approach, wood, steel, winter);
      mesh.mark('Site_Attraction_River_Wheel_Boarding', 'Fixed side boarding landing outside the paddle sweep');
      const landing = STUDIO_WHEEL_LANDING;
      siteRideBox(mesh,p.at(0,p.center-landing),p.water,SITE_WHEEL_LANDING_WIDTH,.476,2*SITE_WHEEL_LANDING_HALF_DEPTH,p.normal,wood);
      for (const side of [-1, 1]) {
        const a = p.at(side*1.21,p.center-landing-0.62), b = p.at(side*1.21,p.center-landing+0.62);
        member(at3(a, p.water + 1.51), at3(b, p.water + 1.51), 0.071);
        member(at3(a, p.water + 0.46), at3(a, p.water + 1.51), 0.071);
        member(at3(b, p.water + 0.46), at3(b, p.water + 1.51), 0.071);
        const target = p.at(side*.65,p.center-landing);
        drawSiteRideDownlight(mesh,at3(p.at(side*1.11,p.center-landing-0.37),p.water+1.49),target,p.normal,side+1,
          { size:.23,length:.50,width:.51,intensity:.43,surface:()=>p.water+.476,
            accepts:point=>Math.hypot(...sub(target,point))<.62 });
      }
      if (winter) drawSiteWheelIceProtection(mesh, p, terrain);
      mesh.mark('Site_Attraction_River_Wheel_Control');
      siteRideBox(mesh, p.at(0, p.bank - 3.2), siteTerrainHeight(terrain, ...bank), 2.2, 1.9, 2.2, p.normal, accent);
    } else {
      mesh.mark('Site_Attraction_River_Wheel_Rotor', 'Paddle wheel, clutch hub and level gondolas');
      markSiteMotionPart(mesh, 'Site_Attraction_River_Wheel_Rotor', 'wheel', nativeMotion);
      if (wheelOBJ && !nativeMotion) {
        const c = Math.cos(angle), s = Math.sin(angle);
        for (const face of wheelOBJ.faces) mesh.tri(...face.map(i => {
          const [x, y, z] = wheelOBJ.points[i];
          return rotor(x * c - y * s, x * s + y * c, z);
        }), steel);
      } else for (let i = 0; i < spokes; i++) {
        const a = angle+TAU*i/spokes-(nativeMotion ? Math.PI/2 : 0), b = a+TAU/spokes,
          at = (radius, t, depth) => rotor(radius * Math.cos(t), radius * Math.sin(t), depth);
        for (const side of [-1, 1]) {
          const depth = nativeMotion ? side*2.15 : side;
          member(at(r, a, depth), at(r, b, depth), 0.32);
          member(rotor(0, 0, depth), at(r, a, depth), 0.23);
          member(at(r * 0.57, a, depth), at(r, b, depth), 0.16);
          if (nativeMotion) {
            const pivot = at(STUDIO_WHEEL_CABIN_RADIUS,a,depth);
            member(pivot,at(r,a,depth),0.27,dark);
            member(pivot,at(r,b,depth),0.19);
            siteRideBox(mesh,[pivot[0],pivot[2]],pivot[1]-0.25,0.44,0.50,0.52,p.tangent,dark);
            // Split the decorative paddles to keep the central opening clear of the gondolas.
            mesh.quad(at(r-0.27,a,side*1.72),at(r+1.55,a+0.016,side*1.72),
              at(r+1.55,a+0.016,side*2.49),at(r-0.27,a,side*2.49),orange);
          }
        }
        if (!nativeMotion)
          mesh.quad(at(r - 0.3, a, -1.6), at(r + 1.9, a + 0.015, -1.6), at(r + 1.9, a + 0.015, 1.6), at(r - 0.3, a, 1.6), orange);
      }
      for (let i = 0; i < spokes; i++) {
        markSiteMotionPart(mesh, 'Site_Attraction_River_Wheel_Gondola', `wheel-cabin-${i}`, nativeMotion);
        const t = angle + TAU * i / spokes - Math.PI / 2, radius = nativeMotion ? STUDIO_WHEEL_CABIN_RADIUS : r-1.7,
          axle = rotor(radius*Math.cos(t),radius*Math.sin(t)), [x, y, z] = axle,
          deck = Math.max(p.water+0.022,y-(nativeMotion ? STUDIO_WHEEL_CABIN_DROP : 2.25)), center = [x,z],
          body = i % 3 === 0 ? accent : i % 3 === 1 ? cream : orange;
        if (nativeMotion) {
          const pin = side => rotor(radius*Math.cos(t),radius*Math.sin(t),side);
          member(pin(-2.15),pin(2.15),0.18,dark);
          for (const side of [-1,1]) {
            const top = pin(side*0.27), roof = siteLine(center,p.normal)(side*0.42);
            member(top,at3(roof,deck+2.57),0.13,steel);
            siteRideBox(mesh,[top[0],top[2]],y-0.16,0.29,0.32,0.31,p.tangent,steel);
          }
        } else member(axle, [x, deck + 2.59, z], 0.16, dark);
        const portal = p.normal + Math.PI - Math.PI / 9;
        const point = (row, i) => {
          const t = portal + i * TAU / 9, [height, radius] = row;
          return [x + radius * Math.cos(t), deck + height, z + radius * Math.sin(t)];
        }, rings = [[0,0.18],[0.27,0.93],[0.78,1.34],[1.43,1.43],[2.12,1.21],[2.59,0.49],[2.68,0.04]];
        for (let band = 0; band < rings.length - 1; band++) for (let j = 0; j < 9; j++) {
          const low = rings[band], high = rings[band + 1],
            corners = [point(low, j + 1), point(low, j), point(high, j), point(high, j + 1)];
          const door = j === 0 && band >= 1 && band <= 3;
          if (band >= 2 && band <= 3) mesh.quad(...corners,glass,mesh.glass,0.44);
          else mesh.quad(...corners,door ? rgb('#729296') : body);
          if (door || band >= 2 && band <= 3) {
            mesh.line(corners[1], corners[2], steel);
            mesh.line(corners[2], corners[3], steel);
          }
        }
        if (nativeMotion) {
          // The floor follows the shell's section at the sill. Its two fans
          // cap a shallow deck and give the bench frames a continuous bearing.
          for (let j = 0; j < 9; j++) {
            mesh.tri(at3(center,deck+0.448),point([0.448,1.080],j+1),point([0.448,1.080],j),wood);
            mesh.tri(at3(center,deck+0.357),point([0.357,0.998],j),point([0.357,0.998],j+1),steel);
          }
          // Thin steel glazing retainers and a sill stay clear of the seated sightline.
          for (let j = 0; j < 9; j++) {
            member(point(rings[2],j),point(rings[3],j),0.047,dark);
            member(point(rings[3],j),point(rings[4],j),0.041,dark);
            for (const height of [2,4]) member(point(rings[height],j),point(rings[height],j+1),0.057,steel);
          }
          for (const side of [-1,1]) {
            const seat = siteLine(center,p.tangent)(side*0.62);
            for (const across of [-0.38,0.38])
              siteRideBox(mesh,siteLine(seat,p.tangent,across)(0),deck+0.446,0.075,0.30,0.31,p.tangent,dark);
            siteRideBox(mesh,seat,deck+0.74,1.06,0.09,0.43,p.tangent,wood);
            siteRideBox(mesh,siteLine(seat,p.tangent)(side*0.18),deck+0.81,1.03,0.46,0.055,p.tangent,wood);
          }
          drawFixedRideMarker(mesh,at3(center,deck+2.57),p.tangent,i,0.44);
        } else siteRideBox(mesh, center, deck + 0.328, 1.7, 0.12, 1.95, p.tangent, wood);
        // Spread a warm colour sequence through the eaves of the level cabins.
        for (const side of [-1,1])
          drawFixedRideMarker(mesh,[x+side*1.27*Math.cos(p.tangent),deck+2.13,z+side*1.27*Math.sin(p.tangent)],p.tangent,i,0.23);
      }
      // Geometry stays constant during animation so the dynamic buffer can update in place.
      mesh.mark('Site_Attraction_River_Wheel_Boarding_Step', 'Retractable threshold synchronized to the stopped gondola');
      markSiteMotionPart(mesh, 'Site_Attraction_River_Wheel_Boarding_Step', 'wheel-step', nativeMotion);
      const extension = !nativeMotion && !wheelOBJ && phase < 5 ? Math.min(1,phase*2.93,(5-phase)*2.93) : 0,
        start = p.center-STUDIO_WHEEL_LANDING+.06;
      siteRideBox(mesh,p.at(0,start+extension*SITE_WHEEL_STEP_TRAVEL[0]),p.water+.30,1.02,.104,1.36,p.normal,dark);
      markSiteMotionPart(mesh,'Site_Attraction_River_Wheel_Boarding_Step','wheel-step-tip',nativeMotion);
      siteRideBox(mesh,p.at(0,start+.02+extension*SITE_WHEEL_STEP_TRAVEL[1]),p.water+.404,.94,.058,.98,p.normal,wood);
    }
  }
  for (const [rideIndex, coaster] of (plans.coasters ?? [plans.coaster]).filter(Boolean).entries()) {
    const { track, frames, sections, structure, approach, station, stationAngle, stationLength } = coaster,
      count = track.length, at = i => track[mod(i, count)],
      rail = rgb('#cd7058'), spine = rgb('#485a5b'), framePaint = rgb('#627c74'),
      bearingPaint = rgb('#899c94'), supportPaint = rgb('#4f7772'), bracingPaint = rgb('#66817b'),
      project = (p, { forward, side, up }, length, width, height) => p.map((value, i) =>
        value + forward[i] * length + side[i] * width + up[i] * height),
      circle = Array.from({ length: 6 }, (_, i) => [Math.cos(i * TAU / 6), Math.sin(i * TAU / 6)]),
      ring = (p, frame, width, height, radius) => circle.map(([c,s]) =>
        project(p, frame, 0, width + c * radius, height + s * radius));
    function skin(a, b, paint) {
      for (let i = 0; i < a.length; i++) {
        const next = (i + 1) % a.length;
        mesh.quad(a[i], a[next], b[next], b[i], paint);
      }
    }
    function tube(a, b, width, paint, capped = false) {
      const direction = sub(b, a);
      if (Math.hypot(...direction) < 1e-6) return;
      const forward = unit(direction), side = unit(cross(forward, Math.abs(forward[1]) > 0.95 ? [1,0,0] : [0,1,0])),
        frame = { forward, side, up: cross(forward, side) },
        start = ring(a, frame, 0, 0, width / 2), end = ring(b, frame, 0, 0, width / 2);
      skin(start, end, paint);
      if (capped) for (let i = 1; i + 1 < start.length; i++) {
        mesh.tri(start[0], start[i + 1], start[i], paint);
        mesh.tri(end[0], end[i], end[i + 1], paint);
      }
    }
    if (!moving) {
      mesh.mark('Site_Attraction_Coaster_Track', 'Continuous steel running rails and tubular spine');
      // Use the same section at each joint so the three tubes stay continuous through banks and inversions.
      for (const [width, height, radius, paint] of [[-0.53,0,0.14,rail], [0.53,0,0.14,rail], [0,-0.70,0.225,spine]]) {
        const sections = track.map((point, i) => ring(point, frames[i], width, height, radius));
        sections.forEach((section, i) => skin(section, sections[(i + 1) % count], paint));
      }
      for (let i = 0; i < count; i++) {
        const railPoint = (s, y) => project(track[i], frames[i], 0, s, y), weld = railPoint(0,-0.61);
        member(railPoint(-0.55,-0.08), railPoint(0.55,-0.08), 0.11, framePaint);
        for (const side of [-1,1]) member(railPoint(side * 0.46,-0.1), weld, 0.11, framePaint);
      }
      mesh.mark('Site_Attraction_Coaster_Track_Lights','Small recessed lamps under the running rails and shielded downlights above dry ground');
      let spacing = 4.5, washSpacing = 22, lamp = 0;
      for (let i=0;i<count;i++) {
        if (i) {
          const step = Math.hypot(...sub(track[i],track[i-1]));
          spacing += step;
          washSpacing += step;
        }
        if (spacing < 4.5 || sections[i] === 'station') continue;
        spacing = 0;
        const frame = frames[i], axis = Math.atan2(frame.forward[2],frame.forward[0]),
          fixing = project(track[i],frame,0,0,-.70), x = fixing[0], z = fixing[2],
          beneath = [x,Math.min(fixing[1]-.23,track[i][1]-.24),z];
        member(fixing,beneath,.085,framePaint);
        const ground = (a,b)=>siteTerrainHeight(terrain,a,b),
          drop = beneath[1]-ground(x,z), dry = point=>!plans.water.overlaps(point,.9);
        if (plans.water && washSpacing >= 22 && drop > 6 && drop < 17 &&
            frame.up[1] > .62 && !plans.water.overlaps([x,z],3.1)) {
          drawSiteRideDownlight(mesh,beneath,[x,z],axis,lamp++,
            { size:.34,length:2.5,width:1.8,intensity:.29,surface:ground,accepts:dry,accent:true });
          washSpacing = 0;
        } else drawFixedRideMarker(mesh,beneath,axis,lamp++,.18);
      }
      // A visible chain trough and service stair distinguish the lift from the gravity-driven rails.
      for (const kind of ['lift','brakes']) {
        const lift = kind==='lift';
        mesh.mark(lift ? 'Site_Attraction_Coaster_Lift' : 'Site_Attraction_Coaster_Brakes',
          lift ? 'Chain trough and inspection walkway on the lift hill' : 'Return brake fins and friction drives');
        const guards = [];
        let active = null;
        for (let i=0;i<count;i++) {
          const j = (i+1)%count;
          if (sections[i]!==kind || sections[j]!==kind) {
            active = null;
            continue;
          }
          const p = (k,v,y) => project(track[k],frames[k],0,v,y);
          if (lift) {
            member(p(i,0,-0.14),p(j,0,-0.14),0.22,spine);
            member(p(i,0,0.04),p(j,0,0.04),0.071,cream);
            mesh.quad(p(i,0.76,-0.25),p(j,0.76,-0.25),p(j,1.28,-0.25),p(i,1.28,-0.25),framePaint);
            if (!active) guards.push(active = [p(i,1.27,0.45)]);
            active.push(p(j,1.27,0.45));
            if (i%2===0) member(p(i,1.27,-0.25),p(i,1.27,0.45),0.060,framePaint);
          } else {
            for (const side of [-0.13,0.13]) member(p(i,side,0.055),p(j,side,0.055),0.12,spine);
          }
        }
        if (guards.length > 1 && Math.hypot(...sub(guards[0][0], guards.at(-1).at(-1))) < 1e-6)
          guards[0] = [...guards.pop().slice(0, -1), ...guards[0]];
        for (const points of guards) drawHandrailRun(mesh, points, framePaint, 0.055, false);
      }
      const supportMember = ({ a, b, width, role }) => {
        if (role === 'leg' || role === 'brace') tube(a, b, width, role === 'leg' ? supportPaint : bracingPaint, role === 'leg');
        else member(a, b, width, role === 'web' ? bracingPaint : supportPaint);
      };
      mesh.mark('Site_Attraction_Coaster_Bents', 'Tubular teal piers and fitted braced bearings on concrete footings');
      for (const { feet, footingWidth, members } of structure.bents) {
        for (const [x,y,z] of feet) {
          siteRideBox(mesh, [x,z], y - 0.37, footingWidth, 0.59, footingWidth, 0, concrete);
          siteRideBox(mesh, [x,z], y + 0.19, footingWidth * 0.66, 0.042, footingWidth * 0.66, 0, supportPaint);
        }
        members.forEach(supportMember);
      }
      if (structure.spans.length) {
        mesh.mark('Site_Attraction_Coaster_Transfer_Trusses', 'Supported crossing trusses with clear ground approaches');
        for (const { members } of structure.spans) members.forEach(supportMember);
      }

      const [accessEnd, level] = approach.levels.at(-1), length = stationLength ?? 7.2,
        [x, y, z] = track[0], heading = frames[0].forward, axisOffset = [-Math.sin(stationAngle), Math.cos(stationAngle)],
        side = Math.sign(dot(sub(station, [x,z]), axisOffset)) || 1, outer = siteLine(station, stationAngle, side * 0.86),
        entrance = approach.at(accessEnd), railCenter = outer(0), alongAxis = [heading[0], heading[2]],
        accessAxis = [Math.cos(approach.axis), Math.sin(approach.axis)],
        crossing = dot(accessAxis,axisOffset),
        shift = Math.abs(crossing)>0.14 ? dot(sub(railCenter,entrance),axisOffset)/crossing : 0,
        gate = dot(sub(entrance,station),alongAxis) + shift*dot(accessAxis,alongAxis),
        gateHalf = approach.width / (2*Math.max(0.4,Math.abs(crossing))) + 0.42;
      mesh.mark('Site_Attraction_Coaster_Station', 'Covered side-loading platform and fitted approach');
      siteRideBox(mesh, station, level - 0.25, 2.0, 0.25, length, stationAngle, wood);
      siteRideBox(mesh, siteLine(station,stationAngle,-side*0.91)(0),level,0.12,0.022,length,stationAngle,cream);
      // A raised ridge and a shallow overhang identify the boarding shed from the path.
      const roof = (u,v,h) => at3(siteLine(station,stationAngle,v)(u),y+h), eave=length/2+0.23;
      for (const side of [-1,1]) {
        mesh.quad(roof(-eave,side*1.19,2.68),roof(eave,side*1.19,2.68),roof(eave,0,3.12),roof(-eave,0,3.12),spine);
        member(roof(-eave,side*1.19,2.66),roof(eave,side*1.19,2.66),0.083,framePaint);
      }
      member(roof(-eave,0,3.12),roof(eave,0,3.12),0.12,framePaint);
      // Put the coaster's colour rhythm under the station canopy.
      for (let i=0, lights=Math.max(3,Math.min(8,Math.round(length/2.7))); i<lights; i++) {
        const along = length*((i+0.5)/lights-0.5);
        member(roof(along,side*1.18,2.66),roof(along,side*0.82,2.66),0.04,framePaint);
        const target = siteLine(station,stationAngle,side*.20)(along);
        drawSiteRideDownlight(mesh,roof(along,side*.76,2.64),target,stationAngle,i,
          { size:.35,length:1.7,width:.83,intensity:.64,surface:()=>level,
            accepts:point=>Math.abs(dot(sub(point,station),alongAxis))<length/2 &&
              Math.abs(dot(sub(point,station),axisOffset))<.94 });
      }
      for (const along of [-length * 0.43, 0, length * 0.43]) {
        if (Math.abs(along - gate) < gateHalf) continue;
        const base = outer(along), head = at3(base, y + 2.65), ground = siteTerrainHeight(terrain, ...base);
        member(at3(base, level - 0.22), head, 0.17, framePaint);
        member(at3(base, level - 0.28), at3(base, Math.min(ground, level - 0.29)), 0.19, framePaint);
        member(head, at3(siteLine(station, stationAngle, -side * 0.89)(along), y + 2.65), 0.13, framePaint);
      }
      const edge = length * 0.47;
      const ends = [-1, 1].map(exit => siteRideEdge(approach, [accessEnd, level], exit)).sort((p, q) =>
          dot([p[0] - q[0], p[2] - q[2]], alongAxis)),
        onPlatform = ([a, , b]) => {
          const delta = [a - station[0], b - station[1]];
          return Math.abs(dot(delta, alongAxis)) <= length / 2 + 0.03 && Math.abs(dot(delta, axisOffset)) <= 1.03;
        };
      for (const [i, [from,to]] of [[-edge, Math.min(edge, gate - gateHalf)], [Math.max(-edge, gate + gateHalf), edge]].entries()) {
        if (to - from < 0.15) continue;
        const points = [at3(outer(from), level), at3(outer(to), level)], end = ends[i];
        if (onPlatform(end) && Math.hypot(...sub(end, points[1 - i])) < 1.65) points.splice(i ? 0 : 2, 0, end);
        drawHandrailRun(mesh, points.map(([a, b, c]) => [a, b + 1.10, c]), framePaint, 0.073);
        for (const along of [from, to]) member(at3(outer(along),level), at3(outer(along),level + 1.10), 0.061, framePaint);
      }
      drawSiteRideAccess(mesh, approach, wood, steel, winter);
      if (nativeMotion) for (const along of [-length*0.48, length*0.48]) {
        // Guard the closed end of the deck and leave the real stair entry clear of a crossbar.
        if (Math.sign(along) * dot(sub(approach.at(0),station),alongAxis) > length/2) continue;
        const gateEnd = at3(outer(along),level+0.91), trackEnd = at3(siteLine(station,stationAngle,-side*0.72)(along),level+0.91);
        member(gateEnd,trackEnd,0.045,dark);
        member(at3(outer(along),level),gateEnd,0.075,framePaint);
        siteRideBox(mesh,outer(along),level+0.97,0.18,0.16,0.18,stationAngle,steel);
      }
    } else {
      const train = siteCoasterTrainPose(coaster, time, poses?.coaster);
      mesh.mark('Site_Attraction_Coaster_Cars', 'Poly Nation train with teal frames, timber bands and programme colours');
      let previousHitch;
      const cars = coaster.cars, programmeColours = PROGRAMS.map(({ color }) => rgb(color)),
        leadPaint = rgb('#274f48'), carPaint = rgb('#416c60'), timber = rgb('#af8052'), badgePaint = rgb('#e9dcc3');
      for (let i = 0; i < cars; i++) {
        markSiteMotionPart(mesh, 'Site_Attraction_Coaster_Cars', `coaster-${rideIndex}-${i}`, nativeMotion);
        const { p, ...frame } = train.car(i), car = (u,v,h) => project(p,frame,u,v,h),
          shell = i === 0 ? leadPaint : carPaint, inlay = programmeColours[i % programmeColours.length];
        if (posePreview) {
          const a = car(-.69,-.53,.17), b = car(.69,-.48,.17), c = car(.69,.48,.17), d = car(-.69,.53,.17),
            e = car(-.67,-.56,.63), f = car(.61,-.48,.53), g = car(.61,.48,.53), h = car(-.67,.56,.63);
          mesh.quad(a,b,f,e,shell);
          mesh.quad(c,d,h,g,shell);
          mesh.quad(b,c,g,f,inlay);
          mesh.quad(d,a,e,h,shell);
          mesh.quad(e,f,g,h,timber);
          continue;
        }
        if (previousHitch) tube(car(0.70,0,0.27), previousHitch, 0.105, spine);
        previousHitch = car(-0.70,0,0.27);
        mesh.quad(car(-0.69,-0.53,0.17),car(-0.69,0.53,0.17),car(0.67,0.53,0.17),car(0.67,-0.53,0.17),spine);
        for (const half of [-1,1]) {
          // The ends are tapered like the modules. Keep the timber band flush with the side skin.
          const sidePanel = (u,h) => {
            const low = drawingMix([-0.69,0.53,0.17],[0.69,0.48,0.17],u),
              top = drawingMix([-0.67,0.56,0.63],[0.61,0.48,0.53],u), [x,v,y] = drawingMix(low,top,h);
            return car(x,half*v,y);
          };
          const cladding = (a,b,paint) => mesh.quad(sidePanel(0,a),sidePanel(1,a),sidePanel(1,b),sidePanel(0,b),paint);
          cladding(0,0.28,shell);
          cladding(0.28,0.64,timber);
          cladding(0.64,0.82,inlay);
          cladding(0.82,1,shell);
          tube(car(-0.67,half*0.56,0.64),car(0.62,half*0.48,0.54),0.054,badgePaint);
          for (const axle of [-0.43,0.43]) {
            const runner = nativeMotion ? 0.256 : 0.13;
            tube(car(axle,half*0.47,runner),car(axle,half*0.60,runner),0.27,spine,true);
            if (nativeMotion) {
              // Captured bogies put a guide roller beside each rail and a second wheel under it.
              tube(car(axle,half*0.51,-0.19),car(axle,half*0.63,-0.19),0.137,dark,true);
              tube(car(axle+0.08,half*0.724,-0.05),car(axle+0.08,half*0.724,0.05),0.115,spine,true);
              tube(car(axle,half*0.68,-0.19),car(axle,half*0.68,runner),0.066,bearingPaint,true);
              tube(car(axle,half*0.58,runner),car(axle,half*0.68,runner),0.084,bearingPaint,true);
              tube(car(axle,half*0.61,-0.19),car(axle,half*0.68,-0.19),0.074,bearingPaint,true);
              tube(car(axle,half*0.685,0.023),car(axle+0.08,half*0.724,0.059),0.058,bearingPaint,true);
            }
          }
          mesh.quad(car(-0.42,half*0.07,0.69),car(-0.42,half*0.43,0.69),
            car(-0.56,half*0.43,1.05),car(-0.56,half*0.07,1.05),dark);
          if (nativeMotion) {
            const bar = (u,w,h) => car(u,half*w,h);
            tube(bar(-0.33,0.45,0.64),bar(0.08,0.43,0.80),0.065,framePaint);
            tube(bar(0.08,0.43,0.80),bar(0.18,0.20,0.81),0.065,framePaint);
            tube(bar(0.18,0.20,0.81),bar(0.08,0.065,0.80),0.078,dark);
            tube(bar(0.08,0.065,0.80),bar(-0.33,0.055,0.64),0.061,framePaint);
          } else tube(car(-0.29,half*0.08,0.72),car(-0.06,half*0.42,0.61),0.09,framePaint);
        }
        mesh.quad(car(0.69,-0.48,0.17),car(0.69,0.48,0.17),car(0.61,0.48,0.53),car(0.61,-0.48,0.53),shell);
        mesh.quad(car(-0.69,-0.53,0.17),car(-0.69,0.53,0.17),car(-0.67,0.56,0.63),car(-0.67,-0.56,0.63),shell);
        if (nativeMotion) for (const side of [-1,1]) {
          // Small screened running lights in the side sill follow the train.
          // Opaque bodywork above them keeps the brighter face below the window line.
          const sill = (u,h,depth = 0) => car(u,side*(0.588-0.056*(u+0.45)+depth),h);
          mesh.quad(sill(-0.45,0.38),sill(0.08,0.38),sill(0.08,0.455),sill(-0.45,0.455),
            RIDE_LENS_PALETTE[i%4],mesh.solid,RIDE_LENS);
          mesh.quad(sill(-0.48,0.455),sill(0.11,0.455),sill(0.11,0.47,0.035),sill(-0.48,0.47,0.035),shell);
        }
        if (i === 0) {
          // A ring of programme colours echoes the core and the Poly Nation mark on the lead car.
          const badge = (angle,radius) => {
            const y = 0.36 + radius * Math.sin(angle);
            return car(0.696 - (y - 0.17) * (0.08 / 0.36), radius * Math.cos(angle), y);
          };
          programmeColours.forEach((paint, j) => {
            const a = j * TAU / programmeColours.length, b = (j + 0.86) * TAU / programmeColours.length;
            mesh.quad(badge(a,0.14),badge(b,0.14),badge(b,0.081),badge(a,0.081),paint);
            mesh.tri(badge(a,0),badge(a,0.047),badge((j + 1) * TAU / programmeColours.length,0.047),badgePaint);
          });
        }
      }
    }
  }
  drawSiteBumpers(mesh, plans.bumpers, time, moving, winter, nativeMotion);
  for (const [rideIndex, p] of (plans.swings ?? []).filter(Boolean).entries()) {
    const { middle, banks, axle: y, pitch, arm, center, base, point: boat } =
      siteSwingBoatPose(p, terrain, time, poses ? poses.ocean * Math.PI / 180 : undefined),
      pivot = side => at3(p.at(0, middle + side * 0.86), y), landing = p.landing;
    if (!moving) {
      // Keep the side frames on dry ground. The axle spans between them above the boat's sweep.
      mesh.mark('Site_Attraction_Canal_Swing_Structure', 'Two bank-side A-frames and an overhead axle');
      for (const bank of banks) {
        const frame = siteSwingBoatBankFrame(p,terrain,bank,y);
        for (const [x,foot,z] of frame.feet) {
          footing([x,z],1.27);
          siteRideBox(mesh,[x,z],foot-0.03,0.72,0.14,0.78,p.tangent,dark);
        }
        for (const [i,[a,b,width]] of frame.members.entries()) member(a,b,width,i < 2 ? steel : dark);
        siteRideBox(mesh,p.at(0,bank),y-0.44,0.63,0.90,0.84,p.tangent,dark);
      }
      const axle = bank => at3(p.at(0,bank),y),
        chord = (bank, side) => at3(p.at(side*0.65,bank),y+1.25);
      member(axle(banks[0]),axle(banks[1]),0.42,dark);
      for (const side of [-1,1]) member(chord(banks[0],side),chord(banks[1],side),0.24,steel);
      for (let i = 0, bays = Math.max(4,Math.ceil((banks[1]-banks[0])/2.3)); i < bays; i++) {
        const a = banks[0] + (banks[1]-banks[0])*i/bays, b = banks[0] + (banks[1]-banks[0])*(i+1)/bays;
        for (const side of [-1,1]) member(chord(i % 2 ? a : b,side),axle(i % 2 ? b : a),0.15,steel);
        member(chord(a,-1),chord(a,1),0.15,dark);
        member(chord(a,i % 2 ? -1 : 1),chord(b,i % 2 ? 1 : -1),0.12,steel);
      }
      member(chord(banks[1],-1),chord(banks[1],1),0.15,dark);
      drawSiteRideAccess(mesh, p.approach, wood, steel, winter);
      mesh.mark('Site_Attraction_Canal_Swing_Boarding', 'Fixed dock floor and rails outside the swing envelope');
      siteRideBox(mesh, landing, p.water, SITE_SWING_LANDING_WIDTH, .45, SITE_SWING_LANDING_LENGTH, p.tangent, dark);
      siteRideBox(mesh, landing, p.water+.45, SITE_SWING_LANDING_WIDTH, .19, SITE_SWING_LANDING_LENGTH, p.tangent, wood);
      const gateSide = middle - 1.35, top = p.water + 1.62;
      for (const [from,to] of [[-3.50,-0.89],[0.89,3.50]]) {
        member(at3(p.at(from,gateSide),top),at3(p.at(to,gateSide),top),0.065,dark);
        for (const end of [from,to]) member(at3(p.at(end,gateSide),p.water+0.64),at3(p.at(end,gateSide),top),0.08,dark);
      }
      mesh.mark('Site_Attraction_Swing_Boat_Shielded_Lights', 'Low boarding markers recessed behind their hoods');
      for (const s of [-3.1, 3.1]) {
        const marker = siteLine(landing, p.tangent, 0.58)(s);
        const centre = siteLine(landing,p.tangent,.15)(s*.88);
        drawSiteRideDownlight(mesh,at3(marker,p.water+.98),centre,p.tangent,s<0 ? 0 : 3,
          { size:.25,length:.88,width:.41,intensity:.41,surface:()=>p.water+.64,
            accepts:point=>Math.hypot(...sub(centre,point))<.83 });
      }
      if (p.control) {
        mesh.mark('Site_Attraction_Swing_Boat_Control');
        siteRideBox(mesh, p.control, siteTerrainHeight(terrain,...p.control), 1.75, 2.25, 1.8, p.tangent, steel);
      }
    } else {
      mesh.mark('Site_Attraction_Canal_Swing_Boat', 'Swing boat and pivot arms');
      markSiteMotionPart(mesh, 'Site_Attraction_Canal_Swing_Boat', `boat-${rideIndex}`, nativeMotion);
      for (const side of [-1,1]) {
        siteRideBox(mesh,p.at(0,middle+side*0.86),y-0.25,0.38,0.50,0.52,p.tangent,dark);
        const joint = boat(0,side*0.92,arm*0.36);
        member(pivot(side),joint,0.26,dark);
        for (const u of [-1.55,1.55]) member(joint,boat(u,side*0.91,0.57),0.21,steel);
      }
      drawOceanMotionBoat(mesh, center, base, p.tangent, pitch, accent, steel, cream);
      if (nativeMotion) for (const side of [-1,1]) {
        member(boat(-2.82,side*0.72,0.38),boat(2.82,side*0.72,0.38),0.075,dark);
        for (const along of [-2.34,-1.16,0,1.16,2.34])
          member(boat(along,side*0.70,0.47),boat(along,side*0.74,0.77),0.037,steel);
      }
      for (const [i, along] of [-3.13,-1.17,0.71,2.71].entries()) for (const side of [-1,1]) {
        // A level bracket keeps the hood opening down through the boat's swing.
        drawFixedRideMarker(mesh,boat(along,side*0.79,1.08),p.tangent,i,0.20);
      }
      // The dock stays outside the hull. Only the hinged threshold reaches across during boarding.
      const open = poses?.ocean ? 0 : siteSwingBoatGate(time), atGate = (u,v,h) => at3(p.at(u,middle+v),p.water+h);
      markSiteMotionPart(mesh,'Site_Attraction_Canal_Swing_Boarding',`boat-${rideIndex}-threshold`,nativeMotion);
      mesh.quad(atGate(-0.68,-1.36,0.66),atGate(0.68,-1.36,0.66),
        atGate(0.68,-1.36+0.30*open,0.96-0.18*open),atGate(-0.68,-1.36+0.30*open,0.96-0.18*open),wood);
      // The side gates swing back over the fixed dock as the threshold comes down.
      for (const side of [-1,1]) {
        markSiteMotionPart(mesh,'Site_Attraction_Canal_Swing_Boarding',`boat-${rideIndex}-gate-${side}`,nativeMotion);
        const angle = open*Math.PI/2, atLeaf = (reach,h) =>
          atGate(side*(0.89-reach*Math.cos(angle)),-1.35-reach*Math.sin(angle),h);
        for (const h of [1.16,1.60]) member(atLeaf(0,h),atLeaf(0.87,h),0.056,dark);
        member(atLeaf(0.87,1.16),atLeaf(0.87,1.60),0.048,dark);
      }
    }
  }
  if (!moving) for (const [dockIndex, p] of (plans.docks ?? []).entries()) if (p) {
    const { center, width, length, fleet } = p.float, y = p.water + 0.35;
    mesh.mark('Site_Attraction_Canal_Dock', 'Bank gangway and seasonal public float');
    footing(p.supports[0], 0.62); footing(p.supports[1], 0.62);
    drawSiteRideAccess(mesh, p.approach, wood, steel, winter);
    mesh.mark('Site_Attraction_Canal_Dock','Seasonal boarding float',{
      finishMaterial:'deckTimber',finishMap:{kind:'linear',heading:p.tangent,origin:[center[0],y,center[1]]}
    });
    siteRideBox(mesh, center, p.water, width, y-p.water, length, p.tangent, wood);
    mesh.mark('Site_Attraction_Canal_Dock','Float pontoons and board joints',{finishMaterial:'enamel'});
    for (const side of [-1, 1]) {
      const pontoon = siteLine(center, p.tangent, side * 0.56)(0);
      siteRideBox(mesh, pontoon, p.water - 0.14, 0.40, 0.24, length - 0.24, p.tangent, dark);
    }
    for (let station = -length / 2 + 0.30; station < length / 2; station += 0.36) {
      const a = siteLine(center, p.tangent, -width / 2 + 0.04)(station),
        b = siteLine(center, p.tangent, width / 2 - 0.04)(station);
      mesh.line(at3(a, y + 0.008), at3(b, y + 0.008), rgb('#9b825e'));
    }
    drawSiteDockFleet(mesh, fleet, winter, y, 'Site_Attraction_Canal_Dock', cream, steel, nativeMotion ? dockIndex : null);
  }
}
