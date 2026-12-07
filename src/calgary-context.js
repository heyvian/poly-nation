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
function drawCalgaryGround(mesh, terrain, buildings, registration, winter) {
  const half = terrain.size / 2, bounds = [-half, -half, half, half],
    bays = new Map(), sampleSize = 120;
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
  const westShoulder = Math.max(bounds[2]+360,7400), westEdge = westShoulder+2200,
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
    return city+(-85-city)*fade*fade*(3-2*fade);
  }
  const grid = xs.map(x => zs.map(z => [x,fittedGrade(x,z),z])), valid = new Set(),
    outside = (a,d) => a[0] >= half || d[0] <= -half || a[2] >= half || d[2] <= -half,
    paint = rgb(winter ? '#dce5e7' : '#aab68f');
  mesh.mark(CALGARY_MASSING_LAYER,'Calgary terrain outside the study');
  mesh.groups.at(-1).cityRange = CALGARY_LAND_RANGE;
  for (let i=0; i<xs.length-1; i++) for (let j=0; j<zs.length-1; j++) {
    const a=grid[i][j], b=grid[i+1][j], c=grid[i][j+1], d=grid[i+1][j+1];
    if (!outside(a,d) || !outsideWestVillage([a,b,d,c].map(([x,,z])=>[x,z]),registration)) continue;
    valid.add(i * zs.length + j);
    mesh.tri(a,c,b,paint);
    mesh.tri(d,b,c,paint);
  }
  function height(x,z) {
    if (Math.abs(x)<=half && Math.abs(z)<=half) return siteTerrainHeight(terrain,x,z);
    const i = calgaryGridIndex(xs,x), j = calgaryGridIndex(zs,z),
      s = clamp((x-xs[i])/(xs[i+1]-xs[i]),0,1), t = clamp((z-zs[j])/(zs[j+1]-zs[j]),0,1),
      a=grid[i][j][1], b=grid[i+1][j][1], c=grid[i][j+1][1], d=grid[i+1][j+1][1];
    return s+t <= 1 ? a+(b-a)*s+(c-a)*t : d+(c-d)*(1-s)+(b-d)*(1-t);
  }
  return { height, xs, zs, valid };
}

// Colour the continuation of the mapped river on the same triangles used for
// the outer terrain so the shore doesn't float at a break in the grade.
function drawCalgaryRiver(mesh, rivers, { height, xs, zs, valid }, winter) {
  mesh.mark(CALGARY_MASSING_LAYER,'Calgary river beyond the study terrain');
  mesh.groups.at(-1).cityRange = CALGARY_LAND_RANGE;
  const paint = rgb(winter ? '#a9bec6' : '#729eae');
  for (const outline of rivers) {
    for (const triangle of extrudePolygon(outline,0,1)) {
      if (triangle.some(point=>point[2]!==1)) continue;
      const tx=triangle.map(p=>p[0]), tz=triangle.map(p=>p[1]),
        a=calgaryGridIndex(xs,Math.min(...tx)), b=calgaryGridIndex(xs,Math.max(...tx)),
        c=calgaryGridIndex(zs,Math.min(...tz)), d=calgaryGridIndex(zs,Math.max(...tz)),
        face = triangle.map(([x,z])=>[x,0,z]);
      for (let i=a; i<=b; i++) for (let j=c; j<=d; j++) {
        if (!valid.has(i * zs.length + j)) continue;
        const x=xs[i], z=zs[j], u=xs[i+1], v=zs[j+1],
          polygon = trimDrawingFace(face, [
            { x:-1,y:0,z:0,level:-x }, { x:1,y:0,z:0,level:u },
            { x:0,y:0,z:-1,level:-z }, { x:0,y:0,z:1,level:v }
          ]);
        if (polygon.length<3) continue;
        const p=1/(u-x), q=1/(v-z), cut=p*x+q*z+1;
        for (const sign of [-1,1]) {
          const patch = clipDrawingPolygon(polygon,{ x:p*sign,y:0,z:q*sign,level:cut*sign });
          if (patch.length<3) continue;
          const points = patch.map(([sx,,sz])=>[sx,height(sx,sz)+0.055,sz]);
          for (let k=1; k<points.length-1; k++) mesh.tri(points[0],points[k+1],points[k],paint);
        }
      }
    }
  }
}

let calgaryMassingData;
async function loadCalgaryMassing() {
  calgaryMassingData ??= fetch('assets/site/calgary-massing.json').then(async response=>{
    if (!response.ok) throw new Error('Calgary context is unavailable.');
    const data = await response.json();
    if (data.version !== 2) throw new Error('The Calgary context format is unavailable.');
    return data;
  }).catch(error=>{
    calgaryMassingData = null;
    throw error;
  });
  return calgaryMassingData;
}

function drawCalgaryContext(mesh, terrain, registration, winter, stock) {
  const buildings = stock.buildings.flatMap(([height,grade,outline]) => {
    if (!outsideWestVillage(outline,registration)) return [];
    const center = outline.reduce(([x,z],[u,v])=>[x+u/outline.length,z+v/outline.length],[0,0]);
    return [{ height, grade, outline, center }];
  });
  if (!buildings.length) return 0;
  const terrainGrid = drawCalgaryGround(mesh,terrain,buildings,registration,winter), ground = terrainGrid.height,
    cells = new Map();
  drawCalgaryRiver(mesh,stock.rivers,terrainGrid,winter);
  for (const building of buildings) {
    const [x,z] = building.center, range = x>2000 ? (building.height>=17 ? 7200 : 5450) :
      building.height >= 44 ? 5700 : building.height >= 17 ? 4100 : 2450,
      cell = `buildings/${Math.floor(x / CALGARY_CITY_CELL)}/${Math.floor(z / CALGARY_CITY_CELL)}/${range}`;
    if (!cells.has(cell)) cells.set(cell,{ range, buildings:[] });
    cells.get(cell).buildings.push(building);
  }
  let count = 0;
  for (const [cell, batch] of cells) {
    mesh.mark(CALGARY_MASSING_LAYER,'Calgary building massing');
    Object.assign(mesh.groups.at(-1), { cityCell:cell, cityRange:batch.range,
      cityCenter:batch.buildings[0].center });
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
  }
  return count;
}
