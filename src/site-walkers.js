'use strict';

// Trace only the paving and bridge decks that survived the site fit.
function siteWalkingTrails(paths, bridges, plan, pavement, visible, blocked, pathRooms, features) {
  const trails = [];
  function add(points, width, kind = 'path') {
    if (points.length < 2) return;
    const samples = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const a = points[i-1], b = points[i], length = Math.hypot(...sub(a,b));
      if (length < 0.01) continue;
      const count = Math.ceil(length / 1.25);
      for (let k = 1; k <= count; k++) samples.push(drawingMix(a,b,k/count));
    }
    if (samples.length >= 2) trails.push({ points: samples, width, kind });
  }
  function trace(route, low, high, width, height, legal, kind) {
    const steps = Math.max(1, Math.ceil((high-low) / 1.16)),
      stations = [...Array.from({length:steps+1}, (_,i) => low+(high-low)*i/steps),
        ...route.segments.map(({to}) => to).filter(to => to > low && to < high)].sort((a,b) => a-b);
    let run = [];
    for (const station of stations) {
      const [x,z] = route.at(station), p = [x,0,z];
      const last = run.at(-1), walkable = visible(p) && legal(p);
      if (!walkable || last && !legal([(x+last[0])/2,0,(z+last[2])/2])) {
        add(run,width,kind);
        run = [];
      }
      if (walkable) run.push([x,height(p,station),z]);
    }
    add(run,width,kind);
  }
  for (const { points, width } of paths) {
    const route = siteDistrictRoute(points);
    trace(route,0,route.length,width,pavement,p => !blocked(p),'path');
  }
  for (const bridge of bridges)
    trace(bridge.route,bridge.from,bridge.to,bridge.width,(p,s) => siteDistrictBridgeHeight(bridge,pavement,p,s),() => true,'bridge');
  for (const { origin, center, link, level } of pathRooms)
    add([pavementPoint(origin),...sitePathLinkPoints(link).slice().reverse(),
      [center[0],level,center[1]]],link.width,'path-room');
  function pavementPoint([x,z]) { return [x,pavement([x,0,z]),z]; }
  if (plan.publicCutThrough) add(plan.publicCutThrough,2.25,'atrium');
  for (const walk of plan.accesses) {
    const points = ({at,nodes}) => nodes.map(([s,y]) => { const [x,z] = at(s); return [x,y,z]; }),
      path = points(walk);
    if (walk.innerWalk) path.unshift(...points(walk.innerWalk));
    add(path,walk.width,'approach');
    const tie = walk.districtTie;
    if (tie?.a) add(sitePathLinkPoints(tie),tie.width,'tie');
  }
  if (plan.climbingPlaza) {
    const { at, width, nodes, tie, entryStation } = plan.climbingPlaza,
      stations = Number.isFinite(entryStation) ? [...nodes,[entryStation,siteWalkHeight(nodes,entryStation)]].sort((a,b)=>a[0]-b[0]) : nodes,
      atLevel = ([s,y]) => { const [x,z] = at(s); return [x,y,z]; };
    add(stations.map(atLevel),width);
    if (tie?.a) {
      const route = sitePathLinkPoints(tie).slice();
      if (Number.isFinite(entryStation)) route.unshift(atLevel([entryStation,siteWalkHeight(nodes,entryStation)]));
      add(route,tie.width,'tie');
    }
  }
  const plazas = [...(plan.publicZones ?? []),...(features?.plazas ?? []).filter(Boolean)];
  for (const { link } of plazas) if (link?.a)
    add(sitePathLinkPoints(link).slice().reverse(),link.width,'plaza');
  const rideTies = features && [features.wheel,...features.coasters,...features.docks,...features.swings,...features.bumpers]
    .map(ride=>ride?.approach?.tie) || [];
  for (const tie of [...rideTies,plan.gantryBoarding?.tie,plan.gantryBoarding?.liftTie])
    if (tie?.a) add(sitePathLinkPoints(tie),tie.width,'ride-access');
  if (plan.pumphousePlaza) {
    const { origin, center, level } = plan.pumphousePlaza;
    add([[origin[0],level-0.018,origin[1]],[center[0],level,center[1]]],1.5,'plaza');
  }
  if (plan.gantryBoarding) {
    const { at, deck, limit, platformOutside, stair, liftBypass } = plan.gantryBoarding,
      flight = stair.levels.map(level=>siteRideEdge(stair,level,0)),
      end = Math.floor(limit)-0.45, count = Math.ceil(end/1.8),
      concourse = platformOutside-1.33;
    add(flight,stair.width,'boarding-stair');
    // Follow the opening between the guards and take the inward lane around the lift.
    for (const [side,radius,width] of [[1,concourse,0.9],[-1,liftBypass?.lane ?? concourse,liftBypass ? 1.0 : 0.9]]) {
      const run = Array.from({length:count+1},(_,i)=>{
        const [x,z] = at(side*end*i/count,radius);
        return [x,deck,z];
      });
      add([flight.at(-1),...run],width,'platform');
    }
  }
  return trails;
}

function sitePedestrianNetwork(plan, { vectors, plan: roads, cutsAt, bridgesAt }, pathRooms = [], features = null) {
  const range = plan.terrain.size/2,
    blocked = p => {
      const [x,,z] = p, box = { minX:x,maxX:x,minZ:z,maxZ:z };
      return [...cutsAt(box),...bridgesAt(box)].some(({planes}) => planes.every(plane => drawingDistance(p,plane) <= 0));
    },
    trails = siteWalkingTrails(vectors.paths,roads.bridges,plan,([x,,z]) =>
      siteTerrainHeight(plan.terrain,x,z)+SITE_PATH_SURFACE,
    ([x,,z]) => Math.abs(x) <= range && Math.abs(z) <= range,blocked,pathRooms,features),
    nodes = [], edges = [], buckets = new Map(), cell = 2;
  function link(a,b) {
    if (edges[a].some(edge => edge.to === b)) return;
    const p = nodes[a].p, q = nodes[b].p, length = Math.hypot(...sub(p,q)),
      // Keep wheelchair trips on continuous grades, including the fitted lobby walks.
      kind = Math.abs(p[1]-q[1]) > Math.hypot(p[0]-q[0],p[2]-q[2])*0.13 + 0.035 ? 'stairs' : 'walk',
      len = Math.max(0.015,length);
    edges[a].push({to:b,len,path:[p,q],kind});
    edges[b].push({to:a,len,path:[q,p],kind});
  }
  for (const [trail,{points,width,kind}] of trails.entries()) for (const [i,p] of points.entries()) {
    const id = nodes.length, first = i === 0, last = i === points.length-1,
      heading = sub(points[Math.min(i+1,points.length-1)],points[Math.max(0,i-1)]),
      node = {id,p,trail,width,kind,end:first||last,pause:['path-room','plaza'].includes(kind) && last,heading:Math.atan2(heading[2],heading[0])};
    nodes.push(node);
    edges.push([]);
    if (!first) link(id-1,id);
    const x = Math.floor(p[0]/cell), z = Math.floor(p[2]/cell), nearby = new Map();
    for (let u=x-1;u<=x+1;u++) for (let v=z-1;v<=z+1;v++) {
      for (const other of buckets.get(u+'/'+v) ?? []) {
        if (other.trail === trail || Math.abs(p[1]-other.p[1]) > 0.24 ||
          (!node.end && !other.end && Math.abs(Math.sin(node.heading-other.heading)) < 0.32)) continue;
        const distance = Math.hypot(p[0]-other.p[0],p[2]-other.p[2]);
        if (distance > Math.min(1.52,(width+other.width)/2-0.18) || distance >= (nearby.get(other.trail)?.distance ?? Infinity)) continue;
        const middle = [(p[0]+other.p[0])/2,(p[2]+other.p[2])/2],
          spansWater = kind === 'bridge' || kind === 'atrium' || other.kind === 'bridge' || other.kind === 'atrium';
        if (plan.water.overlaps(middle) && (!spansWater || Math.min(p[1],other.p[1]) < plan.water.level+0.36)) continue;
        nearby.set(other.trail,{other,distance});
      }
    }
    for (const { other } of nearby.values()) link(other.id,id);
    const key = x+'/'+z;
    if (!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key).push(node);
  }
  // Use connected components to choose only destinations a person can reach.
  const components = [];
  for (const node of nodes) {
    if (node.component != null) continue;
    const list = [node.id], index = components.length;
    node.component = index;
    for (let i=0;i<list.length;i++) for (const {to} of edges[list[i]]) {
      if (nodes[to].component != null) continue;
      nodes[to].component = index;
      list.push(to);
    }
    components.push(list);
  }
  return {nodes,edges,components};
}

function placeDistrictVisitors(network, count, seed, position, existing = []) {
  if (!network?.nodes.length || !count) return [];
  const coats = ['#9c7564','#727f91','#a08769','#6f8b71','#777085','#9e6b54'],
    faces = ['#d9b28b','#ad7f62','#825f50','#c59a75','#e2be9c'],
    near = network.nodes.filter(({p,component}) => network.components[component].length >= 5 &&
      Math.hypot(p[0]-position[0],p[2]-position[1]) < 178),
    pool = near.length ? near : network.nodes;
  const occupied = new Set(existing.map(person=>person.node));
  return Array.from({length:count},(_,i) => {
    if (existing[i]) return existing[i];
    const rng = random((seed ^ Math.imul(i+1,0x7a1f0b26)) >>> 0),
      pick = values => values[Math.floor(rng()*values.length)],
      start = Array.from({length:8},()=>pick(pool)).find(node=>!occupied.has(node.id)) ?? pick(pool),
      {id,p,heading} = start;
    occupied.add(id);
    return {i,node:id,p,angle:heading,rng,travel:0,speed:0.86+rng()*0.66,lane:0.20+rng()*0.73,
      dog:i%12===5,style:{h:1.16+rng()*0.73,cloth:pick(coats),skin:pick(faces)}};
  });
}

function siteVisitorLane(width, lane) {
  return Math.max(0,Math.min(2.8,width/2-0.38))*lane;
}

function advanceDistrictVisitors(people, network, elapsed, winter) {
  for (const a of people) {
    const crowd = people.filter(b=>b!==a && Math.abs(a.p[1]-b.p[1])<0.55 &&
      Math.hypot(a.p[0]-b.p[0],a.p[2]-b.p[2])<1.5);
    const forward = [Math.cos(a.angle),0,Math.sin(a.angle)],
      ahead = crowd.some(b=>{
        const offset = sub(b.pose??b.p,a.pose??a.p);
        return dot(offset,forward)>0.02 && dot(offset,forward)<0.93 &&
          Math.abs(offset[0]*forward[2]-offset[2]*forward[0])<0.53;
      });
    const waiting = Math.min(elapsed,a.pause ?? 0);
    a.pause = (a.pause ?? 0)-waiting;
    let remaining = (elapsed-waiting)*a.speed*(winter ? 0.89 : 1)*(ahead?0.30:1);
    while (remaining > 0) {
      const choices = network.edges[a.node];
      if (!choices.length) break;
      if (!a.edge) {
        const forward = choices.filter(edge => edge.to !== a.previous),
          options = forward.length ? forward : choices,
          along = options.find(edge => network.nodes[edge.to].trail === network.nodes[a.node].trail);
        a.edge = along && a.rng() < 0.70 ? along : options[Math.floor(a.rng()*options.length)];
        a.progress = 0;
      }
      const { path:[p,q],len,to } = a.edge, distance = Math.min(remaining,len-a.progress);
      a.progress += distance;
      a.travel += distance;
      remaining -= distance;
      a.p = drawingMix(p,q,a.progress/len);
      if (Math.hypot(q[0]-p[0],q[2]-p[2]) > 0.01) a.angle = Math.atan2(q[2]-p[2],q[0]-p[0]);
      if (a.progress >= len-1e-8) {
        a.previous = a.node;
        a.node = to;
        a.edge = null;
        // District visitors can stop to look or rest at a fitted destination.
        if (network.nodes[to].pause && a.rng() < 0.72) {
          a.pause = 4.5+a.rng()*10;
          break;
        }
      }
    }
    const current = network.nodes[a.node], next = network.nodes[a.edge?.to ?? a.node],
      direction = [-Math.sin(a.angle),0,Math.cos(a.angle)],
      width = Math.min(current.width,next.width, a.edge?.kind==='stairs' ? 1.6 : Infinity),
      room = siteVisitorLane(width,1), normal = siteVisitorLane(width,a.lane);
    let padding = 0;
    for (const neighbour of crowd) {
      const offset = sub(neighbour.pose??neighbour.p,a.p), sideways = dot(offset,direction)-normal,
        distance = Math.hypot(dot(offset,forward),sideways);
      if (distance<0.72) padding -= Math.sign(sideways||0.01)*(0.72-distance)*0.9;
    }
    const across = clamp(normal+padding,-room,room);
    a.side = (a.side ?? across)+(across-(a.side ?? across))*Math.min(1,elapsed*5);
    a.pose = a.p.map((x,i)=>x+direction[i]*a.side);
  }
}

function drawDistrictVisitors(people, visible, mesh = meshBuilder(), winter = false, eye) {
  for (const a of people) {
    const p = a.pose ?? a.p;
    if (!visible(p)) continue;
    const detail = visitorViewDetail(eye,p);
    if (detail === 'hidden') continue;
    if (state.showPeople) drawExposurePerson(mesh,'district-'+a.i,p,figure => {
      const style = a.appearance ??= visitorAppearance(a.i+37,a.style);
      lowPolyPerson(figure,p[0],p[1]+0.022,p[2],a.angle,{ ...style,winter,detail,travel:a.pause > 0 ? undefined : a.travel });
    });
    if (a.dog && state.showAnimals) {
      const facing = [Math.cos(a.angle),Math.sin(a.angle)];
      lowPolyDog(mesh,p[0]-facing[0]*0.89,p[1]+0.015,p[2]-facing[1]*0.89,a.angle,
        {s:0.9,stride:a.pause > 0 ? 0 : Math.sin(a.travel*9)*0.058});
    }
  }
  return mesh;
}

// Cross the seam at an actual lobby landing, keeping the building population and its scoring separate.
function siteBuildingTour(agent, sim, district) {
  const {network,plan} = district, {nodes,components} = network, gate = sim.graph.nodes[agent.node],
    c = Math.cos(plan.angle), s = Math.sin(plan.angle), [x,z] = plan.position,
    world = ([u,y,v]) => [x+c*u-s*v,y+plan.foundation,z+s*u+c*v],
    local = ([u,y,v]) => [(u-x)*c+(v-z)*s,y-plan.foundation,-(u-x)*s+(v-z)*c];
  function landingAt(point) {
    let best = 0.24, found = null;
    for (const node of nodes) {
      const distance = Math.hypot(...sub(node.p,point));
      if (distance >= best) continue;
      best = distance;
      found = node;
    }
    return found;
  }
  const start = landingAt(world(gate.p));
  if (!start) return null;
  const group = components[start.component],
    distance = i => Math.hypot(...sub(nodes[i].p,start.p)),
    candidates = group.filter(i => distance(i) >= 24 && distance(i) <= 164),
    pool = candidates.length ? candidates : group.filter(i => distance(i) >= 4 && distance(i) <= 210);
  if (!pool.length) return null;
  agent.tours = (agent.tours ?? 0)+1;
  const rng = random((state.seed ^ Math.imul(agent.i+1,0x628d4b2d) ^ Math.imul(agent.tours,0x43cb27)) >>> 0),
    ramps = !agent.wheelchair;
  for (let i=0;i<8;i++) {
    const target = pool[Math.floor(rng()*pool.length)],
      trip = shortestPath(network,start.id,target,'human',ramps),
      outbound = trip?.reduce((sum,edge) => sum+edge.len,0);
    if (!trip?.length || outbound > 235) continue;
    let back = null, entry = gate.id;
    for (const id of sim.graph.siteEntries ?? []) {
      if (id === gate.id || rng() < 0.45) continue;
      const alternate = landingAt(world(sim.graph.nodes[id].p));
      if (!alternate || alternate.component !== start.component) continue;
      const path = shortestPath(network,target,alternate.id,'human',ramps);
      if (path && path.reduce((sum,edge) => sum+edge.len,0) < Math.min(outbound*1.50,235)) {
        back = path.map(({path}) => path[1]);
        entry = id;
        break;
      }
    }
    const there = [start.p,...trip.map(({path}) => path[1])],
      home = back ?? there.slice(0,-1).reverse(),
      points = [...there,...home].map(local);
    points.unshift([...agent.p]);
    points.push([...sim.graph.nodes[entry].p]);
    return { points, step:1, entry };
  }
  return null;
}

function advanceSiteBuildingTour(a, dt) {
  const trip = a.districtTrip;
  let remaining = dt*a.speed;
  while (trip.step < trip.points.length && remaining > 0) {
    const target = trip.points[trip.step], delta = sub(target,a.p), length = Math.hypot(...delta);
    if (Math.hypot(delta[0],delta[2]) > 0.01) a.angle = Math.atan2(delta[2],delta[0]);
    if (length > 0) a.travel = (a.travel ?? 0) + Math.hypot(delta[0],delta[2])*Math.min(1,remaining/length);
    if (length > remaining) {
      a.p = drawingMix(a.p,target,remaining/length);
      return false;
    }
    a.p = [...target];
    trip.step++;
    remaining -= length;
  }
  return trip.step === trip.points.length;
}
