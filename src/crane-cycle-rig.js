'use strict';

const CRANE_CYCLE_RETRACTED = 1.20;
const CRANE_CYCLE_GUIDE_DEPTH = 0.33;
const CRANE_CYCLE_HOIST = { topDrop:1.38, cableTop:-0.08, socketTop:0.12, shoeWidth:0.20 };

function craneCycleRig(crane) {
  return { ...craneCassetteRig(), ...CRANE_CYCLE_HOIST, head:crane.head, roofInner:crane.roofInner,tower:crane.tower };
}

function craneCycleRigParts(rig, hook) {
  const [x,y,z,angle,engaged] = hook, r = Math.hypot(x,z),
    top = rig.head + 0.25*(r-rig.roofInner)/(rig.tower-rig.roofInner) - rig.topDrop,
    parts = { spreader:[x,top,z,angle,1] }, c = Math.cos(angle), s = Math.sin(angle);
  for (let i=0;i<4;i++) {
    const u = i < 2 ? -rig.pickupOffset : rig.pickupOffset, v = (i%2 ? -1 : 1)*rig.jawHalfWidth,
      px = x+u*c-v*s, pz = z+u*s+v*c, lower = y+rig.socketTop;
    parts['shoe'+i] = [px,y,pz,angle,1];
    parts['pin'+i] = [px,y,pz,angle,1,1,0.06+0.94*engaged];
    parts['cable'+i] = [px,lower,pz,angle,Math.max(0.04,top+rig.cableTop-lower)];
  }
  return parts;
}

function craneCycleDockClear(model, crane, slot, y, runway) {
  // The mast carriage stays above the rail and the roller bridge stops at the
  // ends of the fixed cassette guides. Only the cassette enters the bay.
  if (y - MODULE_CASSETTE_DEPTH - 0.67 < runway + 0.32) return false;
  const slide = model.feature.slide;
  if (!slide) return true;
  const c = Math.cos(slot.angle), s = Math.sin(slot.angle), reach = slide.tubeRadius + 0.40;
  return !slide.points.some(([x,h,z]) => {
    const r = x*c+z*s, across = z*c-x*s;
    return r > crane.dockTip-reach && r < crane.tower+reach &&
      Math.abs(across) < 2.05+reach && Math.abs(h-(y-MODULE_CASSETTE_DEPTH-0.24)) < reach;
  });
}

function craneCycleFlightClear(cycle, plan, context) {
  const { crane, rig } = cycle, { angle, position, foundation, moduleBerth } = plan,
    innerRail = crane.tower - crane.groundGauge/2,
    hoistOuter = innerRail - 0.28,
    c = Math.cos(angle), s = Math.sin(angle);
  const clear = (x,y,z,heading,width,depth,bottom,top) => {
    const moved = [position[0]+x*c-z*s,position[1]+x*s+z*c],
      footprint = siteFootprintAt(moved,width,depth,heading+angle);
    return !context?.(footprint,foundation+y+bottom,foundation+y+top);
  };
  for (const phase of cycle.phases) {
    if (phase.ride || (!phase.changed.includes('hook') && !phase.attached)) continue;
    const dock = phase.docking && cycle.docks.get(phase.bay),
      hoistInner = dock ? dock.foot-0.21 : crane.dockTip+0.32,
      a = phase.from.hook, b = phase.to.hook,
      movement = Math.hypot(...a.slice(0,3).map((v,i)=>v-b[i])), turn = angDist(a[3],b[3]),
      steps = Math.max(1,Math.ceil((movement+turn*crane.liftCenter)/2));
    for (let i=0;i<=steps;i++) {
      const f = craneCycleFrame(cycle,phase.start+(phase.end-phase.start)*Math.min(1-1e-9,i/steps)),
        poses = f.poses, [x,y,z,heading,grip] = poses.hook;
      for (let j=0;j<4;j++) {
        const [px,py,pz] = poses['shoe'+j], cable = poses['cable'+j], r = Math.hypot(px,pz);
        if (r < hoistInner || r > hoistOuter ||
            !clear(px,py,pz,heading,rig.shoeWidth+grip*0.72,0.34,-0.16,cable[1]+cable[4]-py)) return false;
      }
      if (!phase.attached) continue;
      const [lx,ly,lz,la] = poses[phase.cargo];
      if (Math.hypot(lx-x,lz-z)>0.002 || Math.abs(ly+rig.pinHeight-y)>0.002 || angDist(la,heading)>0.002) return false;
      const footprint = siteFootprintAt([lx,lz],MODULE.width+0.20,MODULE.depth+0.20,la);
      if (footprint.some(p=>Math.hypot(...p)<hoistInner || Math.hypot(...p)>hoistOuter) ||
          !clear(lx,ly,lz,la,MODULE.width+0.32,MODULE.depth+0.32,-MODULE_CASSETTE_DEPTH,MODULE.height+0.40)) return false;
      const deck = moduleBerth?.localPoint;
      if ((!deck || Math.hypot(lx-deck[0],lz-deck[1])>1) && footprint.some(([px,pz])=>
        siteTerrainHeight(plan.terrain,position[0]+px*c-pz*s,position[1]+px*s+pz*c)>foundation+ly-MODULE_CASSETTE_DEPTH)) return false;
    }
  }
  return true;
}

// A new seeded draw each round. Every eligible bay gets a turn before it comes up again.
function craneCycleDrawOrder(candidates, seed, rounds) {
  if (rounds === 1 || candidates.length < 2) return Array.from({length:rounds},()=>candidates);
  const rng = random((seed ^ 0xaee36d37) >>> 0),
    permutations = (items) => items.length < 2 ? [items] : items.flatMap((item,i)=>
      permutations(items.filter((_,j)=>i!==j)).map(rest=>[item,...rest])),
    orders = [candidates], choices = permutations(candidates);
  for (let round=1;round<rounds;round++) {
    const previous = orders.at(-1),
      eligible = choices.filter(order=>order[0]!==previous.at(-1) &&
        (round!==rounds-1 || order.at(-1)!==candidates[0])),
      fresh = eligible.filter(order=>order.some((item,i)=>item!==previous[i])),
      pool = fresh.length ? fresh : eligible;
    orders.push(pool[Math.floor(rng()*pool.length)]);
  }
  return orders;
}
