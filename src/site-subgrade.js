'use strict';

const SITE_SUBGRADE_CAMERA = Object.freeze({ az: -Math.PI / 2, el: Math.PI / 2 });

// The quay, canal and crew connection use the installed site datums. Frame the fitted
// hall and its launch apron, or the raised core when there is no marine wing.
function siteSubgradeStudy(model, plan, canalDepth) {
  const bay = plan.boatBay, { floor, position: [x, z] } = plan, reach = plan.radius,
    footprint = bay ? [...bay.outline, ...bay.clearance, ...bay.connection.outline, ...(bay.workshop?.outline ?? [])] :
      [[x - reach, z - reach], [x + reach, z + reach]],
    xs = footprint.map(p => p[0]), zs = footprint.map(p => p[1]),
    minX = Math.min(...xs) - 5, maxX = Math.max(...xs) + 5,
    minZ = Math.min(...zs) - 5, maxZ = Math.max(...zs) + 5,
    extent = Math.max(maxX - minX, maxZ - minZ) / 2,
    roomLevels = plan.lowerRooms.map(room => room.level), waterLevel = plan.water?.level,
    lowerLevel = Math.min(bay?.deck ?? floor, waterLevel < floor ? waterLevel : floor, ...roomLevels, floor - 0.6),
    bottom = lowerLevel - (bay ? Math.max(1.3, canalDepth) : 1.3),
    min = Math.ceil((lowerLevel - floor + 0.05) * 10) / 10, max = 1.5,
    first = bay ? Math.max(bay.deck + 1.25, bay.level + bay.boat.airDraft + 0.15) :
      roomLevels.length ? Math.max(...roomLevels) + 1.2 : floor - 0.45,
    initial = clamp(Math.round((first - floor) * 10) / 10, min, max),
    sides = [{ x: 1, y: 0, z: 0, level: maxX }, { x: -1, y: 0, z: 0, level: -minX },
      { x: 0, y: 0, z: 1, level: maxZ }, { x: 0, y: 0, z: -1, level: -minZ }],
    mesh = meshBuilder(), water = siteWaterStudy(plan.terrain, plan.surface, 1);
  if (water) {
    const faces = water.faces.map(face => ({ ...face, polygon: sides.reduce(clipDrawingPolygon, face.polygon) }))
        .filter(({ polygon }) => polygon.length >= 3),
      banks = water.banks.flatMap(bank => {
        const line = clipDrawingLine(...bank.line, sides);
        return line ? [{ ...bank, line }] : [];
      });
    // Open water at the working slips keeps the rescue boats and the launch route visible.
    addSiteWater(mesh, plan.terrain, { faces, banks }, { showWater: true, canalDepth, canalGraffiti: false });
  }
  drawSiteFoundations(mesh, model, plan, false, canalDepth, siteCanalOpening(plan));
  return { plan, mesh, min, max, initial, extent, sides, bottom, centre: [(minX + maxX) / 2, (minZ + maxZ) / 2] };
}

// Clip the shared geometry at the selected elevation while retaining its named mesh layers.
function siteSubgradeCut(study, offset) {
  const { plan, mesh: source, extent, sides, bottom, centre: [x, z], min, max, initial } = study,
    height = plan.floor + clamp(offset ?? initial, min, max), mesh = meshBuilder(),
    planes = [{ x: 0, y: 1, z: 0, level: height }, { x: 0, y: -1, z: 0, level: -bottom }, ...sides];
  for (const [index, group] of source.groups.entries()) {
    // Keep the launch banks and opposite quay as context. Isolated piles and fixtures
    // read as floating fragments once the surrounding grade is removed.
    if (plan.boatBay && !/^Site (?:canal|Bow River|moat|water banks)|^Site_(?:Firehall_|Canal_(?:Concrete|Atrium_Dock))/.test(group.layer)) continue;
    if (group.layer === 'Site_Atrium_Engineered_Fill') continue;
    mesh.mark(group.layer, group.name);
    for (const kind of ['solid', 'glass', 'lines']) {
      const stride = kind === 'lines' ? 20 : 30, buffer = source[kind], end = source.groups[index + 1]?.[kind] ?? buffer.length;
      for (let at = group[kind]; at < end; at += stride) {
        const a = buffer.slice(at, at + 10), b = buffer.slice(at + 10, at + 20);
        if (kind === 'lines') {
          const line = clipDrawingLine(a, b, planes);
          if (line) mesh.lines.push(...line[0], ...line[1]);
        } else {
          const polygon = planes.reduce(clipDrawingPolygon, [a, b, buffer.slice(at + 20, at + 30)]);
          for (let i = 1; i + 1 < polygon.length; i++) mesh[kind].push(...polygon[0], ...polygon[i], ...polygon[i + 1]);
        }
      }
    }
    if (['solid', 'glass', 'lines'].every(kind => mesh[kind].length === mesh.groups.at(-1)[kind])) mesh.groups.pop();
  }
  const outline = plan.boatBay?.connection.outline;
  if (outline && height < plan.floor) {
    // Project the crew route in plan so the lower slips still read in relation to the occupied ring.
    mesh.mark('Site_Firehall_Overhead_Crew_Connection', 'Dashed projection of ground-floor crew hallway');
    const colour = rgb('#3f6256');
    for (const [i, [ax, az]] of outline.entries()) {
      const [bx, bz] = outline[(i + 1) % outline.length], span = Math.hypot(bx - ax, bz - az),
        point = s => [ax + (bx - ax) * s / span, height + 0.04, az + (bz - az) * s / span];
      for (let s = 0; s < span; s += 0.95) mesh.line(point(s), point(Math.min(s + 0.61, span)), colour);
    }
  }
  return Object.assign(mesh, { extent, H: Math.max(height - bottom, 1), orbitPivot: [x, (height + bottom) / 2, z],
    northAzimuth: SITE_SUBGRADE_CAMERA.az, siteLighting: siteDaylight('2026-07-21', 13 * 60) });
}

function siteSubgradeHeightLabel(offset) {
  return `${offset < 0 ? '−' : offset > 0 ? '+' : ''}${Math.abs(offset).toFixed(1)} m`;
}

function syncSiteSubgradeHeight(field, slider, output, study, offset) {
  field.hidden = !study;
  if (!study) return;
  slider.min = study.min;
  slider.max = study.max;
  slider.value = clamp(offset ?? study.initial, study.min, study.max);
  output.textContent = siteSubgradeHeightLabel(slider.valueAsNumber);
  slider.setAttribute('aria-valuetext', `${output.textContent} relative to ground floor`);
}
