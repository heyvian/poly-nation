'use strict';

const COASTER_SKETCH_LIMIT = 96;
const COASTER_INVERSIONS = ['auto','none','loop','corkscrew'];
const COASTER_PIN_LIMIT = 3;
const COASTER_ALIGNMENT_LIMIT = 4096;

function readCoasterPins(pins, contains) {
  if (!Array.isArray(pins)) return [];
  return pins.filter(pin => ['loop','corkscrew'].includes(pin?.kind) && contains(pin.point) &&
    Array.isArray(pin.heading) && pin.heading.length === 2 && pin.heading.every(Number.isFinite) &&
    Math.abs(Math.hypot(...pin.heading)-1) < 0.01).slice(0,COASTER_PIN_LIMIT);
}

function readCoasterDesign(design, contains) {
  if (!design) return null;
  const checkedPath = (points, limit) => Array.isArray(points) && points.length >= 3 && points.length <= limit &&
    points.every(contains) ? points : null;
  const sketch = checkedPath(design.sketch,COASTER_SKETCH_LIMIT),
    alignment = checkedPath(design.alignment,COASTER_ALIGNMENT_LIMIT),
    other = COASTER_INVERSIONS.includes(design.other) ? design.other : 'auto',
    pins = readCoasterPins(design.pins,contains);
  return sketch || alignment || pins.length || other !== 'auto' ? {
    other, pins, ...(sketch && { sketch }), ...(alignment && {
      alignment, compact:design.compact === true,
      ...(Number.isFinite(design.area) && design.area > 0 && design.area < 1e7 && { area:design.area }),
      station: Number.isInteger(design.station) ? clamp(design.station,0,alignment.length-1) : 0
    })
  } : null;
}

// A route can cross itself. Its support footprint is still a simple polygon.
function siteCoasterSketchAreas(points, registration, frame) {
  const sorted = points.slice().sort(([x,y],[u,v])=>x-u || y-v), hull = [];
  for (const side of [sorted,sorted.slice().reverse()]) {
    const half = [];
    for (const point of side) {
      while (half.length > 1 && polygonTurn(half.at(-2),half.at(-1),point) <= 1e-8) half.pop();
      half.push(point);
    }
    hull.push(...half.slice(0,-1));
  }
  if (hull.length < 3) return [];
  const [left,top,width,height] = frame, scale = westVillageScale(registration);
  const outline = metres => {
    const gap = metres/scale, offset = (a,b) => {
      const [x,y] = unit(sub(b,a));
      return [y,-x];
    };
    return hull.map((p,i) => {
      const before = offset(hull[mod(i-1,hull.length)],p), after = offset(p,hull[(i+1)%hull.length]),
        join = unit([before[0]+after[0],before[1]+after[1]]), reach = gap/Math.max(0.4,dot(join,before));
      return [clamp(p[0]+join[0]*reach,left,left+width),clamp(p[1]+join[1]*reach,top,top+height)];
    }).filter((p,i,all) => Math.hypot(...sub(p,all[mod(i-1,all.length)])) > 0.05);
  };
  return [15,23].map(outline).filter(points=>points.length <= COASTER_SKETCH_LIMIT &&
    siteValidPlacementOutline(points,()=>true));
}

function coasterCrossingPoint(track, { first }) {
  return drawingMix(track[Math.floor(first)],track[(Math.floor(first)+1)%track.length],first%1);
}

function coasterCrossingsMatch(expected, track, crossings) {
  const available = crossings.map(crossing=>coasterCrossingPoint(track,crossing));
  for (const point of expected) {
    const i = available.findIndex(candidate=>coasterDistance(point,candidate) < 10);
    if (i < 0) return false;
    available.splice(i,1);
  }
  return true;
}

function coasterSketchedRoutes(sketch, safe) {
  const points = [];
  for (const [x,z] of sketch) if (!points.length || coasterDistance(points.at(-1),[x,0,z]) >= 0.7)
    points.push([x,0,z]);
  if (points.length > 3 && coasterDistance(points[0],points.at(-1)) < 1.8) points.pop();
  if (points.length < 3) return [];
  const guide = distributeCoasterTrack(points,1.65),
    crossings = coasterPlanCrossings(guide).map(crossing=>coasterCrossingPoint(guide,crossing)),
    routes = [], seen = new Set();
  for (const tolerance of [0.9,1.7,2.6,3.8,5.5,7.2]) {
    const corners = coasterGuideCorners(points,tolerance), key = JSON.stringify(corners);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const radius of [20,10,7.5]) {
      const route = coasterPieceRoute(corners,radius,4.8);
      if (!route || !route.track.every(([x,,z]) => safe([x,z],1.32))) continue;
      const overlaps = coasterPlanCrossings(route.track);
      if (overlaps.length !== crossings.length || !coasterCrossingsMatch(crossings,route.track,overlaps)) continue;
      const error = coasterSketchError(guide,route.track);
      if (error.max > 15) continue;
      const { track } = route;
      routes.push({ ...route, area:Math.max(coasterPlanArea(track),track.length*7),
        stacked:overlaps.length > 0, crossings, error:error.mean+error.max*0.12 });
    }
  }
  return routes.sort((a,b)=>a.error-b.error).slice(0,8);
}

// Measure displacement in both directions so a short route cannot skip a longer drawn arm.
function coasterSketchError(guide, track) {
  let sum = 0, max = 0, count = 0;
  function check(points, route) {
    const edges = route.map(([x,,z],i)=>[[x,z],[route[(i+1)%route.length][0],route[(i+1)%route.length][2]]]);
    for (let i=0;i<points.length;i+=Math.max(1,Math.ceil(points.length/110))) {
      const [x,,z] = points[i];
      let distance = Infinity;
      for (const edge of edges) distance = Math.min(distance,canalWalkDistance([x,z],edge).distance);
      sum += distance;
      max = Math.max(max,distance);
      count++;
    }
  }
  check(guide,track);
  check(track,guide);
  return { mean:sum/count,max };
}

function coasterPinOnTrack(track, point, tolerance, preferredHeading) {
  let best = null, bestDistance = tolerance;
  for (let i=0;i<track.length;i++) {
    const a = track[i], b = track[(i+1)%track.length], d = sub(b,a), length = Math.hypot(...d);
    if (length < 1e-6) continue;
    const heading = d.map(value=>value/length);
    if (preferredHeading && Math.abs(dot(heading,preferredHeading)) < 0.82) continue;
    const along = clamp(dot(sub(point,a),heading),0,length),
      snapped = a.map((value,j)=>value+heading[j]*along), distance = Math.hypot(...sub(snapped,point));
    if (distance < bestDistance) {
      best = { point:snapped, heading, segment:i };
      bestDistance = distance;
    }
  }
  return best;
}

// A heading distinguishes two nearby runs at a crossover. Rank by distance to the pin.
function coasterPinnedLayouts(pins, elements, base) {
  const choices = pins.map(({kind,point,heading}) => elements.filter(element=>element.kind === kind).map(element => {
    const p = base[Math.round((element.start+element.end)/2)], a = base[element.start], b = base[element.end],
      tangent = unit([b[0]-a[0],b[2]-a[2]]), distance = Math.hypot(p[0]-point[0],p[2]-point[1]);
    return { element,distance,angle:Math.abs(dot(heading,tangent)) };
  }).filter(choice=>choice.distance <= 14 && choice.angle >= 0.82)
    .sort((a,b)=>a.distance-b.distance || b.element.rank-a.element.rank).slice(0,7));
  const layouts = [];
  function match(i, assigned, error) {
    if (i === choices.length) {
      layouts.push({ assigned,error });
      return;
    }
    for (const {element,distance} of choices[i])
      if (assigned.every(other=>coasterElementsApart(element,other))) match(i+1,[...assigned,element],error+distance);
  }
  match(0,[],0);
  return layouts.sort((a,b)=>a.error-b.error).slice(0,14);
}

function coasterElementsApart(a,b) {
  return a.start > b.end+9 || a.end < b.start-9;
}
