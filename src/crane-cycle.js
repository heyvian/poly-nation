'use strict';

// A fitted exchange uses two independent ground cribs. The original module
// and its replacement keep their identities as they move between the four berths.
const GANTRY_CYCLE_LAP = 76;
const GANTRY_CYCLE_STOP = 8.5;
const GANTRY_CYCLE_MODULE = 'Crane_Cycle_Module_';
const GANTRY_CYCLE_GATE = 'Crane_Cycle_Gate_';

function fitCraneExchange(model, plan, context) {
  const { crane, moduleBerth: berth, water, terrain, angle: bearing, position, foundation, gantryBoarding } = plan;
  if (!berth || !gantryBoarding || crane?.runway !== 'elevated') return null;
  const carry = Math.max(berth.carryFloor, (plan.runway?.head ?? foundation + crane.groundRail) - foundation + 4.7),
    limit = craneBoomUnderside(crane, crane.liftCenter) - MODULE.height - 1.15;
  if (carry > limit) return null;
  const closed = moduleExteriorDetails(model, model.seed),
    restricted = [...siteLobbyGroundRegions(plan.accesses), ...(gantryBoarding.protection ?? []),
      ...(plan.boatBay ? siteFirehallFootprints(plan.boatBay).map(siteDistrictRegion) : [])]
      .filter(region => region?.planes),
    pads = [], half = MODULE.depth / 2;
  for (let i = 0; i < 144; i++) {
    const a = i * TAU / 144, world = a + bearing;
    for (const r of [crane.liftCenter, crane.liftCenter - 1.25, crane.liftCenter + 1.25]) {
      // Both ends must stay out of the occupied stack and out of the runway piers.
      if (r - half < crane.dockTip + 1.1 || r + half > crane.tower - crane.groundGauge / 2 - 0.3) continue;
      const spot = siteLine(position, world)(r), footprint = siteFootprintAt(spot, MODULE.width + 1.25, MODULE.depth + 1, world),
        polygon = footprint.map(([x,z]) => [x,0,z]),
        heights = [...footprint,spot].map(p => siteTerrainHeight(terrain,...p)),
        low = Math.min(...heights), high = Math.max(...heights);
      if (high - low > 2.05 || water.overlapsFootprint(footprint) ||
          context?.(footprint, low, high + MODULE.height + 0.55) ||
          restricted.some(region => trimDrawingFace(polygon,region.planes).length >= 3) ||
          (plan.publicZones ?? []).some(zone => Math.hypot(...sub(spot,siteLine(position,zone.angle)(zone.r))) < zone.depth + 2.2)) continue;
      const base = high - foundation + MODULE_CASSETTE_DEPTH + 0.32;
      pads.push({ a, r, base, low: low - foundation, footprint, planes: siteDistrictRegion(footprint).planes });
      break;
    }
  }
  const byBay = new Map();
  for (const slot of model.slots) {
    if (slot.p === EMPTY || slot.siteCanalLookout || plan.lookouts.some(lookout => lookout.slot === slot.i && lookout.type === 'dock') ||
        plan.omitted.has(slot.i) || !craneDockClear(model, crane, slot) || closed.balconies.has(slot.i) ||
        closed.laundry.some(span => span.slot.i === slot.i || span.neighbor.i === slot.i)) continue;
    const y = buildStorey(model, slot.f).base, lift = Math.max(carry,y + 0.95);
    if (lift > limit) continue;
    const nearest = pads.map(pad => ({ pad, distance: angDist(pad.a,slot.angle) * pad.r }))
      .filter(({ distance }) => distance < 34).sort((a,b) => a.distance-b.distance);
    if (nearest.length < 2) continue;
    if (!byBay.has(slot.j)) byBay.set(slot.j, []);
    byBay.get(slot.j).push({ slot, nearby: nearest.map(({ pad }) => pad), carry: lift, y });
  }
  if (!byBay.size) return null;
  const rng = random((model.seed ^ 0xae378cf5) >>> 0);
  const shuffle = items => {
    const copy = [...items];
    for (let i=copy.length-1;i>0;i--) {
      const j = Math.floor(rng()*(i+1));
      [copy[i],copy[j]] = [copy[j],copy[i]];
    }
    return copy;
  };
  // Prefer different physical bays before using other storeys of those bays.
  // Bound the rendered inventory so live views only duplicate a few cassettes.
  const choices = shuffle(byBay.values()).map(options=>shuffle(options)), candidates = [], used = new Set(),
    intersects = (a,b) => trimDrawingFace(a.footprint.map(([x,z])=>[x,0,z]),b.planes).length >= 3;
  for (const { nearby, ...candidate } of [...choices.map(options=>options[0]),
    ...shuffle(choices.flatMap(options=>options.slice(1)))]) {
    const clear = nearby.filter(pad => [...used].every(other => other === pad || !intersects(pad,other)));
    for (const first of clear) {
      const second = clear.find(pad => pad !== first && !intersects(first,pad));
      if (!second) continue;
      used.add(first);
      used.add(second);
      candidates.push({ ...candidate, pads: [first,second] });
      break;
    }
    if (candidates.length === 4) break;
  }
  return candidates.length ? { candidates, berth, station:gantryBoarding.localAngle } : null;
}

function craneExchangePlan(model, stage) {
  return stage === 'idle' && !siteWorkspace.renderConditions().winter ? model.sitePlan?.craneExchange : null;
}

const craneCycleModuleID = (slot, variant) => GANTRY_CYCLE_MODULE + slot.i + '_' + variant;
const craneCycleGateID = slot => GANTRY_CYCLE_GATE + slot.i;
const craneCyclePose = (angle,r,y,yaw = angle,scale = 1) => [r*Math.cos(angle),y,r*Math.sin(angle),yaw,scale];
const craneCycleHidden = [0,-800,0,0,1];

function craneCycleTimetable(exchange, crane, model) {
  const phases = [], refs = new Map(), installed = new Map(), docks = new Map(), kinds = ['solid','lines','glass'],
    station = exchange.station, outer = crane.liftCenter, berth = exchange.berth,
    rail = craneBoomUnderside(crane,outer), parked = rail-1.95,
    bargeAt = ([x,z])=>[x,berth.floatLevel-MODULE_FLOAT.freeboard,z,berth.cargoBearing,1],
    cargoAt = ([x,z])=>[x,berth.floatLevel + MODULE_CASSETTE_DEPTH + 0.13,z,berth.cargoBearing,1],
    berthLoad = cargoAt(berth.localPoint);
  let time = 0, angle = station, radius = outer, hook = parked, yaw = station, locked = null, bay = null;
  const locations = { barge:bargeAt(berth.localLaunch) };
  refs.set('gantry',craneCyclePose(station,0,0));
  refs.set('trolley',craneCyclePose(0,0,0));
  refs.set('spreader',craneCyclePose(0,0,0));
  refs.set('barge',bargeAt(berth.localPoint));
  for (let i=0;i<4;i++) refs.set('cable'+i,craneCyclePose(0,0,0));
  for (const {slot,y} of exchange.candidates) {
    const foot = dockFootRadius(model), settled = craneCyclePose(slot.angle,foot+MODULE.depth/2,y);
    docks.set(slot.i,{ angle:slot.angle, foot, y, length:MODULE.depth, halfWidth:MODULE.width/2 });
    installed.set(slot.i,settled);
    for (const variant of [0,1]) {
      const id = craneCycleModuleID(slot,variant);
      refs.set(id,settled);
      locations[id] = variant ? craneCycleHidden : settled;
    }
    refs.set(craneCycleGateID(slot),craneCyclePose(0,0,0));
    locations[craneCycleGateID(slot)] = craneCycleHidden;
  }

  const nearby = (a,ref)=>ref+Math.atan2(Math.sin(a-ref),Math.cos(a-ref));
  function snapshot() {
    const head = craneBoomUnderside(crane,radius);
    const result = { ...locations, gantry:craneCyclePose(angle,0,0),
      trolley:craneCyclePose(angle,radius,head-0.69), spreader:craneCyclePose(angle,radius,hook,yaw) };
    const width = 0.82, length = 1.18;
    for (let i=0;i<4;i++) {
      const [x,y,z] = result.spreader, a = yaw, u = i < 2 ? -length : length, v = i%2 ? -width : width,
        bottom = hook+0.08;
      result['cable'+i] = [x+u*Math.cos(a)-v*Math.sin(a),bottom,z+u*Math.sin(a)+v*Math.cos(a),a,Math.max(0.05,head-0.72-bottom)];
    }
    return result;
  }
  let previous = snapshot();
  function step(duration, action, { at = angle, radial = radius, height = hook, heading = yaw,
    cargo, load, hull, boarding = false, unload = false, ride = false, travel = false, attached = false } = {}) {
    const nextAngle = travel ? at : nearby(at,angle);
    yaw = nearby(heading,nextAngle);
    angle = nextAngle;
    radius = radial;
    hook = height;
    if (cargo && load) locations[cargo] = load;
    if (hull) locations.barge = bargeAt(hull);
    const next = snapshot(), changed = Object.keys(next).filter(key=>next[key] !== previous[key] &&
      next[key].some((value,i)=>Math.abs(value-previous[key][i])>1e-8));
    if (duration > 0) phases.push({ start:time,end:time+duration,action,boarding,unload,ride,travel,locked,bay,
      from:previous,to:next,changed,arc: changed.filter(key=>key === 'trolley' || key === 'spreader' || key.startsWith('cable') || attached && key === cargo) });
    previous = next;
    time += duration;
  }
  const visit = (a,r,h,orientation= a)=>({at:a,radial:r,height:h,heading:orientation});
  const stow = (at=angle) => visit(at,outer,parked,at);
  const pickup = (pose, a,r,label) => {
    step(4.5,label,{...visit(a,r,pose[1]+MODULE.height+0.30,pose[3])});
  };
  const loaded = (id,a,r,h,heading,label,secs) => {
    step(secs,label,{...visit(a,r,h+MODULE.height+0.30,heading),cargo:id,load:craneCyclePose(a,r,h,heading),attached:true});
  };
  const ground = pad=>craneCyclePose(pad.a,pad.r,pad.base);
  const radialTime = (a,b)=>Math.max(8,angDist(a,b)*outer/3.3);
  const liftTime = (lo,hi)=>Math.max(4,Math.abs(hi-lo)/2.6);

  for (let pass=0;pass<2;pass++) for (const candidate of exchange.candidates) {
    const {slot,pads,carry,y} = candidate, [incomingPad,outgoingPad] = pads, dock = installed.get(slot.i),
      incoming = craneCycleModuleID(slot,1-pass), outgoing = craneCycleModuleID(slot,pass),
      gate = craneCycleGateID(slot), high = carry+MODULE.height+0.30, pin = slot.angle,
      dockRadius = dockFootRadius(model)+MODULE.depth/2;
    bay = slot.i;
    angle = nearby(station,angle);
    yaw = angle;
    locations[incoming] = cargoAt(berth.localLaunch);
    locations[gate] = craneCycleHidden;
    locations.barge = bargeAt(berth.localLaunch);
    locked = null;
    previous = snapshot();
    step(GANTRY_CYCLE_STOP,'Board at the gantry station',{boarding:true,ride:true});
    step(GANTRY_CYCLE_LAP,'Ride lap 1 of 2',{ ...stow(angle+TAU),heading:angle+TAU,ride:true,travel:true });
    step(GANTRY_CYCLE_STOP,'Station stop between laps',{boarding:true,ride:true});
    step(GANTRY_CYCLE_LAP,'Ride lap 2 of 2',{ ...stow(angle+TAU),heading:angle+TAU,ride:true,travel:true,
      cargo:incoming,load:berthLoad,hull:berth.localPoint });
    step(GANTRY_CYCLE_STOP,'Unload ride passengers',{unload:true,ride:true});

    // Lock the corridor entrance before either loaded carrier leaves its rest position.
    locked = slot.i;
    const sill = dockFootRadius(model)-BUILD_SECTION.dockGap*0.35;
    const a = slot.angle;
    locations[gate] = craneCyclePose(a,sill,y+DOCK_ENTRY.finish);
    previous = snapshot();
    step(radialTime(station,berth.bearing),'Approach the module barge',
      visit(berth.bearing,berth.reach,high,berth.cargoBearing));
    pickup(berthLoad,berth.bearing,berth.reach,'Connect to the incoming module');
    loaded(incoming,berth.bearing,berth.reach,carry,berth.cargoBearing,'Lift the incoming module',liftTime(berthLoad[1],carry));
    loaded(incoming,incomingPad.a,incomingPad.r,carry,incomingPad.a,'Carry the incoming module to its crib',
      radialTime(berth.bearing,incomingPad.a));
    loaded(incoming,incomingPad.a,incomingPad.r,incomingPad.base,incomingPad.a,
      'Set the incoming module on the ground',liftTime(carry,incomingPad.base));
    step(5,'Raise the empty spreader',visit(incomingPad.a,incomingPad.r,high));
    step(radialTime(incomingPad.a,pin),'Travel empty to the selected dock',visit(pin,outer,high));
    step(liftTime(carry,y),'Align with the occupied dock',visit(pin,outer,y+MODULE.height+0.30));
    step(6.5,'Reach into the occupied dock',visit(pin,dockRadius,y+MODULE.height+0.30));
    step(1.1,'Connect to the outgoing module');
    loaded(outgoing,pin,outer,y,pin,'Roll the outgoing module out along the dock guides',7);
    loaded(outgoing,pin,outer,carry,pin,'Lift the outgoing module outside the stack',liftTime(y,carry));
    loaded(outgoing,outgoingPad.a,outgoingPad.r,carry,outgoingPad.a,'Carry the outgoing module to its crib',
      radialTime(pin,outgoingPad.a));
    loaded(outgoing,outgoingPad.a,outgoingPad.r,outgoingPad.base,outgoingPad.a,
      'Set the outgoing module on the ground',liftTime(carry,outgoingPad.base));
    step(5,'Raise the empty spreader',visit(outgoingPad.a,outgoingPad.r,high));
    step(radialTime(outgoingPad.a,incomingPad.a),'Return for the incoming module',visit(incomingPad.a,incomingPad.r,high));
    pickup(ground(incomingPad),incomingPad.a,incomingPad.r,'Connect to the incoming module at its crib');
    loaded(incoming,incomingPad.a,incomingPad.r,carry,incomingPad.a,'Lift the incoming module from the ground',
      liftTime(incomingPad.base,carry));
    loaded(incoming,pin,outer,carry,pin,'Carry the incoming module to the vacant dock',radialTime(incomingPad.a,pin));
    loaded(incoming,pin,outer,y,pin,'Lower the incoming module to the dock guides',liftTime(carry,y));
    loaded(incoming,pin,dockRadius,y,pin,'Roll the incoming module into the vacated dock',7);
    step(6,'Withdraw the spreader from the installed module',visit(pin,outer,y+MODULE.height+0.30));
    locked = null;
    locations[gate] = craneCycleHidden;
    previous = snapshot();
    step(5,'Raise the empty spreader',visit(pin,outer,high));
    step(radialTime(pin,outgoingPad.a),'Return for the outgoing module',visit(outgoingPad.a,outgoingPad.r,high));
    pickup(ground(outgoingPad),outgoingPad.a,outgoingPad.r,'Connect to the outgoing module at its crib');
    loaded(outgoing,outgoingPad.a,outgoingPad.r,carry,outgoingPad.a,'Lift the outgoing module from the ground',
      liftTime(outgoingPad.base,carry));
    loaded(outgoing,berth.bearing,berth.reach,carry,berth.cargoBearing,'Carry the outgoing module to the barge',
      radialTime(outgoingPad.a,berth.bearing));
    loaded(outgoing,berth.bearing,berth.reach,berthLoad[1],berth.cargoBearing,'Set the outgoing module on the barge',
      liftTime(carry,berthLoad[1]));
    step(5,'Raise the spreader clear of the barge',visit(berth.bearing,berth.reach,high,berth.cargoBearing));
    step(Math.max(14,radialTime(berth.bearing,station)),'Send the outgoing module away and return to the station',
      {...stow(station),cargo:outgoing,load:cargoAt(berth.localLaunch),hull:berth.localLaunch});
    locations[outgoing] = craneCycleHidden;
    locations[incoming] = dock;
    previous = snapshot();
  }
  return { refs, phases, docks, duration:time, station, crane, candidates:exchange.candidates, kinds };
}

// Keyframe lookup is shared by the browser animation and the baker. Travel on
// the ride keeps its forward turn, while a freight move takes the shorter arc.
function craneCycleFrame(cycle, seconds) {
  const time = mod(seconds,cycle.duration), phases = cycle.phases;
  let a=0,b=phases.length-1;
  while (a<b) {
    const mid=(a+b)>>1;
    if (time < phases[mid].end) b=mid;
    else a=mid+1;
  }
  const phase=phases[a], t=clamp((time-phase.start)/(phase.end-phase.start),0,1),
    progress=t*t*(3-2*t), poses={...phase.from},
    fromAngle=phase.from.gantry[3], toAngle=phase.to.gantry[3],
    around=fromAngle+(toAngle-fromAngle)*progress,
    rotate=(x,z,a)=>[x*Math.cos(a)-z*Math.sin(a),x*Math.sin(a)+z*Math.cos(a)];
  for (const key of phase.changed) {
    const start=phase.from[key], end=phase.to[key], to=[...end];
    if (key !== 'gantry' && !phase.arc.includes(key))
      to[3]=start[3]+Math.atan2(Math.sin(end[3]-start[3]),Math.cos(end[3]-start[3]));
    const pose=drawingMix(start,to,progress);
    if (phase.arc.includes(key)) {
      const localA=rotate(start[0],start[2],-fromAngle), localB=rotate(end[0],end[2],-toAngle),
        [x,z]=rotate(...drawingMix(localA,localB,progress),around);
      pose[0]=x;
      pose[2]=z;
    }
    poses[key]=pose;
  }
  const away=angDist(around,cycle.station)*cycle.crane.tower,
    carBoarding=phase.travel ? 1-clamp((away-10)/17,0,1) : 1;
  return { ...phase, poses,carBoarding };
}

function craneCycleLocalFeet(mesh, [x,y,z]) {
  const plan=mesh.motionPlacement;
  if (!plan) return [x,y,z];
  x-=plan.position[0];
  z-=plan.position[1];
  const c=Math.cos(plan.angle), s=Math.sin(plan.angle);
  return [x*c+z*s,y-plan.foundation,z*c-x*s];
}

function craneCycleWithinDock(dock, [x,y,z], entranceOnly = false) {
  if (!dock || Math.abs(y-dock.y)>0.8) return false;
  const c=Math.cos(dock.angle), s=Math.sin(dock.angle),
    radial=x*c+z*s-dock.foot, across=z*c-x*s;
  return entranceOnly ? radial> -1.25 && radial<0.45 && Math.abs(across)<DOCK_ENTRY.coreWidth/2+0.18 :
    radial> -0.8 && radial<dock.length+0.35 && Math.abs(across)<dock.halfWidth+0.24;
}

function tagCraneCycleModules(mesh, first, slot) {
  const original=mesh.groups.slice(first), fields=['solid','glass','lines'],
    ends=Object.fromEntries(fields.map(kind=>[kind,mesh[kind].length]));
  for (const [i, group] of original.entries()) {
    group.cyclePart=craneCycleModuleID(slot,0);
    mesh.mark(group.layer,group.name,group.pick);
    mesh.groups.at(-1).cyclePart=craneCycleModuleID(slot,1);
    for (const kind of fields) {
      const from=group[kind], to=original[i+1]?.[kind] ?? ends[kind], data=mesh[kind];
      for (let n=from;n<to;n+=10) {
        const vertex=data.slice(n,n+10);
        if (kind==='solid' && /^(Modules_|Assembly_Module_Skin)/.test(group.layer)) {
          vertex[6]=clamp(0.86*vertex[6]+0.095,0,1);
          vertex[7]=clamp(0.90*vertex[7]+0.055,0,1);
          vertex[8]=clamp(1.04*vertex[8]+0.021,0,1);
        }
        if (kind==='lines' && mesh.textureStrokes.has(n)) mesh.textureStrokes.add(data.length);
        data.push(...vertex);
      }
    }
  }
  mesh.mark('Crane_Cycle_Cassette_End');
}

function drawCraneExchange(mesh, model, crane, exchange, paint) {
  const timeline=craneCycleTimetable(exchange,crane,model), { refs }=timeline,
    markPart=(layer,part)=>{mesh.mark(layer);mesh.groups.at(-1).cyclePart=part;},
    first=mesh.groups.length, steel=rgb('#515f56'), timber=rgb('#86674d'), amber=rgb('#d2a46b');
  drawCraneGantry(mesh,crane,{angle:exchange.station,stage:'idle',boarding:1,exchange:true},paint);
  for (const group of mesh.groups.slice(first)) group.cyclePart='gantry';
  markPart('Crane_Cycle_Trolley','trolley');
  for (const t of [-2.91,2.91]) mesh.box(0,-0.14,t,0.58,0.42,2.75,0,steel,true);
  mesh.box(0,-0.18,0,6.65,0.21,0.74,0,steel,true);
  markPart('Crane_Cycle_Spreader','spreader');
  for (const t of [-2.32,2.32]) mesh.box(0,0,t,0.19,0.24,11.18,0,steel,true);
  for (const r of [-5.36,0,5.36]) mesh.box(r,0,0,4.82,0.25,0.22,0,amber,true);
  for (const r of [-5.35,5.35]) for (const t of [-2.36,2.36]) {
    mesh.box(r,-MODULE.height-0.35,t,0.19,MODULE.height+0.51,0.24,0,steel,true);
    mesh.box(r,-MODULE.height-0.39,t*0.945,0.42,0.18,0.19,0,amber,true);
  }
  for (let i=0;i<4;i++) {
    markPart('Crane_Cycle_Hoist_Line','cable'+i);
    mesh.box(0,0,0,0.036,1,0.036,0,steel);
  }
  const [x,y,z,a]=refs.get('barge');
  drawModuleFloat(mesh,[x,z],a,y,'Crane_Cycle_Transfer_Barge');
  mesh.groups.at(-1).cyclePart='barge';
  const pads=new Set(timeline.candidates.flatMap(candidate=>candidate.pads));
  mesh.mark('Crane_Cycle_Ground_Cribs','Two independent set-down cribs on each fitted service apron');
  for (const {a,r,base,low} of pads) {
    const { block }=craneFrame(mesh,a), top=base-MODULE_CASSETTE_DEPTH;
    for (const distance of [-7.0,0,7.0]) {
      const height=top-low;
      for (const side of [-1,1]) block(r+distance,side*1.61,low-0.15,0.74,height+0.03,0.72,steel,true);
      block(r+distance,0,top-0.14,4.92,0.14,0.38,timber,true);
    }
  }
  for (const {slot} of timeline.candidates) {
    markPart('Crane_Cycle_Dock_Shutter',craneCycleGateID(slot));
    mesh.box(0,0,0,DOCK_ENTRY.coreWidth+0.14,Math.min(2.27,DOCK_ENTRY.coreHeight),0.115,0,steel,true);
    for (const h of [0.33,0.80,1.27,1.74]) mesh.box(0,h,0,DOCK_ENTRY.coreWidth,0.044,0.129,0,amber);
  }
  mesh.mark('Crane_Cycle_End');
  mesh.craneExchange=timeline;
}

function prepareCraneExchange(mesh) {
  const cycle=mesh.craneExchange;
  if (!cycle) return false;
  cycle.trainStart=mesh.groups.find(({layer})=>layer==='Crane_Caterpillar_Pusher')?.solid;
  cycle.ranges=mesh.groups.flatMap((group,i)=>{
    if (group.layer.startsWith('Crane_Caterpillar_')) return [];
    const ref=cycle.refs.get(group.cyclePart);
    if (!ref) return [];
    return cycle.kinds.flatMap(kind=>{
      const from=group[kind], to=mesh.groups[i+1]?.[kind] ?? mesh[kind].length;
      if (to<=from) return [];
      const original=mesh[kind].slice(from,to);
      if (mesh.motionPlacement) placeMotionVertices(original,0,original.length,mesh.motionPlacement,true);
      return [{ part:group.cyclePart,ref,kind,from,original,last:null }];
    });
  });
  paintCraneExchange(mesh,craneAnimation.exchangeTime ?? 0);
  return true;
}

function paintCraneExchange(mesh, seconds, gl, renderer) {
  const cycle=mesh.craneExchange, frame=craneCycleFrame(cycle,seconds);
  cycle.frame=frame;
  for (const range of cycle.ranges) {
    const pose=frame.poses[range.part];
    if (range.last?.every((value,i)=>Math.abs(value-pose[i])<1e-8)) continue;
    range.last=pose;
    const {kind,from,original,ref}=range, target=mesh[kind], [px,py,pz,heading,scale]=pose,
      c=Math.cos(heading-ref[3]), s=Math.sin(heading-ref[3]);
    for (let j=0;j<original.length;j+=10) {
      const i=from+j, x=original[j]-ref[0], z=original[j+2]-ref[2],
        nx=original[j+3],nz=original[j+5];
      target[i]=px+x*c-z*s;
      target[i+1]=py+(original[j+1]-ref[1])*scale;
      target[i+2]=pz+x*s+z*c;
      target[i+3]=nx*c-nz*s;
      target[i+5]=nx*s+nz*c;
    }
    if (mesh.motionPlacement) placeMotionVertices(target,from,original.length,mesh.motionPlacement);
    if (gl && renderer) {
      gl.bindBuffer(gl.ARRAY_BUFFER,renderer.buffers[kind]);
      gl.bufferSubData(gl.ARRAY_BUFFER,from*4,new Float32Array(target.slice(from,from+original.length)));
    }
  }
  const heading=frame.poses.gantry[3], last=cycle.trainPose;
  if (Number.isFinite(cycle.trainStart) && (!last || last[0]!==heading || last[1]!==frame.carBoarding)) {
    const train=meshBuilder();
    drawCraneCaterpillar(train,cycle.crane,heading,frame.carBoarding);
    if (mesh.motionPlacement) placeMotionVertices(train.solid,0,train.solid.length,mesh.motionPlacement);
    for (let i=0;i<train.solid.length;i++) mesh.solid[cycle.trainStart+i]=train.solid[i];
    if (gl && renderer) {
      gl.bindBuffer(gl.ARRAY_BUFFER,renderer.buffers.solid);
      gl.bufferSubData(gl.ARRAY_BUFFER,cycle.trainStart*4,new Float32Array(train.solid));
    }
    cycle.trainPose=[heading,frame.carBoarding];
  }
  return frame;
}
