'use strict';

// Export only compact motion and route data. The Windows viewer advances it on
// its own clock after the shared project solver has closed.
const desktopCoordinates = values => values.map(value => Math.round(value * 10000) / 10000);
const desktopYaw = angle => [Math.cos(angle), 0, Math.sin(angle)];
const desktopPose = (position, x = [1, 0, 0], y = [0, 1, 0]) => desktopCoordinates([...position, ...x, ...y]);

function desktopTrack(tracks, id, duration, interval, pose, returnTrip = false) {
  const count = Math.ceil(duration / interval);
  tracks[id] = { type: 'track', duration, returnTrip, frames: Array.from({ length: count + 1 }, (_, i) => pose(i * duration / count)) };
}

function desktopRideMotion({ mesh, motion, placed }, graph, point, authored) {
  const tracks = {}, rides = [], at = ([x,z], y) => [x,y,z],
    board = (id, name, anchor, part, eye, forward, rule, other = {}) =>
      rides.push({ id, name, anchor, part, eye, forward, rule, range:2.65, ...other });
  if (motion) {
    const { features, terrain, airship, winter } = motion, wheel = features.wheel;
    if (wheel) {
      const [x,z] = wheel.at(0,wheel.center), [u,v] = wheel.at(1,wheel.center), [s,t] = wheel.at(0,wheel.center+1);
      tracks.wheel = { type: 'wheel', pivot: [x,wheel.y,z], tangent: [u-x,0,v-z],
        depth: [s-x,0,t-z], radius: STUDIO_WHEEL_CABIN_RADIUS, drop: STUDIO_WHEEL_CABIN_DROP,
        water: wheel.water, stepTravel: SITE_WHEEL_STEP_TRAVEL, custom: false,
        spokes: siteWheelPose(0).spokes };
      board('wheel','Ferris wheel',at(wheel.at(0,wheel.center-STUDIO_WHEEL_LANDING),wheel.water+0.47),
        'wheel',[x,0,z],desktopYaw(wheel.normal+Math.PI),'wheel',{ range:2.25 });
    }
    for (const [i, coaster] of (features.coasters ?? []).filter(Boolean).entries()) {
      siteCoasterTrainPose(coaster,0);
      const period = coaster.trainTiming.times.at(-1)+6.5;
      for (let j=0; j<coaster.cars; j++) desktopTrack(tracks,`coaster-${i}-${j}`,period,0.065,time => {
        const { p, forward, up } = siteCoasterTrainPose(coaster,time).car(j);
        return desktopPose(p,forward,up);
      });
      const car = Math.floor((coaster.cars-1)/2), {p,forward,up} = siteCoasterTrainPose(coaster,0).car(car);
      board(`coaster-${i}`,'Roller coaster',at(coaster.station,coaster.approach.levels.at(-1)[1]),
        `coaster-${i}-${car}`,p.map((value,j)=>value+up[j]*1.40),forward,'stop',{ period,end:6.35,range:3.1 });
    }
    for (const [i, ride] of (features.swings ?? []).filter(Boolean).entries()) {
      const rest = siteSwingBoatPose(ride,terrain,0), [x,z] = ride.at(0,rest.middle), direction = desktopYaw(ride.tangent);
      board(`boat-${i}`,'Ocean Motion',at(ride.landing,ride.water+0.64),`boat-${i}`,
        rest.point(0.53,0,1.65),direction,'stop',{ period:34,end:4.7,also:29.8 });
      desktopTrack(tracks,`boat-${i}`,34,0.10,time => {
        const { pitch } = siteSwingBoatPose(ride,terrain,time), cos = Math.cos(pitch), sin = Math.sin(pitch);
        return desktopPose([x,rest.axle,z], [direction[0]*cos,sin,direction[2]*cos],
          [-direction[0]*sin,cos,-direction[2]*sin]);
      });
      const bank = desktopYaw(ride.normal), atGate = (u,v,h) => {
        const [sx,sz] = ride.at(u,rest.middle+v);
        return [sx,ride.water+h,sz];
      };
      desktopTrack(tracks,`boat-${i}-threshold`,34,0.10,time => {
        const open = siteSwingBoatGate(time), rotation = Math.atan2(0.30*open,0.30-0.18*open), sin = Math.sin(rotation);
        return desktopPose(atGate(0,-1.36,0.66),direction,[bank[0]*sin,Math.cos(rotation),bank[2]*sin]);
      });
      for (const side of [-1,1]) desktopTrack(tracks,`boat-${i}-gate-${side}`,34,0.10,time => {
        const rotation = siteSwingBoatGate(time)*Math.PI/2, c = -side*Math.cos(rotation), s = -Math.sin(rotation);
        return desktopPose(atGate(side*0.89,-1.35,1.16),[direction[0]*c+bank[0]*s,0,direction[2]*c+bank[2]*s]);
      });
    }
    for (const [i, ride] of (features.bumpers ?? []).filter(Boolean).entries()) {
      const level = ride.water+(winter ? 0.105 : 0.04), duration = 160, steps = Math.ceil(duration/0.3),
        samples = ride.launch.map(() => []),
        deck = ride.approach.levels.at(-1)[1],
        fleet = siteBumperFleet(ride,0), axis = siteLine(ride.at(0,ride.from+1.18),ride.tangent),
        station = ride.at(0,ride.from+1.18);
      const berth = fleet.map((car,j)=>({j,gap:Math.hypot(car.x-station[0],car.z-station[1])}))
        .sort((a,b)=>a.gap-b.gap)[0];
      if (berth) {
        const car = fleet[berth.j], side = dot(sub([car.x,car.z],station),axis(1).map((n,k)=>n-station[k])),
          dock = ride.at(clamp(side,-2.45,2.45),ride.from+1.98), part = `bumper-${i}-${berth.j}`;
        board(part,'Bumper hovercraft',at(dock,deck),part,[car.x,level+1.51,car.z],desktopYaw(car.angle),'bumper',
          { range:2.25 });
      }
      for (let sample=0; sample<=steps; sample++)
        siteBumperFleet(ride,sample*duration/steps).forEach(({x,z,angle},j) => samples[j].push(desktopPose([x,level,z],desktopYaw(angle))));
      samples.forEach((frames,j) => { tracks[`bumper-${i}-${j}`] = { type:'track', duration, returnTrip:true,
        stop:j===berth?.j ? 7 : 0, frames }; });
    }
    for (const route of motion.nativeCanal ?? []) desktopTrack(tracks,route.id,route.duration,0.12,time => {
      const {p,angle} = siteCanalLifePose(route,time);
      return desktopPose(p,desktopYaw(angle));
    });
    desktopDockTrips(motion, placed.sitePlan, tracks, board);
    const dispatch = motion.dispatch;
    if (dispatch) {
      const { bay, door, period } = dispatch, c = Math.cos(bay.angle), s = Math.sin(bay.angle),
        position = (station,y,cross) => at(bay.point(station,cross),y);
      for (const [i,offset] of bay.slipCenters.entries()) {
        desktopTrack(tracks,`fireboat-${i}`,period,0.2,time =>
          desktopPose(position(dispatch.state(i,time).center,bay.level,offset),desktopYaw(bay.angle)));
        for (const side of [-1,1]) desktopTrack(tracks,`firehall-flash-${i}-${side}`,period,.20,time =>
          desktopPose(position(dispatch.state(i,time).center,bay.level,offset),desktopYaw(bay.angle)));
        desktopTrack(tracks,`firehall-wake-${i}`,period,period,() =>
          desktopPose(position(dispatch.state(i,0).center,bay.level,offset),desktopYaw(bay.angle)));
        desktopTrack(tracks,`firehall-beacon-${i}`,period,0.105,time =>
          desktopPose(position(...siteFirehallBeacon(bay,door,offset,dispatch.state(i,time).warning))));
        for (let row=0; row<door.rows; row++)
          desktopTrack(tracks,`firehall-door-${i}-${row}`,period,0.28,time => {
            const [station,y,tilt] = siteFirehallDoorPanel(door,row,dispatch.state(i,time).opening),
              cos = Math.cos(tilt), sin = Math.sin(tilt);
            return desktopPose(position(station,y,offset),[c*cos,sin,s*cos],[-c*sin,cos,-s*sin]);
          });
      }
      desktopFirehallResponse(placed.sitePlan,features,dispatch,tracks);
    }
    if (!motion.exchange?.refs.has('blimp-hull')) {
      const duration = airship.duration;
      desktopTrack(tracks,'blimp',duration,0.20,time => {
        const { position:[x,z], cargo, heading } = siteCargoFlightPose(airship,time);
        return desktopPose([x,cargo,z],desktopYaw(heading));
      });
      for (const side of [-1,1]) desktopTrack(tracks,`blimp-propeller-${side}`,duration,0.045,time => {
        const { position, cargo, heading } = siteCargoFlightPose(airship,time),
          [x,z] = siteLine(position,heading,side*7.2)(-5.2), direction = desktopYaw(heading),
          theta = Math.round(duration*16/TAU)*TAU*time/duration, sin = Math.sin(theta);
        return desktopPose([x,cargo+22.8-8.92,z],direction,[-direction[2]*sin,Math.cos(theta),direction[0]*sin]);
      });
      for (const group of mesh.groups)
        if (group.layer.startsWith('Site_Cargo_Blimp_') && !group.nativeMotion) group.nativeMotion = 'blimp';
    }
  }
  const crane = placed.crane;
  const exchange = mesh.craneExchange;
  const station = crane?.runway === 'elevated' && craneRideStage(state.craneStage) && placed.sitePlan?.gantryBoarding;
  if (crane && !mesh.craneLogistics && craneTravelStage(state.craneStage) &&
      (station || authored.workspaces?.craneMotion?.paused !== true)) {
    // The elevated ring has uninterrupted rails. Moat gantries retain their
    // study pose until the native viewer can coordinate their bascule crossings.
    if (crane.runway !== 'moat') {
      if (!exchange) {
        let moving = false;
        for (const group of mesh.groups) {
          if (group.layer === 'Crane_Traveling_Gantry' || group.layer === 'Crane_Caterpillar_Pusher') moving = true;
          if (group.layer === 'Crane_Motion_End' || group.layer === 'Crane_Caterpillar_End') moving = false;
          if (moving) group.nativeMotion = 'gantry';
        }
        tracks.gantry = { type: 'orbit', pivot: point([0,0,0]), period: state.craneStage === 'idle' ? 82 : 58, stop: station ? 8.5 : 0 };
      }
      if (station) {
        const cars = craneCaterpillarPose(crane, crane.boarding.angle, 1);
        for (let side=0; side<2; side++) {
          const { angle, shift, lift } = cars[side*(crane.boarding.cars ?? 5)], radius = crane.tower+shift,
            anchor = at(station.at((side*2-1)*7.0,station.platformInside+0.60),station.deck),
            eye = point([radius*Math.cos(angle),crane.groundRail+lift+1.49,radius*Math.sin(angle)]),
            forward = sub(point(desktopYaw(angle+Math.PI/2)),point([0,0,0]));
          board(`gantry-${side}`,'Gantry ride',anchor,'gantry',eye,forward,exchange ? 'exchange' : 'stop',
            exchange ? {} : {period:tracks.gantry.period+8.5,end:8.5});
        }
      }
    }
  }
  for (const node of graph.nodes.filter(node => node.slidePath && graph.reachable.has(node.id))) {
    const path = node.slidePath.map(point), lengths = [0];
    for (let i=1;i<path.length;i++) lengths.push(lengths.at(-1)+Math.hypot(...sub(path[i],path[i-1])));
    const slide = `slide-${node.id}`;
    board(slide,'Waterslide',path[0],slide,path[0],[1,0,0],'slide',
      {path,lengths,duration:lengths.at(-1)/6.2,exit:path.at(-1),range:2.2});
  }
  const cycle = exchange ? { duration:exchange.duration, pivot:point([0,0,0]), bearing:placed.sitePlan.angle,
    refs:Object.fromEntries(exchange.refs), docks:Object.fromEntries(exchange.docks), rig:exchange.rig,
    time:authored.workspaces?.craneMotion?.exchangeTime ?? 0,
    phases:exchange.phases.map(({ start,end,from,to,arc,boarding,unload,bay,changed,action,carrier,docking,cargo,attached,ride,travel }) =>
      ({ start,end,from,to,arc,boarding,unload,bay,changed,action,carrier,docking,cargo,attached,ride,travel }))
  } : null;
  return { tracks, rides, ...(cycle && { exchange:cycle }) };
}

function desktopFirehallResponse(plan, features, dispatch, tracks) {
  const route = fitFirehallResponse(plan,features);
  if (!route) return;
  const { bay, door } = dispatch, { index:i, offset, duration } = route, response = {},
    at = ([x,z],y)=>[x,y,z];
  desktopTrack(response,`fireboat-${i}`,duration,.055,time=>{
    const { boat } = route.state(time), { forward,up } = fireboatBasis(boat);
    return desktopPose(at(boat.p,boat.level),forward,up);
  });
  for (const side of [-1,1]) desktopTrack(response,`firehall-flash-${i}-${side}`,duration,.04,time=>{
    const {boat,flash} = route.state(time), {forward,up} = fireboatBasis(boat),
      rise = flash && fireboatFlash(time,side) ? .193 : 0,
      p = at(boat.p,boat.level).map((value,j)=>value+up[j]*rise);
    return desktopPose(p,forward,up);
  });
  desktopTrack(response,`firehall-wake-${i}`,duration,.075,time=>{
    const {boat,wake} = route.state(time);
    return desktopPose(at(boat.p,bay.level+(wake ? 2.629 : 0)),desktopYaw(boat.yaw));
  });
  for (let row=0; row<door.rows; row++) desktopTrack(response,`firehall-door-${i}-${row}`,duration,.09,time=>{
    const [station,y,tilt] = siteFirehallDoorPanel(door,row,route.state(time).opening),
      [c,,s] = desktopYaw(bay.angle), cos = Math.cos(tilt), sin = Math.sin(tilt);
    return desktopPose(at(bay.point(station,offset),y),[c*cos,sin,s*cos],[-c*sin,cos,-s*sin]);
  });
  desktopTrack(response,`firehall-beacon-${i}`,duration,.075,time=>{
    const [station,y,cross] = siteFirehallBeacon(bay,door,offset,route.state(time).warning);
    return desktopPose(at(bay.point(station,cross),y));
  });
  for (const [part,clip] of Object.entries(response)) tracks[part].response = clip;
}

// A rented craft starts and ends at its existing berth. Only connect a berth
// to a fitted canal course when the hull fits along the connecting leg.
function desktopDockTrips(motion, plan, tracks, board) {
  const { features, canal, winter } = motion, privateReach = plan.boatBay?.clearance,
    rescueLane = siteFirehallResponseClearance(plan,features,winter),
    open = p => plan.water?.overlaps(p) && !(privateReach && siteInsideOutline(p,privateReach)),
    kindHeight = { electric:1.27, rowboat:0.96, kayak:0.89, canoe:1.02, sled:0.94, iceBike:1.57, snowmobile:1.48 };
  for (const [i,dock] of (features.docks ?? []).entries()) if (dock) {
    const { float, normal, water } = dock,
      otherDocks = features.docks.filter(Boolean).map(p=>p.float.footprint),
      moored = float.fleet[winter ? 'winter' : 'summer'];
    for (const item of moored) {
      const { kind, point:[x,z], y, angle, width, length, tie, label } = item,
        out = siteLine([x,z],normal), launch = out(Math.max(1.50,width+0.52)),
        hull = (p, heading) => siteFootprintAt(p,width+0.10,length+0.15,heading),
        clear = (p, heading) => !rescueLane(siteFootprintAt(p,width+.72,length+.76,heading)) &&
          hull(p,heading).every(q=>open(q) && !otherDocks.some(outline=>siteInsideOutline(q,outline))),
        reach = (a,b,heading) => {
          const segments = Math.max(1,Math.ceil(Math.hypot(...sub(a,b))/0.60));
          return Array.from({length:segments+1},(_,j)=>drawingMix(a,b,j/segments)).every(p=>clear(p,heading));
        };
      if (!reach([x,z], launch, angle)) continue;
      const nearby = canal.filter(route=>Math.hypot(route.points[0][0]-x,route.points[0][2]-z)<42),
        choices = nearby.flatMap(({points})=>points.slice(0,-1).filter((_,j)=>j%4===0).map(sample=>{
          const q = [sample[0],sample[2]], j=points.indexOf(sample);
          return { q, distance:Math.hypot(...sub(q,launch)), points, j };
        })).sort((a,b)=>a.distance-b.distance);
      const course = choices.find(({q,distance})=>distance<=17 &&
        reach(launch,q,Math.atan2(q[1]-launch[1],q[0]-launch[0])));
      let waypoints;
      if (course) {
        const { points,j } = course, ring = points.slice(0,-1);
        waypoints = [[x,z],launch,...[...ring.slice(j),...ring.slice(0,j+1)].map(([u,,v])=>[u,v]),launch,[x,z]];
      } else {
        // Narrow coves can still offer an out-and-back along a fitted parallel reach.
        const lane = siteLine(launch,angle);
        const end = [16,-16,11,-11,7,-7].map(d=>lane(d)).find(q=>reach(launch,q,angle));
        if (!end) continue;
        waypoints = [[x,z],launch,end,launch,[x,z]];
      }
      const lengths = [0];
      for (let j=1;j<waypoints.length;j++) lengths.push(lengths.at(-1)+Math.hypot(...sub(waypoints[j],waypoints[j-1])));
      const total = lengths.at(-1), cruise = ({electric:3.05,rowboat:1.55,kayak:2.02,canoe:1.65,sled:2.60,iceBike:3.1,snowmobile:4.5})[kind],
        duration = total/cruise+2.8, direction = desktopYaw(angle),
        routePose = distance => {
          const i = Math.max(1,lengths.findIndex(s=>s>=distance));
          return drawingMix(waypoints[i-1],waypoints[i],clamp((distance-lengths[i-1])/Math.max(0.001,lengths[i]-lengths[i-1]),0,1));
        };
      const id = `dock-${i}-${kind}`;
      desktopTrack(tracks,id,duration,0.12,time=>{
        if (time<=1.4 || time>=duration-1.4) return desktopPose([x,y,z],direction);
        const distance = clamp((time-1.4)*cruise,0,total), [u,v] = routePose(distance),
          a = routePose(Math.max(0,distance-0.8)), b = routePose(Math.min(total,distance+0.8)),
          weight = clamp(Math.min(distance,total-distance)/2.1,0,1),
          heading = Math.atan2(b[1]-a[1],b[0]-a[0]),
          forward = desktopYaw(angle + Math.atan2(Math.sin(heading-angle),Math.cos(heading-angle))*weight);
        return desktopPose([u,y,v],forward);
      });
      tracks[id].dispatch = true;
      board(id,label,[tie[0],water+0.35,tie[1]],id,[x,y+kindHeight[kind],z],direction,'launch',
        { duration,range:1.8 });
    }
  }
}

// Reuse the explorer's fitted floor, stair, wall and guard geometry when
// assigning routes. Apply the width of the person and their equipment.
function desktopVisitorFloor(ground, kind) {
  const wheels = kind === 'chair' || kind === 'cycle',
    width = kind === 'pair' ? .67 : kind === 'chair' ? .40 : kind === 'cycle' ? .34 : .255;
  return (waypoints, preserveHeights = false) => {
    const points = [];
    for (const [i,to] of waypoints.entries()) {
      const from = waypoints[i-1] ?? to, run = Math.hypot(to[0]-from[0],to[2]-from[2]),
        steps = Math.max(1,Math.ceil(run/.22));
      for (let step=i ? 1 : steps;step<=steps;step++) {
        const [x,y,z] = drawingMix(from,to,step/steps),
          level = ground.surface(x,z,y,wheels ? .09 : .26,wheels ? .13 : .39,wheels),
          previous = points.at(-1);
        if (level === null || ground.blocked(x,z,level,width,wheels) ||
            previous && Math.abs(level-previous[1]) > (wheels ? .043 : .235) ||
            preserveHeights && Math.abs(level-y)>.025) return null;
        if (kind === 'cycle') {
          // The wheel centres are about sixty centimetres fore and aft of
          // the rider. Check support and clearance at both on each fitted leg.
          const a = i ? from : to, b = i ? to : waypoints[1] ?? to,
            dx = b[0]-a[0], dz = b[2]-a[2], length = Math.hypot(dx,dz);
          if (length > .001) for (const offset of [-.61,.62]) {
            const u = x+offset*dx/length, v = z+offset*dz/length,
              wheelLevel = ground.surface(u,v,level,.14,.14,true);
            if (wheelLevel === null || ground.blocked(u,v,wheelLevel,width,true)) return null;
          }
        }
        points.push([x,level,z]);
      }
    }
    return points;
  };
}

function desktopVisitorRoute(graph, start, rng, place, legal, distance, kind, ground, options = {}) {
  const {lane = 0, wander = () => 0, checked = new WeakMap()} = options,
    fit = desktopVisitorFloor(ground,kind), points = [];
  let here = start, previous = -1, travelled = 0, failed = 0;
  function prepared(origin, edge) {
    if (checked.has(edge)) return checked.get(edge);
    const next = graph.nodes[edge.to], width = Math.min(origin.width ?? 0,next.width ?? 0),
      line = edge.path.map((p,i,steps) => {
        if (!width || !lane) return place(p);
        const a = steps[Math.max(0,i-1)], b = steps[Math.min(i+1,steps.length-1)],
          angle = Math.atan2(b[2]-a[2],b[0]-a[0]), offset = siteVisitorLane(width,lane);
        return place([p[0]-Math.sin(angle)*offset,p[1],p[2]+Math.cos(angle)*offset]);
      }),
      result = fit(line) ?? (width && lane ? fit(edge.path.map(place)) : null);
    checked.set(edge,result);
    return result;
  }
  for (let i=0;i<540 && travelled<distance && failed<4;i++) {
    const origin = graph.nodes[here], neighbours = graph.edges[here]
      .filter(edge=>legal(origin,graph.nodes[edge.to],edge) && prepared(origin,edge));
    const forward = neighbours.filter(edge=>edge.to!==previous), choices = forward.length ? forward : neighbours;
    if (!choices.length) break;
    const along = origin.trail == null ? null : choices.find(edge=>graph.nodes[edge.to].trail===origin.trail),
      edge = along && rng()<.77 ? along : choices[Math.floor(rng()*choices.length)],
      next = graph.nodes[edge.to], route = prepared(origin,edge);
    const reach = wander(origin,next,edge);
    let line = route;
    if (reach>0) {
      const a = route[0], b = route.at(-1), angle = Math.atan2(b[2]-a[2],b[0]-a[0]), direction = rng()<.5 ? -1 : 1;
      for (const fraction of [1,-1,.65,-.65]) {
        const detour = Array.from({length:15},(_,index)=>{
          const t = index/14, p = drawingMix(a,b,t),
            offset = Math.sin(Math.PI*t)**2*reach*direction*fraction;
          return [p[0]-Math.sin(angle)*offset,p[1],p[2]+Math.cos(angle)*offset];
        });
        const safe = fit(detour);
        if (safe) { line = safe; break; }
      }
    }
    let connection = points.length && Math.hypot(...sub(points.at(-1),line[0]))>1e-6
      ? fit([points.at(-1),line[0]]) : null;
    if (points.length && !connection && Math.hypot(...sub(points.at(-1),line[0]))>1e-6) {
      const centered = fit(edge.path.map(place));
      if (centered) {
        const link = fit([points.at(-1),centered[0]]);
        if (link) { line = centered; connection = link; }
      }
    }
    if (points.length && Math.hypot(...sub(points.at(-1),line[0]))>1e-6 && !connection) {
      failed++;
      break;
    }
    if (connection) points.push(...connection.slice(1));
    points.push(...(points.length ? line.slice(1) : line));
    travelled += edge.len;
    if (edge.to===previous && travelled<7) break;
    previous = here;
    here = edge.to;
  }
  return points;
}

// Export one shared set of floor-checked links so pedestrians can choose new
// destinations in Studio. The scored browser simulation uses its own graph.
function desktopCrowdNavigation(scene, indoor, place, ground, rides = [], activities = []) {
  const outdoor = scene.mesh.siteVisitorMotion?.walking?.network,
    totalIndoor = indoor.nodes.length, nodes = [], links = [], junctions = [],
    fit = desktopVisitorFloor(ground,"walk"), fitWheels = desktopVisitorFloor(ground,"chair"),
    omit = /lift|slide|swing|climb/i, pause = /^(room|module|retail|garden|bridgeSeat|lobby|path-room|plaza|gazebo)$/;
  function append(network, world, outside) {
    if (!network) return;
    const base = nodes.length;
    for (const node of network.nodes) {
      const destination = (node.filterStop || pause.test(node.kind) && (!outside || node.pause)) ? 2
        : node.kind === 'entry' || node.kind === 'platform' || (outside && node.id%11 === 0) ? 1 : 0;
      nodes.push([...desktopCoordinates(world(node.p)),destination,outside ? 1 : 0]);
    }
    for (const from of network.nodes) for (const edge of network.edges[from.id]) {
      if (edge.to <= from.id || omit.test(edge.kind)) continue;
      const to = network.nodes[edge.to];
      const width = Math.min(from.width ?? 2.3,to.width ?? 2.3);
      addLink(base+from.id,base+to.id,edge.path.map(world),width,!/stair/i.test(edge.kind));
    }
  }
  function addLink(a,b,path,width,canRoll) {
    // Consecutive links meet at the same checked point. Otherwise joining two
    // valid links can introduce a new step between their fitted endpoints.
    const start = junctions[a], end = junctions[b], candidate = [...path];
    function snap(anchor,index) {
      const p = desktopCoordinates(candidate.at(index));
      if (p[0]!==anchor[0] || p[2]!==anchor[2] || Math.abs(p[1]-anchor[1])>.14) {
        if (index===0) candidate.unshift(anchor);
        else candidate.push(anchor);
      } else candidate[index===0 ? 0 : candidate.length-1] = anchor;
    }
    if (start) snap(start,0);
    if (end) snap(end,-1);
    const fitted = fit(candidate);
    if (!fitted || fitted.length < 2) return false;
    const coordinates = fitted.map(desktopCoordinates), first = coordinates[0], last = coordinates.at(-1);
    if (start && !first.every((value,i)=>value===start[i]) ||
        end && !last.every((value,i)=>value===end[i])) return false;
    junctions[a] = first;
    junctions[b] = last;
    // The runtime follows this exact chain, including shallow bends and
    // points where the floor or clearance was checked. Only wheels that can
    // follow these same points, at these heights, share the link.
    const roll = canRoll && width >= 1.25 && Boolean(fitWheels(coordinates,true));
    links.push([a,b,roll ? 1 : 0,Math.round(width*100),coordinates.flat()]);
    return true;
  }
  append(indoor,place,false);
  append(outdoor,p=>p,true);
  if (outdoor?.nodes.length) for (const id of indoor.siteEntries ?? []) {
    const entry = place(indoor.nodes[id].p);
    const candidates = outdoor.nodes.map(node=>({node,distance:Math.hypot(...sub(node.p,entry))}))
      .filter(({distance})=>distance<1.9).sort((a,b)=>a.distance-b.distance);
    for (const {node} of candidates) {
      if (addLink(id,totalIndoor+node.id,[entry,node.p],1.65,true)) break;
    }
  }
  const rideNodes = {}, canalNodes = {}, features = scene.motion?.features;
  if (outdoor && features) {
    const connected = new Set(links.flatMap(link=>link.slice(0,2))), plan = scene.placed.sitePlan,
      groundPoint = ([x,z])=>[x,siteTerrainHeight(plan.terrain,x,z),z];
    const approaches = new Map([
      ['wheel', features.wheel?.approach],
      ...(features.coasters ?? []).filter(Boolean).map((ride,i)=>[`coaster-${i}`,ride.approach]),
      ...(features.swings ?? []).filter(Boolean).map((ride,i)=>[`boat-${i}`,ride.approach]),
      ...(features.bumpers ?? []).filter(Boolean).flatMap((ride,i)=>ride.launch.map((_,j)=>[`bumper-${i}-${j}`,ride.approach]))
    ]);
    for (const {id, anchor, range} of rides) {
      const approach = approaches.get(id);
      if (!approach) continue;
      const ramp = approach.levels.map(([station,y])=>{
        const [x,z] = approach.at(station);
        return [x,y,z];
      });
      if (Math.hypot(...sub(ramp.at(-1),anchor)) > range) continue;
      // Follow the same paved curve the architecture renders between the district and the stair.
      const paved = sitePathLinkPoints(approach.tie).slice().reverse(), pathEnd = paved[0] ?? ramp[0], target = nodes.length,
        candidates = outdoor.nodes.filter(node=>connected.has(totalIndoor+node.id))
          .map(node=>({node, gap:Math.hypot(...sub(node.p,pathEnd))}))
          .filter(({gap})=>gap<=(approach.tie ? 7.5 : 29)).sort((a,b)=>a.gap-b.gap).slice(0,24);
      for (const {node,gap} of candidates) {
        const steps = Math.max(1,Math.ceil(gap/.6));
        const tie = Array.from({length:steps-1},(_,i)=>{
          const [x,,z] = drawingMix(node.p,pathEnd,(i+1)/steps);
          return groundPoint([x,z]);
        });
        if (tie.some(([x,,z])=>plan.water.overlaps([x,z],.30))) continue;
        const path = [node.p,...tie,...paved.slice(0,-1),...ramp];
        if (!addLink(totalIndoor+node.id,target,path,approach.width,false)) continue;
        nodes.push([...junctions[target],0,1]);
        rideNodes[id] = target;
        break;
      }
    }
    for (const {point:[x,y,z],bearing} of activities.filter(a=>a.kind.startsWith('canal-'))) {
      const waterLevel = plan.surface.level-plan.terrain.datum;
      for (const side of [1,-1]) {
        const edge = siteLine([x,z],bearing,1.42*side), seat = edge(0), walk = edge(-.82),
          height = ground.surface(...edge(-.20),y,.1,.14), target = nodes.length;
        if (height===null || height<waterLevel+.55 || !plan.water.overlaps(edge(.54)) ||
            ground.surface(...edge(.30),height,.21,.63) !== null ||
            ground.blocked(...seat,height,.24) || ground.blocked(...walk,height,.26)) continue;
        const anchor = groundPoint(walk), candidates = outdoor.nodes
          .filter(node=>connected.has(totalIndoor+node.id))
          .map(node=>({node,gap:Math.hypot(...sub(node.p,anchor))}))
          .filter(({gap})=>gap>0.4 && gap<23).sort((a,b)=>a.gap-b.gap).slice(0,26);
        for (const {node,gap} of candidates) {
          const steps = Math.ceil(gap/.5), tie = Array.from({length:steps},(_,i)=>{
            const [u,,v] = drawingMix(node.p,anchor,(i+1)/steps);
            return groundPoint([u,v]);
          });
          if (tie.some(([u,,v])=>plan.water.overlaps([u,v],.20))) continue;
          if (!addLink(totalIndoor+node.id,target,[node.p,...tie],1.18,false)) continue;
          nodes.push([...junctions[target],0,1]);
          canalNodes[target] = {point:desktopCoordinates([seat[0],height+.004,seat[1]]),bearing};
          break;
        }
        if (canalNodes[target]) break;
      }
    }
  }
  for (const [id,p] of junctions.entries()) if (p) nodes[id].splice(0,3,...p);
  const rideLandings = new Map(rides.flatMap(ride => rideNodes[ride.id] === undefined
    ? [] : [[rideNodes[ride.id],ride]]));
  const swing = indoor.nodes.find(node=>node.kind==='swing' && indoor.reachable?.has(node.id));
  if (swing) {
    const anchor = place(swing.p), range = 2.0;
    let id = -1, closest = range;
    for (const [node,point] of junctions.entries()) if (point && !rideLandings.has(node)) {
      const distance = Math.hypot(...sub(point,anchor));
      if (distance > closest) continue;
      id = node;
      closest = distance;
    }
    if (id >= 0) {
      rideNodes['tower-swings'] = id;
      rideLandings.set(id,{anchor,range});
    }
  }
  const activitySlots = desktopActivitySlots(nodes,links,rideLandings,fit,fitWheels);
  return {nodes,links,rideNodes,canalNodes,activitySlots};
}

function desktopActivitySlots(nodes, links, rideLandings, fit, fitWheels) {
  const candidates = new Map();
  for (const [id,p] of nodes.entries())
    if (p[3]===2 || rideLandings.has(id)) candidates.set(id,{legs:[],rolling:false});
  for (const [a,b,rolling,,path] of links) for (const [id,backwards] of [[a,false],[b,true]]) {
    const candidate = candidates.get(id);
    if (!candidate) continue;
    candidate.rolling ||= Boolean(rolling);
    const start = node => backwards ? path.length-3-node*3 : node*3, origin = path.slice(start(0),start(0)+3);
    for (let i=1;i<path.length/3;i++) {
      const from = path.slice(start(i-1),start(i-1)+3), to = path.slice(start(i),start(i)+3);
      candidate.legs.push([from,to]);
      if (Math.hypot(...sub(to,origin))>3.3) break;
    }
  }
  const slots = {};
  for (const [id,{legs,rolling}] of candidates) {
    if (!legs.length) continue;
    const origin = nodes[id].slice(0,3), ride = rideLandings.get(id), found = [];
    function leavesPassage(p) {
      const alone = found.every(({point})=>Math.hypot(p[0]-point[0],p[2]-point[2])>.92);
      return alone && legs.every(([a,b])=>{
        if (p[1] < Math.min(a[1],b[1])-.35 || p[1] > Math.max(a[1],b[1])+.35) return true;
        return canalWalkDistance([p[0],p[2]],[[a[0],a[2]],[b[0],b[2]]]).distance>.78;
      });
    }
    for (const radius of [1.16,1.74,2.32]) for (let side=0;side<12 && found.length<4;side++) {
      const angle = (side/12+(id%29)/29)*TAU,
        target = [origin[0]+radius*Math.cos(angle),origin[1],origin[2]+radius*Math.sin(angle)];
      if (!leavesPassage(target) || ride && Math.hypot(...sub(target,ride.anchor))>ride.range-.23) continue;
      const route = fit([origin,target]);
      if (!route || route.some(p=>Math.abs(p[1]-origin[1])>.14)) continue;
      const coordinates = route.map(desktopCoordinates),
        point = coordinates.at(-1),
        wheelsClear = rolling && Boolean(fitWheels(coordinates,true));
      found.push({point,path:coordinates.flat(),rolling:wheelsClear});
    }
    if (found.length) slots[id] = found.map(({path,rolling})=>({path,rolling}));
  }
  return slots;
}

function desktopPeople(scene, graph, point, ground, wildlife, perches) {
  const actors = [], { placed, mesh, conditions } = scene, winter = conditions.winter,
    rng = random((placed.seed ^ 0x52c7ef51) >>> 0), position = placed.sitePlan?.position,
    walking = mesh.siteVisitorMotion?.walking,
    outdoor = walking?.network, pick = pool => pool[Math.floor(rng()*pool.length)],
    stride = (kind,speed,path,loop = false, outdoors = false, detail = {}) => {
      if (path.length < 2) return;
      const style = Math.floor(rng()*256), appearance = ['walk','chair','cycle'].includes(kind)
        ? visitorAppearance(actors.length+137,{},kind !== 'walk') : undefined;
      actors.push({ kind, speed, loop, style, appearance, outdoors, path: path.map(desktopCoordinates), ...detail });
    },
    human = (a,b,edge) => !/lift|slide|swing|climb/i.test(edge.kind),
    publicRoute = (a,b,edge) => human(a,b,edge) && ['path','bridge','tie','approach','atrium'].includes(a.kind) &&
      ['path','bridge','tie','approach','atrium'].includes(b.kind),
    bicycle = (a,b,edge) => edge.kind === 'walk' && [a,b].every(node => ['path','bridge'].includes(node.kind) && node.width >= 2.3),
    zone = route => route.nodes.filter(({ id, kind }) => ['corridor','bridge','roof','entry','greenhouse','plaza','hub'].includes(kind) &&
      route.edges[id].some(edge => human(null,null,edge))),
    occupied = zone(graph), interiorWalks = new WeakMap(), interiorChairs = new WeakMap(),
    atGroundAtrium = node => Math.hypot(node.p[0],node.p[2]) < placed.r+.4 && node.p[1] < buildStorey(placed,0).base+.82,
    indoorWander = (a,b,edge) => atGroundAtrium(a) && atGroundAtrium(b) && edge.len>1.35 && rng()<.54 ? 1.2+rng()*2.8 : 0;
  function liftStop(stop) {
    const approach = graph.edges[stop.id].find(edge=>edge.kind==='walk')?.path ?? [stop.p];
    let porch = stop.p, distance = 1.65;
    for (const p of approach.slice(1)) {
      const length = Math.hypot(...sub(p,porch));
      if (length>distance) { porch = drawingMix(porch,p,distance/length); break; }
      porch = p;
      distance -= length;
    }
    return {name:stop.lift.name, landing:desktopCoordinates(point(stop.p)), approach:desktopCoordinates(point(porch))};
  }
  for (const [bank,stops] of graph.liftNodes.entries()) {
    const served = stops.filter(stop=>graph.reachable.has(stop.id) && graph.edges[stop.id].some(edge=>edge.kind==='walk'));
    if (served.length<2) continue;
    const home = liftStop(served[0]), away = liftStop(served[bank ? Math.floor(served.length/2) : served.length-1]);
    if ([home,away].some(stop=>Math.hypot(...sub(stop.landing,stop.approach))<.25)) continue;
    stride(bank ? 'chair' : 'walk',bank ? .98 : 1.2,[home.approach,home.landing],false,false,{liftJourney:[home,away]});
  }
  const liftPassengers = actors.length;
  if (wildlife) {
    for (const kind of ['railing','window bay','pipe','railing']) {
      const from = pick(wildlife.perches.filter(perch=>perch.kind===kind));
      if (!from) continue;
      const index = wildlife.perches.indexOf(from), options = atriumPerchDepartures(wildlife,from);
      const choice = options.find(({to})=>Math.abs(to.p[1]-from.p[1])>3.8) ?? options[0];
      if (choice) stride('magpie',3.35+rng()*.72,choice.path.map(point),false,false,
        {perchPause:4+rng()*6,wildlifePerch:index});
    }
    for (const kind of ['wall','mast','railing']) {
      const route = pick(wildlife.climbs.filter(route=>route.kind===kind));
      if (!route) continue;
      const angle = placed.sitePlan?.angle ?? 0, c = Math.cos(angle), s = Math.sin(angle),
        normal = route.normal && [c*route.normal[0]-s*route.normal[2],0,s*route.normal[0]+c*route.normal[2]],
        mast = route.kind==='mast' ? {climbCenter:desktopCoordinates(point([0,0,0]))} : {};
      stride('squirrel',normal ? .91+rng()*.27 : .72+rng()*.17,route.points.map(point),false,false,
        {perchPause:1.4+rng()*2,climbNormal:normal,wildlifeTrail:true,...mast});
    }
  }
  // Bake a reusable route pool. Studio chooses how many actors to draw live.
  const routeLimit = 400, indoorLimit = outdoor?.nodes.length ? 160 : routeLimit;
  for (let i=liftPassengers; occupied.length && i<indoorLimit; i++) {
    const chair = i%13===8, kind = chair ? 'chair' : 'walk',
      legal = chair ? (a,b,edge)=>human(a,b,edge) && !/stair/i.test(edge.kind) : human,
      options = {checked:chair ? interiorChairs : interiorWalks, wander:indoorWander};
    // A corridor can be too tight for a wider mobility aid. Try another fitted start.
    for (let attempt=0;attempt<6;attempt++) {
      const path = desktopVisitorRoute(graph,pick(occupied).id,rng,point,legal,105,kind,ground,options);
      if (path.length < 19) continue;
      stride(kind,chair ? .92+rng()*.38 : .79+rng()*.80,path);
      break;
    }
  }
  if (outdoor?.nodes.length) {
    const near = outdoor.nodes.filter(({p,component}) => outdoor.components[component].length > 16 &&
      Math.hypot(p[0]-position[0],p[2]-position[1]) < 132),
      pool = near.length ? near : outdoor.nodes,
      cyclists = pool.filter(node => outdoor.edges[node.id].some(edge => bicycle(node,outdoor.nodes[edge.to],edge))),
      dogWalk = pool.filter(node => outdoor.edges[node.id].some(edge => publicRoute(node,outdoor.nodes[edge.to],edge))),
      identity = p => p, count = occupied.length ? routeLimit-indoorLimit : routeLimit;
    const outdoorWander = (a,b,edge) => a.kind==='path' && b.kind==='path' &&
      edge.kind==='walk' && edge.len>3.2 && rng()<.24 ? .65+rng()*1.45 : 0;
    for (let i=0; i<count; i++) {
      const bike = cyclists.length && i%6===2, wheelchair = !bike && i%17===7,
        kind = bike ? 'cycle' : wheelchair ? 'chair' : 'walk',
        legal = bike ? bicycle : wheelchair ? (a,b,edge)=>human(a,b,edge) && !/stair/i.test(edge.kind) : human,
        options = {lane:bike || wheelchair ? .24+rng()*.60 : rng()*1.7-.84,
          ...(!bike && !wheelchair && {wander:outdoorWander})};
      for (let attempt=0;attempt<6;attempt++) {
        const path = desktopVisitorRoute(outdoor,pick(bike ? cyclists : pool).id,rng,identity,legal,bike ? 340 : 140,kind,ground,options);
        if (path.length < 22) continue;
        stride(kind,(bike ? 3.1+rng()*1.35 : .80+rng()*1.07)*(winter ? .83 : 1),path,false,true);
        break;
      }
    }
    for (let i=0; dogWalk.length && i<4; i++) {
      const start = pick(dogWalk), path = desktopVisitorRoute(outdoor,start.id,rng,identity,publicRoute,135,"dog",ground,{lane:.82});
      stride('dog',1.12,path);
    }
    for (const territory of siteWildlifeTerritories(walking,placed.R,placed.seed ?? 606)) {
      if (territory.kind==='bird') {
        const {flight} = territory, index = perches.length, path = flight.map(desktopCoordinates);
        perches.push({point:path[0],options:[{to:index+1,path}]},
          {point:path.at(-1),options:[{to:index,path:[...path].reverse()}]});
        stride('magpie',3.25+rng()*.64,flight,false,true,{perchPause:5+rng()*6,wildlifePerch:index});
      } else {
        const hare = territory.kind==='rabbit';
        stride(hare ? 'hare' : 'squirrel',hare ? 1.12 : .78,territory.route.points,false,true,
          {perchPause:1.5+rng()*1.8,wildlifeTrail:true});
      }
    }
  }
  return actors;
}

function desktopLife(scene, graph, point, authored, ground) {
  const courts = (scene.placed.sitePlan?.rinseParks ?? []).map(park => {
    const rink = park.kind === 'splash', [x,z] = siteLine(park.center,park.angle,rink ? -3.2 : .55)(0);
    return { rink, point:[x,park.level+(rink ? .045 : .072),z], bearing:park.angle,
      ...(rink && { promenade:park.promenade.map(desktopCoordinates) }) };
  });
  const transport = desktopRideMotion(scene,graph,point,authored), activities = desktopPublicActivities(scene,ground);
  const atrium = atriumWildlifeLayout(scene.placed),
    place = p=>desktopCoordinates(point(p)), indices = new Map(atrium?.perches.map((perch,i)=>[perch,i])),
    perches = atrium?.perches.map(perch=>({point:place(perch.p),kind:perch.kind,
      options:atriumPerchDepartures(atrium,perch).map(({to,path})=>({to:indices.get(to),path:path.map(place)}))})) ?? [];
  const encounterLobbies = scene.placed.circulation.hubs.filter(hub=>hub.layout).map(hub=>{
    const y = buildStorey(scene.placed,hub.f).base+.006;
    const { passage,tableRadius,couchInner,arch } = hub.layout;
    return { point:place(sharedLobbyPoint(hub,0,0,y)), along:place(sharedLobbyPoint(hub,1,0,y)),
      passage,tableRadius,couchInner,arch };
  });
  return { ...transport, actors: desktopPeople(scene,graph,point,ground,atrium,perches),
    wildlifePerches:perches, encounterLobbies,
    activities, cattailPairs:desktopCattailPairs(scene,ground),
    navigation:desktopCrowdNavigation(scene,graph,point,ground,transport.rides,activities),
    winterCourts:courts };
}

function desktopCattailPairs({placed}, ground) {
  const plan = placed.sitePlan;
  if (!plan?.rinseMonuments) return [];
  return plan.rinseMonuments.towers.flatMap((tower,index) => {
    const {point,angle,radius} = tower, footing = siteRinseMonumentFooting(tower), y = footing.top+.006;
    return Array.from({length:8},(_,side) => {
      const bearing = angle+TAU*side/8, at = siteLine(point,bearing),
        near = at(radius*.255+.285), far = at(radius*.255+.843);
      if (plan.water.overlaps(near,.27) || plan.water.overlaps(far,.27) ||
          ground.blocked(...near,y,.17) || ground.blocked(...far,y,.24)) return null;
      return { tower:index, point:desktopCoordinates([near[0],y,near[1]]),
        far:desktopCoordinates([far[0],y,far[1]]), bearing };
    }).filter(Boolean);
  });
}

function desktopPublicActivities({mesh, placed, conditions}, ground) {
  const walking = mesh.siteVisitorMotion?.walking;
  if (!walking?.network?.nodes?.length) return [];
  const { plan, network, landscape, pathRooms } = walking, activities = [], reserved = [],
    rng = random((placed.seed ^ 0x365df7b1) >>> 0),
    distance = (a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),
    nearRing = p => distance(p,plan.position) < 185,
    free = (p,r) => !reserved.some(({at,reach})=>distance(at,p)<r+reach),
    place = (kind,point,bearing,reach,data = {}) => {
      reserved.push({at:[point[0],point[2]],reach});
      activities.push({kind,point:desktopCoordinates(point),bearing,style:Math.floor(rng()*4096),...data});
    };
  const benches = (mesh.nativeBenches ?? []).filter(({ point:[x,,z] })=>nearRing([x,z]))
    .map(bench=>({ ...bench,key:rng()})).sort((a,b)=>a.key-b.key);
  if (!conditions.winter) {
    const waterLevel = plan.surface.level-plan.terrain.datum,
      banks = (siteWaterStudy(plan.terrain,plan.surface,1)?.banks ?? [])
        .filter(bank=>bank.kind === 'proposed' && bank.source !== 'garage'),
      edges = banks.flatMap(({line:[a,b],inward}) => {
        const length = Math.hypot(b[0]-a[0],b[2]-a[2]), samples = [];
        if (length < 4) return samples;
        for (let run=1.7;run<length-1.5;run+=3.3) {
          const point = drawingMix(a,b,run/length);
          if (nearRing([point[0],point[2]])) samples.push({point,inward,rank:distance([point[0],point[2]],plan.position)+rng()*12});
        }
        return samples;
      }).sort((a,b)=>a.rank-b.rank);
    const scenes = [['canal-pair','kiss'],['canal-trio','wine'],['canal-pair','chat'],['canal-pair','beer'],['canal-trio','kiss']];
    for (const [kind,activity] of scenes) for (const {point,inward} of edges) {
      const [x,,z] = point, bearing = Math.atan2(inward[1],inward[0]),
        near = siteLine([x,z],bearing), dry = near(-.43), wet = near(.47),
        level = ground.surface(...dry,siteTerrainHeight(plan.terrain,...dry),.32,.43);
      if (level === null || level < waterLevel+.57 || !plan.water.overlaps(wet) || !free([x,z],8.5)) continue;
      const reach = kind === 'canal-trio' ? .90 : .49,
        littleEdge = [-reach,0,reach].every(side => {
          const at = siteLine([x,z],bearing,side), verge = at(-.76), toe = at(.42);
          return ground.surface(...at(-.28),level,.11,.13) !== null &&
            ground.surface(...verge,level,.12,.13) !== null && plan.water.overlaps(toe) &&
            ground.surface(...at(.25),level,.21,.63) === null &&
            !ground.blocked(...verge,level,.24) && !ground.blocked(...at(-.22),level,.22) &&
            !ground.blocked(...toe,level,.18);
        });
      if (!littleEdge) continue;
      const seat = near(-.13);
      place(kind,[seat[0],level+.028,seat[1]],bearing,8.5,{activity});
      break;
    }
    for (const {center:[x,z], height, bearing, width} of mesh.nativeVolleyballCourts ?? []) {
      place('volleyball',[x,height+.006,z],bearing,Math.hypot(width*.5,4),{width});
    }
  }
  for (const kind of ['bench','bench','trio-bench','bench','bench-spectators','bench-break']) {
    const seat = benches.find(({point:[x,,z]})=>free([x,z],15));
    if (!seat) break;
    place(kind,seat.point,seat.facing,15);
  }

  const pathNodes = network.nodes.filter(({p,kind})=>['path','plaza','approach','tie'].includes(kind) && nearRing([p[0],p[2]]));
  for (const kind of ['trio-wall','wall','wall']) {
    for (const {p,width} of pathNodes) {
      const wall = ground.wallNear(p,8);
      if (!wall || !free(wall.point,4)) continue;
      const away = siteLine(wall.point,wall.facing), start = away(.41), far = away(1.22),
        y = ground.surface(start[0],start[1],p[1],.30,.34);
      if (y === null || distance(far,[p[0],p[2]]) < (width ?? 1.5)*.51+0.5 ||
          ground.blocked(start[0],start[1],y,.22) || ground.blocked(far[0],far[1],y,.29)) continue;
      const stance = [[.50,-.49],[.50,.49],[1.05,-.40],[1.05,.40]].map(([step,side])=>siteLine(wall.point,wall.facing,side)(step));
      if (stance.some(([x,z])=>ground.surface(x,z,y,.13,.16) === null || ground.blocked(x,z,y,.23))) continue;
      place(kind,[start[0],y,start[1]],wall.facing,4);
      break;
    }
  }

  const broad = node => ['path','bridge'].includes(node.kind) && (node.width ?? 0) >= 2.7,
    pathPair = (a,b,edge) => broad(a) && broad(b) && edge.kind === 'walk',
    starts = pathNodes.filter(node=>broad(node) && network.edges[node.id].some(edge=>pathPair(node,network.nodes[edge.to],edge)))
      .map(node=>({node,key:rng()})).sort((a,b)=>a.key-b.key);
  let pairs = 0;
  for (const {node} of starts) {
    const path = desktopVisitorRoute(network,node.id,rng,p=>p,pathPair,65,'pair',ground,{lane:.18});
    if (path.length < 42 || !free([path[0][0],path[0][2]],7)) continue;
    place('handhold',path[0],0,7,{path:path.map(desktopCoordinates)});
    if (++pairs === 3) break;
  }

  if (!conditions.winter) {
    const lawns = landscape.network.paths.flatMap(path=>{
      const route = siteDistrictRoute(path.points), spots = [];
      for (let s=8;s<route.length-6;s+=12) {
        if (nearRing(route.at(s))) spots.push({route,s,width:path.width,angle:route.locate(s).angle,key:rng()});
      }
      return spots;
    }).sort((a,b)=>a.key-b.key);
    const registration = siteWorkspace.registration, trees = mesh.nativeTrees ?? [];
    for (const [kind,radius,span] of [['slackline',5,6.6],['frisbee',8.5,13],['football',7.5,10.5],['picnic',3.4,3],['picnic',3.4,3],['soccer-stall',3.4,2]]) {
      let found = false;
      for (const {route,s,width,angle} of lawns) {
        for (const side of [-1,1]) {
          const point = route.at(s,side*(width/2+radius+2.2)), foot = siteFootprintAt(point,radius*2),
            y = siteTerrainHeight(plan.terrain,...point), samples = [point,...foot],
            heights = samples.map(p=>siteTerrainHeight(plan.terrain,...p));
          if (!free(point,radius+3) || !landscape.clear(point,radius) ||
              trees.some(({at, radius:crown})=>distance(at,point)<radius+crown) ||
              Math.max(...heights)-Math.min(...heights) > (kind==='soccer-stall' ? .18 : kind==='picnic' ? .46 : .72) ||
              foot.some(p=>!westVillageInside(westVillageToPage(p,registration))) ||
              pathRooms.some(room=>samples.some(p=>siteInsideOutline(p,room.bounds)) || distance(room.center,point)<radius+4)) continue;
          const axis = siteLine(point,angle), ends = [-span/2,span/2].map(dx=>{
            const [x,z] = axis(dx);
            return [x,siteTerrainHeight(plan.terrain,x,z),z];
          });
          place(kind,[point[0],y,point[1]],angle,radius+3,{ends:ends.map(desktopCoordinates)});
          found = true;
          break;
        }
        if (found) break;
      }
    }
  }
  return activities;
}
