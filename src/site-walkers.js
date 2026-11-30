'use strict';

// Use the modeled route and deck elevations for district visitors. Break the trails where the paving is interrupted.
function siteWalkingTrails(paths, bridges, plan, pavement, visible, blocked) {
  const trails = [];
  function add(points, width) {
    if (points.length < 3) return;
    let length = 0;
    const stations = points.map((p, i) => {
      if (i) length += Math.hypot(p[0] - points[i - 1][0], p[2] - points[i - 1][2]);
      return length;
    });
    if (length < 6) return;
    const middle = points[Math.floor(points.length / 2)], bias = plan ?
      1 + Math.hypot(middle[0] - plan.position[0], middle[2] - plan.position[1]) / 160 : 1;
    trails.push({ points, stations, length, width, weight: length / (bias * bias) });
  }
  function trace(route, low, high, width, height, legal) {
    const steps = Math.max(1, Math.ceil((high - low) / 1.55));
    let run = [];
    for (let i = 0; i <= steps; i++) {
      const station = low + (high - low) * i / steps, [x, z] = route.at(station), p = [x, 0, z];
      if (visible(p) && legal(p)) run.push([x, height(p, station), z]);
      else {
        add(run, width);
        run = [];
      }
    }
    add(run, width);
  }
  for (const { points, width } of paths) {
    const route = siteDistrictRoute(points);
    trace(route, 0, route.length, width, pavement, p => !blocked(p));
  }
  for (const bridge of bridges)
    trace(bridge.route, bridge.from, bridge.to, bridge.width, (p, station) => bridge.height(station), () => true);
  if (plan?.publicCutThrough) add(plan.publicCutThrough, 2.25);
  if (plan?.climbingPlaza) {
    const { at, width, nodes } = plan.climbingPlaza;
    add(nodes.map(([s,y]) => { const [x,z] = at(s); return [x,y,z]; }), width);
  }
  for (const walk of plan?.accesses ?? [])
    add(walk.nodes.map(([s,y]) => { const [x,z] = walk.at(s); return [x,y,z]; }), walk.width);
  let ring = [];
  for (const { corners, grade } of plan?.ringWalk ?? []) {
    const p = [corners.reduce((sum, point) => sum + point[0], 0) / 4, grade.reduce((sum, y) => sum + y, 0) / 4,
      corners.reduce((sum, point) => sum + point[1], 0) / 4];
    if (ring.length && Math.hypot(p[0] - ring.at(-1)[0], p[2] - ring.at(-1)[2]) > 3.35) {
      add(ring, 2.8);
      ring = [];
    }
    ring.push(p);
  }
  add(ring, 2.8);
  // Include the ride platform as part of public movement around the site.
  if (plan?.gantryBoarding) {
    const { at, deck, platformOutside } = plan.gantryBoarding;
    for (const side of [-1, 1]) add(Array.from({ length: 10 }, (_, i) => {
      const [x,z] = at(side * (3.0 + i * 2.1), platformOutside - 1.16);
      return [x, deck, z];
    }), 1.8);
  }
  return trails;
}

function placeDistrictVisitors(trails, count, seed) {
  if (!trails?.length || !count) return [];
  const sample = random(seed ^ 0x7a1f0b26), total = trails.reduce((sum, route) => sum + route.weight, 0),
    coats = ['#9c7564', '#727f91', '#a08769', '#6f8b71', '#777085', '#9e6b54'],
    faces = ['#d9b28b', '#ad7f62', '#825f50', '#c59a75', '#e2be9c'];
  return Array.from({ length: count }, () => {
    let pick = sample() * total;
    const route = trails.find(candidate => (pick -= candidate.weight) <= 0) ?? trails.at(-1),
      speed = 0.86 + sample() * 0.66, base = sample() * route.length * 2,
      lateral = (sample() - 0.5) * Math.min(1.15, route.width * 0.35);
    return { route, speed, base, lateral, style: { h: 1.16 + sample() * 0.73,
      cloth: coats[Math.floor(sample() * coats.length)], skin: faces[Math.floor(sample() * faces.length)] } };
  });
}

function drawDistrictVisitors(visitors, time, winter) {
  const mesh = meshBuilder();
  for (const visitor of visitors) {
    const { route, speed, base, lateral, style } = visitor,
      step = mod(base + time * speed * (winter ? 0.89 : 1), route.length * 2),
      forward = step < route.length, station = forward ? step : 2 * route.length - step,
      points = route.points, i = Math.max(1, route.stations.findIndex(s => s >= station)),
      start = points[i - 1], end = points[i], length = route.stations[i] - route.stations[i - 1];
    if (length < 0.01) continue;
    const t = clamp((station - route.stations[i - 1]) / length, 0, 1),
      angle = Math.atan2(end[2] - start[2], end[0] - start[0]), [x, y, z] = drawingMix(start, end, t),
      stride = Math.sin(time * speed * 10.9 + base) * 0.102;
    lowPolyPerson(mesh.box, x - Math.sin(angle) * lateral, y + 0.022, z + Math.cos(angle) * lateral,
      angle + (forward ? 0 : Math.PI), { ...style, stride });
  }
  return mesh;
}
