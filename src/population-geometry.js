'use strict';

// Visual styles use a separate seed so changing a haircut never changes who meets whom.
function visitorAppearance(index, original = {}, seated = false) {
  const rng = random(Math.imul(index + 1, 0x6c8e9cf5) >>> 0),
    choose = values => values[Math.floor(rng() * values.length)],
    age = index % 10,
    skin = choose(['#e3ba99','#cca07d','#b77e5e','#a16c55','#815446','#613f37','#d6a37f','#edc8ac']),
    hair = age >= 8 ? choose(['#77706d','#c2b8ad','#a49c94','#504844']) :
      choose(['#302725','#48332b','#643d30','#ba9463','#262426','#79513c']),
    hairStyle = choose(['short','long','curly','cropped','bald','tied']),
    h = age < 2 ? 1.03 + rng() * 0.29 : age === 2 ? 1.39 + rng() * 0.24 : 1.54 + rng() * 0.36,
    w = (age < 2 ? 0.39 : 0.51) + rng() * 0.20,
    aid = seated ? null : index % 13 === 4 ? 'cane' : index % 23 === 9 ? 'crutch' : null;
  return { ...original, age,h,w,skin,hair,hairStyle,aid,seatScale: 0.63 + h * 0.22,
    jacket: index % 3 !== 1, lenses: age >= 3 && index % 7 === 2 };
}

function exposurePeopleMesh() {
  const mesh = meshBuilder();
  return { ...mesh, people: [], box: (x,y,z,w,h,d,angle,color) => mesh.box(x,y,z,w,h,d,angle,color) };
}

// Each range contains only the figure and anything it is wearing or carrying.
function drawExposurePerson(mesh, key, point, draw) {
  if (!mesh.exposure) return draw(mesh);
  const layer = mesh.exposure, start = layer.solid.length;
  draw(layer);
  layer.people.push({ key, point: [...point], start, end: layer.solid.length });
}

function visitorViewDetail(eye, point) {
  if (eye === undefined) return undefined;
  if (!eye) return 'far';
  const range = (eye[0]-point[0])**2+(eye[1]-point[1])**2+(eye[2]-point[2])**2;
  if (range > 140**2) return 'hidden';
  return range < 18**2 ? 'near' : range < 46**2 ? 'middle' : 'far';
}

const dogPoses = new WeakMap(), dogPoolEdges = new WeakMap();

function dogPoolCollision(model, mode, radius) {
  if (!model.greenhouse) return [];
  const layout = atriumFilterLayout(model,mode);
  if (!dogPoolEdges.has(layout)) {
    const outlines = layout.cells.map(cell=>cell.outline);
    if (layout.pool) outlines.push(layout.pool.boundary,layout.pool.approach);
    dogPoolEdges.set(layout,outlines.map(outline=>siteDistrictRegion(outline).planes));
  }
  return dogPoolEdges.get(layout).map(planes=>planes.map(plane=>
    ({...plane,level:plane.level+radius*Math.hypot(plane.x,plane.z)})));
}

// Fit the dog's visible nose-to-tail envelope beside people and the pool rims.
// The display pose is separate from the encounter model's route samples.
function dogDisplayPose(sim, mesh, dog, target, visitors) {
  const size = dog.style.s || 1, reach = .55*size, radius = .22*size,
    heading = dog.angle, clock = sim.clock+(sim.stepBalance || 0),
    history = dogPoses.get(sim) ?? new Map(), saved = history.get(dog),
    people = visitors.filter(({p,radius:r})=>Math.abs(p[1]-target[1])<.65 &&
      Math.hypot(p[0]-target[0],p[2]-target[2])<4+reach+r),
    poolFloor = dockWalkLevel(buildStorey(sim.m,0)),
    placement = mesh?.motionPlacement, c = Math.cos(placement?.angle ?? 0), s = Math.sin(placement?.angle ?? 0),
    ground = mesh?.crowdGround,
    toWorld = ([x,y,z]) => placement ? [placement.position[0]+c*x-s*z,placement.foundation+y,placement.position[1]+s*x+c*z] : [x,y,z];
  const inAtrium = Math.abs(poolFloor-target[1])<.62 && Math.hypot(target[0],target[2])<sim.m.r+2.8;
  const mode = mesh?.atriumPalette?.pool ?? sim.graph.filterMode,
    pools = inAtrium ? saved?.model === sim.m && saved.mode === mode && saved.pools
      ? saved.pools : dogPoolCollision(sim.m,mode,radius) : null;
  function fits(p, angle) {
    const x = Math.cos(angle)*reach, z = Math.sin(angle)*reach,
      ends = [[p[0]-x,p[2]-z],[p[0]+x,p[2]+z]];
    if (people.some(({ p:q,radius:r })=>bridgeSeatDistance([q[0],q[2]],...ends)<r+radius)) return false;
    const from = [ends[0][0],p[1],ends[0][1]], to = [ends[1][0],p[1],ends[1][1]];
    if (pools?.some(planes=>clipDrawingLine(from,to,planes))) return false;
    if (!ground) return !sim.m.sitePlan?.water || !sitePathOverWater(sim.m.sitePlan,from,to);
    return [...ends,[p[0],p[2]]].every(([u,v])=>{
      const [x,y,z] = toWorld([u,p[1],v]), floor = ground.surface(x,z,y,.19,.21);
      return floor !== null && !ground.blocked(x,z,floor-.14,radius);
    });
  }
  const last = saved && clock-saved.clock < .42 && Math.hypot(...sub(target,saved.p))<2.8 ? saved : null,
    side = last?.side ?? (dog.i%2 ? 1 : -1), forward = [Math.cos(heading),Math.sin(heading)],
    at = (along,across) => [target[0]+along*forward[0]-across*forward[1],target[1],target[2]+along*forward[1]+across*forward[0]],
    options = [{p:target,side}];
  for (const across of [.48,.78,1.10,1.48]) for (const sign of [side,-side])
    for (const along of [0,-.44,.44]) options.push({p:at(along,across*sign),side:sign});
  // Prefer the original route, with continuity on the side already chosen.
  const cost = ({p,side:lane}) => Math.hypot(...sub(target,p))+(last ? .76*Math.hypot(...sub(last.p,p))+(lane!==side ? .19 : 0) : 0);
  options.sort((a,b)=>cost(a)-cost(b));
  const oldFits = last && fits(last.p,last.angle), elapsed = last ? clamp(clock-last.clock,0,.14) : 0;
  let next;
  for (const option of options) {
    if (!fits(option.p,heading)) continue;
    if (!oldFits) {
      next = {...option,angle:heading,run:0};
      break;
    }
    const delta = sub(option.p,last.p), distance = Math.hypot(delta[0],delta[2]),
      fraction = Math.min(1,elapsed*(dog.speed+.35)/Math.max(.001,distance)),
      desired = distance>.05 ? Math.atan2(delta[2],delta[0]) : heading,
      turn = Math.atan2(Math.sin(desired-last.angle),Math.cos(desired-last.angle)),
      angle = last.angle+clamp(turn,-2.8*elapsed,2.8*elapsed), p = drawingMix(last.p,option.p,fraction);
    if (!fits(p,angle)) continue;
    next = {p,angle,side:option.side,run:distance*fraction};
    break;
  }
  if (!next && oldFits) next = { ...last,run:0 };
  if (!next) { history.delete(dog); return null; }
  next.clock = clock;
  next.travel = (last?.travel ?? dog.travel ?? 0)+next.run;
  next.model = sim.m;
  next.mode = mode;
  next.pools = pools;
  history.set(dog,next);
  dogPoses.set(sim,history);
  return next;
}

const FIGURE_CHAMFER = [[-1,-0.56],[-0.56,-1],[0.56,-1],[1,-0.56],
  [1,0.56],[0.56,1],[-0.56,1],[-1,0.56]],
  FIGURE_SQUARE = [[-1,-1],[1,-1],[1,1],[-1,1]];

// Small sections also give the limbs and heads a legible silhouette in the software renderer.
function figureShell(mesh, at, rings, color, section = FIGURE_CHAMFER) {
  const levels = rings.map(([u,y,v,d,w]) => section.map(([f,s]) => at(u+f*d/2,y,v+s*w/2))),
    first = levels[0], last = levels.at(-1);
  for (let i = 1; i < section.length - 1; i++) {
    mesh.tri(first[0],first[i],first[i+1],color);
    mesh.tri(last[0],last[i+1],last[i],color);
  }
  for (let i = 1; i < levels.length; i++) for (let j = 0; j < section.length; j++) {
    const k = (j+1)%section.length;
    mesh.quad(levels[i-1][j],levels[i][j],levels[i][k],levels[i-1][k],color);
  }
}

function figureFrame(x, y, z, angle, scale = 1) {
  const c = Math.cos(angle)*scale, s = Math.sin(angle)*scale;
  return (u,h,v) => [x+c*u-s*v,y+h*scale,z+s*u+c*v];
}

function figureVolume(mesh, at, [u,y,v], [d,h,w], color) {
  figureShell(mesh,at,[[u,y-h/2,v,d*0.72,w*0.74],[u,y+h*0.30,v,d,w],
    [u,y+h/2,v,d*0.70,w*0.70]],color);
}

function figureLimb(mesh, at, a, b, top, tip, paint, section = FIGURE_SQUARE) {
  const up = unit(sub(b,a)), across = unit(cross(up,Math.abs(up[2]) > 0.95 ? [1,0,0] : [0,0,1])),
    side = cross(across,up), end = Math.hypot(...sub(b,a));
  if (end < 0.001) return;
  const ring = (u,y,v) => at(...a.map((p,i) => p+across[i]*u+up[i]*y+side[i]*v));
  const inset = Math.min(0.026,end*0.16);
  figureShell(mesh,ring,[[0,-inset,0,top,top],[0,end+inset,0,tip,tip]],paint,section);
}

function figureHead(mesh, at, [u,y,v], size, appearance) {
  const skin = rgb(appearance.skin || '#d9b28b'), hair = rgb(appearance.hair || '#50443d'),
    ink = rgb('#3a322d'), kind = appearance.hairStyle ?? 'short',
    block = (f,h,s,d,t,w,color) => figureShell(mesh,at,[
      [u+size*f,y+size*(h-t/2),v+size*s,d*size,w*size],
      [u+size*f,y+size*(h+t/2),v+size*s,d*size,w*size]],color,FIGURE_SQUARE);
  figureShell(mesh,at,[[-0.018,-0.50,0.62,0.58],[0.015,-0.24,0.83,0.88],
    [0,0.30,0.91,0.86],[-0.05,0.50,0.62,0.68]].map(([x,h,d,w])=>[u+x*size,y+h*size,v,d*size,w*size]),skin,
    appearance.detail === 'far' ? FIGURE_SQUARE : FIGURE_CHAMFER);
  const near = appearance.detail === 'near';
  for (const side of [-1,1]) {
    if (appearance.detail === 'far') break;
    block(-0.06,-0.07,side*0.43,0.18,0.24,0.13,skin);
    if (near && !appearance.lenses) {
      block(.457,.064,side*.173,.019,.027,.115,rgb('#e1d6c9'));
      block(.470,.064,side*.169,.018,.029,.044,ink);
      block(.450,.125,side*.173,.020,.019,.119,hair.map(c=>c*.78));
    } else block(0.439,0.060,side*0.17,0.024,0.031,appearance.lenses ? 0.19 : 0.075,ink);
  }
  if (appearance.detail !== 'far') block(0.43,-0.09,0,0.16,0.15,0.115,skin.map(c=>c*0.93));
  if (near) block(.432,-.228,0,.022,.019,.145,skin.map((c,i)=>c*(i===0 ? .87 : .69)));
  if (kind === 'bald') return;
  const crown = kind === 'curly' ? 0.72 : kind === 'cropped' ? 0.53 : 0.60;
  figureShell(mesh,at,[
    [u-size*0.08,y+size*(kind === 'cropped' ? 0.35 : 0.27),v,size*0.92,size*0.94],
    [u-size*0.12,y+size*crown,v,size*0.63,size*0.72]],hair);
  if (kind === 'long' || kind === 'tied') {
    figureVolume(mesh,at,[u-size*0.33,y-size*(kind === 'long' ? 0.42 : 0.29),v],
      [size*0.43,size*(kind === 'long' ? 1.7 : 1.25),size*(kind === 'long' ? 0.91 : 0.42)],hair);
  } else if (kind === 'curly') {
    block(-0.21,0.54,-0.25,0.34,0.27,0.35,hair.map(c=>c*0.92));
    block(0.03,0.56,0.18,0.39,0.29,0.39,hair);
  }
}

const SWING_KNIT_STRIPES = ['#315b71', '#b55267', '#e0ac55', '#476d60', '#a176a1', '#e0c69d'];
const SWING_KNIT_HAIR = '#1d1514';
const SWING_HALTER_DRESS = '#242128';
const SWING_KNIT_HEAD_SECTION = [[1,-.61],[1,.61],[.76,.87],[.30,1],[-.32,.97],[-.82,.72],[-1,.31],
  [-1,-.31],[-.82,-.72],[-.32,-.97],[.30,-1],[.76,-.87]];
const SWING_BLONDE_LOCKS = [
  [-0.070, 1.182, -0.073, 0.53, '#a97a45'],
  [-0.105, 1.217, -0.036, 0.55, '#d9ad66'],
  [-0.116, 1.236, 0.008, 0.59, '#e9c683'],
  [-0.101, 1.218, 0.053, 0.55, '#f0cd8f'],
  [-0.070, 1.181, 0.090, 0.50, '#bc884d']
];

function swingHairBend(index, wind, clock) {
  return wind * (1.08 + 0.15 * Math.sin(clock * 7.1 - index * 1.3));
}

function drawSwingHairLock(mesh, at, lock, bend = 0) {
  const [u,y,v,length,color] = lock, c = Math.cos(bend), s = Math.sin(bend),
    fromRoot = (x,h,z) => at(u + x*c + h*s, y - x*s + h*c, v + z),
    sweep = v >= 0 ? 1 : -1;
  figureShell(mesh,fromRoot,[
    [0,0,0,0.046,0.054], [-0.028,-length*0.24,sweep*0.016,0.056,0.068],
    [-0.048,-length*0.50,sweep*0.040,0.049,0.060], [-0.034,-length*0.75,sweep*0.061,0.030,0.045],
    [-0.069,-length,sweep*0.043,0.008,0.013]
  ],rgb(color));
}

function drawSwingHalterDress(mesh, at, torso, skin) {
  const cloth = rgb(SWING_HALTER_DRESS),
    clad = t => {
      const [x,y,z,depth,width] = torso(t);
      return [x,y,z,depth+.021,width+.025];
    };
  figureShell(mesh,at,[...Array.from({ length:9 },(_,i)=>torso(.50+i*.0625)),
    [-.047,.887,0,.124,.144]],skin);

  const waist = .42, neckline = [.55,.62,.62,.86,.86,.62,.62,.55],
    edge = (t,i) => {
      const [x,y,z,depth,width] = clad(t), [u,v] = FIGURE_CHAMFER[i];
      return at(x+u*depth/2,y,z+v*width/2);
    };
  figureShell(mesh,at,[clad(0),clad(.23),clad(waist)],cloth);
  // The high front of the bodice drops under the arms and across the back.
  for (let i=0; i<neckline.length; i++) {
    const j = (i+1)%neckline.length;
    mesh.quad(edge(waist,i),edge(neckline[i],i),edge(neckline[j],j),edge(waist,j),cloth);
  }
  for (const side of [-1,1])
    figureLimb(mesh,at,[.097,.752,side*.099],[.009,.946,side*.040],.034,.025,cloth);
  figureShell(mesh,at,[[-.049,.931,0,.128,.129],[-.048,.959,0,.124,.122]],cloth);

  // Drape the skirt outward across the seated thighs, with both knees free.
  figureShell(mesh,(down,along,across)=>at(along,-down,across),[
    [-.248,-.108,0,.159,.341],[-.265,.032,0,.199,.414],[-.244,.158,0,.177,.436],
    [-.215,.296,0,.161,.409]
  ],cloth);
}

function swingKnitExpression(elapsed, rideTime = 0, presented = false) {
  const ease = (time, from, to) => {
    const t = clamp((time-from)/(to-from),0,1);
    return t*t*t*(t*(t*6-15)+10);
  };
  const pulse = (time, start, peak, release, end) => ease(time,start,peak)*(1-ease(time,release,end)),
    ascent = rideTime - SWING_CYCLE.boarding,
    descent = ascent - SWING_CYCLE.ascent - SWING_CYCLE.cruise,
    naturalBrace = 1-(1-pulse(ascent,4.12,5.12,5.64,6.90))*(1-pulse(descent,-.38,.53,1.12,2.15)),
    phase = mod(elapsed,20.1),
    firstBrace = pulse(phase,2.16,3.17,4.60,6.29),
    brace = presented ? firstBrace : naturalBrace,
    naturalGlance = pulse(elapsed,.25,1.28,1.70,2.85)+pulse(elapsed,31.95,33.00,33.42,34.35)
      +pulse(elapsed,76.00,77.02,77.45,78.35),
    eyeContact = (1-ease(phase,2.02,3.50))*ease(elapsed,.19,1.42)+ease(phase,16.95,18.50),
    glance = presented ? eyeContact : naturalGlance*(1-brace*.65),
    smile = presented ? Math.max(elapsed >= 20.1 ? 1-ease(phase,.42,1.70) : 0,ease(phase,17.55,18.84)) : .35*glance,
    blink = pulse(mod(elapsed,5.7),2.12,2.20,2.22,2.34)*(1-brace);
  return { yaw: -.12 + 1.18*glance + .035*Math.sin(elapsed*.43)*(1-glance),
    pitch: .035*Math.sin(elapsed*.72) + .037*glance - .17*brace, glance, smile, blink, brace };
}

function drawSwingKnitHead(mesh, at, y, skin, expression, wind, clock) {
  const { yaw, pitch, glance, smile, blink, brace } = expression,
    c = Math.cos(yaw), s = Math.sin(yaw), up = Math.cos(pitch), tilt = Math.sin(pitch),
    pivot = .075, hair = rgb(SWING_KNIT_HAIR),
    head = (x,h,z) => {
      const along = x*up-(h+pivot)*tilt;
      return at(-.05+.024*brace+c*along-s*z,y-pivot+x*tilt+(h+pivot)*up,s*along+c*z);
    };
  figureShell(mesh,head,[[-.012,-.115,0,.116,.100],[.004,-.080,0,.157,.153],[0,-.039,0,.195,.194],
    [0,.040,0,.197,.200],[-.010,.086,0,.184,.191],[-.023,.114,0,.139,.156]],skin,SWING_KNIT_HEAD_SECTION);
  figureShell(mesh,head,[[.082,-.034,0,.028,.032],[.092,-.020,0,.058,.031],
    [.092,.003,0,.032,.024],[.087,.036,0,.020,.019]],skin,FIGURE_CHAMFER);
  const white = rgb('#c7afa1'), iris = rgb('#4c3731'), lid = rgb('#886353'), brow = rgb('#453536'),
    opening = .006*(1-.95*blink)*(1+.68*brace), eyeY = .023,
    curvature = [[-1,.02],[-.66,.69],[0,1],[.66,.63],[1,.02]];
  for (const side of [-1,1]) {
    const centre = side*.034,
      eye = (f,height,depth) => head(depth,eyeY + height + f*side*.001,centre+f*.019);
    for (let i = 1; i < curvature.length; i++) {
      const [a,h] = curvature[i-1], [b,k] = curvature[i];
      mesh.quad(eye(a,-.48*h*opening,.101),eye(a,h*opening,.101),
        eye(b,k*opening,.101),eye(b,-.48*k*opening,.101),white);
      mesh.quad(eye(a,h*opening,.102),eye(a,h*opening+.0007,.102),
        eye(b,k*opening+.0007,.102),eye(b,k*opening,.102),lid);
    }
    const pupil = .225*glance*(1-.85*brace), irisShape = [[-.25,.48,0],[0,.94,-.4],[.25,.48,0]];
    for (let i = 1; i < irisShape.length; i++) {
      const [a,h,l] = irisShape[i-1], [b,k,m] = irisShape[i];
      mesh.quad(eye(a+pupil,l*opening,.1025),eye(a+pupil,h*opening,.1025),
        eye(b+pupil,k*opening,.1025),eye(b+pupil,m*opening,.1025),iris);
    }
    const browEnd = centre+side*.020, browStart = centre-side*.018, arch = centre+side*.005;
    mesh.quad(head(.101,.046+.009*brace,browStart),head(.101,.050+.009*brace,browStart),
      head(.101,.054+.003*brace,arch),head(.101,.050+.003*brace,arch),brow);
    mesh.quad(head(.101,.050,arch),head(.101,.054,arch),head(.101,.048,browEnd),head(.101,.045,browEnd),brow);
  }
  const lip = rgb('#8c514b'), mouth = rgb('#4a2324'), mouthTop = -.065, mouthBottom = -.066-.010*brace,
    cornerY = -.064 + (.004*glance + .007*smile)*(1-brace) - .002*brace;
  mesh.quad(head(.096,cornerY,-.030),head(.098,mouthTop,0),
    head(.096,cornerY,.030),head(.098,mouthBottom,0),mouth);
  for (const side of [-1,1]) {
    const corner = side*.030;
    mesh.quad(head(.096,cornerY,corner),head(.099,mouthTop,0),
      head(.099,mouthTop+.0016,0),head(.096,cornerY+.001,corner),lip);
    mesh.quad(head(.096,cornerY,corner),head(.099,mouthBottom,0),
      head(.099,mouthBottom-.002,0),head(.096,cornerY-.001,corner),lip);
  }
  figureShell(mesh,head,[[-.017,.065,0,.191,.213],[-.028,.114,0,.185,.200],[-.031,.141,0,.137,.157]],hair);
  const looseHair = (x,h,z) => {
    const attached = head(x,h,z), hanging = at(-.05+x,y+h,z), grip = clamp(1 + h/.42,0,1);
    return attached.map((value,i)=>value*grip + hanging[i]*(1-grip));
  };
  for (const side of [-1,1]) {
    drawSwingHairLock(mesh,looseHair,[-.070,.090,side*.073,.61,SWING_KNIT_HAIR],.57*swingHairBend(side,wind,clock));
    drawSwingHairLock(mesh,looseHair,[-.049,.050,side*.101,.57,'#2b1b17'],.57*swingHairBend(side+2,wind,clock));
  }
}

function drawSwingCompanion(mesh, at, blonde, outfit = '', elapsed = 0, wind = 0, clock = 0, rideTime = 0, presented = false) {
  const skin = rgb(blonde ? '#dfad88' : '#ad765e'),
    boot = rgb('#37353c'), cloth = rgb('#47636f'), denim = rgb('#434d5e'),
    expression = blonde ? null : swingKnitExpression(elapsed,rideTime,presented), brace = expression?.brace ?? 0,
    shoulder = blonde ? 0.85 : 1.01 + .022*brace, headY = blonde ? 1.13 : 1.19 - .014*brace,
    halter = blonde && outfit === 'halter';
  const torso = t => [0.022 - (0.075 - .027*brace)*t, 0.26+(shoulder-0.26)*t, 0,
    0.22+0.072*Math.sin(Math.PI*t), 0.32+0.080*Math.sin(Math.PI*0.73*t)];
  if (halter) drawSwingHalterDress(mesh,at,torso,skin);
  else if (blonde) {
    figureShell(mesh,at,[torso(0),torso(0.54),torso(1)],cloth);
  } else {
    for (let i = 0; i < SWING_KNIT_STRIPES.length; i++) {
      const t = i / SWING_KNIT_STRIPES.length, d = 1 / SWING_KNIT_STRIPES.length,
        paint = rgb(SWING_KNIT_STRIPES[i]), base = torso(t), top = torso(t+d);
      figureShell(mesh,at,[base,torso(t+d*0.83)],paint);
      figureShell(mesh,at,[torso(t+d*0.83),top],paint.map(c=>c*0.78));
      // Short raised stitches on the chest give each stripe a ribbed knit edge.
      for (const v of [-0.084,-0.056,-0.028,0,0.028,0.056,0.084]) {
        const [u,h,,depth] = torso(t+d*0.46), x = u + depth*0.5 + 0.002;
        mesh.quad(at(x,h-0.008,v-0.012),at(x,h+0.014,v-0.003),
          at(x,h+0.017,v+0.003),at(x,h-0.005,v-0.007),paint.map(c=>Math.min(1,c*1.22)));
      }
    }
    figureShell(mesh,at,[[0.068,0.224,0,0.274,0.44],[0.034,0.295,0,0.225,0.36]],rgb(SWING_KNIT_STRIPES[0]));
    figureShell(mesh,at,[[0.077,0.213,0,0.263,0.42],[0.068,0.236,0,0.274,0.44]],rgb(SWING_KNIT_STRIPES.at(-1)));
  }
  figureLimb(mesh,at,[-0.045+.024*brace,shoulder-0.019,0],[-0.047+.024*brace,headY-0.080,0],0.105,0.087,skin,FIGURE_CHAMFER);
  if (blonde) figureHead(mesh,at,[-.050,headY,0],.24,{skin:'#dfad88',hair:'#d6a560',hairStyle:'flowing'});
  else drawSwingKnitHead(mesh,at,headY,skin,expression,wind,clock);
  for (const side of [-1,1]) {
    const v = side*0.122,
      elbow = blonde ? [0.075,.49,side*.214] : [.060+.026*brace,.543+.017*brace,side*(.222-.025*brace)],
      wrist = blonde ? [.335,.505,side*.175] : [.274,.528,side*.149],
      hand = blonde ? wrist : [.326,.512,side*.149],
      sleeve = halter ? skin : blonde ? cloth : rgb(SWING_KNIT_STRIPES[side < 0 ? 4 : 3]),
      forearm = halter ? skin : blonde ? cloth : rgb(SWING_KNIT_STRIPES[2]),
      legs = blonde && !halter ? denim : skin;
    figureLimb(mesh,at,[-0.038+.027*brace,shoulder-0.04,side*0.177],elbow,0.106,0.083,sleeve);
    figureLimb(mesh,at,elbow,wrist,0.078,0.054,forearm);
    figureVolume(mesh,at,hand,[0.081,0.048,0.058],skin);
    figureLimb(mesh,at,[0.01,0.28,v],[0.387,0.196,v],0.145,0.114,legs);
    figureLimb(mesh,at,[0.385,0.20,v],[0.440,-0.193,v],0.109,0.073,legs);
    figureVolume(mesh,at,[0.500,-0.212,v],[0.212,0.093,0.105],boot);
  }
}

// The planted foot travels backward in local coordinates at the same rate the body advances.
function figureStep(travel, h, side) {
  if (travel == null) return [0,0,0];
  const cycle = h*0.70, phase = mod(travel/cycle+(side>0 ? 0.5 : 0),1), stance = 0.62,
    reach = cycle*stance/2, swing = clamp((phase-stance)/(1-stance),0,1),
    lift = Math.sin(Math.PI*swing),
    foot = phase < stance ? reach-cycle*phase : reach*(2*swing*swing*(3-2*swing)-1);
  return [foot,h*0.065*lift,Math.cos(TAU*phase)];
}

function figureKnee(hip, ankle, h) {
  const dx = ankle[0]-hip[0], dy = ankle[1]-hip[1], length = Math.hypot(dx,dy),
    thigh = h*0.254, shin = h*0.248,
    along = (thigh*thigh-shin*shin+length*length)/(2*length),
    bend = Math.sqrt(Math.max(0,thigh*thigh-along*along));
  return [hip[0]+(dx*along-dy*bend)/length,hip[1]+(dy*along+dx*bend)/length,ankle[2]];
}

const CASUAL_WALK_POINT = Object.fromEntries(EXPLORER_CASUAL_WALK.points.map((name,index) => [name,index*3]));

function capturedVisitorWalk(travel, height, width) {
  const { distance, frames, soles, height:referenceHeight } = EXPLORER_CASUAL_WALK,
    scale = height/referenceHeight, stride = distance.at(-1), along = mod(travel/scale,stride);
  let a = 0, b = distance.length-1;
  while (b-a > 1) {
    const middle = (a+b)>>1;
    if (distance[middle] <= along) a = middle;
    else b = middle;
  }
  const blend = (along-distance[a])/Math.max(.000001,distance[b]-distance[a]),
    lerp = i => frames[a][i]+(frames[b][i]-frames[a][i])*blend,
    vector = name => {
      const i = CASUAL_WALK_POINT[name];
      return [lerp(i),lerp(i+1),lerp(i+2)];
    };
  return { vector,
    point: name => {
      const [x,y,z] = vector(name);
      return [x*scale,y*scale,z*scale*width/.60];
    },
    sole: side => scale*(soles[a][side]+(soles[b][side]-soles[a][side])*blend)
  };
}

function visitorJointFrame(at, centre, forward, up) {
  const right = unit(cross(forward,up)), upright = unit(cross(right,forward));
  return (u,y,v) => at(...centre.map((p,i)=>p+forward[i]*u+upright[i]*y+right[i]*v));
}

function drawCapturedShoe(mesh, at, walk, suffix, side, ankle, h, width, leather) {
  const forward = unit(walk.vector('shoeForward'+suffix)), up = walk.vector('shoeUp'+suffix),
    fit = visitorJointFrame((...p)=>p,ankle,forward,up),
    length = h*.151, sole = [[.018*h,-.045*h,0,length,width*.25]],
    bottom = Math.min(...FIGURE_CHAMFER.map(([u,v]) => fit(sole[0][0]+u*length/2,sole[0][1],v*width*.125)[1])),
    clearance = walk.sole(side)-bottom,
    shoe = (u,y,v)=>{ const [x,h,z] = fit(u,y,v); return at(x,h+clearance,z); };
  figureShell(mesh,shoe,[...sole,[.018*h,-.032*h,0,length,width*.25]],rgb('#6f6a60'));
  figureShell(mesh,shoe,[[.018*h,-.032*h,0,length,width*.25],[-.004*h,.004*h,0,length*.72,width*.22]],leather);
}

function lowPolyPerson(mesh, x, y, z, angle, opt = {}) {
  const h = opt.h || 1.68, w = opt.w || 0.56, travel = opt.travel,
    at = figureFrame(x,y,z,angle), wool = Boolean(opt.winter), jacket = wool || opt.jacket,
    coat = rgb(opt.cloth || '#7e97b8').map(c=>c*(wool ? .67 : 1)), skin = rgb(opt.skin || '#d9b28b'),
    pants = rgb(opt.dark || '#474e53'), shoes = rgb('#34383b'), seam = coat.map(c=>c*0.78),
    walk = travel != null && !opt.aid ? capturedVisitorWalk(travel,h,w) : null,
    hipY = h*(travel == null ? 0.539 : 0.507+0.019*Math.cos(2*TAU*(travel/(h*0.70)-0.31))),
    pelvis = walk?.point('pelvis') ?? [0,hipY,0], chest = walk?.point('spine_03') ?? [0,hipY+h*.203,0],
    neck = walk?.point('neck_01') ?? [.012,chest[1]+h*.087,0], width = w*.68, depth = h*(wool ? .158 : .142),
    near = opt.detail === 'near', far = opt.detail === 'far', bodySection = far ? FIGURE_SQUARE : FIGURE_CHAMFER,
    limbSection = near ? FIGURE_CHAMFER : FIGURE_SQUARE;
  const shell = (point,offset,d,w) => [point[0],point[1]+offset,point[2],d,w];
  figureShell(mesh,at,[shell(pelvis,-h*.055,depth*.91,width*.78),shell(pelvis,h*.033,depth*.95,width*.79)],pants,FIGURE_SQUARE);
  figureShell(mesh,at,[shell(pelvis,h*(wool ? -.038 : .025),depth,width*.79),shell(chest,0,depth*1.04,width),
    shell(neck,0,depth*.76,width*.88)],coat,bodySection);
  figureShell(mesh,at,[shell(neck,-h*.022,h*.12,h*.125),shell(neck,h*.022,h*.079,h*.085)],jacket ? seam : skin,FIGURE_SQUARE);
  if (walk) {
    const head = walk.point('head'), forward = unit(walk.vector('headForward')), up = walk.vector('headUp'),
      centre = head.map((p,i)=>p+h*(up[i]*.050+forward[i]*.014));
    figureHead(mesh,visitorJointFrame(at,centre,forward,up),[0,0,0],h*.134,opt);
  } else figureHead(mesh,at,[.025,neck[1]+h*.093,0],h*.134,opt);
  if (jacket && !far) figureLimb(mesh,at,[pelvis[0]+depth*.477,pelvis[1]+h*.04,pelvis[2]],
    [chest[0]+depth*.45,chest[1]+h*.024,chest[2]],.015,.014,seam);
  for (const side of [-1,1]) {
    const suffix = side < 0 ? '_l' : '_r', [step,lift,swing] = walk ? [0,0,0] : figureStep(travel,h,side), v = side*width*.235,
      hip = walk?.point('thigh'+suffix) ?? [0,hipY,v], ankle = walk?.point('foot'+suffix) ?? [step,h*.045+lift,v],
      knee = walk?.point('calf'+suffix) ?? figureKnee(hip,ankle,h),
      foot = at(step+h*0.040,lift,v), sole = h*0.022;
    figureLimb(mesh,at,hip,knee,width*.39,width*.30,pants,limbSection);
    figureLimb(mesh,at,knee,ankle,width*.30,width*.23,pants,limbSection);
    if (walk && !far) drawCapturedShoe(mesh,at,walk,suffix,side<0 ? 0 : 1,ankle,h,width,shoes);
    else if (walk) mesh.box(...at(ankle[0]+h*.038,walk.sole(side<0 ? 0 : 1),ankle[2]),width*.26,sole+h*.021,h*.144,angle,shoes);
    else {
      mesh.box(...foot,width*.26,sole+h*.021,h*.144,angle,shoes);
      mesh.box(...foot,width*.27,sole*.62,h*.147,angle,rgb('#6f6a60'));
    }
    const shoulder = walk?.point('upperarm'+suffix) ?? [.006,neck[1]-h*.034,side*width*.51],
      aid = side < 0 ? opt.aid : null,
      arm = aid ? -0.12*swing : -0.32*swing,
      elbow = walk?.point('lowerarm'+suffix) ?? [Math.sin(arm)*h*.158,shoulder[1]-Math.cos(arm)*h*.158,side*width*.57],
      bend = arm+(aid ? 0.75 : 0.28),
      hand = walk?.point('hand'+suffix) ?? [elbow[0]+Math.sin(bend)*h*.14,elbow[1]-Math.cos(bend)*h*.14,side*width*.55],
      palm = walk?.point('middle_01'+suffix) ?? [hand[0]+.01,hand[1]-h*.04,hand[2]];
    figureLimb(mesh,at,shoulder,elbow,width*.25,width*.20,coat,limbSection);
    figureLimb(mesh,at,elbow,hand,width*.20,width*.145,jacket ? coat : skin,limbSection);
    figureLimb(mesh,at,hand,palm,width*.14,width*.12,skin,limbSection);
    if (near) figureLimb(mesh,at,palm,palm.map((v,i)=>v+(v-hand[i])*.73),width*.115,width*.085,skin,limbSection);
    if (aid) {
      const ground = [hand[0]+0.13,0.012,side*width*0.73],
        top = aid === 'crutch' ? [hand[0]-0.10,shoulder[1]-0.06,hand[2]] : hand,
        shaft = rgb(aid === 'crutch' ? '#91a4a6' : '#664937');
      figureLimb(mesh,at,ground,top,0.027,0.029,shaft);
      figureLimb(mesh,at,[hand[0]-0.05,hand[1],hand[2]],[hand[0]+0.06,hand[1],hand[2]],0.030,0.028,shoes);
    }
  }
}

function lowPolyWheelchair(mesh, x, y, z, a, opt = {}) {
  const { box,quad,tri } = mesh;
  const w = opt.w || 0.7,
    skin = rgb(opt.skin || '#d6ad86'),
    cloth = rgb(opt.cloth || '#8b79b9'),
    frame = rgb('#70757e'),
    wheel = rgb('#50545a'),
    trouser = rgb('#555b60');
  const T = [-Math.sin(a), 0, Math.cos(a)],
    D = [Math.cos(a), 0, Math.sin(a)];
  function at(t, h, d, W, H, L, col) {
    box(x + t * T[0] + d * D[0], y + h, z + t * T[2] + d * D[2], W, H, L, a, col, true);
  }
  function wheelMesh(t, d, r) {
    const pts = (th, off) => [
      x + (t + off) * T[0] + (d + r * Math.cos(th)) * D[0],
      y + r + r * Math.sin(th),
      z + (t + off) * T[2] + (d + r * Math.cos(th)) * D[2]
    ];
    for (let j = 0; j < 12; j++) {
      const u = (j * TAU) / 12,
        v = ((j + 1) * TAU) / 12;
      quad(pts(u, -0.035), pts(v, -0.035), pts(v, 0.035), pts(u, 0.035), wheel);
      for (const sign of [-1, 1]) {
        const q = t + sign * 0.035;
        const c = [x + q * T[0] + d * D[0], y + r, z + q * T[2] + d * D[2]],
          u0 = pts(u, sign * 0.035),
          v0 = pts(v, sign * 0.035);
        if (sign < 0) tri(c, v0, u0, frame);
        else tri(c, u0, v0, frame);
      }
    }
  }
  for (const sign of [-1, 1]) {
    wheelMesh(sign * w * 0.46, -0.12, 0.3);
    wheelMesh(sign * w * 0.36, 0.32, 0.1);
  }
  at(0, 0.43, 0, w * 0.76, 0.08, 0.58, frame);
  at(0, 0.49, -0.25, w * 0.7, 0.48, 0.09, frame);
  at(0, 0.52, 0.11, w * 0.52, 0.16, 0.48, trouser);
  at(0, 0.14, 0.33, w * 0.5, 0.38, 0.17, trouser);
  at(0, 0.67, -0.06, w * 0.54, 0.39, 0.27, cloth);
  for (const sign of [-1, 1]) at(sign * w * 0.39, 0.58, -0.02, 0.09, 0.25, 0.12, cloth);
  figureHead(mesh,figureFrame(x,y,z,a),[-0.04,1.18,0],0.225,opt);
}
function lowPolyDog(mesh, x, y, z, a, opt = {}) {
  const { box } = mesh, frame = figureFrame(x,y,z,a,opt.s || 1);
  const scale = opt.s || 1, fur = rgb(opt.col || '#ad8a66'), dark = rgb('#5f5044'),
    chest = rgb('#c6ab87'), nose = rgb('#392f2d'), c = Math.cos(a), s = Math.sin(a),
    stride = opt.stride ?? 0;
  const at = (along,side,level,width,height,length,paint,yaw=a) =>
    box(x+(c*along-s*side)*scale,y+level*scale,z+(s*along+c*side)*scale,
      width*scale,height*scale,length*scale,yaw,paint,true);
  at(-0.07,0,0.36,0.24,0.23,0.59,fur);
  at(0.17,0,0.29,0.275,0.30,0.24,fur);
  at(-0.30,0,0.35,0.27,0.21,0.25,fur);
  at(0.31,0,0.43,0.18,0.22,0.23,chest);
  at(0.45,0,0.52,0.20,0.181,0.23,fur);
  at(0.59,0,0.51,0.135,0.11,0.19,chest);
  at(0.676,0,0.546,0.102,0.063,0.040,nose);
  for (const side of [-1,1]) {
    at(0.41,side*0.091,0.53,0.067,0.16,0.12,dark,a+side*0.19);
    at(0.505,side*0.103,0.617,0.013,0.022,0.024,nose);
    for (const front of [-1,1]) {
      const leg = front === 1 ? 0.20 : -0.29, step = stride*side*front,
        hip = [leg,0.40,side*0.102],
        joint = [leg+0.02+step*0.42,0.20,side*0.11],
        lift = Math.max(0,step)*0.44, paw = [leg+step,0.041+lift,side*0.117];
      figureLimb(mesh,frame,hip,joint,0.093,0.073,fur);
      figureLimb(mesh,frame,joint,paw,0.062,0.042,chest);
      at(paw[0]+0.023,paw[2],lift,0.065,0.046,0.102,dark);
    }
  }
  for (let i=0;i<4;i++) at(-0.41-i*0.069,stride*i*0.25,0.45+i*0.033,
    0.089-i*0.013,0.084-i*0.014,0.11,fur,a+stride*2.5);
}

function lowPolyBird(mesh, x, y, z, a, opt = {}) {
  const frame=figureFrame(x,y,z,a,opt.s || 1), direction=opt.direction,
    pitch=opt.flight!=null && direction
      ? clamp(Math.atan2(direction[1],Math.hypot(direction[0],direction[2])),-.48,.56) : 0,
    c=Math.cos(pitch), s=Math.sin(pitch),
    at=(u,h,v)=>frame(c*u-s*h,s*u+c*h,v), magpie = opt.magpie !== false,
    black = rgb('#263038'), white = rgb('#dfdcd2'),
    back = magpie ? rgb('#3b535e') : rgb(opt.col || '#858679');
  figureVolume(mesh,at,[-0.012,0.133,0],[0.28,0.151,0.13],back);
  figureVolume(mesh,at,[0.033,0.116,0],[0.23,0.106,0.143],white);
  figureVolume(mesh,at,[0.127,0.211,0],[0.104,0.102,0.081],magpie ? black : back);
  figureLimb(mesh,at,[0.156,0.205,0],[0.239,0.194,0],0.047,0.007,black);
  figureLimb(mesh,at,[-0.093,0.145,0],[-(magpie ? 0.35 : 0.24),0.111,0],0.068,0.026,magpie ? black : back);
  for (const side of [-1,1]) {
    const fly = opt.flight != null, hinge = [0.04,0.144,0.051*side],
      flap = fly ? Math.sin(opt.flight)*0.78 : 0,
      wing = (u,h,v) => at(hinge[0]+u,hinge[1]+h+v*Math.sin(flap),hinge[2]+side*v*Math.cos(flap));
    const span = fly ? 0.23 : 0.048;
    figureShell(mesh,wing,[[-0.077,-0.019,span*0.41,0.16,span],
      [-0.064,0.025,span*0.36,0.185,span*0.84]],back,FIGURE_SQUARE);
    if (fly) {
      mesh.quad(wing(-0.12,0.007,span*0.43),wing(0.012,0.006,span*0.73),
        wing(-0.073,0.003,span*1.7),wing(-0.19,0.002,span*1.31),white);
      mesh.tri(wing(-0.073,0.003,span*1.7),wing(-0.19,0.002,span*1.31),
        wing(-0.19,0,span*1.97),black);
    } else {
      figureLimb(mesh,at,[0.011,0.086,side*0.033],[0.030,0.015,side*0.033],0.012,0.009,black);
      figureLimb(mesh,at,[0.015,0.012,side*0.033],[0.061,0.012,side*0.045],0.012,0.010,black);
    }
  }
}

function drawSmallMammal(mesh, x, y, z, a, opt, hare) {
  const scale = opt.s || 1, up = opt.surfaceNormal, forward = opt.direction ?? [0,1,0],
    sideAxis = up && unit(cross(forward,up)), origin = [x,y,z],
    at = sideAxis ? (u,h,v) => origin.map((n,i)=>n+scale*(u*forward[i]+h*up[i]+v*sideAxis[i])) : figureFrame(x,y,z,a,scale),
    fur = rgb(opt.col || (hare ? '#aa9178' : '#997450')),
    light = rgb(hare ? '#d8c8b6' : '#c5a481'), dark = rgb('#423833'),
    moving = opt.travel != null, wave = moving ? Math.sin(opt.travel*(hare ? 10 : 15)) : 0,
    lift = Math.max(0,wave)*(hare ? 0.098 : 0.055),
    body = (u,h,v,dimensions,paint) => figureVolume(mesh,at,[u,h+lift,v],dimensions,paint);
  body(-0.075,0.174,0,[hare ? 0.34 : 0.27,0.218,0.177],fur);
  body(0.098,0.209,0,[0.165,0.159,0.132],light);
  body(0.145,0.273,0,[0.16,0.135,0.121],fur);
  body(0.211,0.242,0,[0.086,0.077,0.081],light);
  body(0.256,0.250,0,[0.032,0.034,0.044],dark);
  if (hare) body(-0.262,0.169,0,[0.109,0.086,0.104],light);
  else {
    body(-0.245,0.303,wave*0.037,[0.16,0.35,0.143],fur);
    body(-0.169,0.449,wave*0.025,[0.178,0.142,0.141],fur);
    body(-0.108,0.473,wave*0.012,[0.124,0.093,0.112],light);
  }
  for (const side of [-1,1]) {
    const ear = [0.107,0.32+lift,side*0.044], tip = [hare ? 0.035 : 0.104,(hare ? 0.53 : 0.385)+lift,side*0.061];
    figureLimb(mesh,at,ear,tip,hare ? 0.057 : 0.041,hare ? 0.026 : 0.013,fur);
    figureLimb(mesh,at,[ear[0]+0.029,ear[1]+0.019,ear[2]],
      [tip[0]+0.013,tip[1]-0.012,tip[2]],0.022,0.01,light);
    body(0.170,0.281,side*0.058,[0.027,0.027,0.019],dark);
    body(-0.117,0.117,side*0.077,[0.205,0.146,0.097],fur);
    const front = [0.131-wave*0.072,0.023+lift*0.52,side*0.056];
    figureLimb(mesh,at,[0.115,0.155+lift,front[2]],front,0.048,0.031,light);
    figureVolume(mesh,at,front,[0.088,0.040,0.044],light);
    figureVolume(mesh,at,[-0.094+wave*0.116,0.028+lift*0.55,side*0.083],
      [hare ? 0.161 : 0.107,0.047,0.064],fur);
  }
}

function lowPolyRabbit(mesh, x, y, z, a, opt = {}) {
  drawSmallMammal(mesh,x,y,z,a,opt,true);
}
function lowPolySquirrel(mesh, x, y, z, a, opt = {}) {
  drawSmallMammal(mesh,x,y,z,a,{...opt,s:(opt.s ?? 1)*0.60},false);
}
