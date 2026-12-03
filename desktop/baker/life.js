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

function desktopRideMotion({ mesh, motion, placed }, point, authored) {
  const tracks = {};
  if (motion) {
    const { features, terrain, airship, customWheel, winter } = motion, wheel = features.wheel;
    if (wheel) {
      const [x,z] = wheel.at(0,wheel.center), [u,v] = wheel.at(1,wheel.center), [s,t] = wheel.at(0,wheel.center+1);
      tracks.wheel = { type: 'wheel', pivot: [x,wheel.y,z], tangent: [u-x,0,v-z],
        depth: [s-x,0,t-z], radius: SITE_WHEEL_RADIUS-1.7, water: wheel.water, custom: customWheel,
        spokes: siteWheelPose(0).spokes };
    }
    for (const [i, coaster] of (features.coasters ?? []).filter(Boolean).entries()) {
      siteCoasterTrainPose(coaster,0);
      const period = coaster.trainTiming.times.at(-1)+6.5;
      for (let j=0; j<coaster.cars; j++) desktopTrack(tracks,`coaster-${i}-${j}`,period,0.065,time => {
        const { p, forward, up } = siteCoasterTrainPose(coaster,time).car(j);
        return desktopPose(p,forward,up);
      });
    }
    for (const [i, ride] of (features.swings ?? []).filter(Boolean).entries()) {
      const rest = siteSwingBoatPose(ride,terrain,0), [x,z] = ride.at(0,rest.middle), direction = desktopYaw(ride.tangent);
      desktopTrack(tracks,`boat-${i}`,34,0.10,time => {
        const { pitch } = siteSwingBoatPose(ride,terrain,time), cos = Math.cos(pitch), sin = Math.sin(pitch);
        return desktopPose([x,rest.axle,z], [direction[0]*cos,sin,direction[2]*cos],
          [-direction[0]*sin,cos,-direction[2]*sin]);
      });
      const bank = desktopYaw(ride.normal), at = (u,v,h) => {
        const [sx,sz] = ride.at(u,rest.middle+v);
        return [sx,ride.water+h,sz];
      };
      desktopTrack(tracks,`boat-${i}-threshold`,34,0.10,time => {
        const open = siteSwingBoatGate(time), rotation = Math.atan2(0.30*open,0.30-0.18*open), sin = Math.sin(rotation);
        return desktopPose(at(0,-1.36,0.66),direction,[bank[0]*sin,Math.cos(rotation),bank[2]*sin]);
      });
      for (const side of [-1,1]) desktopTrack(tracks,`boat-${i}-gate-${side}`,34,0.10,time => {
        const rotation = siteSwingBoatGate(time)*Math.PI/2, c = -side*Math.cos(rotation), s = -Math.sin(rotation);
        return desktopPose(at(side*0.89,-1.35,1.16),[direction[0]*c+bank[0]*s,0,direction[2]*c+bank[2]*s]);
      });
    }
    for (const [i, ride] of (features.bumpers ?? []).filter(Boolean).entries()) {
      const level = ride.water+(winter ? 0.105 : 0.04), duration = 160, steps = Math.ceil(duration/0.3),
        samples = ride.launch.map(() => []);
      for (let sample=0; sample<=steps; sample++)
        siteBumperFleet(ride,sample*duration/steps).forEach(({x,z,angle},j) => samples[j].push(desktopPose([x,level,z],desktopYaw(angle))));
      samples.forEach((frames,j) => { tracks[`bumper-${i}-${j}`] = { type:'track', duration, returnTrip:true, frames }; });
    }
    for (const route of motion.nativeCanal ?? []) desktopTrack(tracks,route.id,route.duration,0.12,time => {
      const {p,angle} = siteCanalLifePose(route,time);
      return desktopPose(p,desktopYaw(angle));
    });
    desktopTrack(tracks,'blimp',84,0.20,time => {
      const { position:[x,z], cargo, heading } = siteCargoFlightPose(airship,time);
      return desktopPose([x,cargo,z],desktopYaw(heading));
    });
    for (const side of [-1,1]) desktopTrack(tracks,`blimp-propeller-${side}`,84,0.045,time => {
      const { position, cargo, heading } = siteCargoFlightPose(airship,time),
        [x,z] = siteLine(position,heading,side*7.2)(-5.2), direction = desktopYaw(heading),
        theta = Math.round(84*16/TAU)*TAU*time/84, sin = Math.sin(theta);
      return desktopPose([x,cargo+22.8-8.92,z],direction,[-direction[2]*sin,Math.cos(theta),direction[0]*sin]);
    });
    for (const group of mesh.groups)
      if (group.layer.startsWith('Site_Cargo_Blimp_') && !group.nativeMotion) group.nativeMotion = 'blimp';
  }
  const crane = placed.crane;
  if (crane && !mesh.craneLogistics && craneTravelStage(state.craneStage) && authored.workspaces?.craneMotion?.paused !== true) {
    // The elevated ring has uninterrupted rails. Moat gantries retain their
    // study pose until the native viewer can coordinate their bascule crossings.
    if (crane.runway !== 'moat') {
      let moving = false;
      for (const group of mesh.groups) {
        if (group.layer === 'Crane_Traveling_Gantry' || group.layer === 'Crane_Caterpillar_Pusher') moving = true;
        if (group.layer === 'Crane_Motion_End' || group.layer === 'Crane_Caterpillar_End') moving = false;
        if (moving) group.nativeMotion = 'gantry';
      }
      tracks.gantry = { type: 'orbit', pivot: point([0,0,0]), period: state.craneStage === 'idle' ? 82 : 58 };
    }
  }
  return tracks;
}

// Use the solver's actual public walking graph, including intermediate points on
// curved routes and slopes, and avoid stairs and narrow spurs for bicycles.
function desktopVisitorRoute(graph, start, rng, place, legal, distance, lane = 0) {
  const points = [place(graph.nodes[start].p)];
  let here = start, previous = -1, travelled = 0;
  for (let i=0; i<900 && travelled<distance; i++) {
    const neighbours = graph.edges[here].filter(edge => legal(graph.nodes[here],graph.nodes[edge.to],edge));
    const forward = neighbours.filter(edge => edge.to !== previous), choices = forward.length ? forward : neighbours;
    if (!choices.length) break;
    const along = graph.nodes[here].trail == null ? null : choices.find(edge => graph.nodes[edge.to].trail === graph.nodes[here].trail);
    const edge = along && rng()<0.74 ? along : choices[Math.floor(rng()*choices.length)];
    const next = graph.nodes[edge.to];
    points.push(...edge.path.slice(1).map((p,i,tail) => {
      if (!next.width || !lane) return place(p);
      const previous = i ? tail[i-1] : edge.path[0], angle = Math.atan2(p[2]-previous[2],p[0]-previous[0]),
        offset = siteVisitorLane(Math.min(graph.nodes[here].width,next.width),lane);
      return place([p[0]-Math.sin(angle)*offset,p[1],p[2]+Math.cos(angle)*offset]);
    }));
    travelled += edge.len;
    previous = here;
    here = edge.to;
  }
  return points;
}

function desktopPeople(scene, graph, point, authored) {
  const actors = [], { placed, mesh, conditions, motion } = scene, winter = conditions.winter,
    rng = random((placed.seed ^ 0x52c7ef51) >>> 0), position = placed.sitePlan?.position,
    walking = mesh.siteVisitorMotion?.walking,
    outdoor = walking?.network, pick = pool => pool[Math.floor(rng()*pool.length)],
    stride = (kind,speed,path,loop = false) => {
      if (path.length < 2) return;
      actors.push({ kind, speed, loop, style: Math.floor(rng()*256), path: path.map(desktopCoordinates) });
    },
    human = (a,b,edge) => !/lift|slide|swing|climb/i.test(edge.kind),
    publicRoute = (a,b,edge) => human(a,b,edge) && ['path','bridge','tie','approach','atrium'].includes(a.kind) &&
      ['path','bridge','tie','approach','atrium'].includes(b.kind),
    bicycle = (a,b,edge) => edge.kind === 'walk' && [a,b].every(node => ['path','bridge'].includes(node.kind) && node.width >= 2.3),
    zone = route => route.nodes.filter(({ id, kind }) => ['corridor','bridge','roof','entry','greenhouse','plaza','hub'].includes(kind) &&
      route.edges[id].some(edge => human(null,null,edge))),
    occupied = zone(graph);
  for (let i=0; occupied.length && i<clamp(Number(authored.state.visitorCount ?? 36),0,160); i++) {
    const chair = i%13 === 8, legal = chair ? (a,b,edge) => human(a,b,edge) && edge.kind !== 'stairs' : human;
    stride(chair ? 'chair' : 'walk',0.85+rng()*0.58,desktopVisitorRoute(graph,pick(occupied).id,rng,point,legal,105));
  }
  if (outdoor?.nodes.length) {
    const near = outdoor.nodes.filter(({p,component}) => outdoor.components[component].length > 16 &&
      Math.hypot(p[0]-position[0],p[2]-position[1]) < 132),
      pool = near.length ? near : outdoor.nodes,
      cyclists = pool.filter(node => outdoor.edges[node.id].some(edge => bicycle(node,outdoor.nodes[edge.to],edge))),
      dogWalk = pool.filter(node => outdoor.edges[node.id].some(edge => publicRoute(node,outdoor.nodes[edge.to],edge))),
      identity = p => p, count = Math.max(0,clamp(Number(authored.site?.visitors ?? 45),0,160)-(motion?.nativeVisitors ?? 0));
    for (let i=0; i<count; i++) {
      const bike = cyclists.length && i%6===2, wheelchair = !bike && i%17===7,
        legal = bike ? bicycle : wheelchair ? (a,b,edge) => edge.kind !== 'stairs' : human;
      stride(bike ? 'cycle' : wheelchair ? 'chair' : 'walk', (bike ? 3.1+rng()*1.35 : 0.9+rng()*0.65)*(winter ? 0.83 : 1),
        desktopVisitorRoute(outdoor,pick(bike ? cyclists : pool).id,rng,identity,legal,bike ? 340 : 140,0.27+(i%4)*0.22));
    }
    for (let i=0; dogWalk.length && i<4; i++) {
      const start = pick(dogWalk), path = desktopVisitorRoute(outdoor,start.id,rng,identity,publicRoute,135,0.9);
      stride('dog',1.12,path);
    }
    const { plan, landscape } = walking, centre = plan.position;
    // Keep hares and squirrels on dry landscaped ground and birds outside the docked modules.
    for (let attempt=0, i=0; attempt<200 && i<11; attempt++) {
      const bearing = rng()*TAU, r = placed.R+14+rng()*72,
        x = centre[0]+r*Math.cos(bearing), z = centre[1]+r*Math.sin(bearing), size = 2.2+rng()*3.5;
      if (!landscape.clear([x,z],size+1.3)) continue;
      const loop = Array.from({length:21},(_,j)=> {
        const phi = j*TAU/20, u = x+size*Math.cos(phi), v = z+size*0.72*Math.sin(phi);
        return [u,siteTerrainHeight(plan.terrain,u,v)+0.025,v];
      });
      if (loop.some(([u,,v])=>plan.water?.overlaps([u,v],0.8))) continue;
      const kind = i++<7 ? 'hare' : 'squirrel';
      stride(kind,kind==='hare' ? 1.5+rng()*0.7 : 1.14+rng()*0.45,loop,true);
    }
    const birdGround = pool.filter(({p,kind})=>kind==='path' && Math.hypot(p[0]-centre[0],p[2]-centre[1]) > placed.R+MODULE.depth+17);
    for (let i=0; birdGround.length && i<9; i++) {
      const [x,y,z] = pick(birdGround).p, r = 6+rng()*10;
      stride(i<6 || winter ? 'magpie' : 'goose',3.5+rng()*1.6,Array.from({length:49},(_,j)=> {
        const t = j*TAU/48;
        return [x+r*Math.cos(t),y+5.5+i*0.42+Math.sin(t*2+i)*1.8,z+r*0.66*Math.sin(t)];
      }),true);
    }
  }
  return actors;
}

function desktopLife(scene, graph, point, authored) {
  return { tracks: desktopRideMotion(scene,point,authored), actors: desktopPeople(scene,graph,point,authored) };
}
