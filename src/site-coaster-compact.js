'use strict';

// A crossover is a plan intersection between distinct runs of the same circuit.
// Use the segment intersection so a crossing is found between rail samples as well.
const COASTER_CROSSING_CLEARANCE = 5.2;
function coasterPlanCrossings(track) {
  const segments = track.map((a, i) => {
    const b = track[(i + 1) % track.length];
    return { i, a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
      minZ: Math.min(a[2], b[2]), maxZ: Math.max(a[2], b[2]) };
  }), nearby = siteDistrictIndex(segments, 8), crossings = [];
  for (const first of segments) for (const second of nearby(first)) {
    const gap = second.i - first.i;
    if (gap < 6 || track.length - gap < 6) continue;
    const { a, b } = first, { a: c, b: d } = second,
      [ux,,uz] = sub(b, a), [vx,,vz] = sub(d, c), [dx,,dz] = sub(c, a),
      det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-7) continue;
    const t = (dx * vz - dz * vx) / det, s = (dx * uz - dz * ux) / det, epsilon = 1e-8;
    if (t < -epsilon || t >= 1-epsilon || s < -epsilon || s >= 1-epsilon) continue;
    crossings.push({ first: first.i + t, second: second.i + s,
      separation: Math.abs(a[1] + t * (b[1] - a[1]) - c[1] - s * (d[1] - c[1])) });
  }
  return crossings;
}

// Compact coasters often reuse the middle of the footprint. Fit either two
// crossed returns or a deeper folded run before giving up on the infield.
function coasterStackedRoutes(outline, safe) {
  const center = siteOutlineCenter(outline), local = outline.map(p => sub(p, center)),
    xx = local.reduce((sum, [x]) => sum + x*x, 0), zz = local.reduce((sum, [,z]) => sum + z*z, 0),
    xz = local.reduce((sum, [x,z]) => sum + x*z, 0), axis = 0.5 * Math.atan2(2*xz, xx-zz),
    narrow = Math.min(...[axis, axis + Math.PI/2].map(angle => {
      const projected = local.map(([x,z]) => x*Math.cos(angle) + z*Math.sin(angle));
      return Math.max(...projected) - Math.min(...projected);
    })),
    area = coasterPlanArea(outline.map(([x,z]) => [x,0,z])), options = [];
  if (narrow < 28 || (area > 9600 && narrow > 61)) return options;
  const plans = [
    [[-1,-.64],[-1,.64],[-.72,1],[.72,-1],[1,-.64],[1,.64],[.72,1],[-.72,-1]],
    [[-1,-.65],[-1,.65],[-.63,1],[.42,1],[.77,.70],[.68,-.20],[-.43,-.33],[-.61,-.73],[.62,-1],[.94,-.68],[1,.44]]
  ];
  for (const angle of [axis, axis + .17, axis - .17, axis + Math.PI/2]) {
    const c = Math.cos(angle), s = Math.sin(angle),
      us = local.map(([x,z]) => x*c + z*s), vs = local.map(([x,z]) => -x*s + z*c),
      [u0,u1,v0,v1] = [Math.min(...us),Math.max(...us),Math.min(...vs),Math.max(...vs)];
    for (const scale of [.88,.76,.64]) for (const [shift, offset] of [[0,0],[-.09,.08],[.09,-.08]]) {
      const length = (u1-u0)*scale/2, width = (v1-v0)*scale/2;
      if (length < 22 || width < 12.5) continue;
      const u = (u0+u1)/2 + shift*(u1-u0), v = (v0+v1)/2 + offset*(v1-v0);
      for (const plan of plans) {
        const corners = plan.map(([a,b]) => [center[0] + c*(u+a*length) - s*(v+b*width), 0,
          center[1] + s*(u+a*length) + c*(v+b*width)]),
          fit = coasterPieceRoute(corners, clamp(width*.78, 6, 20), 4.8);
        if (!fit || !fit.track.every(([x,,z]) => safe([x,z],1.45))) continue;
        const crossings = coasterPlanCrossings(fit.track).length;
        if (crossings < 1 || crossings > 3) continue;
        // Give crossed layouts the area of their envelope, whose signed lobes would cancel.
        options.push({ ...fit, area: length*width*3.0, stacked: true, infield: true, crossings });
      }
    }
    if (options.length >= 6) break;
  }
  return options.sort((a,b) => b.track.length - a.track.length).slice(0,7);
}

// Assign a high and a low pass before solving the vertical ramps. Only the upper
// run gains extra height, leaving the low leg and the station close to grade.
function coasterStackedProfile(base, station, targets, limits, kinds, profile, flip = false) {
  const crossings = coasterPlanCrossings(base), count = base.length;
  if (!crossings.length) return null;
  const height = index => {
    const i = Math.floor(index), fraction = index-i,
      a = profile.track[i*3][1], b = profile.track[(i+1)%count*3][1];
    return a + fraction*(b-a);
  };
  const required = [...limits];
  let raised = false;
  for (const { first, second } of crossings) {
    const upper = (height(first) >= height(second)) !== flip ? first : second, lower = upper === first ? second : first,
      reserve = height(lower) + COASTER_CROSSING_CLEARANCE + 0.9;
    if (height(upper) >= reserve) continue;
    raised = true;
    const i = Math.round(upper);
    for (let d = -2; d <= 2; d++) {
      const j = mod(i+d,count);
      if (kinds[j] === 'station') return null;
      required[j] = Math.max(required[j], reserve - Math.abs(d)*0.34);
    }
  }
  return raised ? coasterRailProfile(base,station,targets,required,kinds,0.79) : profile;
}

// Integrate a short roll-rate ramp at either end of the helix. The train rolls
// steadily through the middle and the rails return to level at the joins.
function coasterCorkscrewPhase(t) {
  const ramp = 0.22, rotation = TAU / (1 - ramp);
  if (t > 1 - ramp) return TAU - coasterCorkscrewPhase(1 - t);
  return rotation * (t < ramp ? t / 2 - ramp * Math.sin(Math.PI * t / ramp) / TAU : t - ramp / 2);
}

// Fit a short helical inversion inside an eligible run. The approach and exit
// retain the underlying route's slope and direction, leaving the pins in place.
function coasterCorkscrewCandidates(track, peak, safe, clearance, stationLength, sections) {
  const candidates = [], highest = Math.max(...track.map(p => p[1])), edge = Math.ceil((stationLength/2 + 5)/1.55);
  if (peak < 7 || track.length < 55) return candidates;
  for (let start = edge; start < track.length - edge - 12; start += 3) {
    // Keep the inversion local to a pin and try a longer approach only when clearance requires it.
    for (const count of [10, 11, 13, 15]) {
      const end = start+count;
      if (end >= track.length-edge || sections.slice(start,end+1).some(kind =>
        ['station','departure','lift','brakes'].includes(kind))) continue;
      const a = track[start], b = track[end], run = coasterDistance(a,b);
      if (run < 15.5 || run < count*1.39 || Math.abs(a[1]-b[1]) > run*.19) continue;
      const axis = unit([b[0]-a[0],0,b[2]-a[2]]), side = [axis[2],0,-axis[0]],
        approach = [sub(track[start+1],track[start-1]),sub(track[end+1],track[end-1])],
        tangents = approach.map(dir => [dot(dir,side)/Math.max(1,dot(dir,axis)),dir[1]/Math.max(1,dot(dir,axis))]);
      if (tangents.some(([lateral,grade]) => Math.abs(lateral) > .105 || Math.abs(grade) > .26)) continue;
      const height = Math.min(6.45, peak*.66, (highest-Math.max(a[1],b[1]))*.94, run*.37);
      if (height < 4.65) continue;
      // The helix uses only the middle of the splice, leaving a short alignment transition at each end.
      const rollRun = Math.min(run*.84, Math.max(12.8, height*2.10)), lead = (run - rollRun)/2,
        radius = height*.44, samples = Math.ceil(run/.46);
      for (const direction of [-1,1]) {
        const data = [], hints = [];
        for (let i=1;i<samples;i++) {
          const t = i/samples, v = 1-t, progress = clamp((run*t-lead)/rollRun, 0, 1),
            roll = coasterCorkscrewPhase(progress), sin = Math.sin(roll), cos = Math.cos(roll),
            A = run*t*v**3*(1+3*t), B = -run*v*t**3*(1+3*v),
            offset = A*tangents[0][0] + B*tangents[1][0] + direction*radius*sin;
          data.push([a[0]+axis[0]*run*t+side[0]*offset,
            a[1]+(b[1]-a[1])*coasterEase(t)+A*tangents[0][1]+B*tangents[1][1]+height*(1-cos)/2,
            a[2]+axis[2]*run*t+side[2]*offset]);
          hints.push([side[0]*cos,direction*sin,side[2]*cos]);
        }
        if (!data.every(([x,y,z]) => safe([x,z],1.32) && y >= clearance([x,z]) - .06 && y < highest + .05)) continue;
        candidates.push({ start,end,data,hints,kind:'corkscrew',rank: height - run*.12 });
      }
      if (candidates.at(-1)?.start === start) break;
    }
  }
  return candidates.sort((a,b) => b.rank-a.rank);
}
