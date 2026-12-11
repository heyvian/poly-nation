'use strict';

const atriumWildlifeLayouts = new WeakMap();

function atriumMastTrail(model, mast, base, bridges) {
  const steel = model.feature.ride.towerRadius, radius = mast+.028, bottom = base+.38,
    top = Math.min(bottom+10,model.roofPlan.y-1.2), height = top-bottom;
  if (height<.7) return null;
  const rng = random((model.seed ?? 606)^0x71c3417), turn = rng()<.5 ? -1 : 1,
    left = turn*(.57+rng()*.30), right = -turn*(.40+rng()*.25),
    // Hold an azimuth for a short burst, then change sides at uneven intervals.
    strokes = [[0,0],[.11+rng()*.04,0],[.29+rng()*.05,left],[.44+rng()*.05,left],
      [.60+rng()*.04,right],[.71+rng()*.04,right],[.87+rng()*.04,left*.25],[1,left*.25]],
    count = Math.ceil(height/.14), mid = model.greenhouse.axis+.32;
  function touchesBridge([x,y,z]) {
    return bridges.some(q=>{
      const soffit = q.y-q.depth;
      if (y<soffit-1.16 || y>q.y+1.40) return false;
      const c = Math.cos(q.heading), s = Math.sin(q.heading), across = x*c+z*s, along = -x*s+z*c;
      if (y>soffit-.32 && Math.abs(across-q.offset)<q.width/2+.27) return true;
      if (y>soffit+.41) return false;
      const outer = q.offset-q.width/2+.57;
      return radius<steel+.19 || Math.abs(along)<.58 &&
        across>Math.min(steel,outer)-.24 && across<Math.max(steel,outer)+.24;
    });
  }
  let longest = [];
  // Try the usual face first and rotate around the mast only when a bearing blocks it.
  for (let i=0;i<12;i++) {
    const heading = mid+(i%2 ? 1 : -1)*Math.ceil(i/2)*TAU/12, points = [];
    for (let j=0;j<=count;j++) {
      const t = j/count, next = strokes.findIndex(([end],index)=>index>0 && end>=t),
        [from,a] = strokes[next-1], [to,b] = strokes[next], phase = (t-from)/(to-from),
        shift = a+(b-a)*phase*phase*(3-2*phase),
        angle = heading+shift/radius,
        point = [radius*Math.cos(angle),bottom+height*t,radius*Math.sin(angle)];
      if (touchesBridge(point)) break;
      points.push(point);
    }
    if (points.length>longest.length) longest=points;
    if (points.length===count+1) break;
  }
  if (longest.length<2 || longest.at(-1)[1]-longest[0][1]<.7) return null;
  const [x,,z] = longest[0];
  return {kind:'mast',normal:unit([x,0,z]),points:longest};
}

function atriumWildlifeLayout(model) {
  if (atriumWildlifeLayouts.has(model)) return atriumWildlifeLayouts.get(model);
  if (!model.greenhouse || model.r < 5) return null;
  const r = model.r, mast = atriumMastWrapRadius(model), bridges = model.circulation.bridges ?? [],
    onRing = (radius,a,y) => [radius*Math.cos(a),y,radius*Math.sin(a)],
    storeys = model.layers.map((_,f)=>buildStorey(model,f)),
    flight = [], perches = [], climbs = [],
    clearances = bridges.map(bridge=>({ ...bridge, y:dockWalkLevel(storeys[bridge.f]), depth:atriumBridgeDepth(r,bridge) })),
    railHeight = 1.143, ceiling = model.roofPlan.y-.64, floor = storeys[0].base+.48,
    bridgeVolumes = clearances.map(q=>{
      const x=Math.cos(q.heading), z=Math.sin(q.heading), half=q.width/2+.45;
      return [{x,y:0,z,level:q.offset+half},{x:-x,y:0,z:-z,level:half-q.offset},
        {x:0,y:-1,z:0,level:-q.y+q.depth+.44},{x:0,y:1,z:0,level:q.y+railHeight+.40}];
    });
  function clear(a,b) {
    if ([a,b].some(([x,y,z])=>y<floor || y>ceiling || Math.hypot(x,z)>r-.16)) return false;
    const dx=b[0]-a[0], dz=b[2]-a[2],
      nearest=clamp(-(a[0]*dx+a[2]*dz)/Math.max(1e-9,dx*dx+dz*dz),0,1);
    return Math.hypot(a[0]+nearest*dx,a[2]+nearest*dz)>mast+.50 &&
      !bridgeVolumes.some(planes=>clipDrawingLine(a,b,planes));
  }
  const rings = [mast+(r-mast)*.32,mast+(r-mast)*.66,r-1.35], stations = 16,
    rng=random((model.seed ?? 606)^0x597d7825),
    id = (floor,ring,station) => (floor*rings.length+ring)*stations+station;
  for (const [f,storey] of storeys.entries()) for (const [k,radius] of rings.entries()) {
    for (let i=0;i<stations;i++) {
      const azimuth=(i+.22+(f%3)*.18+(k%2)*.24+(rng()-.5)*.24)*TAU/stations,
        height=clamp(storey.base+2.68+(rng()-.5)*1.56,floor+.24,ceiling-.24);
      flight.push({p:onRing(radius+(rng()-.5)*.76,azimuth,height),links:[]});
    }
  }
  function link(a,b) {
    if (!clear(flight[a].p,flight[b].p)) return;
    flight[a].links.push(b);
    flight[b].links.push(a);
  }
  for (let f=0;f<storeys.length;f++) for (let k=0;k<rings.length;k++) for (let i=0;i<stations;i++) {
    const a = id(f,k,i);
    link(a,id(f,k,(i+1)%stations));
    for (const offset of [-1,0,1]) {
      const next=mod(i+offset,stations);
      if (k+1<rings.length) link(a,id(f,k+1,next));
      if (f+1<storeys.length && offset) link(a,id(f+1,k,next));
    }
  }
  function perch(p,kind,away = null) {
    const facing = Math.atan2(p[2],p[0]), c = Math.cos(facing), s = Math.sin(facing),
      [x,z]=away ?? [-c,-s], lead = [p[0]+.82*x,p[1]+.52,p[2]+.82*z],
      distance = v => Math.hypot(...sub(v,lead));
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
      for (const t of [-extent*.59,extent*.65]) perch(rail(t),'railing',[c,s]);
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
    const trail = atriumMastTrail(model,mast,storeys[0].base,clearances);
    if (trail) climbs.push(trail);
  }
  const layout = {flight,perches,climbs,clear,departures:new Map()};
  atriumWildlifeLayouts.set(model,layout);
  return layout;
}

function roundBirdFlight(points,clear) {
  const path=[points[0]];
  for (let i=1;i<points.length-1;i++) {
    const a=points[i-1], b=points[i], c=points[i+1],
      before=Math.hypot(...sub(b,a)), after=Math.hypot(...sub(c,b));
    let arc=null;
    for (const ratio of [.32,.17,.073]) {
      const cut=Math.min(1.35,before*ratio,after*ratio);
      if (cut<.035) break;
      const start=drawingMix(b,a,cut/before), end=drawingMix(b,c,cut/after);
      const curve=Array.from({length:8},(_,k)=>{
        const t=k/7;
        return drawingMix(drawingMix(start,b,t),drawingMix(b,end,t),t);
      });
      if (curve.every((p,j)=>!j || clear(curve[j-1],p))) { arc=curve; break; }
    }
    path.push(...(arc ?? [b]));
  }
  path.push(points.at(-1));
  return path;
}

function planAtriumFlight(layout, from, to) {
  const {flight,clear} = layout, a=from.lead, b=to.lead,
    [dx,dy,dz]=sub(b,a), span=Math.hypot(dx,dz), lift=Math.min(1.62,.24*span),
    width=Math.min(2.45,.24*span), turn=from.node%2 ? 1 : -1;
  // In open air, arc laterally on departure and change altitude before landing.
  // Crossing two different bends keeps even same-height perches from sharing a plane.
  if (span>2.3) for (const side of [turn,-turn]) for (const up of [1,-1]) {
    const bend=(t,offset,y)=>{
      const [x,h,z]=drawingMix(a,b,t);
      return [x-dz/span*offset*side,h+up*y,z+dx/span*offset*side];
    };
    const arc=[a,bend(.30,width,lift),bend(.69,width*.42,-lift*.44),b];
    if (arc.every((p,i)=>!i || clear(arc[i-1],p)))
      return [from.p,...roundBirdFlight(arc,clear),to.p];
  }
  const previous = new Map([[from.node,null]]), queue = [from.node];
  for (let i=0;i<queue.length && !previous.has(to.node);i++) for (const next of flight[queue[i]].links) {
    if (previous.has(next)) continue;
    previous.set(next,queue[i]);
    queue.push(next);
  }
  if (!previous.has(to.node)) return null;
  const waypoints = [];
  for (let node = to.node; node != null; node = previous.get(node)) waypoints.push(flight[node].p);
  const stations=[a,...waypoints.reverse(),b], route=[a];
  for (let i=0;i<stations.length-1;) {
    let next=stations.length-1;
    while (next>i+1 && !clear(stations[i],stations[next])) next--;
    route.push(stations[next]);
    i=next;
  }
  // A short clear flight still gets a rise and a curved approach.
  if (route.length===2) {
    const rise=drawingMix(a,b,.47);
    rise[1]+=dy>.7 ? -.64 : .84;
    if (clear(a,rise) && clear(rise,b)) route.splice(1,0,rise);
  }
  return [from.p,...roundBirdFlight(route,clear),to.p];
}

function atriumPerchDepartures(layout, from) {
  if (layout.departures.has(from)) return layout.departures.get(from);
  const options = [], sectors = new Map();
  for (const to of layout.perches) {
    const [x,y,z] = sub(to.p,from.p), distance = Math.hypot(x,y,z);
    if (distance < 3.2 || distance > 25) continue;
    const heading = Math.floor((Math.atan2(z,x)+Math.PI)*2/Math.PI),
      height = Math.abs(y)<2.6 ? 1 : y>0 ? 2 : 0, key = heading*3+height,
      score = Math.abs(distance-(height===1 ? 7 : 11)) + (to.kind===from.kind ? 1.4 : 0);
    if (!sectors.has(key)) sectors.set(key,[]);
    sectors.get(key).push({to,score});
  }
  for (const candidates of sectors.values()) {
    candidates.sort((a,b)=>a.score-b.score);
    for (const {to} of candidates) {
      const path = planAtriumFlight(layout,from,to);
      if (!path) continue;
      options.push({to,path});
      break;
    }
  }
  layout.departures.set(from,options);
  return options;
}

function siteWildlifeTerritories(walking, radius, seed) {
  const {plan,landscape} = walking, rng = random(seed^0xb124dc0), territories = [];
  for (let i=0;i<180 && territories.length<13;i++) {
    const angle = rng()*TAU, r = radius+18+rng()*77, size = 2.2+rng()*2.5,
      x = plan.position[0]+Math.cos(angle)*r, z = plan.position[1]+Math.sin(angle)*r;
    if (territories.some(({centre})=>Math.hypot(x-centre[0],z-centre[1])<9) || !landscape.clear([x,z],size+1.15)) continue;
    const index = territories.length, kind = index<6 ? 'rabbit' : index<9 ? 'squirrel' : 'bird',
      ground = (u,v)=>[u,siteTerrainHeight(plan.terrain,u,v)+.025,v], bend = (rng()-.5)*size*.6,
      points = Array.from({length:16},(_,j)=>{
        const t = j/15, d = (t*2-1)*size;
        return ground(x+d*Math.cos(angle)+bend*Math.sin(t*Math.PI),z+d*Math.sin(angle));
      });
    if (points.some((p,j)=>j && Math.abs(p[1]-points[j-1][1])>.42)) continue;
    if (kind==='bird') {
      const a = {p:points[0],kind:'lawn',facing:angle},
        b = {p:points.at(-1),kind:'lawn',facing:angle+Math.PI},
        sweep=(rng()<.5 ? -1 : 1)*size*.34,
        flight = points.map(([u,y,v],j)=>{
          const t=j/15, rise=Math.sin(t*Math.PI),
            side=sweep*rise*Math.sin(TAU*t+.34);
          return [u-side*Math.sin(angle),y+rise*(2.4+1.20*Math.sin(Math.PI*t+.72)),v+side*Math.cos(angle)];
        }),
        departures = new Map([[a,[{to:b,path:flight}]],[b,[{to:a,path:[...flight].reverse()}]]]);
      territories.push({kind,centre:[x,z],perch:a,flight,layout:{departures}});
    } else territories.push({kind,centre:[x,z],route:{kind:'turf',points}});
  }
  return territories;
}

function wildlifeTrailPoint(points, t) {
  const index = t*(points.length-1), next = Math.min(points.length-1,Math.floor(index)+1);
  return drawingMix(points[Math.floor(index)],points[next],index%1);
}

function wildlifeTrailBetween(points, from, to) {
  const a = from*(points.length-1), b = to*(points.length-1), between = [];
  for (let j=Math.floor(Math.min(a,b))+1;j<Math.max(a,b);j++) between.push(points[j]);
  return [wildlifeTrailPoint(points,from),...(from<to ? between : between.reverse()),wildlifeTrailPoint(points,to)];
}

function wildlifeThreat(a, sim, radius) {
  let nearest = null, distance = radius;
  function consider(p) {
    const d = Math.hypot(a.p[0]-p[0],a.p[1]-p[1]-1.05,a.p[2]-p[2]);
    if (d<distance) [nearest,distance] = [p,d];
  }
  if (sim.wildlifeObserver) consider(sim.wildlifeObserver);
  if (!state.showPeople) return nearest;
  for (const person of sim.people) if (person.active!==false && person.rideSeat == null) consider(person.p);
  return nearest;
}

function seedAtriumWildlife(sim) {
  const layout = atriumWildlifeLayout(sim.m);
  if (!layout) return;
  const rng = random((sim.m.seed ?? 606)^0x1968db3);
  const {perches,climbs} = layout, birds = sim.animals.filter(a=>a.kind==='bird').slice(0,4),
    squirrels = sim.animals.filter(a=>a.kind==='squirrel').slice(0,3);
  for (const [i,agent] of birds.entries()) {
    const type = ['railing','window bay','pipe','railing'][i], matching = perches.filter(place=>place.kind===type),
      pool = matching.length ? matching : perches;
    if (!pool.length) break;
    const perch = pool[Math.floor(pool.length*(i+.28)/birds.length)];
    agent.p = [...perch.p]; agent.angle = perch.facing;
    agent.atriumWildlife = { layout, perch, path:null, wait:1+i*1.9, bird:true, mode:'perch',
      rng:random(Math.floor(rng()*0xffffffff)), lookAgain:0 };
  }
  for (const [i,agent] of squirrels.entries()) {
    const kind = ['wall','mast','railing'][i], choices = climbs.filter(route=>route.kind===kind);
    if (!choices.length) continue;
    const route = choices[Math.floor(rng()*choices.length)], at = .16+i*.19;
    agent.p = wildlifeTrailPoint(route.points,at);
    agent.atriumWildlife = { route, path:null, wait:.7+i*1.3, at, mode:'watch',
      direction:unit(sub(wildlifeTrailPoint(route.points,at+.01),agent.p)),
      rng:random(Math.floor(rng()*0xffffffff)), lookAgain:0 };
  }
}

function advanceAtriumWildlife(a,sim,dt) {
  const motion = a.atriumWildlife, {rng} = motion;
  if ((motion.lookAgain-=dt)<=0) {
    motion.lookAgain = .31+rng()*.23;
    motion.threat = wildlifeThreat(a,sim,motion.bird ? 2.6 : 2.15);
    if (!motion.path && motion.threat && motion.mode!=='hide') motion.wait = 0;
  }
  if (!motion.path) {
    motion.wait -= dt;
    if (motion.wait>0) return;
    if (motion.bird) {
      let next = null, best = -Infinity;
      for (const option of atriumPerchDepartures(motion.layout,motion.perch)) {
        const {to} = option;
        if (sim.animals.some(peer=>peer.atriumWildlife?.perch===to && peer!==a)) continue;
        const weight = motion.threat
          ? Math.hypot(...sub(to.p,motion.threat))*.64 + Math.max(0,to.p[1]-a.p[1])*.46 + rng()*2
          : rng()*4 + (to.kind!==motion.perch.kind ? 1.5 : 0);
        const score = weight-(to===motion.previous ? 5 : 0);
        if (score>best) [next,best] = [option,score];
      }
      if (!next) { motion.wait = 2.5; return; }
      motion.previous = motion.perch;
      motion.path = next.path;
      motion.perch = next.to;
      motion.mode = motion.threat ? 'flee' : 'fly';
    } else {
      const points = motion.route.points;
      const at = motion.threat
        ? Math.hypot(...sub(points[0],motion.threat))>Math.hypot(...sub(points.at(-1),motion.threat)) ? .03 : .97
        : motion.at<.5 ? .52+rng()*.45 : .03+rng()*.45;
      if (Math.abs(at-motion.at)<.04) { motion.mode = 'hide'; motion.wait = 2.4; return; }
      motion.path = wildlifeTrailBetween(points,motion.at,at);
      motion.at = at;
      motion.mode = motion.threat ? 'retreat' : motion.route.normal ? 'climb' : 'forage';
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
    const fled = motion.mode==='flee' || motion.mode==='retreat';
    motion.mode = motion.bird ? 'perch' : fled ? 'hide' : 'watch';
    motion.wait = motion.bird ? 4+rng()*13 : fled ? 2+rng()*3 : .75+rng()*3.4;
    if (motion.bird) a.angle = motion.perch.facing;
  }
}

function atriumWildlifeSpeed(a) {
  const moving = a.atriumWildlife?.mode;
  if (a.kind==='bird') return (moving==='flee' ? 5.2 : 3.25)+a.i*.19;
  if (a.kind==='rabbit') return moving==='retreat' ? 2.8 : 1.1;
  return (moving==='retreat' ? 2.18 : moving==='climb' ? .92 : .72)+a.i*.08;
}

function drawSiteWildlife(mesh, walking, elapsed, model, observer, visible, step, player) {
  walking.wildlife ??= siteWildlifeTerritories(walking,model.R,model.seed ?? 606).map((place,i)=>{
    const {kind,perch,layout,route} = place, at = .09+(i%3)*.30, bird = kind==='bird';
    return {kind,i:i%5,p:bird ? [...perch.p] : wildlifeTrailPoint(route.points,at),
      angle:perch?.facing ?? 0,atriumWildlife:{route,perch,layout,bird,at,mode:bird ? 'perch' : 'watch',
        wait:.8+i*.53,lookAgain:0,rng:random((model.seed ?? 606)+i*1879)}};
  });
  const sim = {people:walking.people,animals:walking.wildlife,wildlifeObserver:player};
  for (const a of sim.animals) {
    if (step && elapsed>0) advanceAtriumWildlife(a,sim,elapsed);
    if (!visible(a.p) || observer && visitorViewDetail(observer,a.p)==='hidden') continue;
    const moving = a.atriumWildlife.path;
    if (a.kind==='bird') lowPolyBird(mesh,...a.p,a.angle,{magpie:true,flight:moving ? a.travel*13 : undefined,
      direction:a.atriumWildlife.direction});
    else (a.kind==='squirrel' ? lowPolySquirrel : lowPolyRabbit)(mesh,...a.p,a.angle,{travel:moving ? a.travel : undefined});
  }
}
