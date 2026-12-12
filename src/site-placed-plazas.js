'use strict';

const SITE_PLAZA_TYPES = {
  auto: 'Mixed plaza', green: 'Garden seating', fountain: 'Fountain plaza',
  lounge: 'Deck chairs', pickleball: 'Pickleball court', volleyball: 'Volleyball court', patio: 'Patio'
};

// Fit each request near a public route while leaving existing terraces, lobby approaches, and boarding space available.
function sitePlacedPlazas(requests, plan, terrain, registration, network, context) {
  if (!plan || !requests?.length) return requests?.map(() => null) ?? [];
  const types = ['green', 'fountain', 'lounge', 'patio'],
    zoneRegions = zone => [zone.bounds,zone.link?.outline].filter(Boolean).map(siteDistrictRegion),
    reserved = [...(plan.publicZones ?? []).flatMap(zoneRegions), ...(plan.rinseParks ?? []).flatMap(zoneRegions),
      ...siteLobbyGroundRegions(plan.accesses), ...(plan.gantryBoarding?.protection ?? [])], accepted = [],
    overlaps = footprint => {
      const points = footprint.map(([x,z])=>[x,0,z]);
      return [...reserved,...accepted].some(({planes})=>trimDrawingFace(points,planes).length>=3);
    };
  return requests.map(({ point, type = 'auto' }) => {
    const origin = westVillageToGround(point, registration),
      preferred = type === 'auto' ? types[Math.abs(Math.round(point[0] * 3.8 + point[1])) % types.length] : type;
    for (const size of preferred === 'volleyball' ? [[17.1, 9.1]] : preferred === 'pickleball' ? [[14.8, 7.3]] :
      [[9.0, 8.0], [7.1, 6.7], [5.6, 5.4]]) {
      const [width, depth] = size, sport = ['pickleball', 'volleyball'].includes(preferred);
      let best = null;
      for (const range of [0, 3.5, 6.5, 10.5, 15.5]) for (let i = 0; i < (range ? 12 : 1); i++) {
        const center = siteLine(origin, i * TAU / 12)(range), near = network?.nearest(center, 17);
        if (network && !near || Math.hypot(...sub(center, plan.position)) < plan.radius + MODULE.depth + 1.0) continue;
        const within = p => westVillageInside(westVillageToPage(p,registration));
        for (const turn of [Math.PI / 2, 0]) {
          const angle = (near?.heading ?? 0) + turn, outerWidth = width+0.40, outerDepth = depth+0.40,
            bounds = siteFootprintAt(center,outerWidth,outerDepth,angle);
          if (!bounds.every(within) || plan.water.overlapsFootprint(bounds) || context(bounds) || overlaps(bounds)) continue;
          const elevation = bounds.map(p => siteTerrainHeight(terrain, ...p)), level = Math.max(...elevation);
          if (level - Math.min(...elevation) > (sport ? 0.78 : 1.13)) continue;
          const score = range*0.75+0.21*(near?.distance ?? 0);
          if (best && score>=best.score) continue;
          let walk = null;
          if (near) {
            // Approaching the end of a court keeps the route away from its net.
            const exits = [angle+Math.PI/2,angle-Math.PI/2].map(heading=>({heading,reach:outerWidth/2}));
            if (!sport) exits.push(...[angle,angle+Math.PI].map(heading=>({heading,reach:outerDepth/2})));
            const toward = sub(near.point,center);
            for (const {heading,reach} of exits.sort((a,b)=>dot(toward,[Math.cos(b.heading),Math.sin(b.heading)])-
              dot(toward,[Math.cos(a.heading),Math.sin(a.heading)]))) {
              if (dot(toward,[Math.cos(heading),Math.sin(heading)]) < reach-0.05) continue;
              const edge = siteLine(center,heading)(reach),
                link = sitePublicPathLink(edge,near.point,sport ? 2.05 : 1.75,terrain,plan.water,context,level+0.025,near.level,
                  {startHeading:heading,arrival:near});
              if (link?.joined && (!link.outline || link.outline.every(within) && !overlaps(link.outline))) {
                walk = link;
                break;
              }
            }
            if (!walk) continue;
          }
          best = { origin:center,center,kind:preferred,program:0,small:!sport,
            angle,bounds,width,depth,level,link:walk,score };
        }
      }
      if (best) {
        accepted.push(...zoneRegions(best));
        return best;
      }
    }
    return null;
  });
}

function drawSeasonalPlazaZone(mesh, zone, top, index, winter) {
  if (!zone.small && !['patio', 'picnic'].includes(zone.kind)) {
    drawPlazaZone(mesh, zone, ...zone.center, top - 0.18, index, 'Site_Public_Realm_', winter);
    if (!winter && zone.kind === 'volleyball') {
      (mesh.nativeVolleyballCourts ??= []).push({ center: zone.center, height: top + 0.065,
        bearing: zone.angle + Math.PI / 2, width: Math.min(16, zone.width - 0.5) });
    }
  } else if (zone.kind === 'lounge') {
    mesh.mark('Site_Public_Realm_Deck_Chairs', winter ? 'Winter seating and shelter' : 'Summer deck chairs and beach seating');
    for (const offset of [-1.28, 0, 1.28]) {
      const [x,z] = siteLine(zone.center, zone.angle, offset)(0), wood = rgb('#a99374'), cloth = rgb(winter ? '#657a71' : '#bc9066');
      mesh.box(x, top, z, 0.68, 0.40, 1.75, zone.angle, wood, true);
      mesh.box(x, top + 0.38, z, 0.62, 0.084, 1.71, zone.angle, cloth, true);
      const [a,b] = siteLine([x,z], zone.angle)(-0.71);
      mesh.box(a, top + 0.39, b, 0.63, 0.43, 0.12, zone.angle, cloth, true);
    }
  } else if (zone.small || winter) drawSitePublicPocket(mesh, zone, top, winter);
  else drawPlazaZone(mesh, zone, ...zone.center, top - 0.18, index, 'Site_Public_Realm_', winter);
  // Keep the terrace use visible in winter with edge snow storage and sheltered warmth at seating.
  if (winter) {
    mesh.mark('Site_Plaza_Winter_Storage_and_Heat', 'Snow kept along terrace edges and hooded warmth at seating');
    for (const side of [-1,1]) {
      const [x,z] = siteLine(zone.center, zone.angle, side * (zone.width / 2 - 0.6))(zone.depth / 2 - 0.55);
      drawSnowDrift(mesh,[x,z],()=>top,1.12,0.96,0.35,zone.angle + side);
    }
    if (['lounge', 'green', 'patio', 'picnic'].includes(zone.kind)) {
      const [x,z] = siteLine(zone.center, zone.angle, zone.width * 0.31)(zone.depth * 0.28);
      mesh.box(x,top,z,0.34,0.10,0.34,zone.angle,rgb('#697568'),true);
      mesh.box(x,top+0.10,z,0.075,1.63,0.075,zone.angle,rgb('#5d695f'),true);
      mesh.box(x,top+1.67,z,0.18,0.065,0.18,zone.angle,[1.25,0.56,0.31],true);
      mesh.box(x,top+1.735,z,0.38,0.09,0.38,zone.angle,rgb('#58675e'),true);
    }
  }
}
