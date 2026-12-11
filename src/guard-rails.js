'use strict';

// The generators set the real guard boundaries and their portals. These joints
// close small offsets between adjoining caps on the same side of a landing.
const GUARD_JOINT_REACH = 0.20;
const GUARD_SEAM = 0.012;

function guardRunPoints(points) {
  const path = [];
  for (const point of points)
    if (!path.length || Math.hypot(...sub(point,path.at(-1))) > 1e-6) path.push(point);
  return path;
}

function rememberGuardEnds(mesh, path, paint, diameter, line = false) {
  if (path.length < 2 || Math.hypot(...sub(path[0],path.at(-1))) <= GUARD_SEAM) return;
  const group = mesh.groups.at(-1);
  if (!group) return;
  const ends = mesh.guardEnds ??= [];
  for (const [point, inside] of [[path[0],path[1]],[path.at(-1),path.at(-2)]]) {
    const direction = [point[0]-inside[0],point[2]-inside[2]];
    if (Math.hypot(...direction) > 1e-6) ends.push({ point, direction:unit(direction), paint, diameter, line, group });
  }
}

function drawHandrailRun(mesh, points, paint, diameter = 0.061, join = true, timber = false) {
  const path = guardRunPoints(points);
  if (path.length < 2) return;
  if (join) rememberGuardEnds(mesh,path,paint,diameter);
  const closed = path.length > 2 && Math.hypot(...sub(path[0],path.at(-1))) < 1e-6,
    start = closed ? drawingMix(path[0],path[1],0.5) : null,
    bends = atriumPipeElbows(closed ? [start,...path.slice(1),start] : path,timber ? 0.17 : 0.09);
  if (!timber || closed) {
    drawAtriumServiceTube(mesh,bends,diameter,paint,timber ? 10 : 6);
    return;
  }
  // Exposed timber ends use the same eased shoulders as the original rail.
  const n = bends.length,
    shoulder = (a,b) => drawingMix(a,b,Math.min(0.31,diameter*0.28/Math.hypot(...sub(b,a)))),
    first = shoulder(bends[0],bends[1]), last = shoulder(bends[n-1],bends[n-2]);
  const rounded = [bends[0],drawingMix(bends[0],first,0.35),first,...bends.slice(1,-1),last,
    drawingMix(bends[n-1],last,0.35),bends[n-1]],
    profile = rounded.map((_,i)=>[0.76,0.93][Math.min(i,rounded.length-1-i)] ?? 1);
  drawAtriumServiceTube(mesh,rounded,diameter,paint,10,profile);
}

function movableGuardEnd({ group }) {
  return group.cyclePart || group.nativeMotion || group.presentationCassette;
}

function connectGuardEnds(mesh) {
  const ends = mesh.guardEnds?.filter(end=>!movableGuardEnd(end));
  if (!ends?.length) return;
  const buckets = new Map(), cell = point => [Math.floor(point[0]/GUARD_JOINT_REACH),Math.floor(point[2]/GUARD_JOINT_REACH)],
    coincident = new Set(), nearest = new Map();
  for (const [i,end] of ends.entries()) {
    const id = cell(end.point).join('/');
    if (!buckets.has(id)) buckets.set(id,[]);
    buckets.get(id).push(i);
  }
  for (const [i,end] of ends.entries()) {
    const [x,z] = cell(end.point);
    for (let dx=-1;dx<=1;dx++) for (let dz=-1;dz<=1;dz++) {
      for (const j of buckets.get(`${x+dx}/${z+dz}`) ?? []) {
        if (j <= i) continue;
        const other = ends[j], [u,h,v] = sub(other.point,end.point), distance = Math.hypot(u,h,v);
        if (distance <= GUARD_SEAM) {
          coincident.add(i);
          coincident.add(j);
          continue;
        }
        const plan = Math.hypot(u,v);
        if (distance > GUARD_JOINT_REACH || plan < GUARD_SEAM || Math.abs(h) > Math.min(0.10,0.03+plan*0.55) ||
            end.line !== other.line || Math.abs(end.diameter-other.diameter) > 0.02 ||
            Math.hypot(...sub(end.paint,other.paint)) > 0.18) continue;
        const direction = [u/plan,v/plan];
        // Both caps must extend toward the seam. Side-by-side rails and opposing
        // edges of a passage cannot be linked by a lateral shortcut.
        if (dot(end.direction,direction) < 0.18 || dot(other.direction,direction) > -0.18) continue;
        if (distance < (nearest.get(i)?.distance ?? Infinity)) nearest.set(i,{ j,distance });
        if (distance < (nearest.get(j)?.distance ?? Infinity)) nearest.set(j,{ j:i,distance });
      }
    }
  }
  const joined = new Set(coincident);
  for (const [i,{ j }] of nearest) {
    if (j <= i || nearest.get(j)?.j !== i || joined.has(i) || joined.has(j)) continue;
    const a = ends[i], b = ends[j], { layer,name,pick } = a.group;
    mesh.mark(layer,name,pick);
    if (a.group.studioSection) mesh.groups.at(-1).studioSection = true;
    if (a.line) mesh.line(a.point,b.point,a.paint);
    else drawAtriumServiceTube(mesh,[a.point,b.point],Math.min(a.diameter,b.diameter),a.paint,8);
    joined.add(i);
    joined.add(j);
  }
  mesh.guardEnds = ends.filter((_,i)=>!joined.has(i));
}

function carryGuardEnds(target, source, transform, targetGroup = group=>group) {
  if (!source.guardEnds?.length) return;
  const ends = target.guardEnds ??= [];
  for (const end of source.guardEnds) {
    const group = targetGroup(end.group);
    if (!group) continue;
    const point = transform(end.point).slice(0,3), along = transform([end.point[0]+end.direction[0],end.point[1],
      end.point[2]+end.direction[1]]);
    ends.push({ ...end, group,point,direction:unit([along[0]-point[0],along[2]-point[2]]) });
  }
}
