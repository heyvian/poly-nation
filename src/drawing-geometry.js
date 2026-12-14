'use strict';

const DRAWING_COMPONENTS = {
  core: ['Core and enclosure', 0.15],
  modules: ['Modules', 0.4],
  docks: ['Dock structures', 0.65],
  circulation: ['Circulation and atrium', 0.5],
  rides: ['Rides and climbing', 0.35],
  site: ['Roof shops and landscape', 1]
};

const DRAWING_DETAIL_PENS = {
  context: { label: 'Site context', width: 0.13, color: '#000000' },
  facade: { label: 'Façade detail', width: 0.13, color: '#000000' },
  interior: { label: 'Interior detail', width: 0.10, color: '#000000' }
};
const DRAWING_GRAFFITI_LABEL = 'Canal graffiti';
const DRAWING_BURIED_SERVICES = /^Site_Infinite_Rinse_(?:Buried_(?:Injection_Header|Injection_Feed|Heat_Loop)|Lower_Core_Recovery|North_Bank_Collection|Bank_Feed_To_Core)$/;

const DRAWING_HATCHES = {
  ground: {
    label: 'Ground cut fill', fill: '#f4ebdc', color: '#000000', width: 0.20,
    styles: { '': 'Automatic · earth hatch in sections', 'earth-pattern': 'Earth hatch',
      hatch: 'Diagonal lines', cross: 'Crosshatch', stipple: 'Sand stipple', solid: 'Solid fill', none: 'None' }
  },
  water: {
    label: 'Water fill', fill: '#e2eef0', color: '#000000', width: 0.15,
    styles: { none: 'None', horizontal: 'Horizontal water lines', waves: 'Water waves',
      hatch: 'Diagonal lines', cross: 'Crosshatch', solid: 'Solid fill' }
  },
  mast: {
    label: 'Mast service-zone fill', fill: '#edf0eb', color: '#8b9b90', width: 0.12, lineOpacity: 55,
    styles: { 'service-dash': 'Short diagonal dashes', hatch: 'Diagonal lines',
      cross: 'Crosshatch', stipple: 'Stipple', solid: 'Solid fill' }
  }
};

const drawingOpacity = value => Number.isFinite(value) ? clamp(value, 0, 100) : 100;

function drawingHatchSettings(saved) {
  return Object.fromEntries(Object.entries(DRAWING_HATCHES).map(([kind, defaults]) => {
    const style = saved?.[kind], color = key => /^#[0-9a-f]{6}$/i.test(style?.[key]) ? style[key] : defaults[key];
    return [kind, { fill: color('fill'), color: color('color'),
      lineOpacity: drawingOpacity(Number.isFinite(style?.lineOpacity) ? style.lineOpacity : defaults.lineOpacity),
      fillOpacity: drawingOpacity(style?.fillOpacity),
      width: Number.isFinite(style?.width) ? clamp(style.width, 0, 2) : defaults.width }];
  }));
}

function drawingDetailSettings(saved) {
  return {
    fitOut: saved?.fitOut !== false,
    finishes: saved?.finishes !== false,
    entourage: saved?.entourage !== false,
    graffitiOpacity: drawingOpacity(saved?.graffitiOpacity),
    pens: Object.fromEntries(Object.entries(DRAWING_DETAIL_PENS).map(([role, defaults]) => {
      const pen = saved?.pens?.[role];
      return [role, {
        width: Number.isFinite(pen?.width) ? clamp(pen.width, 0, 2) : null,
        lineOpacity: drawingOpacity(pen?.lineOpacity), fillOpacity: drawingOpacity(pen?.fillOpacity),
        color: /^#[0-9a-f]{6}$/i.test(pen?.color) ? pen.color : defaults.color
      }];
    }))
  };
}

function drawingGroupDetail({ layer, pick }) {
  const facadeShell = /^(?:Facade_|Modules_L|Assembly_(?:Exterior_Walls|Module_(?:Skin|Roof)))/.test(layer);
  const fitOut = [
    /^Assembly_(?:Core_Interior_|Module_Interior_(?!Partitions|Door_Joinery|Finish|Process_Floor)|Atrium_(?:Accent_|Sconce_))/,
    /^Circulation_L\d+_Shared_(?:Furniture|Nook_Benches|Planting|Paper_Pendant)/,
    /^Atrium_(?:Filter_(?:Bench|Bed_(?:.*Planting|Gravel)|Fountain|Inlet_Nozzle)|.*_Water_Ripples)/,
    /^Infinite_Rinse_Pool_(?:Supply|Return|Trailing_Plants)/
  ].some(pattern => pattern.test(layer));
  const context = /^(?:Site[ _]|(?:Entrance|Opposite_Lobby|Public)_Plaza_|Crane_Cycle_Transfer_Barge|People|Visitors|Reference)/.test(layer) &&
    !/^Site_(?:Foundation|Transfer|Core_Transfer|Mast_|Snow_On_Top_Modules$|Roof_Promenade_Snow$)/.test(layer);
  const facade = pick?.drawingFacadeDetail ||
    /^(?:Dock_(?:Closure|Weather)|Assembly_Module_(?:Windows|Entry|Auto_Door|Private_Door)|Assembly_Lobby_(?:Glazing|Door|Auto_Door)|Module_Solar_Panels|Infinite_Rinse_Slide_Facade_Flange)/.test(layer);
  const interior = fitOut ||
    /^(?:Assembly_(?:Room_Partitions|Module_(?:Interior_|Plan_Door)|Core_(?:Room_Door|Atrium_Window))|Atrium_Room_Timber|Infinite_Rinse_Pool_(?:Supply|Return))/.test(layer);
  const entourage = pick?.entourage ||
    /^(?:People|Visitors|Entrance_Plaza_(?:Plant|Tree|Seating)|Site_(?:Landscape_|.*(?:Furniture|Planting|Winter_Equipment|Moored_Boats|Rescue_Boat|Canal_Public_Travel)))/.test(layer);
  return { role: context ? 'context' : facade ? 'facade' : interior ? 'interior' : '', facadeShell, fitOut, entourage,
    graffiti: layer.startsWith('Site_Canal_Graffiti_'), buriedService: DRAWING_BURIED_SERVICES.test(layer) };
}

// Model layer names cover both Massing and Build. Map them to the same drawing categories.
function drawingComponent(layer) {
  if (/^Site_(Foundation|Transfer)/.test(layer)) return 'core';
  if (/^Site_(Access_|Canal_Lookout_|Firehall_(?:Boat_Core_Joint|Quay_(?:Stair|Lift)))/.test(layer)) return 'circulation';
  if (/^Site_Firehall_/.test(layer)) return 'core';
  if (/^(Swing_|Climbing_|Infinite_Rinse_(Water_Slide|Slide_))/.test(layer)) return 'rides';
  if (/^(Dock|Assembly_Dock|Crane_)/.test(layer)) return 'docks';
  if (/^(Modules_|Module_Balconies|Senior_Care_Laundry|Assembly_Module|Assembly_Open|Site_Snow_On_Top_Modules$)/.test(layer))
    return 'modules';
  if (
    /^(Corridor|Circulation|Lobby|Atrium|Assembly_(Atrium|Greenhouse)|Roof_(Lift|Pedestrian)|Infinite_Rinse_)/.test(
      layer
    )
  )
    return 'circulation';
  if (/^(Core_|Facade_|Assembly_)/.test(layer)) return 'core';
  return 'site';
}

function drawingOutlineBody({ layer, name }) {
  // Separate pods by storey and dock. Keep a pod's balcony and skin in the same body.
  if (/^(Modules|Module_Balconies|Assembly_Open)_/.test(layer))
    return `Module ${layer.match(/_L(\d+)(?:_|$)/)[1]}/${name}`;
  if (/^Assembly_Module_(Skin|Chassis|Entry|Dock_Collar)$/.test(layer)) return `Module ${name}`;
  if (/^Infinite_Rinse_(Water_Slide|Slide_(Wall_Sleeve|Flang|Flashing|Bolt))/.test(layer))
    return 'Slide';
  if (/^Swing_(Tower|Crown|Boarding_Platform)/.test(layer)) return 'Swing tower';
  if (/^Crane_(Traveling_Gantry|Hoist|Transfer_Carriage|Lifting_Jaws)/.test(layer)) return 'Traveling module gantry';
  if (/^Climbing_L\d+_Wall$/.test(layer)) return 'Climbing wall';
  if (layer === 'Climbing_Atrium_Wall') return 'Atrium climbing wall';
  if (layer === 'Atrium_Mast_Timber_CLT') return `Mast CLT / ${name}`;
  if (/^Roof_Commercial_Retail/.test(layer)) return name;
  if (/^(Atrium_(Glass|Roof_Ridge)|Assembly_Greenhouse)/.test(layer)) return 'Atrium roof';
  if (
    /^(Core_|Facade_|Roof_Public_Deck|Assembly_(Foundation|Floor_|Roof_Deck|Exterior_(?:Walls|Slab_Edge)|Atrium_Slab_Edge|Room_Partitions|Ring_Beams|Columns|Roof_Framing))/.test(
      layer
    )
  )
    return 'Core';
  return '';
}

// The common one- and two-face edges stay in a packed array. Non-manifold intersections
// retain every additional face in their original insertion order.
function* drawingEdges(data, count, faces, extraFaces) {
  for (let index = 0; index < count; index++) {
    const at = index * 4, adjacent = [faces[data[at + 2]]], second = data[at + 3], extra = extraFaces.get(index);
    if (second) adjacent.push(faces[second - 1]);
    if (extra) for (const face of extra) adjacent.push(faces[face]);
    yield { start: data[at], end: data[at + 1], faces: adjacent };
  }
}

function drawingMastBore(backing, points) {
  if (!backing.length) return null;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity,
    bottom = Infinity, top = -Infinity;
  for (const { a, b, c } of backing) for (const i of [a, b, c]) {
    const [x, y, z] = points[i];
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  }
  const x0 = (minX + maxX) / 2, z0 = (minZ + maxZ) / 2, rim = new Set();
  // Take the actual facet positions from the inward-facing side of the timber
  // liner. The truss projects beyond the liner and cannot define the service zone.
  for (const { a, b, c, normal: [nx, ny, nz] } of backing) {
    if (Math.abs(ny) > 1e-6) continue;
    const [x, , z] = points[a];
    if ((x - x0) * nx + (z - z0) * nz >= 0) continue;
    for (const i of [a, b, c])
      if (Math.abs(points[i][1] - top) < 1e-6) rim.add(i);
  }
  const angle = ([x, , z]) => Math.atan2(z - z0, x - x0),
    ring = [...rim].map(i => points[i]).sort((a, b) => angle(a) - angle(b));
  return ring.length >= 3 && top > bottom ? { ring, bottom, top } : null;
}

// Weld drawing vertices so silhouettes and creases can be found across adjacent faces.
function drawingGeometry(mesh, model, { include = () => true, component = drawingComponent } = {}) {
  const groups = mesh.groups,
    first = groups.findIndex((group) => group.layer !== 'Reference'),
    parts = groups.map((group) => include(group) ? component(group.layer) : null),
    details = groups.map(drawingGroupDetail),
    waterParts = groups.map(({ layer, pick }) => {
      if (layer === 'Site canal bed' || layer === 'Site moat bed') return { groundBed: layer.split(' ')[1] };
      const canal = /^Site (canal|moat|Bow River) (?:water|ice|wheel opening)$/.exec(layer);
      if (canal) return { water: canal[1] };
      if (/^(?:Atrium_(?:Filter|Bathing)_Water|Crane_Moat_Water)$/.test(layer))
        return { water: 'surface', waterDepth: pick?.drawingWaterDepth };
      return null;
    }),
    groundCovers = groups.map(({ layer }) => /^Site_(?:District_Paths$|Access_(?:Lobby_Walks|Mapped_Path_Tie|Ramps|Stairs|Moat_Approaches)|Public_Path_Edges|Public_Realm_(?:Terraces|Parcel_Path_Rooms)|Climbing_Wall_Public_Plaza|Entrance_Plaza|Canal_Concrete_|Attraction_Bank_Retaining_Walls|Firehall_Boat_Foundations|Foundation_Platform)/.test(layer)),
    canalConcrete = groups.map(({ layer }) => /^Site_Canal_Concrete_(?:Walls|Footings|Details)$/.test(layer)),
    surfaceFinish = groups.map(({ layer }) => /^Site_(?:Canal_Graffiti|District_Path_(?:Grain|Joints)|Public_Path_Grain|District_Pedestrian_Bridge_Deck_Joints)/.test(layer)),
    textureLayers = groups.map(({ layer }) => /^Assembly_Module_Interior_(?:Finish|Process_Floor)$/.test(layer)),
    points = [],
    faces = [],
    mastBacking = [],
    edgeIndices = new Map(),
    extraFaces = new Map(),
    lines = [],
    indices = new Map(), entourage = new Map(), planDoors = new Map(),
    // An incoming vertex is ten scalars. This stride exceeds every possible welded point index.
    edgeStride = (mesh.solid.length + mesh.glass.length + mesh.lines.length) / 10,
    numericEdges = edgeStride * edgeStride <= Number.MAX_SAFE_INTEGER,
    colors = new Map();
  let edgeData = new Uint32Array(1024), edgeCount = 0, normal, color;
  for (const [i,group] of groups.entries()) {
    if (parts[i] && group.layer === CORE_ROOM_DOOR_SYMBOL) {
      const symbolY = mesh.lines[group.lines+1];
      planDoors.set(group.name,{ low:symbolY-.035,high:symbolY-.035+group.pick.doorHeight });
    }
  }
  const loose = groups.map(({layer,pick}) => pick?.entourage || /^(?:Site_Firehall_(?:Rescue_Boat|Winter_Boat_Storage)|Crane_Cycle_Transfer_Barge|Site_(?:Canal_Public_Travel|Canal_Moored_Boats)|People|Visitors)(?:_|$)/.test(layer));
  function rememberGroup(group, vertices) {
    if (!loose[group]) return;
    if (!entourage.has(group)) entourage.set(group,new Set());
    for (const vertex of vertices) entourage.get(group).add(vertex);
  }
  const bodies = new Map();
  const bodyIds = groups.map((group) => {
    const body = drawingOutlineBody(group);
    if (!body) return 0;
    if (!bodies.has(body)) bodies.set(body, bodies.size + 1);
    return bodies.get(body);
  });
  function sameVertex(vertex, x, y, z) {
    const point = points[vertex];
    return Math.round(point[0] * 10000) === x && Math.round(point[1] * 10000) === y &&
      Math.round(point[2] * 10000) === z;
  }
  function vertex(data, at) {
    const x = Math.round(data[at] * 10000), y = Math.round(data[at + 1] * 10000),
      z = Math.round(data[at + 2] * 10000),
      key = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791),
      stored = indices.get(key), index = points.length;
    if (stored !== undefined) {
      if (Array.isArray(stored)) {
        const equal = stored.find(vertex => sameVertex(vertex, x, y, z));
        if (equal !== undefined) return equal;
        stored.push(index);
      } else {
        if (sameVertex(stored, x, y, z)) return stored;
        indices.set(key, [stored, index]);
      }
    } else {
      indices.set(key, index);
    }
    points.push([data[at], data[at + 1], data[at + 2]]);
    return index;
  }
  function addEdge(start, end, face) {
    const low = Math.min(start, end), high = Math.max(start, end),
      key = numericEdges ? low * edgeStride + high : `${low}:${high}`,
      existing = edgeIndices.get(key);
    if (existing === undefined) {
      const at = edgeCount * 4;
      if (at === edgeData.length) {
        const expanded = new Uint32Array(edgeData.length * 2);
        expanded.set(edgeData);
        edgeData = expanded;
      }
      edgeData[at] = start;
      edgeData[at + 1] = end;
      edgeData[at + 2] = face;
      edgeIndices.set(key, edgeCount++);
      return;
    }
    const second = existing * 4 + 3;
    if (!edgeData[second]) edgeData[second] = face + 1;
    else {
      if (!extraFaces.has(existing)) extraFaces.set(existing, []);
      extraFaces.get(existing).push(face);
    }
  }
  if (first < 0) return { points, faces, edges: [], lines };
  function groupAt(kind) {
    // The mesh stores layer boundaries as offsets into vertex buffers, one range per kind.
    let index = first;
    return (offset) => {
      while (groups[index + 1]?.[kind] <= offset) index++;
      return index;
    };
  }
  for (const kind of ['solid', 'glass']) {
    const data = mesh[kind];
    const groupAtOffset = groupAt(kind);
    for (let i = groups[first][kind]; i < data.length; i += 30) {
      const group = groupAtOffset(i);
      if (!parts[group]) continue;
      const a = vertex(data, i),
        b = vertex(data, i + 10),
        c = vertex(data, i + 20),
        texture = kind === 'solid' && (textureLayers[group] || mesh.textureFaces?.has(i));
      if (a === b || b === c || c === a) continue;
      if (!normal || normal[0] !== data[i + 3] || normal[1] !== data[i + 4] || normal[2] !== data[i + 5])
        normal = [data[i + 3], data[i + 4], data[i + 5]];
      if (!color || color[0] !== data[i + 6] || color[1] !== data[i + 7] || color[2] !== data[i + 8]) {
        const key = `${data[i + 6]},${data[i + 7]},${data[i + 8]}`;
        color = colors.get(key);
        if (!color) {
          color = [data[i + 6], data[i + 7], data[i + 8]];
          if (colors.size < 4096) colors.set(key, color);
        }
      }
      const face = {
        a, b, c,
        normal,
        color,
        component: parts[group],
        drawingDetail: details[group],
        body: bodyIds[group],
        glazing: kind === 'glass',
        cutGroup: kind === 'solid' && !texture && !surfaceFinish[group] && !loose[group] && !groups[group].layer.startsWith('Site ') &&
          !/Assembly_Module_Interior_(?!Partitions|Door_Joinery)/.test(groups[group].layer) ? group : null
      };
      if (loose[group]) {
        face.entourage = group;
        rememberGroup(group, [a, b, c]);
      }
      if (groups[group].layer === 'Site terrain' || groups[group].layer === 'Site pool excavation bed') face.ground = true;
      if (groups[group].layer === 'Site terrain') face.exposedTerrain = true;
      if (groundCovers[group]) face.groundCover = true;
      if (canalConcrete[group]) face.canalConcrete = true;
      if (groups[group].layer === 'Assembly_Core_Lift_Shaft') face.liftShaft = true;
      if (groups[group].drawingInteriorProxy) face.interiorProxy = groups[group].drawingInterior;
      if (waterParts[group]) Object.assign(face, waterParts[group]);
      if (groups[group].layer === CORE_ROOM_DOOR) face.planDoor = planDoors.get(groups[group].name);
      if (groups[group].layer === 'Assembly_Core_Atrium_Window_Glazing') face.interiorWindow = true;
      if (surfaceFinish[group]) face.surfaceFinish = true;
      if (texture) face.texture = true;
      if (groups[group].layer === 'Atrium_Mast_Timber_Backing') mastBacking.push(face);
      const faceIndex = faces.push(face) - 1;
      // DEM triangles occlude geometry and carry color. Their contours and shoreline
      // strokes are supplied by Site, so the triangulation never becomes drawing ink.
      // Painted and cast surface details contribute to the wash without outlining every fleck.
      if (surfaceFinish[group] || groups[group].layer.startsWith('Site ') || groups[group].layer === 'Site_District_Paths') continue;
      addEdge(a, b, faceIndex);
      addEdge(b, c, faceIndex);
      addEdge(c, a, faceIndex);
    }
  }
  edgeIndices.clear();
  const groupAtLine = groupAt('lines');
  for (let i = groups[first].lines; i < mesh.lines.length; i += 20) {
    const group = groupAtLine(i), component = parts[group];
    if (!component) continue;
    const a = vertex(mesh.lines, i),
      b = vertex(mesh.lines, i + 10);
    if (a !== b) {
      rememberGroup(group,[a,b]);
      const planDoor = groups[group].layer === CORE_ROOM_DOOR_SYMBOL ? planDoors.get(groups[group].name) : undefined;
      lines.push({ a, b, component, drawingDetail: details[group], texture: mesh.textureStrokes?.has(i), surfaceFinish:surfaceFinish[group],
        entourage:loose[group] ? group : undefined, planDoor });
    }
  }
  const interiors = [];
  for (const [i, group] of groups.entries()) if (parts[i]) {
    if (group.drawingInterior) interiors.push(group.drawingInterior);
    if (group.drawingInteriors) interiors.push(...group.drawingInteriors);
  }
  return { points, faces, interiors, interiorDry: mesh.drawingInteriorDry,
    hasGraffiti: details.some((detail, i) => parts[i] && detail.graffiti),
    hasBuriedServices: details.some((detail, i) => parts[i] && detail.buriedService),
    mastBore: drawingMastBore(mastBacking, points), groundGrade: mesh.drawingGroundGrade, edges: { length: edgeCount,
    [Symbol.iterator]: drawingEdges.bind(null, edgeData, edgeCount, faces, extraFaces) },
    lines, model, entourage };
}

// A plane keeps coordinates with a signed distance of zero or less.
const drawingDistance = (p, plane) =>
  p[0] * plane.x + p[1] * plane.y + p[2] * plane.z - plane.level;
const drawingMix = (a, b, t) =>
  a.map((coordinate, axis) => coordinate + (b[axis] - coordinate) * t);

function clipDrawingPolygon(polygon, plane) {
  const clipped = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length],
      da = drawingDistance(a, plane),
      db = drawingDistance(b, plane);
    if (da <= 1e-7) clipped.push(a);
    if ((da < -1e-7 && db > 1e-7) || (da > 1e-7 && db < -1e-7))
      clipped.push(drawingMix(a, b, da / (da - db)));
  }
  return clipped;
}

function clipDrawingLine(start, end, planes) {
  let a = start,
    b = end;
  for (const plane of planes) {
    const da = drawingDistance(a, plane),
      db = drawingDistance(b, plane);
    if (da > 1e-7 && db > 1e-7) return null;
    if (da > 1e-7) a = drawingMix(a, b, da / (da - db));
    else if (db > 1e-7) b = drawingMix(a, b, da / (da - db));
  }
  return [a, b];
}

// The depth buffer hides linework behind the geometry while the strokes remain vector paths.
function rasterDrawingFace(depth, width, height, a, b, c, pixels, color, outline, body, gradient, alpha = 1,
  detail, opacity, shadow, resolution = 1, paintDepth, owners, faceId) {
  const ax = a[0] * resolution, ay = a[1] * resolution,
    bx = (b[0] - a[0]) * resolution,
    by = (b[1] - a[1]) * resolution,
    cx = (c[0] - a[0]) * resolution,
    cy = (c[1] - a[1]) * resolution,
    denominator = bx * cy - by * cx;
  if (Math.abs(denominator) < 1e-7) return;
  const dzB = b[2] - a[2],
    dzC = c[2] - a[2],
    dzDx = (dzB * cy - by * dzC) / denominator,
    dzDy = (bx * dzC - dzB * cx) / denominator,
    left = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))),
    right = Math.min(width - 1, Math.ceil(ax + Math.max(0, bx, cx))),
    top = Math.max(0, Math.floor(ay + Math.min(0, by, cy))),
    bottom = Math.min(height - 1, Math.ceil(ay + Math.max(0, by, cy))),
    mask = color === null;
  if (left > right || top > bottom) return;
  for (let y = top; y <= bottom; y++) {
    const dy = y + 0.5 - ay;
    for (let x = left; x <= right; x++) {
      const dx = x + 0.5 - ax,
        u = (dx * cy - dy * cx) / denominator,
        v = (bx * dy - by * dx) / denominator;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = a[2] + u * dzB + v * dzC,
        i = y * width + x;
      // Keep the closest principal body independently. Site furniture and trim still occlude
      // lines in the main depth buffer but cannot punch little holes in the building silhouette.
      if (outline && z > outline.depth[i]) {
        outline.depth[i] = z;
        outline.owner[i] = body;
      }
      const visible = z > depth[i];
      if (visible) {
        if (alpha === 1) depth[i] = z;
        if (owners) owners[i] = faceId;
        if (gradient) {
          gradient.x[i] = dzDx;
          gradient.y[i] = dzDy;
        }
      }
      if (pixels && (paintDepth ? z > paintDepth[i] : visible)) {
        if (paintDepth) paintDepth[i] = z;
        if (mask) {
          pixels[i] = 255;
          continue;
        }
        const offset = i * 4, tone = (detail ? renderSurfaceTone(detail,u,v) : 1) *
          (shadow ? renderShadowTone(shadow,u,v) : 1);
        if (alpha === 1) {
          pixels[offset] = color[0]*tone;
          pixels[offset + 1] = color[1]*tone;
          pixels[offset + 2] = color[2]*tone;
        } else {
          const coverage = opacity ? opacity[0]*(1-u-v)+opacity[1]*u+opacity[2]*v : alpha, remaining = 1 - coverage;
          pixels[offset] = coverage * color[0]*tone + remaining * pixels[offset];
          pixels[offset + 1] = coverage * color[1]*tone + remaining * pixels[offset + 1];
          pixels[offset + 2] = coverage * color[2]*tone + remaining * pixels[offset + 2];
        }
        pixels[offset + 3] = 255;
      }
    }
  }
}

function trimDrawingFace(triangle, clips) {
  let polygon = triangle;
  for (const plane of clips) {
    polygon = clipDrawingPolygon(polygon, plane);
    if (polygon.length < 3) break;
  }
  return polygon;
}

function readDrawingTriangle(face, points, triangle) {
  const { a, b, c, vertices } = face;
  triangle[0] = points[a ?? vertices[0]];
  triangle[1] = points[b ?? vertices[1]];
  triangle[2] = points[c ?? vertices[2]];
  return triangle;
}

// Partition a face into non-overlapping pieces outside convex regions.
function outsideDrawingRegions(polygon, regions) {
  let pieces = [polygon];
  for (const region of regions) {
    pieces = pieces.flatMap(face => {
      if (trimDrawingFace(face,region).length < 3) return [face];
      let inside = face;
      const outside = [];
      for (const plane of region) {
        const { x,y,z,level } = plane,
          piece = clipDrawingPolygon(inside,{ x:-x,y:-y,z:-z,level:-level });
        if (piece.length >= 3) outside.push(piece);
        inside = clipDrawingPolygon(inside,plane);
        if (inside.length < 3) break;
      }
      return outside;
    });
  }
  return pieces;
}

function drawingFaceColor(face, sun, washLightness) {
  const shade = 0.82 + 0.18 * Math.abs(dot(face.normal, sun));
  // Keep the wash light enough for the architectural strokes and section cuts to read over it.
  return face.color.map((channel) => (washLightness + (1 - washLightness) * channel * shade) * 255);
}

function rasterDrawingPolygon(depth, width, height, polygon, pixels, color, outline, body, gradient, resolution = 1,
  paintDepth, inkVisibility) {
  for (let i = 1; i + 1 < polygon.length; i++) {
    const a = polygon[0], b = polygon[i], c = polygon[i + 1], faceId = inkVisibility?.add(a, b, c);
    rasterDrawingFace(
      depth,
      width,
      height,
      a,
      b,
      c,
      pixels,
      color,
      outline,
      body,
      gradient,
      1,
      undefined,
      undefined,
      undefined,
      resolution,
      paintDepth,
      inkVisibility?.owners,
      faceId
    );
  }
}

// Use the visible faces to distinguish an exterior silhouette from a seam between assemblies.
function drawingBoundary(owner, width, height, from, to, bodies, resolution) {
  function bodyAt(x, y) {
    const column = Math.floor(x),
      row = Math.floor(y);
    return column >= 0 && column < width && row >= 0 && row < height
      ? owner[row * width + column]
      : 0;
  }
  const dx = to[0] - from[0],
    dy = to[1] - from[1],
    length = Math.hypot(dx, dy),
    xOffset = (-dy * 1.2) / length,
    yOffset = (dx * 1.2) / length;
  let silhouette = 0,
    component = 0;
  // Vote along the visible stroke to avoid promoting spurious one-pixel seams near corners.
  for (const fraction of [0.2, 0.5, 0.8]) {
    const x = from[0] + dx * fraction,
      y = from[1] + dy * fraction;
    const a = bodyAt(x * resolution + xOffset, y * resolution + yOffset),
      b = bodyAt(x * resolution - xOffset, y * resolution - yOffset);
    if (a === b || (!bodies.includes(a) && !bodies.includes(b))) continue;
    component++;
    if (!a || !b) silhouette++;
  }
  return silhouette >= 2 ? 'silhouette' : component >= 2 ? 'component' : '';
}

// Trace only boundaries between visible colours. Shared edges use the same grid, and tracing
// with the filled side on the right gives any holes the opposite winding from the outline.
function simplifyDrawingFillLoop(points, junctions, stride) {
  if (points.length < 3) return points;
  // Use the same two anchors for a closed boundary viewed from either colour.
  if (!junctions.length) {
    let first = 0, last = 0;
    for (let i = 1; i < points.length; i++) {
      if (points[i] < points[first]) first = i;
      if (points[i] > points[last]) last = i;
    }
    junctions.push(Math.min(first, last), Math.max(first, last));
  } else if (junctions.length === 1) {
    let opposite = junctions[0] === 0 ? 1 : 0;
    for (let i = 0; i < points.length; i++)
      if (i !== junctions[0] && points[i] < points[opposite]) opposite = i;
    junctions.push(opposite);
    junctions.sort((a,b) => a - b);
  }
  const output = [];
  for (let i = 0; i < junctions.length; i++) {
    const from = junctions[i], to = junctions[i + 1] ?? points.length + junctions[0],
      length = to - from + 1, reverse = points[from] > points[to % points.length],
      at = j => points[(reverse ? to - j : from + j) % points.length];
    if (length <= 2) {
      output.push(points[from]);
      continue;
    }
    // Simplify each shared boundary in a canonical direction. Both fills then
    // use the same vertices and keep their junction with any third fill fixed.
    const keep = new Uint8Array(length), pending = [0, length - 1],
      threshold = length <= 4 ? 0.69 ** 2 : 0.76 ** 2;
    keep[0] = keep[length - 1] = 1;
    while (pending.length) {
      const end = pending.pop(), start = pending.pop(), a = at(start), b = at(end),
        ax = a % stride, ay = Math.floor(a / stride), dx = b % stride - ax, dy = Math.floor(b / stride) - ay,
        distance = dx * dx + dy * dy;
      let farthest = threshold, split = -1;
      for (let j = start + 1; j < end; j++) {
        const point = at(j), x = point % stride - ax, y = Math.floor(point / stride) - ay,
          t = distance ? clamp((x * dx + y * dy) / distance, 0, 1) : 0,
          error = (x - dx * t) ** 2 + (y - dy * t) ** 2;
        if (error > farthest) {
          farthest = error;
          split = j;
        }
      }
      if (split > start) {
        keep[split] = 1;
        pending.push(start, split, split, end);
      }
    }
    for (let j = 0; j < length - 1; j++)
      if (keep[reverse ? length - 1 - j : j]) output.push(points[(from + j) % points.length]);
  }
  return output.length >= 3 ? output : points;
}

function drawingFillFaceIndex(width, height) {
  const owners = new Uint32Array(width * height), faces = [null];
  return { owners, add: (a,b,c) => faces.push({a,b,c})-1, faceAt: id => faces[id] };
}

function alignDrawingFillCorner(point, stride, height, colors, resolution, { owners, faceAt }) {
  const column = point % stride, row = Math.floor(point / stride), width = stride - 1,
    x = column / resolution, y = row / resolution, half = .5 / resolution;
  if (!row || !column || row === height || column === width) return [x,y];
  const pixel = row * width + column,
    around = [pixel-width-1,pixel-width,pixel,pixel-1], labels = around.map(i => colors[i]),
    first = labels[0], second = labels.find(label => label !== first);
  // Keep the endpoints of colour junctions fixed so adjoining paths use the same corner.
  if (second === undefined || labels.some(label => label !== first && label !== second)) return [x,y];
  const ox = [-half,half,half,-half], oy = [-half,-half,half,half];
  const limit = (.8/resolution) ** 2;
  let result = [x,y], best = limit, front = -Infinity;
  const tried = new Set();
  function tryFace(id) {
    if (tried.has(id)) return;
    tried.add(id);
    const face = faceAt(id);
    if (!face) return;
    for (const [a,b] of [[face.a,face.b],[face.b,face.c],[face.c,face.a]]) {
      const dx = b[0]-a[0], dy = b[1]-a[1], length = dx*dx+dy*dy;
      if (length < 1e-10) continue;
      const t = clamp(((x-a[0])*dx+(y-a[1])*dy)/length,0,1),
        px = a[0]+t*dx, py = a[1]+t*dy, depth = a[2]+t*(b[2]-a[2]), distance = (x-px)**2+(y-py)**2;
      if (distance >= limit || depth < front-1e-5 || depth <= front+1e-5 && distance >= best) continue;
      const sides = labels.map((label,i) => (label === first ? 1 : -1) *
        (dx*(y+oy[i]-a[1])-dy*(x+ox[i]-a[0])));
      if (sides.some(side => side > 1e-7) && sides.some(side => side < -1e-7)) continue;
      result = [px,py];
      best = distance;
      front = depth;
    }
  }
  for (const i of around) tryFace(owners[i]);
  if (result[0] === x && result[1] === y) {
    // The four samples can all miss the triangle on one side of a surface's
    // internal tessellation edge. Check the surrounding ring for that face.
    for (let r = Math.max(0,row-2); r < Math.min(height,row+2); r++)
      for (let c = Math.max(0,column-2); c < Math.min(width,column+2); c++) {
        const i = r*width+c;
        if (colors[i] === first || colors[i] === second) tryFace(owners[i]);
      }
  }
  return result;
}

function traceDrawingFills(pixels, width, height, resolution, visibility) {
  const stride = width + 1,
    steps = [1, stride, -1, -stride],
    size = width * height,
    singleColour = pixels.length === size,
    // Rasterized colour fills use either four untouched bytes or RGBA.
    colors = singleColour ? pixels : new Uint32Array(pixels.buffer, pixels.byteOffset, size),
    edges = new Uint8Array(size),
    boundaries = new Map(),
    offsets = [0, 1, stride + 1, stride];
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const color = colors[i];
      if (!color) continue;
      edges[i] =
        (y === 0 || colors[i - width] !== color ? 1 : 0) |
        (x + 1 === width || colors[i + 1] !== color ? 2 : 0) |
        (y + 1 === height || colors[i + width] !== color ? 4 : 0) |
        (x === 0 || colors[i - 1] !== color ? 8 : 0);
    }
  }
  function edgePixel(corner, direction, color) {
    const x = corner % stride - Number(direction === 1 || direction === 2),
      y = Math.floor(corner / stride) - Number(direction >= 2);
    if (x < 0 || x >= width || y < 0 || y >= height) return -1;
    const at = y * width + x;
    return colors[at] === color && (edges[at] & (1 << direction)) ? at : -1;
  }
  const aligned = !singleColour && visibility && new Map(), coordinate = value => Math.round(value * 100) / 100;
  function position(point) {
    if (!aligned) return `${coordinate((point % stride) / resolution)} ${coordinate(Math.floor(point / stride) / resolution)}`;
    if (!aligned.has(point)) {
      const [x,y] = alignDrawingFillCorner(point,stride,height,colors,resolution,visibility);
      aligned.set(point,`${coordinate(x)} ${coordinate(y)}`);
    }
    return aligned.get(point);
  }
  function adjoiningColour(pixel, direction) {
    if (direction === 0) return pixel < width ? 0 : colors[pixel - width];
    if (direction === 1) return pixel % width === width - 1 ? 0 : colors[pixel + 1];
    if (direction === 2) return pixel + width >= size ? 0 : colors[pixel + width];
    return pixel % width === 0 ? 0 : colors[pixel - 1];
  }
  function diagonalJunction(point) {
    const x = point % stride, y = Math.floor(point / stride), i = y * width + x;
    return x > 0 && x < width && y > 0 && y < height &&
      colors[i] !== colors[i - 1] && colors[i] === colors[i - width - 1] && colors[i - 1] === colors[i - width];
  }
  // Store the remaining edges as four bits per pixel. This keeps the trace bounded for
  // dense surfaces and avoids a separate heap entry for every exposed pixel edge.
  for (let i = 0; i < size; i++) {
    if (!edges[i]) continue;
    const color = colors[i], corner = Math.floor(i / width) * stride + i % width;
    for (let start = 0; start < steps.length; start++) {
      if (!(edges[i] & (1 << start))) continue;
      const origin = corner + offsets[start], points = [origin], junctions = [],
        firstAdjoining = singleColour ? 0 : adjoiningColour(i, start);
      let adjoining = firstAdjoining;
      let point = origin, pixel = i, direction = start;
      while (pixel >= 0) {
        edges[pixel] &= ~(1 << direction);
        point += steps[direction];
        if (point === origin) {
          if (!singleColour && (adjoining !== firstAdjoining || diagonalJunction(origin))) junctions.unshift(0);
          break;
        }
        // Prefer turning right at a diagonal touch so touching regions get separate loops.
        const right = (direction + 1) % 4, left = (direction + 3) % 4;
        let next = right;
        pixel = edgePixel(point, next, color);
        if (pixel < 0) {
          next = direction;
          pixel = edgePixel(point, next, color);
        }
        if (pixel < 0) {
          next = left;
          pixel = edgePixel(point, next, color);
        }
        const nextAdjoining = singleColour ? 0 : adjoiningColour(pixel, next),
          junction = !singleColour && (nextAdjoining !== adjoining || diagonalJunction(point));
        if (junction) junctions.push(points.length);
        if (next !== direction || junction) points.push(point);
        adjoining = nextAdjoining;
        direction = next;
      }
      if (!boundaries.has(color)) boundaries.set(color, []);
      const contour = singleColour ? points : simplifyDrawingFillLoop(points, junctions, stride);
      boundaries.get(color).push('M' + contour.map(position).join('L') + 'Z');
    }
  }
  return [...boundaries].map(([color, paths]) => {
    const rgba = singleColour ? [0, 0, 0, 255] : new Uint8Array(new Uint32Array([color]).buffer),
      [r, g, b, alpha] = rgba,
      fill = '#' + [r, g, b].map(channel => channel.toString(16).padStart(2, '0')).join('');
    return { fill, opacity: alpha / 255, d: paths.join('') };
  });
}

// Limit the temporary visibility and colour buffers while preserving paper coordinates.
const DRAWING_PREVIEW_PIXELS = 2_000_000;
const DRAWING_EXPORT_PIXELS = 3_000_000;
function drawingRasterSize(width, height, maxPixels, targetResolution) {
  const resolution = Math.min(targetResolution, Math.sqrt(maxPixels / (width * height)));
  return { resolution, columns: Math.max(1, Math.floor(width * resolution)),
    rows: Math.max(1, Math.floor(height * resolution)) };
}

// Line visibility still uses the physical model. Adjusted material roles have their own
// depths so their wash can show surfaces behind it, including fully transparent roles.
function drawingWashLayers(pixels, pens) {
  if (!pixels) return null;
  const adjusted = Object.entries(pens).filter(([, pen]) => pen.fillOpacity < 100);
  if (!adjusted.length) return null;
  const size = pixels.length / 4,
    newDepth = () => new Float32Array(size).fill(-Infinity),
    base = { pixels, depth: newDepth() },
    byRole = Object.fromEntries(adjusted.map(([role, { fillOpacity }]) => [
      role, fillOpacity > 0 ? { pixels: new Uint8ClampedArray(pixels.length), depth: newDepth(), opacity: fillOpacity / 100 } : null
    ])),
    layers = Object.values(byRole).filter(Boolean);
  return { base, byRole, layers };
}

function compositeDrawingWash({ base, layers, byRole }) {
  if (!layers.length) return;
  const { context, graffiti } = byRole;
  const paintOpacity = context && graffiti ? graffiti.opacity / context.opacity : 0;
  for (let i = 0, offset = 0; i < base.depth.length; i++, offset += 4) {
    const floor = base.depth[i];
    // Paint on a faded wall shades the wall's colour while sharing its fill opacity.
    if (paintOpacity && context.depth[i] >= floor && context.depth[i] > -Infinity && graffiti.depth[i] > context.depth[i]) {
      for (let channel = offset; channel < offset + 3; channel++)
        context.pixels[channel] += (graffiti.pixels[channel] - context.pixels[channel]) * paintOpacity;
      graffiti.depth[i] = -Infinity;
    }
    // Read the nearest layer first and accumulate premultiplied channels. A role
    // may sit behind or in front of a different role elsewhere on the same page.
    let limit = Infinity, remaining = 1, red = 0, green = 0, blue = 0;
    for (let rank = 0; rank < layers.length; rank++) {
      let next = null, depth = floor;
      for (const layer of layers) {
        if (layer.depth[i] > depth && layer.depth[i] < limit) {
          next = layer;
          depth = layer.depth[i];
        }
      }
      if (!next) break;
      const contribution = next.opacity * remaining;
      red += next.pixels[offset] * contribution;
      green += next.pixels[offset + 1] * contribution;
      blue += next.pixels[offset + 2] * contribution;
      remaining -= contribution;
      limit = depth;
    }
    if (remaining === 1) continue;
    const under = floor > -Infinity ? remaining : 0, alpha = 1 - remaining + under;
    base.pixels[offset] = (red + base.pixels[offset] * under) / alpha;
    base.pixels[offset + 1] = (green + base.pixels[offset + 1] * under) / alpha;
    base.pixels[offset + 2] = (blue + base.pixels[offset + 2] * under) / alpha;
    base.pixels[offset + 3] = alpha * 255;
  }
}

// Export uses a finer sampling grid than the interactive wash, with the same clipping and depth
// rules. Its result is a set of editable SVG fills, one compound path per visible colour.
function drawingExportFills(
  faces,
  points,
  seeThrough,
  clips,
  width,
  height,
  sun,
  projectView,
  washLightness,
  washStyles,
  { basis, originX, originY, scale, materialRole }
) {
  const { resolution, columns, rows } = drawingRasterSize(width, height, DRAWING_EXPORT_PIXELS, 2),
    pixels = new Uint8ClampedArray(columns * rows * 4),
    wash = drawingWashLayers(pixels, washStyles),
    base = wash?.base ?? { pixels, depth: new Float32Array(columns * rows).fill(-Infinity) },
    visibleDepth = wash ? new Float32Array(columns * rows).fill(-Infinity) : base.depth,
    visibility = drawingFillFaceIndex(columns,rows),
    projected = points.map(point => [
      originX + dot(point, basis.right) * scale,
      originY - dot(point, basis.up) * scale,
      dot(point, basis.back)
    ]),
    triangle = [null, null, null];
  for (const face of faces) {
    if (face.glazing && seeThrough) continue;
    const role = wash && materialRole(face),
      target = wash && Object.hasOwn(wash.byRole, role) ? wash.byRole[role] : base;
    if (!target) continue;
    const polygon = trimDrawingFace(readDrawingTriangle(face, projected, triangle), clips);
    if (polygon.length >= 3)
      rasterDrawingPolygon(visibleDepth, columns, rows, projectView ? polygon.map(projectView) : polygon, target.pixels,
        drawingFaceColor(face, sun, washLightness), null, 0, null, resolution, wash ? target.depth : null, visibility);
  }
  if (wash) compositeDrawingWash(wash);
  return traceDrawingFills(pixels, columns, rows, resolution, visibility);
}

const DRAWING_SCALES = [25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
const DRAWING_PIXELS_PER_INCH = 88;
const SECTION_LENS_STOPS = [8, 14, 20, 24, 28, 35, 50, 85, 105, 135, 200];
const DRAWING_TILE_MARGIN = 8;
const DRAWING_TILE_RESERVED_HEIGHT = 35;
const DRAWING_PEN_PRESETS = [
  [],
  [0.35],
  [0.5, 0.22],
  [0.5, 0.3, 0.18],
  [0.6, 0.45, 0.3, 0.18],
  [0.7, 0.5, 0.35, 0.25, 0.18]
];
const DRAWING_PEN_LIMITS = { min: 0.05, max: 2, step: 0.01 };
const DRAWING_PEN_REFERENCE_SCALE = 250;

function drawingPenScale(pens, denominator) {
  // Preserve more of the stroke width than a direct geometric scale would. The bounds keep
  // overview ink legible and prevent large-scale crops from acquiring disproportionately heavy ink.
  return pens.adaptToScale
    ? clamp((DRAWING_PEN_REFERENCE_SCALE / denominator) ** 0.25, 0.45, 1.35)
    : 1;
}

function printedDrawingPenWidths(pens, denominator) {
  if (!pens.adaptToScale) return pens.widths;
  const factor = drawingPenScale(pens, denominator);
  return pens.widths.map((width) =>
    Number(clamp(width * factor, DRAWING_PEN_LIMITS.min, DRAWING_PEN_LIMITS.max).toFixed(2))
  );
}

function drawingPens(saved = {}) {
  // Older sheet settings have no pen set. Validate each saved value independently.
  const count =
    Array.isArray(saved?.widths) && saved.widths.length >= 1 && saved.widths.length <= 5
      ? saved.widths.length
      : 3;
  return {
    mode: ['distance', 'component', 'profile'].includes(saved?.mode) ? saved.mode : 'distance',
    style: saved?.style === 'sketch' ? 'sketch' : 'standard',
    adaptToScale: saved?.adaptToScale === true,
    silhouette: saved?.silhouette === true,
    componentOutlines: saved?.componentOutlines === true,
    paper: paintHex(saved?.paper) || '#ffffff',
    colors: DRAWING_PEN_PRESETS[count].map((_, i) => paintHex(saved?.colors?.[i]) || '#000000'),
    opacities: DRAWING_PEN_PRESETS[count].map((_, i) => drawingOpacity(saved?.opacities?.[i])),
    widths: DRAWING_PEN_PRESETS[count].map((width, i) =>
      Number.isFinite(saved?.widths?.[i])
        ? clamp(saved.widths[i], DRAWING_PEN_LIMITS.min, DRAWING_PEN_LIMITS.max)
        : width
    ),
    components: Object.fromEntries(
      Object.entries(DRAWING_COMPONENTS).map(([key, [, portion]]) => [
        key,
        Number.isInteger(saved?.components?.[key])
          ? clamp(saved.components[key], 0, count - 1)
          : Math.round((count - 1) * portion)
      ])
    )
  };
}

function constructionGuides(model, camera, project, coordinate) {
  if (!model) return '';
  const plan = Math.abs(Math.sin(camera.el)) > 0.99,
    radius = model.plaza.outer * 1.08,
    mastHeight = model.feature.ride.height;
  const axis = (angle) => {
    const x = radius * Math.cos(angle),
      z = radius * Math.sin(angle);
    return [
      [-x, 0, -z],
      [x, 0, z]
    ];
  };
  // In plan, the actual lobby and lift axes meet at the mast. In elevation, show the grade
  // datum facing the viewer. In axonometric, use the lobby alignment on the ground plane.
  const guides = plan
    ? [axis(model.lobby.angle), axis(model.circulation.axis)]
    : [
        axis(Math.abs(camera.el) < 0.01 ? camera.az + Math.PI / 2 : model.lobby.angle),
        [
          [0, -1, 0],
          [0, mastHeight + 4, 0]
        ]
      ];
  return guides
    .map(([a, b]) => 'M' + coordinate(project(a)) + 'L' + coordinate(project(b)))
    .join('');
}

// Put the picture plane at the cut. Its magnification is exactly 1, even as the
// full-frame-equivalent lens changes the rate at which farther geometry recedes.
function sectionLensProjection(cutDepth, focalDistance, centerX, centerY) {
  return {
    project([x, y, z]) {
      const behind = Math.max(0, cutDepth - z),
        factor = focalDistance / (focalDistance + behind);
      if (behind < 1e-9) return [x, y, 0];
      return [centerX + (x - centerX) * factor, centerY + (y - centerY) * factor, -behind * factor];
    },
    unproject([x, y, z]) {
      const factor = 1 + z / focalDistance;
      return [
        centerX + (x - centerX) / factor,
        centerY + (y - centerY) / factor,
        cutDepth + z / factor
      ];
    },
    planeDepth(plane) {
      // Intersect a projected viewing ray with a secondary cut plane in inverse-depth space.
      const origin = plane.x * centerX + plane.y * centerY + plane.z * cutDepth - plane.level,
        divisor = plane.z + origin / focalDistance;
      return Math.abs(divisor) > 1e-9
        ? (x, y) => (plane.level - plane.x * x - plane.y * y - plane.z * cutDepth) / divisor
        : null;
    }
  };
}

// Each solid contributes oriented edges to the cut. Trace only closed loops so loose surfaces
// remain linework. Opposite winding preserves holes within a solid's compound path.
function drawingCutContours(segments) {
  const outgoing = new Map();
  const key = (point) => point.map((value) => Math.round(value * 10000)).join(',');
  for (const [a, b] of segments) {
    const start = key(a),
      end = key(b);
    if (start === end) continue;
    const reverse = outgoing.get(end);
    if (reverse?.delete(start)) {
      if (!reverse.size) outgoing.delete(end);
      continue;
    }
    if (!outgoing.has(start)) outgoing.set(start, new Map());
    outgoing.get(start).set(end, a);
  }
  const contours = [];
  while (outgoing.size) {
    let vertex = outgoing.keys().next().value;
    const positions = [],
      visited = new Map();
    while (outgoing.has(vertex) && !visited.has(vertex)) {
      const edges = outgoing.get(vertex),
        [next, position] = edges.entries().next().value;
      visited.set(vertex, positions.length);
      positions.push(position);
      edges.delete(next);
      if (!edges.size) outgoing.delete(vertex);
      vertex = next;
    }
    const start = visited.get(vertex);
    if (start != null && positions.length - start >= 3) contours.push(positions.slice(start));
  }
  return contours;
}

function drawingCutEdge(triangle, plane) {
  const distances = triangle.map((point) => drawingDistance(point, plane));
  let start, end;
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3,
      a = distances[i],
      b = distances[j];
    if (a > 1e-7 === b > 1e-7) continue;
    const point = drawingMix(triangle[i], triangle[j], clamp(a / (a - b), 0, 1));
    if (a > 1e-7) end = point;
    else start = point;
  }
  if (start && end) return [start, end];
}

// Keep the intersections by solid group so adjacent assemblies trace their own cut profiles.
function collectDrawingCut(triangle, plane, groups, group) {
  const edge = drawingCutEdge(triangle, plane);
  if (!edge) return;
  if (!groups.has(group)) groups.set(group, []);
  groups.get(group).push(edge);
}

function splitLiftWallCuts(shaftCuts, solidCuts, scale) {
  if (!shaftCuts.some(groups => groups?.size)) return;
  const broad = 4 * CORE_LIFT_WALL * scale;
  for (const [index, groups] of shaftCuts.entries()) {
    if (!groups) continue;
    for (const [group, segments] of groups) {
      // Only long, tall wall slices receive the light hatch. Narrow wall cuts
      // and horizontal caps retain the shared structural poché.
      const longWall = drawingCutContours(segments).some(loop => {
        const x = loop.map(point => point[0]), y = loop.map(point => point[1]);
        return Math.max(...x) - Math.min(...x) > broad && Math.max(...y) - Math.min(...y) > broad;
      });
      if (longWall) continue;
      solidCuts[index].set(group, segments);
      groups.delete(group);
    }
  }
}

// The invert is mapped as a surface. Show a schematic lining beneath it at the depth
// of the modeled landward footing, using the true bed slopes and water boundaries.
function collectCanalInvert(edge, down, groups) {
  const [a, b] = edge, lower = point => point.map((coordinate, i) => coordinate + down[i]),
    polygon = [a, b, lower(b), lower(a)];
  if (!groups.has('invert')) groups.set('invert', []);
  const segments = groups.get('invert');
  polygon.forEach((point, i) => segments.push([point, polygon[(i + 1) % polygon.length]]));
}

function drawingCutFills(cuts, clips, { optics, depth, raster, frontDepth, sheetEdges }) {
  const fills = [];
  const { columns, rows, resolution } = raster;
  let mask, visible;
  for (const [index, groups] of cuts.entries()) {
    if (!groups?.size) continue;
    const plane = clips[index],
      remaining = clips.filter((_, i) => i !== index),
      isFront =
        Math.abs(plane.x) < 1e-9 &&
        Math.abs(plane.y) < 1e-9 &&
        plane.z > 0.999999 &&
        Math.abs(plane.level / plane.z - frontDepth) < 1e-7;
    const paths = [...groups.values()]
      .map((segments) =>
        drawingCutContours(segments)
          .map((loop) => trimDrawingFace(loop, remaining))
          .map((loop) => trimDrawingFace(optics ? loop.map(optics.project) : loop, sheetEdges))
          .filter((loop) => loop.length >= 3)
          .map(
            (loop) =>
              loop.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(3)} ${y.toFixed(3)}`).join('') +
              'Z'
          )
          .join('')
      )
      .filter(Boolean);
    if (isFront) {
      // The aligned cut faces the reader. Preserve its true outlines as vectors.
      fills.push(...paths);
      continue;
    }
    const depthAt = optics
      ? optics.planeDepth(plane)
      : Math.abs(plane.z) > 1e-9
        ? (x, y) => (plane.level - plane.x * x - plane.y * y) / plane.z
        : null;
    if (!paths.length || !depthAt) continue;
    if (!mask) {
      const canvas = document.createElement('canvas');
      canvas.width = columns;
      canvas.height = rows;
      mask = canvas.getContext('2d', { willReadFrequently: true });
      mask.setTransform(resolution, 0, 0, resolution, 0, 0);
      visible = new Uint8Array(depth.length);
    }
    // An oblique or secondary cut can sit behind retained geometry. Use the existing depth
    // buffer to mask it, then trace the visible black area back to an editable SVG path.
    mask.clearRect(0, 0, columns / resolution, rows / resolution);
    for (const d of paths) mask.fill(new Path2D(d));
    const pixels = mask.getImageData(0, 0, columns, rows).data;
    for (let i = 0; i < depth.length; i++) {
      if (
        pixels[i * 4 + 3] >= 128 &&
        depthAt(((i % columns) + 0.5) / resolution, (Math.floor(i / columns) + 0.5) / resolution) + 0.008 >= depth[i]
      )
        visible[i] = 255;
    }
  }
  if (visible) {
    mask.canvas.width = mask.canvas.height = 1;
    for (const { d } of traceDrawingFills(visible, columns, rows, resolution)) fills.push(d);
  }
  return fills;
}

function drawingMastSection({ ring, bottom, top }, { normal, offset }) {
  if (Math.abs(normal[1]) > 0.999999) {
    const y = offset / normal[1];
    return y > bottom && y < top ? ring.map(([x, , z]) => [x, y, z]) : [];
  }
  if (Math.abs(normal[1]) > 1e-6) return [];
  const distances = ring.map(point => dot(point, normal) - offset);
  if (!(distances.some(d => d > 1e-7) && distances.some(d => d < -1e-7))) return [];
  const cross = [];
  for (const [i, a] of ring.entries()) {
    const j = (i + 1) % ring.length, da = distances[i], db = distances[j];
    if (Math.abs(da) < 1e-7) cross.push(a);
    else if (da * db < 0 && Math.abs(db) >= 1e-7)
      cross.push(drawingMix(a, ring[j], da / (da - db)));
  }
  if (cross.length < 2) return [];
  const tangent = [normal[2], 0, -normal[0]],
    stations = cross.sort((a, b) => dot(a, tangent) - dot(b, tangent)),
    [ax, , az] = stations[0], [bx, , bz] = stations.at(-1);
  return [[ax, bottom, az], [bx, bottom, bz], [bx, top, bz], [ax, top, az]];
}

function drawingMastFills(bore, planes, clips, toSheet, options) {
  if (!bore) return [];
  const caps = planes.map((plane, i) => {
    const polygon = clips[i].z > 1e-7 ? drawingMastSection(bore, plane).map(toSheet) : [];
    return polygon.length ? new Map([[0, polygon.map((p, j) => [p, polygon[(j + 1) % polygon.length]])]]) : new Map();
  });
  return drawingCutFills(caps, clips, options);
}

function drawingInteriorSections(interiors, enabled, planes, clips, sheetEdges, toSheet, optics, dry) {
  const fills = { modules: {}, core: {} }, used = new Set();
  if (!interiors?.length || (!enabled?.modules && !enabled?.core)) return { fills, used, index: -1 };
  // The front aligned vertical plane makes a true section, with no retained model geometry in front of it.
  const index = clips.reduce((front, plane, i) => Math.abs(planes[i].normal[1]) < 1e-7 &&
    Math.abs(plane.x) < 1e-9 && Math.abs(plane.y) < 1e-9 && plane.z > 0.999999 &&
    (front < 0 || plane.level < clips[front].level) ? i : front, -1);
  if (index < 0) return { fills, used, index };
  const { normal: [nx, , nz], offset } = planes[index], remaining = clips.filter((_, i) => i !== index);
  for (const interior of interiors) {
    const { kind, program, footprint, bottom, top } = interior, mode = enabled[kind];
    if (!mode || mode[program] === false) continue;
    const distances = footprint.map(([x, z]) => nx * x + nz * z - offset), crossings = [];
    // If the plane only touches the outside wall, there is no interior section.
    if (!distances.some(distance => distance > 1e-7) || !distances.some(distance => distance < -1e-7)) continue;
    for (let i = 0; i < footprint.length; i++) {
      const next = (i + 1) % footprint.length, a = distances[i], b = distances[next];
      if ((a > 1e-7) === (b > 1e-7)) continue;
      crossings.push(drawingMix(footprint[i], footprint[next], clamp(a / (a - b), 0, 1)));
    }
    crossings.sort(([x, z], [u, v]) => nz * (u - x) + nx * (z - v));
    const paths = [];
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const [[x, z], [u, v]] = [crossings[i], crossings[i + 1]];
      if (Math.hypot(x - u, z - v) <= 1e-7) continue;
      const section = [[x, bottom, z], [u, bottom, v], [u, top, v], [x, top, z]];
      for (const part of kind === 'core' && dry ? dry(section) : [section]) {
        const clipped = trimDrawingFace(part.map(toSheet), remaining),
          onPaper = trimDrawingFace(optics ? clipped.map(optics.project) : clipped, sheetEdges);
        if (onPaper.length >= 3) paths.push(onPaper.map(([x, y], j) =>
          `${j ? 'L' : 'M'}${x.toFixed(3)} ${y.toFixed(3)}`).join('') + 'Z');
      }
    }
    if (!paths.length) continue;
    used.add(interior);
    (fills[kind][program] ??= []).push(...paths);
  }
  return { fills, used, index };
}

// Fit the clipped drawing, including new corners where planes cross faces and loose edges.
function drawingFrameBounds(geometry, points, clips) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  function include([x, y]) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (clips.length) {
    const inside = Uint8Array.from(points, (point) =>
      clips.every((plane) => drawingDistance(point, plane) <= 1e-7)
    );
    points.forEach((point, i) => {
      if (inside[i]) include(point);
    });
    const dockClips = clips.filter(plane => !plane.retainDocks), triangle = [null, null, null];
    for (const face of geometry.faces) {
      const { a, b, c, vertices, component } = face;
      if (component === 'docks' && dockClips.length < clips.length) {
        trimDrawingFace(readDrawingTriangle(face, points, triangle), dockClips).forEach(include);
        continue;
      }
      if (inside[a ?? vertices[0]] && inside[b ?? vertices[1]] && inside[c ?? vertices[2]]) continue;
      const polygon = trimDrawingFace(readDrawingTriangle(face, points, triangle), clips);
      if (polygon.length >= 3) polygon.forEach(include);
    }
    for (const { a, b } of geometry.lines) {
      if (inside[a] && inside[b]) continue;
      clipDrawingLine(points[a], points[b], clips)?.forEach(include);
    }
  } else points.forEach(include);
  return Number.isFinite(left)
    ? { left, top, right, bottom }
    : { left: 0, top: 0, right: 0, bottom: 0 };
}

function drawingDepthAt(x, y) {
  const { columns, rows, resolution } = this.raster,
    column = Math.floor(x * resolution), row = Math.floor(y * resolution);
  if (column >= 0 && row >= 0 && column < columns && row < rows)
    return this.depth?.[row * columns + column] ?? -Infinity;
  return -Infinity;
}

// Bin the projected faces so visibility can be resolved along a stroke in sheet
// coordinates. A depth sample from an adjacent triangle can hide the wrong edge.
function drawingInkVisibility(width, height, raster) {
  const pitch = 8, columns = Math.ceil(width / pitch), rows = Math.ceil(height / pitch),
    tiles = new Array(columns * rows), faces = [null],
    owners = new Uint32Array(raster.columns * raster.rows);
  let pass = 0;
  function tileRange(a, b, count) {
    return [Math.max(0, Math.floor(Math.min(a, b) / pitch)),
      Math.min(count - 1, Math.floor(Math.max(a, b) / pitch))];
  }
  function add(a, b, c) {
    const bx = b[0] - a[0], by = b[1] - a[1],
      cx = c[0] - a[0], cy = c[1] - a[1], area = bx * cy - by * cx;
    if (Math.abs(area) < 1e-7) return 0;
    const minX = a[0] + Math.min(0, bx, cx), maxX = a[0] + Math.max(0, bx, cx),
      minY = a[1] + Math.min(0, by, cy), maxY = a[1] + Math.max(0, by, cy),
      [left, right] = tileRange(minX, maxX, columns), [top, bottom] = tileRange(minY, maxY, rows);
    if (left > right || top > bottom) return 0;
    const face = { a, b, c, minX, maxX, minY, maxY, ux: cy / area, uy: -cx / area, vx: -by / area, vy: bx / area,
      zu: b[2] - a[2], zv: c[2] - a[2], near: Math.max(a[2], b[2], c[2]), pass: 0 };
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++)
      (tiles[y * columns + x] ??= []).push(face);
    return faces.push(face) - 1;
  }
  const frontFirst = (a, b) => b.near - a.near;
  function cover(face, a, dx, dy, dz, tolerance) {
    const { a: origin, ux, uy, vx, vy, zu, zv } = face,
      x = a[0] - origin[0], y = a[1] - origin[1],
      u = x * ux + y * uy + 1e-8, v = x * vx + y * vy + 1e-8,
      du = dx * ux + dy * uy, dv = dx * vx + dy * vy,
      separation = origin[2] + (u - 1e-8) * zu + (v - 1e-8) * zv - a[2] - tolerance,
      slope = du * zu + dv * zv - dz, edge = 1 + 3e-8 - u - v, edgeSlope = -du - dv;
    // Clip the stroke parameter against depth and the three triangle boundaries.
    if ((separation < 0 && separation + slope < 0) || (u < 0 && u + du < 0) ||
        (v < 0 && v + dv < 0) || (edge < 0 && edge + edgeSlope < 0)) return null;
    let start = 0, end = 1;
    if (separation < 0) start = -separation / slope;
    else if (separation + slope < 0) end = -separation / slope;
    if (u < 0) start = Math.max(start, -u / du);
    else if (u + du < 0) end = Math.min(end, -u / du);
    if (v < 0) start = Math.max(start, -v / dv);
    else if (v + dv < 0) end = Math.min(end, -v / dv);
    if (edge < 0) start = Math.max(start, -edge / edgeSlope);
    else if (edge + edgeSlope < 0) end = Math.min(end, -edge / edgeSlope);
    return end > start ? [start, end] : null;
  }
  function hiddenIntervals(a, b, tolerance) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2],
      samples = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / pitch)),
      minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]),
      minY = Math.min(a[1], b[1]), maxY = Math.max(a[1], b[1]),
      stamp = ++pass, near = Math.min(a[2], b[2]) + tolerance, hidden = [];
    // The nearest sampled face often covers an entire small edge. Use it as a
    // candidate, and still verify its exact footprint and depth before rejecting.
    const x = Math.floor((a[0] + dx / 2) * raster.resolution - 0.5),
      y = Math.floor((a[1] + dy / 2) * raster.resolution - 0.5);
    for (let row = Math.max(0, y); row <= Math.min(y + 1, raster.rows - 1); row++)
      for (let col = Math.max(0, x); col <= Math.min(x + 1, raster.columns - 1); col++) {
        const owner = faces[owners[row * raster.columns + col]];
        if (!owner || owner.pass === stamp || owner.near <= near) continue;
        owner.pass = stamp;
        const span = cover(owner, a, dx, dy, dz, tolerance);
        if (span) {
          if (span[0] === 0 && span[1] === 1) return [span];
          hidden.push(span);
        }
      }
    // Search the tiles for occluders narrow enough to fall between samples.
    for (let i = 0; i < samples; i++) {
      const [left, right] = tileRange(a[0] + dx * i / samples, a[0] + dx * (i + 1) / samples, columns),
        [top, bottom] = tileRange(a[1] + dy * i / samples, a[1] + dy * (i + 1) / samples, rows);
      for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) {
        const tile = tiles[row * columns + col];
        if (!tile) continue;
        if (!tile.sorted) {
          tile.sort(frontFirst);
          tile.sorted = true;
        }
        for (const face of tile) {
          if (face.near <= near) break;
          if (face.pass === stamp) continue;
          face.pass = stamp;
          if (face.maxX < minX || face.minX > maxX || face.maxY < minY || face.minY > maxY) continue;
          const span = cover(face, a, dx, dy, dz, tolerance);
          if (span) {
            if (span[0] === 0 && span[1] === 1) return [span];
            hidden.push(span);
          }
        }
      }
    }
    return hidden.sort((a, b) => a[0] - b[0]);
  }
  return { owners, add, faceAt: id => faces[id], hiddenIntervals };
}

// Only join connected, equal-pen strokes. Keep junctions and distinct depths
// separate even if their projected coordinates round to the same SVG point.
function joinedDrawingInk(strokes, coordinate) {
  if (!strokes.length) return '';
  if (strokes.length === 1) {
    const { command, from, to } = strokes[0];
    return coordinate(from) === coordinate(to) ? '' : command;
  }
  const junctions = new Map(), visited = new Uint8Array(strokes.length);
  const at = point => {
    const key = point.map(n => Math.round(n * 10000)).join('/');
    if (!junctions.has(key)) junctions.set(key, { point, edges: [] });
    return junctions.get(key);
  };
  const segments = strokes.map(({ from, to }, index) => {
    const a = at(from), b = at(to);
    a.edges.push(index);
    b.edges.push(index);
    return [a, b];
  });
  const paths = [];
  function walk(origin, edge) {
    if (visited[edge]) return;
    let node = origin, last = coordinate(origin.point);
    const path = ['M' + last];
    do {
      visited[edge] = 1;
      const [a, b] = segments[edge];
      node = node === a ? b : a;
      if (node === origin && origin.edges.length === 2) {
        if (path.length > 1) path.push('Z');
        break;
      }
      const point = coordinate(node.point);
      if (point !== last) path.push('L' + point);
      last = point;
      if (node.edges.length !== 2) break;
      edge = node.edges.find(index => !visited[index]);
    } while (edge !== undefined);
    if (path.length > 1) paths.push(path.join(''));
  }
  for (const node of junctions.values())
    if (node.edges.length !== 2) for (const edge of node.edges) walk(node, edge);
  for (const [edge, [start]] of segments.entries()) walk(start, edge);
  return paths.join('');
}

// Project the drawing in model units, then place it at a physical sheet scale.
function renderDrawing(
  geometry,
  camera,
  planes,
  paper,
  scaleChoice,
  seeThrough,
  placement,
  hybrid,
  pens,
  { region, sectionLens, floorSet, focus, cutFill, groundFill = '', waterFill = 'none',
    waterline = true, groundline = true, mastHatch = true, buriedServices = true, detailSettings, interiorPoche,
    washLightness = 0.49, previewWash = true, buildingLineOpacity = 100, buildingFillOpacity = 100,
    scales = DRAWING_SCALES, retainDepth = true, uncutFrame = false,
    pixelsPerMillimetre = DRAWING_PIXELS_PER_INCH / 25.4 } = {}
) {
  const width = Math.floor(region?.width ?? paper.width * DRAWING_PIXELS_PER_INCH),
    height = Math.floor(region?.height ?? paper.height * DRAWING_PIXELS_PER_INCH),
    margin = region ? DRAWING_TILE_MARGIN : 10 * pixelsPerMillimetre,
    drawingHeight = height - (region ? DRAWING_TILE_RESERVED_HEIGHT : margin * 3.2);
  // Use the same camera axes for the geometry, the cut planes and the paper frame.
  const basis = orbitBasis(camera),
    { right, up, back } = basis,
    projectToView = (point) => [dot(point, right), -dot(point, up), dot(point, back)],
    raw = geometry.points.map(projectToView),
    modelClips = planes.map(({ normal, offset, flip, retainDocks }) => {
      const sign = flip ? -1 : 1;
      return {
        x: sign * dot(normal, right),
        y: -sign * dot(normal, up),
        z: sign * dot(normal, back),
        level: sign * offset,
        retainDocks
      };
    }),
    bounds = drawingFrameBounds(geometry, raw, uncutFrame ? [] : modelClips),
    frame = focus ? drawingFrameBounds(geometry, focus.map(projectToView), []) : bounds,
    midX = (frame.left + frame.right) / 2,
    midY = (frame.top + frame.bottom) / 2;
  // Ground stays tied to the original grade datum, even when a cut removes it from view.
  let ground = 0;
  if (Math.abs(camera.el) > 0.01) {
    for (const [i, [, y]] of raw.entries())
      if (Math.abs(geometry.points[i][1]) <= 0.25) ground = Math.max(ground, y);
  }
  // Every floor in a printed or tiled set shares the model's full fit scale.
  const fitBounds = floorSet ? drawingFrameBounds(geometry, raw, []) : frame,
    required =
      1000 *
      pixelsPerMillimetre *
      Math.max(
        (fitBounds.right - fitBounds.left) / (width - margin * 2),
        (fitBounds.bottom - fitBounds.top) / drawingHeight
      ),
    fittedDenominator = scales.find((value) => value >= required) ?? Math.ceil(required);
  // Calibrate the lens at fit scale so a detail can stay anchored when the
  // printed scale changes. Project the mast through that same lens.
  const lensY = sectionLens?.eyeLevel == null ? midY : clamp(-sectionLens.eyeLevel,bounds.top,bounds.bottom),
    focalDistance = sectionLens &&
      (sectionLens.focalDistance ?? (sectionLens.millimetres*(width-margin*2)*fittedDenominator) /
        (36*1000*pixelsPerMillimetre)),
    denominator = scaleChoice === 'auto' ? fittedDenominator : Number(scaleChoice),
    scale = (1000 * pixelsPerMillimetre) / denominator,
    offsetScale = placement.modelUnits ? scale : pixelsPerMillimetre,
    planCenter = camera.el === Math.PI/2 && placement.planCenter,
    anchor = planCenter ? [planCenter.x,0,planCenter.y] : placement.modelAnchor,
    anchorInView = anchor ? projectToView(anchor) : [midX,midY],
    projectedCenter = placement.modelAnchor && sectionLens
      ? sectionLensProjection(sectionLens.cutDepth,focalDistance,midX,lensY).project(anchorInView)
      : anchorInView,
    originX = width / 2 - projectedCenter[0] * scale + placement.x * offsetScale,
    centeredY = margin + drawingHeight / 2 - projectedCenter[1] * scale,
    groundY = margin + drawingHeight - 5 * pixelsPerMillimetre,
    grounded = placement.ground && Math.abs(Math.cos(camera.el)) > 0.01,
    originY = (grounded ? groundY - ground * scale : centeredY) + placement.y * offsetScale,
    raster = drawingRasterSize(width, height, DRAWING_PREVIEW_PIXELS, 1),
    { columns, rows, resolution } = raster,
    depth = new Float32Array(columns * rows).fill(-Infinity),
    inkVisibility = drawingInkVisibility(width, height, raster),
    paint = hybrid && previewWash ? new ImageData(columns, rows) : null,
    sun = unit([-0.4, 1, 0.65]),
    cutLines = [];
  const optics =
      sectionLens &&
      sectionLensProjection(
        sectionLens.cutDepth,
        focalDistance,
        originX + midX * scale,
        originY + lensY * scale
      ),
    projectView = optics ? optics.project : (point) => point;
  const outline =
    pens.silhouette || pens.componentOutlines
      ? {
          depth: new Float32Array(depth.length).fill(-Infinity),
          owner: new Uint16Array(depth.length)
        }
      : null;
  // Transform model-space planes into the same pixel and depth coordinates as the mesh.
  const clips = modelClips.map(({ x, y, z, level, retainDocks }) => ({
    x: x / scale,
    y: y / scale,
    z,
    level: level + (x * originX + y * originY) / scale,
    retainDocks
  }));
  const sheetEdges = [
    { x: -1, y: 0, z: 0, level: -margin },
    { x: 1, y: 0, z: 0, level: width - margin },
    { x: 0, y: -1, z: 0, level: -margin },
    { x: 0, y: 1, z: 0, level: margin + drawingHeight }
  ];
  const projectToSheet = point => {
    const [x, y, z] = projectToView(point);
    return [originX + x * scale, originY + y * scale, z];
  };
  const buildingOpacity = drawingOpacity(buildingFillOpacity), buildingInk = drawingOpacity(buildingLineOpacity),
    buildingHidden = buildingOpacity === 0 && buildingInk === 0,
    interiorSections = drawingInteriorSections(geometry.interiors, buildingHidden ? null : interiorPoche, planes, clips,
      sheetEdges, projectToSheet, optics, geometry.interiorDry),
    dockPlane = clips.find(plane => plane.retainDocks),
    foregroundClips = dockPlane && [...clips.filter(plane => plane !== dockPlane),
      { x:-dockPlane.x, y:-dockPlane.y, z:-dockPlane.z, level:-dockPlane.level }],
    foregroundPaint = paint && foregroundClips && buildingOpacity > 0 && new ImageData(columns, rows),
    foregroundDepth = foregroundPaint && new Float32Array(depth.length).fill(-Infinity),
    foregroundVisibility = foregroundPaint && drawingFillFaceIndex(columns,rows),
    foregroundInk = [];
  const capSegments = cutFill ? clips.map(() => new Map()) : [],
    liftWallCuts = capSegments.map((_, i) => Math.abs(planes[i].normal[1]) < 1e-7 &&
      Math.abs(clips[i].x) < 1e-9 && Math.abs(clips[i].y) < 1e-9 && clips[i].z > 0.999999 ? new Map() : null);
  const contextPen = detailSettings?.pens?.context ?? drawingDetailSettings().pens.context,
    siteHidden = contextPen.lineOpacity === 0 && contextPen.fillOpacity === 0,
    graffitiOpacity = geometry.hasGraffiti ? detailSettings?.graffitiOpacity ?? 100 : 100,
    separateGraffiti = graffitiOpacity > 0 && graffitiOpacity < 100,
    detailRole = item => separateGraffiti && item.drawingDetail?.graffiti ? 'graffiti' : item.drawingDetail?.role,
    detailStyles = { ...detailSettings?.pens, context: contextPen, ...(separateGraffiti && { graffiti: {
      width: contextPen.width ?? DRAWING_DETAIL_PENS.context.width,
      color: contextPen.color, lineOpacity: (contextPen.lineOpacity ?? 100) * graffitiOpacity / 100,
      fillOpacity: (contextPen.fillOpacity ?? 100) * graffitiOpacity / 100
    } }) };
  const detailFills = { ...detailStyles };
  for (const role of ['facade', 'interior']) {
    const pen = detailStyles[role];
    if (!pen) continue;
    if (buildingInk < 100) detailStyles[role] = { ...pen, lineOpacity: pen.lineOpacity * buildingInk / 100 };
    if (pen.fillOpacity < 100 && buildingOpacity < 100)
      detailFills[role] = { ...pen, fillOpacity: pen.fillOpacity * buildingOpacity / 100 };
  }
  const detailPens = Object.fromEntries(Object.entries(detailStyles).filter(([, pen]) => pen.width != null)),
    inheritedPens = Object.entries(detailStyles).filter(([role, pen]) => pen.width == null &&
      (pen.lineOpacity < 100 || role === 'context' && buildingInk < 100)),
    inheritedRoles = new Set(inheritedPens.map(([role]) => role)),
    hiddenRoles = new Set(Object.entries(detailStyles).filter(([, pen]) =>
      pen.fillOpacity === 0 && (pen.width === 0 || pen.lineOpacity === 0)).map(([role]) => role)),
    detailCaps = Object.fromEntries(Object.entries(detailFills)
      .filter(([role, pen]) => cutFill && (pen.fillOpacity < 100 || role === 'context' && buildingOpacity < 100))
      .map(([role, pen]) => [role, pen.fillOpacity > 0 ? clips.map(() => new Map()) : []]));
  const washStyles = { ...detailFills, building: { fillOpacity: buildingOpacity } };
  function washRole(role) {
    if (buildingOpacity === 100 || role === 'context' || role === 'graffiti') return role;
    return detailStyles[role]?.fillOpacity < 100 ? role : 'building';
  }
  const washLayers = drawingWashLayers(paint?.data, washStyles);
  const hideBuriedServices = !buriedServices && geometry.hasBuriedServices;
  const hideDetail = item =>
    (hideBuriedServices && item.drawingDetail?.buriedService) ||
    (graffitiOpacity === 0 && item.drawingDetail?.graffiti) ||
    (detailSettings?.fitOut === false && item.drawingDetail?.fitOut) ||
    (detailSettings?.entourage === false && item.drawingDetail?.entourage) ||
    (detailSettings?.finishes === false && (item.texture || item.surfaceFinish)) ||
    (item.drawingDetail?.role === 'context' ? siteHidden : buildingHidden) ||
    (hiddenRoles.has(detailRole(item)) && !item.ground && !item.groundBed && !item.water && !item.canalConcrete);
  const hiddenEntourage = new Set();
  if (modelClips.length) for (const [group,points] of geometry.entourage ?? []) {
    for (const point of points) {
      if (modelClips.some(plane => drawingDistance(raw[point], plane) > 1e-6)) {
        hiddenEntourage.add(group);
        break;
      }
    }
  }
  // The framing and entourage tests are done in metres. Reuse those points in sheet coordinates.
  const projected = raw;
  for (const point of projected) {
    point[0] = originX + point[0] * scale;
    point[1] = originY + point[1] * scale;
  }
  const showWaterHatch = waterFill !== 'none',
    sectionClips = camera.el === Math.PI / 2 ? [] : clips.flatMap((clip, i) => {
      const { normal, offset } = planes[i];
      if (Math.abs(normal[1]) >= 1e-6 || clip.z <= 1e-7) return [];
      const tangent = unit([-normal[2], 0, normal[0]]),
        along = [dot(right, tangent), -dot(up, tangent), dot(back, tangent)],
        vertical = [right[1], -up[1], back[1]],
        coreReach = Math.sqrt(Math.max(0, (geometry.model?.R ?? 0) ** 2 - offset ** 2)),
        sectionPoint = ([x, y, z]) => {
          const point = [(x - originX) / scale, (y - originY) / scale, z];
          return [dot(point, along), dot(point, vertical)];
        };
      return [{ plane: clip, others: clips.filter((_, j) => j !== i), sectionPoint, coreReach, earth: [], paving: [] }];
    }),
    surfaceLinePlanes = new Set(sectionClips.map(({ plane }) => plane)),
    concreteCaps = clips.map(plane => surfaceLinePlanes.has(plane) ? new Map() : null),
    invertDown = [-right[1] * scale, up[1] * scale, -back[1]].map(value => value * SITE_CANAL_FOOTING_DEPTH),
    waterlineEdges = [];
  const soilStyle = groundFill || (sectionClips.length ? 'earth-pattern' : ''),
    soilEdges = [], waterEdges = [], waterSurfaces = [], waterPlans = [], waterLevels = new Map();
  const planCut = camera.el === Math.PI/2 ? Math.min(...planes.filter(({normal,flip}) =>
    !flip && normal[1]>.99999).map(({offset}) => offset)) : Infinity,
    drawDoorSymbol = door => door && planCut > door.low+.035 && planCut < door.high,
    windowCuts = [],
    showFace = face => !hideDetail(face) && !hiddenEntourage.has(face.entourage) && !drawDoorSymbol(face.planDoor),
    filteredFaces = hiddenEntourage.size || hiddenRoles.size || siteHidden || buildingHidden || graffitiOpacity === 0 || Number.isFinite(planCut) ||
      detailSettings?.fitOut === false || detailSettings?.entourage === false || detailSettings?.finishes === false;
  const triangle = [null, null, null];
  let groundMask;
  if (!siteHidden && soilStyle && soilStyle !== 'none' && Number.isFinite(planCut)) for (const face of geometry.faces) {
    if (!face.ground && !face.groundBed) continue;
    readDrawingTriangle(face, projected, triangle);
    if (triangle.every(p=>p[2]<=planCut+1e-7)) continue;
    const cover = clipDrawingPolygon(triangle,{x:0,y:0,z:-1,level:-planCut})
      .map(([x,y])=>[x,y,planCut-0.00001]);
    groundMask ??= new Uint8Array(depth.length);
    const clipped = trimDrawingFace(cover, clips);
    rasterDrawingPolygon(depth, columns, rows, clipped, groundMask, null, null, 0, null, resolution, null, inkVisibility);
  }
  for (const face of geometry.faces) {
    if (!showFace(face)) continue;
    readDrawingTriangle(face, projected, triangle);
    const role = detailRole(face), site = role === 'context',
      soil = soilStyle !== 'none' && (face.ground || face.groundBed),
      waterBed = showWaterHatch && face.groundBed,
      exposedTerrain = groundline && face.exposedTerrain,
      terrainCover = groundline && face.groundCover,
      concrete = face.canalConcrete || face.groundBed;
    if (soil || waterBed || exposedTerrain || terrainCover || concrete)
      for (const { plane, others, earth, paving, sectionPoint } of sectionClips) {
        const edge = drawingCutEdge(triangle, plane);
        if (!edge) continue;
        if (soil) soilEdges.push({ edge, others });
        if (concrete) {
          const groups = concreteCaps[clips.indexOf(plane)];
          if (face.groundBed) collectCanalInvert(edge, invertDown, groups);
          else {
            if (!groups.has(face.cutGroup)) groups.set(face.cutGroup, []);
            groups.get(face.cutGroup).push(edge);
          }
        }
        if (waterBed) waterEdges.push({ edge, others, bed: face.groundBed, site });
        if (exposedTerrain || terrainCover) {
          const visible = clipDrawingLine(...edge, others);
          if (!visible) continue;
          if (exposedTerrain) earth.push(visible);
          else paving.push(visible.map(sectionPoint).sort((a, b) => a[0] - b[0]));
        }
      }
    if (face.water) {
      if (showWaterHatch && face.water !== 'surface')
        waterLevels.set(face.water, geometry.points[face.a ?? face.vertices[0]][1]);
      const pool = showWaterHatch && face.waterDepth > 0;
      if (waterline || pool) for (const { plane, others } of sectionClips) {
        const edge = drawingCutEdge(triangle, plane);
        if (!edge) continue;
        if (pool) waterEdges.push({ edge, others, depth: -face.waterDepth, site });
        if (waterline) {
          const visible = clipDrawingLine(...edge, others);
          if (visible) waterlineEdges.push({ edge: visible, site });
        }
      }
    }
    if (showWaterHatch && Number.isFinite(planCut) && (face.groundBed || face.waterDepth > 0))
      waterPlans.push({ triangle: triangle.slice(), bed: face.groundBed, depth: face.waterDepth, site });
    if (foregroundPaint && face.component === 'docks' && (!face.glazing || !seeThrough) &&
        detailStyles[role]?.fillOpacity !== 0) {
      const exposed = trimDrawingFace(triangle,foregroundClips);
      if (exposed.length >= 3)
        rasterDrawingPolygon(foregroundDepth, columns, rows, exposed.map(projectView),
          foregroundPaint.data, drawingFaceColor(face, sun, washLightness), null, 0, null, resolution, null, foregroundVisibility);
    }
    const styledCut = (role === 'context' || role === 'facade') && (detailPens[role] || inheritedRoles.has(role)),
      caps = detailCaps[role] ?? capSegments;
    if (face.cutGroup != null)
      for (const [i, groups] of caps.entries())
        if ((!face.canalConcrete || !concreteCaps[i]) && (face.component !== 'docks' || !clips[i].retainDocks) &&
          (i !== interiorSections.index || !interiorSections.used.has(face.interiorProxy)))
          collectDrawingCut(triangle, clips[i], (face.liftShaft && liftWallCuts[i]) || groups, face.cutGroup);
    const polygon = trimDrawingFace(triangle, clips);
    if (polygon.length < 3) continue;
    if (showWaterHatch && face.water && camera.el !== 0)
      waterSurfaces.push({ polygon: polygon === triangle ? triangle.slice() : polygon, site });
    if (!face.glazing || !seeThrough) {
      const projectedFace = optics ? polygon.map(projectView) : polygon,
        material = washLayers && washRole(role),
        target = washLayers && (Object.hasOwn(washLayers.byRole, material) ? washLayers.byRole[material] : washLayers.base),
        pixels = washLayers ? target?.pixels : paint?.data,
        color = pixels && drawingFaceColor(face, sun, washLightness);
      rasterDrawingPolygon(
        depth,
        columns,
        rows,
        projectedFace,
        pixels,
        color,
        face.body ? outline : null,
        face.body,
        null,
        resolution,
        target?.depth,
        inkVisibility
      );
    }
    // The section cuts the wall or deck substrate beneath the finish.
    if (face.surfaceFinish || face.texture) continue;
    for (const plane of clips) {
      if (plane.retainDocks && face.component === 'docks') continue;
      if ((face.water || face.exposedTerrain) && surfaceLinePlanes.has(plane)) continue;
      if (face.canalConcrete && surfaceLinePlanes.has(plane)) continue;
      if (
        !triangle.some((p) => drawingDistance(p, plane) > 1e-7) ||
        !triangle.some((p) => drawingDistance(p, plane) < -1e-7)
      )
        continue;
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i],
          b = polygon[(i + 1) % polygon.length];
        if (
          Math.abs(drawingDistance(a, plane)) < 1e-6 &&
          Math.abs(drawingDistance(b, plane)) < 1e-6
        ) {
          if (face.interiorWindow) windowCuts.push([a, b]);
          else if (styledCut ? detailPens[role]?.width !== 0 && detailStyles[role].lineOpacity > 0 : buildingInk > 0)
            cutLines.push([a, b, styledCut ? role : '']);
        }
      }
    }
  }
  if (soilEdges.length) {
    // A terrain surface has no underside to cap. Continue each cut edge vertically
    // down to the paper boundary, using the modeled bed profile under the water.
    const [x, y, z] = projectToView([0, -1, 0]), down = [x * scale, y * scale, z],
      lower = point => {
        const row = projectView(point)[1],
          step = projectView(point.map((value, i) => value + down[i]))[1] - row,
          metres = 1 + Math.max(0, margin + drawingHeight - row) / Math.max(step, 1e-6);
        return point.map((value, i) => value + down[i] * metres);
      };
    for (const { edge: [a, b], others } of soilEdges) {
      const soil = trimDrawingFace([a, b, lower(b), lower(a)], others);
      const cover = trimDrawingFace(soil.map(projectView), sheetEdges);
      if (cover.length < 3) continue;
      groundMask ??= new Uint8Array(depth.length);
      rasterDrawingPolygon(depth, columns, rows, cover, groundMask, null, null, 0, null, resolution, null, inkVisibility);
    }
  }
  const waterMasks = [null, null];
  if (showWaterHatch) {
    const drawWater = (polygon, site) => {
      const cover = trimDrawingFace(polygon.map(projectView), sheetEdges);
      if (cover.length < 3) return;
      const mask = waterMasks[Number(site)] ??= new Uint8Array(depth.length);
      // The mask sits on the water surface, which has already written its depth.
      const raised = cover.map(([x, y, z]) => [x, y, z + 0.00001]);
      rasterDrawingPolygon(depth, columns, rows, raised, mask, null, null, 0, null, resolution, null, inkVisibility);
    };
    for (const { polygon, site } of waterSurfaces) drawWater(polygon, site);
    for (const { triangle, bed, depth: waterDepth, site } of waterPlans) {
      const level = bed ? waterLevels.get(bed) : triangle[0][2];
      if (!Number.isFinite(level) || planCut >= level || (waterDepth > 0 && planCut < level - waterDepth)) continue;
      const cap = bed ? clipDrawingPolygon(triangle, { x: 0, y: 0, z: 1, level: planCut }) : triangle;
      drawWater(trimDrawingFace(cap.map(([x, y]) => [x, y, planCut - 0.00001]), clips), site);
    }
    const acrossY = projectToView([0, 1, 0]),
      vertical = [acrossY[0] * scale, acrossY[1] * scale, acrossY[2]],
      heightAt = p => (p[0] - originX) / scale * right[1] - (p[1] - originY) / scale * up[1] + p[2] * back[1];
    for (const { edge: [a, b], others, bed, depth: waterDepth, site } of waterEdges) {
      const level = waterLevels.get(bed);
      if (waterDepth == null && !Number.isFinite(level)) continue;
      const opposite = point => {
        const offset = waterDepth ?? Math.max(0, level - heightAt(point));
        return point.map((value, i) => value + vertical[i] * offset);
      };
      drawWater(trimDrawingFace([a, b, opposite(b), opposite(a)], others), site);
    }
  }
  const marks = [],
    section = [],
    recedingSection = [],
    seen = new Set(),
    tolerance = 0.008;
  const coordinate = (p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
  function strokeVisible(startPoint, endPoint, collect, atFrontCut = false, meshEdge = false) {
    const paperLine = clipDrawingLine(projectView(startPoint), projectView(endPoint), sheetEdges);
    if (!paperLine) return;
    const [a, b] = paperLine;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Suppress isolated mesh detail below the printed pen's resolution.
    // Explicit lines can include short pieces of a longer authored curve.
    if (length < (meshEdge ? 0.32 : 0.0001)) return;
    function emit(start, end) {
      if (end <= start + 1e-9) return;
      const first = start === 0 ? a : drawingMix(a, b, start),
        last = end === 1 ? b : drawingMix(a, b, end),
        from = coordinate(first), to = coordinate(last),
        fromKey = Math.round(first[0] * 10000) + ',' + Math.round(first[1] * 10000),
        toKey = Math.round(last[0] * 10000) + ',' + Math.round(last[1] * 10000),
        key = fromKey < toKey ? fromKey + '/' + toKey : toKey + '/' + fromKey;
      if (fromKey === toKey || seen.has(key)) return;
      seen.add(key);
      collect('M' + from + 'L' + to, first, last);
    }
    if (atFrontCut) return emit(0, 1);
    let visibleFrom = 0;
    for (const [start, end] of inkVisibility.hiddenIntervals(a, b, tolerance)) {
      emit(visibleFrom, start);
      visibleFrom = Math.max(visibleFrom, end);
      if (visibleFrom >= 1) return;
    }
    emit(visibleFrom, 1);
  }
  // Draw section cuts first in the deduplication set so their heavier weight wins.
  // The camera-facing cut already clips everything in front of it. Avoid testing
  // its strokes against sampled background depths, which vary with the lens.
  const frontDepth = clips.reduce(
    (nearest, plane) =>
      Math.abs(plane.x) < 1e-9 && Math.abs(plane.y) < 1e-9 && plane.z > 0.999999
        ? Math.min(nearest, plane.level / plane.z)
        : nearest,
    Infinity
  );
  splitLiftWallCuts(liftWallCuts, capSegments, scale);
  const cutVisibility = {
    optics,
    depth,
    raster,
    frontDepth,
    sheetEdges
  },
    cutFills = drawingCutFills(capSegments, clips, cutVisibility),
    liftWallFills = drawingCutFills(liftWallCuts, clips, cutVisibility),
    concreteFills = drawingCutFills(concreteCaps, clips, cutVisibility),
    detailCutFills = Object.fromEntries(Object.entries(detailCaps).filter(([, caps]) => caps.length)
      .map(([role, caps]) => [role, drawingCutFills(caps, clips, cutVisibility)])),
    mastFills = mastHatch && !buildingHidden ? drawingMastFills(geometry.mastBore, planes, clips, projectToSheet, cutVisibility) : [];
  for (const [a, b, role] of cutLines) {
    const atFrontCut = Math.abs(a[2] - frontDepth) < 1e-7 && Math.abs(b[2] - frontDepth) < 1e-7;
    strokeVisible(
      a,
      b,
      (command, from, to) => {
        if (role) {
          marks.push({ command, from, to, depth: (from[2] + to[2]) / 2, role, cut: true });
          return;
        }
        const lines = optics && (from[2] + to[2]) / 2 < -1e-7 ? recedingSection : section;
        lines.push({ command, from, to });
      },
      atFrontCut
    );
  }
  const waterlineSegments = [[], []];
  for (const { edge: [a, b], site } of waterlineEdges)
    strokeVisible(a, b, (_, from, to) => waterlineSegments[Number(site)].push([from, to]));
  const groundlineSegments = [], formedGroundline = [], grade = geometry.groundGrade;
  function unchangedGround([x, y, z]) {
    if (!grade) return true;
    const across = (x - originX) / scale, rise = (originY - y) / scale,
      u = grade.position[0] + right[0] * across + up[0] * rise + back[0] * z,
      v = grade.position[1] + right[2] * across + up[2] * rise + back[2] * z;
    return Math.abs(siteTerrainHeight(grade.original, u, v) - siteTerrainHeight(grade.finished, u, v)) < 0.08;
  }
  for (const { plane, earth, paving, sectionPoint, coreReach } of sectionClips) {
    // A front-facing ground edge sits on the cut itself. Keep its weight even where
    // nearby terrain or the soil hatch writes a slightly closer depth sample.
    const atFrontCut = Math.abs(plane.x) < 1e-9 && Math.abs(plane.y) < 1e-9 &&
      plane.z > 0.999999 && Math.abs(plane.level / plane.z - frontDepth) < 1e-7;
    for (const edge of earth)
      for (const [a, b] of drawingExposedGroundEdges(edge, sectionPoint, paving, coreReach)) {
        if (unchangedGround(drawingMix(a, b, 0.5)))
          strokeVisible(a, b, (_, from, to) => groundlineSegments.push([from, to]), atFrontCut);
        else strokeVisible(a, b, command => formedGroundline.push(command), atFrontCut);
      }
  }
  const waterlines = waterlineSegments.map(segments => drawingWaterlinePath(segments, pixelsPerMillimetre)),
    waterlinePath = waterlines.join(''),
    groundlinePath = drawingGroundlinePath(groundlineSegments, pixelsPerMillimetre) + formedGroundline.join('');
  function strokeModelEdge(a, b, component, detail, texture = false, bodies = null, role = '', meshEdge = false) {
    if (detailPens[role]?.width === 0 || (detailStyles[role]?.lineOpacity ?? buildingInk) === 0) return;
    const clipped = clipDrawingLine(projected[a], projected[b], clips);
    if (clipped)
      strokeVisible(clipped[0], clipped[1], (command, from, to) => {
        const boundary = bodies?.length
          ? drawingBoundary(outline.owner, columns, rows, from, to, bodies, resolution)
          : '';
        marks.push({
          command,
          depth: (from[2] + to[2]) / 2,
          component,
          role,
          detail,
          texture,
          from,
          to,
          boundary
        });
      }, false, meshEdge);
    if (foregroundClips && component === 'docks' && !texture) {
      const exposed = clipDrawingLine(projected[a],projected[b],foregroundClips);
      if (exposed) strokeVisible(exposed[0],exposed[1],command => foregroundInk.push(command));
    }
  }
  if (buildingInk > 0 && detailPens.interior?.width !== 0 && detailStyles.interior?.lineOpacity !== 0)
    for (const [a,b] of windowCuts) strokeVisible(a,b,(command,from,to) => marks.push({
      command,from,to,depth:(from[2]+to[2])/2,component:'core',detail:1,role:'interior'
    }),Math.abs(a[2]-frontDepth)<1e-7 && Math.abs(b[2]-frontDepth)<1e-7);
  for (const edge of geometry.edges) {
    const {start,end} = edge,
      faces = filteredFaces || (hideBuriedServices && edge.faces.some(face => face.drawingDetail?.buriedService))
        ? edge.faces.filter(showFace) : edge.faces;
    if (!faces.length) continue;
    const first = faces[0];
    if (first.water && surfaceLinePlanes.size && faces.every(face => face.water) && sectionClips.some(({ plane }) =>
      Math.abs(drawingDistance(projected[start], plane)) < 1e-6 &&
      Math.abs(drawingDistance(projected[end], plane)) < 1e-6)) continue;
    // Silhouette edges face the lens itself in a section perspective.
    let towardLens = back;
    if (sectionLens) {
      const [x, y, z] = projected[start],
        across = midX - (x - originX) / scale,
        height = (y - originY) / scale - lensY,
        depth = sectionLens.cutDepth + focalDistance - z;
      towardLens = back.map((value, i) => value * depth + right[i] * across + up[i] * height);
    }
    const facing = dot(first.normal, towardLens);
    const silhouette =
      faces.length === 1 ||
      faces.slice(1).some((other) => {
        const similarity = Math.abs(dot(first.normal, other.normal)),
          otherFacing = dot(other.normal, towardLens);
        // Coplanar triangles disappear. Smooth fans show a stroke only at a silhouette.
        return similarity < 0.9999 && facing * otherFacing <= 0;
      });
    const crease = faces
      .slice(1)
      .some((other) => Math.abs(dot(first.normal, other.normal)) < 0.985);
    const bodies = outline && faces.map((face) => face.body).filter(Boolean);
    const joint = pens.componentOutlines && bodies.some((body) => body !== bodies[0]);
    if (silhouette || crease || joint) {
      const texture = faces.every(face => face.texture),
        role = detailRole(first) ||
          ((!silhouette || texture) && first.drawingDetail?.facadeShell ? 'facade' : '');
      strokeModelEdge(start, end, first.component, silhouette ? 0 : 0.52, texture, bodies, role, true);
    }
  }
  for (const line of geometry.lines) {
    if (hideDetail(line) || hiddenEntourage.has(line.entourage) || (line.planDoor && !drawDoorSymbol(line.planDoor))) continue;
    const { a, b, component, texture, drawingDetail } = line,
      role = detailRole(line) || (texture && drawingDetail?.facadeShell ? 'facade' : '');
    strokeModelEdge(a, b, component, 1, texture, null, role);
  }
  const ranked = pens.widths
      .map((width, index) => ({ width, index }))
      .sort((a, b) => b.width - a.width),
    count = ranked.length,
    sketch = pens.style === 'sketch';
  const inheritedPaths = () => Object.fromEntries(inheritedPens.map(([role]) => [
    role, Array.from({ length: count }, () => [])
  ]));
  const penPaths = (cuts) => ({
    ink: Array.from({ length: count }, () => [[], [], []]),
    texture: Array.from({ length: count }, () => []),
    details: Object.fromEntries(Object.keys(detailPens).map(role => [role, []])),
    detailTextures: Object.fromEntries(Object.keys(detailPens).map(role => [role, []])),
    inheritedDetails: inheritedPaths(),
    inheritedDetailTextures: inheritedPaths(),
    pencil: [],
    pencilEcho: [],
    silhouetteInk: [],
    componentInk: [],
    section: cuts
  });
  // Separate receding ink so the section can soften its background while keeping the cut legible.
  const front = penPaths(section),
    behind = optics && penPaths(recedingSection);
  let far = Infinity,
    near = -Infinity;
  for (const mark of marks) {
    far = Math.min(far, mark.depth);
    near = Math.max(near, mark.depth);
  }
  // Base the intervals on visible strokes so a clip or a cropped sheet still uses the pen range.
  for (const mark of marks) {
    // Keep the same physical pens while giving the linework behind the cut its own opacity.
    const { ink, texture, pencil, pencilEcho, silhouetteInk, componentInk, details, detailTextures,
      inheritedDetails, inheritedDetailTextures } =
      behind && mark.depth < -1e-7 ? behind : front;
    if (details[mark.role]) {
      (mark.texture ? detailTextures : details)[mark.role].push(mark);
      continue;
    }
    const position = near > far ? (near - mark.depth) / (near - far) : 0;
    const index = mark.cut ? ranked[0].index
      : pens.mode === 'component'
        ? pens.components[mark.component]
        : ranked[
            pens.mode === 'distance'
              ? Math.min(count - 1, Math.floor(position * count))
              : Math.round((count - 1) * mark.detail)
          ].index;
    const silhouette = pens.silhouette && mark.boundary === 'silhouette',
      component = pens.componentOutlines && mark.boundary;
    if (inheritedDetails[mark.role]) {
      const output = mark.texture ? inheritedDetailTextures : inheritedDetails;
      output[mark.role][!mark.texture && (silhouette || component) ? ranked[0].index : index].push(mark);
      continue;
    }
    if (mark.texture) {
      texture[index].push(mark);
      continue;
    }
    const { from, to } = mark,
      noise = sketch ? Math.sin(from[0] * 12.9898 + from[1] * 78.233) * 43758.5453 : 0,
      variation = noise - Math.floor(noise),
      pressure = sketch && mark.detail < 1 ? (variation < 0.22 ? 1 : variation > 0.78 ? 2 : 0) : 0;
    // Promote each stroke once. When both options apply, the overall silhouette owns the stroke.
    if (silhouette) silhouetteInk.push(mark);
    else if (component) componentInk.push(mark);
    else ink[index][pressure].push(mark);
    if (!sketch || mark.detail >= 1 || (mark.detail > 0 && variation > 0.38)) continue;

    const dx = to[0] - from[0],
      dy = to[1] - from[1],
      length = Math.hypot(dx, dy);
    if (length < 5) continue;
    // Follow a visible edge with a bowed graphite stroke. An occasional shorter pass gives
    // longer edges the retraced look of a pencil layout. The offsets are stable on re-export.
    const tx = dx / length,
      ty = dy / length,
      bow = (variation < 0.5 ? -1 : 1) * (1.5 + variation * 2.1),
      lead = 1.5 + variation * 2.1,
      a = [from[0] - tx * lead - ty * bow * 0.4, from[1] - ty * lead + tx * bow * 0.4],
      b = [to[0] + tx * lead - ty * bow * 0.3, to[1] + ty * lead + tx * bow * 0.3],
      middle = [(from[0] + to[0]) / 2 - ty * bow, (from[1] + to[1]) / 2 + tx * bow];
    pencil.push('M' + coordinate(a) + 'Q' + coordinate(middle) + ' ' + coordinate(b));
    if (length > 13 && variation > 0.72) {
      const start = [from[0] - tx * 2 + ty * bow * 0.6, from[1] - ty * 2 - tx * bow * 0.6],
        end = [from[0] + dx * 0.68 + ty * bow * 0.7, from[1] + dy * 0.68 - tx * bow * 0.7];
      pencilEcho.push('M' + coordinate(start) + 'L' + coordinate(end));
    }
  }
  const construction = sketch && buildingInk > 0
    ? constructionGuides(
        geometry.model,
        camera,
        (point) =>
          projectView([
            originX + dot(point, right) * scale,
            originY - dot(point, up) * scale,
            dot(point, back)
          ]),
        coordinate
      )
    : '';
  if (washLayers) compositeDrawingWash(washLayers);
  const colourFills = paint ? traceDrawingFills(paint.data, columns, rows, resolution, inkVisibility) : [],
    foregroundFills = foregroundPaint
      ? traceDrawingFills(foregroundPaint.data, columns, rows, resolution, foregroundVisibility).map(fill => ({ ...fill,
          opacity: fill.opacity * buildingOpacity / 100 }))
      : [];
  const joinInk = strokes => joinedDrawingInk(strokes, coordinate);
  function joinInheritedPaths(byRole) {
    return Object.fromEntries(inheritedPens.map(([role, { lineOpacity }]) => [
      role, { opacity: lineOpacity / 100, paths: byRole[role].map(joinInk) }
    ]));
  }
  function joinPaths({ ink, texture, details, detailTextures, inheritedDetails, inheritedDetailTextures,
    pencil, pencilEcho, section, silhouetteInk, componentInk }) {
    return {
      pencil: pencil.join(''), pencilEcho: pencilEcho.join(''),
      section: joinInk(section), silhouetteInk: joinInk(silhouetteInk), componentInk: joinInk(componentInk),
      details: Object.fromEntries(Object.entries(details).map(([role, strokes]) => [role, joinInk(strokes)])),
      detailTextures: Object.fromEntries(Object.entries(detailTextures).map(([role, strokes]) => [role, joinInk(strokes)])),
      inheritedDetails: joinInheritedPaths(inheritedDetails),
      inheritedDetailTextures: joinInheritedPaths(inheritedDetailTextures),
      ink: ink.map((pen) => pen.map(joinInk)),
      texture: texture.map(joinInk)
    };
  }
  const groundFills = groundMask ? traceDrawingFills(groundMask, columns, rows, resolution).map(({d})=>d) : [],
    waterFillGroups = waterMasks.map(mask => mask ? traceDrawingFills(mask, columns, rows, resolution).map(({d})=>d) : []),
    waterFills = waterFillGroups.flat();
  return {
    ...joinPaths(front),
    perspective: behind && joinPaths(behind),
    construction,
    cutFills,
    liftWallFills,
    interiorFills: interiorSections.fills,
    concreteFills,
    detailCutFills,
    detailCutOpacity: Object.fromEntries(Object.keys(detailCutFills).map(role => [role, detailFills[role].fillOpacity / 100])),
    buildingLineOpacity: buildingInk / 100,
    buildingFillOpacity: buildingOpacity / 100,
    mastFills,
    groundFills,
    groundFill: soilStyle,
    waterFills,
    waterFillGroups,
    waterFill,
    waterline: waterlinePath,
    waterlines,
    groundline: groundlinePath,
    detailPens,
    pens,
    heaviest: ranked[0].index,
    populated:
      marks.length > 0 || section.length > 0 || recedingSection.length > 0 || cutFills.length > 0 || liftWallFills.length > 0 || concreteFills.length > 0 || mastFills.length > 0 || groundFills.length > 0 || waterFills.length > 0 || interiorSections.used.size > 0 || Boolean(waterlinePath || groundlinePath),
    basis,
    scale,
    originX,
    originY,
    centeredY,
    grounded,
    depth: retainDepth ? depth : null,
    depthAt: drawingDepthAt,
    raster,
    optics,
    colourFills,
    foregroundFills,
    foregroundInk:foregroundInk.join(''),
    exportFills: hybrid
      ? drawingExportFills.bind(null,
          filteredFaces || hideBuriedServices ? geometry.faces.filter(showFace) : geometry.faces,
          geometry.points, seeThrough, clips, width, height, sun, optics ? projectView : null, washLightness, washStyles,
          { basis, originX, originY, scale, materialRole: face => washRole(detailRole(face)) })
      : null,
    width,
    height,
    pixelsPerMillimetre,
    denominator,
    margin,
    drawingHeight,
    cropped:
      originX + bounds.left * scale < margin - 0.1 ||
      originX + bounds.right * scale > width - margin + 0.1 ||
      originY + bounds.top * scale < margin - 0.1 ||
      originY + bounds.bottom * scale > margin + drawingHeight + 0.1
  };
}
