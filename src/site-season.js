'use strict';

const siteClockZone = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton', timeZoneName: 'short' });

// Use Calgary local time for the sun study shared by Site and Render.
function siteDaylight(date, minutes) {
  const [year, month, day] = date.split('-').map(Number),
    calendar = Date.UTC(year, month - 1, day),
    yearDay = 1 + (calendar - Date.UTC(year, 0, 1)) / 86400000,
    utc = new Date(calendar + (minutes + 420) * 60000),
    albertaTime = date >= '2026-06-18',
    label = albertaTime ? 'Alberta Time' : siteClockZone.formatToParts(utc).find(part => part.type === 'timeZoneName')?.value,
    daylightSaving = label === 'MDT' || label === 'GMT-6',
    sun = climateSun(yearDay, minutes / 60 - Number(albertaTime || daylightSaving)),
    { altitude, azimuth } = sun, up = Math.sin(altitude), flat = Math.cos(altitude),
    twilight = clamp((altitude * 180 / Math.PI + 8) / 22, 0, 1),
    warm = Math.max(0, 1 - Math.abs(altitude * 180 / Math.PI - 3) / 15) * twilight,
    mix = (a, b, f) => a + (b - a) * f;
  return { ...sun, zone: albertaTime ? label : daylightSaving ? 'MDT' : 'MST',
    direction: [-Math.sin(azimuth) * flat, up, Math.cos(azimuth) * flat],
    darkness: clamp(1 - (altitude * 180 / Math.PI + 9) / 12, 0, 1),
    ambient: mix(0.31, 0.63, twilight), direct: 0.43 * Math.pow(Math.max(up, 0), 0.52),
    color: [1 + 0.21 * warm, 1 - 0.04 * warm, 1 - 0.33 * warm],
    sky: [mix(0.085, 0.88 + 0.1 * warm, twilight), mix(0.11, 0.91 - 0.12 * warm, twilight),
      mix(0.17, 0.93 - 0.15 * warm, twilight)] };
}

function siteSolarPreset(date, name) {
  if (name === 'night') return siteDaylight(date, 1320).altitude <= -8 * Math.PI / 180 ? 1320 : 1430;
  const samples = Array.from({ length: 288 }, (_, i) => siteDaylight(date, i * 5).altitude);
  if (name === 'noon') return samples.indexOf(Math.max(...samples)) * 5;
  const horizon = -0.833 * Math.PI / 180;
  return (name === 'rise' ? samples.findIndex(angle => angle >= horizon) :
    samples.findLastIndex(angle => angle >= horizon)) * 5;
}

// Leave an irregular opening for the working wheel within the winter ice surface.
function siteIceOpening(wheel) {
  if (!wheel) return null;
  const { at, center } = wheel, outline = [
    [-15.7, -0.8], [-14.5, -3.4], [-11.8, -4.1], [-8.8, -3.65], [-5.1, -4.7],
    [-1.3, -4.3], [1.6, -5.15], [4.4, -4.20], [7.5, -4.75], [10.5, -3.95], [13.9, -4.05],
    [15.9, -1.25], [15.2, 1.95], [13.85, 4.4], [11.4, 4.9], [8.3, 5.95], [4.2, 5.05],
    [1.9, 6.2], [-1.45, 5.55], [-4.75, 6.3], [-8.3, 5.2], [-11.7, 5.65], [-14.9, 3.85]
  ].map(([along, across]) => at(along, center + across)), pivot = at(0, center);
  return outline.map((point, i) => siteDistrictRegion([pivot, point, outline[(i + 1) % outline.length]]));
}

function drawSiteWheelIceProtection(mesh, wheel, terrain) {
  const { at, center, water, normal } = wheel,
    upstream = at(-12, center)[0] > at(12, center)[0] ? -1 : 1,
    steel = rgb('#626f67'), ridge = rgb('#a6a69a'), ice = rgb('#c5d8dc'),
    point = (u, v, y) => { const [x, z] = at(u * upstream, center + v); return [x, y, z]; },
    bottom = water - 0.48, top = water + 0.36, outline = [[16.5, -3.65], [18.1, -0.95], [17.6, 1.9], [16.5, 4.7]];
  mesh.mark('Site_Wheel_Upstream_Ice_Deflector', 'Concept ice fender set outside the wheel and boarding area');
  for (let i = 1; i < outline.length; i++) {
    const a = outline[i - 1], b = outline[i];
    mesh.quad(point(...a, bottom), point(...b, bottom), point(...b, top), point(...a, top), steel);
    mesh.quad(point(...b, bottom), point(...a, bottom), point(...a, top), point(...b, top), steel);
    drawAssemblyMember(mesh, point(...a, top), point(...b, top), 0.16, ridge);
  }
  for (const [u, v] of outline) {
    const [x, z] = at(u * upstream, center + v), base = Math.min(water - 1.35, siteTerrainHeight(terrain, x, z));
    mesh.box(x, base, z, 0.31, top - base + 0.22, 0.33, normal, steel);
  }
  mesh.mark('Site_Wheel_Broken_Ice', 'Small irregular floes held outside the operating sweep');
  for (const [u, v] of [[13.75, 4.38], [12.0, 5.05], [8.73, 5.37], [15.05, 0.85], [14.64, -2.6]]) {
    const a = point(u, v, water + 0.035), b = point(u - 0.34, v - 0.31, water + 0.035),
      c = point(u + 0.24, v - 0.24, water + 0.055), d = point(u + 0.30, v + 0.13, water + 0.04);
    if (upstream < 0) mesh.quad(a, d, c, b, ice);
    else mesh.quad(a, b, c, d, ice);
  }
}

function drawSiteJuniper(mesh, [x,z], ground, height, phase, winter, detailed = false) {
  if (window.polyNationNativeLife) (mesh.nativeTrees ??= []).push({at:[x,z],radius:height*.23});
  if (window.polyNationNativeLife && detailed) {
    drawSiteJuniperBranches(mesh,[x,z],ground,height,phase,winter);
    return;
  }
  const bark = rgb('#77735e'), green = rgb('#526b54'), light = rgb('#717f5c'), snow = rgb('#e1eaed');
  mesh.box(x,ground,z,height*0.036,height*0.56,height*0.036,phase,bark);
  for (let tier = 0; tier < 4; tier++) {
    const y = ground + height*(0.23+0.16*tier),
      radius = height*(0.22-0.036*tier), crown = [x+Math.cos(phase)*0.075*height,y+height*0.35,z];
    const outer = i => [x+radius*Math.cos(phase + i*TAU/6),y,z+radius*Math.sin(phase + i*TAU/6)];
    for (let i = 0; i < 6; i++) {
      const a=outer(i), b=outer(i+1);
      mesh.tri(a,crown,b,i%3 ? green : light);
      if (winter && (i+tier)%3 !== 0) {
        const cap = [crown[0], crown[1]+0.035, crown[2]],
          p = drawingMix(a,cap,0.37), q = drawingMix(b,cap,0.32);
        mesh.tri([p[0],p[1]+0.028,p[2]],cap,[q[0],q[1]+0.028,q[2]],snow);
      }
    }
  }
}

function drawSiteJuniperBranches(mesh, [x,z], ground, height, phase, winter) {
  const bark = rgb('#615445'), snow = rgb('#dbe5e5'),
    foliage = ['#334f43','#4c6753','#63775a','#718260'].map(rgb),
    rng = random(Math.floor(Math.abs(x*4559+z*149+phase*353))),
    point = (azimuth,reach,lift) => [x+Math.cos(azimuth)*reach*height,ground+lift*height,z+Math.sin(azimuth)*reach*height];
  drawAssemblyMember(mesh,point(0,0,0),point(phase,.012,.81),height*.031,bark);
  for (let tier=0;tier<6;tier++) {
    const base = .23+tier*.112, reach = .245-.034*tier, branches = tier < 4 ? 9 : 6;
    for (let branch=0;branch<branches;branch++) {
      const angle = phase+TAU*(branch+tier*.438+(rng()-.5)*.35)/branches,
        span = reach*(.72+.34*rng()), droop = .013+rng()*.042,
        lower = point(angle,span,base-droop), stem = point(angle,span*.24,base+.026),
        crest = point(angle-.06,span*.63,base+.086+rng()*.034),
        left = point(angle-.42,span*.68,base+.014), right = point(angle+.44,span*.72,base+.018);
      mesh.tri(stem,left,crest,foliage[0]);
      mesh.tri(crest,left,lower,foliage[(branch+tier)%3+1]);
      mesh.tri(crest,lower,right,foliage[2]);
      mesh.tri(crest,right,stem,foliage[1]);
      mesh.tri(left,right,lower,foliage[0]);
      for (const side of [-1,1]) {
        const fan = point(angle+side*(.65+rng()*.24),span*.83,base+.013),
          tip = point(angle+side*.28,span*(.92+rng()*.12),base-droop*.62);
        mesh.tri(side<0 ? left : right,fan,tip,foliage[(branch+tier+1)%3+1]);
        mesh.tri(crest,side<0 ? left : right,tip,foliage[1]);
      }
      if (winter && rng()>.27) {
        const cap = [crest[0],crest[1]+height*.018,crest[2]],
          a = drawingMix(cap,left,.58), b = drawingMix(cap,right,.62), c = drawingMix(cap,lower,.71);
        mesh.tri(cap,a,c,snow);
        mesh.tri(cap,c,b,snow);
      }
    }
  }
  const tip = point(phase,.024,1);
  for (let i=0;i<6;i++) mesh.tri(point(i*TAU/6,.045,.85),tip,point((i+1)*TAU/6,.042,.84),foliage[2]);
}

// Share an exclusion check for trees, snow banks, and site fixtures near mapped routes and built work.
function siteLandscapeFit(model, plan, features, registration) {
  const network = siteDistrictVectors(registration,WEST_VILLAGE_CIRCULATION),
    context = siteDistrictObstacles(registration,plan.originalTerrain,plan.surface),
    use = [...siteDistrictReservedLand(model,plan), ...siteLobbyGroundRegions(plan.accesses),
      ...plan.publicZones.flatMap(zone=>[zone.bounds,zone.link?.outline].filter(Boolean).map(siteDistrictRegion)),
      ...[plan.pumphousePlaza?.bounds,plan.climbingPlaza?.bounds,plan.climbingPlaza?.tie?.outline].filter(Boolean).map(siteDistrictRegion),
      ...siteWaterRideAccessRegions(features),
      ...(features.coasters ?? [features.coaster]).filter(Boolean).flatMap(ride => ride.structure.bents.flatMap(bent =>
        bent.feet.map(([x,,z]) => siteDistrictRegion(siteFootprintAt([x,z],1.8))))),
      ...(features.plazas ?? []).filter(Boolean).map(zone => siteDistrictRegion(zone.bounds))],
    reserved = siteDistrictIndex(use),
    clear = (p,r) => {
      const near = network.nearest(p,Math.max(12,r+5)), foot = siteFootprintAt(p,r*2),
        region = siteDistrictRegion(foot), space = foot.map(([x,z])=>[x,0,z]);
      return !plan.water.overlaps(p,r+0.37) && !context(foot) &&
        (!near || near.distance >= near.width/2 + r + 0.35) &&
        !reserved(region).some(({planes})=>trimDrawingFace(space,planes).length>=3);
    };
  return { network, clear };
}

// Add small sunlit and dry blades at eye level along planted verges. Sampling
// after the paths and banks have fitted keeps the walking surface clear.
function drawSiteVergeGrass(mesh, plan, layout, seed, explore = false) {
  const sample = random(seed ^ 0xa53c9e47), tones = ['#657c48','#809255','#929c59','#a49d69'].map(rgb);
  const stems = rgb('#787c50'), seedheads = rgb('#b8a97a'), leaves = rgb('#68834e');
  let budget = explore ? 7400 : Infinity;
  mesh.mark('Site_Verge_Grass','Sparse summer grass on the dry edges of the public path');
  for (const path of siteDistrictReroutedVectors(layout.network,plan.reroute).paths) {
    const route = siteDistrictRoute(path.points);
    for (let station = 1.7; station < route.length-1.7; station += 1.4 + sample()*1.7) {
      const center = route.at(station);
      if (Math.hypot(...sub(center,plan.position)) > 140) continue;
      for (const side of [-1,1]) {
        const edge = side*(path.width/2 + 0.75 + sample()*0.95);
        for (let clump = 0; clump < 3; clump++) {
          if (budget <= 0) return;
          const p = route.at(station+sample()*0.85,edge+side*sample()*0.64);
          if (!layout.clear(p,0.19)) continue;
          const close = explore && Math.hypot(p[0]-plan.position[0],p[1]-plan.position[1]) < 67,
            stalk = close && sample() < .18;
          budget -= stalk ? 9 : 5;
          for (let i = 0; i < 5; i++) {
            const angle = sample()*TAU, x = p[0]+(sample()-.5)*.24, z = p[1]+(sample()-.5)*.24,
              y = siteTerrainHeight(plan.terrain,x,z)-0.017, width = .016+sample()*.018, height = .09+sample()*.17,
              lean = height*(.22+sample()*.39), dx = Math.cos(angle), dz = Math.sin(angle),
              shade = tones[Math.floor(sample()*tones.length)];
            mesh.tri([x-dz*width,y,z+dx*width],[x+dz*width,y,z-dx*width],
              [x+dx*lean,y+height,z+dz*lean],shade);
          }
          if (stalk) {
            const [x,z] = p, y = siteTerrainHeight(plan.terrain,x,z), h = .29+sample()*.18, lean = .05;
            mesh.tri([x-.007,y,z],[x+.007,y,z],[x+lean,y+h,z+.032],stems);
            mesh.tri([x,y+h*.35,z],[x+.033,y+h*.44,z+.015],[x+.087,y+h*.46,z+.06],leaves);
            mesh.tri([x+.043,y+h-.033,z+.026],[x+.075,y+h-.011,z+.040],[x+.066,y+h+.043,z+.036],seedheads);
            mesh.tri([x+.053,y+h-.033,z+.008],[x+.058,y+h-.01,z+.050],[x+.066,y+h+.043,z+.036],seedheads);
          }
        }
      }
    }
  }
}

// Store only the fitted roots. Studio shares one blade mesh between the tufts.
function fitStudioGrassCover(plan, layout, seed) {
  const randomize = random(seed ^ 0xa559cec1), [cx,cz] = plan.position, result = [],
    radius = 102, spacing = .90, step = .21;
  for (let sx = -radius; sx < radius; sx += spacing) for (let sz = -radius; sz < radius; sz += spacing) {
    if (sx*sx+sz*sz>radius*radius || randomize()>.63) continue;
    const x = cx+sx+(randomize()-.5)*spacing, z = cz+sz+(randomize()-.5)*spacing;
    if (!layout.clear([x,z],.25)) continue;
    const h = siteTerrainHeight(plan.terrain,x,z), east = siteTerrainHeight(plan.terrain,x+step,z),
      north = siteTerrainHeight(plan.terrain,x,z+step);
    if (Math.hypot(east-h,north-h)>step*.42) continue;
    result.push([x,h-.012,z,randomize(),(east-h)/step,(north-h)/step].map(v=>Math.round(v*1000)/1000));
  }
  return result;
}

// Look for a collection point with a path toward Parcel 1 and a short connection to the canal and grove.
function siteBerryDepot(plan, registration, outlines, layout) {
  const parcelOne = westVillageToGround([122, 462], registration), distance = (a, b) => Math.hypot(...sub(a, b)),
    banks = siteWaterStudy(plan.originalTerrain, plan.surface, 1)?.banks.filter(({ kind }) => kind === 'proposed')
      .map(({ line }) => line.map(([x, , z]) => [x, z])) ?? [],
    groves = outlines.flatMap(({ points }) => points);
  let best = null;
  for (const [width, length] of [[5.1, 8.2], [4.2, 6.1]]) {
    for (const path of layout.network.paths) {
      const route = siteDistrictRoute(path.points);
      for (let station = 4; station < route.length - 4; station += 3.1) {
        const center = route.at(station), heading = route.locate(station).angle;
        if (!westVillageInside(westVillageToPage(center, registration))) continue;
        for (const side of [-1, 1]) {
          const offset = side * (path.width / 2 + width / 2 + 1.7), point = route.at(station, offset),
            corners = siteFootprintAt(point, width + 0.24, length + 0.24, heading),
            approach = route.at(station, side * (path.width / 2 - 0.10)),
            inParcel = corners.every(p => westVillageInside(westVillageToPage(p, registration)));
          if (!inParcel || ![point, ...corners].every(p => layout.clear(p, 0.8))) continue;
          const ground = [point, ...corners].map(p => siteTerrainHeight(plan.terrain, ...p)),
            near = outlines.some(({ points }) => siteInsideOutline(point, points)) ? 0 : Math.min(...groves.map(p => distance(p, point))),
            canal = Math.min(80, ...banks.map(bank => canalWalkDistance(point, bank).distance)),
            toward = unit(sub(parcelOne, point)),
            westward = Math.abs(toward[0] * Math.cos(heading) + toward[1] * Math.sin(heading)),
            score = canal + near * 0.44 + (1 - westward) * 13;
          if (near > 115 || Math.max(...ground) - Math.min(...ground) > 1.35 || best && score >= best.score) continue;
          best = { point, approach, heading, width, length, grade: Math.max(...ground), side, score };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

function drawSiteBerryDepot(mesh, depot, terrain, winter) {
  const { point, approach, heading, width, length, grade, side } = depot, [x, z] = point,
    timber = rgb('#a49372'), green = rgb('#5e7566'), steel = rgb('#5c6965'), concrete = rgb('#a9aba2'),
    at = (u, v, y) => { const [x, z] = siteLine(point, heading, v)(u); return [x, grade + y, z]; };
  mesh.mark('Site_Juniper_Berry_Depot', 'Juniper collection, sorting, storage and Parcel 1 dispatch');
  mesh.box(x, grade - 0.19, z, width + 0.22, 0.24, length + 0.26, heading, concrete, true);
  mesh.box(x, grade + 0.05, z, width, 2.68, length, heading, timber, true);
  for (const edge of [-1, 1]) {
    const start = -length / 2 - 0.22, end = length / 2 + 0.22, eave = edge * (width / 2 + 0.27),
      roof = [at(start, 0, 3.52), at(end, 0, 3.52), at(end, eave, 2.70), at(start, eave, 2.70)];
    mesh.quad(...(edge === 1 ? roof : roof.reverse()), winter ? rgb('#e1edf0') : green);
    drawAssemblyMember(mesh, at(start, eave, 2.70), at(end, eave, 2.70), 0.11, steel);
  }
  const facade = -side * (width / 2 + 0.014);
  mesh.quad(at(-1.09, facade, 0.05), at(1.09, facade, 0.05), at(1.09, facade, 2.31), at(-1.09, facade, 2.31), green);
  for (let i = 0; i < 6; i++) {
    const h = 0.34 + i * 0.30;
    mesh.line(at(-1.02, facade - side * 0.016, h), at(1.02, facade - side * 0.016, h), steel);
  }
  const pathAxis = Math.atan2(approach[1] - z, approach[0] - x), run = Math.hypot(...sub(approach, point)),
    landing = siteLine(point, pathAxis)(width / 2),
    start = siteLine(landing, pathAxis), span = run - width / 2,
    step = (s, offset) => {
      const [x, z] = siteLine(start(0), pathAxis, offset)(s),
        t = clamp(s / Math.max(span, 0.1), 0, 1);
      return [x, (grade + 0.05) * (1 - t) + (siteTerrainHeight(terrain, x, z) + SITE_PATH_SURFACE) * t, z];
    };
  if (span > 0.1) mesh.quad(step(0,-1.13), step(span,-1.13), step(span,1.13), step(0,1.13), concrete);
  for (const u of [-length * 0.33, length * 0.33]) {
    const [x, y, z] = at(u, facade - side * 0.44, 0.06);
    mesh.box(x, y, z, 0.58, 0.47, 0.73, heading, rgb('#aa795e'), true);
  }
}

function drawSiteGroves(mesh, plan, registration, forests, layout, winter) {
  if (!forests.length) return;
  const outlines = forests.map(boundary => {
    const points = boundary.map(p => westVillageToGround(p, registration)),
      [xs, zs] = [points.map(p => p[0]), points.map(p => p[1])];
    return { points, box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
  }), depot = siteBerryDepot(plan, registration, outlines, layout),
    area = outlines.reduce((sum, { points }) => sum + Math.abs(points.reduce((a, [x,z], i) => {
      const [nx,nz] = points[(i + 1) % points.length];
      return a + x * nz - z * nx;
    }, 0)) / 2, 0),
    // Use a common spacing for the full drawn grove area, then leave room for routes, buildings, and the depot.
    pitch = Math.max(3.65, Math.sqrt(area / 740)), planted = new Map();
  if (depot) drawSiteBerryDepot(mesh, depot, plan.terrain, winter);
  mesh.mark('Site_Landscape_Juniper_Groves', 'Junipers across the full usable extent of each drawn grove');
  for (const [index, { points, box }] of outlines.entries()) {
    const sample = random(4557 + index * 193);
    for (let x = box[0] + 0.28; x < box[1]; x += pitch) for (let z = box[2] + 0.28; z < box[3]; z += pitch) {
      const p = [x + sample() * pitch * 0.48, z + sample() * pitch * 0.48], h = 2.0 + sample() * 3.35,
        col = Math.floor(p[0] / 2.75), row = Math.floor(p[1] / 2.75), key = col + '/' + row;
      if (!siteInsideOutline(p, points) || !westVillageInside(westVillageToPage(p, registration)) ||
        !layout.clear(p, h * 0.26) || depot &&
          (Math.hypot(...sub(p, depot.point)) < depot.length * 0.68 ||
           canalWalkDistance(p, [depot.point, depot.approach]).distance < 1.8)) continue;
      let crowded = false;
      for (let u = col - 1; u <= col + 1; u++) for (let v = row - 1; v <= row + 1; v++) {
        const other = planted.get(u + '/' + v);
        if (other && Math.hypot(...sub(p, other)) < 2.75) crowded = true;
      }
      if (crowded) continue;
      planted.set(key, p);
      drawSiteJuniper(mesh, p, siteTerrainHeight(plan.terrain, ...p), h, sample() * TAU, winter);
    }
  }
}
function drawSnowDrift(mesh, [x,z], grade, width, depth, height, phase) {
  const pale = rgb('#eef3f6'), shaded = rgb('#d8e5eb'), ridge = rgb('#e7eef2'),
    at = (i, fraction, y) => {
      const t=i*TAU/14+phase, rx=width*fraction*Math.cos(t)/2, rz=depth*fraction*Math.sin(t)/2;
      return [x+rx, grade(x+rx,z+rz)+y, z+rz];
    },
    top = [x+width*0.08,grade(x,z)+height,z-depth*0.09];
  for (let i=0; i<14; i++) {
    const a=at(i,1,-0.036), b=at(i+1,1,-0.036),
      shoulder=at(i,0.80,height*.25), edge=at(i+1,0.80,height*.25),
      p=at(i,0.49,height*0.67), q=at(i+1,0.49,height*0.67);
    mesh.quad(a,shoulder,edge,b,i%3 ? ridge : shaded);
    mesh.quad(shoulder,p,q,edge,ridge);
    mesh.tri(p,top,q,i%3 ? pale : ridge);
  }
}

function drawSiteSnow(mesh, model, plan, layout, assignments, seed, options = { modules: true, roof: true, level: Infinity }) {
  const sample = random((seed ^ 0xf73af29) >>> 0), ground = (x,z) => siteTerrainHeight(plan.terrain,x,z),
    onLand = (p, width, height) => {
      if (!layout.clear(p,width/2)) return;
      drawSnowDrift(mesh,p,ground,width,width*(0.44+sample()*0.45),height,sample()*TAU);
    };
  mesh.mark('Site_Snow_Bank_Drifts', 'Piles on open ground and beside plowed paths');
  for (const path of layout.network.paths) {
    const route = siteDistrictRoute(path.points);
    for (let s=1; s<route.length; s+=12+sample()*9) {
      const p = route.at(s,(sample()<0.5 ? -1 : 1)*(path.width/2 + 1.45));
      if (Math.hypot(...sub(p,plan.position)) > plan.contextReach + 110) continue;
      onLand(p,1.6+sample()*2.1,0.28+sample()*0.64);
    }
  }
  for (let i=0; i<176; i++) {
    const p = siteLine(plan.position,sample()*TAU)(model.R+sample()*125);
    onLand(p, 1.1+sample()*3.3, 0.18+sample()*0.41);
  }
  drawSiteRoofSnow(mesh, model, plan, assignments, seed, options);
}

function drawSiteRoofSnow(mesh, model, plan, assignments, seed,
    { modules = true, roof = true, level = Infinity, cutModuleFloor, presentationCassettes } = {}) {
  const sample = random((seed ^ 0xe82f1d63) >>> 0), snow = rgb('#e5eef2');
  const roofs = new Map();
  for (const slot of model.slots) {
    if (slot.blocked || slot.siteCanalLookout || slot.p === EMPTY && slot.use !== 'retail') continue;
    if (!roofs.has(slot.j) || roofs.get(slot.j).f < slot.f) roofs.set(slot.j,slot);
  }
  if (modules && !presentationCassettes)
    mesh.mark('Site_Snow_On_Top_Modules', 'Continuous roof snow with clear photovoltaic and skylight openings');
  if (modules) for (const slot of roofs.values()) {
    if (slot.f >= level || slot.f === cutModuleFloor) continue;
    const roofStart = mesh.groups.length;
    if (presentationCassettes) {
      mesh.mark('Site_Snow_On_Top_Modules', `Slot_${slot.j}`);
      mesh.groups.at(-1).presentationCassette = { id:slot.i, programme:P[slot.p]?.id ?? slot.use, study:!slot.siteCanalLookout };
    }
    // Follow the exposed roof profile and leave openings over solar panels and skylights.
    const { form, solar, skylight } = moduleMaterialSelection(model, slot, assignments, seed),
      top = plan.foundation + buildStorey(model, slot.f).base,
      axis = slot.angle + plan.angle, foot = siteLine(plan.position, axis)(dockFootRadius(model)),
      gaps = [...solar, ...(skylight ? [skylight] : [])].map(({ start, end, left, right }) =>
        siteDistrictRegion([[start - 0.06,left - 0.035], [end + 0.06,left - 0.035],
          [end + 0.06,right + 0.035], [start - 0.06,right + 0.035]]).planes),
      cuts = [...new Set([0.03, ...form.stations.filter(station => station > 0 && station < form.length),
        ...Array.from({ length: Math.ceil(form.length / 2.2) - 1 }, (_, i) => (i + 1) * 2.2), form.length - 0.04])]
        .filter(station => station > 0 && station < form.length).sort((a,b) => a-b);
    for (let facet = 1; facet < form.profile.length; facet++) {
      const [left, low] = form.profile[facet - 1], [right, high] = form.profile[facet];
      if (right - left < 0.035) continue;
      const position = ([along, , across]) => {
        const width = moduleHalfAt(form, along), [x, z] = siteLine(foot, axis, width * across)(along),
          thickness = 0.088 + 0.118 * Math.sin(along * 0.58 + slot.j + across * 2.5) ** 2 +
            0.063 * Math.cos(along * 0.31 - 2 * across) ** 2,
          roof = moduleRoofAt(form, low + (high - low) * (across - left) / (right - left), along);
        return [x, top + roof + thickness, z];
      };
      for (let i = 1; i < cuts.length; i++) {
        const a = cuts[i - 1], b = cuts[i], tile = [[a,0,left],[a,0,right],[b,0,right],[b,0,left]],
          ink = snow.map(value => value + 0.016 * Math.sin(i * 1.34 + facet * 1.17));
        for (const polygon of terrainOutsideSiteWater(tile, gaps)) {
          const vertices = polygon.map(position);
          for (let k = 1; k + 1 < vertices.length; k++) mesh.tri(vertices[0], vertices[k], vertices[k + 1], ink);
        }
      }
      // At exposed eaves, close the snow layer down to the pitch below it.
      const eaves = [[1, left, low, true], [form.profile.length - 1, right, high, false]];
      for (const [index, edge, height, first] of eaves) {
        if (facet !== index) continue;
        const shade = rgb('#c9d9e1');
        for (let i = 1; i < cuts.length; i++) {
          const a = cuts[i - 1], b = cuts[i], p = position([a,0,edge]), q = position([b,0,edge]),
            lip = (vertex, station) => [vertex[0], top + moduleRoofAt(form, height, station) + 0.03, vertex[2]];
          if (first) mesh.quad(p, q, lip(q,b), lip(p,a), shade);
          else mesh.quad(q, p, lip(p,a), lip(q,b), shade);
        }
      }
    }
    if (presentationCassettes && mesh.craneExchange?.docks.has(slot.i))
      tagCraneCycleModules(mesh,roofStart,slot);
  }
  if (!roof) return;
  mesh.mark('Site_Roof_Promenade_Snow', 'Continuous roof snow outside the shoveled walk and entrance routes');
  const promenade = model.roofPlan, roofY = plan.foundation + promenade.y,
    r0 = model.r + 0.16, r1 = model.R - promenade.walk - 0.12,
    reserved = [[model.circulation.bridgeAngle, 1.42 / r0], [model.circulation.bridgeAngle + Math.PI, 1.42 / r0],
      ...[...promenade.lifts, ...promenade.pavilions, ...promenade.garden.filter(zone => zone.kind === 'gazebo')]
        .map(({ start, end }) => [(start + end) / 2, (end - start) / 2 + 0.92 / r0])];
  if (r1 > r0) for (const [start, end] of openArcs(reserved)) {
    const count = Math.max(1, Math.ceil((end - start) * r1 / 1.3));
    for (let i = 0; i < count; i++) {
      const a = start + (end - start) * i / count, b = start + (end - start) * (i + 1) / count,
        inner = r0 + 0.06 + 0.035 * Math.cos(a * 27), outer = r1 - 0.10 + 0.08 * Math.cos(b * 23),
        high = roofY + 0.12 + 0.071 * Math.sin(a * 17 + 3) ** 2;
      mesh.sector(inner, outer, a + plan.angle, b + plan.angle, roofY - 0.021, high - roofY + 0.021, snow);
    }
  }
  if (r1 > r0 + 0.58) for (const [start, end] of openArcs(reserved)) {
    const radius = r1 - 0.63;
    for (let angle = start + 0.7 / radius; angle < end - 0.6 / radius; angle += (2.1 + sample() * 1.8) / radius) {
      const center = siteLine(plan.position, angle + plan.angle)(radius);
      drawSnowDrift(mesh, center, () => roofY + 0.024,
        0.92 + sample() * 0.56, 0.56 + sample() * 0.45, 0.17 + sample() * 0.26, angle);
    }
  }
  const { garden,y } = model.roofPlan;
  for (const zone of garden) {
    if (zone.kind === 'gazebo' || (zone.R-zone.r)<0.65) continue;
    const width = Math.min(zone.R-zone.r,1.59), angle = (zone.start+zone.end)/2+plan.angle,
      radius = Math.min((zone.R+zone.r)/2,model.R-model.roofPlan.walk-width/2-0.14),
      p = siteLine(plan.position,angle)(radius);
    if (radius<model.r+0.6) continue;
    drawSnowDrift(mesh,p,()=>plan.foundation+y+0.018,width,0.94,0.24,sample()*TAU);
  }
}

function drawSiteSeasonFixtures(mesh, model, plan, attractions, layout, winter, options = { modules: true, roof: true, level: Infinity }) {
  const steel = rgb('#4d645e'), glow = SITE_LAMP_AMBER, radius = options.contextRadius ?? plan.contextReach+330,
    dry = point => !plan.water.overlaps(point,0.12),
    atGrade = (x,z) => siteTerrainHeight(plan.terrain,x,z),
    pathSurface = (x,z) => atGrade(x,z) + SITE_PATH_SURFACE;
  function lamp(x,y,z,angle,height = 2.45,spread = 1.31,target = [x,z],surface = () => y,accepts) {
    drawSiteCutoffLight(mesh,[x,y,z],target,{height,angle,width:spread,length:spread*1.42,surface,accepts});
  }
  drawSiteCoreWallLights(mesh,model,plan);
  function heater(x, y, z, angle, height = 1.85) {
    mesh.box(x, y, z, 0.38, 0.09, 0.38, angle, steel);
    mesh.box(x, y + 0.09, z, 0.068, height - 0.19, 0.068, angle, steel);
    mesh.box(x, y + height - 0.16, z, 0.16, 0.065, 0.16, angle, [1.18, 0.48, 0.26]);
    mesh.box(x, y + height - 0.09, z, 0.47, 0.08, 0.47, angle, steel);
  }
  mesh.mark('Site_Public_Path_Lighting', 'Warm luminaires at lobby walks and public terraces');
  for (const walk of plan.accesses) {
    const last = walk.nodes.at(-1)[0];
    for (let r = walk.nodes[0][0] + 6; r < last; r += 9) {
      const offset = walk.width / 2 + 0.65, [a, b] = walk.at(r),
        x = a - Math.sin(walk.angle) * offset, z = b + Math.cos(walk.angle) * offset;
      if (!plan.water.overlaps([x, z], 0.6)) lamp(x, siteTerrainHeight(plan.terrain, x, z), z, walk.angle, 2.45, 1.35, [a,b],
        (x,z) => siteWalkHeight(walk.nodes, r + (x-a)*Math.cos(walk.angle) + (z-b)*Math.sin(walk.angle))+0.035,dry);
    }
  }
  for (const zone of [...(plan.publicZones ?? []),...(attractions.plazas ?? []).filter(Boolean)]) {
    mesh.mark('Site_Plaza_Downlights','Warm, low-height lighting at seating and arrival edges');
    const at = siteLine(zone.center,zone.angle,zone.width*0.38);
    for (const side of [-1,1]) {
      const [x,z] = at(side*zone.depth*0.33),
        target = siteLine(zone.center,zone.angle,zone.width*0.22)(side*zone.depth*0.24);
      lamp(x,zone.level+0.090,z,zone.angle,1.85,1.15,target);
    }
    if (!winter || !['patio','picnic'].includes(zone.kind)) continue;
    const [a,b] = at(zone.depth*0.05), y = zone.level+0.038;
    mesh.mark('Site_Winter_Fire_Pits_and_Heaters','Outdoor winter heat at seating terraces');
    mesh.box(a,y,b,0.74,0.35,0.74,zone.angle,steel);
    mesh.box(a,y+0.32,b,0.51,0.09,0.51,zone.angle,glow);
    drawSiteLightPool(mesh,[a,b],zone.angle,()=>y,1.36,1.32,0.17);
  }
  mesh.mark('Site_District_Shielded_Path_Lights','Warm full-cutoff streetlights on clear landward path edges');
  const installed = [];
  for (const path of siteDistrictReroutedVectors(layout.network,plan.reroute).paths) {
    const route = siteDistrictRoute(path.points), boulevard = path.width >= 7.5;
    for (let s = 7.5; s < route.length-4;) {
      const station = s, center = route.at(station), bearing = route.locate(station).angle,
        distance = Math.hypot(...sub(center,plan.position)),
        nearCore = distance < plan.contextReach+92,
        side = installed.length%2 ? 1 : -1;
      s += boulevard ? 23 : nearCore ? 18 : 30;
      if (distance > radius-5) continue;
      for (const edge of [side,-side]) {
        const p = route.at(station,edge*(path.width/2+0.88)),
          target = route.at(station,edge*Math.max(0,path.width/2-(boulevard ? 1.66 : 1.18)));
        if (!layout.clear(p,0.29) || !dry(target) || installed.some(q=>Math.hypot(...sub(q,p))<8.5)) continue;
        installed.push(p);
        drawSiteCutoffLight(mesh,[p[0],atGrade(...p),p[1]],target,{ angle:bearing,height:boulevard ? 3.48 : 2.72,
          width:boulevard ? 1.95 : 1.46,length:boulevard ? 3.45 : 2.81,opacity:nearCore ? 0.32 : 0.24,
          surface:pathSurface,accepts:dry });
        break;
      }
    }
  }
  drawSiteBridgeLandingLights(mesh,plan,radius);
  drawSiteRideBoardingLights(mesh,plan,attractions);
  if (options.modules) {
    mesh.mark('Site_Module_Terrace_Lighting', 'Task lights and shielded winter heaters for exposed decks');
    for (const slot of model.slots) {
      if (slot.blocked || slot.f >= options.level || !['garden', 'balcony', 'retail'].includes(slot.use)) continue;
      const angle = slot.angle + plan.angle, at = siteLine(plan.position, angle, (slot.j % 2 ? 1 : -1) * 1.53),
        reach = dockFootRadius(model) + (slot.use === 'garden' ? 7.5 : 9.5),
        y = plan.foundation + buildStorey(model, slot.f).base + 0.06, [x, z] = at(reach),
        center = siteLine(plan.position, angle)(reach);
      lamp(x, y, z, angle, 1.72, 1.36, center);
      if (winter && slot.use !== 'retail') {
        const [x, z] = at(reach + 2.5);
        heater(x, y, z, angle);
      }
    }
  }
  if (options.roof) {
    mesh.mark('Site_Core_Roof_Lighting', 'Downward roof-walk luminaires and sheltered heaters');
    const { roofPlan: roof } = model, level = plan.foundation + roof.y + 0.08,
      edge = model.R - 0.48, walk = model.R - roof.walk * 0.55, count = Math.max(8, Math.ceil(TAU * edge / 8.5));
    for (let i = 0; i < count; i++) {
      const angle = (i + 0.4) * TAU / count, azimuth = angle + plan.angle,
        at = siteLine(plan.position, azimuth), [x, z] = at(edge);
      if ([0, Math.PI].some(turn => angDist(angle, model.circulation.bridgeAngle + turn) * edge < 1.5)) continue;
      lamp(x, level, z, azimuth, 1.34, Math.min(1.2, roof.walk * 0.46), at(walk));
      if (winter && i % 5 === 2) {
        const [x, z] = siteLine(plan.position, azimuth + 1.38 / edge)(edge);
        heater(x, level, z, azimuth, 1.63);
      }
    }
  }
  const wheel = attractions.wheel;
  if (wheel) for (const s of [-1, 1]) {
    const [x, z] = wheel.at(s * 2.8, wheel.bank - 1.1);
    lamp(x, atGrade(x,z), z, wheel.normal, 2.1, 1.25, [x,z], pathSurface, dry);
  }
  const bay = plan.boatBay;
  if (!winter || !bay) return;
  const box = (along, across, y, width, height, depth, color) => {
    const [x, z] = bay.point(along, across);
    mesh.box(x, y, z, width, height, depth, bay.angle, color, true);
  }, red = rgb('#a64f42');
  mesh.mark('Site_Firehall_Winter_Sled_Deployment', 'Sled-mounted response equipment stored by the outer wall');
  const offset = (bay.connection.side === 1 ? -1 : 1) * (bay.halfWidth - bay.wallThickness - 0.56);
  for (const station of [bay.rim - 2.85, bay.rim - 5.45]) {
    for (const runner of [-0.39, 0.39]) box(station, offset + runner, bay.deck + 0.025, 0.13, 0.13, 2.05, steel);
    box(station, offset, bay.deck + 0.155, 0.95, 0.52, 1.64, red);
  }
  const along = bay.rim - 1.9, across = bay.halfWidth - 2.0, top = bay.roofLevel;
  mesh.mark('Site_Firehall_Winter_Drone_and_Hose', 'Concept hose-carrying drone, reel and building connection cabinet');
  box(along, across, top, 2.3, 0.11, 2.3, steel);
  box(along, across, top + 0.245, 0.82, 0.27, 0.92, red);
  box(along, across, top + 0.11, 0.38, 0.20, 0.51, glow);
  for (const side of [-1, 1]) {
    box(along, across + side * 0.5, top + 0.33, 0.95, 0.085, 0.12, steel);
    for (const end of [-1, 1]) box(along + end * 0.52, across + side * 0.82, top + 0.38, 0.66, 0.05, 0.5, steel);
  }
  box(along - 1.40, across, top, 0.45, 0.93, 0.41, red);
}

// Fit removable clear enclosures to balcony and garden modules so their social spaces can be used in colder weather.
function drawWinterPatioEnclosures(mesh, model, plan, options = { modules: true, level: Infinity }) {
  if (!options.modules) return;
  const frame = rgb('#637975'), glass = rgb('#b3c8c8'), snow = rgb('#e0ecf1'), wood = rgb('#bbab93');
  for (const slot of model.slots) {
    if (slot.blocked || slot.f >= options.level || !['garden','balcony'].includes(slot.use)) continue;
    const angle = plan.angle + slot.angle, floor = plan.foundation + buildStorey(model,slot.f).base,
      start = dockFootRadius(model) + 0.74, end = start + (slot.use === 'garden' ? 10.2 : 12.1),
      half = 1.88, eave = floor + 2.36, ridge = floor + 2.78,
      at = (r,w,y) => { const [x,z] = siteLine(plan.position,angle,w)(r); return [x,y,z]; },
      pane = (...vertices) => mesh.quad(...vertices,glass,mesh.glass,0.30), member = (a,b) => drawAssemblyMember(mesh,a,b,0.055,frame);
    mesh.mark('Site_Winter_Module_Patio_Shelter', 'Removable clear panels and a snow-bearing winter shelter');
    for (const side of [-1,1]) {
      const edge = side * half, count = Math.ceil((end-start)/2.15);
      for (let i=0; i<count; i++) {
        const a=start+(end-start)*i/count, b=start+(end-start)*(i+1)/count;
        pane(at(a,edge,floor+0.15),at(b,edge,floor+0.15),at(b,edge,eave),at(a,edge,eave));
        member(at(a,edge,floor),at(a,edge,eave));
        member(at(a,edge,eave),at(b,edge,eave));
        member(at(a,0,ridge),at(a,edge,eave));
        const p=[at(a,0,ridge+0.075),at(b,0,ridge+0.075),at(b,edge,eave+0.105),at(a,edge,eave+0.105)];
        mesh.quad(...(side===1 ? p : p.reverse()),snow);
      }
      member(at(end,edge,floor),at(end,edge,eave));
    }
    for (const r of [start,end]) {
      for (const [a,b] of r===start ? [[-half,-0.56],[0.56,half]] : [[-half,half]]) {
        pane(at(r,a,floor+0.15),at(r,b,floor+0.15),at(r,b,eave),at(r,a,eave));
        if (a > -half) member(at(r,a,floor),at(r,a,eave));
        if (b < half) member(at(r,b,floor),at(r,b,eave));
      }
      member(at(r,-half,eave),at(r,half,eave));
    }
    pane(at(start,-0.59,floor+0.025),at(start,0.59,floor+0.025),at(start,0.59,floor+2.13),at(start,-0.59,floor+2.13));
    member(at(start,-0.59,floor+2.13),at(start,0.59,floor+2.13));
    const [x,,z] = at(start+1.08,1.18,floor);
    mesh.box(x,floor,z,0.42,0.42,1.2,angle,wood,true);
  }
}
