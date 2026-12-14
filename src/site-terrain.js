'use strict';

// Terrain Tiles is a public bare-earth DEM in Web Mercator. Its source resolution varies.
const SITE_TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const SITE_TILE_SIZE = 256;
const SITE_EARTH_RADIUS = 6378137;

// Use a local metric frame for the small site extents. Model north is +Z and east is -X.
function siteCoordinates(location) {
  const metresPerDegree = (SITE_EARTH_RADIUS * Math.PI) / 180,
    longitudeScale = metresPerDegree * Math.cos((location.latitude * Math.PI) / 180);
  return {
    project({ lat, lon }) {
      return [
        (180 - mod(lon - location.longitude + 180, 360)) * longitudeScale,
        (lat - location.latitude) * metresPerDegree
      ];
    },
    geographic([x, z]) {
      return {
        latitude: location.latitude + z / metresPerDegree,
        longitude: mod(location.longitude - x / longitudeScale + 180, 360) - 180
      };
    }
  };
}

function siteElevationSampler(signal) {
  const zoom = 15,
    tilesPerSide = 2 ** zoom,
    worldPixels = tilesPerSide * SITE_TILE_SIZE,
    pixels = new Map();
  function tile(x, y) {
    const tileX = mod(Math.floor(x / SITE_TILE_SIZE), tilesPerSide),
      tileY = clamp(Math.floor(y / SITE_TILE_SIZE), 0, tilesPerSide - 1),
      path = `${zoom}/${tileX}/${tileY}.png`;
    if (!pixels.has(path))
      pixels.set(
        path,
        (async () => {
          const response = await fetch(`${SITE_TILE_URL}/${path}`, { signal });
          if (!response.ok) throw new Error('Elevation tile is unavailable');
          const image = await createImageBitmap(await response.blob(), {
            colorSpaceConversion: 'none'
          });
          try {
            if (image.width !== SITE_TILE_SIZE || image.height !== SITE_TILE_SIZE)
              throw new Error('Unexpected elevation tile dimensions');
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = SITE_TILE_SIZE;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(image, 0, 0);
            return ctx.getImageData(0, 0, SITE_TILE_SIZE, SITE_TILE_SIZE).data;
          } finally {
            image.close();
          }
        })()
      );
    return pixels.get(path);
  }
  async function heightAt(x, y) {
    const data = await tile(x, y),
      address = (mod(y, SITE_TILE_SIZE) * SITE_TILE_SIZE + mod(x, SITE_TILE_SIZE)) * 4;
    // Terrarium encodes whole metres in the first two channels and fractions in blue.
    return data[address] * 256 + data[address + 1] + data[address + 2] / 256 - 32768;
  }
  return async ({ latitude, longitude }) => {
    const radians = (latitude * Math.PI) / 180,
      x = ((longitude + 180) / 360) * worldPixels - 0.5,
      y = ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * worldPixels - 0.5,
      left = Math.floor(x),
      top = Math.floor(y),
      u = x - left,
      v = y - top;
    const [a, b, c, d] = await Promise.all([
      heightAt(left, top),
      heightAt(left + 1, top),
      heightAt(left, top + 1),
      heightAt(left + 1, top + 1)
    ]);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}

async function sampleSiteTerrain(location, size, elevationAt, count = 81) {
  const { geographic } = siteCoordinates(location);
  const elevations = await Promise.all(
    Array.from({ length: count ** 2 }, (_, i) =>
      elevationAt(
        geographic([
          (0.5 - (i % count) / (count - 1)) * size,
          (0.5 - Math.floor(i / count) / (count - 1)) * size
        ])
      )
    )
  );
  if (elevations.some((height) => !Number.isFinite(height) || height < -500 || height > 9000))
    throw new Error('No usable elevations');
  const datum = elevations[(elevations.length - 1) / 2];
  return { location, size, count, datum, elevations };
}

// A broad, lower-resolution DEM keeps the same geographic frame if the tile provider fails.
async function loadWestVillageTerrain(signal) {
  const { terrainCentre: location, terrainSize: size } = WEST_VILLAGE_PLAN;
  try {
    const request = AbortSignal.any([signal, AbortSignal.timeout(12500)]);
    const terrain = await sampleSiteTerrain(location, size, siteElevationSampler(request));
    return { ...terrain, provider: 'Mapzen Terrain Tiles' };
  } catch (error) {
    if (signal.aborted) throw error;
  }
  const count = 17,
    { geographic } = siteCoordinates(location),
    elevations = [];
  const points = Array.from({ length: count ** 2 }, (_, index) =>
    geographic([
      (0.5 - (index % count) / (count - 1)) * size,
      (0.5 - Math.floor(index / count) / (count - 1)) * size
    ])
  );
  for (let start = 0; start < points.length; start += 100) {
    const batch = points.slice(start, start + 100);
    const coordinates = (field) => batch.map((point) => point[field].toFixed(6)).join(',');
    const url =
      'https://api.open-meteo.com/v1/elevation?latitude=' +
      coordinates('latitude') +
      '&longitude=' +
      coordinates('longitude');
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Elevation fallback is unavailable');
    const { elevation } = await response.json();
    if (
      !Array.isArray(elevation) ||
      elevation.length !== batch.length ||
      elevation.some((height) => !Number.isFinite(height) || height < -500 || height > 9000)
    )
      throw new Error('Elevation fallback returned incomplete heights');
    elevations.push(...elevation);
  }
  return {
    location,
    size,
    count,
    elevations,
    datum: elevations[(elevations.length - 1) / 2],
    provider: 'Open-Meteo (coarser fallback)'
  };
}

// Interpolate within the original DEM. The denser overlay mesh improves map edges without
// suggesting that the elevation source has gained resolution.
function siteTerrainHeight(terrain, x, z) {
  const { count, size, datum, elevations } = terrain;
  const u = clamp((0.5 - x / size) * (count - 1), 0, count - 1),
    v = clamp((0.5 - z / size) * (count - 1), 0, count - 1);
  const col = Math.min(count - 2, Math.floor(u)),
    row = Math.min(count - 2, Math.floor(v)),
    i = row * count + col,
    fx = u - col,
    fz = v - row;
  // Match the cell diagonal used by the rendered terrain. The building datum and
  // canal walls then meet the actual land surface even where a DEM cell twists.
  const a = elevations[i],
    b = elevations[i + 1],
    c = elevations[i + count],
    d = elevations[i + count + 1];
  const ground =
    fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  const level = ground - datum;
  return terrain.groundProfile ? terrain.groundProfile(x, z, level) : level;
}

function siteTerrainColor(a, b, c, datum, low, high, winter) {
  const mean = (a[1] + b[1] + c[1]) / 3 + datum,
    t = clamp((mean - low) / Math.max(1, high - low), 0, 1);
  return winter ? [0.89 + t * 0.08, 0.93 + t * 0.04, 0.94 + t * 0.04] :
    [0.678 + t * 0.065, 0.756 + t * 0.048, 0.626 + t * 0.059];
}

function siteMoatFootprint(moat, [x, z]) {
  const triangles = [], at = (radius, i) => {
    const angle = i * TAU / MOAT_SEGMENTS;
    return [x + radius * Math.cos(angle), z + radius * Math.sin(angle)];
  };
  for (let i = 0; i < MOAT_SEGMENTS; i++) {
    const [a, b, c, d] = [at(moat.inner, i), at(moat.outer, i), at(moat.outer, i + 1), at(moat.inner, i + 1)];
    triangles.push([a, b, c], [a, c, d]);
  }
  return triangles;
}

// The two openings share the same registered footprint for the life of the foundation plan.
const siteCanalOpeningIndices = new WeakMap();

// Cut the assembly around the water footprint, with an atrium-only mode where the ground crossing can span it.
function siteCanalOpening(plan, atriumOnly = false) {
  if (!plan?.anchor) return null;
  const { terrain, surface } = plan, soffit = atriumOnly ? plan.atriumSoffit : plan.crossingSoffit,
    cells = Math.max(terrain.count - 1, 32),
    cell = (coordinate) => clamp(Math.floor((0.5 - coordinate / terrain.size) * cells), 0, cells - 1),
    roof = { x: 0, y: 1, z: 0, level: soffit },
    // The opening is inscribed inside the wall. Terrain's tangent polygon
    // extends past the circular wall between tangencies and cuts vertical slits.
    interior = atriumOnly ? plan.canalAtrium?.planes ?? canalAtriumOpeningPlanes(plan) : [];
  let index = siteCanalOpeningIndices.get(plan);
  if (!index) {
    index = siteWaterStudy(terrain, surface, cells).index;
    siteCanalOpeningIndices.set(plan, index);
  }
  function dryParts(points, stripMast = false) {
    if (points.every((p) => p[1] >= soffit)) return [points];
    if (stripMast) {
      const above = { ...roof, y: -1, level: -soffit },
        part = points.length === 2 ? clipDrawingLine(...points, [above]) : clipDrawingPolygon(points, above);
      return part?.length >= points.length ? [part] : [];
    }
    const columns = points.map((p) => cell(p[0])), rows = points.map((p) => cell(p[2])), candidates = new Set();
    for (let i = Math.min(...rows); i <= Math.max(...rows); i++)
      for (let j = Math.min(...columns); j <= Math.max(...columns); j++)
        for (const planes of index[i * cells + j]) candidates.add(planes);
    if (!candidates.size) return [points];
    const rim = [];
    for (const plane of interior) {
      const outside = points.filter(p=>drawingDistance(p,plane)>1e-7).length;
      if (outside === points.length) return [points];
      if (outside) rim.push(plane);
    }
    const volumes = [...candidates].map((planes) => [...planes, roof, ...rim]);
    if (points.length >= 3) return terrainOutsideSiteWater(points, volumes);
    let segments = [points];
    for (const volume of volumes) segments = segments.flatMap(([a, b]) => {
      const wet = clipDrawingLine(a, b, volume);
      if (!wet) return [[a, b]];
      const differs = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-6;
      return [[a, wet[0]], [wet[1], b]].filter(([start, end]) => differs(start, end));
    });
    return segments;
  }
  function append(target, points, stripMast = false, translate = null) {
    for (const polygon of dryParts(points, stripMast)) {
      const vertices = translate ? polygon.map(translate) : polygon;
      if (points.length === 2) target.push(...vertices[0], ...vertices[1]);
      else for (let j = 1; j + 1 < vertices.length; j++) target.push(...vertices[0], ...vertices[j], ...vertices[j + 1]);
    }
  }
  return { append, dryParts, trimMesh(mesh, start) {
    const added = mesh.solid.splice(start);
    for (let i = 0; i < added.length; i += 30)
      append(mesh.solid, [added.slice(i, i + 10), added.slice(i + 10, i + 20), added.slice(i + 20, i + 30)]);
  } };
}

function drawingInteriorDryMask(cut, position, foundation, bearing, relative, buildingCoordinates) {
  const [siteX, siteZ] = position, cos = Math.cos(bearing), sin = Math.sin(bearing),
    world = ([x, y, z]) => buildingCoordinates
      ? [cos * x - sin * z + siteX, y + foundation, sin * x + cos * z + siteZ]
      : relative ? [x + siteX, y + foundation, z + siteZ] : [x, y, z],
    drawing = ([x, y, z]) => {
      const a = x - siteX, b = z - siteZ;
      return buildingCoordinates ? [cos * a + sin * b, y - foundation, -sin * a + cos * b]
        : relative ? [a, y - foundation, b] : [x, y, z];
    };
  return polygon => cut.dryParts(polygon.map(world)).map(part => part.map(drawing));
}

function drawSitePumphouse(mesh, terrain, registration, bounds) {
  const volume = westVillagePumphouseVolume(registration, terrain), roof = Math.max(...volume.flat().map(([, , y]) => y)),
    topColor = rgb('#b29d80'), wallColor = rgb('#a3886d');
  mesh.mark('Site_District_Pumphouse_Theatre', 'Existing Pumphouse Theatre · approximate 9 m massing');
  for (const face of volume) {
    const top = face.every(([, , y]) => y === roof),
      polygon = face.map(([x, z, y]) => [x, y, z]).reverse(),
      clipped = bounds ? trimDrawingFace(polygon, bounds) : polygon;
    for (let i = 1; i < clipped.length - 1; i++) mesh.tri(clipped[0], clipped[i], clipped[i + 1], top ? topColor : wallColor);
  }
}

function siteAssemblyMesh(
  assembly,
  terrain,
  {
    position = [0, 0],
    grade = 0,
    bearing = 0,
    water = null,
    showContours = true,
    showWater = true,
    canalDepth = 2,
    relativeToBuilding = false,
    buildingCoordinates = false,
    contextRadius = null,
    contextBounds = null,
    supportPlan = null,
    model = null,
    includeTerrain = true,
    includeCanalBanks = false,
    includeCanalBed = false,
    includeDistrictPaths = includeTerrain,
    includeContextBuildings = includeTerrain || includeDistrictPaths,
    registration = null,
    includeFoundations = true,
    showParcel = true,
    districtWalkCuts = null,
    winter = false,
    liveHall = false,
    iceOpening = null,
    canalWallDetail = true,
    canalGraffiti = true,
    muralCoaster = null,
    muralSwing = null,
    attractionCuts = [],
    rinseParks = [],
    pathRooms = []
  } = {}
) {
  // Use the finished grade for the site mesh while keeping the assembly and water on their placement datum.
  const mesh = meshBuilder(), siteMoat = supportPlan?.moat, finishedTerrain = supportPlan?.terrain ?? terrain,
    bounds = contextBounds?.planes ?? (contextRadius ? siteDiskPlanes(position, contextRadius) : null),
    angle = (bearing * Math.PI) / 180, sin = Math.sin(angle), cos = Math.cos(angle),
    [siteX, siteZ] = position,
    foundation = supportPlan?.foundation ?? (terrain ? siteTerrainHeight(terrain, siteX, siteZ) : 0) + grade,
    poolExcavations = (assembly.atriumPoolExcavations ?? []).map((outline, i) => ({
      ...siteDistrictRegion(outline.map(([x, z]) => [siteX + x * cos - z * sin, siteZ + x * sin + z * cos])),
      excavation: (assembly.atriumPoolExcavationLevels?.[i] ?? Infinity) + foundation
    })),
    forecourt = includeFoundations ? supportPlan?.pumphousePlaza : null,
    groundCutsFor = siteDistrictIndex([
      ...poolExcavations,
      ...(forecourt ? [siteDistrictRegion(forecourt.bounds)] : [])
    ]),
    bankCutsFor = siteDistrictIndex(attractionCuts.map(cut => cut.wallOpening ?? cut)),
    cleanBanks = supportPlan?.boatBay ? siteFirehallFootprints(supportPlan.boatBay).map(points=>siteDistrictRegion(points).planes) : [],
    graffitiSite = canalWallDetail && canalGraffiti && registration
      ? { registration, position, radius: model?.R ?? 35, coaster: muralCoaster, swing: muralSwing } : null;
  mesh.moduleLightingEnabled = assembly.moduleLightingEnabled;
  mesh.exploreDetail = assembly.exploreDetail;
  if (assembly.nativeLights) mesh.nativeLights = [...assembly.nativeLights];
  let districtPaths = null;
  // Clip water to the view extent and leave openings in the bank where recessed access cuts meet it.
  function clipWater(study) {
    if (!study) return study;
    const faces = bounds ? study.faces.map((face) => ({ ...face, polygon: trimDrawingFace(face.polygon, bounds) }))
      .filter(({ polygon }) => polygon.length >= 3) : study.faces,
      uncut = study.banks.flatMap(bank => {
        const [a,b] = bank.line, base = {minX:Math.min(a[0],b[0]),maxX:Math.max(a[0],b[0]),minZ:Math.min(a[2],b[2]),maxZ:Math.max(a[2],b[2])};
        return siteBankOpenings(bank, bankCutsFor(base).map(({ planes }) => planes));
      }),
      banks = bounds ? uncut.flatMap(bank => {
        const line = clipDrawingLine(...bank.line, bounds);
        return line ? [{ ...bank, line, wallLine:bank.line }] : [];
      }) : uncut;
    // Scope the authored pieces to the same banks at every zoom and render extent.
    return { ...study, faces, banks, wallBanks:uncut, artBanks: graffitiSite ? uncut.filter(bank => bank.source === 'proposed') : null };
  }
  if (terrain && (includeTerrain || includeCanalBanks || includeFoundations && siteMoat)) {
    const { size, elevations, datum } = terrain,
      surfaceCut = includeFoundations ? canalMooringDeckRegion(supportPlan) : null,
      count = terrain.count,
      low = Math.min(...elevations),
      high = Math.max(...elevations),
      interval = high - low > 50 ? 5 : 2, step = size / (count - 1),
      contour = rgb('#879685'),
      surface = supportPlan?.surface ?? water,
      study = includeTerrain || includeCanalBanks || siteMoat?.connected ? siteWaterStudy(terrain, surface, count - 1, {
        includeExisting: Boolean(showWater || siteMoat || supportPlan?.boatBay)
      }) : null,
      moatBounds = siteMoat ?? assembly.craneMoat,
      moat = moatBounds ? siteWaterStudy(terrain, {
        level: datum + (siteMoat?.level ?? 0), existing: [],
        proposed: siteMoat?.triangles ?? siteMoatFootprint(moatBounds, position)
      }, count - 1) : null;
    const waterPlanes = (i) => {
      const excavation = moat?.index[i], district = study?.index[i];
      return excavation?.length && district?.length ? [...excavation, ...district] : excavation?.length ? excavation : district;
    };
    const points = includeTerrain ? Array.from({ length: count ** 2 }, (_, i) => {
      const x = (0.5 - (i % count) / (count - 1)) * size,
        z = (0.5 - Math.floor(i / count) / (count - 1)) * size;
      return [x, siteTerrainHeight(finishedTerrain, x, z), z];
    }) : [];
    const poolBeds = [];
    if (includeTerrain) mesh.mark('Site terrain');
    function patch(a, b, c) {
      mesh.tri(a, b, c, siteTerrainColor(a,b,c,datum,low,high,winter));
      if (!showContours) return;
      const triangle = [a, b, c],
        min = Math.min(a[1], b[1], c[1]),
        max = Math.max(a[1], b[1], c[1]);
      for (
        let h = Math.ceil((min + datum) / interval) * interval - datum;
        h <= max;
        h += interval
      ) {
        const crossed = [];
        for (let j = 0; j < 3; j++) {
          const p = triangle[j],
            q = triangle[(j + 1) % 3];
          if (p[1] < h === q[1] < h) continue;
          const t = (h - p[1]) / (q[1] - p[1]);
          crossed.push([p[0] + (q[0] - p[0]) * t, h + 0.035, p[2] + (q[2] - p[2]) * t]);
        }
        if (crossed.length === 2) mesh.line(crossed[0], crossed[1], contour);
      }
    }
    for (let row = 0; includeTerrain && row < count - 1; row++) {
      for (let col = 0; col < count - 1; col++) {
        const i = row * count + col;
        const [x, , z] = points[i];
        if (contextBounds && (x < contextBounds.minX || x-step > contextBounds.maxX ||
            z < contextBounds.minZ || z-step > contextBounds.maxZ)) continue;
        if (contextRadius && Math.hypot(x - step / 2 - position[0], z - step / 2 - position[1]) >
          contextRadius * 1.01 + step * Math.SQRT1_2) continue;
        const tile={minX:x-step,maxX:x,minZ:z-step,maxZ:z}, groundCuts=groundCutsFor(tile),
          poolCuts = groundCuts.filter(area => area.excavation != null),
          groundCutPlanes = groundCuts.map(area => area.planes),
          water = waterPlanes(row * (count - 1) + col),
          cuts = bankCutsFor(tile).map(area => area.planes),
          candidates = cuts.length ? [...(water ?? []), ...cuts] : water;
        const emit = (triangle) => {
          const local = bounds && triangle.some(p=>contextBounds
            ? p[0] < contextBounds.minX || p[0] > contextBounds.maxX || p[2] < contextBounds.minZ || p[2] > contextBounds.maxZ
            : Math.hypot(p[0]-position[0],p[2]-position[1])>contextRadius)
            ? trimDrawingFace(triangle, bounds) : triangle;
          if (local.length < 3) return;
          const pieces = candidates?.length ? terrainOutsideSiteWater(local, candidates) : [local];
          // Carry the terrain below each basin. The excavation stops at the
          // modeled underside and stays below the original grade on a slope.
          for (const area of poolCuts) for (const piece of pieces) {
            const bed = trimDrawingFace(piece, area.planes);
            if (bed.length < 3) continue;
            const level = area.excavation;
            if (bed.every(([, y]) => y <= level)) poolBeds.push(bed);
            else {
              poolBeds.push(clipDrawingPolygon(bed, { x: 0, y: 1, z: 0, level }),
                clipDrawingPolygon(bed, { x: 0, y: -1, z: 0, level: -level })
                  .map(([x, , z]) => [x, level, z]));
            }
          }
          const ground = groundCuts.length ? pieces.flatMap(piece=>outsideDrawingRegions(piece,groundCutPlanes)) : pieces;
          for (const land of ground)
            for (let j = 1; j + 1 < land.length; j++) patch(land[0], land[j], land[j + 1]);
        };
        if (supportPlan?.gradeReach && Math.hypot(x - step / 2 - position[0], z - step / 2 - position[1]) <
            supportPlan.gradeReach + step * Math.SQRT1_2) {
          // Locally subdivide the DEM so that small berms and dock pads can actually follow the adjusted grades.
          const divisions = Math.min(50, Math.ceil(step / 1.8)), delta = step / divisions,
            grid = Array.from({ length: (divisions + 1) ** 2 }, (_, j) => {
              const px = x - j % (divisions + 1) * delta, pz = z - Math.floor(j / (divisions + 1)) * delta;
              return [px, siteTerrainHeight(finishedTerrain, px, pz), pz];
            });
          for (let a = 0; a < divisions; a++) for (let b = 0; b < divisions; b++) {
            const j = a * (divisions + 1) + b, below = j + divisions + 1;
            emit([grid[j], grid[below], grid[j + 1]]);
            emit([grid[j + 1], grid[below], grid[below + 1]]);
          }
        } else {
          emit([points[i], points[i + count], points[i + 1]]);
          emit([points[i + 1], points[i + count], points[i + count + 1]]);
        }
      }
    }
    if (poolBeds.length) {
      mesh.mark('Site pool excavation bed', 'Ground below the atrium filtration basins');
      for (const bed of poolBeds) for (let i = 1; i + 1 < bed.length; i++) {
        const [a, b, c] = [bed[0], bed[i], bed[i + 1]];
        mesh.tri(a, b, c, siteTerrainColor(a, b, c, datum, low, high, winter));
      }
    }
    if (siteMoat && moat) {
      addSiteMoat(mesh, finishedTerrain, siteMoat, moat, clipWater(study), supportPlan.water, {
        showWater, canalDepth, includeTerrain, includeCanalBanks, includeCanalBed, winter, iceOpening, surfaceCut,
        canalWallDetail, canalGraffiti, graffitiSite, cleanBanks,
        color: siteMoat.connected ? '#4a939e' : '#79a8b0'
      });
    } else if (includeTerrain || includeCanalBanks) addSiteWater(mesh, finishedTerrain, clipWater(study), {
      showWater, canalDepth, winter, iceOpening, surfaceCut, banksOnly: !includeTerrain, includeCanalBed, canalWallDetail, canalGraffiti,
      graffitiSite, cleanBanks
    });
    if (includeDistrictPaths)
      districtPaths = drawSiteDistrictPaths(mesh, finishedTerrain, registration, surface, { model, supportPlan, bounds,
        winter, showParcel, bankCuts: attractionCuts, context: districtWalkCuts });
  }
  if (terrain && includeDistrictPaths && !districtPaths)
    districtPaths = drawSiteDistrictPaths(mesh, finishedTerrain, registration, supportPlan?.surface ?? water,
      { model, supportPlan, bounds, showParcel });
  if (terrain && registration && includeContextBuildings) drawSitePumphouse(mesh, terrain, registration, bounds);
  const extendRunway = supportPlan && model.crane?.runway === 'elevated' &&
      assembly.groups.some(({ layer }) => layer === 'Crane_Elevated_Runway_Columns'),
    supportMoat = siteMoat && assembly.groups.some(({ layer }) => layer === 'Crane_Moat_Runway');
  const dryGeometry = siteCanalOpening(supportPlan),
    atriumOpening = supportPlan?.anchor && !supportPlan.canalSpan.raised ? siteCanalOpening(supportPlan, true) : null;
  if (supportPlan && includeFoundations)
    drawSiteFoundations(mesh, model, supportPlan, extendRunway || supportMoat, canalDepth,
      dryGeometry, winter, assembly.atriumPalette, Boolean(assembly.craneExchange), liveHall,
      poolExcavations.map(area=>area.planes));
  if (supportPlan && includeTerrain) drawSiteRinseMonuments(mesh,supportPlan.rinseMonuments,
    ({bounds:foot})=>!bounds || foot.every(([x,z])=>bounds.every(plane=>drawingDistance([x,0,z],plane)<=0)));
  if (supportPlan && includeTerrain && rinseParks.length)
    drawSiteRinseParks(mesh,supportPlan,rinseParks.filter(park=>!bounds || park.bounds.every(([x,z])=>
      bounds.every(plane=>drawingDistance([x,0,z],plane)<=0))),winter);
  if (supportPlan && pathRooms.length) drawSiteParcelPathRooms(mesh,supportPlan,pathRooms,winter);
  const relative = relativeToBuilding || buildingCoordinates;
  function toLocal([x, y, z, nx, ny, nz, r, g, b, alpha]) {
    const px = x - siteX, pz = z - siteZ;
    return buildingCoordinates
      ? [cos * px + sin * pz, y - foundation, -sin * px + cos * pz, cos * nx + sin * nz, ny, -sin * nx + cos * nz, r, g, b, alpha]
      : [px, y - foundation, pz, nx, ny, nz, r, g, b, alpha];
  }
  if (relative) {
    // Design views keep moving parts and light fields on their original axes.
    // Drawings keep north in district coordinates and use the same floor datum.
    for (const kind of ['solid', 'glass', 'lines']) {
      const target = mesh[kind];
      for (let i = 0; i < target.length; i += 10) {
        const x = target[i] - siteX, z = target[i + 2] - siteZ;
        target[i + 1] -= foundation;
        if (buildingCoordinates) {
          const nx = target[i + 3], nz = target[i + 5];
          target[i] = cos * x + sin * z;
          target[i + 2] = -sin * x + cos * z;
          target[i + 3] = cos * nx + sin * nz;
          target[i + 5] = -sin * nx + cos * nz;
        } else {
          target[i] = x;
          target[i + 2] = z;
        }
      }
    }
    const siteEnds = { guardEnds:mesh.guardEnds };
    mesh.guardEnds = [];
    carryGuardEnds(mesh,siteEnds,toLocal);
  }
  const world = ([x, y, z, nx, ny, nz, r, g, b, alpha]) => [
      cos * x - sin * z + siteX, y + foundation, sin * x + cos * z + siteZ,
      cos * nx - sin * nz, ny, sin * nx + cos * nz, r, g, b, alpha
    ],
    keepX = relative ? 0 : siteX, keepY = relative ? 0 : foundation, keepZ = relative ? 0 : siteZ,
    openingTop = supportPlan ? supportPlan.crossingSoffit - foundation - 1e-7 : 0,
    firstBuildingGroup = mesh.groups.length,
    guardGroups = new Map(assembly.guardEnds?.map(({group})=>[group,null]));
  const placeInterior = volume => buildingCoordinates ? volume : { ...volume,
    footprint: volume.footprint.map(([x, z])=>[cos*x-sin*z+keepX, sin*x+cos*z+keepZ]),
    bottom: volume.bottom + keepY, top: volume.top + keepY };
  const interiorOpening = atriumOpening ?? dryGeometry;
  if (interiorOpening && assembly.groups.some(group => group.drawingInterior || group.drawingInteriors?.length))
    mesh.drawingInteriorDry = drawingInteriorDryMask(interiorOpening, position, foundation, angle, relative, buildingCoordinates);
  for (let groupIndex = 0; groupIndex < assembly.groups.length; groupIndex++) {
    const group = assembly.groups[groupIndex],
      next = assembly.groups[groupIndex + 1];
    if (group.layer === 'Reference') continue;
    if (supportPlan && /^(Assembly_Foundation$|Core_Foundation$|Crane_Cantilever_Pile_Caps$|(?:Public|Entrance|Opposite_Lobby)_Plaza_|Opposite_Lobby_Promenade|Climbing_Ground_Approach)/.test(group.layer)) continue;
    if (extendRunway && group.layer === 'Crane_Elevated_Runway_Columns') continue;
    if (siteMoat && /^(Crane_Moat|Crane_Moat_Water|Crane_Moat_Runway_Piers|Crane_Moat_Guards)$/.test(group.layer)) continue;
    const finishMap = group.pick?.finishMap;
    let pick = group.pick;
    if (finishMap && !buildingCoordinates) {
      const [x,y,z] = finishMap.origin ?? [0,0,0];
      pick = {...pick,finishMap:{...finishMap,heading:(finishMap.heading ?? 0)+angle,
        origin:[cos*x-sin*z+keepX,y+keepY,sin*x+cos*z+keepZ]}};
    }
    mesh.mark(group.layer, group.name, pick);
    if (group.drawingInterior) {
      mesh.groups.at(-1).drawingInterior = placeInterior(group.drawingInterior);
      if (group.drawingInteriorProxy) mesh.groups.at(-1).drawingInteriorProxy = group.drawingInteriorProxy;
    }
    if (group.drawingInteriors) mesh.groups.at(-1).drawingInteriors = group.drawingInteriors.map(placeInterior);
    if (guardGroups.has(group)) guardGroups.set(group,mesh.groups.at(-1));
    if (group.studioSection) mesh.groups.at(-1).studioSection = true;
    if (group.presentationProgramme) mesh.groups.at(-1).presentationProgramme = group.presentationProgramme;
    if (group.presentationCassette) mesh.groups.at(-1).presentationCassette = group.presentationCassette;
    if (group.presentationShutter !== undefined) mesh.groups.at(-1).presentationShutter = group.presentationShutter;
    if (group.layer === 'Atrium_Solar_Fins' && assembly.atriumFins) {
      const fins = assembly.atriumFins;
      mesh.atriumFins = { ...fins, solid: mesh.solid.length, lines: mesh.lines.length };
      if (!buildingCoordinates) {
        mesh.atriumFins.bearing -= angle;
        mesh.atriumFins.blades = fins.blades.map(({ pivot: [x, y, z], angle: hinge, length }) => ({
          pivot: [cos * x - sin * z + keepX, y + keepY, sin * x + cos * z + keepZ],
          angle: hinge + angle, length
        }));
      }
    }
    if (group.cyclePart) mesh.groups.at(-1).cyclePart = group.cyclePart;
    // Preserve the fitted crossing and attachment geometry. The floor and
    // structure still get the canal cut, including the inscribed atrium rim.
    const fittedAtriumDetail = /^(?:Infinite_Rinse_(?:Atrium_Heat_|Pool_(?:Supply|Return)$)|(?:Assembly_)?Atrium_(?:Edge_Railings_|Canal_Stair_)|Assembly_(?:Atrium_Sconce_Timber_Shades|Core_Lift_(?:Glass_Block|Frame|Leaf|Cab(?:_Door|_Light)?))$)/.test(group.layer);
    const protectElevatedParts = (group.layer.startsWith('Atrium_Solar_Fin') ||
      supportPlan?.groundCanalBridge && group.layer === 'Infinite_Rinse_Atrium_Crossing' ||
      fittedAtriumDetail ||
      /^(Crane_|Dock(?:ing)?_|Modules?_|Assembly_(?:Open_|Module_|Dock_|Columns_|Lift_Core_|Lobby_Transfer_Lintels)|Site_Canal_Lookout_|Atrium_Canal_)/.test(group.layer)) &&
      group.layer !== 'Assembly_Dock_Stack_Supports',
      cut = !protectElevatedParts && (atriumOpening ?? dryGeometry),
      cutHeight = atriumOpening ? supportPlan.atriumSoffit - foundation - 1e-7 : openingTop,
      stripMast = supportPlan?.mastCrossing && group.layer === 'Swing_Tower';
    for (const kind of ['solid', 'glass', 'lines']) {
      const vertices = assembly[kind],
        target = mesh[kind],
        limit = next?.[kind] ?? vertices.length, count = kind === 'lines' ? 2 : 3;
      for (let i = group[kind]; i < limit; i += count * 10) {
        const start = target.length;
        if (cut && Math.min(vertices[i + 1], vertices[i + 11], count === 3 ? vertices[i + 21] : Infinity) < cutHeight) {
          const points = Array.from({ length: count }, (_, j) => world(vertices.slice(i + j * 10, i + (j + 1) * 10)));
          cut.append(target, points, stripMast, relative ? toLocal : null);
        } else if (buildingCoordinates) {
          for (let j = 0; j < count * 10; j++) target.push(vertices[i + j]);
        } else {
          for (let j = 0; j < count; j++) {
            const k = i + j * 10, x = vertices[k], z = vertices[k + 2], nx = vertices[k + 3], nz = vertices[k + 5];
            target.push(cos * x - sin * z + keepX, vertices[k + 1] + keepY, sin * x + cos * z + keepZ,
              cos * nx - sin * nz, vertices[k + 4], sin * nx + cos * nz, vertices[k + 6], vertices[k + 7], vertices[k + 8], vertices[k + 9]);
          }
        }
        if (kind === 'lines' && assembly.textureStrokes?.has(i))
          for (let at = start; at < target.length; at += 20) mesh.textureStrokes.add(at);
        if (kind === 'solid' && assembly.textureFaces?.has(i))
          for (let at = start; at < target.length; at += 30) mesh.textureFaces.add(at);
      }
    }
  }
  const guardPosition = buildingCoordinates ? point=>point : ([x,y,z])=>[
    cos*x-sin*z+keepX, y+keepY, sin*x+cos*z+keepZ
  ];
  carryGuardEnds(mesh,assembly,guardPosition,group=>guardGroups.get(group));
  connectGuardEnds(mesh);
  return {
    ...mesh,
    ...(districtPaths ? { districtCirculation: {
      bridges: districtPaths.bridges.length, interrupted: districtPaths.interruptions.length,
      steepApproaches: districtPaths.bridges.filter((bridge) => bridge.grade > 0.051).length
    }, siteBridges: districtPaths.bridges } : {}),
    H: assembly.H + (relative ? 0 : Math.max(0, foundation)),
    extent: contextRadius || !includeTerrain ? assembly.extent : Math.max(assembly.extent, (terrain?.size ?? 0) / 2),
    ...(assembly.craneExchange ? { craneExchange: assembly.craneExchange } : {}),
    ...(assembly.craneLogistics ? { craneLogistics: assembly.craneLogistics } : {}),
    ...(buildingCoordinates ? { firstBuildingGroup, northAzimuth: -Math.PI / 2 - angle } : {}),
    // Follow the placed assembly, independently of the district extent and drawing datum.
    orbitPivot: relative
      ? [0, assembly.H * 0.47, 0]
      : [siteX, foundation + assembly.H * 0.47, siteZ],
    foundation,
    ...(includeTerrain && supportPlan ? { districtExtent: contextRadius,
      ...(!relative && { siteDatum:terrain.datum, siteSnow:winter }) } : {})
  };
}
