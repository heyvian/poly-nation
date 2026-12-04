'use strict';

// Fixtures share a measured furniture strip beside the walking aisle. A
// compact reused shell uses the same objects at the sizes its rooms can fit.
function furnishProgrammeStrip(box, use, width, depth, accent) {
  if (width < 0.41 || depth < 0.65) return;
  const wood = rgb('#bb9d76'), cream = rgb('#e8ded1'), steel = rgb('#576e66'),
    ceramic = rgb('#e4eae5'), blue = rgb('#7aadb8'), foliage = rgb('#779267'),
    dark = rgb('#524355'), rubber = rgb('#aa8b76'), white = rgb('#f0e8d5');
  function put(x, y, z, w, d, h, color) {
    const ww = Math.min(width - 0.035, w), dd = Math.min(depth - 0.045, d);
    if (ww <= 0.025 || dd <= 0.025 || h <= 0.01) return;
    box(clamp(x, ww / 2 + 0.01, width - ww / 2 - 0.01), clamp(y, dd / 2 + 0.01, depth - dd / 2 - 0.01),
      z, ww, dd, h, color);
  }
  const edge = w => width - w / 2 - 0.025;
  function repeat(spacing, draw) {
    const count = Math.max(1, Math.floor(depth / spacing));
    for (let i = 0; i < count; i++) draw(depth * (i + 0.5) / count, depth / count, i);
  }
  function cabinet(at, run, height = 0.86, w = 0.58, color = wood) {
    put(edge(w), at, 0.045, w, run, height - 0.08, color);
    put(edge(w), at, height - 0.04, w + 0.02, run + 0.02, 0.04, cream);
  }
  function seat(x, at, run = 1.12, color = accent, back = true) {
    put(x, at, 0, 0.53, run, 0.29, wood);
    put(x, at, 0.29, 0.57, run, 0.13, color);
    if (back) put(x + 0.225, at, 0.42, 0.12, run, 0.43, color);
  }
  function table(at, run, top = 0.73, w = 0.80, color = wood) {
    const x = edge(w + 0.05);
    for (const side of [-1, 1]) put(x, at + side * run * 0.36, 0.025, Math.min(w * 0.70, 0.42), 0.11, top - 0.066, steel);
    put(x, at, top - 0.044, w, run, 0.044, color);
  }
  function bed(at, run, bunk = false, compact = false) {
    const w = Math.min(width - 0.15, compact || bunk ? 0.94 : 1.46), d = Math.min(run, 2.05), x = edge(w) - 0.08;
    for (const level of (bunk ? [0.21, 1.25] : [0.29])) {
      put(x, at, level - 0.17, w, d, 0.17, wood);
      put(x, at, level, w, d - 0.06, 0.14, accent);
      put(x, at + d * 0.29, level + 0.14, w * 0.66, 0.31, 0.09, cream);
      put(x, at + d / 2, level - 0.065, w, 0.065, 0.43, wood);
    }
    if (bunk) for (const end of [-1, 1])
      put(x, at + end * d * 0.47, 0.04, w + 0.02, 0.065, 1.61, steel);
  }
  function sink(at, run) {
    cabinet(at, run, 0.88);
    put(edge(0.43) - 0.08, at, 0.885, 0.41, Math.min(0.56, run * 0.69), 0.04, ceramic);
    put(edge(0.11), at, 0.925, 0.08, 0.08, 0.12, steel);
  }
  function machine(at, run) {
    cabinet(at, run, 0.98, 0.64, ceramic);
    put(edge(0.64) - 0.322, at, 0.26, 0.033, Math.min(0.46, run * 0.72), 0.47, steel);
    put(edge(0.64) - 0.346, at, 0.31, 0.026, Math.min(0.35, run * 0.55), 0.33, blue);
    put(edge(0.64) - 0.325, at, 0.81, 0.024, run * 0.64, 0.056, steel);
  }
  function basin(at, run, play = false) {
    const w = Math.min(width - 0.08, play ? 1.16 : 0.86), x = edge(w);
    put(x, at, 0, w, run, 0.57, ceramic);
    put(x, at, 0.572, w * 0.77, run * 0.82, 0.02, blue);
    put(edge(0.20), at + run * 0.32, 0.59, 0.10, 0.11, play ? 0.30 : 0.43, steel);
    if (play) put(x, at - run * 0.16, 0.60, w * 0.63, 0.115, 0.09, rubber);
  }
  switch (use) {
    case 'bath':
      if (width > 1.25) {
        put(edge(0.78), depth * 0.66, 0, 0.78, depth * 0.49, 0.065, ceramic);
        put(edge(0.78), depth * 0.44, 0.06, 0.76, 0.042, 1.76, blue);
      }
      put(width > 1.25 ? 0.34 : edge(0.37), depth * 0.76, 0, 0.37, 0.48, 0.43, ceramic);
      sink(depth * 0.21, Math.min(0.53, depth * 0.34));
      break;
    case 'bed': case 'bunk': case 'quiet':
      bed(depth / 2, depth - 0.12, use === 'bunk', use === 'quiet');
      break;
    case 'cubbies': case 'storage': case 'locker': case 'linen': case 'dressing':
      repeat(use === 'cubbies' ? 0.68 : 0.88, (at, span, i) => {
        const h = use === 'cubbies' ? 0.95 : 1.86, run = Math.min(span - 0.045, 0.83);
        cabinet(at, run, h, 0.46, i % 2 ? wood : accent);
        put(edge(0.46) - 0.24, at - run * 0.23, h * 0.59, 0.055, 0.07, 0.065, steel);
      });
      break;
    case 'play-bench': case 'sling': case 'play-salon': {
      // Privacy glazing and the enclosed vestibule keep adult play rooms visually separate.
      const w = Math.min(width - 0.14, 1.16), d = Math.min(depth * 0.57, 1.76), x = edge(w) - 0.045, at = depth * 0.63;
      if (use === 'sling' && width >= 1.35 && depth >= 2.2) {
        for (const side of [-1, 1]) put(x + side * (w / 2 - 0.07), at, 0, 0.073, 0.13, 1.91, steel);
        put(x, at, 1.85, w, 0.11, 0.073, steel);
        for (const side of [-1, 1]) put(x + side * 0.28, at, 0.86, 0.038, 0.073, 0.97, dark);
        put(x, at, 0.79, w * 0.58, Math.min(d, 0.76), 0.12, dark);
      } else {
        table(at, d, use === 'play-salon' ? 0.45 : 0.58, w, dark);
        put(x, at, use === 'play-salon' ? 0.45 : 0.58, w * 0.86, d * 0.93, 0.14, accent);
        put(x, at + d * 0.29, use === 'play-salon' ? 0.58 : 0.69, w * 0.60, 0.31, 0.15, dark);
      }
      const cabinetAt = depth * 0.18, kit = Math.min(0.51, depth * 0.21);
      cabinet(cabinetAt, kit, 1.02, 0.45, dark);
      put(edge(0.31), cabinetAt, 1.02, 0.32, kit * 0.76, 0.035, dark);
      put(edge(0.26), cabinetAt - kit * 0.13, 1.055, 0.25, kit * 0.30, 0.064, accent);
      for (const side of [-1, 1])
        put(edge(0.19) - 0.09 + side * 0.052, cabinetAt + kit * 0.19, 1.054, 0.043, kit * 0.26, 0.028, steel);
      break;
    }
    case 'studio':
      bed(depth * 0.73, depth * 0.43);
      sink(depth * 0.20, Math.min(1.43, depth * 0.32));
      break;
    case 'living': case 'crew': case 'lounge': case 'garden-living': case 'family': case 'reception': case 'consult': case 'flex':
      if (['living', 'crew', 'garden-living'].includes(use) && depth >= 2.15)
        sink(depth * 0.19, Math.min(1.65, depth * 0.31));
      seat(edge(0.61), depth * 0.72, Math.min(1.6, depth * 0.36));
      if (width >= 1.30) put(width * 0.30, depth * 0.69, 0, 0.47, Math.min(0.69, depth * 0.25), 0.43, wood);
      if (use === 'garden-living') {
        put(edge(0.42), depth * 0.49, 0, 0.36, 0.36, 0.36, rubber);
        put(edge(0.42), depth * 0.49, 0.36, 0.31, 0.26, 0.45, foliage);
      }
      break;
    case 'nap':
      repeat(1.42, (at, span) => bed(at, Math.min(1.21, span * 0.83), false, true));
      break;
    case 'play': case 'movement': case 'commons':
      put(width / 2, depth * 0.54, 0.003, width * 0.86, depth * 0.61, 0.028, use === 'commons' ? rgb('#988ba7') : cream);
      seat(edge(0.60), depth * 0.14, Math.min(0.8, depth * 0.21), accent, use !== 'movement');
      if (use !== 'movement') table(depth * 0.65, Math.min(0.83, depth * 0.24), 0.48, 0.67);
      break;
    case 'rinse': case 'lab': case 'treatment': case 'water-play':
      repeat(2.18, (at, span, i) => {
        if (use === 'water-play' || i % 2 === 0) basin(at, span * 0.76, use === 'water-play');
        else sink(at, Math.min(1.32, span * 0.77));
      });
      break;
    case 'sauna': case 'steam': {
      const dry=use==='sauna', liner=rgb(dry ? '#b18b64' : '#6e928b'),
        seat=rgb(dry ? '#c4a47a' : '#90aca0'), run=depth*.68, station=depth*.57;
      put(edge(.075),depth/2,.015,.055,depth-.09,2.04,liner);
      if (dry) for(const [w,y] of [[.83,.30],[.56,.78]]) {
        const x=edge(w);
        for(const end of [-1,1]) put(x,station+end*run*.38,.025,w*.65,.09,y-.025,wood);
        for(let i=0;i<5;i++) put(x+(i/4-.5)*w*.80,station,y,w*.16,run,.055,seat);
      } else {
        put(edge(.68),station,0,.68,run,.42,liner);
        put(edge(.70),station,.42,.70,run,.052,seat);
        for(let j=1;j<4;j++) put(edge(.077),station,.51+j*.35,.062,run,.012,seat);
      }
      // The local exchanger or steam outlet uses clean secondary services.
      const kit=Math.min(.57,depth*.21), entry=depth*.135;
      put(edge(.38),entry,.08,.38,kit,dry?.59:.35,steel);
      for(const [i,ink] of [rgb('#ba7952'),blue].entries()) {
        put(edge(.055),entry+(i-.5)*kit*.6,.19,.043,.045,1.28,ink);
        put(edge(.14),entry+(i-.5)*kit*.6,1.42,.14,.045,.052,ink);
      }
      if (dry) for(let j=0;j<4;j++)
        put(edge(.26)+(j%2)*.12,entry+(j<2 ? -.10 : .10),.663,.10,.12,.064,ceramic);
      break;
    }
    case 'filters': case 'pumps': case 'grow':
      repeat(use === 'grow' ? 1.37 : 2.45, (at, span, i) => {
        if (use === 'grow') {
          cabinet(at, span * 0.82, 0.65, 0.81);
          put(edge(0.82), at, 0.66, 0.72, span * 0.75, 0.17, rubber);
          for (const side of [-1, 1])
            put(edge(0.82), at + side * span * 0.18, 0.83, 0.54, span * 0.23, 0.20 + (i % 3) * 0.085, foliage);
        } else {
          const w = Math.min(width - 0.06, 0.95), d = Math.min(span * 0.65, 1.37), x = edge(w);
          put(x, at, 0, w, d, 0.17, steel);
          put(x, at, 0.17, w * 0.87, d * 0.86, use === 'filters' ? 1.39 : 0.66, i % 2 ? blue : steel);
          put(x, at, use === 'filters' ? 1.56 : 0.83, 0.10, d * 0.64, 0.16, blue);
          if (use === 'pumps') put(edge(0.25), at, 0.77, 0.095, 0.11, 0.59, blue);
        }
      });
      break;
    case 'laundry':
      repeat(0.92, (at, span, i) => i % 3 === 2 ? cabinet(at, span * 0.88) : machine(at, span * 0.91));
      break;
    case 'kitchen':
      repeat(1.26, (at, span, i) => i % 3 === 0 ? sink(at, span * 0.91) : cabinet(at, span * 0.96));
      break;
    case 'gear': case 'repair':
      repeat(1.48, (at, span, i) => {
        cabinet(at, span * 0.91, 0.88, 0.61, steel);
        put(edge(0.14), at, 0.90, 0.13, span * 0.72, 0.63, use === 'gear' ? accent : wood);
        put(edge(0.51), at, 0.92, 0.31, span * 0.28, 0.18, i % 2 ? rubber : blue);
      });
      break;
    case 'exhibit': case 'library':
      repeat(1.65, (at, span, i) => {
        cabinet(at, span * 0.88, use === 'library' ? 1.38 : 0.83, 0.47);
        put(edge(0.21), at, 0.93, 0.12, span * 0.71, 0.62, i % 2 ? accent : blue);
      });
      break;
    default:
      repeat(2.68, (at, span) => {
        const child = use === 'art', display = use === 'shop' || use === 'counter', desk = use === 'office' || use === 'dispatch',
          run = Math.min(1.38, span * 0.60);
        table(at, run, child ? 0.49 : display ? 0.91 : 0.73);
        if (!display && span - run > 0.74) seat(edge(0.72), at - run / 2 - 0.30, 0.40, accent, !child);
        if (desk || use === 'classroom')
          put(edge(0.22), at + run * 0.17, 0.73, 0.10, run * 0.63, 0.34, desk ? steel : white);
      });
  }
}

// Fit rectangular strips into an annular room, away from the central path
// between its threshold and the back wall. Leave a shared-lobby side clear.
function drawFurnishedCoreRoom(mesh, model, room, detail, base, soffit) {
  if (!detail?.secondary) return;
  const angle = (room.start + room.end) / 2, half = (room.end - room.start) / 2,
    inner = room.r + 0.47, edge = Math.min(4.25, inner * Math.tan(Math.min(0.9, half) - 0.018)),
    outer = Math.min(room.R, model.R - (room.facadeFacing ? facadeThickness(model) : 0)) - 0.52,
    radius = Math.sqrt(Math.max(0, outer ** 2 - edge ** 2)), depth = radius - inner,
    across = edge - 0.97, sin = Math.sin(angle), cos = Math.cos(angle);
  if (across < 0.64 || depth < 1.1) return;
  const clearSide = room.sharedLobby && Math.abs(room.sharedLobby.angle - room.start) < 1e-6 ? -1 : 1,
    program = P[room.id].id, accent = rgb(P[room.id].color), key = 'Assembly_Core_Interior_' + program + '_' + detail.use,
    reference = 'L' + (room.f + 1) + ' · ' + detail.name;
  for (const side of room.sharedLobby ? [-clearSide] : [-1, 1]) {
    function furnish(use,start,span) {
      const point = (w,d,y) => {
        const x = side*(.97+w), z = inner+start+d;
        return [z*cos-x*sin,base+y+.009,z*sin+x*cos];
      };
      const box = (w,d,y,width,length,height,color)=>mesh.box(...point(w,d,y),width,height,length,angle,color);
      mesh.mark(key,reference);
      furnishDetailedRoom(mesh,{point,box,mirrored:side<0},
        { use,program,width:across,depth:span,height:soffit-base-.04,accent,reference,location:'Core' });
    }
    if (room.sharedLobby && detail.use === 'commons' && depth >= 4) {
      const split = depth*.49;
      furnish(detail.use,0,split);
      furnish(detail.secondary,split+.15,depth-split-.15);
    } else furnish(room.sharedLobby || side===1 ? detail.use : detail.secondary,0,depth);
  }
}
