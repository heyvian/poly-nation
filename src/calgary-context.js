'use strict';

const CALGARY_MASSING_LAYER = 'Desktop_Calgary_Context';
const CALGARY_CITY_CELL = 320;
const CALGARY_LAND_RANGE = 11600;

// The registered study limit includes every design parcel. Keep all outside
// massing out of that rectangle, including outlines with edges crossing it.
function outsideWestVillage(outline, registration) {
  const [left, top, right, bottom] = WEST_VILLAGE_PLAN.limits,
    page = outline.map(point => westVillageToPage(point, registration));
  return page.every(([x]) => x < left) || page.every(([x]) => x > right) ||
    page.every(([,y]) => y < top) || page.every(([,y]) => y > bottom);
}

function calgaryGroundAxis(half, count, min, max) {
  const west = Math.max(0, Math.ceil((-half - min) / 110)),
    east = Math.max(0, Math.ceil((max - half) / 110));
  return [
    ...Array.from({ length: west }, (_, i) => -half - 110 * (west - i)),
    ...Array.from({ length: count }, (_, i) => -half + 2 * half * i / (count - 1)),
    ...Array.from({ length: east }, (_, i) => half + 110 * (i + 1))
  ];
}

function calgaryGridIndex(axis, coordinate) {
  let low = 0, high = axis.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (axis[middle] <= coordinate) low = middle;
    else high = middle;
  }
  return low;
}

// Blend coarse grades sampled from the building survey into the saved DEM
// along all four edges. The original terrain sample positions stay on the seam.
function drawCalgaryGround(mesh, terrain, buildings, registration, winter, river, compact) {
  const half = terrain.size / 2, bounds = [-half, -half, half, half],
    bays = new Map(), sampleSize = 120;
  const bankBlend = (x,z) => clamp((Math.max(Math.abs(x),Math.abs(z))-half)/48,0,1);
  function surveyKey(x, z) {
    return x + '/' + z;
  }
  for (const { outline, center:[x,z], grade } of buildings) {
    for (const [u,v] of outline) {
      bounds[0] = Math.min(bounds[0], u); bounds[2] = Math.max(bounds[2], u);
      bounds[1] = Math.min(bounds[1], v); bounds[3] = Math.max(bounds[3], v);
    }
    if (!Number.isFinite(grade)) continue;
    const key = surveyKey(Math.floor(x / sampleSize), Math.floor(z / sampleSize)),
      cell = bays.get(key) ?? { x:0, z:0, grade:0, count:0 };
    cell.x += x;
    cell.z += z;
    cell.grade += grade - terrain.datum;
    cell.count++;
    bays.set(key, cell);
  }
  const westShoulder = compact ? Math.max(bounds[2]+170,half+220) : Math.max(bounds[2]+360,7400),
    westEdge = westShoulder+(compact ? 340 : 2200),
    xs = calgaryGroundAxis(half, terrain.count, bounds[0] - 450, westEdge),
    zs = calgaryGroundAxis(half, terrain.count, bounds[1] - 560, bounds[3] + 650),
    seam = (x,z) => siteTerrainHeight(terrain, clamp(x,-half,half), clamp(z,-half,half));
  function fittedGrade(x, z) {
    const edge = seam(x,z), beyond = Math.max(Math.abs(x), Math.abs(z)) - half;
    if (beyond <= 0) return edge;
    const u = Math.floor(x / sampleSize), v = Math.floor(z / sampleSize);
    let weighted = 0, total = 0, nearest = Infinity;
    for (let a = u - 4; a <= u + 4; a++) for (let b = v - 4; b <= v + 4; b++) {
      const cell = bays.get(surveyKey(a,b));
      if (!cell) continue;
      const distance = Math.hypot(x - cell.x / cell.count, z - cell.z / cell.count),
        weight = (1-clamp(distance/465,0,1))**2 / (distance+48)**2;
      nearest = Math.min(nearest,distance);
      weighted += cell.grade * weight / cell.count;
      total += weight;
    }
    const support = clamp((465-nearest)/220,0,1), fade = clamp((x-westShoulder)/(westEdge-westShoulder),0,1),
      city = total ? edge+(weighted/total-edge)*clamp(beyond/220,0,1)*support : edge;
    // Lower the unsurveyed outer strip gradually so its edge falls behind the distant skyline.
    const grade = city+(-85-city)*fade*fade*(3-2*fade);
    const bank = 115, nearby = river.at({minX:x-bank,maxX:x+bank,minZ:z-bank,maxZ:z+bank});
    if (!nearby.length) return grade;
    const distance = Math.min(bank,...nearby.map(({points,planes})=>{
      if (planes.every(p=>p.x*x+p.z*z<=p.level)) return 0;
      return Math.min(...points.map((a,i)=>canalWalkDistance([x,z],[a,points[(i+1)%points.length]]).distance));
    }));
    const t = distance/bank, bankGrade = river.level+.48,
      fitted = bankGrade+(grade-bankGrade)*t*t*(3-2*t);
    return grade+(fitted-grade)*bankBlend(x,z);
  }
  const grid = xs.map(x => zs.map(z => [x,fittedGrade(x,z),z])),
    outside = (a,d) => a[0] >= half || d[0] <= -half || a[2] >= half || d[2] <= -half,
    low = Math.min(...terrain.elevations), high = Math.max(...terrain.elevations);
  mesh.mark(CALGARY_MASSING_LAYER,'Calgary terrain outside the study');
  mesh.groups.at(-1).cityRange = CALGARY_LAND_RANGE;
  mesh.groups.at(-1).cityFinish = winter ? RENDER_SURFACE.snow : RENDER_SURFACE.grass;
  for (let i=0; i<xs.length-1; i++) for (let j=0; j<zs.length-1; j++) {
    const a=grid[i][j], b=grid[i+1][j], c=grid[i][j+1], d=grid[i+1][j+1];
    if (!outside(a,d) || !outsideWestVillage([a,b,d,c].map(([x,,z])=>[x,z]),registration)) continue;
    const cut = river.at({minX:a[0],maxX:d[0],minZ:a[2],maxZ:d[2]}).map(({planes})=>planes);
    const shore = point => cut.some(planes => planes.every(plane => drawingDistance(point,plane)<=1e-7));
    for (const triangle of [[a,c,b],[d,b,c]]) {
      const ink = siteTerrainColor(...triangle,terrain.datum,low,high,winter),
        land = cut.length ? terrainOutsideSiteWater(triangle,cut) : [triangle];
      for (const polygon of land) {
        const wetEdge = polygon.map(shore),
          graded = polygon.map(([x,y,z],i) => wetEdge[i] ? [x,y+(river.level+.16-y)*bankBlend(x,z),z] : [x,y,z]);
        for (let i=1; i+1<graded.length; i++) mesh.tri(graded[0],graded[i],graded[i+1],ink);
        // Join the shaped banks to the lowered riverbed along the actual shoreline.
        for (let i=0; i<graded.length; i++) {
          const j = (i+1)%graded.length, p = graded[i], q = graded[j];
          if (wetEdge[i] && wetEdge[j] && shore(drawingMix(p,q,.5)))
            mesh.quad(q,p,[p[0],river.bed,p[2]],[q[0],river.bed,q[2]],ink);
        }
      }
    }
  }
  function height(x,z) {
    if (Math.abs(x)<=half && Math.abs(z)<=half) return siteTerrainHeight(terrain,x,z);
    const i = calgaryGridIndex(xs,x), j = calgaryGridIndex(zs,z),
      s = clamp((x-xs[i])/(xs[i+1]-xs[i]),0,1), t = clamp((z-zs[j])/(zs[j+1]-zs[j]),0,1),
      a=grid[i][j][1], b=grid[i+1][j][1], c=grid[i][j+1][1], d=grid[i+1][j+1][1];
    return s+t <= 1 ? a+(b-a)*s+(c-a)*t : d+(c-d)*(1-s)+(b-d)*(1-t);
  }
  return { height, xs, zs, half };
}

// Connect the end of the traced study river to the first clear mapped section.
function calgaryBowJoin(rivers, registration, side) {
  const points = WEST_VILLAGE_WATER.river.flatMap(([ax,ay,bx,by,cx,cy])=>[[ax,ay],[bx,by],[cx,cy]]),
    end = (side===1 ? Math.min : Math.max)(...points.map(([x])=>x)),
    edge = points.filter(([x])=>x===end).map(([,z])=>z),
    [a,b] = [Math.max(...edge),Math.min(...edge)].map(z=>westVillageToGround([end,z],registration)),
    station = (side===1 ? Math.max(a[0],b[0]) : Math.min(a[0],b[0]))+side*75, spans = [];
  for (const ring of rivers) {
    const crossings = [];
    for (const [i,[x,z]] of ring.entries()) {
      const [u,v] = ring[(i+1)%ring.length];
      if ((x<=station)!==(u<=station)) crossings.push(z+(v-z)*(station-x)/(u-x));
    }
    crossings.sort((x,y)=>x-y);
    for (let i=0; i+1<crossings.length; i+=2) spans.push(crossings.slice(i,i+2));
  }
  const sections = [], center = (a[1]+b[1])/2;
  for (const span of spans.sort(([x],[y])=>x-y)) {
    const last = sections.at(-1);
    if (last && span[0]<=last[1]+.3) last[1] = Math.max(last[1],span[1]);
    else sections.push(span);
  }
  const nearest = sections.sort(([x,y],[u,v])=>Math.abs((x+y)/2-center)-Math.abs((u+v)/2-center))[0];
  if (!nearest || nearest[0]>center+230 || nearest[1]<center-230) return null;
  const ends = [[station,nearest[0]],[station,nearest[1]]]
    .sort((p,q)=>Math.abs(p[1]-a[1])-Math.abs(q[1]-a[1]));
  return { side,station, outline:[a,...ends,b] };
}

function calgaryRiverTriangles(rings) {
  return rings.flatMap(outline=>extrudePolygon(outline,0,1).filter(t=>t.every(p=>p[2]===1))
    .map(t=>t.map(([x,z])=>[x,z])));
}

const calgaryBowNearCache = new WeakMap();

// Complete both ends of the authored river inside the project's terrain.
function calgaryNearBow(registration) {
  if (calgaryBowNearCache.has(registration)) return calgaryBowNearCache.get(registration);
  const triangles = calgaryRiverTriangles(CALGARY_BOW_NEAR), output = [];
  for (const side of [-1,1]) {
    const join = calgaryBowJoin(CALGARY_BOW_NEAR,registration,side);
    if (!join) continue;
    output.push(...calgaryRiverTriangles([join.outline]));
    const plane = {x:-side,y:0,z:0,level:-side*join.station};
    for (const triangle of triangles) {
      const clipped = clipDrawingPolygon(triangle.map(([x,z])=>[x,0,z]),plane).map(([x,,z])=>[x,z]);
      for (let i=1;i+1<clipped.length;i++) output.push([clipped[0],clipped[i],clipped[i+1]]);
    }
  }
  calgaryBowNearCache.set(registration,output);
  return output;
}

// The surrounding survey shares the project's water datum and cuts the same
// footprint into the ground. The water surface stays level across the valley.
function drawCalgaryRiver(mesh, river, { xs, zs, half }, registration, winter) {
  const patches = [];
  for (const {points:triangle} of river.regions) {
    const tx=triangle.map(p=>p[0]), tz=triangle.map(p=>p[1]),
      a=calgaryGridIndex(xs,Math.min(...tx)), b=calgaryGridIndex(xs,Math.max(...tx)),
      c=calgaryGridIndex(zs,Math.min(...tz)), d=calgaryGridIndex(zs,Math.max(...tz)),
      face = triangle.map(([x,z])=>[x,0,z]);
    for (let i=a; i<=b; i++) for (let j=c; j<=d; j++) {
      const x=xs[i], z=zs[j], u=xs[i+1], v=zs[j+1];
      if (!(x>=half || u<=-half || z>=half || v<=-half) ||
          !outsideWestVillage([[x,z],[u,z],[u,v],[x,v]],registration)) continue;
      const polygon = trimDrawingFace(face, [
        { x:-1,y:0,z:0,level:-x }, { x:1,y:0,z:0,level:u },
        { x:0,y:0,z:-1,level:-z }, { x:0,y:0,z:1,level:v }
      ]);
      if (polygon.length>=3) patches.push(polygon);
    }
  }
  for (const [name,level,colour,belowWater] of [
    ['Calgary river beyond the study terrain',river.level,winter ? '#bdcfd3' : '#578f9e',false],
    ['Calgary riverbed outside the study',river.bed,'#858877',true]
  ]) {
    mesh.mark(CALGARY_MASSING_LAYER,name);
    Object.assign(mesh.groups.at(-1),{cityRange:CALGARY_LAND_RANGE,cityBelowWater:belowWater});
    const paint = rgb(colour);
    for (const polygon of patches) {
      const points = polygon.map(([x,,z])=>[x,level,z]);
      for (let i=1; i+1<points.length; i++) mesh.tri(points[0],points[i+1],points[i],paint);
    }
  }
}

// A survey sample describes canopy area. Shape several crown sizes within the
// sampled cover while keeping the surveyed gaps between stands visible.
function drawCalgaryCanopy(mesh, canopy, ground, registration, winter, finishBatch = null) {
  if (!canopy?.cover) return;
  const tiles = new Map(), range = 5400, {step,origin:[x0,z0],columns} = canopy,
    samples = atob(canopy.cover);
  for (let i=0; i<samples.length; i++) {
    const sample = samples.charCodeAt(i), cover = sample>>4;
    if (!cover) continue;
    const x = x0+(i%columns+((sample&3)+.5)/4)*step,
      z = z0+(Math.floor(i/columns)+(((sample>>2)&3)+.5)/4)*step,
      r = 1.7 + Math.sqrt(cover)*.96, radius = r+1,
      footprint = [[x-radius,z-radius],[x+radius,z-radius],[x+radius,z+radius],[x-radius,z+radius]];
    if (!outsideWestVillage(footprint,registration)) continue;
    const col = Math.floor(x/CALGARY_CITY_CELL), row = Math.floor(z/CALGARY_CITY_CELL), key = `${col}/${row}`;
    if (!tiles.has(key)) tiles.set(key,{center:[(col+.5)*CALGARY_CITY_CELL,(row+.5)*CALGARY_CITY_CELL],trees:[]});
    tiles.get(key).trees.push([x,z,r]);
  }
  const green = rgb(winter ? '#52736c' : '#50794f'), broadleaf = rgb(winter ? '#727b70' : '#638858');
  for (const [key,{center,trees}] of tiles) {
    mesh.mark(CALGARY_MASSING_LAYER,'Calgary tree canopy');
    Object.assign(mesh.groups.at(-1),{cityCell:`canopy/${key}`,cityRange:range,cityCenter:center});
    for (const [x,z,r] of trees) {
      const variety = .5+.5*Math.sin(x*.173+z*.287), shade = .84+variety*.18,
        color = (variety>.43 ? broadleaf : green).map(channel=>channel*shade),
        y = ground(x,z), height = r*(variety>.43 ? 2.15 : 2.8), angle = variety*TAU,
        peak = [x+.2*r,y+height,z-.1*r], base = [x,y+height*.24,z],
        crown = Array.from({length:5},(_,i)=>{
          const a = angle+i*TAU/5;
          return [x+r*Math.cos(a),y+height*(.49+.07*Math.sin(2.4*i+angle)),z+r*Math.sin(a)];
        });
      for (const [i,p] of crown.entries()) {
        const q = crown[(i+1)%crown.length];
        mesh.tri(peak,q,p,color);
        mesh.tri(base,p,q,color.map(channel=>channel*.85));
      }
    }
    finishBatch?.();
  }
}

const calgaryMassingData = new Map();

// Heights and surveyed grades are in decimetres. Outlines in each section
// share one resolution and store steps from the previous surveyed point.
function decodeCalgarySurvey(bytes, sections) {
  const view = new DataView(bytes), buildings = [];
  let start = 0;
  function read(column) {
    let value = 0;
    for (let shift=0; shift<35 && column.offset<column.end; shift+=7) {
      const byte = view.getUint8(column.offset++);
      value += (byte & 127)*2**shift;
      if (byte < 128) return value;
    }
    throw new Error('The Calgary building survey is incomplete.');
  }
  function delta(column) {
    const value = read(column);
    return value%2 ? -(value+1)/2 : value/2;
  }
  for (const { featureCount, outlineStepMetres } of sections) {
    let end = start+20;
    const columns = Array.from({length:5},(_,i)=>{
      const offset = end;
      end += view.getUint32(start+4*i,true);
      return {offset,end};
    });
    const [counts, heights, grades, origins, edges] = columns;
    let x=0, z=0, grade=0;
    for (let i=0; i<featureCount; i++) {
      const vertices = read(counts), height = read(heights)/10;
      grade += delta(grades);
      x += delta(origins);
      z += delta(origins);
      let u=x, v=z;
      const outline = [[u*outlineStepMetres,v*outlineStepMetres]];
      for (let j=1; j<vertices; j++) {
        u += delta(edges);
        v += delta(edges);
        outline.push([u*outlineStepMetres,v*outlineStepMetres]);
      }
      buildings.push([height,grade ? grade/10 : null,outline]);
    }
    if (columns.some(column=>column.offset !== column.end))
      throw new Error('The Calgary building survey does not match its manifest.');
    start = end;
  }
  if (start !== view.byteLength) throw new Error('The Calgary building survey does not match its manifest.');
  return buildings;
}

async function loadCalgaryMassing(scope = 'web') {
  if (calgaryMassingData.has(scope)) return calgaryMassingData.get(scope);
  const file = scope === 'studio' ? 'calgary-massing.json' : 'calgary-web.json';
  const request = fetch('assets/site/'+file+'?v=river-and-canopy').then(async response=>{
    if (!response.ok) throw new Error('Calgary context is unavailable.');
    const data = await response.json();
    if (data.version === 3) {
      const response = await fetch('assets/site/'+data.buildingArchive.file+'?v=river-and-canopy');
      if (!response.ok) throw new Error('The Calgary city survey is unavailable.');
      data.buildings = decodeCalgarySurvey(await response.arrayBuffer(),data.buildingArchive.sections);
    } else if (data.version !== 2) {
      throw new Error('The Calgary context format is unavailable.');
    }
    data.canopy = await fetch('assets/site/'+(data.canopyFile ?? 'calgary-canopy.json')+'?v=river-and-canopy')
      .then(response=>response.ok ? response.json() : null)
      .catch(()=>null);
    return data;
  }).catch(error=>{
    calgaryMassingData.delete(scope);
    throw error;
  });
  calgaryMassingData.set(scope,request);
  return request;
}

function drawCalgaryContext(mesh, terrain, registration, winter, stock, finishBatch = null) {
  const buildings = stock.buildings.flatMap(([height,grade,outline]) => {
    if (!outsideWestVillage(outline,registration)) return [];
    const center = outline.reduce(([x,z],[u,v])=>[x+u/outline.length,z+v/outline.length],[0,0]);
    return [{ height, grade, outline, center }];
  });
  if (!buildings.length) return 0;
  const level = westVillageWaterFromPlan(terrain,registration,false).level-terrain.datum,
    regions = calgaryRiverTriangles(stock.rivers).map(siteDistrictRegion).filter(Boolean),
    river = {level,bed:level-1.6,regions,at:siteDistrictIndex(regions,110)},
    terrainGrid = drawCalgaryGround(mesh,terrain,buildings,registration,winter,river,stock.compact), ground = terrainGrid.height,
    cells = new Map();
  finishBatch?.();
  drawCalgaryRiver(mesh,river,terrainGrid,registration,winter);
  finishBatch?.();
  drawCalgaryCanopy(mesh,stock.canopy,ground,registration,winter,finishBatch);
  for (const building of buildings) {
    const [x,z] = building.center,
      range = building.height >= 44 ? 8600 : building.height >= 17 ? 7100 : 5700,
      column = Math.floor(x/CALGARY_CITY_CELL), row = Math.floor(z/CALGARY_CITY_CELL),
      cell = `buildings/${column}/${row}/${range}`;
    if (!cells.has(cell)) cells.set(cell,{ range, buildings:[],
      center:[(column+.5)*CALGARY_CITY_CELL,(row+.5)*CALGARY_CITY_CELL] });
    cells.get(cell).buildings.push(building);
  }
  let count = 0;
  for (const [cell, batch] of cells) {
    mesh.mark(CALGARY_MASSING_LAYER,'Calgary building massing');
    Object.assign(mesh.groups.at(-1), { cityCell:cell, cityRange:batch.range,
      cityCenter:batch.center });
    for (const {height, outline, center:[x,z]} of batch.buildings) {
      const grades = outline.map(point=>ground(...point)).sort((a,b)=>a-b),
        base = grades[0]-0.45, roof = grades[Math.floor(grades.length/2)]+height;
      let faces;
      try {
        faces = extrudePolygon(outline,base,roof);
      } catch {
        continue;
      }
      const palette = height > 24 ? [0.58,0.63,0.65] : [0.66,0.64,0.60],
        shade = 0.95+0.07*Math.sin(x*0.17+z*0.11), color = palette.map(channel=>channel*shade),
        roofColor = winter ? [0.76,0.80,0.82] : color.map(channel=>channel*0.86);
      for (const face of faces) {
        if (face.every(point=>point[2] === base)) continue;
        const [a,b,c] = face.map(([u,v,y])=>[u,y,v]);
        mesh.tri(a,c,b,face.every(point=>point[2] === roof) ? roofColor : color);
      }
      count++;
    }
    finishBatch?.();
  }
  return count;
}
