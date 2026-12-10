'use strict';

const atriumWildlifeLayouts = new WeakMap();

function atriumWildlifeLayout(model) {
  if (atriumWildlifeLayouts.has(model)) return atriumWildlifeLayouts.get(model);
  if (!model.greenhouse || model.r < 5) return null;
  const r = model.r, mast = atriumMastWrapRadius(model), bridges = model.circulation.bridges ?? [],
    onRing = (radius,a,y) => [radius*Math.cos(a),y,radius*Math.sin(a)],
    storeys = model.layers.map((_,f)=>buildStorey(model,f)),
    flight = [], perches = [], climbs = [],
    clearances = bridges.map(bridge=>({ ...bridge, y:dockWalkLevel(storeys[bridge.f]), depth:atriumBridgeDepth(r,bridge) })),
    railHeight = 1.143;
  function clear(a,b) {
    const steps = Math.ceil(Math.hypot(...sub(b,a))/.32);
    for (let i=0;i<=steps;i++) {
      const [x,y,z] = drawingMix(a,b,i/Math.max(1,steps)), rad = Math.hypot(x,z);
      if (rad < mast+.44 || rad > r+.02 || clearances.some(q=>
        y >= q.y-q.depth-.38 && y <= q.y+railHeight+.31 &&
        Math.abs(x*Math.cos(q.heading)+z*Math.sin(q.heading)-q.offset) < q.width/2+.32)) return false;
    }
    return true;
  }
  const rings = [mast+(r-mast)*.32,mast+(r-mast)*.67,r-.82], stations = 16,
    id = (floor,ring,station) => (floor*rings.length+ring)*stations+station;
  for (const [f,storey] of storeys.entries()) for (const [k,radius] of rings.entries()) {
    for (let i=0;i<stations;i++) flight.push({p:onRing(radius,(i+.31)*TAU/stations,storey.base+2.78),links:[]});
  }
  function link(a,b) {
    if (!clear(flight[a].p,flight[b].p)) return;
    flight[a].links.push(b);
    flight[b].links.push(a);
  }
  for (let f=0;f<storeys.length;f++) for (let k=0;k<rings.length;k++) for (let i=0;i<stations;i++) {
    const a = id(f,k,i);
    link(a,id(f,k,(i+1)%stations));
    if (k+1<rings.length) link(a,id(f,k+1,i));
    if (f+1<storeys.length) link(a,id(f+1,k,i));
  }
  function perch(p,kind) {
    const facing = Math.atan2(p[2],p[0]), c = Math.cos(facing), s = Math.sin(facing),
      lead = [p[0]-.64*c,p[1]+.30,p[2]-.64*s], distance = v => Math.hypot(...sub(v,lead));
    const candidates = flight.map(({p},id)=>({id,p,d:distance(p)})).filter(({d})=>d<9.5).sort((a,b)=>a.d-b.d);
    const target = candidates.find(n=>clear(lead,n.p));
    if (target) perches.push({p,lead,node:target.id,kind,facing:facing+Math.PI});
  }
  for (const [f,{base}] of storeys.entries()) {
    if (!f) continue;
    const arcs = atriumGuardSpans(model,f).filter(([a,b])=>(b-a)*r>1.5);
    for (const [a,b] of arcs) perch(onRing(r,(a+b)/2,base+railHeight),'railing');
    for (const bridge of bridges.filter(bridge=>bridge.f===f)) {
      const {heading,offset,width} = bridge, c = Math.cos(heading), s = Math.sin(heading),
        u = offset+width/2, extent = Math.sqrt(r*r-u*u),
        rail = t => [u*c-t*s,base+railHeight,u*s+t*c];
      for (const t of [-extent*.59,extent*.65]) perch(rail(t),'railing');
      const ends = [.20,.59].map(fraction=>rail(extent*fraction));
      climbs.push({kind:'railing',points:ends});
    }
  }
  const plans = coreProgrammePlans(model), climbing = planAtriumClimbing(model);
  for (const [room,detail] of plans) {
    if (Math.abs(room.r-r)>.002) continue;
    const storey = storeys[room.f],
      {windows,door} = coreRoomOpenings(model,room,detail,storey,climbing);
    for (const window of windows) {
      if (!window.projection) continue;
      const [,a,b] = coreRoomBayFaces(r,window,onRing), p = drawingMix(a,b,.49);
      p[1] = window.top+.052;
      perch(p,'window bay');
    }
    const angle = room.start+.22/r;
    if (room.f <= 3 && room.end-angle > .73/r && ![door,...windows].some(open=>open && open.start<angle+.22/r && open.end>angle-.22/r) &&
      atriumHeatClearArcs(model,room.f).some(([a,b])=>angle>=a && angle<=b)) {
      climbs.push({kind:'wall',normal:[-Math.cos(angle),0,-Math.sin(angle)],
        points:[onRing(r-.028,angle,storey.base+.48),onRing(r-.028,angle,storey.soffit-.49)]});
    }
  }
  for (const row of atriumHeatLayout(model)) for (const [i,bay] of row.bays.entries()) {
    const {pipes,angleAt} = atriumHeatRoomAssembly(model,row.f,i,bay);
    if (!pipes.length) continue;
    const {left,right,height,depth,diameter} = pipes[0], a = angleAt(left), b = angleAt(right),
      p = drawingMix(onRing(r-depth,a,row.base+height),onRing(r-depth,b,row.base+height),.46);
    p[1] += diameter/2+.012;
    perch(p,'pipe');
  }
  if (mast>0) {
    const a = model.greenhouse.axis+.32, bottom = storeys[0].base+.38, top = Math.min(bottom+10,model.roofPlan.y-1.2);
    if (top>bottom+.7) climbs.push({kind:'mast',normal:[Math.cos(a),0,Math.sin(a)],
      points:[onRing(mast+.028,a,bottom),onRing(mast+.028,a,top)]});
  }
  const layout = {flight,perches,climbs};
  atriumWildlifeLayouts.set(model,layout);
  return layout;
}

function planAtriumFlight(layout, from, to) {
  const {flight} = layout, previous = new Map([[from.node,null]]), queue = [from.node];
  for (let i=0;i<queue.length && !previous.has(to.node);i++) for (const next of flight[queue[i]].links) {
    if (previous.has(next)) continue;
    previous.set(next,queue[i]);
    queue.push(next);
  }
  if (!previous.has(to.node)) return null;
  const waypoints = [];
  for (let node = to.node; node != null; node = previous.get(node)) waypoints.push(flight[node].p);
  return [from.p,from.lead,...waypoints.reverse(),to.lead,to.p];
}

function seedAtriumWildlife(sim) {
  const layout = atriumWildlifeLayout(sim.m);
  if (!layout) return;
  const {perches,climbs} = layout, birds = sim.animals.filter(a=>a.kind==='bird').slice(0,4),
    squirrels = sim.animals.filter(a=>a.kind==='squirrel').slice(0,3);
  for (const [i,agent] of birds.entries()) {
    const type = ['railing','window bay','pipe','railing'][i], matching = perches.filter(place=>place.kind===type),
      pool = matching.length ? matching : perches;
    if (!pool.length) break;
    const perch = pool[Math.floor(pool.length*(i+.28)/birds.length)];
    agent.p = [...perch.p]; agent.angle = perch.facing;
    agent.atriumWildlife = { layout, perch, path:null, wait: 1+i*1.9, bird:true };
  }
  for (const [i,agent] of squirrels.entries()) {
    const kind = ['wall','mast','railing'][i], choices = climbs.filter(route=>route.kind===kind);
    if (!choices.length) continue;
    const route = choices[Math.floor(sim.rng()*choices.length)];
    agent.p = [...route.points[0]];
    agent.atriumWildlife = { route, path:null, wait:.7+i*1.3, reverse:false };
  }
}

function advanceAtriumWildlife(a,sim,dt) {
  const motion = a.atriumWildlife;
  if (!motion.path) {
    motion.wait -= dt;
    if (motion.wait>0) return;
    if (motion.bird) {
      const pool = motion.layout.perches, start = Math.floor(sim.rng()*pool.length);
      for (let i=0;i<pool.length;i++) {
        const perch = pool[(start+i)%pool.length];
        if (perch===motion.perch || Math.hypot(...sub(perch.p,a.p))<2.8) continue;
        motion.path = planAtriumFlight(motion.layout,motion.perch,perch);
        if (motion.path) { motion.perch = perch; break; }
      }
      if (!motion.path) { motion.wait = 3; return; }
    } else {
      const points = motion.route.points;
      motion.path = motion.reverse ? [...points].reverse() : points;
      motion.reverse = !motion.reverse;
    }
    motion.step = 1;
  }
  let distance = dt*atriumWildlifeSpeed(a);
  while (motion.path && distance>1e-7) {
    const target = motion.path[motion.step], delta = sub(target,a.p), length = Math.hypot(...delta),
      step = Math.min(distance,length);
    if (length>1e-7) {
      motion.direction = delta.map(n=>n/length);
      if (Math.hypot(delta[0],delta[2])>.01) a.angle = Math.atan2(delta[2],delta[0]);
      a.p = drawingMix(a.p,target,step/length);
      a.travel = (a.travel ?? 0)+step;
    }
    distance -= step;
    if (step+1e-7<length) break;
    if (++motion.step < motion.path.length) continue;
    motion.path = null;
    motion.wait = motion.bird ? 3+sim.rng()*12 : 1.5+sim.rng()*4.5;
    if (motion.bird) a.angle = motion.perch.facing;
  }
}

function atriumWildlifeSpeed(a) {
  return a.kind === 'bird' ? 3.25+a.i*.19 : 1.32+a.i*.08;
}
