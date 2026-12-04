'use strict';

const CALGARY_MASSING_LAYER = 'Desktop_Calgary_Context';

// The full study limit is wider than Parcel 4. Test the whole outline, including
// edges that could cross the registered boundary with every corner outside.
function outsideWestVillage(outline, registration) {
  const [left, top, right, bottom] = WEST_VILLAGE_PLAN.limits,
    page = outline.map(point => westVillageToPage(point, registration));
  return page.every(([x]) => x < left) || page.every(([x]) => x > right) ||
    page.every(([,y]) => y < top) || page.every(([,y]) => y > bottom);
}

// Continue the bare terrain east to the downtown footprints. The first row
// shares the saved DEM's edge, then surveyed building grades guide the coarse
// grid. Reuse the grid's triangle interpolation to seat the distant buildings.
function desktopCalgaryGround(mesh, terrain, buildings, registration, winter) {
  const half = terrain.size/2,
    east = Math.min(-half,...buildings.flatMap(({ outline }) => outline.map(([x]) => x)))-120,
    columns = Math.max(1,Math.ceil((-half-east)/150)), rows = terrain.count-1,
    dx = (-half-east)/columns, dz = terrain.size/rows,
    samples = buildings.filter(({ center }) => center[0] < -half+360),
    north = row => half-row*dz, easting = column => -half-column*dx;
  const grid = Array.from({length:columns+1},(_,column)=>Array.from({length:rows+1},(_,row)=>{
    const x = easting(column), z = north(row), edge = siteTerrainHeight(terrain,-half,z);
    if (!column || !samples.length) return [x,edge,z];
    let weighted = 0, weight = 0;
    for (const { center:[u,v], grade } of samples) {
      const influence = 1/(Math.hypot(x-u,z-v)+60)**3;
      weighted += (grade-terrain.datum)*influence;
      weight += influence;
    }
    return [x,edge+(weighted/weight-edge)*clamp(column*dx/420,0,1),z];
  }));
  const paint = rgb(winter ? '#e5edef' : '#afbf9b');
  mesh.mark(CALGARY_MASSING_LAYER,'Distant topographic ground');
  for (let column=0; column<columns; column++) for (let row=0; row<rows; row++) {
    const a=grid[column][row], b=grid[column+1][row], c=grid[column][row+1], d=grid[column+1][row+1];
    if (!outsideWestVillage([a,b,d,c].map(([x,,z])=>[x,z]),registration)) continue;
    mesh.tri(a,c,b,paint);
    mesh.tri(d,b,c,paint);
  }
  return (x,z) => {
    if (x >= -half) return siteTerrainHeight(terrain,x,z);
    const u=clamp((-half-x)/dx,0,columns), v=clamp((half-z)/dz,0,rows),
      col=Math.min(columns-1,Math.floor(u)), row=Math.min(rows-1,Math.floor(v)),
      s=u-col, t=v-row, a=grid[col][row][1], b=grid[col+1][row][1],
      c=grid[col][row+1][1], d=grid[col+1][row+1][1];
    return s+t <= 1 ? a+(b-a)*s+(c-a)*t : d+(c-d)*(1-s)+(b-d)*(1-t);
  };
}

async function desktopCalgaryContext(mesh, terrain, registration, winter) {
  let stock;
  try {
    const response = await fetch('assets/site/calgary-massing.json');
    if (!response.ok) return 0;
    stock = await response.json();
  } catch {
    return 0;
  }
  const { project } = siteCoordinates(WEST_VILLAGE_PLAN.terrainCentre), half = terrain.size/2,
    buildings = stock.buildings.flatMap(([height,grade,ring]) => {
      const outline = ring.map(([lon,lat]) => project({ lat, lon }));
      if (outline.some(([x,z]) => x > half || Math.abs(z) > half) || !outsideWestVillage(outline,registration)) return [];
      const center = outline.reduce(([x,z],[u,v])=>[x+u/outline.length,z+v/outline.length],[0,0]);
      return [{ height, grade, outline, center }];
    });
  if (!buildings.length) return 0;
  const ground = buildings.some(({ center }) => center[0] < -half)
    ? desktopCalgaryGround(mesh,terrain,buildings,registration,winter)
    : (x,z) => siteTerrainHeight(terrain,x,z);
  let count = 0;
  mesh.mark(CALGARY_MASSING_LAYER,'Calgary building massing');
  for (const {height, outline, center:[x,z]} of buildings) {
    const grades = outline.map(point=>ground(...point)).sort((a,b)=>a-b),
      base = grades[0]-0.45, roof = grades[Math.floor(grades.length/2)]+height;
    let faces;
    try {
      faces = extrudePolygon(outline,base,roof);
    } catch {
      continue;
    }
    const palette = height > 24 ? [0.58,0.63,0.65] : [0.66,0.65,0.61],
      shade = 0.96+0.07*Math.sin(x*0.17+z*0.11), color = palette.map(channel=>channel*shade),
      roofColor = winter ? [0.77,0.81,0.82] : color.map(channel=>channel*1.08);
    for (const face of faces) {
      if (face.every(point=>point[2] === base)) continue;
      const [a,b,c] = face.map(([u,v,y])=>[u,y,v]);
      mesh.tri(a,c,b,face.every(point=>point[2] === roof) ? roofColor : color);
    }
    count++;
  }
  return count;
}
