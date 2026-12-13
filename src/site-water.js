'use strict';

// Register one horizontal water plane to the PDF footprint. An index limits terrain clipping
// to the water faces that overlap each DEM cell.
function siteWaterStudy(terrain, aligned, cells, { includeExisting = true } = {}) {
  if (!aligned) return null;
  const half = terrain.size / 2,
    level = aligned.level - terrain.datum,
    square = [
      { x: 1, y: 0, z: 0, level: half },
      { x: -1, y: 0, z: 0, level: half },
      { x: 0, y: 0, z: 1, level: half },
      { x: 0, y: 0, z: -1, level: half }
    ],
    index = Array.from({ length: cells * cells }, () => []),
    faces = [],
    outlines = new Map(),
    waterRegions = new Map();
  const cell = (coordinate) =>
    clamp(Math.floor((0.5 - coordinate / terrain.size) * cells), 0, cells - 1);
  const cellsAt = (minX, maxX, minZ, maxZ) => {
    const result = [];
    for (let i = cell(maxZ); i <= cell(minZ); i++)
      for (let j = cell(maxX); j <= cell(minX); j++) result.push(i * cells + j);
    return result;
  };
  const key = ([x, z]) => x.toFixed(3) + '/' + z.toFixed(3);
  for (const source of ['existing', 'proposed', 'garage']) {
    const kind = source === 'garage' ? 'proposed' : source;
    for (const original of aligned[source] ?? []) {
      const points = original.map(([x, z]) => [x, level, z]);
      let polygon = points;
      for (const side of square) polygon = clipDrawingPolygon(polygon, side);
      if (polygon.length < 3) continue;
      const [a, b, c] = points;
      const cross = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
      if (Math.abs(cross) < 1e-7) continue;
      const winding = Math.sign(cross);
      const planes = points.map((p, i) => {
        const q = points[(i + 1) % 3],
          x = (q[2] - p[2]) * winding,
          z = (p[0] - q[0]) * winding;
        return { x, y: 0, z, level: x * p[0] + z * p[2] };
      });
      if (winding > 0) polygon.reverse();
      const xs = polygon.map((p) => p[0]), zs = polygon.map((p) => p[2]),
        minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs),
        coveredCells = cellsAt(minX, maxX, minZ, maxZ);
      const visible = source === 'garage'
        ? terrainOutsideSiteWater(polygon, [...new Set(coveredCells.flatMap((id) => index[id]))])
        : [polygon];
      faces.push(...visible.map((polygon) => ({ kind, polygon })));
      for (const id of coveredCells) index[id].push(planes);
      waterRegions.set(planes, { source, minX, maxX, minZ, maxZ });
      for (let i = 0; i < 3; i++) {
        const [p, q] = winding > 0 ? [original[i], original[(i + 1) % 3]] : [original[(i + 1) % 3], original[i]],
          id = (source === 'garage' ? 'garage/' : '') + [key(p), key(q)].sort().join('|');
        if (outlines.has(id)) outlines.delete(id);
        else outlines.set(id, { p, q, kind, source });
      }
    }
  }
  const banks = [];
  for (const { p, q, kind, source } of outlines.values()) {
    const line = clipDrawingLine([p[0], level, p[1]], [q[0], level, q[1]], square);
    if (!line) continue;
    const [[x, , z], [u, , v]] = line, length = Math.hypot(u - x, v - z);
    if (length < 0.015) continue;
    const minX = Math.min(x, u), maxX = Math.max(x, u), minZ = Math.min(z, v), maxZ = Math.max(z, v),
      others = [...new Set(cellsAt(minX, maxX, minZ, maxZ).flatMap(id => index[id]))].filter(planes => {
        const region = waterRegions.get(planes);
        return source !== region.source && region.minX <= maxX && region.maxX >= minX &&
          region.minZ <= maxZ && region.maxZ >= minZ;
      });
    // Trim the banks at the river mouths and the Firehall basin so retaining walls stop at open water.
    banks.push(...siteBankOpenings({ line, kind, source, originalLine: line,
      inward: [(z - v) / length, (u - x) / length] }, others));
  }
  if (includeExisting) return { level, faces, banks, index };
  // Hiding the river restores the DEM there. Its footprint still keeps the canal mouths open.
  return { level, faces: faces.filter(({ kind }) => kind !== 'existing'),
    banks: banks.filter(({ kind }) => kind !== 'existing'),
    index: index.map(cell => cell.filter(planes => waterRegions.get(planes).source !== 'existing')) };
}

// Overhead plans show the coping line around the registered canals and leave the river mouths open.
let westVillagePlanCanalEdges;
function westVillagePlanCanalBanks() {
  if (westVillagePlanCanalEdges) return westVillagePlanCanalEdges;
  const points = (triangles) => triangles.map(([ax, ay, bx, by, cx, cy]) => [[ax, ay], [bx, by], [cx, cy]]);
  const study = siteWaterStudy({ size: 4000, datum: 0 }, {
    level: 0, existing: points(WEST_VILLAGE_WATER.river), proposed: points(WEST_VILLAGE_WATER.canals)
  }, 48, { includeExisting: false });
  westVillagePlanCanalEdges = study.banks.map(({ line }) => line.map(([x, , z]) => [x, z]));
  return westVillagePlanCanalEdges;
}

// Remove portions of a shore that lie inside another water body or a recessed access cut.
function siteBankOpenings(bank, openings) {
  let pieces = [bank.line];
  for (const planes of openings) pieces = pieces.flatMap(([a, b]) => {
    const inside = clipDrawingLine(a, b, planes);
    if (!inside || Math.hypot(...sub(inside[1], inside[0])) < 0.015) return [[a, b]];
    return [[a, inside[0]], [inside[1], b]].filter(([p, q]) => Math.hypot(...sub(q, p)) > 0.015);
  });
  return pieces.map(line => ({ ...bank, line }));
}

function terrainOutsideSiteWater(triangle, waterPlanes) {
  return outsideDrawingRegions(triangle,waterPlanes);
}

function addSiteWater(mesh, terrain, study, { showWater, canalDepth, waterColour, moat = false, winter = false,
  iceOpening = null, surfaceCut = null, banksOnly = false, includeCanalBed = false, canalWallDetail = true, canalGraffiti = true,
  graffitiSite = null, cleanBanks = [] }) {
  if (!study) return;
  const proposedBed = ([x, level, z]) => [
      x,
      Math.min(level - canalDepth, siteTerrainHeight(terrain, x, z)),
      z
    ],
    atGround = ([x, , z]) => [x, siteTerrainHeight(terrain, x, z), z];
  const openingAt = siteDistrictIndex(iceOpening ?? []);
  function faces(kind, name, color, project, opening = false, exclude = false) {
    const fill = rgb(color), ice = winter && name.includes('ice'), water = !project && !ice,
      highlights = [];
    mesh.mark(name);
    for (const { kind: faceKind, polygon } of study.faces) {
      if (faceKind !== kind) continue;
      const clip = opening ? openingAt({
        minX: Math.min(...polygon.map(p => p[0])), maxX: Math.max(...polygon.map(p => p[0])),
        minZ: Math.min(...polygon.map(p => p[2])), maxZ: Math.max(...polygon.map(p => p[2]))
      }).map(({ planes }) => planes) : [],
        parts = !opening ? [polygon] : exclude ? terrainOutsideSiteWater(polygon, clip) :
          clip.map(planes => trimDrawingFace(polygon, planes)),
        // The mooring deck and still water share one datum. Keep the canal bed and banks continuous beneath it.
        visible = !project && surfaceCut ? parts.flatMap(part => terrainOutsideSiteWater(part, [surfaceCut.planes])) : parts;
      for (const part of visible) {
        const p = project ? part.map(project) : part,
          variance = ice && p.length ? 0.015 * Math.sin(p[0][0] * 0.37 + p[0][2] * 0.28) : 0,
          ink = variance ? fill.map(value => value + variance) : fill;
        for (let i = 1; i + 1 < p.length; i++) mesh.tri(p[0], p[i], p[i + 1], ink);
        if ((water || ice) && p.length >= 3) {
          const cx = p.reduce((sum,v)=>sum+v[0],0)/p.length, cz = p.reduce((sum,v)=>sum+v[2],0)/p.length,
            span = Math.max(...p.map(v=>Math.hypot(v[0]-cx,v[2]-cz))),
            planes = siteDistrictRegion(p.map(([x,,z])=>[x,z]))?.planes;
          if (planes && span > 1.8) highlights.push({ cx, cz, y:p[0][1]+0.018, span, planes });
        }
      }
    }
    if (!highlights.length) return;
    mesh.mark(ice ? 'Site_Ice_Surface_Cracks' : 'Site_Water_Surface_Ripples', ice ? 'Fine seams in the continuous ice' : 'Surface glints on the connected water');
    const glint = rgb(ice ? '#a8c1cb' : '#85b1b9');
    for (const {cx,cz,y,span,planes} of highlights) {
      const angle = (ice ? 0.72 : 0.18) + 0.55*Math.sin(cx*0.13+cz*0.07),
        reach = Math.min(ice ? 11 : 4, span*0.62), count = span > 16 ? 3 : 1,
        p = (r,v) => [cx + Math.cos(angle)*r - Math.sin(angle)*v,y,cz+Math.sin(angle)*r+Math.cos(angle)*v];
      for (let i = 0; i<count; i++) {
        const v = i*1.4, a=p(-reach,v), b=p(ice ? 0.21 : reach,v),
          center=clipDrawingLine(a,b,planes), branch=ice && clipDrawingLine(b,p(reach,v+reach*0.23),planes);
        if (center) mesh.line(...center,glint);
        if (branch) mesh.line(...branch,glint);
      }
    }
  }
  const proposed = (!banksOnly || includeCanalBed) && study.faces.some(({ kind }) => kind === 'proposed');
  if (proposed) faces('proposed', moat ? 'Site moat bed' : 'Site canal bed', '#909b9c', proposedBed);
  // Use the same summer and winter palettes across the district, with open water at the operating wheel in winter.
  if (showWater && !banksOnly) {
    if (!moat && winter) {
      faces('existing', 'Site Bow River ice', '#bdcfd3', null, Boolean(iceOpening), true);
      if (iceOpening) faces('existing', 'Site Bow River wheel opening', '#578f9e', null, true);
    } else if (!moat) faces('existing', 'Site Bow River water', waterColour ?? '#578f9e');
    if (proposed)
      faces('proposed', winter ? (moat ? 'Site moat ice' : 'Site canal ice') : (moat ? 'Site moat water' : 'Site canal water'),
        winter ? '#bdcfd3' : waterColour ?? '#578f9e');
  }
  const banks = study.banks.filter(({ kind }) => kind === 'proposed'),
    wallBanks = (study.wallBanks ?? banks).filter(({ kind }) => kind === 'proposed');
  drawSiteCanalWalls(mesh, terrain, banks, proposedBed,
    { canalWallDetail, canalGraffiti, graffitiSite, artBanks: study.artBanks, cleanBanks, wallBanks });
  if (banksOnly || moat) return;
  mesh.mark('Site water banks');
  const clay = rgb('#9d9d81'),
    edge = rgb('#60877d');
  for (const { line: [a, b], kind } of study.banks) {
    if (kind !== 'existing') continue;
    // The Bow has an earthen shoreline. Join the site's grade to the common water datum.
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 6));
    for (let i = 0; i < steps; i++) {
      const p = drawingMix(a, b, i / steps),
        q = drawingMix(a, b, (i + 1) / steps);
      const topP = atGround(p), topQ = atGround(q);
      topP[1] = Math.max(p[1], topP[1]);
      topQ[1] = Math.max(q[1], topQ[1]);
      mesh.quad(p, q, topQ, topP, clay);
      mesh.line([topP[0], topP[1] + 0.02, topP[2]], [topQ[0], topQ[1] + 0.02, topQ[2]], edge);
    }
  }
}

const SITE_CANAL_PANEL_WIDTH = 4;
const SITE_CANAL_PANEL_HEIGHTS = [1.2, 2.4, 3.6, 4.8, 6];
const SITE_CANAL_FOOTING_BACK = -.70;
const SITE_CANAL_FOOTING_DEPTH = .34;

const siteCanalVertexKey = point => point.map(value=>Math.round(value*1000)).join('/');
const siteCanalMiterLength = length => Math.min(2.6,length*.45);

// Adjacent banks share one offset at the corner. Reduce the backing depth at
// very short or acute turns so the inner ends cannot cross the next panel.
function siteCanalBankJoints(banks) {
  const ends = new Map(), joints = new Map();
  for (const {line:[a,b],inward} of banks) {
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    if (length<.015) continue;
    const axis=[dx/length,dz/length], normal=inward ?? [-axis[1],axis[0]];
    for (const [point,start] of [[a,true],[b,false]]) {
      const key=siteCanalVertexKey(point), at=ends.get(key) ?? [];
      at.push({point,start,axis,normal,length});
      ends.set(key,at);
    }
  }
  for (const [key,incident] of ends) {
    if (incident.length!==2 || incident[0].start===incident[1].start) continue;
    const [a,b]=incident, alignment=dot(a.normal,b.normal), divisor=1+alignment;
    if (divisor<1e-5) continue;
    const bisector=a.normal.map((component,i)=>(component+b.normal[i])/divisor),
      shift=Math.max(Math.abs(dot(a.axis,bisector)),Math.abs(dot(b.axis,bisector)))*-SITE_CANAL_FOOTING_BACK,
      fit=shift>0 ? Math.min(1,.72*siteCanalMiterLength(Math.min(a.length,b.length))/shift) : 1,
      length=Math.hypot(...bisector);
    joints.set(key,{point:a.point,offset:bisector.map(v=>v*fit),
      across:[-bisector[1]/length,bisector[0]/length],corner:alignment<.84});
  }
  return joints;
}

// Keep the precast grid measured from the original bank so site crops and
// access cuts do not change the panel sizes or the location of their joints.
function siteCanalPanels(terrain, banks, proposedBed, joints = siteCanalBankJoints(banks)) {
  const panels = [];
  for (const { line, originalLine = line, wallLine = line, inward } of banks) {
    const [[x, level, z], [u, , v]] = originalLine, length = Math.hypot(u - x, v - z);
    if (length < 0.015) continue;
    const
      dx = (u - x) / length, dz = (v - z) / length,
      [nx, nz] = inward ?? [-dz, dx],
      along = ([px, , pz]) => (px - x) * dx + (pz - z) * dz,
      at = (station, height, offset = 0) => [x + station * dx + offset * nx, height, z + station * dz + offset * nz],
      [start, end] = line.map(along), [wallStart,wallEnd]=wallLine.map(along),
      entering=joints.get(siteCanalVertexKey(wallLine[0])), leaving=joints.get(siteCanalVertexKey(wallLine[1])),
      taper=siteCanalMiterLength(wallEnd-wallStart),
      runSeed = Math.imul(Math.round(x * 100), 0x45d9f3b) ^ Math.imul(Math.round(z * 100), 0x119de1f3) ^
        Math.imul(Math.round(u * 100 + v), 0x1b873593),
      grade = s => { const [px, , pz] = at(s, level); return siteTerrainHeight(terrain, px, pz); },
      run = { key: [x,z,u,v].join('/'), length, level, seed: runSeed, reverse: dx * nz - dz * nx < 0, grade, at };
    const profile = (s, height, offset=0) => {
      const nearStart=entering && s-wallStart<taper, nearEnd=leaving && wallEnd-s<taper,
        joint=nearStart ? entering : nearEnd ? leaving : null,
        center=at(s,height), outward=[nx,nz];
      if (joint) {
        const edge=nearStart ? wallStart : wallEnd, weight=1-clamp(Math.abs(s-edge)/taper,0,1), anchor=at(edge,height);
        center[0]+=(joint.point[0]-anchor[0])*weight;
        center[2]+=(joint.point[2]-anchor[2])*weight;
        outward[0]+=(joint.offset[0]-nx)*weight;
        outward[1]+=(joint.offset[1]-nz)*weight;
      }
      // Keep the complete cross-section on its own side of both joint planes.
      // This lets the footing follow a tight turn without either bank doubling back.
      let scale=1;
      for (const endJoint of [entering,leaving]) {
        if (!endJoint?.corner) continue;
        const across=dot(outward,endJoint.across);
        if (Math.abs(across)<1e-7) continue;
        const room=Math.abs(dot([center[0]-endJoint.point[0],center[2]-endJoint.point[2]],endJoint.across));
        scale=Math.min(scale,room*.94/(Math.abs(across)*-SITE_CANAL_FOOTING_BACK));
      }
      return [center[0]+outward[0]*offset*scale,height,center[2]+outward[1]*offset*scale];
    };
    const head=entering?.corner && Math.abs(wallStart)<1e-5 ? .72 : 0,
      tail=leaving?.corner && Math.abs(wallEnd-length)<1e-5 ? .72 : 0,
      count=Math.max(0,Math.floor((length-head-tail+1e-6)/SITE_CANAL_PANEL_WIDTH)),
      lead=head && tail ? (length-count*SITE_CANAL_PANEL_WIDTH)/2 : count ? head : 0,
      stations=[0];
    if (lead>0) stations.push(lead);
    for (let i=1;i<=count;i++) stations.push(Math.min(length,lead+i*SITE_CANAL_PANEL_WIDTH));
    if (length-stations.at(-1)>1e-6) stations.push(length);
    for (let i=0;i+1<stations.length;i++) {
      const a=stations[i], b=stations[i+1], from=Math.max(start,a), to=Math.min(end,b),
        complete=to-from>=SITE_CANAL_PANEL_WIDTH-1e-6;
      if (to-from<1e-6) continue;
      const slope = (first, last) => s => first + (last - first) * (s - a) / (b - a);
      const bed = slope(proposedBed(at(a, level))[1], proposedBed(at(b, level))[1]),
        top = slope(Math.max(level + 0.32, grade(a) + 0.025), Math.max(level + 0.32, grade(b) + 0.025));
      const seed = (runSeed ^ Math.imul(i + 1, 0x27d4eb2d)) >>> 0;
      const startJoint=Math.abs(from-wallStart)<1e-6 ? entering : null,
        endJoint=Math.abs(to-wallEnd)<1e-6 ? leaving : null;
      panels.push({ from,to,at,profile,top,bed,level,seed,run,width:complete ? SITE_CANAL_PANEL_WIDTH : null,
        startJoint, capStart:from<=start+1e-6 && !startJoint, capEnd:to>=end-1e-6 && !endJoint });
    }
  }
  return panels;
}

function siteCanalPanelCourses(panel, copingDepth) {
  if (!panel.width) return [];
  const low = Math.min(panel.bed(panel.from),panel.bed(panel.to)),
    crown = Math.min(panel.top(panel.from),panel.top(panel.to)) - copingDepth,
    tallest = SITE_CANAL_PANEL_HEIGHTS.at(-1), courses = [];
  for (let top = crown; top > low + 1e-6;) {
    const height = SITE_CANAL_PANEL_HEIGHTS.find(h => h >= top - low - 1e-6) ?? tallest;
    courses.push({ top, bottom:top-height, height });
    top -= height;
  }
  return courses;
}

// Each canal bank is a retaining stem with a landward base and a coping following the local grade.
function drawSiteCanalWalls(mesh, terrain, banks, proposedBed, { canalWallDetail, canalGraffiti, graffitiSite, artBanks,
  cleanBanks = [], wallBanks = banks }) {
  const copingDepth = 0.13, copingFront = .022, copingBack = -.42,
    joints = siteCanalBankJoints(wallBanks), panels = siteCanalPanels(terrain,banks,proposedBed,joints)
    .map(panel => ({ ...panel, courses:canalWallDetail ? siteCanalPanelCourses(panel,copingDepth) : [] }));
  if (!panels.length) return;
  const concrete = rgb('#bcc1c2'), closure = rgb('#b3b9b8'), footing = rgb('#939e9f'), coping = rgb('#d2d5d0'),
    joint = rgb('#798687'), tie = rgb('#798588'), splash = rgb('#8d9ca2');
  const face = ({ from, to, profile:at }, low, high, color) =>
    mesh.quad(at(from, low(from)), at(to, low(to)), at(to, high(to)), at(from, high(from)), color);
  function volume(panel, low, high, front, back, color, waterline = null) {
    const { from, to, profile:at, capStart, capEnd } = panel,
      a = at(from, low(from), front), b = at(to, low(to), front),
      c = at(to, low(to), back), d = at(from, low(from), back),
      e = at(from, high(from), front), f = at(to, high(to), front),
      g = at(to, high(to), back), h = at(from, high(from), back);
    if (waterline) {
      face(panel, low, waterline, splash);
      face(panel, waterline, high, color);
    } else mesh.quad(a, b, f, e, color);
    mesh.quad(d, h, g, c, color);
    mesh.quad(e, f, g, h, color);
    mesh.quad(a, d, c, b, color);
    if (capStart) mesh.quad(a, e, h, d, color);
    if (capEnd) mesh.quad(b, c, g, f, color);
  }
  const stemTop = (panel) => (s) => panel.top(s) - copingDepth;
  mesh.mark('Site_Canal_Concrete_Walls', 'Standard precast panels and cast-in-place closures');
  for (const panel of panels) {
    const { top, bed, seed, level } = panel, variation = panel.width ? (seed % 19 - 9) * 0.0015 : 0,
      shade = (panel.width ? concrete : closure).map(value => value + variation);
    if (!canalWallDetail) {
      face(panel, bed, top, shade);
      continue;
    }
    const high = stemTop(panel), waterline = level + .095,
      split = Math.max(bed(panel.from),bed(panel.to))<waterline && Math.min(high(panel.from),high(panel.to))>waterline;
    volume(panel,bed,high,0,-.32,shade,split ? () => waterline : null);
  }
  if (!canalWallDetail) return;

  mesh.mark('Site_Canal_Concrete_Footings', 'Landward footing below the canal bed');
  for (const panel of panels)
    volume(panel,s => panel.bed(s)-SITE_CANAL_FOOTING_DEPTH,panel.bed,.09,SITE_CANAL_FOOTING_BACK,footing);

  mesh.mark('Site_Canal_Concrete_Details', 'Concrete coping, panel joints and formwork ties');
  for (const panel of panels) {
    const { from,to,profile:at,top,level,courses,startJoint } = panel, high = stemTop(panel);
    volume(panel,high,top,copingFront,copingBack,coping);
    if (!startJoint) {
      // Express the joints at the 4 m panels and either side of the corner closure.
      const edge=s=>top(s)+.006, reveal=Math.min(from+.036,(from+to)/2), faceJoint=Math.min(from+.026,reveal);
      mesh.quad(at(from,edge(from),copingFront),at(reveal,edge(reveal),copingFront),
        at(reveal,edge(reveal),copingBack),at(from,edge(from),copingBack),joint);
      mesh.quad(at(from,panel.bed(from),.008),at(faceJoint,panel.bed(faceJoint),.008),
        at(faceJoint,high(faceJoint),.008),at(from,high(from),.008),joint);
    }
    if (!courses.length) continue;
    for (const {top:y} of courses.slice(1))
      mesh.quad(at(from,y-.008,.008),at(to,y-.008,.008),at(to,y+.008,.008),at(from,y+.008,.008),joint);
    for (const fraction of [0.26, 0.74]) {
      const s = from + (to - from) * fraction, y = high(s) - 0.32;
      if (y < level + 0.22) continue;
      mesh.quad(at(s - 0.031, y - 0.026, 0.010), at(s + 0.031, y - 0.026, 0.010),
        at(s + 0.031, y + 0.026, 0.010), at(s - 0.031, y + 0.026, 0.010), tie);
    }
  }

  // Paint is continuous along a bank and is trimmed only where the retaining face actually ends.
  if (canalGraffiti) {
    // The Firehall has a managed service basin and interior walls, separate from the public canal faces.
    const publicBanks = lines => lines.filter(bank => bank.source !== 'garage').flatMap(bank => siteBankOpenings(bank, cleanBanks)),
      paintedPanels = lines => siteCanalPanels(terrain,publicBanks(lines),proposedBed,joints).map(panel => ({
        ...panel, top: stemTop(panel), bottom: s => Math.max(panel.level + 0.10, panel.bed(s))
      })),
      art = graffitiSite && artBanks ? siteParcelCanalArt(paintedPanels(artBanks), graffitiSite) : [];
    drawSiteCanalGraffiti(mesh, paintedPanels(banks), art);
  }
}

function siteDryBankParts(bank, water) {
  const [a, b] = bank.wallLine ?? bank.line,
    dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
  if (length < 0.01) return [];
  const point = (station) => drawingMix(a, b, station / length),
    [visibleStart, visibleEnd] = bank.wallLine
      ? bank.line.map(([x, , z]) => ((x - a[0]) * dx + (z - a[2]) * dz) / length)
      : [0, length],
    wet = water.spans((station) => { const [x, , z] = point(station); return [x, z]; }, 0, length),
    dry = [];
  let start = 0;
  for (const [from, to] of [...wet, [length, length]]) {
    const first = Math.max(start, visibleStart), last = Math.min(from, visibleEnd);
    if (last - first > 0.01) {
      const piece = { ...bank, line: [point(first), point(last)] };
      // Keep the physical wall ends for corner joints after applying the view crop.
      if (bank.wallLine) piece.wallLine = [point(start), point(from)];
      dry.push(piece);
    }
    start = to;
  }
  return dry;
}

// At a connected moat, remove banks and duplicate faces inside the join so the water reads as one surface.
function addSiteMoat(mesh, terrain, moat, annulus, district, water, { showWater, canalDepth, includeTerrain,
  includeCanalBanks, includeCanalBed, color, winter, iceOpening, surfaceCut, canalWallDetail, canalGraffiti, graffitiSite, cleanBanks }) {
  const depth = moat.connected ? canalDepth : MOAT_BED_DEPTH,
    banks = moat.connected ? annulus.banks.flatMap((bank) => siteDryBankParts(bank, water)) : annulus.banks,
    atMoat = lines => moat.connected ? lines.flatMap(bank=>siteDryBankParts(bank,moat.footprint)) : lines,
    wallBanks = moat.connected && district ? [...atMoat(district.wallBanks ?? district.banks),...banks] : null;
  let faces = annulus.faces;
  if (moat.connected && district && (includeTerrain || includeCanalBed)) {
    const cells = Math.sqrt(district.index.length),
      cell = (value) => clamp(Math.floor((0.5 - value / terrain.size) * cells), 0, cells - 1);
    faces = faces.flatMap(({ polygon, kind }) => {
      const xs = polygon.map(([x]) => x), zs = polygon.map(([, , z]) => z), candidates = new Set();
      for (let i = cell(Math.max(...zs)); i <= cell(Math.min(...zs)); i++)
        for (let j = cell(Math.max(...xs)); j <= cell(Math.min(...xs)); j++)
          for (const planes of district.index[i * cells + j]) candidates.add(planes);
      return terrainOutsideSiteWater(polygon, [...candidates]).map((piece) => ({ polygon: piece, kind }));
    });
  }
  if ((includeTerrain || includeCanalBanks) && district) addSiteWater(mesh, terrain, {
    ...district, banks:atMoat(district.banks), wallBanks:wallBanks ?? district.wallBanks,
    artBanks:district.artBanks ? atMoat(district.artBanks) : null
  }, { showWater, canalDepth, waterColour: moat.connected ? color : undefined, winter, iceOpening, surfaceCut,
    banksOnly: !includeTerrain, includeCanalBed, canalWallDetail, canalGraffiti, graffitiSite, cleanBanks });
  addSiteWater(mesh, terrain, { banks, faces, wallBanks }, { showWater, canalDepth: depth, waterColour: color, moat: true, winter,
    canalWallDetail, canalGraffiti: canalGraffiti && moat.connected });
}
