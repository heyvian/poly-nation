'use strict';

// Share the dock-reserved outdoor wall between the massing and detailed assemblies.
function drawExteriorClimbing(mesh, model, cutY) {
  const { mark, sector, box, line, ringPoint } = mesh, floorH = modelFloorPitch(model);
  const climbing = model.feature.climbing;
  if (climbing) {
    const c = climbing,
      lo = c.angle - c.half,
      hi = c.angle + c.half,
      face = rgb('#baaa91'),
      holdColors = ['#ae6a59', '#537e94', '#d5ac56', '#81749c', '#719879'].map(rgb),
      rgen = random(model.seed ^ 0x6acd9b7);
    mark('Climbing_Ground_Approach');
    sector(model.R + 0.02, model.R + 3.8, lo, hi, -0.19, 0.19, rgb('#bfae9c'));
    for (let f = 0; f < model.layers.length && f * floorH < c.height; f++) {
      const y = f * floorH + 0.08,
        hgt = Math.min(floorH, c.height - y, cutY - y);
      if (hgt <= 0) continue;
      mark(`Climbing_L${f + 1}_Wall`);
      sector(model.R + 0.015, c.face, lo, hi, y, hgt, face);
      mark(`Climbing_L${f + 1}_Holds`);
      const rows = 7,
        cols = Math.max(1, Math.floor(c.width / 0.68));
      for (let j = 0; j < rows; j++)
        for (let k = 0; k < cols; k++) {
          const a = lo + ((hi - lo) * (k + 0.5 + (rgen() - 0.5) * 0.64)) / cols,
            rad = c.face + 0.045,
            h = y + 0.25 + j * 0.52 + rgen() * 0.18;
          if (h + 0.2 > y + hgt) continue;
          box(
            rad * Math.cos(a),
            h,
            rad * Math.sin(a),
            0.13 + rgen() * 0.13,
            0.1 + rgen() * 0.1,
            0.1,
            a,
            holdColors[(j + k * 2) % holdColors.length]
          );
        }
      mark(`Climbing_L${f + 1}_Route_Lines`);
      for (let k = 1; k < Math.max(2, Math.floor(c.width / 2.2)); k++) {
        const a = lo + ((hi - lo) * k) / Math.max(2, Math.floor(c.width / 2.2));
        line(
          ringPoint(c.face + 0.015, a, y + 0.08),
          ringPoint(c.face + 0.015, a, y + hgt - 0.03),
          rgb('#8b8276')
        );
      }
    }
    if (cutY >= c.height) {
      mark('Climbing_Top_Anchors');
      for (let k = 0; k < Math.max(1, Math.floor(c.width / 2.2)); k++) {
        const a = lo + ((hi - lo) * (k + 0.5)) / Math.max(1, Math.floor(c.width / 2.2));
        box(
          (c.face + 0.04) * Math.cos(a),
          c.height - 0.2,
          (c.face + 0.04) * Math.sin(a),
          0.16,
          0.12,
          0.12,
          a,
          rgb('#776b60')
        );
      }
    }
  }
}

const atriumClimbs = new WeakMap();
const CLIMB_ROUTE_COLORS = ['#be6558', '#477d9c', '#d2a54d', '#827099', '#5d8c72'].map(rgb);

// The protected volume includes guards and the space occupied by people using
// the approaches. Stair heights follow their flights, not just the two openings.
function atriumClimbClearance(model) {
  const r = model.r, deck = f => buildStorey(model, f).base,
    bridges = (model.circulation.bridges ?? []).map(bridge => ({
      ...bridge, bottom: deck(bridge.f) - atriumBridgeDepth(r, bridge), top: deck(bridge.f) + 1.95
    })),
    stairs = (model.circulation.stairs ?? []).map(stair => ({
      ...stair, ...atriumStairAngles(stair), low: deck(stair.f - 1), high: deck(stair.f)
    })),
    lookouts = (model.siteCanalLookouts ?? []).filter(q => q.type !== 'dock').map(q => ({
      ...q, corners: [q.start, q.end].flatMap(a => [0, q.depth].map(d => canalLookoutPoint(q, a, d, 0)))
    }));
  return (angle, y, inner, outer, half) => {
    for (const b of bridges) {
      if (y < b.bottom - 0.95 || y > b.top + 0.50) continue;
      const edges = [angle - half, angle, angle + half].flatMap(a =>
        [inner, outer].map(d => d * Math.cos(a - b.heading)));
      if (Math.min(...edges) < b.offset + b.width / 2 + 0.9 &&
          Math.max(...edges) > b.offset - b.width / 2 - 0.9) return false;
    }
    for (const q of stairs) {
      if (outer < r - q.width - 1.00 || y < q.low - 1.0 || y > q.high + 2.45) continue;
      const center = (q.top + q.bottom) / 2, reach = half + 0.94 / r,
        delta = Math.atan2(Math.sin(angle - center), Math.cos(angle - center)),
        mid = center + delta, extent = Math.abs(q.top - q.bottom) / 2 + q.half;
      if (Math.abs(delta) > extent + reach) continue;
      const head = a => q.high + (q.low - q.high) * clamp((a - q.start) / (q.end - q.start), 0, 1),
        ends = [head(mid - reach), head(mid + reach)];
      if (y >= Math.min(...ends) - 1.0 && y <= Math.max(...ends) + 2.45) return false;
    }
    if (lookouts.length && y > deck(1) - 1 && y < deck(1) + 2.55) {
      for (const a of [angle - half, angle, angle + half]) for (const distance of [inner, (inner + outer) / 2, outer]) {
        if (lookouts.some(({ corners }) => [0, 2].every(axis => {
          const values = corners.map(p => p[axis]), value = distance * (axis ? Math.sin(a) : Math.cos(a));
          return value >= Math.min(...values) - 1.0 && value <= Math.max(...values) + 1.0;
        }))) return false;
      }
    }
    return true;
  };
}

function atriumClimbPadClear(model, pad, clear) {
  const { angle, inner, outer, half, y } = pad, r = model.r, plan = model.sitePlan,
    g = model.greenhouse, paths = g.approaches.map(ends => ({ ends, width: g.width / 2 + 0.88 }));
  if (inner < g.ringRadius + g.width / 2 + 0.90 ||
      !clear(angle, y, inner, outer, half) ||
      !clear(angle, y + ATRIUM_CLIMB_MAT_DEPTH + 2.0, inner, outer, half)) return false;
  if (plan?.canalAtrium) for (const landing of [plan.canalAtrium.portal, plan.canalAtrium.otherPortal].filter(Boolean)) {
    const local = ([x, z]) => {
      const dx = x - plan.position[0], dz = z - plan.position[1], c = Math.cos(plan.angle), s = Math.sin(plan.angle);
      return [dx * c + dz * s, -dx * s + dz * c];
    };
    const [x, , z] = landing.point(0, 0.3);
    paths.push({ ends: [local(landing.approach), local(landing.dry)], width: 1.85 },
      { ends: [local(landing.dry), local([x, z])], width: 1.85 });
  }
  for (let i = -3; i <= 3; i++) {
    const a = angle + half * i / 3;
    for (const d of [inner, (inner + outer) / 2, outer, r - 0.5]) {
      const point = [d * Math.cos(a), d * Math.sin(a)];
      if (paths.some(({ ends, width }) => canalWalkDistance(point, ends).distance < width)) return false;
      if (plan?.water?.overlaps([plan.position[0] + d * Math.cos(a + plan.angle),
        plan.position[1] + d * Math.sin(a + plan.angle)], 0.52)) return false;
    }
  }
  return true;
}

const ATRIUM_CLIMB_MOUNT = 0.26;
const ATRIUM_CLIMB_PANEL = 0.14;
const ATRIUM_CLIMB_MAT_DEPTH = 0.32;

function atriumClimbWallSpans(model) {
  const r = model.r, byFloor = model.layers.map(()=>[]);
  for (const room of model.rooms) {
    if (Math.abs(room.r-r)>0.001 || room.R-room.r<0.16) continue;
    const { start, end, f } = room, mid = (start+end)/2, jamb = Math.min(0.6/r,(end-start)*0.28)+0.21/r,
      spans = room.facadeFacing ? [[start,mid-jamb],[mid+jamb,end]] : [[start,end]];
    byFloor[f].push(...spans);
  }
  // Adjacent room faces provide continuous backing across a partition joint.
  return byFloor.map(spans=>spans.sort((a,b)=>a[0]-b[0]).reduce((joined,[a,b])=>{
    if (joined.length && a <= joined.at(-1)[1]+1e-6) joined.at(-1)[1] = Math.max(b,joined.at(-1)[1]);
    else joined.push([a,b]);
    return joined;
  },[]));
}

// Measure the fittings already connected to the rooms before placing a wall.
function atriumClimbServices(model) {
  const r = model.r, bands = [];
  for (const floor of atriumHeatLayout(model)) {
    const { f, base } = floor,
      tube = (kind, from,to,y,depth,diameter,exit=y) => {
        const collar = diameter/2+0.045, band = collar/r;
        bands.push({ kind, from:from-band,to:to+band,
          low:Math.min(y,exit)-collar,high:Math.max(y,exit)+collar,depth:depth+collar });
      };
    for (const [i,bay] of floor.bays.entries()) {
      const { angleAt,pipes,register } = atriumHeatRoomAssembly(model,f,i,bay);
      for (const { left,right,height,exit,depth,diameter } of pipes) {
        tube('branch',angleAt(left),angleAt(right),base+height,depth,diameter);
        tube('branch',angleAt(right),angleAt(right),base+height,depth,diameter,base+exit);
      }
      if (register) bands.push({ kind:'register',from:angleAt(0.22),to:angleAt(1.78),
        low:base+ATRIUM_HEAT_REGISTER.low,high:base+ATRIUM_HEAT_REGISTER.high,depth:ATRIUM_HEAT_REGISTER.depth });
    }
    for (const { pipes } of floor.links) for (const { start,end,height,diameter } of pipes)
      tube('main',start,end,base+height,ATRIUM_HEAT_MAIN.depth+0.09,diameter);
    for (const { angle,toBase,diameter,inlet,outlet,depth } of floor.risers) {
      const offset = diameter/2+0.05;
      bands.push({ kind:'riser',from:angle-offset/r,to:angle+offset/r,
        low:base+inlet-offset,high:toBase+outlet+offset,depth:depth+offset });
    }
  }
  return bands;
}

function atriumClimbOverhangs(bands) {
  const envelopes = [];
  for (const band of bands.sort((a,b)=>a.low-b.low)) {
    const previous = envelopes.at(-1);
    // A parallel pair on the same rack shares a panel stand-off.
    if (previous?.kind === band.kind && band.kind !== 'riser' && band.low < previous.high+0.22) {
      previous.high = Math.max(previous.high,band.high);
      previous.depth = Math.max(previous.depth,band.depth);
    } else {
      const shallow = band.kind === 'branch';
      envelopes.push({ ...band, lead:shallow ? 0.80 : 1.15, trail:shallow ? 0.67 : 0.91 });
    }
  }
  return envelopes;
}

// Most panels sit on short wall brackets. A wider stand-off over a pipe is
// carried back by the panel rails above and below the service space.
function planAtriumClimbing(model) {
  if (atriumClimbs.has(model)) return atriumClimbs.get(model);
  const requested = model.climbWidth ?? model.feature.climbing?.width;
  if (!requested || !model.greenhouse || model.r < 8.2) return null;
  const r = model.r, base = buildStorey(model,0).base+0.035,
    height = Math.min(19.8,model.roofPlan.y-base-1.10),
    preferredWidth = clamp(requested*0.36,1.65,3.6),
    widths = [...new Set([preferredWidth,Math.min(preferredWidth,2.45),1.65])],
    clear = atriumClimbClearance(model), backing = atriumClimbWallSpans(model), service = atriumClimbServices(model),
    pitch = modelFloorPitch(model), ground = buildStorey(model,0).base,
    corners = Math.ceil(TAU*r/0.80), margin = 0.13;
  if (height < 2.1) return null;
  let best = null, score = -Infinity;
  const localOverhangs = [];
  for (const width of widths) {
    const half = (width/2+0.24)/(r-1.8), count = Math.ceil(height/0.28),
      samples = Array.from({length:count+1},(_,i)=>base+height*i/count);
    for (let i=0;i<corners;i++) {
      const angle = mod(model.greenhouse.axis+(i+0.5)*TAU/corners,TAU),
        backed = y => backing[clamp(Math.floor((y-ground)/pitch),0,backing.length-1)].some(([a,b]) =>
          angDist(angle,(a+b)/2)+(width/2+0.04)/r <= (b-a)/2),
        pad = { angle, inner:r-4.65, outer:r-0.07, y:base, half:(width/2+0.94)/(r-3.1) };
      if (!backed(base) || !atriumClimbPadClear(model,pad,clear)) continue;
      const bands = atriumClimbOverhangs(service.filter(({from,to})=>angDist(angle,(from+to)/2) <= half+(to-from)/2)),
        stations = [...samples,...bands.flatMap(({low,high,lead,trail})=>[
          low-lead,low-margin,high+margin,high+trail
        ]).filter(y=>y>base+0.018 && y<base+height-0.018)].sort((a,b)=>a-b),
        rows = [];
      let unbacked = 0;
      for (const y of stations) {
        const step = y-(rows.at(-1)?.y ?? base);
        if (rows.length && step < 0.014) continue;
        const attached = backed(y);
        unbacked = attached ? 0 : unbacked+step;
        if (unbacked > pitch+0.06 || bands.some(b=>b.kind==='riser' && y>=b.low-0.16 && y<=b.high+0.16)) break;
        let depth = attached ? ATRIUM_CLIMB_MOUNT : 0.49;
        for (const {low,high,lead,trail,depth:pipeDepth} of bands) {
          const projection = Math.min(clamp((y-(low-lead))/(lead-margin),0,1),clamp((high+trail-y)/(trail-margin),0,1));
          depth = Math.max(depth,ATRIUM_CLIMB_MOUNT+projection*(pipeDepth+ATRIUM_CLIMB_PANEL+0.14-ATRIUM_CLIMB_MOUNT));
        }
        const radius = r-depth;
        // Include the holds and the approach space in front of an overhang.
        if (!clear(angle,y,radius-0.91,r+0.08,half)) break;
        rows.push({ angle,y,radius,width,attached });
      }
      // End on a wall-mounted or slab-backed panel, clear of the pipe envelope.
      while (rows.length && (!rows.at(-1).attached || bands.some(({low,high})=>rows.at(-1).y>=low-0.28 && rows.at(-1).y<=high+0.21)))
        rows.pop();
      if (rows.length<5) continue;
      const top = rows.at(-1).y, reach = top-base,
        mountedLength = rows.reduce((length,row,i)=>row.attached && i ? length+row.y-rows[i-1].y : length,0),
        faceMounted = row => row.attached && r-row.radius <= ATRIUM_CLIMB_MOUNT+0.02,
        faceLength = rows.slice(1).reduce((length,row,i)=>length+
          (Number(faceMounted(row))+Number(faceMounted(rows[i])))*0.5*(row.y-rows[i].y),0),
        nearby = bands.filter(({low,high})=>low<top-0.28 && high>base && high<top-0.24),
        coverage = mountedLength/reach,
        pipeBonus = nearby.some(({kind})=>kind==='main') ? 2.35 : nearby.some(({kind})=>kind==='branch') ? 1.45 : 0;
      if (reach<2.1 || coverage<0.67) continue;
      const rank = reach+width*0.73+coverage*1.8+pipeBonus+faceLength*0.20;
      const fit = { pad,rows,base,top,width,bands:nearby };
      if (rank>score) {
        best = fit;
        score = rank;
      }
      if (nearby.length && faceLength >= 2*reach/3) localOverhangs.push({ fit, rank });
    }
  }
  // Keep the overhangs local when that profile can reach to within one storey of the taller fit.
  let selected = best, overhangScore = -Infinity;
  for (const { fit, rank } of localOverhangs) {
    if (fit.top < best.top-pitch || rank <= overhangScore) continue;
    selected = fit;
    overhangScore = rank;
  }
  atriumClimbs.set(model,selected);
  return selected;
}

// Cut only the ends of bed rows that touch the new belay pad.
function atriumClimbBeds(model, beds, axis) {
  const wall = planAtriumClimbing(model);
  if (!wall) return beds;
  const { angle, half, inner, outer } = wall.pad, c = Math.cos(axis), s = Math.sin(axis),
    footprint = [inner - 0.18, outer + 0.16].flatMap(r => [angle - half, angle, angle + half].map(a =>
      [r * Math.cos(a - axis), r * Math.sin(a - axis)])),
    along = footprint.map(p => p[0]), across = footprint.map(p => p[1]),
    lo = Math.min(...along), hi = Math.max(...along), near = Math.min(...across), far = Math.max(...across);
  return beds.flatMap(b => {
    const x = c * b.x + s * b.z, z = -s * b.x + c * b.z;
    if (z + b.width / 2 <= near || z - b.width / 2 >= far || x + b.depth / 2 <= lo || x - b.depth / 2 >= hi)
      return [b];
    return [[-b.depth / 2, lo - x], [hi - x, b.depth / 2]].filter(([a, b]) => b - a >= 0.55)
      .map(([a, end]) => ({ ...b, x: b.x + (a + end) / 2 * c, z: b.z + (a + end) / 2 * s, depth: end - a }));
  });
}

function drawAtriumClimbingMat(mesh, model, pad) {
  const {angle,half,inner,outer} = pad, start = angle-half, end = angle+half,
    floor = dockWalkLevel(buildStorey(model,0)), bottom = floor-ATRIUM_WALK_FINISH_DEPTH-.01,
    top = floor+ATRIUM_CLIMB_MAT_DEPTH, casing = rgb('#364a4c'), welt = rgb('#344b4b'),
    panels = ['#5d7776','#657f7a','#587271'].map(rgb),
    // Fit the tapered entry inside the established dry pad footprint.
    profile = [[inner,floor+.008],[inner+.07,floor+.033],[inner+1.05,top-.02],
      [inner+1.14,top],[outer-.048,top],[outer-.013,top-.015],[outer,top-.048]],
    point = (q,a) => mesh.ringPoint(q[0],a,q[1]), base = ([r])=>[r,bottom],
    first = profile[0], last = profile.at(-1), count = clamp(Math.round(2*half*(inner+outer)/3.2),3,6);
  mesh.mark('Climbing_Atrium_Belay_Deck_Surface','Deep stitched climbing mats with a tapered entry');
  for (let j=0;j<count;j++) {
    const a = start+2*half*j/count, b = start+2*half*(j+1)/count, cuts = coreBoundaryAngles(null,a,b);
    for (let i=1;i<cuts.length;i++) {
      const lo=cuts[i-1], hi=cuts[i];
      for (let k=1;k<profile.length;k++) {
        const p=profile[k-1], q=profile[k];
        mesh.quad(point(p,lo),point(p,hi),point(q,hi),point(q,lo),panels[j%panels.length]);
      }
      mesh.quad(point(base(first),lo),point(base(first),hi),point(first,hi),point(first,lo),casing);
      mesh.quad(point(base(last),hi),point(base(last),lo),point(last,lo),point(last,hi),casing);
      mesh.quad(point(base(last),lo),point(base(last),hi),point(base(first),hi),point(base(first),lo),casing);
    }
  }
  for (const a of [start,end]) for (let k=1;k<profile.length;k++) {
    const p=profile[k-1], q=profile[k], side=[point(base(p),a),point(p,a),point(q,a),point(base(q),a)];
    mesh.quad(...(a===start ? side : side.reverse()),casing);
  }
  for (let j=1;j<count;j++) for (let k=1;k<profile.length;k++) {
    const a = start+2*half*j/count, stitch = ([r,y])=>point([r,y+.003],a);
    mesh.textureLine(stitch(profile[k-1]),stitch(profile[k]),welt);
  }
}

// Fit short wall brackets and deeper side frames around independently mounted services.
function drawAtriumClimbing(mesh, model, cutY) {
  const wall = planAtriumClimbing(model);
  if (!wall) return;
  const { pad,top,rows,bands:services } = wall, { mark, quad, tri, ringPoint, box } = mesh,
    visible = rows.filter(q => q.y <= cutY), steel = rgb('#4f6763'),
    panels = ['#8a9e91', '#aab0a0', '#879b9d', '#a58d78', '#788f8a', '#9ba899'].map(rgb),
    point = (q, u, offset = 0) => ringPoint(q.radius + offset - 0.03 * (1 - Math.abs(u)), q.angle + u * q.width / (2 * q.radius), q.y),
    bands = [-1, -0.44, 0, 0.48, 1], anchorColor = rgb('#b39a68'),
    rng = random(model.seed ^ 0x66a21cf);
  if (visible.length < 2) return;
  if (visible.length < rows.length && cutY - visible.at(-1).y > 0.015) {
    const a = visible.at(-1), b = rows[visible.length], t = (cutY - a.y) / (b.y - a.y);
    visible.push({ ...a, y:cutY, radius:a.radius+(b.radius-a.radius)*t, attached:false });
  }
  drawAtriumClimbingMat(mesh,model,pad);
  mark('Climbing_Atrium_Wall','Wall-mounted climbing panels with local overhangs at the service pipework');
  for (let i = 1; i < visible.length; i++) {
    const a = visible[i - 1], b = visible[i];
    for (let j = 0; j < bands.length - 1; j++) {
      const u = bands[j], v = bands[j + 1], p = point(a, u), q = point(a, v), r = point(b, v), s = point(b, u),
        tone = (Math.floor((a.y-wall.base)/1.22)+3*j)%panels.length;
      tri(p, q, s, panels[tone]);
      tri(q, r, s, panels[tone]);
      quad(point(a,u,ATRIUM_CLIMB_PANEL),point(b,u,ATRIUM_CLIMB_PANEL),point(b,v,ATRIUM_CLIMB_PANEL),point(a,v,ATRIUM_CLIMB_PANEL), panels[0]);
    }
    for (const side of [-1, 1]) {
      const corners = [point(a, side), point(a,side,ATRIUM_CLIMB_PANEL),point(b,side,ATRIUM_CLIMB_PANEL), point(b, side)];
      quad(...(side > 0 ? corners : corners.reverse()), panels[2]);
    }
  }
  for (const [q, end] of [[visible[0], false], [visible.at(-1), true]]) for (let j = 1; j < bands.length; j++) {
    const u = bands[j - 1], v = bands[j], corners = [point(q, u), point(q, v), point(q,v,ATRIUM_CLIMB_PANEL),point(q,u,ATRIUM_CLIMB_PANEL)];
    quad(...(end ? corners : corners.reverse()), panels[2]);
  }
  mark('Climbing_Atrium_Back_Frame','Wall plates and side rails tied to the ring independently of the pipes');
  const clear = atriumClimbClearance(model), r = model.r,
    levels = model.layers.slice(1).map((_,f)=>buildStorey(model,f+1).base-0.12),
    clearOfServices = y => services.every(({low,high})=>y<low-0.14 || y>high+0.14);
  let lastFix = -Infinity;
  for (let i=1;i<visible.length;i++) {
    const a = visible[i-1], b = visible[i], rail = ATRIUM_CLIMB_PANEL+0.029,
      structuralEdge = levels.find(y=>y>=a.y && y<b.y),
      fix = b.attached && clearOfServices(b.y) && b.y-lastFix>0.91;
    if (Math.floor((a.y-wall.base)/1.22) !== Math.floor((b.y-wall.base)/1.22))
      drawAssemblyMember(mesh,point(b,-0.86,rail),point(b,0.86,rail),0.052,steel);
    for (const side of [-0.86,0.86])
      drawAssemblyMember(mesh,point(a,side,rail),point(b,side,rail),0.061,steel);
    if (!fix && structuralEdge===undefined) continue;
    const y = fix ? b.y : structuralEdge, t = (y-a.y)/(b.y-a.y),
      support = { ...b,y,radius:a.radius+(b.radius-a.radius)*t };
    if (!clearOfServices(y)) continue;
    for (const side of [-0.86,0.86]) {
      const [x,,z] = point(support,side,rail), angle = Math.atan2(z,x),
        tail = ringPoint(r+0.016,angle,y-0.028), nose = [x,y-0.028,z];
      if (!clear(angle,y,Math.hypot(x,z),r+0.08,0.20/r)) continue;
      drawAssemblyMember(mesh,tail,nose,0.079,steel);
      if (y>wall.base+0.17) {
        drawAssemblyMember(mesh,ringPoint(r+0.019,angle,y-0.16),tail,0.14,steel,0.032,angle);
        if (Math.hypot(x,z)<r-0.64 && clearOfServices(y-0.22) && b.attached)
          drawAssemblyMember(mesh,ringPoint(r+0.016,angle,y-0.20),nose,0.053,steel);
      }
    }
    if (fix) lastFix = y;
  }
  mark('Climbing_Atrium_Holds', 'Five coloured lines and larger volumes');
  let lastHold = wall.base;
  for (let i = 2; i < visible.length; i++) {
    const q = visible[i];
    if (q.y > cutY - 0.20) break;
    if (q.y-lastHold < 0.30) continue;
    lastHold = q.y;
    for (let j = 0; j < 5; j++) {
      const u = (j - 2) * 0.35 + (rng() - .5) * .21, [x, y, z] = point(q, u, -.048),
        size = 0.08 + rng() * 0.13 + Number((i + j * 3) % 19 === 0) * .095;
      box(x, y - size * .43, z, size, size * .86, size * .74, q.angle + 0.3 * rng(), CLIMB_ROUTE_COLORS[(j + Math.floor(i / 9)) % 5]);
    }
  }
  if (cutY >= top) {
    mark('Climbing_Atrium_Top_Anchors', 'Top-rope anchors at the end of each lane');
    const q = rows.at(-2);
    for (const side of [-.69, 0, .69]) {
      const p = point(q, side, -.10);
      drawAssemblyMember(mesh, point(q, side, .16), p, .095, steel);
      drawAtriumServiceTube(mesh, [p, [p[0], p[1] - .13, p[2]]], .145, anchorColor);
    }
  }
}
