'use strict';

// Both outlines run counter-clockwise. Each wall is lofted independently so the
// wall around a bore or a glazing rebate remains a single closed solid.
function printAtriumSleeve(outer, inner, { bottom = true, top = true, exteriorSides } = {}) {
  const triangles = [];
  const quad = (a, b, c, d) => triangles.push([a, b, c], [a, c, d]);
  const ring = ([z, points]) => points.map(([x, y]) => [x, y, z]);
  const walls = (profiles, reverse, sides) => {
    for (let i = 1; i < profiles.length; i++) {
      const a = ring(profiles[i - 1]), b = ring(profiles[i]);
      for (let j = 0; j < a.length; j++) {
        if (sides && !sides.includes(j)) continue;
        const k = (j + 1) % a.length;
        if (reverse) quad(a[k], a[j], b[j], b[k]);
        else quad(a[j], a[k], b[k], b[j]);
      }
    }
  };
  walls(outer, false, exteriorSides);
  walls(inner, true);
  for (const i of [0, -1]) {
    if (i === 0 ? !bottom : !top) continue;
    const a = ring(outer.at(i)), b = ring(inner.at(i));
    for (let j = 0; j < a.length; j++) {
      const k = (j + 1) % a.length;
      if (i === 0) quad(a[k], a[j], b[j], b[k]);
      else quad(a[j], a[k], b[k], b[j]);
    }
  }
  return triangles;
}

function printAtriumCircle(radius, stations, profile = (_, r) => r) {
  return Array.from({ length: stations }, (_, i) => {
    const angle = i * TAU / stations, r = profile(angle, radius);
    return [r * Math.cos(angle), r * Math.sin(angle)];
  });
}

// Join clipped slab patches along shared edges, including the steps where the
// basin seats meet the deck. Match the edge subdivisions on both patches.
function printAtriumSlabFaces(polygons, bottom) {
  const key = ([x,y]) => `${x}/${y}`;
  const area = points => points.reduce((sum,[x,y],i)=>{
    const [u,v]=points[(i+1)%points.length];
    return sum+x*v-u*y;
  },0);
  const patches = polygons.map(({polygon,top})=>{
    const snapped=polygon.map(([x,,y])=>[printSectionSnap(x),printSectionSnap(y)]),
      points=snapped.filter((p,i)=>key(p)!==key(snapped[(i+snapped.length-1)%snapped.length]));
    return {points,top};
  }).filter(({points})=>points.length>=3 && Math.abs(area(points))>1e-7)
    .map(({points,top})=>({points:area(points)>0 ? points : points.reverse(),top}));
  const all = [...new Map(patches.flatMap(({points})=>points.map(q=>[key(q),q]))).values()],
    sides = new Map(), walls = [], triangles = [], at = ([x,y],z) => [x,y,z],
    heights = [bottom,...new Set(patches.map(({top})=>top))].sort((a,b)=>a-b);
  for (const {points,top} of patches) {
    const centre = points.reduce(([x,y],[u,v])=>[x+u/points.length,y+v/points.length],[0,0]),
      cap = points.flatMap((a,i)=>{
        const b=points[(i+1)%points.length], dx=b[0]-a[0],dy=b[1]-a[1],span=Math.hypot(dx,dy);
        const divisions=all.flatMap(p=>{
          const x=p[0]-a[0], y=p[1]-a[1], t=(x*dx+y*dy)/span;
          return t>.00015 && t<span-.00015 && Math.abs(x*dy-y*dx)<.00013*span ? [{p,t}] : [];
        }).sort((u,v)=>u.t-v.t);
        return [a,...divisions.map(({p})=>p)];
      });
    for (const [i,a] of cap.entries()) {
      const b=cap[(i+1)%cap.length];
      triangles.push([at(a,top),at(b,top),at(centre,top)],[at(b,bottom),at(a,bottom),at(centre,bottom)]);
      const pair=[key(a),key(b)].sort().join('|');
      const other=sides.get(pair);
      if (other) {
        if (other.top<top) walls.push({a,b,low:other.top,high:top});
        if (other.top>top) walls.push({a:other.a,b:other.b,low:top,high:other.top});
        sides.delete(pair);
      } else sides.set(pair,{a,b,top});
    }
  }
  for (const {a,b,top} of sides.values()) walls.push({a,b,low:bottom,high:top});
  for (const {a,b,low,high} of walls) for (let i=1;i<heights.length;i++) {
    const z0=heights[i-1], z1=heights[i];
    if (z0<low || z1>high) continue;
    triangles.push([at(a,z0),at(b,z0),at(b,z1)],[at(a,z0),at(b,z1),at(a,z1)]);
  }
  return triangles;
}

function printAtriumBasinSeat(ctx) {
  return ctx.filamentKit && ctx.denominator===200 && ctx.limit===PRINT_LIMIT ? .60 : 0;
}

function printAtriumBasinSpecs(ctx) {
  const {model,assignments,mm}=ctx, {pool,cells}=atriumFilterLayout(model,atriumMaterialSettings(assignments).pool),
    basins=cells.map(({frame,length,width,seating,satellite},i)=>({frame,length,width,shape:3.45,
      lip:(seating ? .21 : .41)+(2-(satellite ? 2 : i%3))*.021+.16,label:`Filtration basin ${i+1}`}));
  if (pool) basins.push({frame:pool.frame,length:pool.length,width:pool.breadth,shape:3.7,lip:.63,label:'Bathing basin'});
  return basins.map(({frame,length,width,shape,lip,label})=>({frame,length,width,lip,label,
    profile:(l,w)=>atriumOval(frame,l,w,shape,ATRIUM_POOL_SIDES).map(([x,y])=>[mm(x),-mm(y)]).reverse()}));
}

function printAtriumGroundFloor(ctx, mast) {
  const { model, mm, minWall, clearance, limit, add }=ctx, plan=model.sitePlan,
    {top,bottom}=printFloorBounds(ctx,0), radius=mm(model.r)-clearance/2,
    outline=coreOutline(model), rim=coreBoundaryAngles(outline,0,TAU).slice(0,-1).map(angle=>{
      const [x,y]=printPolar(mm(coreBoundaryRadius(model,radius/mm(1),angle)),angle);
      return [x,0,y];
    }), {min,max}=printBounds([rim]), grid=Math.ceil(Math.max(max[0]-min[0],max[2]-min[2])/(limit-4)),
    wet=plan?.canalAtrium ? siteWaterStudy(plan.terrain,plan.surface,1).faces : [],
    canal=wet.map(({polygon})=>siteDistrictRegion(polygon.map(point=>printPlacedPoint(plan,mm,point).slice(0,2))))
      .filter(region=>region && region.minX<max[0] && region.maxX>min[0] && region.minZ<max[2] && region.maxZ>min[2])
      .map(region=>region.planes),
    mastOpening=siteDistrictRegion(printAtriumCircle(mast.shaft+clearance/2,36)).planes,
    seat=printAtriumBasinSeat(ctx),
    seats=seat ? printAtriumBasinSpecs(ctx).map(({frame,profile,length,width})=>{
      const [a,b]=frame(0,0),[c,d]=frame(1,0), angle=Math.atan2(b-d,c-a),
        boundary=profile(length,width);
      return Array.from({length:8},(_,i)=>{
        const theta=angle+i*TAU/8, x=Math.cos(theta), z=Math.sin(theta),
          level=Math.max(...boundary.map(([p,q])=>x*p+z*q))+clearance/2;
        return {x,y:0,z,level};
      });
    }) : [],
    station=(axis,i)=>min[axis]+(max[axis]-min[axis])*i/grid;
  for (let y=0;y<grid;y++) for (let x=0;x<grid;x++) {
    const tile=siteDistrictRegion([[station(0,x),station(2,y)],[station(0,x+1),station(2,y)],
      [station(0,x+1),station(2,y+1)],[station(0,x),station(2,y+1)]]).planes,
      dry=outsideDrawingRegions(trimDrawingFace(rim,tile),[...canal,mastOpening]),
      surfaces=dry.flatMap(polygon=>[
        ...outsideDrawingRegions(polygon,seats).map(shape=>({polygon:shape,top})),
        ...seats.map(planes=>({polygon:trimDrawingFace(polygon,planes),top:top-seat}))
      ]),
      triangles=printAtriumSlabFaces(surfaces,bottom);
    if (triangles.length) add(`atrium-floor-${y+1}-${x+1}`,'Atrium floor',`Atrium floor tile ${y+1}.${x+1}`,triangles,
      { material:'wood', notes:['Print with the whole floor plane flat against the bed.',
        ...(seat ? ['Dry-fit the basins in their matching recessed footprints.'] : []),
        'Align the outer arc to the core floor. Line up the central mast seat and the open canal edges.'] });
  }
  if (!plan?.groundCanalBridge) return;
  const c=Math.cos(plan.angle), s=Math.sin(plan.angle), [e,n]=plan.position,
    place=([x,y])=>[e+x*c-y*s,n+x*s+y*c], width=mm(model.greenhouse.width), height=1.3*minWall;
  for (const [i,route] of (model.greenhouse.approaches ?? []).entries()) {
    const [a,b]=route.map(place), dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
    if (length<.04) continue;
    const line=siteLine(a,Math.atan2(dz,dx)), origin=printPlacedPoint(plan,mm,[a[0],plan.floor,a[1]]),
      tip=printPlacedPoint(plan,mm,[b[0],plan.floor,b[1]]), [ux,uy]=unit(sub(tip,origin));
    for (const [j,[from,to]] of plan.water.spans(line,0,length).entries()) {
      const start=mm(Math.max(0,from-.25)), end=mm(Math.min(length,to+.25));
      if (end-start<minWall) continue;
      add(`atrium-floor-crossing-${i+1}-${j+1}`,'Atrium floor',`Atrium canal footbridge ${i+1}.${j+1}`,
        printBox(0,-width/2,0,end-start,width/2,height),
        { assembly:([x,y,z])=>[origin[0]+ux*(start+x)-uy*y,origin[1]+uy*(start+x)+ux*y,top+z],
          material:'wood', notes:['Set the short footbridge over its matching span of the open canal.'] });
    }
  }
}

function printAtriumPools(ctx) {
  const {mm,minWall,add}=ctx, {top:deck}=printFloorBounds(ctx,0), seat=printAtriumBasinSeat(ctx), top=deck-seat;
  for (const [i,{frame,length,width,profile,lip,label}] of printAtriumBasinSpecs(ctx).entries()) {
    const outer=profile(length,width), height=Math.max(mm(lip),2*minWall), high=deck+height,
      recess=mm(Math.min(length,width))>2*minWall+.60,
      at=([x,y],z)=>[x,y,z], triangles=recess ? [] : printExtrude(outer,top,high);
    if (recess) {
      const inner=profile(length-2*minWall/mm(1),width-2*minWall/mm(1)), floor=top+minWall,
        [x,y]=frame(0,0), centre=[mm(x),-mm(y)];
      triangles.push(...printAtriumSleeve([[top,outer],[high,outer]],[[floor,inner],[high,inner]],{bottom:false}));
      for (let j=0;j<outer.length;j++) {
        const k=(j+1)%outer.length;
        triangles.push([at(centre,top),at(outer[k],top),at(outer[j],top)],
          [at(centre,floor),at(inner[j],floor),at(inner[k],floor)]);
      }
    }
    add(`atrium-pool-${i+1}`,'Atrium floor',label,triangles,
      { material:'wood', notes:[recess ? 'Print flat with the basin recess up.' : 'Print on the flat basin underside.',
        seat ? 'Seat it in the matching 0.60 mm-deep footprint in the atrium floor.' : 'Seat it on the atrium floor in its indexed position.'] });
  }
}

function printMastTrussProfiles({ start, end, shaft, bore, minWall, stations }) {
  const transition = minWall, run = end - start - 2 * transition;
  if (run < 4 * minWall) return [];
  const bays = Math.max(1, Math.round(run / (1.65 * shaft))), samples = 8,
    relief = Math.min(minWall * .94, (shaft - bore - minWall) / 2),
    pitch = TAU / 6, score = distance => clamp(1 - distance / .20, 0, 1),
    round = printAtriumCircle(shaft, stations);
  const panels = Array.from({ length: bays * samples + 1 }, (_, i) => {
    const z = start + transition + run * i / (bays * samples), t = (i % samples) / samples,
      ring = printAtriumCircle(shaft, stations, theta => {
        const u = mod(theta / pitch + 1e-8, 1),
          chord = score(Math.min(u, 1 - u)), brace = Math.max(score(Math.abs(u - t)), score(Math.abs(u - (1 - t)))),
          tie = i % samples === 0 ? .84 : 0;
        return shaft - relief * (1 - Math.max(chord, brace, tie));
      });
    return [z, ring];
  });
  return [[start, round], ...panels, [end, round]];
}

// Key the stacked tower to its foundation and keep its bore open. Slide each
// deck or collar onto the appropriate section before adding the section above.
function printAtriumMast(ctx, ride) {
  const { mm, model, detail, minWall, clearance, limit, add, warnings, instructions } = ctx,
    height = mm(ride.height), nominal = mm(ride.towerRadius), shaft = Math.max(nominal, 4.8),
    stations = detail === 'assembly' ? 72 : 36, relief = detail === 'structure' ? 0.32 : 0,
    bore = Math.max(0.88, shaft - 3.88),
    spigot = shaft - minWall - relief - clearance,
    keyDepth = minWall * 0.34,
    baseDatum = typeof printBaseDatum === 'function' ? printBaseDatum(ctx) : -minWall * 5,
    well = Math.max(mm(ride.towerRadius + 1.8), minWall * 4) - clearance / 2,
    insertion = 5.4, firstInsertion = Math.min(insertion, -baseDatum - clearance),
    profile = (r, mode = 'round') => printAtriumCircle(r, stations, (angle, radius) => {
      if (mode === 'square') return radius / Math.max(Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle)));
      if (mode === 'key' && Math.cos(angle) > 0) return Math.min(radius, (radius - keyDepth) / Math.cos(angle));
      if (mode === 'shaft') return radius - relief * (1 - Math.cos(6 * angle)) / 2;
      return radius;
    }),
    roof = Math.max(mm(ride.roofPitch?.ridgeGlazingY ?? ride.roofLevel) + minWall + 1,
      mm(ride.roofPitch?.canopyRidgeY ?? ride.roofLevel)),
    lattice = ctx.filamentKit && detail === 'assembly' && shaft >= 6.5 * minWall && height - roof >= 16 * minWall,
    lowerHeight = lattice ? roof : height,
    cuts = Math.ceil(lowerHeight / Math.min(limit - insertion - 2, 24 * shaft)),
    socket = spigot + clearance, lowerGroup = lattice ? 'Atrium' : 'Mast',
    lowerOptions = lattice ? { keepWhole: true, material: 'wood' } : {},
    receiverShape = (radius, exposed) => profile(radius, exposed ? 'round' : 'key');
  if (shaft > nominal + 0.1) warnings.push('The sensor mast has been widened to preserve the bore and keyed sockets at this scale.');
  if (!(firstInsertion > minWall) || well < socket + minWall - 0.01)
    throw Error('The central mast receiver needs more print clearance at this scale.');
  const socketFloor = -firstInsertion - clearance,
    mouth = [0, profile(socket, 'key')],
    receiver = socketFloor - baseDatum >= minWall
      ? [[baseDatum, profile(bore)], [socketFloor, profile(bore)], [socketFloor, profile(socket, 'key')], mouth]
      : [[baseDatum, profile(socket, 'key')], mouth],
    floorSeat = ctx.filamentKit && detail === 'assembly' && model.greenhouse ? printFloorBounds(ctx,0).bottom : 0,
    baseRing = profile(well,'square'),
    baseProfiles = floorSeat < 0 ? [[baseDatum,baseRing],[floorSeat,baseRing],
      [floorSeat,profile(shaft)],[0,profile(shaft)]] : [[baseDatum,baseRing],[0,baseRing]];
  add('mast-foundation-key', lowerGroup, 'Central mast foundation receiver', printAtriumSleeve(
    baseProfiles, receiver
  ), { ...lowerOptions, notes: [floorSeat < 0
    ? 'Seat the square receiver under the atrium floor. Its round neck fits through the circular opening.'
    : 'Place in the square base opening. The horizontal face is at atrium ground datum.',
    'The larger opening faces up. Align the flat of the mast foot with the flat in the socket.'] });
  for (let i = 0; i < cuts; i++) {
    const start = lowerHeight * i / cuts, end = lowerHeight * (i + 1) / cuts,
      label = String(i + 1).padStart(2, '0'),
      foot = i ? insertion : firstInsertion,
      shoulder = shaft - spigot + 0.12,
      bracing = detail === 'assembly' && !lattice ? printMastTrussProfiles({ shaft, bore, minWall, stations,
        start: Math.max(start + shoulder + keyDepth, mm(ride.roofLevel)) + minWall,
        end: end - (i < cuts - 1 ? insertion + clearance : 0) - minWall }) : [],
      outer = [[start - foot, profile(spigot, 'key')], [start, profile(spigot, 'key')],
        [start + shoulder + keyDepth, profile(shaft, 'shaft')], ...bracing, [end, profile(shaft, 'shaft')]],
      inner = [[start - foot, profile(bore)]];
    if (i < cuts - 1 || lattice) {
      const mouth = receiverShape(socket, lattice && i === cuts - 1);
      inner.push([end - insertion - clearance, profile(bore)], [end - insertion - clearance, mouth], [end, mouth]);
    }
    else inner.push([end, profile(bore)]);
    add(`mast-section-${label}`, lowerGroup, `${lattice ? 'Internal wood mast' : 'Sensor mast'} section ${i + 1} of ${cuts}`, printAtriumSleeve(outer, inner),
      { ...lowerOptions, notes: ['Print upright with a 6–8 mm brim. The bore remains open through the stack.',
        ...(bracing.length ? ['The exposed upper shaft carries raised X-bracing on a continuous printable sleeve.'] : []),
        'Fit the lower flat-sided key into its receiver. Work from the base up and clear brim residue before assembly.'] });
  }
  if (lattice) printUpperMast(ctx, roof, height, shaft, bore, spigot, socket, insertion);
  instructions.push('Dry-fit the mast sections in numerical order. Fit the boarding deck and swing crown onto their own sections before joining the sections above them.');
  return { shaft, profile, stations };
}

// Use a fixed ride pose to show the swings' place within the atrium at model scale.
function printAtriumSwings(ctx, ride, mast) {
  const { mm, minWall, clearance, add, instructions, limit } = ctx, pose = swingPose(ride, 0),
    count = Math.min(8, pose.gondolas), armRadius = Math.max(mast.shaft + 4 * minWall, mm(pose.attach)),
    seatRadius = Math.max(armRadius + 3 * minWall, mm(pose.rad)),
    drop = Math.max(3 * minWall, mm(pose.crown - pose.seatY)),
    base = mm(pose.crown), thickness = Math.max(1.6 * minWall, mm(0.35)),
    inner = mast.shaft + clearance, root = inner + Math.max(1.7 * minWall, mm(0.45)),
    grip = Math.max(1.35 * minWall, mm(0.42)),
    shoulder = Math.min(armRadius - minWall, root + Math.max(2 * minWall, mm(0.65))),
    pitch = TAU / count, arc = Math.min(pitch * 0.20, grip / armRadius * 0.68),
    shape = Array.from({ length: count }, (_, i) => {
      const a = i * pitch;
      return [[a - pitch / 2, root], [a - arc * 1.7, root], [a - arc * 1.10, shoulder],
        [a - arc, armRadius + grip * 0.5], [a + arc, armRadius + grip * 0.5], [a + arc * 1.7, root]];
    }).flat(),
    at = (radius, angle) => [radius * Math.cos(angle), radius * Math.sin(angle)],
    crown = shape.map(([angle, r]) => at(r, angle)), opening = shape.map(([angle]) => at(inner, angle));
  if ((armRadius + grip) * 2 > limit) {
    ctx.warnings.push('The swing crown is omitted because its one-piece span exceeds the build plate at this scale.');
    return;
  }
  add('swing-crown', 'Swings', 'Schematic swing crown with ' + count + ' arms', printAtriumSleeve(
    [[base, crown], [base + thickness, crown]], [[base, opening], [base + thickness, opening]]
  ), { notes: ['Print the crown flat. Slide over the upper mast and fix at the display height after checking fit.',
    `Set the underside ${base.toFixed(1)} mm above the atrium ground datum.`] });
  const spar = Math.max(1.5 * minWall, mm(0.31)), seatWidth = Math.max(2 * minWall, mm(SWING_SEAT_WIDTH)),
    seatDepth = Math.max(2 * minWall, mm(SWING_SEAT_DEPTH)),
    notch = Math.min(seatWidth * 0.15, Math.max(mm(0.075), minWall * 0.4)),
    silhouette = [[armRadius - grip, 0], [armRadius + grip / 2, 0], [seatRadius + spar / 2, -drop + seatDepth],
      [seatRadius + seatWidth / 2, -drop + seatDepth], [seatRadius + seatWidth / 2, -drop],
      [seatRadius + notch, -drop], [seatRadius + notch, -drop + seatDepth * 0.28],
      [seatRadius - notch, -drop + seatDepth * 0.28], [seatRadius - notch, -drop],
      [seatRadius - seatWidth / 2, -drop], [seatRadius - seatWidth / 2, -drop + spar],
      [armRadius - grip, -spar]],
    chairs = printExtrude(silhouette, -spar / 2, spar / 2);
  for (let i = 0; i < count; i++) {
    const angle = i * pitch, c = Math.cos(angle), s = Math.sin(angle),
      label = String(i + 1).padStart(2, '0');
    add(`swing-seat-${label}`, 'Swings', `Simplified paired swing ${i + 1} of ${count}`, chairs,
      { assembly: ([r, y, t]) => [r * c + t * s, r * s - t * c, base + y],
        notes: ['Print flat on its side. Fix the saddle flush beneath one crown arm with a small amount of suitable adhesive.'] });
  }
  if (drop > 6 * grip) instructions.push('The paired swing seats represent a fixed ride pose. Assemble after the tall mast has been stood on its base.');
}

// End shoes sit on the floor ledges and a separate collar marks the mast-side bearing.
// Stepped laps align spans that need to be printed in pieces.
function printAtriumBridge(ctx, bridge, mast) {
  const { model, mm, limit, minWall, clearance, add, warnings } = ctx, r = mm(model.r),
    width = Math.max(mm(bridge.width), minWall * 2), offset = mm(bridge.offset), level = bridge.f + 1,
    near = Math.max(offset - width / 2, mast.shaft + clearance), far = offset + width / 2,
    top = mm(buildStorey(model, bridge.f).base), depth = Math.max(minWall * 1.8, mm(atriumBridgeDepth(model.r, bridge))),
    span = Math.sqrt(r * r - far * far) - clearance / 2,
    lip = Math.sqrt(r * r - near * near) - span + 2 * minWall,
    c = Math.cos(bridge.heading), s = Math.sin(bridge.heading),
    count = Math.ceil(2 * span / (limit - 2 * lip - 8)),
    pieces = count > 1 ? count + count % 2 : 1,
    splice = 1.8 * minWall, half = (depth - clearance) / 2;
  if (!Number.isFinite(span) || span < 3 * minWall || far - near < 1.35 * minWall) {
    warnings.push(`Level ${level} atrium bridge has too little clearance at this print scale.`);
    return;
  }
  for (let i = 0; i < pieces; i++) {
    const a = -span + i * 2 * span / pieces, b = -span + (i + 1) * 2 * span / pieces,
      left = i === 0 ? [[a - lip, 0], [a, 0], [a, -depth]] :
        [[a - splice, 0], [a - splice, -half], [a + splice, -half], [a + splice, -depth]],
      right = i === pieces - 1 ? [[b, -depth], [b, 0], [b + lip, 0], [b + lip, minWall]] :
        [[b + splice - clearance, -depth], [b + splice - clearance, -half - clearance],
          [b - splice - clearance, -half - clearance], [b - splice - clearance, minWall]],
      outline = [...left, ...right, [left[0][0], minWall]],
      id = `atrium-bridge-l${level}-${i + 1}`,
      flat=ctx.filamentKit, stock=printExtrude(outline,-far,-near),
      triangles=flat ? printTransform(stock,([along,y,across])=>[along,-across,y]) : stock,
      position=([along,y,across])=>[-c*across-s*along,s*across-c*along,top+y];
    add(id, 'Atrium', `Level ${level} atrium bridge · bay ${i + 1} of ${pieces}`, triangles,
      { assembly:flat ? ([along,across,y])=>position([along,y,-across]) : position,
        material:flat ? 'wood' : undefined,
        notes: [pieces > 1 ? 'Join the stepped laps on a flat surface before placing the bridge. Check the center support height.' :
          'The end shoes sit on the printed floor ledge.', flat ? 'Print with the deck horizontal.' : 'Print on its long edge as supplied.'] });
  }
  const support = Math.max(mast.shaft + 2 * minWall, near + 1.9 * minWall), seat = top - depth,
    bore = mast.shaft + clearance, skin = Math.min(support - bore, Math.max(minWall, mm(0.30))),
    ring = (radius) => printAtriumCircle(radius, mast.stations);
  add(`atrium-bridge-l${level}-collar`, 'Atrium', `Level ${level} bridge mast bearing`, printAtriumSleeve(
    [[seat - skin, ring(support)], [seat, ring(support)]], [[seat - skin, ring(bore)], [seat, ring(bore)]]
  ), { material:ctx.filamentKit ? 'wood' : undefined,
    notes: [`Slide onto the mast and set the top at ${seat.toFixed(1)} mm above the atrium ground datum.`,
    'Use the bridge itself to set the bearing height before fixing the collar.' ] });
}

function printAtriumStair(ctx, stair, index) {
  const { model, mm, minWall, clearance, add } = ctx,
    { start, end, direction } = atriumStairAngles(stair),
    high = mm(buildStorey(model, stair.f).base), low = mm(buildStorey(model, stair.f - 1).base),
    rise = (high - low) / stair.risers, depth = Math.max(minWall + rise, mm(.38)),
    inner = mm(model.r - stair.width - .06), rim = mm(model.r) - clearance / 2,
    outer = Math.min(rim, mm(model.r - .06)),
    along = [stair.top - direction * stair.half, ...Array.from({ length: stair.risers }, (_, i) =>
      start + (end - start) * i / (stair.risers - 1)), stair.bottom + direction * stair.half],
    treadTops = along.slice(0, -1).map((_, i) => high - i * rise),
    angles = direction < 0 ? along.slice().reverse() : along,
    tops = direction < 0 ? treadTops.reverse() : treadTops,
    guardHeight = mm(1.1),
    levels = printBuildingStations(low - depth, high + guardHeight, Infinity,
      tops.flatMap(z => [z - depth, z, z + guardHeight])),
    heading = (start + end) / 2, rotate = printBuildingRotate(-heading),
    edge = inner + minWall, outside = outer - minWall,
    radii = printBuildingStations(inner, rim, Infinity, [edge, outside, outer]),
    triangles = printBuildingCells(radii.length - 1, angles.length - 1, levels.length - 1,
      (i, j, k) => rotate([...printPolar(radii[i], angles[j]), levels[k]]), (i, j, k) => {
        const z = (levels[k] + levels[k + 1]) / 2, r = (radii[i] + radii[i + 1]) / 2,
          landing = j === 0 || j === tops.length - 1,
          guard = r < edge || !landing && r > outside && outside - edge > minWall;
        return (r < outer || landing) && z > tops[j] - depth && z < tops[j] + (guard ? guardHeight : 0);
      }, true);
  add(`atrium-stair-l${stair.f + 1}-${index + 1}`, 'Atrium stairs',
    `Levels ${stair.f}–${stair.f + 1} · ${stair.canal ? 'canal-side' : 'curved'} atrium stair`, triangles,
    { assembly: printBuildingRotate(heading), material:ctx.filamentKit ? 'wood' : undefined,
      notes: ['Check support under the flight in your slicer. Seat the landings against the edges of the two numbered floors.'] });
}

function printAtriumGuards(ctx) {
  const { model, mm, minWall, limit, add } = ctx, radius = mm(model.r),
    inset = minWall / (2 * radius);
  for (let f = 1; f < model.layers.length; f++) {
    const base = mm(buildStorey(model, f).base);
    for (const [i, [a, b]] of atriumGuardSpans(model, f).entries()) {
      const start = a + inset, end = b - inset, run = (end - start) * radius;
      if (run < 2 * minWall) continue;
      const pieces = Math.ceil(run / (limit - 4 * minWall));
      for (let j = 0; j < pieces; j++) {
        const low = start + (end - start) * j / pieces, high = start + (end - start) * (j + 1) / pieces,
          angles = printBuildingStations(low, high, Math.min(.065, 5 / radius)),
          rim = (r, points) => points.map(angle => printPolar(mm(coreBoundaryRadius(model, r / mm(1), angle)), angle)),
          outline = [...rim(radius, angles), ...rim(radius + minWall, angles.slice().reverse())];
        add(`atrium-guard-l${f + 1}-${i + 1}-${j + 1}`, 'Atrium guards', `Level ${f + 1} · atrium edge guard ${i + 1}.${j + 1}`,
          printExtrude(outline, base, base + mm(1.1)), { material:ctx.filamentKit ? 'wood' : undefined,
            notes: ['Print on its flat lower edge. Register the curved guard to the matching gallery edge.'] });
      }
    }
  }
}

function printAtriumFrameBay({ outerAt, opening, pocket, frame, minWall, lean, run, foot, flare }) {
  // Exterior ridges meet the neighboring bays. Leave those shared faces out of
  // the shell while measuring the glazing rebate perpendicular to this facet.
  const shift = (ring, z) => ring.map(([u, v]) => [u, v + z * lean / run]),
    outer = outerAt(0), triangles = printAtriumSleeve(
      [[0, outer], [frame, outerAt(frame)]],
      [[0, opening], [minWall, shift(opening, minWall)], [minWall, shift(pocket, minWall)], [frame, shift(pocket, frame)]],
      { bottom: false, exteriorSides: [0, 2] }),
    [a, b, c, d] = outer.map(([u, v]) => [u, v, 0]),
    [p, q, r, s] = opening.map(([u, v]) => [u, v, 0]),
    footRight = [c[0] - foot * flare, c[1] - foot, -foot * lean * run],
    footLeft = [-footRight[0], footRight[1], footRight[2]];
  // A continuous horizontal eave strip gives the pitched frame a flat bed edge.
  for (const [first, ...rest] of [[b, a, p, q], [r, footRight, b, q], [d, c, footRight, footLeft],
    [footLeft, footRight, r, s], [s, p, a, footLeft]]) {
    for (let i = 1; i < rest.length; i++) triangles.push([first, rest[i - 1], rest[i]]);
  }
  return triangles;
}

function printAtriumRoofPaneSection(shape, place, thicknessStart, thicknessEnd, clearance, section) {
  let polygon = shape.map(([u, v]) => [u, 0, v]);
  // Cut to the surviving side at both faces of the sloped 1 mm acrylic. Its
  // thickness projects sideways across the building's vertical section plane.
  for (const z of [thicknessStart, thicknessEnd]) {
    const signed = (u, v) => section.project(place([u, v, z]))[2], level = signed(0, 0),
      x = level - signed(1, 0), direction = level - signed(0, 1);
    polygon = clipDrawingPolygon(polygon, { x, y: 0, z: direction, level: level - clearance / 2 });
  }
  return polygon.map(([u, , v]) => [u, v]);
}

function printAtriumCanopy(ctx, ride, mast) {
  const { model, mm, limit, minWall, clearance, add, warnings, instructions, inserts } = ctx,
    metal = ctx.filamentKit ? { material: 'silver-silk', keepPrintOrientation: true } : {},
    pitch = ride.roofPitch, innerRadius = mm(ride.platformRadius), openingRadius = mm(model.r),
    outerRadius = openingRadius + minWall * 1.8, acrylic = 1.0, frame = minWall + acrylic,
    inner = mast.shaft + clearance;
  if (!pitch || outerRadius - innerRadius < 10 || innerRadius - inner < minWall * 3) {
    warnings.push('The atrium roof opening is too small to seat a removable clear insert at this scale.');
    return;
  }
  // Straight glazed facets rest on the mast deck lip and overlap the outer
  // roof plate. Every insert lies in its own flat cutting plane.
  const sectorCount = Math.max(12, Math.ceil(TAU * outerRadius / (limit - 8))),
    halfAngle = Math.PI / sectorCount, chord = Math.cos(halfAngle),
    outerChord = Math.max(outerRadius * chord, openingRadius + minWall),
    innerChord = innerRadius * chord, ridge = mm(pitch.ridgeGlazingY ?? pitch.canopyRidgeY ?? (pitch.eaveY + pitch.rise)),
    eave = mm(model.roofPlan.y) + clearance / 2, rise = Math.max(0.2, ridge - eave),
    dx = outerChord - innerChord, distance = Math.hypot(dx, rise), lean = rise / distance, run = dx / distance,
    radialCount = Math.ceil(distance / (limit - 5)),
    halfInner = innerChord * Math.tan(halfAngle), halfOuter = outerChord * Math.tan(halfAngle),
    flare = (halfOuter - halfInner) / distance,
    ring = (radius) => printAtriumCircle(radius, mast.stations),
    deckRadius = innerChord - clearance, lipRadius = innerRadius + minWall * 1.8,
    deckTop = Math.max(ridge + frame, mm(pitch.canopyRidgeY ?? ride.roofLevel)),
    deckBottom = ridge - minWall * 1.1 - (lipRadius - deckRadius) - 0.10;
  if (halfInner < minWall * 2.6) {
    warnings.push('The roof facets are too narrow for a durable glazing pocket at this scale.');
    return;
  }
  add('atrium-boarding-deck', 'Atrium', 'Mast boarding deck and roof bearing', printAtriumSleeve(
    [[deckBottom, ring(deckRadius)], [ridge - minWall * 1.1, ring(lipRadius)], [ridge - 0.04, ring(lipRadius)],
      [ridge - 0.04, ring(deckRadius)], [deckTop, ring(deckRadius)]],
    [[deckBottom, ring(inner)], [deckTop, ring(inner)]]
  ), { ...metal, notes: ['The outer lip carries the inner end of the glazing frames.',
    `Dry-fit its bearing ledge at ${ridge.toFixed(1)} mm above the atrium ground before attaching the roof panels.`] });
  const frameId = 'atrium-roof-frame', joined = [],
    oneFrame = ctx.filamentKit && radialCount === 1 &&
      2 * (Math.hypot(outerChord, halfOuter) + frame * lean / chord + 9) <= limit;
  for (let i = 0; i < sectorCount; i++) {
    const angle = i * TAU / sectorCount, c = Math.cos(angle), s = Math.sin(angle);
    const xy = (u, r) => [c * r - s * u, -s * r - c * u],
      place = ([u, v, z]) => [...xy(u, innerChord + v * run + z * lean), ridge - v * lean + z * run];
    for (let j = 0; j < radialCount; j++) {
      const a = distance * j / radialCount, b = distance * (j + 1) / radialCount,
        side = (v, inset) => halfInner + v * flare - inset * Math.hypot(1, flare),
        profile = (inset, shorten = inset) => {
          const p = a + shorten, q = b - shorten, low = side(p, inset), high = side(q, inset);
          return [[-low, p], [low, p], [high, q], [-high, q]];
        },
        outer = profile(clearance / 7), pocket = profile(minWall + clearance / 7),
        opening = profile(minWall * 1.8 + clearance / 7),
        id = `atrium-roof-${String(i + 1).padStart(2, '0')}-${j + 1}`,
        shape = profile(minWall + clearance * (1 / 7 + 1 / 2));
      if (oneFrame) {
        const outerAt = z => profile(0).map(([u, v]) => {
            const shifted = v + z * lean / run;
            return [Math.sign(u) * side(shifted, 0), shifted];
          }),
          bay = printAtriumFrameBay({
            outerAt, opening, pocket, frame, minWall, lean, run, foot: 1.45 * minWall, flare
          });
        joined.push(...printTransform(bay, ([u, v, z]) =>
          [...xy(u, innerChord + v * run), ridge - v * lean + z / run]));
      } else {
        add(id, 'Atrium', `Roof glazing cassette ${i + 1}${radialCount > 1 ? ` · course ${j + 1}` : ''}`,
          printAtriumSleeve([[0, outer], [frame, outer]],
            [[0, opening], [minWall, opening], [minWall, pocket], [frame, pocket]]),
          { ...metal, assembly: place, notes: ['Print flat with the acrylic pocket facing up. Insert from the recessed face.',
            'Seat one end on the boarding deck lip and the other on the perimeter roof. Join adjacent outer rails for a removable assembly.'] });
      }
      inserts.push({ id: `${id}-acrylic`, label: `Clear atrium panel ${i + 1}${radialCount > 1 ? ` · course ${j + 1}` : ''}`,
        partId: oneFrame ? frameId : id, shape, thickness: acrylic,
        ...(oneFrame ? { sectionShape: section => printAtriumRoofPaneSection(shape, place, minWall, frame, clearance, section) } : {}),
        notes: 'Cut the matching clear panel from 1 mm sheet. Test the fit before removing the protective film.' });
    }
  }
  if (oneFrame) {
    add(frameId, 'Atrium', 'One-piece atrium roof frame', joined, {
      ...metal, bedClearance: 9,
      notes: ['Print on the flat outer eave with the pane seats up. Use build-plate supports under the raised rafters and inner rim.',
        'Seat the inner rim on the boarding deck lip and the outer eave on the perimeter roof.']
    });
    instructions.push('Dry-fit the one-piece atrium roof frame on the mast deck and perimeter roof before adding the numbered 1 mm acrylic panes.');
    return;
  }
  if (radialCount > 1) instructions.push('Join the numbered courses of each roof sector edge to edge before placing the joined roof sector on its two ledges.');
  instructions.push('Print the roof cut templates at actual size. Cut the glazing from 1 mm acrylic and fit it into the printed rebates. Dry-fit all roof cassettes before joining them.');
}

// Give the climbing parts a flat back for printing. Keep the changing width
// and lean of the silhouette at model scale.
function printClimbingPart(ctx, id, label, angle, radius, facing, rows) {
  const { add, mm, minWall } = ctx, c = Math.cos(angle), s = Math.sin(angle),
    project = ({ angle: a, radius: r, width, y }) => {
      const center = -facing * mm(r * Math.sin(a - angle)), half = mm(width) / 2,
        front = Math.max(minWall, mm(facing * (r * Math.cos(a - angle) - radius))),
        z = mm(y);
      return [[center - half, z, 0], [center + half, z, 0],
        [center + half, z, front], [center - half, z, front]];
    }, rings = rows.map(project), triangles = [],
    quad = (a,b,c,d) => triangles.push([a,b,c],[a,c,d]);
  quad(...rings[0]);
  quad(...rings.at(-1).slice().reverse());
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < 4; j++) {
    const k = (j + 1) % 4;
    quad(rings[i-1][j], rings[i][j], rings[i][k], rings[i-1][k]);
  }
  add(id, 'Climbing walls', label, triangles, {
    assembly: ([x,y,z]) => {
      const across = -facing * x, edge = mm(radius) + facing * z;
      return [c * edge - s * across, -s * edge - c * across, y];
    },
    notes: ['Print with the flat face on the bed. Use the plan and elevation to position the wall.']
  });
}

function printClimbingWalls(ctx) {
  const { model, mm, minWall } = ctx, wall = planAtriumClimbing(model), outdoor = model.feature.climbing;
  if (wall) {
    const a = wall.pad.angle, radius = Math.max(...wall.rows.map(q => q.radius * Math.cos(q.angle - a))) + minWall / mm(1);
    printClimbingPart(ctx, 'climb-atrium', 'Wall-mounted atrium climbing panels', a, radius, -1, wall.rows);
  }
  if (outdoor) {
    const count = Math.ceil(outdoor.width / 5.5), width = outdoor.width / count;
    for (let i = 0; i < count; i++) {
      const angle = outdoor.angle - outdoor.half + (i + .5) * 2 * outdoor.half / count;
      printClimbingPart(ctx, 'climb-outdoor-' + (i + 1), 'Outdoor climbing wall · panel ' + (i + 1),
        angle, outdoor.face - Math.max(.28, minWall / mm(1)), 1,
        [0.08, outdoor.height].map(y => ({ angle, radius: outdoor.face, width, y })));
    }
  }
}

// The exposed spool prints on the flat of an octagonal profile. Keep the
// bends and wall connections in the fitted position in the assembled preview.
function printAtriumHeatSpool(ctx, id, label, points, diameter, across, up) {
  const along = unit(across), sideways = cross(up, along), anchor = points[0],
    path = points.map(point => [along, sideways, up].map(axis => dot(sub(point, anchor), axis))),
    width = Math.max(ctx.minWall, ctx.mm(diameter)), sides = 8,
    assembly = ([x, y, z]) => anchor.map((v, i) => v + x * along[i] + y * sideways[i] + z * up[i]);
  const rings = path.map((p, i) => {
    const a = path[i - 1] ?? p, b = path[i + 1] ?? p,
      before = unit(sub(p, a)), after = unit(sub(b, p)),
      direction = unit(before.map((v, j) => v + after[j])),
      side = unit(cross([0, 0, 1], direction)), normal = cross(direction, side);
    return Array.from({ length: sides }, (_, j) => {
      const angle = (j + .5) * TAU / sides;
      return p.map((v, k) => v + width / 2 * (Math.cos(angle) * side[k] + Math.sin(angle) * normal[k]));
    });
  });
  let start = 0, piece = 1;
  while (start < rings.length - 1) {
    let end = start + 1, length = Math.hypot(...sub(path[end], path[start]));
    while (end < rings.length - 1) {
      const reach = Math.hypot(...sub(path[end + 1], path[end]));
      if (length + reach + 2 * width > ctx.limit) break;
      length += reach;
      end++;
    }
    const triangles = [], first = rings[start], last = rings[end];
    for (let j = 1; j < sides - 1; j++) triangles.push([first[0], first[j + 1], first[j]], [last[0], last[j], last[j + 1]]);
    for (let i = start + 1; i <= end; i++) for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides, a = rings[i - 1], b = rings[i];
      triangles.push([a[j], a[k], b[k]], [a[j], b[k], b[j]]);
    }
    const suffix = start || end < rings.length - 1 ? `-${piece++}` : '';
    ctx.add(id + suffix, 'Atrium heat pipes', label + (suffix ? ` · piece ${piece - 1}` : ''), triangles, { assembly,
      notes: ['Print on the flat face. Align the returns with the Infinite Rinse wall shown in the assembly plan.'] });
    start = end;
  }
}

function printAtriumHeat(ctx) {
  const { model, mm } = ctx, r = model.r,
    point = (a, y, depth) => [...printPolar(mm(r - depth), a), mm(y)];
  for (const { f, base, bays, links, risers } of atriumHeatLayout(model)) {
    const level = f + 1;
    for (const [i, bay] of bays.entries()) {
      const { angleAt, pipes } = atriumHeatRoomAssembly(model, f, i, bay);
      for (const [j, { left, right, height, exit, depth, diameter }] of pipes.entries()) {
        const points = [[left, height, 0], [left, height, depth], [right, height, depth], [right, exit, 0]]
          .map(([x, y, d]) => point(angleAt(x), base + y, d));
        printAtriumHeatSpool(ctx, `heat-room-l${level}-${i + 1}-${j + 1}`,
          `Level ${level} · IR room ${i + 1} ${j ? 'return' : 'supply'}`, points, diameter,
          sub(points[2], points[1]), [0, 0, Math.sign(exit - height) || 1]);
      }
    }
    for (const [i, link] of links.entries()) for (const [j, { start, end, height, diameter }] of link.pipes.entries()) {
      const count = Math.ceil((end - start) * r / 3.1), y = base + height,
        points = [point(start, y, 0), ...Array.from({ length: count + 1 }, (_, k) =>
          point(start + (end - start) * k / count, y, ATRIUM_HEAT_MAIN.depth)), point(end, y, 0)];
      printAtriumHeatSpool(ctx, `heat-main-l${level}-${i + 1}-${j + 1}`,
        `Level ${level} · IR ${j ? 'return' : 'supply'} main ${i + 1}`, points, diameter,
        sub(points.at(-2), points[1]), [0, 0, 1]);
    }
    for (const [i, { angle, toBase, diameter, inlet, outlet, depth }] of risers.entries()) {
      const low = base + inlet, high = toBase + outlet,
        points = [point(angle, low, 0), point(angle, low, depth), point(angle, high, depth), point(angle, high, 0)];
      printAtriumHeatSpool(ctx, `heat-riser-l${level}-${i + 1}`, `Levels ${level}–${level + 1} · IR riser ${i + 1}`,
        points, diameter, [0, 0, 1], [Math.sin(angle), Math.cos(angle), 0]);
    }
  }
}

function planPrintAtrium(ctx) {
  const ride = ctx.model.feature.ride, mast = printAtriumMast(ctx, ride);
  printAtriumSwings(ctx, ride, mast);
  printClimbingWalls(ctx);
  if (ctx.detail === 'assembly') {
    if (ctx.filamentKit && ctx.model.greenhouse) {
      printAtriumGroundFloor(ctx,mast);
      printAtriumPools(ctx);
      ctx.instructions.push('Join the numbered wood atrium floor tiles with their canal edges aligned. Seat the matching wood basins on the dry floor before closing the levels above.');
    }
    printAtriumHeat(ctx);
    printAtriumGuards(ctx);
  }
  if (ctx.detail === 'massing' && !ctx.section) return;
  for (const bridge of ctx.model.circulation.bridges ?? []) printAtriumBridge(ctx, bridge, mast);
  for (const [i, stair] of (ctx.model.circulation.stairs ?? []).entries()) printAtriumStair(ctx, stair, i);
  printAtriumCanopy(ctx, ride, mast);
}
