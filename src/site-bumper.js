'use strict';

const SITE_BUMPER_DOCK_WIDTH = 2.13;
const SITE_BUMPER_DOCK_LENGTH = 6.05;

// The dock starts the fleet. Only the modeled canal, banks and obstructions bound its movement.
function siteBumperFit(dock, canal, context, fixedObjects, freight, dockBlocked = () => false) {
  if (!dock) return null;
  const { at, from, to, water, landing } = dock, ownDock = at(0,from+0.70),
    cache = new Map(), boatRadius = 1.30;
  const deck = siteFootprintAt(at(0,from+1.18),SITE_BUMPER_DOCK_WIDTH,SITE_BUMPER_DOCK_LENGTH,dock.tangent);
  if (!siteRideDeckFits(dock.approach,deck)) return null;
  const open = point => {
    // Seasonal dock equipment fits after launch positions. Keep its exact footprint out of the route cache.
    if (dockBlocked(point)) return false;
    const key = point.map(v=>Math.round(v*4)).join('/');
    if (cache.has(key)) return cache.get(key);
    const [x,z] = point, room = [-boatRadius,0,boatRadius].every(dx =>
      [-boatRadius,0,boatRadius].every(dz=>canal.overlaps([x+dx,z+dz]))),
      bridgeClearance = !context(siteFootprintAt(point,2.36),water,water+1.63,false),
      floatClearance = !freight || canalWalkDistance(point,[freight.point,freight.launch]).distance>4.5,
      dockClearance = fixedObjects.every(o=>Math.hypot(...sub(o,point))>2.18) &&
        Math.hypot(...sub(ownDock,point))>1.85;
    const result = room && bridgeClearance && floatClearance && dockClearance;
    cache.set(key,result);
    return result;
  };
  const launch = [];
  for (const across of [from+3.4,from+4.75,(from+to)/2,from+2.55]) {
    for (const u of [0,-2.65,2.65,-5.30,5.30,-7.95,7.95]) {
      const point = at(u,across);
      if (open(point) && launch.every(other=>Math.hypot(...sub(point,other))>2.37)) launch.push(point);
      if (launch.length===5) break;
    }
    if (launch.length===5) break;
  }
  if (launch.length<3) return null;
  return { ...dock, landing, open, launch, fleet:launch.length };
}

// At each fixed step the fleet drifts through the canal and steers around banks or each other.
function siteBumperFleet(ride,time) {
  const interval = 0.08, tick = Math.floor(Math.max(0,time)/interval), distance = 2.14;
  if (!ride.fleetState || ride.fleetState.tick>tick) {
    ride.fleetState = {tick:0, boats:ride.launch.map(([x,z],i)=>{
      const angle = ride.tangent+(i%2 ? -0.64 : 0.84);
      return { x,z, dx:Math.cos(angle)*0.93, dz:Math.sin(angle)*0.93, angle };
    })};
  }
  const state = ride.fleetState;
  for (;state.tick<tick;state.tick++) {
    for (const [i,boat] of state.boats.entries()) {
      const turn = Math.sin(state.tick*0.032+i*2.04)*0.26,
        a = Math.atan2(boat.dz,boat.dx)+turn*interval,
        speed = clamp(Math.hypot(boat.dx,boat.dz)+0.26*interval,0.76,1.88),
        point = (angle,run) => [boat.x+Math.cos(angle)*run,boat.z+Math.sin(angle)*run];
      let angle = a;
      if (!ride.open(point(a,1.36))) {
        const sign = i%2 ? -1 : 1,
          options = [0.41,-0.41,0.86,-0.86,1.35,-1.35,2.04,-2.04,Math.PI];
        angle = options.map(offset=>a+sign*offset).find(candidate=>ride.open(point(candidate,1.44))) ??
          options.map(offset=>a+sign*offset).find(candidate=>ride.open(point(candidate,0.41))) ?? a+Math.PI;
      }
      const next = point(angle,speed*interval);
      if (ride.open(next)) [boat.x,boat.z] = next;
      boat.dx = Math.cos(angle)*speed;
      boat.dz = Math.sin(angle)*speed;
    }
    for (const [i,a] of state.boats.entries()) for (const b of state.boats.slice(i+1)) {
      const dx = b.x-a.x, dz = b.z-a.z, span = Math.hypot(dx,dz);
      if (span<0.001 || span>=distance) continue;
      const u = dx/span, v = dz/span, push = (distance-span)/2, impact = Math.max(0,(a.dx-b.dx)*u+(a.dz-b.dz)*v)*0.84,
        left = [a.x-u*push,a.z-v*push], right = [b.x+u*push,b.z+v*push];
      if (ride.open(left)) [a.x,a.z] = left;
      if (ride.open(right)) [b.x,b.z] = right;
      a.dx -= u*impact; b.dx += u*impact;
      a.dz -= v*impact; b.dz += v*impact;
    }
    for (const boat of state.boats) {
      const a = Math.atan2(boat.dz,boat.dx), delta = Math.atan2(Math.sin(a-boat.angle),Math.cos(a-boat.angle));
      boat.angle += clamp(delta,-0.17,0.17);
    }
  }
  return state.boats;
}

function drawSiteBumpers(mesh, rides, time, moving, winter, nativeMotion = false) {
  const timber = rgb('#bc9b70'), steel = rgb('#4d6d61'), rubber = rgb('#343a3a'),
    cream = rgb('#dfd3b3'), colors = ['#ce7457','#579996','#d7a444','#8f7ba6','#a4aa67'].map(rgb);
  for (const [rideIndex, ride] of (rides?.filter(Boolean) ?? []).entries()) {
    const { water, at, tangent, approach } = ride, atY = ([x,z],height) => [x,height,z];
    if (!moving) {
      const deck = approach.levels.at(-1)[1], station = at(0,ride.from+1.18);
      drawSiteRideAccess(mesh,approach,timber,steel,winter);
      mesh.mark('Site_Attraction_Bumper_Dock','Walkable launch float for free-roaming bumper hovercraft');
      siteRideBox(mesh,station,water,SITE_BUMPER_DOCK_WIDTH,deck-water,SITE_BUMPER_DOCK_LENGTH,tangent,timber);
      for (const u of [-2.65,-1.7,1.7,2.65]) {
        const post = at(u,ride.from+0.65), fender = at(u,ride.from+2.24);
        drawAssemblyMember(mesh,atY(post,deck-0.43),atY(post,deck+0.92),0.16,steel);
        siteRideBox(mesh,fender,water+0.029,0.22,0.27,0.61,tangent,rubber);
        const target = at(u*.91,ride.from+1.16);
        drawSiteRideDownlight(mesh,atY(post,deck+.94),target,tangent,u < 0 ? 1 : 3,
          { size:.22,length:.57,width:.39,intensity:.37,surface:()=>deck,
            accepts:point=>Math.hypot(...sub(point,target))<.56 });
      }
      continue;
    }
    mesh.mark('Site_Attraction_Bumper_Hovercraft','Inflatable skirts, single seats and guarded fans');
    for (const [i,boat] of siteBumperFleet(ride,time).entries()) {
      markSiteMotionPart(mesh, 'Site_Attraction_Bumper_Hovercraft', `bumper-${rideIndex}-${i}`, nativeMotion);
      const current=[boat.x,boat.z], stationAxis=boat.angle, surface=water+(winter ? 0.105 : 0.04),
        foot=(u,v,h)=>atY(siteLine(current,stationAxis,v)(u),surface+h),
        ring=(length,beam,h)=>Array.from({length:12},(_,s)=>foot(length*Math.cos(s*TAU/12),beam*Math.sin(s*TAU/12),h)),
        skirt=ring(1.12,0.98,0.09), shoulder=ring(1.13,0.99,0.29), top=ring(0.92,0.80,0.48),
        paint=colors[i%colors.length];
      for (let j=0;j<skirt.length;j++) {
        const k=(j+1)%skirt.length;
        mesh.quad(skirt[j],skirt[k],shoulder[k],shoulder[j],rubber);
        mesh.quad(shoulder[j],shoulder[k],top[k],top[j],paint);
        mesh.tri(foot(0,0,0.48),top[j],top[k],paint);
      }
      mesh.quad(foot(-0.39,-0.41,0.52),foot(0.23,-0.41,0.52),foot(0.23,0.41,0.52),foot(-0.39,0.41,0.52),rubber);
      drawAssemblyMember(mesh,foot(-0.34,-0.43,0.59),foot(-0.34,0.43,0.59),0.26,steel,0.53);
      drawAssemblyMember(mesh,foot(0.43,0,0.49),foot(0.30,0,0.86),0.10,steel);
      const fan=(j,run)=>foot(run,Math.sin(j*TAU/10)*0.42,1.01+Math.cos(j*TAU/10)*0.42);
      for (let j=0;j<10;j++) {
        mesh.quad(fan(j,-0.71),fan(j+1,-0.71),fan(j+1,-0.89),fan(j,-0.89),steel);
        drawAssemblyMember(mesh,fan(j,-0.9),fan(j+1,-0.9),0.055,rubber);
      }
      for (const x of [-0.24,0,0.24]) drawAssemblyMember(mesh,foot(-0.92,x,0.70),foot(-0.92,x,1.32),0.05,rubber);
      for (const side of [-1,1]) {
        drawAssemblyMember(mesh,foot(0.17,side*0.52,0.46),foot(0.17,side*0.52,0.61),0.039,steel);
        drawRideMarker(mesh,(u,v,h)=>foot(0.17+u,side*0.52+v,0.61+h),i,0.14);
      }
      const blade=time*9+i;
      for (const sign of [-1,1]) mesh.tri(foot(-0.796,0,1.01),
        foot(-0.796,sign*Math.cos(blade)*0.31,1.01+sign*Math.sin(blade)*0.31),
        foot(-0.796,sign*Math.cos(blade+0.45)*0.31,1.01+sign*Math.sin(blade+0.45)*0.31),cream);
    }
  }
}
