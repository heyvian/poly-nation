'use strict';

const SITE_LAMP_FRAME = [0.23,0.29,0.27];
const SITE_LAMP_AMBER = [1.22,0.86,0.51];

// Fit both renderers' footprint to the same hardscape and keep it back from the water.
function siteLightFootprint(target, angle, surface, length, width, accepts = () => true, lift = 0.033) {
  if (!accepts(target)) return null;
  const count = 14,
    point = ([a,b]) => [a,surface(a,b)+lift,b], center = point(target),
    rings = Array.from({ length: count }, (_,i) => {
      const turn = i*TAU/count, a = Math.cos(turn)*length, b = Math.sin(turn)*width,
        along = siteLine(target,angle,b)(a);
      let radial = 1;
      for (const step of [0.34,0.60,0.82,1]) {
        if (!accepts(drawingMix(target,along,step))) { radial = Math.max(0,step-0.24); break; }
      }
      const to = drawingMix(target,along,radial);
      return [point(drawingMix(target,to,0.48)),point(to)];
    });
  return { center, rings };
}

// The beam is represented at its receiving surface. The edge fades to zero.
function drawSiteLightFootprint(mesh, { center, rings }, opacity) {
  const amber = [1.18,0.83,0.50], count = rings.length;
  for (const [i,[inner,outer]] of rings.entries()) {
    const [next,edge] = rings[(i+1)%count], glow = opacity*0.57;
    mesh.tri(center,next,inner,amber,mesh.glass,[opacity,glow,glow]);
    mesh.tri(inner,next,edge,amber,mesh.glass,[glow,glow,0]);
    mesh.tri(inner,edge,outer,amber,mesh.glass,[glow,0,0]);
  }
}

function drawSiteLightPool(mesh, target, angle, surface, length, width, opacity, accepts) {
  const footprint = siteLightFootprint(target,angle,surface,length,width,accepts);
  if (footprint) drawSiteLightFootprint(mesh,footprint,opacity);
}

// Full-cutoff caps recess the LED under four opaque sides. Poles and wall brackets aim into the walking zone.
function drawSiteCutoffLight(mesh, base, target, {
  height = 2.45, angle = 0, width = 1.28, length = 1.93, opacity = 0.28, mounted = false,
  surface = () => base[1], accepts, pool = true, inside = false
} = {}) {
  const [x,y,z] = base, top = y + height, frame = SITE_LAMP_FRAME,
    d = Math.hypot(target[0]-x,target[1]-z),
    offset = Math.min(d,mounted ? 0.21 : Math.min(height*0.14,0.43)),
    [hx,hz] = [x+(target[0]-x)*offset/(d || 1),z+(target[1]-z)*offset/(d || 1)],
    heading = Math.atan2(hz-z,hx-x), rim = height > 2.6 ? 0.32 : 0.23;
  if (mounted) {
    mesh.box(x,top-0.116,z,0.17,0.21,0.10,heading,frame);
    drawAssemblyMember(mesh,[x,top-0.01,z],[hx,top-0.01,hz],0.067,frame);
  } else {
    const postWidth = height > 2.6 ? 0.117 : 0.085;
    mesh.box(x,y,z,postWidth+0.09,0.075,postWidth+0.09,heading,frame);
    mesh.box(x,y+0.04,z,postWidth,height-0.04,postWidth,heading,frame);
    if (offset > 0.05) drawAssemblyMember(mesh,[x,top-0.01,z],[hx,top-0.01,hz],0.074,frame);
  }
  mesh.box(hx,top,hz,rim*1.19,0.087,rim*1.64,heading,frame);
  for (const side of [-1,1]) {
    const across = siteLine([hx,hz],heading,side*rim*0.558)(0), nose = siteLine([hx,hz],heading)(side*rim*0.79);
    mesh.box(across[0],top-0.052,across[1],0.028,0.072,rim*1.64,heading,frame);
    mesh.box(nose[0],top-0.052,nose[1],rim*1.13,0.072,0.027,heading,frame);
  }
  const lens = (along,across) => {
    const [a,b] = siteLine([hx,hz],heading,across*rim)(along*rim);
    return [a,top-0.009,b];
  };
  mesh.quad(lens(-0.66,-0.46),lens(0.66,-0.46),lens(0.66,0.46),lens(-0.66,0.46),SITE_LAMP_AMBER);
  if (mesh.nativeLights) {
    // The desktop renderer can throw a real shadowed beam from the fitted hood.
    // Keep its direction and throw tied to the dry deck or path selected above.
    const level = Math.min(top-0.22,surface(...target)),
      footprint = pool ? siteLightFootprint(target,angle,surface,length,width,accepts) : null;
    mesh.nativeLights.push({ position:[hx,top-0.092,hz], target:[target[0],level,target[1]],
      reach:Math.max(top-level,length*1.2)+0.9, intensity:opacity, outside:!inside, footprint });
  } else if (pool) drawSiteLightPool(mesh,target,angle,surface,length,width,opacity,accepts);
}

function drawSiteFirehallLights(mesh, bay) {
  const { point, angle, back, quayBack, serviceBack, rim, halfWidth, ceiling, deck, serviceFloor, slipCenters,
    berthWidth, quayWidth } = bay,
    walks = [slipCenters[0] - (berthWidth + quayWidth)/2,
      ...slipCenters.slice(1).map((center, i) => (center + slipCenters[i])/2),
      slipCenters.at(-1) + (berthWidth + quayWidth)/2],
    station = ([x,z]) => (x-bay.origin[0])*Math.cos(angle) + (z-bay.origin[1])*Math.sin(angle),
    across = ([x,z]) => (z-bay.origin[1])*Math.cos(angle) - (x-bay.origin[0])*Math.sin(angle),
    workLight = (s,t,floor,width,length,accepts) => {
      const [x,z] = point(s,t);
      drawSiteCutoffLight(mesh,[x,ceiling-0.09,z],point(s+0.04,t),{ mounted:true,height:0,angle,width,length,
        opacity:0.56, surface:() => floor, accepts, inside:true });
    };
  const head = siteFirehallDoor(bay).head;
  mesh.mark('Site_Firehall_Overhang_Downlights', 'Shielded lights recessed beneath the harbor canopy');
  for (const cross of walks) {
    const [x,z] = point(rim+0.34,cross);
    drawSiteCutoffLight(mesh,[x,head+0.21,z],point(rim-0.72,cross),{ mounted:true,height:0,
      angle,width:quayWidth*0.55,length:1.32,opacity:0.41,surface:() => deck,
      accepts:p => station(p) < rim+0.23 && Math.abs(across(p)-cross)<quayWidth/2-0.06 });
  }
  mesh.mark('Site_Firehall_Interior_Downlights', 'Shielded workshop, transfer quay and finger pier luminaires');
  for (const cross of walks) {
    for (const s of [back + 2.5, rim - 2.45]) {
      const lit = p => Math.abs(across(p)-cross) < quayWidth/2 - 0.07 && station(p) > back && station(p) < rim;
      workLight(s,cross,deck,quayWidth*0.48,3.4,lit);
    }
    workLight((back+quayBack)/2,cross,deck,1.28,1.90,p =>
      station(p)>quayBack && station(p)<back && Math.abs(across(p))<halfWidth-0.3);
  }
  for (let cross = -halfWidth+2.6; cross < halfWidth-1.5; cross += 5.3)
    workLight((serviceBack+quayBack)/2,cross,serviceFloor,2.25,2.38,p =>
      station(p)>serviceBack+0.22 && station(p)<quayBack-0.18 && Math.abs(across(p))<halfWidth-0.3);
}

function drawSiteCanalDockLights(mesh, plan, portal, otherPortal) {
  const { point, dockLength, near, stair: { side, dockLevel } } = portal;
  mesh.mark('Site_Canal_Atrium_Dock_Downlights', 'Shielded light on the mooring dock and stair approaches');
  for (const entrance of [portal, otherPortal].filter(Boolean)) {
    const { stair: { side, run, drop }, point } = entrance,
      [x,,z] = point(0,0.80), [a,,b] = point(side,0.80), angle = Math.atan2(b-z,a-x),
      along = ([u,v]) => (u-x)*Math.cos(angle)+(v-z)*Math.sin(angle),
      cross = ([u,v]) => (v-z)*Math.cos(angle)-(u-x)*Math.sin(angle),
      stairHeight = s => plan.floor - drop * clamp((s-1.31)/Math.max(0.29,run),0,1);
    for (let t = 0.22; t < 1.31+run; t += 2.65) {
      const [lx,,lz] = point(side*t,1.53), [tx,,tz] = point(side*t,0.78);
      drawSiteCutoffLight(mesh,[lx,stairHeight(t)-0.095,lz],[tx,tz],{
        angle,height:0.76,width:0.59,length:1.50,opacity:0.45,inside:true,
        surface:(u,v) => stairHeight(along([u,v])), accepts:p =>
          Math.abs(cross(p)) < 0.60 && along(p) > -1.3 && along(p) < 1.31+run });
    }
  }
  const [x,,z] = point(near*side,0.8), [a,,b] = point((near+1)*side,0.8), angle = Math.atan2(b-z,a-x),
    along = ([u,v]) => (u-x)*Math.cos(angle)+(v-z)*Math.sin(angle),
    cross = ([u,v]) => (v-z)*Math.cos(angle)-(u-x)*Math.sin(angle);
  for (let t = 0.88; t < dockLength-0.55; t += 3.15) {
    const s = (near+t)*side, [lx,,lz] = point(s,1.45), [tx,,tz] = point(s,0.80);
    drawSiteCutoffLight(mesh,[lx,dockLevel,lz],[tx,tz],{ angle,height:0.80,width:0.62,length:1.76,opacity:0.47,inside:true,
      accepts:p => Math.abs(cross(p)) < 0.70 && along(p) > 0 && along(p) < dockLength });
  }
}

// Light the outer jambs of the two public entries. The hood stays outside the wall and throws down toward the threshold.
function drawSiteCoreWallLights(mesh, model, { position, angle, foundation, accesses = [], terrain, water }) {
  const floor = foundation + buildStorey(model,0).base,
    accepts = point => !water?.overlaps(point,0.10),
    surface = (x,z) => Math.max(floor+0.03,terrain ? siteTerrainHeight(terrain,x,z)+0.10 : floor+0.03);
  mesh.mark('Site_Core_Entrance_Downlights','Recessed amber luminaires above the lobby thresholds');
  for (const entry of lobbyBays(model.lobby)) for (const side of [-1,1]) {
    const local = entry.angle + side*Math.max(0.022,entry.span*0.53),
      axis = local + angle, radius = coreBoundaryRadius(model,model.R,local),
      at = siteLine(position,axis), [x,z] = at(radius+0.14),
      hasAccess = !terrain || accesses.some(walk => angDist(walk.angle,entry.angle+angle) < 0.15),
      target = at(radius+0.87);
    if (!accepts([x,z]) || !hasAccess) continue;
    drawSiteCutoffLight(mesh,[x,floor+2.29,z],target,{ mounted:true,height:0.15,
      angle:axis,width:0.92,length:1.18,opacity:0.35,surface,accepts });
  }
}

// Mark each fitted bridge at its deck edge. Pools stay between the rails and run down the local slope.
function drawSiteBridgeLandingLights(mesh, plan, radius) {
  mesh.mark('Site_Bridge_Landing_Downlights','Shielded low fixtures inside bridge rails');
  for (const { route, width, seatFrom, seatTo, height } of mesh.siteBridges ?? []) {
    for (const [i,station] of [seatFrom+0.88,seatTo-0.88].entries()) {
      const angle = route.locate(station).angle, side = i ? -1 : 1,
        foot = route.at(station,side*(width/2-0.19)), target = route.at(station,side*(width/2-0.78)),
        [x,z] = target, y = height(station), innerRun = station-seatFrom, outerRun = seatTo-station,
        along = (a,b) => (a-x)*Math.cos(angle)+(b-z)*Math.sin(angle);
      if (Math.hypot(...sub(foot,plan.position)) > radius-3) continue;
      drawSiteCutoffLight(mesh,[foot[0],y,foot[1]],target,{ height:0.87,angle, width:0.59,length:1.42,
        opacity:0.25,surface:(a,b) => height(station+along(a,b)),
        accepts:([a,b]) => along(a,b)>-innerRun && along(a,b)<outerRun });
    }
  }
}

function drawSiteRideBoardingLights(mesh, plan, attractions) {
  const lamp = (p,target,y,angle,width=0.72,length=1.52) =>
    drawSiteCutoffLight(mesh,[p[0],y,p[1]],target,{ height:1.30,angle,width,length,opacity:0.27 });
  mesh.mark('Site_Ride_Boarding_Downlights','Recessed warm task lights at ride decks, stair landings and gangways');
  for (const ride of (attractions.coasters ?? [attractions.coaster]).filter(Boolean)) {
    const y = ride.approach.levels.at(-1)[1], axis = ride.stationAngle,
      gate = ride.approach.at(ride.approach.levels.at(-1)[0]),
      [x,z] = siteLine(ride.station,axis+Math.PI/2)(1),
      side = dot(sub([x,z],ride.station),sub(gate,ride.station)) >= 0 ? 1 : -1;
    for (const end of [-1,1]) {
      const along = end*(ride.stationLength/2-0.83);
      lamp(siteLine(ride.station,axis,side*0.82)(along),siteLine(ride.station,axis)(along-end*0.64),y,axis,0.67,1.34);
    }
  }
  for (const ride of [...attractions.docks,...attractions.swings,...(attractions.bumpers ?? [])].filter(Boolean)) {
    const access = ride.approach, [station,y] = access.levels[0], side = access.width/2+0.28,
      p = siteLine(access.at(station),access.axis,side)(0.65), target = access.at(station+0.62);
    if (!plan.water.overlaps(p,0.20))
      drawSiteCutoffLight(mesh,[p[0],y,p[1]],target,{ height:1.15,angle:access.axis,width:0.66,length:1.43,
        opacity:0.22,surface:(x,z) => siteTerrainHeight(plan.terrain,x,z)+SITE_PATH_SURFACE,
        accepts:q => !plan.water.overlaps(q,0.06) });
  }
  const gantry = plan.gantryBoarding;
  if (gantry) for (const side of [-1,1]) for (const s of [7.6,gantry.limit-1.45]) {
    const point = gantry.at(s*side,gantry.platformOutside-0.31),
      target = gantry.at(s*side,gantry.platformOutside-1.24);
    lamp(point,target,gantry.deck,gantry.angle+Math.PI/2,0.74,1.55);
  }
}
