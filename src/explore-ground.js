'use strict';

function walkOnGlassLayer(layer) {
  return /^(?:Assembly_Atrium_Walkway_Glass|Swing_Boarding_Platform_Panes|Site_Canal_Lookout_Glazing|Site_Canal_Atrium_Walk_On_Glass)$/.test(layer);
}

// Index the rendered surfaces so a visitor can move freely through fitted routes, off the
// district paths on dry ground, and across stairs and bridges at their actual elevations.
function exploreGround(mesh, visitors = false) {
  const ground = { surface, stepMaterial, blocked, step, wallNear, roomDoors:[] }, stairFloors = new Set(), restricted = new Set(), exteriorWalls = new Set();
  const size = 4, cells = new Map(), key = (x, z) => Math.floor(x / size) * 65536 + Math.floor(z / size),
    publicIce = /^(?:Site canal ice|Site_Public_Canal_Ice_Access|Site_Infinite_Rinse_Winter_Practice_Ice)$/,
    walkable = [
      /^(Reference|Site terrain|.*(?:Promenade|_Plaza|Walkable|_Bridge_Deck|_Deck_Surface))/i,
      /^Site_(?:District_Paths|District_Pedestrian_Bridge_(?:Decks|Approaches)|Foundation_Platform|Canal_Lookout_Deck)/,
      /^Site_(?:Access_(?:Lobby_Walks|Stairs|Ramps|Moat_Approaches|Mapped_Path_Tie)|Gantry_Ride_Boarding|Firehall_(?:Quay_Stair|Roof_Stair|Roof_Module_Assembly_Module_Chassis)|Canal_Atrium_(?:Water_Stair|Dock$|Public_Landing|Walk_Connector|Ground_Bridge))/,
      /^Site_Public_Realm_(?:Terraces|Parcel_Path_Rooms)$/,
      /^Site_Firehall_Boat_Core_Joint$/,
      publicIce,
      /^Site_Infinite_Rinse_(?:Court|Pad)$/,
      /^Site_Attraction_.*(?:Stairs|Gangway|Bank_Path|Boarding|Station|Dock)/,
      /^Assembly_(?:Floor_|Roof_Deck|Greenhouse_Ground|Atrium_(?:Bridges|.*Stair)|Lobby_Galleries|Open_)/,
      /^(?:Assembly_Module_(?:Chassis|Terrace|Dock_Collar)|Assembly_Dock_(?:Threshold|Passage)|Circulation_.*_Dock_Thresholds)/,
      /^Module_Balconies_L\d+_/,
      /^(?:Swing_Boarding_(?:Deck|Platform|Stairs|Ramp)|Roof_(?:Pedestrian_Links|Lift_Access|Retail_(?:Floor|Threshold))|Crane_Drawbridge)/,
      /^Infinite_Rinse_.*(?:Walk|Crossing|Boarding)/
    ],
    obstacles = [
      /^Atrium_(?:Filter_(?:Bed_(?:Media|Ceramic)|Bench_(?:Timber|Upholstery))|Bathing_Pool_Ceramic|Mast_Timber)/,
      /^Climbing_(?:L\d+_Wall|Atrium_(?:Wall|Back_Frame|Belay_Deck_Surface))/,
      /^Site_Firehall_(?:Boat_(?:Core_Joint|Structure)|Crew_Deck_Surface|Mouth_Enclosure|Garage_Doors_Closed|Workshop_Enclosure)/,
      /^Site_Firehall_Roof_(?:Guard|Module_Assembly_Module_(?:Skin|Windows|Interior_Partitions)|Stair)/,
      /^Roof_Commercial_Retail(?:_Upper)?$/,
      /^(?:Assembly_|Infinite_Rinse_|Swing_(?:Tower|Boarding)|Roof_(?:(?:Atrium_)?Railings|Lift_Service)|Crane_.*(?:Columns|Piers|Barrier))/,
      /^Site_(?:District_Pumphouse|District_Path_Furniture|District_Pedestrian_Bridge_Rails|Canal_Concrete_Walls|Canal_Lookout_Guards)/,
      /^Site_(?:Attraction_(?:Fitted_Gangway|Ride_Approach_Guards)|Public_Realm_Parcel_(?:Furniture|Windbreak_Glazing))$/,
      /^Site_(?:Foundation_(?:Stem_Walls|Runway_Piers|Access_Piers|Bank_Bents)|Gantry_Ride_Lift|Moat_Guards|Access_Handrails|Canal_Atrium_(?:Water_Stair|Public_Landing|Ground_Bridge|(?:Bank|Landing|Stair)_Guards)|Attraction_(?:Canal_Swing_Structure|Swing_Boat_Control)|.*(?:Boarding|Retaining_Walls|Stairs|Dock|Parklet|Plaza|Patio_Enclosure))/
    ],
    decoration = /(?:^|_)Ice(?:_|$)|Snow|Graffiti|Paving_Joint|Grain|Shadows|Light|Atrium_Accent_Wash|Gondolas|Boarding_Step|_Planting|_Grass|_Rooftop_Panels/i;
  for (const [index, group] of mesh.groups.entries()) {
    const { layer } = group, next = mesh.groups[index + 1];
    if (group.cyclePart && !group.cyclePart.startsWith(GANTRY_CYCLE_MODULE)) continue;
    if (decoration.test(layer) && !publicIce.test(layer)) continue;
    // The lift trip keeps the visitor inside its car. Winter module doors open on approach.
    if (layer === CORE_ROOM_DOOR || /^Assembly_(?:Core_Lift_Cab(?:_Door|_Light)?|(?:Module|Lobby)_Auto_Door)$/.test(layer)) continue;
    const deckGlass = walkOnGlassLayer(layer),
      stairs = visitors && /Stair|(?:^|_)Steps(?:_|$)/i.test(layer),
      basin = visitors && /^Atrium_(?:Filter_(?:Water|Bed_Media)|Bathing_(?:Water|Pool_Ceramic))$/.test(layer),
      piers = visitors && /^Site_Foundation_(?:Runway_Piers|Access_Piers|Bank_Bents)$/.test(layer),
      socialWall = visitors && window.polyNationNativeLife && /^(?:Site_District_Pumphouse_Theatre|Site_Firehall_Workshop_Enclosure|Assembly_Core_(?:Facade|Skin|Wall)|Assembly_.*Exterior_Wall)/.test(layer),
      walks = deckGlass || walkable.some(pattern => pattern.test(layer)),
      blocks = basin || stairs || piers || obstacles.some(pattern => pattern.test(layer));
    if (!walks && !blocks) continue;
    for (const kind of ['solid', 'glass']) {
      const vertices = mesh[kind], end = next?.[kind] ?? vertices.length;
      for (let i = group[kind]; i < end; i += 30) {
        const normalY = Math.abs(vertices[i + 4]), floor = (kind === 'solid' || deckGlass) && walks && normalY >= 0.60;
        const boundary = blocks && (stairs || basin || !floor && normalY < 0.79 && vertices[i+6] <= 1.1);
        if (!floor && !boundary) continue;
        const pad = boundary ? visitors ? 0.62 : 0.24 : 0;
        const x0 = vertices[i], x1 = vertices[i+10], x2 = vertices[i+20],
          z0 = vertices[i+2], z1 = vertices[i+12], z2 = vertices[i+22],
          left = Math.floor((Math.min(x0,x1,x2) - pad) / size),
          right = Math.floor((Math.max(x0,x1,x2) + pad) / size),
          front = Math.floor((Math.min(z0,z1,z2) - pad) / size),
          back = Math.floor((Math.max(z0,z1,z2) + pad) / size);
        // Offsets refer to the original geometry, including glazed guards, without another mesh copy.
        const offset = kind === 'glass' ? -i - 1 : i;
        if (floor && stairs) stairFloors.add(offset);
        if (basin) restricted.add(offset);
        if (socialWall && boundary && kind === 'solid' && normalY < .15 &&
          Math.max(vertices[i+1],vertices[i+11],vertices[i+21])-Math.min(vertices[i+1],vertices[i+11],vertices[i+21]) > 1.55)
          exteriorWalls.add(offset);
        for (let x = left; x <= right; x++) for (let z = front; z <= back; z++) {
          const code = x * 65536 + z;
          let cell = cells.get(code);
          if (!cell) cells.set(code, cell = { floors: [], obstacles: [] });
          if (floor) cell.floors.push(offset);
          if (boundary) cell.obstacles.push(offset);
        }
      }
    }
  }

  function wallNear([x,y,z], reach) {
    let best = null, distance = reach;
    const a = mesh.solid;
    const firstX = Math.floor((x-reach)/size), lastX = Math.floor((x+reach)/size),
      firstZ = Math.floor((z-reach)/size), lastZ = Math.floor((z+reach)/size), seen = new Set();
    for (let u=firstX;u<=lastX;u++) for (let v=firstZ;v<=lastZ;v++) {
      for (const i of cells.get(u*65536+v)?.obstacles ?? []) {
        if (!exteriorWalls.has(i) || seen.has(i)) continue;
        seen.add(i);
        const crossing = [];
        for (const p of [i,i+10,i+20]) {
          const q = p === i+20 ? i : p+10, h = y+1.05;
          if ((a[p+1]<h)===(a[q+1]<h)) continue;
          const t = (h-a[p+1])/(a[q+1]-a[p+1]);
          crossing.push([a[p]+t*(a[q]-a[p]),a[p+2]+t*(a[q+2]-a[p+2])]);
        }
        if (crossing.length !== 2) continue;
        const { nearest:point, distance:gap } = canalWalkDistance([x,z],crossing);
        if (gap >= distance || gap<.45) continue;
        const heading = Math.atan2(a[i+5],a[i+3]), toward = Math.cos(heading)*(x-point[0])+Math.sin(heading)*(z-point[1]);
        best = {point, facing:heading+(toward<0 ? Math.PI : 0)};
        distance = gap;
      }
    }
    return best;
  }

  function surface(x, z, y, up = 0.31, down = 0.48, wheels = false, report = null) {
    let height = -Infinity, support;
    for (const offset of cells.get(key(x,z))?.floors ?? []) {
      if (wheels && stairFloors.has(offset)) continue;
      const a = offset < 0 ? mesh.glass : mesh.solid, i = offset < 0 ? -offset - 1 : offset;
      if (Math.max(a[i+1], a[i+11], a[i+21]) < y - down ||
          Math.min(a[i+1], a[i+11], a[i+21]) > y + up) continue;
      const u = a[i+10] - a[i], v = a[i+12] - a[i+2], w = a[i+20] - a[i], q = a[i+22] - a[i+2],
        dx = x - a[i], dz = z - a[i+2], cross = u*q - v*w;
      if (Math.abs(cross) < 1e-8) continue;
      const b = (dx*q - dz*w) / cross, c = (u*dz - v*dx) / cross;
      if (b < -1e-6 || c < -1e-6 || b+c > 1.000001) continue;
      const h = a[i+1]*(1-b-c) + a[i+11]*b + a[i+21]*c;
      if (h >= y - down && h <= y + up && h > height) {
        height = h;
        if (report) support = offset;
      }
    }
    if (report) report.offset = support;
    return Number.isFinite(height) ? height : null;
  }

  function stepMaterial([x,y,z]) {
    const report = {}, finish = RENDER_SURFACE;
    surface(x,z,y,.045,.09,false,report);
    const material = report.offset >= 0 ? mesh.renderSurfaces?.solid[report.offset/10] : undefined;
    if (material===undefined) return null;
    if (material===finish.snow) return 'step-snow';
    if ([finish.deckTimber,finish.timber,finish.horizontalTimber].includes(material)) return 'step-wood';
    return 'step-stone';
  }

  function blocked(x, z, y, radius = 0.215, wheels = false) {
    const cycle = mesh.craneExchange, dock = cycle?.docks.get(cycle.frame?.locked);
    if (dock && craneCycleWithinDock(dock, craneCycleLocalFeet(mesh,[x,y,z]), true)) return true;
    for (const door of ground.roomDoors) {
      const [hx,hy,hz] = door.hinge, px = x-hx, pz = z-hz;
      if (Math.abs(y-hy)>.45 || Math.abs(px)>door.width+.26 || Math.abs(pz)>door.width+.26) continue;
      const bearing = door.yaw+Math.PI/2-door.amount*1.56,
        dx = Math.cos(bearing), dz = Math.sin(bearing), t = clamp(px*dx+pz*dz,0,door.width);
      if ((px-t*dx)**2+(pz-t*dz)**2<.243**2) return true;
    }
    for (const offset of cells.get(key(x,z))?.obstacles ?? []) {
      const a = offset < 0 ? mesh.glass : mesh.solid, i = offset < 0 ? -offset - 1 : offset;
      const forbidden = restricted.has(offset), stair = stairFloors.has(offset);
      if (stair && !wheels) continue;
      // Planted beds and water remain excluded even when a deck passes behind them.
      const low = y + (forbidden || stair ? -0.035 : wheels ? 0.055 : 0.27), high = y + 1.65;
      if (Math.max(a[i+1],a[i+11],a[i+21]) <= low || Math.min(a[i+1],a[i+11],a[i+21]) >= high) continue;
      if (Math.min(a[i],a[i+10],a[i+20]) > x+radius || Math.max(a[i],a[i+10],a[i+20]) < x-radius ||
          Math.min(a[i+2],a[i+12],a[i+22]) > z+radius || Math.max(a[i+2],a[i+12],a[i+22]) < z-radius) continue;
      const ny = a[i+4];
      if (forbidden || stair) {
        const side = (p,q)=>(a[q]-a[p])*(z-a[p+2])-(a[q+2]-a[p+2])*(x-a[p]);
        const b = side(i,i+10), c = side(i+10,i+20), d = side(i+20,i);
        if ((b>=0 && c>=0 && d>=0 || b<=0 && c<=0 && d<=0) && Math.abs(ny)>.15) return true;
      }
      // Keep only the part of a face at body height. Projecting the entire
      // side of a sloping beam would block visitors under its high end.
      const polygon = [];
      for (const p of [i,i+10,i+20]) {
        const q = p === i+20 ? i : p+10, y0 = a[p+1], y1 = a[q+1];
        if (y0 >= low && y0 <= high) polygon.push([a[p],a[p+2]]);
        for (const height of y0 < y1 ? [low,high] : [high,low]) {
          if (height <= Math.min(y0,y1) || height >= Math.max(y0,y1)) continue;
          const t = (height-y0)/(y1-y0);
          polygon.push([a[p]+t*(a[q]-a[p]),a[p+2]+t*(a[q+2]-a[p+2])]);
        }
      }
      let left = false, right = false;
      for (const [j,[u,v]] of polygon.entries()) {
        const [w,s] = polygon[(j+1)%polygon.length],
          dx = w-u, dz = s-v, px = x-u, pz = z-v,
          side = dx*pz-dz*px,
          t = clamp((px*dx + pz*dz)/(dx*dx + dz*dz || 1),0,1);
        left ||= side > 0;
        right ||= side < 0;
        if ((px-t*dx)**2 + (pz-t*dz)**2 < radius**2) return true;
      }
      if (Math.abs(ny) > .06 && polygon.length >= 3 && (left || right) && !(left && right)) return true;
    }
    return false;
  }

  function step(at, dx, dz) {
    // Sliding along one axis lets the visitor turn through doorways without sticking to a wall.
    for (const [u,v] of [[dx,dz],[dx,0],[0,dz]]) {
      if (!u && !v) continue;
      const x = at[0] + u, z = at[2] + v, y = surface(x,z,at[1]);
      if (y !== null && !blocked(x,z,y)) return [x,y,z];
    }
    return at;
  }
  return ground;
}

// Frustum-test static batches before submitting them to the GPU. Walking near a wall
// should not require drawing the rest of the district, especially on integrated graphics.
function exploreDrawRanges(mesh, motion) {
  const ranges = {};
  for (const kind of ['solid', 'glass', 'lines']) {
    const a = mesh[kind], batch = [], count = kind === 'lines' ? 960 : 1440,
      animated = mesh.groups.flatMap((group,i) => group.cyclePart || group.layer === CORE_ROOM_DOOR || /^Crane_(Traveling|Caterpillar|Moat_Barrier|Drawbridge)|^Swing_Crown|^Assembly_(Core_Lift_(Cab|Cab_Door|Leaf)|(?:Module|Lobby)_Auto_Door)$/.test(group.layer)
        ? [[group[kind],mesh.groups[i+1]?.[kind] ?? a.length]] : []),
      movingAt = motion?.starts[kind] ?? a.length;
    // Bounds reference the scene's buffers. Animated ranges stay visible regardless of their initial pose.
    for (let start = 0; start < a.length; start += count*10) {
      const end = Math.min(a.length,start+count*10);
      if (end > movingAt || animated.some(([first,last]) => start < last && end > first)) {
        batch.push({ start:start/10, count:(end-start)/10, radius:Infinity });
        continue;
      }
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = start; i < end; i += 10) {
        x0 = Math.min(x0,a[i]); x1 = Math.max(x1,a[i]);
        y0 = Math.min(y0,a[i+1]); y1 = Math.max(y1,a[i+1]);
        z0 = Math.min(z0,a[i+2]); z1 = Math.max(z1,a[i+2]);
      }
      batch.push({ start:start/10, count:(end-start)/10, center:[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],
        radius:Math.hypot(x1-x0,y1-y0,z1-z0)/2 });
    }
    ranges[kind] = batch;
  }
  return ranges;
}

function exploreVisibleRanges(ranges, eye, basis, aspect, half, perspective = true) {
  const sx = aspect*half, dx = Math.hypot(sx,1), dy = Math.hypot(half,1),
    { back,right,up } = basis, visible = [];
  for (const range of ranges) {
    const { count, start, center, radius } = range;
    if (center) {
      const relative = sub(center,eye), depth = -dot(relative,back);
      const width = Math.abs(dot(relative,right)), height = Math.abs(dot(relative,up));
      if (perspective) {
        if (depth+radius < 0.065 || width > sx*depth+dx*radius || height > half*depth+dy*radius) continue;
      } else if (width > sx+radius || height > half+radius) continue;
    }
    const previous = visible.at(-1);
    if (previous && previous.start+previous.count === start) previous.count += count;
    else visible.push({ start,count });
  }
  return visible;
}
