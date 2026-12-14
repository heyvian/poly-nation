'use strict';

const MODULE_PLAN_CUT_HEIGHT = 1.20;
const modulePlanCutHeight = (base = 0) => base + DOCK_ENTRY.finish + MODULE_PLAN_CUT_HEIGHT;

function modulePlanMesh(mesh, cutY) {
  const plane = { x: 0, y: 1, z: 0, level: cutY };
  function face(vertices, draw, colour, out, alpha) {
    if (vertices.every((point) => point[1] <= cutY)) {
      draw(...vertices, colour, out, alpha);
      return;
    }
    const clipped = clipDrawingPolygon(vertices, plane);
    for (let i = 1; i + 1 < clipped.length; i++)
      mesh.tri(clipped[0], clipped[i], clipped[i + 1], colour, out, alpha);
  }
  function stroke(draw, a, b, colour) {
    const clipped = clipDrawingLine(a, b, [plane]);
    if (clipped) draw(...clipped, colour);
  }
  return {
    ...mesh,
    box(x, y, z, w, h, d, angle, colour, outline, gloss) {
      if (y < cutY) mesh.box(x, y, z, w, Math.min(h, cutY - y), d, angle, colour, outline, gloss);
    },
    tri: (a, b, c, ...style) => face([a, b, c], mesh.tri, ...style),
    quad: (a, b, c, d, ...style) => face([a, b, c, d], mesh.quad, ...style),
    line: (a, b, colour) => stroke(mesh.line, a, b, colour),
    textureLine: (a, b, colour) => stroke(mesh.textureLine, a, b, colour)
  };
}

// The local origin is the ring-side door sill. All walls, joists, fittings and
// windows use these coordinates, so changing a layout never moves the dock.
function moduleParts(mesh, slot, x, base, z) {
  const { angle } = slot, cos = Math.cos(angle), sin = Math.sin(angle);
  const point = (across, along, up) => [x + along * cos - across * sin, base + up, z + along * sin + across * cos];
  function box(across, along, up, width, depth, height, color, outline = false, gloss = 0) {
    const [px, py, pz] = point(across, along, up);
    mesh.box(px, py, pz, width, height, depth, angle, color, outline, gloss);
  }
  return { point, box };
}

// This pair belongs to the module and travels with it when the bay is released.
function drawModuleEntryDoor({ box }, wall, closed = false, markLeaf) {
  const { width, height, jamb, header, finish } = DOCK_ENTRY,
    trim = rgb('#586962'), leaf = rgb('#899a8d'), handle = rgb('#c1b59a'), half = width / 2;
  box(0, wall / 2, finish + height, width + 2 * jamb, wall + .036, header, trim);
  for (const side of [-1, 1])
    box(side * (half + jamb / 2), wall / 2, finish, jamb, wall + .036, height, trim);
  for (const side of [-1, 1]) {
    markLeaf?.(side);
    const panel = half - (closed ? 0.005 : 0.018),
      center = side * (closed ? half / 2 : half + jamb + panel / 2), track = wall + 0.026;
    for (const y of [finish + 0.018, finish + height - 0.075])
      box(center, track, y, panel, 0.052, 0.055, trim);
    for (const edge of [-1, 1]) box(center + edge * (panel - 0.042) / 2, track, finish + 0.072,
      0.042, 0.052, height - 0.146, trim);
    box(center, track, finish + 0.072, panel - 0.084, 0.036, 0.89, leaf);
    box(center, track, finish + 0.96, panel - 0.080, 0.022, height - 1.035, rgb('#a7bcb5'));
    box(side * (closed ? 0.07 : half + jamb + 0.10), track + 0.032, finish + 0.97, 0.026, 0.036, 0.13, handle);
  }
}

function drawPrivateModuleDoor(mesh, local, slot, wall) {
  const { box } = local, { width, height, jamb, header, finish } = DOCK_ENTRY,
    half = width / 2, plane = wall + 0.035, trim = rgb('#5e665d'),
    timber = rgb('#a48766'), panel = rgb('#ac8e6c'), brass = rgb('#bca275');
  box(0, wall / 2, finish + height, width + 2 * jamb, wall + .036, header, trim);
  for (const side of [-1, 1]) {
    box(side * (half + jamb / 2), wall / 2, finish, jamb, wall + .036, height, trim);
    box(side * (half - 0.013), plane - 0.036, finish, 0.029, 0.027, height, trim);
  }
  box(0, plane, finish, width, 0.16, 0.022, trim);
  mesh.mark('Assembly_Module_Private_Door', String(slot.i));
  box(0, plane, finish + 0.026, width - 0.018, 0.056, height - 0.040, timber);
  for (const face of [-1, 1]) {
    box(0, plane + face * 0.031, finish + 0.156, width - 0.206, 0.013, height - 0.34, panel);
    box(half - 0.14, plane + face * 0.046, finish + 0.94, 0.045, 0.026, 0.16, trim);
    box(half - 0.203, plane + face * 0.072, finish + 1.025, 0.15, 0.042, 0.032, brass);
    box(0, plane + face * 0.030, finish + 0.044, width - 0.036, 0.008, 0.083, trim);
  }
  for (const y of [0.23, 1.06, 1.92]) box(-half + 0.016, plane + 0.023, finish + y, 0.033, 0.048, 0.105, brass);
}

function markDrawingModuleInterior(mesh, slot, point, stations, half, bottom, top) {
  const edge = (sign, ordered) => ordered.map(along => {
    const [x, , z] = point(sign * half(along), along, 0);
    return [x, z];
  });
  mesh.groups.at(-1).drawingInterior = { kind: 'modules', program: P[slot.p]?.id ?? slot.use,
    footprint: [...edge(1, stations), ...edge(-1, stations.slice().reverse())], bottom, top };
}

function drawNominalDockModule(mesh, slot, x, base, z, color, gloss = 0, enclosure = true, entryClosed = false,
  drawingDetail = false) {
  const local = moduleParts(mesh, slot, x, base, z), { box, point } = local,
    { width, height, depth } = MODULE,
    { width: opening, height: clearHeight, jamb, header, finish, landing } = DOCK_ENTRY,
    rough = opening + 2 * jamb, top = finish + clearHeight + header;
  box(0, depth / 2, finish - MODULE_CASSETTE_DEPTH, width, depth, MODULE_CASSETTE_DEPTH, color);
  if (!enclosure) return;
  const group = mesh.groups.at(-1);
  if (drawingDetail) {
    const wall = 0.18;
    mesh.mark(group.layer, group.name, group.pick);
    markDrawingModuleInterior(mesh, slot, point, [wall, depth - wall], () => width / 2 - wall,
      base + finish, base + height - wall);
    mesh.groups.at(-1).drawingInteriorProxy = 'modules';
  }
  box(0, (landing + depth) / 2, finish, width, depth - landing, height - finish, color, true, gloss);
  if (drawingDetail) mesh.mark(group.layer, group.name, group.pick);
  for (const side of [-1, 1])
    box(side * (width + rough) / 4, landing / 2, finish, (width - rough) / 2, landing, height - finish, color, false, gloss);
  box(0, landing / 2, top, rough, landing, height - top, color, false, gloss);
  drawModuleEntryDoor(local, 0.18, entryClosed);
}

// Carry varied rooms, terraces and optional services on one standardized cassette.
// Build can expose the frame or furnishings through independent assembly layers.
function drawFittedModule(mesh, slot, x, y, z, preview, plan, options = {}) {
  if (options.cutPlan) mesh = modulePlanMesh(mesh, modulePlanCutHeight(y));
  const local = moduleParts(mesh, slot, x, y, z), { box, point } = local,
    { values, wall, length, ceiling, patio, form } = plan,
    { assembly = false, enclosure = !preview.structureView, interiors = false, cover = true } = options,
    system = STRUCTURAL_SYSTEMS[values.structure],
    byProgram = preview.programColors && PROGRAMS[slot.p] ? rgb(PROGRAMS[slot.p].color) : null,
    framing = byProgram || rgb(system.color),
    post = values.structure === 'glulam' ? 0.155 : system.frame === 'stud' ? 0.075 : 0.105,
    baySpacing = system.frame === 'stud' ? 0.66 : system.frame === 'post' ? 2.40 : 1.65,
    paint = enclosure && !preview.programColors && slot.p !== EMPTY ? modulePaint(preview.assignments, slot.p) : null,
    appearance = moduleFacadeAppearance(plan, paint, byProgram),
    reference = options.reference ?? `${slot.f + 1}/Slot_${slot.j}`, chassis = options.chassisDepth ?? MODULE.depth;
  if (assembly) mesh.mark('Assembly_Module_Chassis', reference);
  const finishFrame = { heading:slot.angle, origin:[x,y,z] };
  if (patio) {
    drawTerracedModuleChassis(mesh,point,length,chassis,framing);
    if (assembly) mesh.mark('Assembly_Module_Terrace',reference,{
      finishMaterial:'deckTimber',finishMap:{kind:'panel',...finishFrame}
    });
    const edge = MODULE.width/2, h = DOCK_ENTRY.finish,
      boards = rgb(plan.broad < .5 ? '#bfa27b' : '#a9aca0');
    mesh.quad(point(-edge,length,h),point(edge,length,h),point(edge,chassis,h),point(-edge,chassis,h),boards);
    if (assembly) mesh.mark('Assembly_Module_Chassis',reference);
  } else box(0, chassis / 2, -MODULE_CASSETTE_DEPTH, MODULE.width, chassis, MODULE_CASSETTE_DEPTH, framing, true);
  if (options.craneLifting) drawCraneLiftSockets(mesh, slot.angle, point(0, MODULE.depth / 2, 0));
  const deck = enclosure || interiors ? rgb('#c5b59c') : framing;
  for (let i = 1; i < form.stations.length; i++) {
    const a = form.stations[i - 1], b = form.stations[i], A = moduleHalfAt(form, a) - 0.025, B = moduleHalfAt(form, b) - 0.025;
    const level = DOCK_ENTRY.finish;
    mesh.quad(point(-A, a, level), point(A, a, level), point(B, b, level), point(-B, b, level), deck);
  }
  if (patio) {
    if (assembly) mesh.mark('Assembly_Module_Terrace',reference,{
      finishMaterial:'exposedSteel',finishMap:{kind:'panel',...finishFrame}
    });
    drawFittedModuleTerrace(mesh, slot, x, y, z, plan, assembly ? reference : null);
  }
  if (assembly) mesh.mark(enclosure ? 'Assembly_Module_Skin' : 'Assembly_Module_Frame', reference,
    enclosure ? {surfaceFacade:values.facade,finishMap:{kind:'panel',...finishFrame}} : null);
  if ((preview.drawingDetail || preview.sectionInteriors) && enclosure && !options.cutPlan) {
    const start = wall, end = length - wall,
      stations = [start, ...form.stations.filter(at => at > start && at < end), end];
    markDrawingModuleInterior(mesh, slot, point, stations, at => moduleHalfAt(form, at) - wall,
      y + DOCK_ENTRY.finish, y + ceiling - 0.025);
  }
  const circuits = options.lighting && enclosure ? plan.zones.map((zone,i)=>moduleLightCircuit(slot,plan,zone,i,preview.view.seed)) : null,
    windows = circuits?.map(()=>[]),
    elevation = (side, sign, apertures) => drawModuleElevation(mesh, plan, point, box, slot.angle, appearance, {
      side, sign, apertures, enclosure, finishJoints: preview.finishJoints, framing, post, baySpacing, system,
      drawingDetail: preview.drawingDetail,
      cutAt: options.cutPlan ? modulePlanCutHeight() : Infinity,
      glazing: windows && ((corners,color,opacity,aperture)=>{
        const index = side ? plan.zones.findIndex(zone=>aperture.center <= zone.end) : plan.zones.length-1;
        windows[index < 0 ? plan.zones.length-1 : index].push({corners,color,opacity});
      })
    });
  elevation(true, -1, plan.sideWindows[0]);
  elevation(true, 1, plan.sideWindows[1]);
  elevation(false, -1, [{ center: 0, width: plan.doorWidth, bottom: 0, top: plan.doorHeight, door: true, dock: true }]);
  elevation(false, 1, [plan.endOpening]);
  if (circuits) {
    for (const [i,panes] of windows.entries()) {
      if (!panes.length) continue;
      const moduleCircuit = circuits[i];
      mesh.mark('Assembly_Module_Windows',reference,{moduleCircuit});
      for (const {corners,color,opacity} of panes) {
        const alpha = moduleLightAlpha(moduleCircuit.id,MODULE_LIGHT_KIND.window,opacity);
        if (corners.length===3) mesh.tri(...corners,color,mesh.glass,alpha);
        else mesh.quad(...corners,color,mesh.glass,alpha);
      }
    }
    drawModuleLightFittings(mesh,local,plan,circuits,reference,options.cutPlan);
  }
  if (enclosure) {
    if (assembly) mesh.mark('Assembly_Module_Entry', reference);
    if (options.privateEntry) drawPrivateModuleDoor(mesh, local, slot, wall);
    else drawModuleEntryDoor(local, wall, options.entryClosed, options.autoEntry ? side =>
      mesh.mark('Assembly_Module_Auto_Door', slot.i + '/' + side) : null);
    if (plan.retrofit) {
      if (options.privateEntry) mesh.mark('Assembly_Module_Entry', reference);
      drawModuleRetrofitFittings(mesh, local, plan, appearance, reference);
    }
  }
  if (cover && !options.cutPlan) {
    if (assembly) mesh.mark('Assembly_Module_Roof',reference,enclosure
      ? {finishMap:{kind:'moduleRoof',...finishFrame,form}} : null);
    const { profile, stations } = form, { skylight } = plan,
      roofPoint = ([u, v], at, inset = 0) => point(u * (moduleHalfAt(form, at) - inset), at, moduleRoofAt(form, v, at)),
      atEave = (u, at) => point(u * moduleHalfAt(form, at), at, ceiling),
      coverColour = appearance.cover;
    if (!enclosure) {
      const count = Math.ceil(length / 2.5);
      for (let i = 0; i <= count; i++) {
        const at = wall + (length - 2 * wall) * i / count,
          sectionHalf = moduleHalfAt(form, at);
        box(0, at, ceiling - 0.10, 2 * sectionHalf, 0.106, 0.10, framing);
        if (form.kind === 'flat') continue;
        for (let j = 1; j < profile.length; j++) {
          const a = roofPoint(profile[j - 1], at, 0.065), b = roofPoint(profile[j], at, 0.065);
          a[1] -= 0.047;
          b[1] -= 0.047;
          drawAssemblyMember(mesh, a, b, 0.085, framing, 0.080, slot.angle);
        }
      }
    } else {
      // The crown, hips and trailer tail are shared with plan and section.
      // Every high point is contained by the original docking envelope.
      const spans = skylight ? [...stations, skylight.start, skylight.end].sort((a, b) => a - b) : stations;
      for (let i = 1; i < spans.length; i++) {
        const a = spans[i - 1], b = spans[i], opening = skylight && a >= skylight.start && b <= skylight.end;
        for (let j = 1; j < profile.length; j++) {
          const left = profile[j - 1], right = profile[j],
            facet = (u, at) => roofPoint([u, left[1] + (right[1] - left[1]) * (u - left[0]) / (right[0] - left[0])], at),
            cuts = opening && skylight.facet === j - 1
              ? [[left[0], skylight.left], [skylight.right, right[0]]] : [[left[0], right[0]]];
          for (const [u, v] of cuts) {
            const points = [facet(u, a), facet(v, a), facet(v, b), facet(u, b)],
              raisedMonitor = (form.kind === 'clerestory' || form.kind === 'lantern') && v - u < 0.025 && Math.abs(left[1] - right[1]) > 0.2;
            if (raisedMonitor) mesh.quad(...points, rgb('#95aaa5'), mesh.glass, 0.82);
            else mesh.quad(...points, coverColour, mesh.solid, 1 + appearance.gloss);
            if (form.kind === 'streamliner' && (i > 1 || j === 3 || j === 9))
              mesh.textureLine(...(i > 1 ? points.slice(0, 2) : [points[0], points[3]]), appearance.accent);
          }
        }
      }
      if (assembly) mesh.mark('Assembly_Module_Roof',reference,{
        surfaceFacade:values.facade,finishMap:{kind:'panel',...finishFrame}
      });
      for (let i=1;i<spans.length;i++) {
        const a = spans[i-1], b = spans[i];
        for (const edge of [profile[0], profile.at(-1)]) {
          if (edge[1] - ceiling < 0.002) continue;
          const points = [atEave(edge[0], a), atEave(edge[0], b), roofPoint(edge, b), roofPoint(edge, a)];
          mesh.quad(...(edge[0] < 0 ? points : points.reverse()), appearance.skin);
        }
      }
      for (const at of [0, length]) for (let j = 1; j < profile.length; j++) {
        const left = profile[j - 1], right = profile[j],
          points = [atEave(left[0], at), atEave(right[0], at), roofPoint(right, at), roofPoint(left, at)];
        const leftFlat = Math.abs(points[3][1] - points[0][1]) < 1e-8,
          rightFlat = Math.abs(points[2][1] - points[1][1]) < 1e-8;
        if (leftFlat && rightFlat) continue;
        if (leftFlat) points.pop();
        if (rightFlat) points.splice(1, 1);
        if (at !== 0) points.reverse();
        if (points.length === 3) mesh.tri(...points, appearance.skin);
        else mesh.quad(...points, appearance.skin);
      }
      if (assembly) mesh.mark('Assembly_Module_Roof',reference,{finishMaterial:'lining',finishMap:{kind:'panel',...finishFrame}});
      for (let i=1;i<spans.length;i++) {
        const a = spans[i-1], b = spans[i], opening = skylight && a >= skylight.start && b <= skylight.end,
          ceilingRuns = opening ? [[-1, skylight.left], [skylight.right, 1]] : [[-1, 1]];
        for (const [left,right] of ceilingRuns)
          mesh.quad(atEave(right,a),atEave(left,a),atEave(left,b),atEave(right,b),rgb('#d9d2c0'));
      }
      if (skylight) {
        if (assembly) mesh.mark('Assembly_Module_Roof',reference,{finishMaterial:'exposedSteel'});
        drawModuleSkylight(mesh, skylight, profile, roofPoint, atEave, appearance.trim);
      }
      if (plan.solar?.length) {
        mesh.mark('Module_Solar_Panels', reference);
        for (const { left, right, start, end, edge } of plan.solar) {
          const at = (u, s) => {
            const p = roofPoint([u, edge[0] + (edge[1]-edge[0])*(u-left)/(right-left)],s);
            p[1] += 0.022;
            return p;
          };
          drawPhotovoltaicPanel(mesh, [at(left,start),at(right,start),at(right,end),at(left,end)]);
        }
      }
    }
  }
  if (interiors) {
    const planSymbols = options.cutPlan || options.planSymbols;
    drawFurnishedModuleInterior(mesh,slot,x,y,z,plan,reference,planSymbols,preview.nativeMotion);
    if (planSymbols) drawModuleDoorSymbols(mesh,local,plan,reference);
  }
}

// Retain vehicle cues at the outer end even where the ring connection is standardized.
function drawModuleRetrofitFittings(mesh, { box, point }, plan, appearance, reference) {
  const { retrofit, length, form } = plan, { id, shell, name } = retrofit, start = length - shell,
    { accent, trim } = appearance, rubber = rgb('#434944'), amber = rgb('#e1a156'), red = rgb('#924845'),
    sideVertex = (side, station, y, offset = 0.018) => point(side * (moduleHalfAt(form, station) + offset), station, y);
  mesh.mark('Module_Retrofit_' + id, `${reference} · ${name}`);
  for (const side of [-1,1]) {
    box(side * form.half, start / 2, 0.035, 0.072, start, form.eave - 0.09, trim);
    const profile = [start + 0.07, ...form.stations.filter(at => at > start + 0.12 && at < length - 0.16), length - 0.12];
    for (let i = 1; i < profile.length; i++) {
      const a = profile[i-1], b = profile[i], low = id === 'school-bus' ? 0.54 : 0.26, high = low + (id === 'c-train' ? 0.24 : 0.11);
      const corners = [sideVertex(side,a,low),sideVertex(side,b,low),sideVertex(side,b,high),sideVertex(side,a,high)];
      mesh.quad(...(side < 0 ? corners.reverse() : corners), accent);
    }
    if (['motorhome', 'motorcoach', 'school-bus'].includes(id)) {
      for (const station of [start + shell * 0.21, start + shell * 0.79]) {
        const origin = sideVertex(side,station,0.14), size = id === 'school-bus' ? 0.49 : 0.42,
          arch = i => sideVertex(side,station + size * Math.cos(i*Math.PI/8),0.14+size*Math.sin(i*Math.PI/8));
        for (let i = 0; i < 8; i++) mesh.tri(...(side < 0 ? [origin,arch(i),arch(i+1)] : [origin,arch(i+1),arch(i)]), rubber);
      }
    } else {
      for (const station of [start+0.62, length-0.91]) for (const y of [0.21, form.eave - 0.30])
        box(side * moduleHalfAt(form, station), station, y, 0.045, 0.23, 0.12, y > 1 ? amber : red);
    }
  }
  if (id === 'motorhome' && !plan.solar?.length) {
    const station = 2.95, height = moduleRoofAt(form, Math.max(...form.profile.map(([,y]) => y)), station);
    box(0.17,station,height - 0.024,0.62,0.83,Math.min(0.16,MODULE.height - height),rgb('#afb1a4'));
  }
}

function drawPhotovoltaicPanel(mesh, [a,b,c,d]) {
  const ink = rgb('#3f5f74'), line = rgb('#799097');
  mesh.quad(a,b,c,d,ink,mesh.solid,1.06);
  for (const t of [0.08,0.34,0.67,0.92])
    mesh.line(drawingMix(a,b,t),drawingMix(d,c,t),line);
  mesh.line(a,b,line);
  mesh.line(c,d,line);
}

function drawModuleSkylight(mesh, skylight, profile, roofPoint, atEave, trim) {
  const { facet, left, right, start, end, lift } = skylight,
    [[a, y], [b, h]] = profile.slice(facet, facet + 2),
    height = (u) => y + (h - y) * (u - a) / (b - a),
    outer = [[left, start], [right, start], [right, end], [left, end]],
    inner = [[left + 0.025, start + 0.06], [right - 0.025, start + 0.06],
      [right - 0.025, end - 0.06], [left + 0.025, end - 0.06]],
    at = ([u, v], up) => roofPoint([u, height(u) + up], v),
    pane = inner.map((p) => at(p, lift - 0.005));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, p = outer[i], q = outer[j];
    mesh.quad(atEave(...p), atEave(...q), at(q, lift), at(p, lift), rgb('#c7c8be'));
    mesh.quad(at(p, lift), at(q, lift), at(inner[j], lift), at(inner[i], lift), trim);
  }
  mesh.quad(...pane, rgb('#8cabbb'), mesh.glass, 0.74);
}

// Turn unused cassette length into guarded outdoor living space reached from the room.
function drawFittedModuleTerrace(mesh, slot, x, y, z, plan, reference) {
  const { box, point } = moduleParts(mesh, slot, x, y, z),
    { length, broad } = plan, mid = (MODULE.depth + length)/2,
    deck = rgb(broad < 0.5 ? '#bfa27b' : '#a9aca0'), rail = rgb('#5c726c'),
    half = MODULE.width / 2 - 0.10, shell = Math.min(half,moduleHalfAt(plan.form,length)),
    end = MODULE.depth - 0.08, at = (across,along)=>point(across,along,DOCK_ENTRY.finish),
    path = [at(-half,length),at(-half,end),at(half,end),at(half,length)];
  if (half-shell > .045) {
    path.unshift(at(-shell,length));
    path.push(at(shell,length));
  }
  drawModuleDeckGuard(mesh,path,rail,{spacing:1.4,screen:rgb('#a7b6a6')});
  if (reference) mesh.mark('Assembly_Module_Terrace',reference,{
    finishMaterial:'timber',finishMap:{kind:'panel',heading:slot.angle,origin:[x,y,z]}
  });
  box(1.43, length + 1.45, 0, 0.54, 1.50, 0.47, deck);
  if (broad > 0.36) {
    box(1.43, MODULE.depth - 1.1, 0, 0.64, 1.20, 0.35, deck);
    box(1.43, MODULE.depth - 1.1, 0.35, 0.51, 0.97, 0.34, rgb('#809f72'));
  } else {
    box(0.48, mid, 0, 0.14, 0.16, 0.68, rail);
    box(0.48, mid, 0.68, 0.74, 0.80, 0.07, deck);
  }
}

// The boards close the exposed top of the chassis. A second, nearly coplanar
// top face beneath them would fight for depth at some viewing angles.
function drawTerracedModuleChassis(mesh,point,length,depth,color) {
  const edge = MODULE.width/2, bottom = -MODULE_CASSETTE_DEPTH, h = DOCK_ENTRY.finish,
    a = (s,y)=>point(-edge,s,y), b = (s,y)=>point(edge,s,y);
  mesh.quad(a(0,0),b(0,0),b(length,0),a(length,0),color);
  for (const [from,to] of [[0,length],[length,depth]]) {
    mesh.quad(a(from,bottom),a(to,bottom),b(to,bottom),b(from,bottom),color);
    mesh.quad(a(from,bottom),a(from,0),a(to,0),a(to,bottom),color);
    mesh.quad(b(to,bottom),b(to,0),b(from,0),b(from,bottom),color);
  }
  mesh.quad(a(length,0),a(length,h),a(depth,h),a(depth,0),color);
  mesh.quad(b(depth,0),b(depth,h),b(length,h),b(length,0),color);
  for (const [s,lo,hi,tip] of [[0,bottom,0,false],[length,0,h,false],[depth,bottom,0,true],[depth,0,h,true]]) {
    const face = [a(s,lo),b(s,lo),b(s,hi),a(s,hi)];
    mesh.quad(...(tip ? face.reverse() : face),color);
  }
  const ink = color.map(value=>value*.76);
  for (const [from,to,level] of [[0,length,0],[length,depth,h]]) {
    mesh.line(a(from,level),a(to,level),ink);
    mesh.line(b(from,level),b(to,level),ink);
  }
  mesh.line(a(0,0),b(0,0),ink);
  mesh.line(a(depth,h),b(depth,h),ink);
}

function drawFurnishedModuleInterior(mesh, slot, x, y, z, plan, reference,cutPlan = false, nativeDetail = false) {
  const local = moduleParts(mesh, slot, x, y, z), { box,point } = local,
    { inside, aisleEdge, ceiling, zones, roomName } = plan,
    partition = rgb('#e4dfd4'), accent = rgb(PROGRAMS[slot.p]?.color ?? '#819d97'),
    aisleWall = 0.10, roomCenter = (inside + aisleEdge) / 2, floor = DOCK_ENTRY.finish,
    trim = rgb('#806b58'), wet = ['bath','wc','rinse','steam','lab','water-play'], returns = new Set();
  const duration = zones.at(-1).end-plan.entry, aisleFinish = Math.min(.97,inside+aisleEdge-.06);
  if (duration > 0.2 && aisleFinish>.2) {
    mesh.mark('Assembly_Module_Interior_Finish',reference);
    box(aisleEdge-.02-aisleFinish/2,plan.entry+duration/2,floor+.002,aisleFinish,duration,.010,rgb('#c6b9a2'));
  }
  for (const zone of zones) {
    const { start, end, use } = zone, span = end - start,
      high = Math.min(ceiling, moduleRoofAt(plan.form, ceiling, start), moduleRoofAt(plan.form, ceiling, end)) - 0.025,
      heated = use==='sauna' || use==='steam', lining = heated ? rgb(use==='sauna' ? '#b18b64' : '#89a69b') : partition;
    if (zone.partition) {
      mesh.mark('Assembly_Module_Interior_Partitions', reference);
      const { along:door,width:doorWidth,sliding } = zone.door,
        head = Math.min(2.12, high - 0.1), half = doorWidth/2;
      for (const [a, b] of [[start, door - doorWidth / 2], [door + doorWidth / 2, end]])
        if (b-a>.01) box(aisleEdge, (a + b) / 2, floor, aisleWall, b - a, high - floor, lining);
      box(aisleEdge, door, head, aisleWall, doorWidth, high - head, lining);
      const ends = [...(zone.closeStart || heated ? [start] : []),...(zone.closeEnd ? [end] : [])];
      for (const at of ends) {
        const joint = Math.round(at*1000);
        if (returns.has(joint)) continue;
        returns.add(joint);
        const height = Math.min(ceiling,moduleRoofAt(plan.form,ceiling,at))-.025-floor;
        if (height>.01) box(roomCenter,at,floor,inside-aisleEdge,aisleWall,height,lining);
      }
      mesh.mark('Assembly_Module_Interior_Door_Joinery',reference);
      for (const sign of [-1,1]) box(aisleEdge,door+sign*(half+.014),floor,.133,.034,head-floor,trim);
      box(aisleEdge,door,head-.014,.137,doorWidth+.06,.036,trim);
      if (sliding) {
        const run = Math.min(doorWidth-.04,end-door-half-.04);
        if (run>.08) box(aisleEdge+.075,door+half+run/2,floor+.018,.043,run,head-floor-.04,lining);
      } else if (!cutPlan && span>1.42) {
        // Inward leaf rests against the entrance return, keeping the door opening clear.
        box(aisleEdge+half,door-half+.016,floor+.017,doorWidth,.042,head-floor-.050,lining);
        box(aisleEdge+doorWidth-.082,door-half+.050,floor+.98,.104,.069,.024,trim);
      }
      if (heated) {
        box(inside-.045,(start+end)/2,floor,.06,span,high-floor,lining);
        box(roomCenter,(start+end)/2,high-.045,inside-aisleEdge,span,.048,lining);
        for (const sign of [-1,1]) box(aisleEdge,door+sign*(doorWidth/2-.028),floor,.128,.061,head-floor,lining);
      }
    }
    const plant = ['filters','pumps','pilot-plant'].includes(use);
    if (plant || wet.includes(use)) {
      mesh.mark(plant ? 'Assembly_Module_Interior_Process_Floor' : 'Assembly_Module_Interior_Finish',reference);
      const lower = aisleEdge+.055, upper = inside-.029, length = span-.105;
      if (upper>lower && length>.025) {
        box((lower+upper)/2,(start+end)/2,floor+.002,upper-lower,length,.011,rgb(plant ? '#9aa6a2' : '#aac1b8'));
        const ink = rgb(nativeDetail ? '#96a69c' : '#a2b2a8'), joint = (a,b,c,d) => {
          if (!nativeDetail) mesh.textureLine(point(a,b,floor+.014),point(c,d,floor+.014),ink);
          else box((a+c)/2,(b+d)/2,floor+.0133,Math.max(.006,Math.abs(c-a)),
            Math.max(.006,Math.abs(d-b)),.0013,ink);
        };
        // Model the grout in Studio so the same wet-room finishes survive the mesh export.
        for (let s=start+.27;s<end-.10;s+=plant ? 1.18 : .28) joint(lower,s,upper,s);
        for (let u=lower+.28;u<upper-.08;u+=plant ? 1.18 : .28) joint(u,start+.054,u,end-.054);
      }
    }
    mesh.mark('Assembly_Module_Interior_' + use, reference, { programme: roomName });
    furnishModuleZone(mesh,local,plan,zone,high,accent,reference);
  }
}

function drawModuleDoorSymbols(mesh,{ point },plan,reference) {
  const ink = rgb('#686057'), y = DOCK_ENTRY.finish+.023,
    line = (a,b) => mesh.line(point(...a,y),point(...b,y),ink);
  mesh.mark('Assembly_Module_Plan_Door_Symbols',reference);
  for (const { door } of plan.zones) {
    if (!door) continue;
    const { along,width,sliding } = door, hinge = along-width/2, u = plan.aisleEdge;
    if (sliding) {
      line([u-.026,hinge+.07],[u-.026,along+width/2-.034]);
      line([u-.026,along+.04],[u-.09,along+.11]);
      line([u-.026,along+.04],[u+.044,along+.11]);
    } else {
      const at = a => [u+Math.sin(a)*width,hinge+Math.cos(a)*width];
      for (let i=0;i<7;i++) line(at(i*Math.PI/14),at((i+1)*Math.PI/14));
      line([u,hinge],[u+width,hinge]);
    }
  }
  if (plan.endOpening.door && !['french','sliding'].includes(plan.endOpening.doorStyle)) {
    const { center,width } = plan.endOpening, u = center-width/2, v = plan.length-plan.wall;
    const at = a => [u+Math.cos(a)*width,v-Math.sin(a)*width];
    for (let i=0;i<7;i++) line(at(i*Math.PI/14),at((i+1)*Math.PI/14));
    line([u,v],[u,v-width]);
  }
}

// Unoccupied docks keep their shared walking surface and supports. Vary the
// furnishings inside the guards and keep one strip clear from the ring entry.
function drawVariedDockDeck(mesh, slot, x, y, z, seed) {
  const depth = MODULE.depth, angle = slot.angle, floor = y + DOCK_ENTRY.finish,
    footX = x - Math.cos(angle) * depth / 2, footZ = z - Math.sin(angle) * depth / 2,
    { box, point } = moduleParts(mesh, slot, footX, floor, footZ),
    rng = random(dockDesignSeed(seed, slot)), garden = slot.use === 'garden',
    deck = rgb(rng() < 0.5 ? '#beb49b' : '#aeb4aa'), rail = rgb('#697f76'),
    timber = rgb('#b69873'), plants = ['#92a67b', '#6a885e', '#9db294'];
  const restoreGroup = mapOpenDockDeck(mesh,angle,[footX,floor,footZ]);
  box(0, depth / 2, -MODULE_CASSETTE_DEPTH, MODULE.width, depth, MODULE_CASSETTE_DEPTH, deck, true);
  restoreGroup?.();
  drawOpenDockDeckGuard(mesh,point,rail,{spacing:1.49,screen:rgb('#a6b4a4')});
  const seedSide = rng() < 0.5 ? -1 : 1, count = garden ? 4 : 2 + Number(rng() > 0.45);
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? seedSide : -seedSide, along = 3 + i * 3.55, size = 1.45 + rng() * 1.24,
      bed = garden || i === 2;
    box(side * 1.49, along, 0, 0.65, size, bed ? 0.40 : 0.46, timber);
    if (!bed) continue;
    box(side * 1.49, along, 0.40, 0.52, size - 0.16, 0.07, rgb('#746954'));
    for (let d = -size / 2 + 0.24; d < size / 2 - 0.08; d += 0.36)
      box(side * 1.49, along + d, 0.46, 0.43, 0.27, 0.19 + rng() * 0.34, rgb(plants[Math.floor(rng() * plants.length)]));
  }
  if (rng() < 0.58) {
    for (const side of [-1, 1]) for (const end of [13.95, 17.78])
      box(side * 2.03, end, 0, 0.13, 0.13, 2.38, timber);
    for (let along = 13.89; along < 17.88; along += 0.38)
      box(0, along, 2.38, 4.31, 0.12, 0.12, timber);
    for (const side of [-1, 1]) box(side * 2.03, 15.86, 2.26, 0.14, 4.02, 0.14, timber);
  }
}

// Small variants share the same bounded rooftop footprint and skids. The
// glazed facade is split at the doors and window openings just like a pod.
function drawVariedRoofShop(mesh, pavilion, preview, index, floor, part, point, width, depth, y, system, finish, roofY) {
  const rng = random((preview.view.seed ^ Math.imul(index + 1, 0x632be5ab) ^ Math.imul(floor + 1, 0x85157af5)) >>> 0),
    type = Math.floor(rng() * 4), shell = materialTint(rgb(finish.color), 0.83 + rng() * 0.32),
    frame = rgb(system.color), cladding = rgb(['#6f857c', '#b59573', '#83979d', '#985f55'][type]),
    glass = rgb('#a2bbc0'), cap = rgb('#c6ccc3'),
    wall = type === 2 ? 0.25 : 0.16, across = width / 2, along = depth / 2,
    head = type === 1 ? 2.54 : 2.70,
    door = Math.min(1.16, width * 0.57), center = (type % 2 ? 1 : -1) * (width - door) * 0.19,
    left = center - door / 2, right = center + door / 2,
    entry = floor === 0;
  if (floor) part(0,0,y-.007,width,.072,depth,frame);
  for (const side of [-1, 1])
    part(side * (across - wall / 2), 0, y + 0.06, wall, head - 0.06, depth - 2 * wall, shell);
  part(0, -along + wall / 2, y + 0.06, width, head - 0.06, wall, shell);
  const front = along - wall / 2, openingHead = 2.18,
    face = (lo, hi, bottom, top, color) => {
      if (hi - lo > 0.018) part((lo + hi) / 2, front, y + bottom, hi - lo, top - bottom, wall, color);
    },
    pane = (lo, hi, bottom, top) => {
      if (hi - lo < 0.08) return;
      const at = (position, up) => point(position, along - wall * 0.57, y + up);
      mesh.quad(at(lo, bottom), at(lo, top), at(hi, top), at(hi, bottom), glass, mesh.glass, 0.77);
    };
  face(-across, across, openingHead, head, cladding);
  const jamb = 0.075;
  for (const edge of [-across + jamb, left, right, across - jamb])
    face(edge - jamb / 2, edge + jamb / 2, 0.06, openingHead, shell);
  const windows = entry ? [[-across+jamb,left],[right,across-jamb]] :
    [[-across+jamb,left],[left,right],[right,across-jamb]];
  for (const [a,b] of windows) {
    const sill = type === 0 ? 0.35 : 0.61;
    face(a,b,.06,sill,shell);
    pane(a + jamb * 0.64, b - jamb * 0.64, sill, openingHead);
  }
  part(0, 0, y + head, width + 0.09, 0.11, depth + 0.09, cap);
  if (!floor && pavilion.upper)
    for (const side of [-1, 1]) part(side * width * 0.21, 0, y + head + 0.11, 0.20, 2.76 - head, depth * 0.84, frame);
  if (type === 1 && !pavilion.upper) {
    const A = point(-across, -along, y + head + 0.105), B = point(across, -along, y + head + 0.28),
      C = point(across, along, y + head + 0.28), D = point(-across, along, y + head + 0.105);
    mesh.quad(A, B, C, D, cladding);
    for (const [side, a, b] of [[-1, A, B], [1, C, D]])
      mesh.tri(a, b, point(across, side * along, y + head + 0.105), cap);
    mesh.quad(B, point(across, -along, y + head + 0.105), point(across, along, y + head + 0.105), C, cladding);
  }
  if (floor || !pavilion.upper)
    part(width * 0.23, -depth * 0.28, y + 2.81, Math.min(0.62, width * 0.33), 0.16, 0.49, frame);
  if (entry && width >= 1.55)
    part(center, along + 0.09, y + 2.29, Math.min(width - 0.05, door + 0.39), 0.07, 0.29, cladding);
  if (preview.finishJoints)
    for (const side of [-1, 1])
      drawFinishJoints(finish, depth - 2 * wall, head - 0.06,
        (distance, up) => point(side * (across + 0.003), -along + wall + distance, y + 0.06 + up),
        mesh.textureLine, shell, index * 11 + floor);
  if (entry) drawRoofRetailThreshold(mesh,point,center,door-jamb,along,roofY,y+.065,frame);
}

// Planter and canopy fittings use only the roof's allocated landscape patches.
function drawVariedRoofGardens(mesh, roof, seed) {
  for (const [i, garden] of roof.garden.entries()) {
    const angle = (garden.start + garden.end) / 2, radius = (garden.r + garden.R) / 2,
      depth = Math.min(3.8, 0.72 * (garden.R - garden.r)),
      width = Math.min(4.5, 0.77 * (garden.end - garden.start) * (radius - depth / 2));
    if (width < 0.55 || depth < 0.55) continue;
    const { box } = moduleParts(mesh, { angle }, radius * Math.cos(angle), roof.y, radius * Math.sin(angle)),
      rng = random((seed ^ Math.imul(i + 1, 0x43cba27f)) >>> 0),
      timber = rgb('#b49b77'), metal = rgb('#82928a'),
      planting = ['#8ea77b', '#78946a', '#a6b48a', '#a1ad95'];
    if (garden.kind === 'gazebo' && Math.min(width, depth) > 1.8) {
      mesh.mark('Roof_Gazebos', `Canopy ${i + 1}`);
      const height = 2.28 + rng() * 0.15;
      for (const side of [-1, 1]) {
        for (const end of [-1, 1]) box(side * width * 0.44, end * depth * 0.44, 0, 0.13, 0.13, height, timber);
        box(side * width * 0.44, 0, height - 0.06, 0.13, depth, 0.085, timber);
      }
      for (let across = -depth / 2 + 0.13; across < depth / 2; across += 0.27 + rng() * 0.11)
        box(0, across, height + 0.02, width, 0.10, 0.12, timber);
      box(-width * 0.30, 0, 0, 0.51, Math.min(depth - 0.24, 1.83), 0.46, timber);
      continue;
    }
    mesh.mark('Roof_Gardens', `Garden ${i + 1}`);
    const rows = width > 1.75 && rng() > 0.35 ? 2 : 1,
      size = rows === 2 ? Math.min(0.86, width * 0.32) : width * 0.84,
      base = rng() > 0.48 ? timber : metal;
    for (let row = 0; row < rows; row++) {
      const across = rows === 2 ? (row ? -1 : 1) * (width - size) * 0.46 : 0;
      box(across, 0, 0, size, depth, 0.35, base);
      box(across, 0, 0.35, size * 0.84, depth * 0.89, 0.07, rgb('#827359'));
      for (let along = -depth * 0.37; along < depth * 0.4; along += 0.30 + rng() * 0.24)
        box(across, along, 0.42, size * (0.43 + rng() * 0.31), Math.min(0.28, depth * 0.23),
          0.10 + rng() * 0.42, rgb(planting[Math.floor(rng() * planting.length)]));
    }
  }
}
