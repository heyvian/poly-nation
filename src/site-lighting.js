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
function drawSiteLightFootprint(mesh, { center, rings }, opacity, colour = [1.18,0.83,0.50]) {
  const count = rings.length;
  for (const [i,[inner,outer]] of rings.entries()) {
    const [next,edge] = rings[(i+1)%count], glow = opacity*0.57;
    mesh.tri(center,next,inner,colour,mesh.glass,[opacity,glow,glow]);
    mesh.tri(inner,next,edge,colour,mesh.glass,[glow,glow,0]);
    mesh.tri(inner,edge,outer,colour,mesh.glass,[glow,0,0]);
  }
}

function drawSiteRideDownlight(mesh, position, target, angle, index, {
  size = .29, length = 1.65, width = .76, intensity = .42, surface, accepts, accent = false
} = {}) {
  drawFixedRideMarker(mesh,position,angle,index,size);
  const footprint = siteLightFootprint(target,angle,surface,length,width,accepts,.016);
  if (!footprint) return;
  const colour = accent ? '#ffdbab' : ['#ffd292','#ffc19d','#ffe1b3','#efb3a7'][mod(index,4)],
    [x,y,z] = position, origin = [x,y-size*.57,z],
    reach = Math.hypot(x-target[0],y-footprint.center[1],z-target[1]),
    spotAngle = clamp(Math.atan2(Math.max(width,length),reach)*180/Math.PI,12,48);
  if (mesh.nativeLights) {
    mesh.nativeLights.push({position:origin,target:footprint.center,reach:reach+Math.max(0.8,length*.35),
      intensity,spotAngle,colour,outside:true,accent,footprint});
  } else drawSiteLightFootprint(mesh,footprint,intensity,rgb(colour));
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
  const {half,railOuter}=CANAL_DOCK_LANDING;
  mesh.mark('Site_Canal_Atrium_Dock_Downlights', 'Tread-edge guide lights below the guard glazing');
  function guide(point,station,y,angle,surface,accepts,inset=0) {
    const at=(along,across,height)=>point(station+along,railOuter+across+inset,y+height),
      [x,,z]=at(0,-.115,0), [u,,v]=at(0,-.17,.028),
      [tx,,tz]=point(station,.82);
    // Keep the housing and visor below the guard glazing.
    mesh.box(x,y+.004,z,.085,.053,.19,angle,SITE_LAMP_FRAME);
    const [hx,,hz]=at(0,-.138,0);
    mesh.box(hx,y+.043,hz,.103,.017,.193,angle,SITE_LAMP_FRAME);
    mesh.quad(at(-.070,-.160,.014),at(.070,-.160,.014),
      at(.070,-.160,.040),at(-.070,-.160,.040),SITE_LAMP_AMBER);
    const target=[tx,tz], opacity=.29, length=1.11, width=.48;
    if (mesh.nativeLights) {
      mesh.nativeLights.push({position:[u,y+.03,v],target:[tx,surface(tx,tz),tz],
        reach:1.65,intensity:opacity,outside:false,
        footprint:siteLightFootprint(target,angle,surface,length,width,accepts,.012)});
    } else {
      const footprint=siteLightFootprint(target,angle,surface,length,width,accepts,.012);
      if (footprint) drawSiteLightFootprint(mesh,footprint,opacity);
    }
  }
  for (const entrance of [portal, otherPortal].filter(Boolean)) {
    const { stair: { side, run, drop, risers }, point } = entrance,
      [x,,z] = point(0,0.80), [a,,b] = point(side,0.80), angle = Math.atan2(b-z,a-x),
      along = ([u,v]) => (u-x)*Math.cos(angle)+(v-z)*Math.sin(angle),
      cross = ([u,v]) => (v-z)*Math.cos(angle)-(u-x)*Math.sin(angle),
      stairHeight = s => plan.floor-drop*(s<=half ? 0 :
        clamp(Math.floor((s-half)/.29)+1,1,risers))/risers,
      stations = [.38,...Array.from({length:Math.floor((risers-1)/8)},(_,i)=>half+.29*(4.5+i*8))
        .filter(t=>t<half+run-.09)];
    for (const t of stations) guide(point,side*t,stairHeight(t),angle,
      (u,v)=>stairHeight(along([u,v])),p=>Math.abs(cross(p))<.60 && along(p)>-1.3 && along(p)<half+run);
  }
  const [x,,z] = point(near*side,0.8), [a,,b] = point((near+1)*side,0.8), angle = Math.atan2(b-z,a-x),
    along = ([u,v]) => (u-x)*Math.cos(angle)+(v-z)*Math.sin(angle),
    cross = ([u,v]) => (v-z)*Math.cos(angle)-(u-x)*Math.sin(angle);
  for (let t = 0.88; t < dockLength-0.55; t += 3.15) {
    guide(point,(near+t)*side,dockLevel,angle,()=>dockLevel,
      p=>Math.abs(cross(p))<.70 && along(p)>0 && along(p)<dockLength,.108);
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
