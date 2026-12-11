'use strict';

// Lift entrances use the corridor-facing side of each reserved bay. Cab dimensions
// are fitted inside the curved shaft so the public landing stays outside the door.
function coreLiftFloors(model, thickness) {
  const roof = model.layers.length;
  return [
    ...model.circulation.regions.filter(q => q.kind === 'elevator'),
    ...model.roofPlan.lifts.map(q => ({ ...q, f: roof }))
  ].flatMap(q => {
    const depth = Math.min(2.5, (q.r + 0.15) * Math.sin(q.end - q.start) - 0.25),
      inner = q.r + 0.16, outer = Math.sqrt(Math.max(0, (q.R - 0.16) ** 2 - depth ** 2)),
      radius = (inner + outer) / 2, width = Math.min(2.45, outer - inner),
      storey = q.f === roof ? null : buildStorey(model,q.f,thickness),
      base = storey ? dockWalkLevel(storey) : model.roofPlan.y,
      underside = storey?.underside ?? model.roofPlan.y - (thickness ?? model.slabThickness ?? BUILD_SECTION.slabThickness),
      frame = craneFrame(null, q.end);
    if (depth < 1.25 || width < 1.24) return [];
    const along = -depth / 2 - 0.04, paneWidth = 0.50,
      window = { along, width: paneWidth, start: q.end + Math.asin((along - paneWidth / 2) / q.r),
        end: q.end + Math.asin((along + paneWidth / 2) / q.r) };
    return [{ q, depth, width, radius, base, underside, window, opening: Math.min(1.34, width - 0.28),
      name: q.block + '/' + q.f, landing: frame.point(radius, 0.87, base),
      seat: frame.point(radius, -depth * 0.55, base), yaw: q.end + Math.PI / 2 }];
  });
}

function drawCoreLiftLanding(mesh, lift, height, rooftop) {
  const { q, radius, base, underside, opening, name, window } = lift,
    { sector, mark } = mesh, { point } = craneFrame(mesh, q.end),
    wall = LIFT_PLANK_WOOD, frame = rgb('#555b5c'), leaf = rgb('#82928e'), light = rgb('#f3cf8b'),
    half = opening / 2, head = 2.22, skirt = underside-base, shaftHeight = height-skirt;
  const panel = (start, end, bottom, h, color, offset = 0, thickness = 0.16) => {
    const [x, y, z] = point((start + end) / 2, offset, base + bottom);
    mesh.box(x, y, z, thickness, h, end - start, q.end, color);
  };
  mark('Assembly_Core_Lift_Shaft',name,{finishMap:{kind:'ringCladding',radius:q.r,heading:(q.start+q.end)/2}});
  // The slab stops at the shaft. Its walls continue across the depth of the
  // slab, with a solid apron under each landing sill.
  const back = craneFrame(mesh,q.start).point((q.r+q.R)/2,0,underside);
  mesh.box(...back,0.15,shaftHeight,q.R-q.r,q.start,wall);
  for (const [start, end] of [[q.start,window.start],[window.end,q.end]])
    sector(q.r,q.r+0.14,start,end,underside,shaftHeight,wall);
  sector(q.R-0.14,q.R,q.start,q.end,underside,shaftHeight,wall);
  panel(q.r,radius-half,skirt,shaftHeight,wall,0.05);
  panel(radius+half,q.R,skirt,shaftHeight,wall,0.05);
  panel(radius-half,radius+half,skirt,-skirt,wall,0.05);
  panel(radius - half, radius + half, head, height - head, wall, 0.05);
  if (rooftop) sector(q.r, q.R, q.start, q.end, base + height, 0.18, frame);
  drawLiftGlassBlocks(mesh, lift, shaftHeight);
  mark('Assembly_Core_Lift_Frame', name);
  panel(radius - half - 0.08, radius + half + 0.08, head, 0.095, frame, 0.144, 0.066);
  for (const side of [-1, 1]) {
    const stop = radius + side * (half + 0.039);
    panel(stop - 0.039, stop + 0.039, 0, head, frame, 0.144, 0.066);
  }
  panel(radius + half + 0.16, radius + half + 0.31, 1.00, 0.25, frame, 0.15, 0.07);
  panel(radius + half + 0.208, radius + half + 0.264, 1.13, 0.053, light, 0.19, 0.022);
  panel(radius - 0.21, radius + 0.21, 2.39, 0.11, frame, 0.15, 0.063);
  panel(radius - 0.11, radius + 0.11, 2.42, 0.048, light, 0.185, 0.015);
  for (const side of [-1, 1]) {
    mark('Assembly_Core_Lift_Leaf', name + '/' + side);
    const a = radius + (side < 0 ? -half : 0), b = a + half;
    panel(a + 0.008, b - 0.008, 0.012, head - 0.029, leaf, -0.073, 0.057);
    panel(radius + side * 0.056 - 0.009, radius + side * 0.056 + 0.009, 0.29, 1.62,
      frame, -0.039, 0.016);
  }
}

function drawLiftGlassBlocks(mesh, { q, name, window, underside }, height) {
  const { start, end } = window, course = .24, joint = .012, r = q.r + .072,
    columns = 2, pitch = (end - start) / columns, rows = Math.ceil(height / course),
    ring = (a,y) => mesh.ringPoint(r,a,underside+y),
    tint = ['#bed3ca','#b5cec6','#c5d7d0'].map(rgb), mortar = rgb('#a0afa8');
  mesh.mark('Assembly_Core_Lift_Glass_Block',name);
  const face = (a,b,y,z,color,out,alpha) => mesh.quad(ring(a,y),ring(b,y),ring(b,z),ring(a,z),color,out,alpha);
  for (let i=0;i<columns;i++) {
    const a = start+i*pitch, b = a+pitch, seam = joint/r;
    face(a,a+seam,0,height,mortar);
    for (let j=0;j<rows;j++) {
      const y = j*height/rows, top = (j+1)*height/rows;
      face(a+seam,b,y,y+joint,mortar);
      face(a+seam,b,y+joint,top,tint[(i+2*j)%tint.length],mesh.glass,.56);
    }
  }
}

function drawCoreLiftCab(mesh, lift) {
  const { q, radius, depth, width, base, window } = lift, { point } = craneFrame(mesh, q.end),
    floor = rgb('#a49379'), lining = rgb('#a9b6ae'), trim = rgb('#4d665d'), lamp = rgb('#f1d5a2'),
    height = 2.38, light = point(radius, window.along, base + height - .065);
  const panel = (offset, along, bottom, span, h, thickness, color) => {
    const [x, y, z] = point(radius + offset, along, base + bottom);
    mesh.box(x, y, z, thickness, h, span, q.end, color);
  };
  mesh.mark('Assembly_Core_Lift_Cab', String(q.block), { liftCabLight: light });
  panel(0, -depth / 2 - 0.04, -0.13, width, 0.13, depth - 0.08, floor);
  panel(0, -depth / 2 - 0.04, height, width, 0.13, depth - 0.08, trim);
  panel(0, -depth + 0.05, 0, width, height, 0.10, lining);
  for (const side of [-1, 1]) {
    const edge = side * (width / 2 - .04), wallDepth = depth - .08;
    if (side > 0) panel(edge,window.along,0,.08,height,wallDepth,lining);
    else {
      const sill = .94, head = 2.12, pane = window.width, jamb = (wallDepth - pane) / 2,
        face = radius + edge, a = window.along - pane / 2, b = window.along + pane / 2;
      panel(edge,window.along,0,.08,sill,wallDepth,lining);
      panel(edge,window.along,head,.08,height-head,wallDepth,lining);
      for (const offset of [-1,1]) panel(edge,window.along+offset*(pane+jamb)/2,sill,.08,head-sill,jamb,lining);
      for (const y of [sill,head-.035]) panel(edge,window.along,y,.095,.035,pane,trim);
      for (const t of [a+.0175,b-.0175]) panel(edge,t,sill,.095,head-sill,.035,trim);
      mesh.quad(point(face,a+.035,base+sill+.035),point(face,b-.035,base+sill+.035),
        point(face,b-.035,base+head-.035),point(face,a+.035,base+head-.035),rgb('#c9dfd8'),mesh.glass,.19);
    }
    panel(side * (width / 2 - 0.11), -depth / 2 - 0.17, 0.99, 0.055, 0.053, depth * 0.70, trim);
    panel(side * (width + lift.opening) / 4, -0.16, 0, (width - lift.opening) / 2, height, 0.11, trim);
  }
  // The cab has its own illuminated floor panel next to the door.
  panel(width / 2 - 0.117,-0.47,1.02,0.07,0.57,0.25,trim);
  for (let i = 0; i < 6; i++) panel(width / 2 - 0.157,-0.51+(i%2)*0.076,
    1.10+Math.floor(i/2)*0.105,0.013,0.036,0.043,lamp);
  // These steel leaves travel with the cab. The separate shaft doors stay at each landing.
  panel(0, -0.19, 2.22, lift.opening, height - 2.22, 0.11, trim);
  panel(0, window.along, height - .044, width * .64, .044, depth * .51, trim);
  mesh.mark('Assembly_Core_Lift_Cab_Light', String(q.block));
  panel(0, window.along, height - .047, width * .60, .012, depth * .47, rgb('#fff3db'));
  for (const side of [-1, 1]) {
    mesh.mark('Assembly_Core_Lift_Cab_Door', q.block + '/' + side, { liftCabLight: light });
    panel(side * lift.opening / 4, -0.205, 0.008, lift.opening / 2 - 0.007, 2.207, 0.066, lining);
    panel(side * 0.048, -0.244, 0.09, 0.018, 2.06, 0.015, trim);
  }
}

// Store only the small moving assemblies. Their static vertices and material
// indices stay in the existing Render buffers.
function prepareExploreAccess(scene, graph, toWorld, ground, gl, renderer) {
  const { mesh, placed } = scene, parts = new Map();
  for (const [i, group] of mesh.groups.entries()) {
    const { layer, name } = group;
    if (layer !== CORE_ROOM_DOOR && !/^Assembly_(?:Core_Lift_(?:Leaf|Cab|Cab_Light|Cab_Door)|(?:Module|Lobby)_Auto_Door)$/.test(layer)) continue;
    const buffers = ['solid','glass'].flatMap(kind => {
      const start = group[kind], end = mesh.groups[i + 1]?.[kind] ?? mesh[kind].length;
      if (start === end) return [];
      const original = new Float32Array(mesh[kind].slice(start, end));
      return [{ kind, start, original, moved: original.slice() }];
    });
    parts.set(layer + '/' + name, { buffers, offset: [0,0,0] });
  }
  function shift(layer, name, dx, dy, dz) {
    const part = parts.get('Assembly_' + layer + '/' + name);
    if (!part || dx === part.offset[0] && dy === part.offset[1] && dz === part.offset[2]) return;
    part.offset = [dx,dy,dz];
    for (const { kind, start, original, moved } of part.buffers) {
      for (let i = 0; i < original.length; i += 10) {
        moved[i] = original[i] + dx;
        moved[i + 1] = original[i + 1] + dy;
        moved[i + 2] = original[i + 2] + dz;
        mesh[kind][start + i] = moved[i];
        mesh[kind][start + i + 1] = moved[i + 1];
        mesh[kind][start + i + 2] = moved[i + 2];
      }
      if (renderer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, renderer.buffers[kind]);
        gl.bufferSubData(gl.ARRAY_BUFFER, start * 4, moved);
      }
    }
  }
  const angle = scene.district ? placed.sitePlan.angle : 0, banks = new Map(), stops = [];
  for (const local of coreLiftFloors(placed)) {
    const { q, opening, name, yaw } = local, landing = toWorld(local.landing), seat = toWorld(local.seat),
      node = graph.nodes.find(node => node.kind === 'lift' && node.f === q.f && node.cell.block === q.block);
    let bank = banks.get(q.block);
    if (!bank) {
      bank = { id: q.block, base: seat[1], y: seat[1], stops: [] };
      banks.set(q.block, bank);
    }
    if (!node || !graph.reachable.has(node.id) || !graph.edges[node.id].some(edge => edge.kind === 'lift')) continue;
    const floor = ground ? ground.surface(landing[0], landing[2], landing[1], 0.24, 0.22) : landing[1];
    if (floor == null) continue;
    landing[1] = floor;
    const stop = { kind: 'lift', id: node.id, f: q.f, bank, name, landing, seat,
      open: opening / 2 + 0.031, yaw: yaw + angle,
      label: q.f === graph.roofLevel ? 'Public roof' : q.f ? 'Level ' + (q.f + 1) : 'Ground floor' };
    bank.stops.push(stop);
    stops.push(stop);
  }
  const doors = placed.slots.filter(slot => parts.has('Assembly_Module_Auto_Door/' + slot.i + '/1'))
    .map(slot => {
      const sill = dockFootRadius(placed), { point } = craneFrame(null,slot.angle),
        door = toWorld(point(sill, 0, dockWalkLevel(buildStorey(placed,slot.f))));
      return { id: slot.i, door, yaw: slot.angle + angle, open: 0, layer: 'Module_Auto_Door',
        slide: DOCK_ENTRY.width / 2 + DOCK_ENTRY.jamb - 0.006, reach: 1.1 };
    });
  for (const { id, centre, yaw, opening, slide } of lobbyEntranceFronts(placed))
    if (parts.has('Assembly_Lobby_Auto_Door/' + id + '/1'))
      doors.push({ id, door: toWorld(centre), yaw: yaw + angle, open: 0, layer: 'Lobby_Auto_Door', slide, reach: opening / 2 + 0.28 });
  const roomDoors = mesh.groups.flatMap(group => {
    const door = group.pick?.roomDoor;
    return group.layer === CORE_ROOM_DOOR && door ? [{ ...door, kind:'roomDoor',
      hinge:toWorld(door.hinge), sill:toWorld(door.sill), yaw:door.yaw+angle, amount:0, open:false,
      part:parts.get(CORE_ROOM_DOOR+'/'+group.name) }] : [];
  });
  if (ground) ground.roomDoors = roomDoors;
  function rotateRoomDoor(door, amount) {
    const [x,,z] = door.hinge, c = Math.cos(amount*1.56), s = Math.sin(amount*1.56);
    for (const { kind, start, original, moved } of door.part.buffers) {
      for (let i=0; i<original.length; i+=10) {
        const dx = original[i]-x, dz = original[i+2]-z;
        moved[i] = x+dx*c+dz*s;
        moved[i+2] = z-dx*s+dz*c;
        moved[i+3] = original[i+3]*c+original[i+5]*s;
        moved[i+5] = original[i+5]*c-original[i+3]*s;
        for (const offset of [0,2,3,5]) mesh[kind][start+i+offset] = moved[i+offset];
      }
      if (renderer) {
        gl.bindBuffer(gl.ARRAY_BUFFER,renderer.buffers[kind]);
        gl.bufferSubData(gl.ARRAY_BUFFER,start*4,moved);
      }
    }
  }
  function nearestRoomDoor(feet) {
    let nearest = null, closest = 1.75;
    for (const door of roomDoors) {
      const [x,y,z] = sub(feet,door.sill), range = Math.hypot(x,z),
        across = -x*Math.sin(door.yaw)+z*Math.cos(door.yaw);
      if (range<closest && Math.abs(y)<.62 && Math.abs(across)<door.width/2+.48) {
        nearest = door;
        closest = range;
      }
    }
    return nearest;
  }
  function moveDoor(stop, open) {
    const angle = stop.yaw - Math.PI / 2;
    for (const side of [-1,1]) {
      const slide = side * stop.open * open;
      shift('Core_Lift_Leaf', stop.name + '/' + side, Math.cos(angle) * slide, 0, Math.sin(angle) * slide);
      shift('Core_Lift_Cab_Door', stop.bank.id + '/' + side,
        Math.cos(angle) * slide, stop.bank.y - stop.bank.base, Math.sin(angle) * slide);
    }
  }
  function moveCab(bank, y) {
    bank.y = y;
    shift('Core_Lift_Cab', bank.id, 0, y - bank.base, 0);
    shift('Core_Lift_Cab_Light', bank.id, 0, y - bank.base, 0);
    for (const side of [-1,1]) shift('Core_Lift_Cab_Door', bank.id + '/' + side, 0, y - bank.base, 0);
  }
  const byName = new Map(stops.map(stop=>[stop.name,stop]));
  function updateVisitorLifts(sim, skippedBank) {
    let changed = false;
    for (const [id, bank] of banks) {
      const lift = sim?.lifts.get(id);
      if (!lift || id === skippedBank) continue;
      const pose = visitorLiftPose(lift,sim.stepBalance), height = toWorld([0,pose.y,0])[1],
        stop = pose.door && byName.get(pose.door.name), open = stop ? pose.open : 0;
      if (bank.visitorDoor && bank.visitorDoor !== stop) moveDoor(bank.visitorDoor,0);
      if (height !== bank.y) {
        moveCab(bank,height);
        changed = true;
      }
      if (stop !== bank.visitorDoor || open !== bank.visitorOpening) {
        if (stop) moveDoor(stop,open);
        bank.visitorDoor = stop;
        bank.visitorOpening = open;
        changed = true;
      }
    }
    return changed;
  }
  function updateEntryDoors(feet, seconds) {
    let changed = false;
    for (const door of doors) {
      const [dx, dy, dz] = sub(feet, door.door), c = Math.cos(door.yaw), s = Math.sin(door.yaw),
        approach = Math.abs(dy) < 0.6 && Math.abs(dx*c + dz*s) < 1.95 && Math.abs(-dx*s + dz*c) < door.reach,
        next = clamp(door.open + (approach ? 1 : -1) * seconds * 3.6, 0, 1);
      if (next === door.open) continue;
      changed = true;
      door.open = next;
      for (const side of [-1,1]) {
        const slide = side * door.slide * next;
        shift(door.layer, door.id + '/' + side, -s * slide, 0, c * slide);
      }
    }
    for (const door of roomDoors) {
      if (Math.hypot(...sub(feet,door.sill))>2.50) door.open = false;
      const amount = clamp(door.amount+(door.open ? 1 : -1)*seconds*1.65,0,1);
      if (amount === door.amount) continue;
      door.amount = amount;
      changed = true;
      rotateRoomDoor(door,amount);
    }
    return changed;
  }
  return { stops, roomDoors, moveDoor, moveCab, updateVisitorLifts, updateEntryDoors, nearestRoomDoor };
}
