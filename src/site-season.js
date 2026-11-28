'use strict';

const siteClockZone = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton', timeZoneName: 'short' });

function siteDaylight(date, minutes) {
  const [year, month, day] = date.split('-').map(Number),
    calendar = Date.UTC(year, month - 1, day),
    yearDay = 1 + (calendar - Date.UTC(year, 0, 1)) / 86400000,
    utc = new Date(calendar + (minutes + 420) * 60000),
    label = siteClockZone.formatToParts(utc).find(part => part.type === 'timeZoneName')?.value,
    daylightSaving = label === 'MDT' || label === 'GMT-6',
    sun = climateSun(yearDay, minutes / 60 - Number(daylightSaving)),
    { altitude, azimuth } = sun, up = Math.sin(altitude), flat = Math.cos(altitude),
    twilight = clamp((altitude * 180 / Math.PI + 8) / 22, 0, 1),
    warm = Math.max(0, 1 - Math.abs(altitude * 180 / Math.PI - 3) / 15) * twilight,
    mix = (a, b, f) => a + (b - a) * f;
  return { ...sun, zone: daylightSaving ? 'MDT' : 'MST',
    direction: [-Math.sin(azimuth) * flat, up, Math.cos(azimuth) * flat],
    ambient: mix(0.31, 0.63, twilight), direct: 0.43 * Math.pow(Math.max(up, 0), 0.52),
    color: [1 + 0.21 * warm, 1 - 0.04 * warm, 1 - 0.33 * warm],
    sky: [mix(0.085, 0.88 + 0.1 * warm, twilight), mix(0.11, 0.91 - 0.12 * warm, twilight),
      mix(0.17, 0.93 - 0.15 * warm, twilight)] };
}

function siteSolarPreset(date, name) {
  if (name === 'night') return 1320;
  const samples = Array.from({ length: 288 }, (_, i) => siteDaylight(date, i * 5).altitude);
  if (name === 'noon') return samples.indexOf(Math.max(...samples)) * 5;
  const horizon = -0.833 * Math.PI / 180;
  return (name === 'rise' ? samples.findIndex(angle => angle >= horizon) :
    samples.findLastIndex(angle => angle >= horizon)) * 5;
}

function siteIceOpening(wheel) {
  if (!wheel) return null;
  const { at, center } = wheel;
  return siteDistrictRegion([at(-13, center - 4.5), at(13, center - 4.5),
    at(13, center + 5.5), at(-13, center + 5.5)]).planes;
}

function drawSiteJuniper(mesh, [x,z], ground, height, phase, winter) {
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

function siteLandscapeFit(model, plan, features, registration) {
  const network = siteDistrictVectors(registration,WEST_VILLAGE_CIRCULATION),
    context = siteDistrictObstacles(registration,plan.originalTerrain,plan.surface),
    use = [...siteDistrictReservedLand(model,plan), ...siteLobbyGroundRegions(plan.accesses),
      ...plan.publicZones.map(zone=>siteDistrictRegion(zone.bounds)),
      ...[...features.docks,...features.swings].flatMap(ride => ride?.approach.cuts ?? []),
      ...(features.coaster?.structure.bents ?? []).flatMap(bent => bent.feet.map(([x,,z]) =>
        siteDistrictRegion(siteFootprintAt([x,z],1.8))))],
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

function drawSiteGroves(mesh, plan, registration, forests, layout, winter) {
  if (!forests.length) return;
  const planted = [];
  mesh.mark('Site_Landscape_Juniper_Groves', 'User-drawn native juniper groves');
  for (const [index, boundary] of forests.entries()) {
    const outline = boundary.map(p=>westVillageToGround(p,registration)), seed = 4557+index*193,
      sample = random(seed), pitch = 3.65,
      box = [Math.min(...outline.map(p=>p[0])),Math.max(...outline.map(p=>p[0])),
        Math.min(...outline.map(p=>p[1])),Math.max(...outline.map(p=>p[1]))];
    for (let x=box[0]+0.75; x<box[1] && planted.length<420; x+=pitch) {
      for (let z=box[2]+0.75; z<box[3] && planted.length<420; z+=pitch) {
        const p = [x+sample()*1.55,z+sample()*1.55], h = 2.0+sample()*3.35;
        if (!siteInsideOutline(p,outline) || !westVillageInside(westVillageToPage(p,registration)) ||
          !layout.clear(p,h*0.26) || planted.some(q=>Math.hypot(...sub(p,q))<2.75)) continue;
        planted.push(p);
        drawSiteJuniper(mesh,p,siteTerrainHeight(plan.terrain,...p),h,sample()*TAU,winter);
      }
    }
  }
}

function drawSnowDrift(mesh, [x,z], grade, width, depth, height, phase) {
  const pale = rgb('#eef3f6'), shaded = rgb('#d8e5eb'), ridge = rgb('#e7eef2'),
    at = (i, fraction, y) => {
      const t=i*TAU/8+phase, rx=width*fraction*Math.cos(t)/2, rz=depth*fraction*Math.sin(t)/2;
      return [x+rx, grade(x+rx,z+rz)+y, z+rz];
    },
    top = [x+width*0.08,grade(x,z)+height,z-depth*0.09];
  for (let i=0; i<8; i++) {
    const a=at(i,1,0.014), b=at(i+1,1,0.014),
      p=at(i,0.54,height*0.64), q=at(i+1,0.54,height*0.62);
    mesh.quad(a,p,q,b,i%3 ? ridge : shaded);
    mesh.tri(p,top,q,i%3 ? pale : ridge);
  }
}

function drawSiteSnow(mesh, model, plan, layout, assignments, seed) {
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
  for (let i=0; i<120; i++) {
    const p = siteLine(plan.position,sample()*TAU)(model.R+sample()*125);
    onLand(p, 1.1+sample()*3.3, 0.18+sample()*0.41);
  }
  const roofs = new Map();
  for (const slot of model.slots) {
    if (slot.blocked || slot.p === EMPTY && slot.use !== 'retail') continue;
    if (!roofs.has(slot.j) || roofs.get(slot.j).f < slot.f) roofs.set(slot.j,slot);
  }
  mesh.mark('Site_Snow_On_Top_Modules', 'Small drifts on exposed module roofs');
  for (const slot of roofs.values()) {
    const details = moduleMaterialSelection(model,slot,assignments,seed), { form,solar,skylight } = details,
      top = plan.foundation + buildStorey(model,slot.f).base,
      axis=slot.angle+plan.angle, along=(form.length*0.67), tail=along + dockFootRadius(model),
      c = Math.cos(axis), s = Math.sin(axis), foot = siteLine(plan.position,axis)(dockFootRadius(model)),
      width = Math.min(form.half*0.45,0.56);
    if (solar.some(panel=>along > panel.start-0.7 && along < panel.end+0.7) ||
      skylight && along>skylight.start-0.7 && along<skylight.end+0.7) continue;
    const p = siteLine(plan.position,axis,(slot.j % 2 ? -1 : 1)*form.half*0.33)(tail),
      slope = (x,z) => {
        if (!assignments.moduleDesign?.enabled) return top+MODULE.height;
        const [a,b] = sub([x,z],foot), station = a*c+b*s,
          u = clamp((b*c-a*s) / moduleHalfAt(form,station),-1,1),
          i = Math.max(1,form.profile.findIndex(([across]) => across>=u)),
          [left, right] = form.profile.slice(i-1,i+1);
        return top + moduleRoofAt(form,left[1]+(right[1]-left[1])*(u-left[0])/(right[0]-left[0]),station);
      };
    drawSnowDrift(mesh,p,slope,width,width*0.9,0.10+sample()*0.11,sample()*TAU);
  }
  mesh.mark('Site_Roof_Promenade_Snow', 'Cleared walks with drifts in roof planting pockets');
  const { garden,y } = model.roofPlan;
  for (const zone of garden) {
    if (zone.kind === 'gazebo' || (zone.R-zone.r)<0.65) continue;
    const width = Math.min(zone.R-zone.r,1.59), angle = (zone.start+zone.end)/2+plan.angle,
      radius = Math.min((zone.R+zone.r)/2,model.R-model.roofPlan.walk-width/2-0.14),
      p = siteLine(plan.position,angle)(radius);
    if (radius<model.r+0.6) continue;
    drawSnowDrift(mesh,p,()=>plan.foundation+y+0.08,width,0.94,0.24,sample()*TAU);
  }
}

function drawSiteSeasonFixtures(mesh, plan, attractions, winter) {
  const steel = rgb('#4d645e'), glow = [1.34, 0.93, 0.51], groundGlow = [1.19, 0.92, 0.60];
  function pool(x, y, z, radius) {
    const point = (i, f = 1) => [x + f * radius * Math.cos(i * TAU / 12), y + 0.014,
      z + f * radius * Math.sin(i * TAU / 12)];
    for (let i = 0; i < 12; i++) mesh.tri([x, y + 0.016, z], point(i + 1), point(i), groundGlow, mesh.glass, 0.18);
  }
  function lamp(x, y, z, angle) {
    mesh.box(x, y, z, 0.12, 2.7, 0.12, angle, steel);
    mesh.box(x, y + 2.64, z, 0.31, 0.13, 0.31, angle, glow);
    mesh.box(x, y + 2.77, z, 0.37, 0.06, 0.37, angle, steel);
    pool(x, y, z, 2.4);
  }
  mesh.mark('Site_Public_Path_Lighting', 'Warm luminaires at lobby walks and public terraces');
  for (const walk of plan.accesses) {
    const last = walk.nodes.at(-1)[0];
    for (let r = walk.nodes[0][0] + 6; r < last; r += 9) {
      const offset = walk.width / 2 + 0.65, [a, b] = walk.at(r),
        x = a - Math.sin(walk.angle) * offset, z = b + Math.cos(walk.angle) * offset;
      if (!plan.water.overlaps([x, z], 0.6)) lamp(x, siteTerrainHeight(plan.terrain, x, z), z, walk.angle);
    }
  }
  for (const zone of plan.publicZones ?? []) {
    const at = siteLine(zone.center, zone.angle, zone.width * 0.37), [x, z] = at(-zone.depth * 0.24);
    lamp(x, zone.level + 0.032, z, zone.angle);
    if (!winter || !['patio', 'picnic'].includes(zone.kind)) continue;
    const [a, b] = at(zone.depth * 0.24), y = zone.level + 0.038;
    mesh.mark('Site_Winter_Fire_Pits_and_Heaters', 'Outdoor winter heat at seating terraces');
    mesh.box(a, y, b, 0.74, 0.35, 0.74, zone.angle, steel);
    mesh.box(a, y + 0.32, b, 0.51, 0.09, 0.51, zone.angle, glow);
    pool(a, y, b, 1.55);
  }
  const wheel = attractions.wheel;
  if (wheel) for (const s of [-1, 1]) {
    const [x, z] = wheel.at(s * 2.8, wheel.bank - 1.1);
    lamp(x, siteTerrainHeight(plan.terrain, x, z), z, wheel.normal);
  }
  const bay = plan.boatBay;
  if (!winter || !bay) return;
  const box = (along, across, y, width, height, depth, color) => {
    const [x, z] = bay.point(along, across);
    mesh.box(x, y, z, width, height, depth, bay.angle, color, true);
  }, red = rgb('#a64f42');
  mesh.mark('Site_Firehall_Winter_Sled_Deployment', 'Sled-mounted response equipment at the canal apron');
  for (const offset of bay.slipCenters.slice(0, 2)) {
    for (const runner of [-0.39, 0.39]) box(bay.rim + 0.65, offset + runner, bay.level + 0.05, 0.13, 0.13, 2.05, steel);
    box(bay.rim + 0.65, offset, bay.level + 0.18, 0.95, 0.52, 1.64, red);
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
