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
