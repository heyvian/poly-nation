'use strict';

// Render the current occupants as separate dynamic geometry so animation does not rebuild the architecture.
// People, mobility aids, and animals make the building legible as shared habitat and public space.
function makePopulationMesh(cut = Infinity, roofVisible = true, districtExtent, expose = false, reservedSwingSeats, view) {
  const b = meshBuilder();
  if (expose) b.exposure = exposurePeopleMesh();
  if (!occupancy) return b;
  const g = occupancy.graph, swing = renderedSwingPose(occupancy.m.feature.ride, view), placement = view?.motionPlacement,
    eye = view?.exploreObserver, c = Math.cos(placement?.angle ?? 0), s = Math.sin(placement?.angle ?? 0),
    visitors = [];
  if (view?.crowdFeet) {
    const [x,y,z] = view.crowdFeet, u = x-(placement?.position[0] ?? 0), v = z-(placement?.position[1] ?? 0);
    visitors.push({p:[c*u+s*v,y-(placement?.foundation ?? 0),-s*u+c*v],radius:.35});
  }
  for (const a of [...occupancy.people, ...occupancy.animals]) {
    const wildlife = a.atriumWildlife, wildlifeTarget = wildlife?.path?.[wildlife.step],
      wildlifePosition = wildlifeTarget && drawingMix(a.p,wildlifeTarget,Math.min(1,
        occupancy.stepBalance*atriumWildlifeSpeed(a)/Math.max(1e-6,Math.hypot(...sub(wildlifeTarget,a.p))))),
      bank = a.lift && occupancy.lifts.get(a.lift.from.q.block),
      liftPose = a.lift && bank?.trip?.request === a.lift ? visitorLiftPose(bank,occupancy.stepBalance) : null,
      [x, y, z] = wildlifePosition ?? (liftPose?.riding ? [a.p[0],liftPose.y,a.p[2]] : a.p);
    const touring = a.districtTrip && districtExtent !== undefined && (!districtExtent || Math.hypot(x, z) < districtExtent);
    if ((!a.active && !touring) || (a.kind === 'human' ? !state.showPeople : !state.showAnimals)) continue;
    if (reservedSwingSeats?.has(a.rideSeat)) continue;
    if (y >= cut || (!roofVisible && y >= g.roofLevel * g.floorHeight)) continue;
    const travelTarget = a.lift ? a.lift.walkTo : touring && !(a.districtTrip.dwell > 0)
      ? a.districtTrip.points[a.districtTrip.step] : a.wait <= 0 ? a.path?.[a.step]?.p : null,
      edge = a.path?.[a.step], groundTravel = !a.onClimb && !a.onSlide && (edge?.kind !== 'lift' || Boolean(a.lift?.walkTo)),
      offset = travelTarget && sub(travelTarget,a.p), run = offset ? Math.hypot(offset[0],offset[2]) : 0,
      advance = offset && groundTravel && run > 0.01
        ? Math.min(1,(occupancy.stepBalance || 0)*(touring ? a.speed : edge?.speed ?? a.speed)/Math.hypot(...offset)) : 0,
      p = advance ? drawingMix(a.p,travelTarget,advance) : [x,y,z],
      travel = run > 0.01 && groundTravel ? (a.travel ?? 0)+run*advance : undefined,
      world = eye && placement ? [placement.position[0]+c*p[0]-s*p[2],placement.foundation+p[1],
        placement.position[1]+s*p[0]+c*p[2]] : p,
      detail = visitorViewDetail(eye,world);
    if (detail === 'hidden') continue;
    if (a.kind === 'human') drawExposurePerson(b,'building-' + a.i,p,figure => {
      const style = a.appearance ??= visitorAppearance(a.i,a.style,a.wheelchair);
      if (a.rideSeat != null) {
        const { at } = swingRiderFrame(swing,a.rideSeat);
        drawDistrictSeatedPerson(figure,(u,v,h)=>at(u,h+0.28,v),a.i,1,style);
      } else {
        visitors.push({p,radius:a.wheelchair ? .51 : style.aid ? .43 : Math.max(.30,style.w*.67)});
        if (a.wheelchair) lowPolyWheelchair(figure,...p,a.angle,{ ...style,detail });
        else lowPolyPerson(figure,...p,a.angle,{ ...style,travel,detail });
      }
    });
    else if (a.kind === 'dog') {
      const pose = dogDisplayPose(occupancy,view,a,p,visitors);
      if (pose) {
        lowPolyDog(b,...pose.p,pose.angle,{ ...a.style,stride:pose.run ? Math.sin(pose.travel*9)*.075 : 0 });
        const along = .47*(a.style.s || 1), dx = Math.cos(pose.angle)*along, dz = Math.sin(pose.angle)*along;
        for (const sign of [-1,0,1]) visitors.push({p:[pose.p[0]+dx*sign,pose.p[1],pose.p[2]+dz*sign],radius:.26*(a.style.s || 1)});
      }
    }
    else if (a.kind === 'bird') {
      const airborne = Boolean(a.atriumWildlife?.path ?? a.path),
        bob = !a.atriumWildlife && airborne ? .90+Math.sin(occupancy.clock*1.9+a.i)*.33 : 0;
      lowPolyBird(b,p[0],p[1]+bob,p[2],a.angle,{
        ...a.style,magpie:a.i%3 !== 1,flight:airborne ? (occupancy.clock+(occupancy.stepBalance || 0))*22+a.i : undefined,
        direction:wildlife?.direction
      });
    } else if (a.kind === 'rabbit') lowPolyRabbit(b,...p,a.angle,{ ...a.style,travel });
    else {
      const route = wildlife?.route, surfaceNormal = route?.kind==='mast' ? unit([p[0],0,p[2]]) : route?.normal,
        forward = wildlife?.direction,
        direction = surfaceNormal && forward ? unit(sub(forward,surfaceNormal.map(n=>n*dot(surfaceNormal,forward)))) : forward;
      lowPolySquirrel(b,...p,a.angle,{ ...a.style,travel:wildlife ? wildlife.path ? a.travel : undefined : travel,
        surfaceNormal,direction });
    }
  }
  drawSceneDaycare(b,occupancy,cut,roofVisible,view);
  return b;
}
function refreshPopulation() {
  const mesh = software ? softwareMesh : gpu?.mesh;
  if (!mesh || !occupancy) return;
  updateScenePopulation(mesh, gl, gpu,
    state.inspect ? buildStorey(model, state.inspect - 1).soffit : Infinity,
    !state.inspect && state.showRoofDeck && !state.xray);
}

function updateScenePopulation(mesh, context, renderer, cut, roofVisible) {
  mesh.populationDirty = false;
  const population = makePopulationMesh(cut, roofVisible, mesh.districtExtent, Boolean(mesh.explorePeople), mesh.reservedSwingSeats, mesh);
  mesh.population = population;
  if (mesh.motionPlacement) for (const kind of ['solid', 'lines'])
    placeMotionVertices(population[kind], 0, population[kind].length, mesh.motionPlacement);
  if (mesh.sitePopulation) for (const kind of ['solid', 'lines'])
    population[kind] = population[kind].concat(mesh.sitePopulation[kind]);
  if (renderer && context) {
    const geometry = { agent_solid: population.solid, agent_lines: population.lines };
    if (population.exposure) {
      const { solid,people } = population.exposure, site = mesh.sitePopulation?.exposure;
      if (mesh.motionPlacement) {
        placeMotionVertices(solid,0,solid.length,mesh.motionPlacement);
        const plan = mesh.motionPlacement, c = Math.cos(plan.angle), s = Math.sin(plan.angle);
        for (const person of people) {
          const [x,y,z] = person.point;
          person.point = [plan.position[0]+c*x-s*z,plan.foundation+y,plan.position[1]+s*x+c*z];
        }
      }
      if (site) for (const person of site.people)
        people.push({ ...person,start:person.start+solid.length,end:person.end+solid.length });
      geometry.crowd = site ? solid.concat(site.solid) : solid;
      renderer.crowd = people;
      updateCrowdExposure(people,mesh.explorePeople,performance.now()*0.001);
    }
    for (const [name,vertices] of Object.entries(geometry)) {
      if (!renderer.buffers[name]) renderer.buffers[name] = context.createBuffer();
      context.bindBuffer(context.ARRAY_BUFFER, renderer.buffers[name]);
      context.bufferData(context.ARRAY_BUFFER, new Float32Array(vertices), context.DYNAMIC_DRAW);
      renderer.lengths[name] = vertices.length / 10;
    }
  }
}

function updateCrowdExposure(people, history, now) {
  const present = new Set();
  for (const person of people) {
    const { key,point } = person, last = history.get(key);
    present.add(key);
    if (!last) {
      history.set(key,{ point,time:now,trail:[0,0,0] });
    } else {
      const elapsed = now-last.time, delta = sub(point,last.point), distance = Math.hypot(...delta);
      if (distance > 0.001 || elapsed > 0.25) {
        const length = elapsed > 0.008 && elapsed < 0.56 && distance/elapsed < 80
          ? Math.min(0.68,distance*0.33/elapsed) : 0;
        history.set(key,{ point,time:now,trail:distance ? delta.map(d=>d*length/distance) : [0,0,0] });
      }
    }
    person.trail = history.get(key).trail;
  }
  for (const key of history.keys()) if (!present.has(key)) history.delete(key);
}

function refreshPopulationReadout() {
  $('simPeople').textContent = occupancy.people.filter((a) => a.active).length;
  const outside = $('simPeopleOutside');
  outside.closest('.readout').hidden = !occupancy.district;
  outside.textContent = occupancy.people.filter((a) => a.districtTrip).length;
  $('simAnimals').textContent = occupancy.animals.filter((a) => a.active).length;
  $('simGather').textContent = occupancy.gather;
  $('simFun').textContent = occupancy.fun;
  renderCrossScore();
}

// SOFTWARE FALLBACK — same 3D vertices and orbit camera, depth-sorted orthographic drawing.
function createSoftwareRenderer(target) {
  const getContext = canvas => {
    try { return canvas.getContext('2d', { willReadFrequently: true }); }
    catch { return null; }
  };
  const existing = getContext(target);
  if (existing) return { canvas: target, ctx: existing };
  const canvas = document.createElement('canvas'), ctx = getContext(canvas);
  if (!ctx) return null;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  target.after(canvas);
  return { canvas, ctx };
}

// Keep the canvas element and camera controls while giving back the previous study's buffers and pixels.
function releaseModelRenderer(canvas, gl, renderer, software) {
  if (renderer && !gl.isContextLost()) {
    gl.useProgram(null);
    // The canvas keeps its context when reopened. Clear its vertex bindings
    // before the next sky pass draws with just a position buffer.
    for (const index of Object.values(renderer.at)) if (index >= 0) gl.disableVertexAttribArray(index);
    for (const buffer of [...Object.values(renderer.buffers), ...Object.values(renderer.surfaceBuffers)]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, 0, gl.STATIC_DRAW);
      gl.deleteBuffer(buffer);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    for (const texture of [renderer.lightField, renderer.finishAtlas, renderer.sunDepth, renderer.moduleLightField]) {
      if (texture) gl.deleteTexture(texture);
    }
    gl.activeTexture(gl.TEXTURE0);
    for (const pass of [renderer.weatherSky,renderer.weatherDrops]) if (pass) {
      if (pass.position >= 0) gl.disableVertexAttribArray(pass.position);
      gl.deleteBuffer(pass.buffer);
      if (pass.ridge) gl.deleteTexture(pass.ridge);
      gl.deleteProgram(pass.program);
    }
    releaseWebGLCity(gl, renderer);
    gl.deleteProgram(renderer.p);
  }
  // A pending site or presentation request can still hold the retired renderer.
  if (renderer) renderer.mesh = renderer.lightSource = renderer.moduleLightSource =
    renderer.sunMap = renderer.crowd = renderer.city = null;
  if (software && software.canvas !== canvas) {
    software.canvas.width = software.canvas.height = 1;
    software.canvas.remove();
  }
  canvas.width = canvas.height = 1;
}

function initSoftware() {
  software = createSoftwareRenderer(canvas);
  if (!software) {
    $('error').style.display = 'block';
    $('error').textContent =
      'No supported drawing context. The program calculations remain available.';
  }
}
function drawSoftware() {
  if (!software || !softwareMesh) return;
  paintSoftware(softwareMesh, software, camera, canvas);
}

const PROGRAM_PREVIEW_TINT = [0.99, 0.76, 0.22, 0.82];
const softwareInk = (color, opacity = 1) => `rgba(${color.join(',')},${opacity})`;

// Detailed furniture needs per-pixel depth in the canvas fallback. A triangle's
// centre can otherwise sort in front of the adjacent cushion, shelving or rug.
function softwareDepthPainter(ctx, width, height, scale, lineDraw) {
  const depth = new Float32Array(width * height).fill(-Infinity);
  const glass = [];
  let pixels = ctx.getImageData(0, 0, width, height);
  const face = ({ pts: [a, b, c], fill, alpha, detail, opacity, shadow }) =>
    rasterDrawingFace(depth, width, height, a, b, c, pixels.data, fill, null, 0, null, alpha, detail, opacity, shadow);
  return {
    triangle(triangle) {
      // Opaque faces resolve by pixel depth and can be discarded immediately.
      if (triangle.alpha === 1) face(triangle);
      else if (triangle.alpha > 0) glass.push(triangle);
    },
    finish(lines) {
      ctx.putImageData(pixels, 0, 0);
      for (const { pts: [a, b], stroke } of lines) {
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
        let start = null;
        for (let i = 0; i <= steps; i++) {
          const point = a.map((value, j) => value + ((b[j] - value) * i) / steps),
            [x, y, z] = point,
            col = Math.floor(x),
            row = Math.floor(y),
            visible = col >= 0 && col < width && row >= 0 && row < height && z + 0.7 / scale >= depth[row * width + col];
          if (visible && !start) start = point;
          if (start && (!visible || i === steps)) {
            lineDraw(start, point, softwareInk(stroke));
            start = null;
          }
        }
      }
      if (!glass.length) return;
      // Blend glazing from far to near against the opaque depth, preserving the linework.
      pixels = lines.length ? ctx.getImageData(0, 0, width, height) : pixels;
      glass.sort((a, b) => a.z - b.z);
      for (const triangle of glass) face(triangle);
      ctx.putImageData(pixels, 0, 0);
    }
  };
}

function paintSoftware(
  m,
  { canvas: c, ctx },
  camera,
  viewport = c,
  dpr = Math.min(2, window.devicePixelRatio || 1)
) {
  const w = Math.max(1, Math.round(viewport.clientWidth * dpr)),
    h = Math.max(1, Math.round(viewport.clientHeight * dpr));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const sky = m.renderLighting && Math.round(43 + 191 * m.renderLighting.daylight);
  ctx.fillStyle = m.siteLighting ? `rgb(${m.siteLighting.sky.map(channel => Math.round(channel * 255)).join(',')})` :
    m.renderLighting ? `rgb(${sky * 0.97},${sky},${sky * 1.03})` : '#e4e8df';
  const weather = m.siteLighting?.weather, seconds = performance.now()/1000;
  if (weather && camera.el<1.53) {
    const gradient = ctx.createLinearGradient(0,0,0,h), horizon = ctx.fillStyle,
      top = [49,103,177].map((value,i)=>Math.round(
        value*weather.daylight*(1-weather.clouds)+(1-weather.daylight)*[16,23,40][i]+weather.clouds*value*.2+
        weather.clouds*m.siteLighting.sky[i]*185));
    gradient.addColorStop(0,`rgb(${top.join(',')})`);
    gradient.addColorStop(.68,horizon);
    ctx.fillStyle = gradient;
  }
  ctx.fillRect(0, 0, w, h);
  const { back, right, up, target, half } = modelProjection(m, camera, w / h),
    scale = h / (half * 2);
  const paint = [], useDepth = m.siteLighting || m.groups.some(({ layer }) => layer.endsWith('_Shared_Furniture'));
  function point(a, i) {
    const x = a[i] - target[0],
      y = a[i + 1] - target[1],
      z = a[i + 2] - target[2];
    return [
      w / 2 + (x * right[0] + y * right[1] + z * right[2]) * scale,
      h / 2 - (x * up[0] + y * up[1] + z * up[2]) * scale,
      x * back[0] + y * back[1] + z * back[2]
    ];
  }
  function color(a, i, shade = 1, highlight = 0) {
    const preview = m.programPreview;
    if (a === m.solid && preview && i >= preview.start && i < preview.end) {
      const tint = PROGRAM_PREVIEW_TINT;
      return tint
        .slice(0, 3)
        .map((channel, j) =>
          Math.round(255 * (a[i + 6 + j] * shade * (1 - tint[3]) + channel * tint[3]))
        );
    }
    const channel = (offset) =>
      Math.round(255 * (a[i + offset] * shade * (1 - highlight) + highlight));
    return [channel(6), channel(7), channel(8)];
  }
  const sun = m.siteLighting?.direction ?? unit([-0.4, 1, 0.65]),
    reflection = unit(sun.map((value, i) => value + back[i]));
  function tris(a, start = 0, end = a.length) {
    const finishes = a === m.solid ? m.renderSurfaces?.solid : a === m.glass ? m.renderSurfaces?.glass : null,
      normal = [0, 0, 0];
    for (let i = start; i < end; i += 30) {
      normal[0] = a[i + 3];
      normal[1] = a[i + 4];
      normal[2] = a[i + 5];
      if (a[i + 9] >= 1 && dot(normal, back) < 0.00001) continue;
      const p = point(a, i),
        q = point(a, i + 10),
        r = point(a, i + 20),
        left = Math.min(p[0], q[0], r[0]), right = Math.max(p[0], q[0], r[0]),
        top = Math.min(p[1], q[1], r[1]), bottom = Math.max(p[1], q[1], r[1]);
      if (right < -2 || left > w + 2 || bottom < -2 || top > h + 2) continue;
      // The depth raster samples pixel centres, so these faces cannot contribute to the image.
      if (useDepth && (Math.ceil(left - .5) > Math.floor(right - .5) ||
          Math.ceil(top - .5) > Math.floor(bottom - .5))) continue;
      const incidence = dot(normal,sun), facing = Math.max(0,incidence), shade = 0.74 + 0.26 * Math.abs(incidence);
      const finish = finishes?.[i/10], opal = finish === RENDER_SURFACE.lobbyOpal,
        accent = finish === RENDER_SURFACE.atriumAccentWash,
        cabLit = finish === RENDER_SURFACE.liftCabLit, cabLens = finish === RENDER_SURFACE.liftCabLens,
        surfaceSpec = finish === RENDER_SURFACE.water ? 0.27
        : finish === RENDER_SURFACE.glass ? 0.13 : finish === RENDER_SURFACE.steel || finish === RENDER_SURFACE.sheet ? 0.14 : 0,
        district = m.siteLighting, rideLens = a[i+9] === RIDE_LENS, emissive = district && (a[i + 6] > 1.1 || rideLens),
        highlight = (rideLens ? 0 : Math.max(0, a[i + 9] - 1) + surfaceSpec * (district?.direct ?? 0)) *
          Math.max(0, dot(normal, reflection)) ** (finish === RENDER_SURFACE.water ? 5 : 14);
      const direct = (district?.direct ?? 0) * facing;
      let fill = color(a,i,rideLens ? 0.22+0.59*(district?.darkness ?? 0) :
        district ? (emissive ? 0.21 + 0.79 * district.darkness : district.ambient + direct) : shade,highlight);
      if (district && !emissive) fill = fill.map((channel, j) => Math.round(clamp(channel * district.color[j], 0, 255)));
      if (finish === RENDER_SURFACE.grass) fill = [fill[0]*0.80,fill[1]*0.90,fill[2]*0.73];
      if (accent || cabLit || cabLens) {
        fill = color(a,i,1,0);
      } else if (opal) {
        const dimmer = clamp(m.renderLighting?.interior ?? 1,0,1);
        fill = color(a,i,.32+.54*dimmer,0);
      } else if (m.renderLighting) {
        const center = [0, 1, 2].map(axis => (a[i + axis] + a[i + 10 + axis] + a[i + 20 + axis]) / 3),
          light = renderSurfaceLight(m.renderLighting, ...center);
        fill = fill.map((channel, index) => Math.round(clamp(channel * light[index], 0, 255)));
      }
      const moduleCode = a[i+9] < 0 ? moduleLightCode(a[i+9]) : -1,
        lamps = m.moduleLights?.output, at = (moduleCode >> 2)*4,
        strength = moduleCode >= 0 && lamps ? lamps[at+3]/255 : 0,
        lampKind = moduleCode & 3,
        bloom = strength*(lampKind === MODULE_LIGHT_KIND.lens ? .92 : .34+.56*(district?.darkness ?? 0));
      if (moduleCode >= 0 && lamps && strength > 0)
        fill = fill.map((channel,j)=>Math.round(channel+(lamps[at+j]-channel)*bloom));
      const opacity = accent ? [9,19,29].map(offset=>a[i+offset]*clamp(m.renderLighting?.interior ?? 1,0,1)) :
        moduleCode >= 0 && lampKind === MODULE_LIGHT_KIND.pool
        ? [9,19,29].map(offset=>moduleLightOpacity(a[i+offset])*strength*(.30+.70*(district?.darkness ?? 0))) :
        emissive && a[i+9] < 1 && (a[i+9] !== a[i+19] || a[i+9] !== a[i+29])
        ? [a[i+9]*district.darkness,a[i+19]*district.darkness,a[i+29]*district.darkness] : null;
      const triangle = {
        z: (p[2] + q[2] + r[2]) / 3,
        pts: [p, q, r],
        fill,
        alpha: opacity ? Math.max(...opacity) : moduleCode >= 0 ? moduleLightOpacity(a[i+9]) :
          emissive && a[i + 9] < 1 ? a[i + 9] * district.darkness : Math.min(1, a[i + 9])
      };
      if (opacity) triangle.opacity = opacity;
      if (finish === RENDER_SURFACE.fountainSpray) {
        const flight=clamp(((a[i+9]+a[i+19]+a[i+29])/3-.08)/.84,0,1);
        triangle.alpha=.16+.47*Math.max(0,Math.sin(flight*52-performance.now()*.018));
      }
      if (!rideLens && !accent && !opal && !cabLens && finish && finish !== RENDER_SURFACE.fountainSpray &&
          Math.abs((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])) > 4)
        triangle.detail = renderSurfaceDetail(cabLit ? RENDER_SURFACE.exposedSteel : finish,a,i,normal,scale,a === m.solid ? m.finishCoordinates : null);
      if (m.renderSunMap && !m.dockStudy && !accent && !cabLit && !cabLens && !emissive && direct > 0.014)
        triangle.shadow = renderShadowTriangle(m.renderSunMap,a,i,facing,direct/(district.ambient+direct));
      addTriangle(triangle);
    }
  }
  function lineDraw(p, q, col) {
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(0.65, dpr * 0.7);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  }
  // ground plane first, ground grid behind the model
  for (const [start,end] of m.dockStudy?.ranges.lines ?? [[0,m.lines.length]])
  for (let i = start; i < end; i += 20) {
    if (m.lines[i + 1] < 0) {
      lineDraw(point(m.lines, i), point(m.lines, i + 10), softwareInk(color(m.lines, i)));
    } else {
      const p = point(m.lines, i),
        q = point(m.lines, i + 10);
      paint.push({ z: (p[2] + q[2]) / 2 + 0.02, pts: [p, q], stroke: color(m.lines, i) });
    }
  }
  const depthPainter = useDepth ? softwareDepthPainter(ctx, w, h, scale, lineDraw) : null,
    addTriangle = depthPainter ? depthPainter.triangle : triangle => paint.push(triangle);
  // Placed meshes start with real site geometry and omit the standalone reference quad.
  if (m.dockStudy) {
    for (const kind of ['solid','glass']) for (const [start,end] of m.dockStudy.ranges[kind])
      tris(m[kind],start,end);
    tris(m.dockStudy.vertices);
  } else {
    tris(m.solid, Number.isFinite(m.foundation) ? 0 : 60);
    tris(m.glass);
  }
  if (m.population) {
    tris(m.population.solid);
    const a = m.population.lines;
    for (let i = 0; i < a.length; i += 20) {
      const p = point(a, i),
        q = point(a, i + 10);
      paint.push({ z: (p[2] + q[2]) / 2 + 0.02, pts: [p, q], stroke: color(a, i) });
    }
  }
  if (weather?.precipitation) siteWeatherDrops(m,target,half,w/h,false,seconds,(head,tail,weight)=>{
    const a=point(head,0), b=tail ? point(tail,0) : [a[0]-.8,a[1]-.8,a[2]];
    addTriangle({ pts:[a,b,[b[0]+1.2,b[1]+.6,b[2]]],z:a[2],
      alpha:(.21+.22*weight)*(.47+.53*weather.daylight),fill:[207,224,245] });
  });
  paint.sort((a, b) => a.z - b.z);
  if (depthPainter) {
    depthPainter.finish(paint);
    return;
  }
  for (const t of paint) {
    if (t.stroke) {
      lineDraw(t.pts[0], t.pts[1], softwareInk(t.stroke));
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(t.pts[0][0], t.pts[0][1]);
    ctx.lineTo(t.pts[1][0], t.pts[1][1]);
    ctx.lineTo(t.pts[2][0], t.pts[2][1]);
    ctx.closePath();
    const fill = softwareInk(t.fill, t.alpha);
    ctx.fillStyle = fill;
    ctx.fill();
    if (t.alpha === 1) {
      ctx.strokeStyle = fill;
      ctx.lineWidth = 0.65 * dpr;
      ctx.stroke();
    }
  }
}

// Set up reusable depth-tested rendering for the massing and Materials canvases.
function createWebGLRenderer(gl) {
  if (!gl) return null;
  const coordinatePrecision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision ? 'highp' : 'mediump',
    derivatives = gl.getExtension('OES_standard_derivatives');
  const v = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec4 aColor;
    attribute float aFinish;
    attribute vec2 aMappedUV;
    uniform vec3 uTarget,uRight,uUp,uBack;
    uniform vec2 uScale;
    uniform float uDepth;
    uniform vec3 uLens,uCrowdPivot;
    uniform vec4 uTint,uCrowd;
    uniform ${coordinatePrecision} vec4 uSiteSun;
    uniform mediump vec4 uSiteLight;
    uniform vec3 uSiteColor;
    uniform vec2 uModuleGrid;
    varying ${coordinatePrecision} vec3 vModuleLight;
    varying vec4 vColor;
    varying ${coordinatePrecision} vec3 vWorld;
    varying ${coordinatePrecision} vec2 vMappedUV;
    varying mediump vec3 vNormal;
    varying mediump float vFinish, vDirect, vDistance;
    void main() {
      float trailLength = length(uCrowd.xyz);
      float backEdge = 0.;
      if (trailLength > .001) {
        float along = dot(aPosition-uCrowdPivot,uCrowd.xyz)/trailLength;
        backEdge = 1.-smoothstep(-.24,.10,along);
      }
      vWorld = aPosition - uCrowd.xyz*backEdge;
      vMappedUV = aMappedUV;
      vec3 p = vWorld - uTarget;
      float distance = -dot(p,uBack);
      vDistance = uLens.x > .5 ? max(1.,distance) : 1.;
      vec2 screen = vec2(dot(p,uRight),dot(p,uUp))*uScale;
      // Explore reads depth from the eye. All orbit and drawing views keep their existing projection.
      gl_Position = uLens.x > .5 ? vec4(screen,distance*uLens.y-uLens.z,distance) :
        vec4(screen,distance/uDepth,1.0);
      vec3 n = normalize(aNormal + vec3(.00001));
      vNormal = n;
      bool rideLens = aColor.a == ${RIDE_LENS.toFixed(1)};
      bool opal = aFinish == ${RENDER_SURFACE.lobbyOpal.toFixed(1)};
      bool accent = aFinish == ${RENDER_SURFACE.atriumAccentWash.toFixed(1)};
      vFinish = (!opal && aColor.r > 1.1) || rideLens ? 0. : aFinish;
      vDirect = 0.;
      vec3 sun = uSiteSun.w > 0. ? uSiteSun.xyz : normalize(vec3(-.4,1.,.65));
      float shade = .74 + .26 * abs(dot(n, sun));
      vec3 base = aColor.rgb * mix(1., shade, step(.1, length(aNormal)));
      if (uSiteSun.w > 0.) {
        float direct = uSiteLight.y * max(0., dot(n,sun)) * step(.1, length(aNormal));
        base = aColor.r > 1.1 ? aColor.rgb * mix(.21,1.,uSiteLight.z) : aColor.rgb * (uSiteLight.x + direct) * uSiteColor;
        if (aColor.r <= 1.1) vDirect = direct/max(.001,uSiteLight.x+direct);
      }
      // Recessed ride lenses fade into view at dusk and leave the existing sheen channel available.
      if (rideLens) {
        base = aColor.rgb * mix(.22,.81,uSiteLight.z);
        vDirect = 0.;
      }
      if (opal) {
        base = aColor.rgb * mix(.82,1.,shade);
        vDirect = 0.;
      }
      if (accent || aFinish == ${RENDER_SURFACE.liftCabLit.toFixed(1)} || aFinish == ${RENDER_SURFACE.liftCabLens.toFixed(1)}) {
        base = aColor.rgb;
        vDirect = 0.;
      }
      float gloss = rideLens ? 0. : max(0., aColor.a - 1.);
      float sheen = vFinish == 8. ? .27 : vFinish == 10. ? .13 : (vFinish == 5. || vFinish == 12.) ? .14 : 0.;
      float highlight = rideLens ? 0. : (gloss + sheen*uSiteLight.y) * pow(max(0.,
        dot(n, normalize(sun + (uLens.x > .5 ? normalize(-p) : uBack)))), vFinish == 8. ? 5. : 14.);
      float opacity = (uSiteSun.w > 0. && aColor.r > 1.1 && aColor.a < 1.) ? aColor.a * uSiteLight.z : min(aColor.a, 1.);
      vModuleLight = vec3(-1.);
      if (aColor.a < 0.) {
        float code = floor(-1.-aColor.a), id = floor(code/4.);
        vModuleLight = vec3((vec2(mod(id,uModuleGrid.x),floor(id/uModuleGrid.x))+.5)/uModuleGrid,mod(code,4.));
        opacity = 2.*fract(-1.-aColor.a);
      }
      float fade = 1.-.83*smoothstep(.30,1.,backEdge)*smoothstep(.025,.20,trailLength);
      vColor = vec4(mix(mix(base, vec3(1.), highlight), uTint.rgb, uTint.a), opacity*uCrowd.w*fade);
    }`;
  const f = `${derivatives ? '#extension GL_OES_standard_derivatives : enable' : ''}
    precision mediump float;
    varying vec4 vColor;
    varying ${coordinatePrecision} vec3 vWorld;
    varying ${coordinatePrecision} vec2 vMappedUV;
    varying mediump vec3 vNormal;
    varying mediump float vFinish, vDirect, vDistance;
    varying ${coordinatePrecision} vec3 vModuleLight;
    uniform sampler2D uLightField;
    uniform sampler2D uFinishAtlas,uSunDepth,uModuleLightField;
    uniform mediump vec4 uSiteLight;
    uniform float uSurfaceScale;
    uniform ${coordinatePrecision} vec4 uSiteSun;
    uniform vec4 uLightGeometry, uLightData, uLightControls;
    uniform vec3 uLightOrigin, uLightFrame;
    uniform vec4 uWeather;
    uniform vec3 uWeatherSky;
    uniform ${coordinatePrecision} vec3 uShadowOrigin,uShadowRight,uShadowUp,uShadowSun;
    uniform ${coordinatePrecision} vec4 uShadowData;
    vec4 finishSample(${coordinatePrecision} vec2 p, float id) {
      const float size = ${RENDER_SURFACE_SIZE.toFixed(1)}, columns = ${RENDER_SURFACE_COLUMNS.toFixed(1)};
      vec2 tileOrigin = vec2(mod(id,columns),floor(id/columns))*size;
      return texture2D(uFinishAtlas,(tileOrigin+.5+fract(p)*(size-1.))/
        vec2(size*columns,size*${RENDER_SURFACE_ROWS.toFixed(1)}));
    }
    vec4 joinerySample(${coordinatePrecision} vec2 uv, float id) {
      // Crossfade two aligned samples with continuously changing offsets.
      ${JOINERY_PHASES.map(([x,y,z,start],i)=>`float w${i} = sin(dot(vWorld, vec3(${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)})) + ${start.toFixed(2)});`).join('\n      ')}
      vec2 shift = vec2(.050*w0+.034*w1,.27*w0+.15*w2);
      vec4 first = finishSample(uv+shift,id);
      vec4 second = finishSample(vec2(uv.x,-uv.y)+vec2(.37-.79*shift.x,.58+.65*shift.y+.12*w1),id);
      second.a = 1.004-second.a; // End-for-end sampling also reverses the along-grain slope.
      return mix(first,second,.44);
    }
    float blocksSun(${coordinatePrecision} vec2 uv, ${coordinatePrecision} float depth) {
      return step(depth,dot(texture2D(uSunDepth,uv).ra,vec2(1.,.00390625)));
    }
    void main() {
      vec3 ink = vColor.rgb;
      if (uShadowData.x > 0. && vDirect > .025) {
        ${coordinatePrecision} vec3 local = vWorld-uShadowOrigin;
        ${coordinatePrecision} vec2 uv = .5+vec2(dot(local,uShadowRight),dot(local,uShadowUp))*uShadowData.x;
        ${coordinatePrecision} float pixel = uShadowData.y;
        if (all(greaterThan(uv,vec2(pixel))) && all(lessThan(uv,vec2(1.-pixel)))) {
          float bias = .22+.66*(1.-clamp(dot(vNormal,uShadowSun),0.,1.));
          ${coordinatePrecision} float depth = .0000153186+1.00389*(.5+(dot(local,uShadowSun)+bias)*uShadowData.z);
          vec2 offset = vec2(pixel*.80,0.);
          float obscured = blocksSun(uv,depth)+blocksSun(uv-offset.xy,depth)+blocksSun(uv+offset.xy,depth)
            +blocksSun(uv-offset.yx,depth)+blocksSun(uv+offset.yx,depth);
          ink *= 1.-.17*vDirect*obscured;
        }
      }
      bool fountain = vFinish == ${RENDER_SURFACE.fountainSpray.toFixed(1)};
      bool opal = abs(vFinish - ${RENDER_SURFACE.lobbyOpal.toFixed(1)}) < .45;
      bool accent = abs(vFinish - ${RENDER_SURFACE.atriumAccentWash.toFixed(1)}) < .45;
      bool cabLit = abs(vFinish - ${RENDER_SURFACE.liftCabLit.toFixed(1)}) < .45;
      bool cabLens = abs(vFinish - ${RENDER_SURFACE.liftCabLens.toFixed(1)}) < .45;
      if (!fountain && !opal && !accent && !cabLens && vFinish > 0.5 && uSurfaceScale > 0.) {
        float id = cabLit ? ${RENDER_SURFACE.exposedSteel.toFixed(1)} : floor(vFinish+.5);
        float tile = 3.8;
        ${RENDER_SURFACE_TILES.slice(1).map((span,i) => `if (id == ${(i+1).toFixed(1)}) tile = ${span.toFixed(2)};`).join('\n        ')}
        bool grit = id == ${RENDER_SURFACE.climbingGrit.toFixed(1)};
        float tilePixels = uSurfaceScale*tile/vDistance;
        float detailed = grit ? smoothstep(38.,112.,tilePixels) : smoothstep(14.,60.,tilePixels);
        if (detailed > 0.) {
          bool horizontal = abs(vNormal.y) > .59, side = abs(vNormal.x) > abs(vNormal.z);
          bool mapped = vMappedUV.x > -4000.;
          ${coordinatePrecision} vec2 p = mapped ? vMappedUV : horizontal
            ? vec2(.86*vWorld.x+.51*vWorld.z,.86*vWorld.z-.51*vWorld.x)
            : vec2(side ? vWorld.z : vWorld.x,vWorld.y);
          if (id == 8. && uWeather.y > .65) p += vec2(uWeather.z,uWeather.z*.44);
          ${coordinatePrecision} vec2 surface = p/tile;
          bool joinery = id == ${RENDER_SURFACE.joinery.toFixed(1)};
          vec4 first = joinery ? joinerySample(surface,id) : finishSample(surface,id);
          vec4 second = joinery ? first : finishSample(surface*vec2(1.37,1.19)+vec2(.59,.23),id);
          float grain = mix(first.g,second.g,.52)-.502;
          float pattern = id >= ${RENDER_SURFACE.verticalTimber.toFixed(1)} ? first.r-.502 :
            (id == 4. || id == 8. || id == 12.) ? mix(first.r,second.r,.52)-.502 : 0.;
          ink *= 1. + (id >= 13. ? .38 : .20)*detailed*(grain+pattern);
          if (id >= 13.) {
            float strength = grit ? smoothstep(62.,144.,tilePixels) : smoothstep(28.,84.,tilePixels);
            vec3 n = normalize(vNormal);
            vec3 u = horizontal ? vec3(.86,0.,.51) : (side ? vec3(0.,0.,1.) : vec3(1.,0.,0.));
            vec3 v = horizontal ? vec3(-.51,0.,.86) : vec3(0.,1.,0.);
            if (mapped) {
              ${derivatives ? `
                vec3 dx = dFdx(vWorld), dy = dFdy(vWorld);
                vec2 tx = dFdx(vMappedUV), ty = dFdy(vMappedUV);
                float det = tx.x*ty.y - tx.y*ty.x;
                if (abs(det) > 1e-8) {
                  u = normalize((dx*ty.y-dy*tx.y)*sign(det));
                  v = normalize((dy*tx.x-dx*ty.x)*sign(det));
                } else strength = 0.;` : 'strength = 0.;'}
            }
            vec3 tangent = normalize(u-n*dot(n,u));
            vec3 across = normalize(v-n*dot(n,v)-tangent*dot(tangent,v));
            vec2 slope = (first.ba-.502)*1.8*strength;
            vec3 bumped = normalize(n+slope.x*tangent+slope.y*across);
            vec3 day = uSiteSun.w > 0. ? uSiteSun.xyz : normalize(vec3(-.4,1.,.65));
            float key = clamp(dot(n,day),-.02,1.);
            float relief = max(-.02,dot(bumped,day))-key;
            // A quiet diffuse fill also reveals relief on surfaces facing away from the sun.
            vec3 fill = normalize(vec3(-.43,.62,.66)+n*.38);
            float grainResponse = (dot(bumped,fill)-dot(n,fill))*(.24+.22*first.g);
            ink *= clamp(1.+relief*(.24+.28*uSiteLight.y)+grainResponse,.72,1.27);
          }
        }
        if (id == 1.) ink *= vec3(.86,.94,.81);
      }
      if (opal) {
        float dimmer = uLightControls.x > 0. ? clamp(uLightControls.z,0.,1.) : 1.;
        ink *= .32+.54*dimmer;
      } else if (!accent && !cabLit && !cabLens && uLightControls.x > 0.) {
        vec3 translated = vWorld - uLightOrigin;
        vec2 local = vec2(dot(translated.xz, uLightFrame.xy), dot(translated.xz, vec2(-uLightFrame.y, uLightFrame.x)));
        float r = length(local);
        float y = translated.y;
        float base = uLightGeometry.z;
        float top = uLightGeometry.w;
        float depth = clamp((y - base) / (top - base), 0., 1.);
        float rim = clamp((r - uLightGeometry.x + 1.) / 9., 0., 1.);
        bool outside = r > uLightGeometry.y + .06;
        float sky = (y < base - .12 || y > top - .03 || outside)
          ? 1. : (.44 + .49 * depth) * (1. - .86 * rim) * uLightControls.w;
        float level = floor((y - base + .045) / uLightData.y);
        vec2 uv = .5 + local / (2. * uLightData.x);
        float pool = 0.;
        if (!outside && level >= 0. && level < uLightData.z && y < top - .05) {
          float edge = .5 / uLightData.w;
          uv.y = (clamp(uv.y, edge, 1. - edge) + level) / uLightData.z;
          pool = texture2D(uLightField, uv).r;
        }
        float daylight = uLightControls.y;
        float natural = uLightFrame.z > .5 ? (sky == 1. ? 1. : .62 + .38 * sky * daylight)
          : .14 + daylight * (.11 + (.89 + .19 * depth) * sky);
        ink *= vec3(natural) + vec3(.86, .58, .32) * pool * uLightControls.z;
      }
      float opacity = vColor.a;
      if (accent && uLightControls.x > 0.) opacity *= clamp(uLightControls.z,0.,1.);
      if (fountain) {
        float flight = clamp((opacity-.08)/.84,0.,1.);
        float phase = dot(mod(vWorld.xz,16.),vec2(1.87,.73));
        float beads = smoothstep(.12,.86,sin(54.*flight-uWeather.w*21.+phase));
        opacity = (.10+.63*beads)*(1.-smoothstep(.84,1.,flight));
        ink = mix(ink,vec3(.69,.90,.94),.20+.30*beads);
      }
      if (vModuleLight.z >= 0.) {
        vec4 lamp = texture2D(uModuleLightField,vModuleLight.xy);
        float dusk = uSiteLight.z;
        if (vModuleLight.z < .5) {
          ink = mix(ink,lamp.rgb,lamp.a*(.34+.56*dusk));
        } else if (vModuleLight.z < 1.5) {
          ink = mix(ink,lamp.rgb,lamp.a*.92);
        } else {
          ink = lamp.rgb;
          opacity *= lamp.a*(.30+.70*dusk);
        }
      }
      ink = mix(ink,uWeatherSky,uWeather.x*smoothstep(20.,440.,vDistance)*.58);
      gl_FragColor = vec4(ink, opacity);
    }`;
  const shaders = [];
  let p;
  function shader(type, src) {
    const s = gl.createShader(type);
    shaders.push(s);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  try {
    p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, v));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    const at = {};
    for (const name of ['aPosition', 'aNormal', 'aColor', 'aFinish', 'aMappedUV']) at[name] = gl.getAttribLocation(p, name);
    const u = {};
    for (const name of ['uTarget', 'uRight', 'uUp', 'uBack', 'uScale', 'uDepth', 'uLens', 'uTint', 'uCrowd', 'uCrowdPivot',
      'uLightField', 'uLightGeometry', 'uLightData', 'uLightControls', 'uLightOrigin', 'uLightFrame', 'uSiteSun', 'uSiteLight', 'uSiteColor',
      'uFinishAtlas', 'uSurfaceScale', 'uSunDepth', 'uShadowOrigin', 'uShadowRight', 'uShadowUp', 'uShadowSun', 'uShadowData',
      'uModuleGrid','uModuleLightField','uWeather','uWeatherSky'])
      u[name] = gl.getUniformLocation(p, name);
    const renderer = {
      p,
      at,
      u,
      buffers: { solid: gl.createBuffer(), lines: gl.createBuffer(), glass: gl.createBuffer() },
      lengths: {}, stencil: gl.getParameter(gl.STENCIL_BITS) >= 3,
      lightField: gl.createTexture(), surfaceBuffers: {}, preciseCoordinates: coordinatePrecision === 'highp'
    };
    gl.bindTexture(gl.TEXTURE_2D, renderer.lightField);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255]));
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0.914, 0.932, 0.908, 1);
    return renderer;
  } catch {
    if (p) gl.deleteProgram(p);
    return null;
  } finally {
    // The linked program owns its compiled code for the lifetime of this preview.
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

function initGL() {
  if (gpu || software) return;
  gl = canvas.getContext('webgl', { antialias: true, alpha: false });
  gpu = createWebGLRenderer(gl);
  if (!gpu) {
    gl = null;
    initSoftware();
  }
}

function closeMassingWorkspace() {
  releaseModelRenderer(canvas, gl, gpu, software);
  gl = gpu = software = softwareMesh = null;
  scheduleDesign = null;
  massingMeshDirty = true;
}

function uploadWebGLMesh(gl, renderer, mesh) {
  renderer.mesh = mesh;
  renderer.atriumFinRevision = mesh.atriumFinRevision;
  const light = mesh.renderLighting;
  if (light && renderer.lightSource !== light) {
    renderer.lightSource = light;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, renderer.lightField);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, light.size, light.size * light.levels,
      0, gl.LUMINANCE, gl.UNSIGNED_BYTE, light.field);
  }
  if (mesh.renderSurfaces) {
    if (!renderer.finishAtlas) {
      renderer.finishAtlas = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, renderer.finishAtlas);
      for (const name of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,name,gl.LINEAR);
      for (const name of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,name,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,RENDER_SURFACE_SIZE*RENDER_SURFACE_COLUMNS,RENDER_SURFACE_SIZE*RENDER_SURFACE_ROWS,
        0,gl.RGBA,gl.UNSIGNED_BYTE,getRenderSurfaceAtlas());
      gl.activeTexture(gl.TEXTURE0);
    }
    for (const kind of ['solid','glass']) {
      const buffer = renderer.surfaceBuffers[kind] ??= gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.renderSurfaces[kind],gl.STATIC_DRAW);
    }
  }
  if (mesh.finishCoordinates) {
    const buffer = renderer.surfaceBuffers.uv ??= gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,mesh.finishCoordinates,gl.STATIC_DRAW);
  }
  for (const kind of ['solid', 'lines', 'glass']) {
    const vertices = mesh[kind];
    gl.bindBuffer(gl.ARRAY_BUFFER, renderer.buffers[kind]);
    gl.bufferData(gl.ARRAY_BUFFER, vertices instanceof Float32Array ? vertices : new Float32Array(vertices), gl.STATIC_DRAW);
    renderer.lengths[kind] = vertices.length / 10;
  }
}
// Ride animation uses only the rotating crown and seat vertex ranges. Static model and exported geometry remain unchanged.
const companionMotionViews = [];
function registerModelMotion(phase, scene) {
  companionMotionViews.push({ phase, scene });
}

function placeMotionVertices(vertices, start, length, placement, inverse = false) {
  const angle = inverse ? -placement.angle : placement.angle, [x, z] = placement.position,
    y = placement.foundation, c = Math.cos(angle), s = Math.sin(angle);
  for (let i = start; i < start + length; i += 10) {
    const u = vertices[i] - (inverse ? x : 0), v = vertices[i + 2] - (inverse ? z : 0),
      nx = vertices[i + 3], nz = vertices[i + 5];
    vertices[i] = c * u - s * v + (inverse ? 0 : x);
    vertices[i + 1] += inverse ? -y : y;
    vertices[i + 2] = s * u + c * v + (inverse ? 0 : z);
    vertices[i + 3] = c * nx - s * nz;
    vertices[i + 5] = s * nx + c * nz;
  }
}

let swingLast = 0,
  swingDrawLast = 0,
  swingElapsed = 0,
  liveSwingClock = 0,
  companionDrawAfter = 0,
  modelMotionFrame = 0;

function startModelMotion() {
  if (document.hidden || modelMotionFrame) return;
  modelMotionFrame = requestAnimationFrame(animateSwingFrame);
}

function stopModelMotion() {
  cancelAnimationFrame(modelMotionFrame);
  modelMotionFrame = swingLast = simLast = craneAnimation.last = companionDrawAfter = 0;
  swingDrawLast = swingElapsed = 0;
}
// Cache the geometry ranges that move with the crown and chairs.
function prepareSwingMesh(mesh, ride = model.feature.ride) {
  const i = mesh.groups.findIndex((g) => g.layer === 'Swing_Crown_and_Seats');
  mesh.swingParts = [];
  if (i < 0) return;
  const g = mesh.groups[i],
    next = mesh.groups[i + 1];
  mesh.swingRide = ride;
  for (const kind of ['solid', 'lines']) {
    const start = g[kind],
      end = next ? next[kind] : mesh[kind].length;
    if (end > start) mesh.swingParts.push({ kind, start, length: end - start });
  }
  rotateSwingMesh(mesh);
}
// Update only the animated swing vertices using the shared ride pose.
function renderedSwingPose(ride, mesh) {
  return mesh?.swingRenderPose ?? swingPose(ride, liveSwingClock);
}

function swingPlaybackStep(ride, elapsed) {
  const seconds = Math.max(0, elapsed);
  if (!ride || ride.speedKmh <= 0) return seconds;
  // Keep repeated chairs below half a seat pitch per displayed frame.
  // Larger steps can make the next chair look like it moved backwards.
  const angularSpeed = ride.speedKmh / 3.6 / ride.flightRadius,
    seatPitch = TAU / (ride.gondolas ?? SWING_GONDOLAS);
  return Math.min(seconds, 0.45 * seatPitch / angularSpeed);
}

function rotateSwingMesh(mesh, context, renderer) {
  if (!mesh.swingParts?.length) return;
  const cruise = mesh.swingPresentationCruise, pose = cruise
    ? { ...cruise.pose, angle:cruise.pose.angle+(liveSwingClock-cruise.start)*cruise.speed }
    : renderedSwingPose(mesh.swingRide), b = meshBuilder();
  buildSwing(b, mesh.swingRide, pose);
  for (const part of mesh.swingParts) {
    const { kind, start, length } = part;
    if (b[kind].length !== length) continue;
    const arr = b[kind],
      dst = mesh[kind];
    for (let i = 0; i < length; i++) dst[start + i] = arr[i];
    if (mesh.motionPlacement) placeMotionVertices(dst, start, length, mesh.motionPlacement);
    if (context && renderer) {
      context.bindBuffer(context.ARRAY_BUFFER, renderer.buffers[kind]);
      context.bufferSubData(context.ARRAY_BUFFER, start * 4, new Float32Array(dst.slice(start, start + length)));
    }
  }
  mesh.swingRenderPose = pose;
  const info = $('swingPhase');
  if (info)
    info.textContent = `${pose.phase} · ${Math.round(pose.speed)} km/h · ${Math.round(pose.t)} s / ${SWING_CYCLE_TOTAL} s`;
}

function updateSwingCompanions(mesh, context, renderer, seat, elapsed, presented = false) {
  renderer.lengths.swing_companions = 0;
  if (seat === undefined || !mesh.swingRide) return;
  const pose = renderedSwingPose(mesh.swingRide, mesh), [left,ahead] = swingCompanionSeats(pose,seat),
    people = meshBuilder(), blonde = swingRiderFrame(pose,ahead).at;
  drawSwingCompanion(people,swingRiderFrame(pose,left).at,false,'',elapsed,pose.wind,liveSwingClock,pose.t,presented);
  drawSwingCompanion(people,blonde,true);
  for (const [lock,shape] of SWING_BLONDE_LOCKS.entries())
    drawSwingHairLock(people,blonde,shape,swingHairBend(lock,pose.wind,liveSwingClock));
  if (mesh.motionPlacement) placeMotionVertices(people.solid,0,people.solid.length,mesh.motionPlacement);
  const buffer = renderer.buffers.swing_companions ??= context.createBuffer();
  context.bindBuffer(context.ARRAY_BUFFER,buffer);
  context.bufferData(context.ARRAY_BUFFER,new Float32Array(people.solid),context.DYNAMIC_DRAW);
  renderer.lengths.swing_companions = people.solid.length/10;
}
const allowModelMotionFrame = createWebFramePacer();
function animateSwingFrame(now) {
  modelMotionFrame = 0;
  const mesh = software ? softwareMesh : gpu?.mesh;
  const showingModel = !$('massingPhase').hidden;
  const companion = showingModel ? null : companionMotionViews.find(({ phase }) => !phase.hidden)?.scene();
  // Keep the same simulation across model views and let it pause when the project is being read or drawn.
  if (document.hidden || !(showingModel ? mesh : companion)) return;
  if (!allowModelMotionFrame(now)) {
    startModelMotion();
    return;
  }
  const dt = swingLast ? Math.max(0, Math.min(0.6, (now - swingLast) / 1000)) : 0;
  swingLast = now;
  const target = showingModel && mesh ? { mesh, context: gl, renderer: gpu, present: draw, massing: true } :
    companion?.renderer || now >= companionDrawAfter ? companion : null;
  if (companion?.mesh.dockStudy || companion?.focusedMotion) {
    swingElapsed = 0;
    if (target?.tick(now)) target.present();
    startModelMotion();
    return;
  }
  if ($('appWorking').hidden) {
    let changed = false;
    const swingRunning = state.animateSwing || state.simRunning || target?.seatedMotion,
      holdsSwing = !target?.seatedMotion && !state.simRunning &&
        occupancy?.people.some(a => a.rideSeat != null || a.rideQueued);
    swingElapsed = swingRunning && !holdsSwing ? swingElapsed + dt : 0;
    if (target && swingRunning && (target.seatedMotion || now - swingDrawLast >= (target.renderer ? 30 : 180))) {
      const ride = target.mesh.swingRide ?? model?.feature.ride;
      liveSwingClock += swingPlaybackStep(ride, swingElapsed);
      swingDrawLast = now;
      swingElapsed = 0;
      if (target.mesh.swingParts?.length) {
        const previous = target.mesh.swingRenderPose;
        rotateSwingMesh(target.mesh, target.context, target.renderer);
        const pose = target.mesh.swingRenderPose;
        if (state.showPeople && (pose.angle !== previous?.angle || pose.seatY !== previous?.seatY) &&
            occupancy?.people.some(a => a.rideSeat != null)) target.mesh.populationDirty = true;
        changed = true;
      }
    }
    if ((showingModel || companion) && occupancy && state.simRunning &&
        now - simDrawLast >= (target?.renderer ? 45 : 180)) {
      const elapsed = simLast ? Math.min(1.5, (now - simLast) / 1000) : 0;
      simLast = now;
      simDrawLast = now;
      // Interactive visitors see the displayed swing phase, even while their
      // movement is accelerated. Independent trials use simulation time.
      tickOccupancy(elapsed, companion?.simulationRate, liveSwingClock);
      if (target) {
        if (target.massing) {
          refreshPopulation();
          refreshPopulationReadout();
        } else if (target.mesh.explorePeople) target.mesh.populationDirty = true;
        else updateScenePopulation(target.mesh, target.context, target.renderer, target.cut, !Number.isFinite(target.cut));
        changed = true;
      }
    } else if (!state.simRunning || (!showingModel && !companion)) simLast = now;
    if ((target?.mesh.craneExchange || target?.mesh.craneMotion && (craneTravelStage(state.craneStage) || target.mesh.craneLogistics)) && !craneAnimation.paused &&
        now - craneAnimation.last >= (target.renderer ? (target.mesh.craneLogistics ? 85 : 40) : 180)) {
      const elapsed = craneAnimation.last ? Math.min(0.25, (now - craneAnimation.last) / 1000) : 0;
      craneAnimation.last = now;
      animateCraneMotion(target.mesh, elapsed, target.context, target.renderer);
      changed = true;
    }
    if (target?.tick?.(now)) changed = true;
    const weather = target?.mesh.siteLighting?.weather;
    if (weather && (weather.precipitation || weather.wind>.65) && now-(target.mesh.weatherFrame ?? 0)>=(target.renderer ? 35 : 180)) {
      target.mesh.weatherFrame = now;
      changed = true;
    }
    if (target?.mesh.populationDirty) {
      if (target.massing && occupancy) refreshPopulation();
      else updateScenePopulation(target.mesh,target.context,target.renderer,target.cut,!Number.isFinite(target.cut));
      changed = true;
    }
    if (changed) {
      const start = performance.now();
      target.present();
      if (!target.renderer && !target.massing) {
        const finished = performance.now();
        companionDrawAfter = finished + Math.max(155, (finished - start) * 1.2);
      }
    }
  } else simLast = now;
  startModelMotion();
}

// The freight gantry also runs as a public ride. Register its motion in the same view as the atrium swing.
function prepareCompanionMotion(mesh, placed, context, renderer, cut = Infinity, world = false) {
  mesh.daycarePopulation = true;
  if (world) mesh.motionPlacement = placed.sitePlan;
  if (model && (state.simRunning || state.showPeople || state.showAnimals))
    syncProjectOccupancy(siteWorkspace.designModel(model));
  prepareSwingMesh(mesh, placed.feature.ride);
  prepareCraneMotion(mesh, placed.crane);
  if (renderer) uploadWebGLMesh(context, renderer, mesh);
  updateScenePopulation(mesh, context, renderer, cut, !Number.isFinite(cut));
  startModelMotion();
}
// Editing adds hit targets to the view, separate from the architectural model and exports.
let programEditing = false;
function massingView() {
  return programEditing
    ? {
        ...state,
        programEditing,
        showRooms: true,
        showModules: true,
        showFacade: false,
        showRoofDeck: false,
        roof: false
      }
    : state;
}

function syncProgrammingHint(model) {
  const missing =
    Object.keys(state.roomPrograms).length +
    Object.keys(state.modulePrograms).length -
    model.rooms.filter((room) => Object.hasOwn(state.roomPrograms, room.editKey)).length -
    model.slots.filter((slot) => slot.editKey).length;
  $('programEditHint').textContent =
    'Click a room, module, or green dock to assign its program.' +
    (missing > 0 ? ' ' + missing + ' saved edits have no matching location in this layout.' : '');
}

// Bounds skip unrelated mesh groups before testing triangles on each pointer move.
function prepareProgramTargets(mesh) {
  mesh.programTargets = [];
  for (const [i, group] of mesh.groups.entries()) {
    const start = group.solid,
      end = mesh.groups[i + 1]?.solid ?? mesh.solid.length;
    if (start === end || group.layer === 'Reference') continue;
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (let offset = start; offset < end; offset += 10)
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], mesh.solid[offset + axis]);
        max[axis] = Math.max(max[axis], mesh.solid[offset + axis]);
      }
    mesh.programTargets.push({ start, end, min, max, pick: group.pick });
  }
}

function hitProgramBounds(origin, direction, target, nearest) {
  let enter = 0,
    exit = nearest;
  for (let axis = 0; axis < 3; axis++) {
    const start = origin[axis],
      step = direction[axis];
    if (Math.abs(step) < 1e-9) {
      if (start < target.min[axis] || start > target.max[axis]) return false;
      continue;
    }
    const a = (target.min[axis] - start) / step,
      b = (target.max[axis] - start) / step;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return false;
  }
  return true;
}

function pickMassingLocation(clientX, clientY) {
  const mesh = softwareMesh || gpu?.mesh;
  if (!mesh?.programTargets) return null;
  const bounds = canvas.getBoundingClientRect();
  const aspect = bounds.width / bounds.height,
    { back, right, up, target, half } = modelProjection(mesh, camera, aspect);
  const x = ((2 * (clientX - bounds.left)) / bounds.width - 1) * half * aspect;
  const y = (1 - (2 * (clientY - bounds.top)) / bounds.height) * half;
  const origin = back.map((value, i) => target[i] + value * 500 + right[i] * x + up[i] * y);
  const direction = back.map((value) => -value);
  let nearest = Infinity,
    selection = null;
  const vertex = (offset) => mesh.solid.slice(offset, offset + 3);
  // Intersect the rendered surfaces so an opaque object can occlude an editable one.
  for (const target of mesh.programTargets) {
    if (!hitProgramBounds(origin, direction, target, nearest)) continue;
    for (let offset = target.start; offset < target.end; offset += 30) {
      const a = vertex(offset),
        b = sub(vertex(offset + 10), a),
        c = sub(vertex(offset + 20), a);
      const h = cross(direction, c),
        determinant = dot(b, h);
      if (Math.abs(determinant) < 1e-8) continue;
      const s = sub(origin, a),
        u = dot(s, h) / determinant;
      if (u < 0 || u > 1) continue;
      const q = cross(s, b),
        v = dot(direction, q) / determinant;
      if (v < 0 || u + v > 1) continue;
      const distance = dot(c, q) / determinant;
      if (distance >= 0 && distance < nearest) {
        nearest = distance;
        selection = target.pick ? target : null;
      }
    }
  }
  return selection;
}

// Test the edit on the full layout before changing the visible model, occupancy or saved settings.
// The designer can change an individual room or dock while the solver tests area, neighbours and access.
function applyProgramEdit(selection, program) {
  const before = model;
  const original = state;
  const { room, slot } = selection;
  const adding = slot?.p === EMPTY;
  if (!Number.isInteger(program) || !PROGRAMS[program]) return 'Select a valid program.';
  if (room && before.marineHall && program === FIREHALL) return 'The marine hall contains the permanent Firehall programme.';
  if (slot?.blocked) return 'This dock is reserved for another building feature.';
  if (room?.id === program || slot?.p === program) return '';
  state = {
    ...state,
    roomPrograms: { ...state.roomPrograms },
    modulePrograms: { ...state.modulePrograms }
  };
  let key;
  if (room) {
    key = room.editKey;
    state.roomPrograms[key] = program;
  } else {
    key = slot.editKey || [before.slotN, slot.f, slot.j].join(':');
    const prior = state.modulePrograms[key];
    state.modulePrograms[key] = { program, from: prior ? prior.from : adding ? null : slot.p };
    if (adding) state.modules = Math.min(300, Math.max(state.modules, before.count + 1));
  }

  let error = '';
  let candidate;
  try {
    candidate = derive();
    const updatedRoom = room && candidate.rooms.find((entry) => entry.editKey === key);
    const updatedSlot = slot && candidate.slots.find((entry) => entry.editKey === key);
    if (adding && candidate.count <= before.count) {
      error = 'No additional module fits within the current area cap and dock reservations.';
    } else if (slot && program === FIREHALL && !updatedSlot) {
      error = 'This Firehall dock needs a compatible dock on each floor below it.';
    } else if (room ? updatedRoom?.id !== program : updatedSlot?.p !== program) {
      error = 'The selected location is unavailable in the recalculated layout.';
    } else if (
      before.rooms.some(
        (room) =>
          original.roomPrograms[room.editKey] !== undefined &&
          !candidate.rooms.some((next) => next.editKey === room.editKey)
      ) ||
      before.slots.some(
        (slot) => slot.editKey && !candidate.slots.some((next) => next.editKey === slot.editKey)
      )
    ) {
      error = 'This change would displace a room or module you already edited.';
    } else if (candidate.total > state.areaCap + 1e-5) {
      error = 'This edit would exceed the enclosed area cap.';
    } else if (
      candidate.repelConflicts > before.repelConflicts ||
      (updatedSlot && candidate.conflictingSlots.has(updatedSlot.i)) ||
      (updatedRoom &&
        candidate.rooms.some(
          (other) => programsRepel(program, other.id) && roomsAreNeighbors(updatedRoom, other)
        ))
    ) {
      error = 'That placement conflicts with a same-floor Repel relationship.';
    } else if (candidate.lobby.area) {
      const graph = buildNavigation(candidate);
      const node = updatedSlot
        ? graph.nodes.find((node) => node.slot === updatedSlot.i)
        : graph.nodes.find(
            (node) =>
              node.f === updatedRoom.f &&
              node.program === program &&
              node.cell?.start === updatedRoom.start
          );
      if (!node || graph.entry == null || !shortestPath(graph, graph.entry, node.id, 'human'))
        error = 'The edited space needs a reachable route from the entrance.';
    }
  } catch (e) {
    error = 'The solver could not fit this edit into the current layout.';
  }
  if (error) state = original;
  else update();
  return error;
}

function programLocationLabel({ room, slot }) {
  const program = P[room?.id ?? slot.p]?.name;
  const level = 'L' + ((room?.f ?? slot.f) + 1);
  if (room) return level + ' · Room ' + (model.rooms.indexOf(room) + 1) + ' · ' +
    (coreProgrammePlans(model).get(room)?.name ?? program);
  const plan = slot.p >= 0 && furnishedModulePlan(model, slot, materialWorkspace.assignments(), model.seed);
  return level + ' · Dock ' + (slot.j + 1) + ' · ' + (plan?.roomName || program || 'Available for a module');
}

function initProgrammingEditor() {
  const toggle = $('editProgramming');
  const dialog = $('programDialog');
  const programs = $('programChoice');
  const feedback = $('programFeedback');
  const label = $('programHoverLabel');
  let hoverFrame = 0;
  let hoverPoint = null;
  let selection = null;
  let pointerStart = null;
  PROGRAMS.forEach((program, id) => programs.add(new Option(program.name, id)));

  function clearHover() {
    hoverPoint = null;
    label.hidden = true;
    const mesh = softwareMesh || gpu?.mesh;
    if (mesh?.programPreview) {
      mesh.programPreview = null;
      draw();
    }
  }

  function scheduleHover(event) {
    if (!programEditing || event.pointerType === 'touch' || event.buttons || dialog.open) {
      clearHover();
      return;
    }
    hoverPoint = [event.clientX, event.clientY];
    if (hoverFrame) return;
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = 0;
      if (!hoverPoint || !programEditing || dialog.open) return;
      const hit = pickMassingLocation(...hoverPoint);
      if (!hit) {
        clearHover();
        return;
      }
      const mesh = softwareMesh || gpu?.mesh;
      if (mesh.programPreview !== hit) {
        mesh.programPreview = hit;
        draw();
      }
      const bounds = canvas.getBoundingClientRect();
      label.textContent = programLocationLabel(hit.pick);
      label.hidden = false;
      const [x, y] = hoverPoint;
      label.style.left =
        Math.max(6, Math.min(x - bounds.left + 12, bounds.width - label.offsetWidth - 6)) + 'px';
      label.style.top =
        (y - bounds.top + label.offsetHeight + 16 < bounds.height
          ? y - bounds.top + 13
          : Math.max(6, y - bounds.top - label.offsetHeight - 10)) + 'px';
    });
  }

  function openEditor(pick) {
    clearHover();
    selection = { pick, model };
    const { room, slot } = pick;
    const id = room?.id ?? slot.p;
    $('programSelection').textContent = programLocationLabel(pick);
    programs.value = PROGRAMS[id] ? String(id) : '0';
    $('applyProgram').textContent = slot?.p === EMPTY ? 'Add module' : 'Apply program';
    feedback.textContent = '';
    dialog.showModal();
  }

  toggle.onclick = () => {
    clearHover();
    programEditing = !programEditing;
    toggle.setAttribute('aria-pressed', String(programEditing));
    $('programEditHint').hidden = !programEditing;
    $('orbitHint').hidden = programEditing;
    if (programEditing) syncProgrammingHint(model);
    canvas.classList.toggle('program-picking', programEditing);
    refreshView();
  };
  $('cancelProgram').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (!dialog.open) selection = null;
  });
  $('programForm').onsubmit = (event) => {
    event.preventDefault();
    // A recalculated model has new room and dock identities.
    if (!selection || pending || model !== selection.model) {
      feedback.textContent = 'The layout changed. Close this editor and select the location again.';
      return;
    }
    const error = applyProgramEdit(selection.pick, Number(programs.value));
    if (error) feedback.textContent = error;
    else dialog.close();
  };
  canvas.addEventListener('pointermove', scheduleHover);
  canvas.addEventListener('wheel', scheduleHover, { passive: true });
  canvas.addEventListener('pointerleave', clearHover);
  canvas.addEventListener('pointerdown', (event) => {
    clearHover();
    pointerStart =
      programEditing && event.isPrimary && event.button === 0
        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
        : null;
  });
  canvas.addEventListener('pointerup', (event) => {
    const start = pointerStart;
    pointerStart = null;
    if (
      !programEditing ||
      !start ||
      start.id !== event.pointerId ||
      Math.hypot(start.x - event.clientX, start.y - event.clientY) > 5
    )
      return;
    // Pick against the latest layout if a field edit queued a rebuild.
    if (pending) update();
    const selected = pickMassingLocation(event.clientX, event.clientY);
    if (selected) openEditor(selected.pick);
  });
  canvas.addEventListener('pointercancel', () => {
    clearHover();
    pointerStart = null;
  });
}
// The same placed programme graph supplies the live score and the occupants visible in other studies.
function syncProjectOccupancy(placed) {
  if (
    !occupancy ||
    occupancy.m !== placed ||
    occupancy.graph.filterMode !== atriumFilterMode() ||
    (occupancy.people.length !== state.visitorCount && occupancy.graph.entry != null)
  ) {
    occupancy = makeLiveOccupancy(placed);
    simLast = 0;
  }
}

// Check presentation inputs when Massing opens, including finishes changed in another study.
let massingSiteRevision, massingAppearance, massingMeshDirty = true;
function refreshDeferredMassing() {
  if (!model || $('massingPhase').hidden) return false;
  if (!massingMeshDirty && massingSiteRevision === siteWorkspace.revision &&
      massingAppearance === JSON.stringify(materialWorkspace.assignments())) return false;
  upload(model);
  return true;
}

function upload(m) {
  syncMassingSchedule(m);
  initGL();
  const placed = siteWorkspace.designModel(m);
  $('canalAtriumInfo').textContent = canalAtriumDescription(placed.sitePlan?.canalAtrium);
  massingSiteRevision = siteWorkspace.revision;
  massingMeshDirty = false;
  syncProjectOccupancy(placed);
  $('programHoverLabel').hidden = true;
  const siteStatus = $('designSiteStatus');
  siteStatus.hidden = placed === m;
  if (placed !== m) {
    const { wetBays, contextBays, canalArea } = m.siteGeometry,
      { terrain, floor, boatBay, lowerRooms } = placed.sitePlan,
      extra = lowerRooms.reduce((area, room) => area + room.area, 0);
    siteStatus.textContent = `West Village placement linked. Ground floor at ${(terrain.datum + floor).toFixed(1)} m.` +
      (wetBays.size ? ` ${wetBays.size} ground-floor docks reserved over water.` : '') +
      (contextBays?.size ? ` ${contextBays.size} dock positions reserved for site context.` : '') +
      (canalArea > 0.5 ? ` ${fmt(canalArea)} m² of ground floor opens to water.` : '') +
      (boatBay ? ` The connected marine hall supplies ${fmt(boatBay.area)} m² of permanent Firehall programme.` : '') +
      (extra > 0.5 ? ` ${fmt(extra)} m² of additional site programme outside the area budget.` : '');
  }
  const view = { ...massingView(), liveCraneCycle: true }, assignments = materialWorkspace.assignments();
  massingAppearance = JSON.stringify(assignments);
  const variations = assignments.moduleDesign?.enabled ? { assignments, view, programColors: true, liveMotion: true } : null,
    // Massing shows the canal footprint without its concrete detail or paint layers.
    mesh = siteWorkspace.composeDesign(buildMesh(placed, false, view, variations, assignments), m,
      { canalWallDetail: false, canalGraffiti: false });
  if (programEditing) prepareProgramTargets(mesh);
  if (software) {
    softwareMesh = mesh;
    prepareSwingMesh(softwareMesh);
    prepareCraneMotion(softwareMesh, placed.crane);
    refreshPopulation();
    refreshPopulationReadout();
    drawSoftware();
    startModelMotion();
    return;
  }
  if (!gl || !gpu) return;
  prepareSwingMesh(mesh);
  prepareCraneMotion(mesh, placed.crane);
  uploadWebGLMesh(gl, gpu, mesh);
  refreshPopulation();
  refreshPopulationReadout();
  draw();
  startModelMotion();
}
const draw = limitWebPaint(paintMassing);
function paintMassing() {
  if ($('massingPhase').hidden) return;
  if (software) {
    drawSoftware();
    return;
  }
  paintWebGL(canvas, gl, gpu, camera);
}

function releaseWebGLCity(gl, renderer) {
  if (!renderer.city) return;
  const { buffer } = renderer.city;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, 0, gl.STATIC_DRAW);
  gl.deleteBuffer(buffer);
  renderer.city = null;
}

// The static city uses its own packed buffer, so site edits and animated rides
// can update the district without re-uploading the surrounding neighbourhoods.
function uploadWebGLCity(gl, gpu, terrain, registration, winter, stock) {
  const mesh = meshBuilder(), chunks = [], cells = [];
  let count = 0;
  drawCalgaryContext(mesh,terrain,registration,winter,stock,() => {
    const {solid,groups} = mesh;
    for (const [i,group] of groups.entries()) {
      const from = group.solid, to = groups[i+1]?.solid ?? solid.length, size = (to-from)/10;
      // The opaque river hides its bed. Keeping it away from the far depth buffer avoids speckling.
      if (!size || group.cityBelowWater) continue;
      // Keep full-precision positions and pack the opaque city's normals, finish and RGB.
      const bytes = new ArrayBuffer(size*20), floats = new Float32Array(bytes),
        signed = new Int8Array(bytes), unsigned = new Uint8Array(bytes),
        min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
      for (let at=from, vertex=0; at<to; at+=10, vertex++) {
        const word = vertex*5, byte = vertex*20;
        for (let axis=0; axis<3; axis++) {
          const p = solid[at+axis];
          floats[word+axis] = p;
          if (p<min[axis]) min[axis] = p;
          if (p>max[axis]) max[axis] = p;
          signed[byte+12+axis] = Math.round(127*solid[at+3+axis]);
          unsigned[byte+16+axis] = Math.round(255*clamp(solid[at+6+axis],0,1));
        }
        unsigned[byte+15] = group.cityFinish ?? 0;
      }
      chunks.push(bytes);
      const center = group.cityCenter ? min.map((value,axis)=>(value+max[axis])/2) : null,
        radius = center ? Math.hypot(...sub(max,center)) : Infinity;
      cells.push({ start:count,count:size,center,radius,range:group.cityRange,name:group.name });
      count += size;
    }
    solid.length = groups.length = 0;
  });
  const buffer = gpu.city?.buffer ?? gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,count*20,gl.STATIC_DRAW);
  if (gl.getBufferParameter(gl.ARRAY_BUFFER,gl.BUFFER_SIZE) !== count*20) {
    gl.deleteBuffer(buffer);
    gpu.city = null;
    throw new Error('The browser could not allocate the Calgary context.');
  }
  let offset = 0;
  for (const chunk of chunks) {
    gl.bufferSubData(gl.ARRAY_BUFFER,offset,new Uint8Array(chunk));
    offset += chunk.byteLength;
  }
  gpu.city = { buffer, visible:true, cells };
}

function paintWebGL(
  canvas,
  gl,
  gpu,
  camera,
  viewport = canvas,
  dpr = Math.min(2, window.devicePixelRatio || 1)
) {
  if (!gl || !gpu?.mesh) return;
  const { atriumFins, atriumFinRevision } = gpu.mesh;
  if (atriumFins && gpu.atriumFinRevision !== atriumFinRevision) {
    for (const [kind, stride] of [['solid', 120], ['lines', 20]]) {
      const at = atriumFins[kind];
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.buffers[kind]);
      gl.bufferSubData(gl.ARRAY_BUFFER, at * 4,
        new Float32Array(gpu.mesh[kind].slice(at, at + atriumFins.blades.length * stride)));
    }
    gpu.atriumFinRevision = atriumFinRevision;
  }
  const w = Math.max(1, Math.round(viewport.clientWidth * dpr)),
    h = Math.max(1, Math.round(viewport.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const light = gpu.mesh.renderLighting;
  const district = gpu.mesh.siteLighting;
  if (district) gl.clearColor(...district.sky, 1);
  else if (light) {
    const sky = 0.17 + 0.75 * light.daylight;
    gl.clearColor(sky * 0.97, sky, sky * 1.03, 1);
  }
  gl.viewport(0, 0, w, h);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | (gpu.stencil ? gl.STENCIL_BUFFER_BIT : 0));
  const aspect = w / h,
    perspective = camera.eye,
    { back, right, up, target, half } = perspective
      ? { ...(camera.basis ?? orbitBasis(camera)), target: camera.eye, half: Math.tan((camera.fov ?? 60) * Math.PI / 360) }
      : modelProjection(gpu.mesh, camera, aspect);
  const weather = district?.weather, seconds = performance.now()/1000;
  if (weather) drawWebWeatherSky(gl,gpu,{back,right,up,half,perspective,aspect,target},seconds);
  gl.useProgram(gpu.p);
  const u = gpu.u;
  gl.uniform4f(u.uWeather,weather?.haze ?? 0,weather?.wind ?? 0,seconds*(weather?.wind ?? 0)*.13,seconds%128);
  gl.uniform3fv(u.uWeatherSky,district?.sky ?? [0,0,0]);
  const moduleLight = gpu.mesh.moduleLights;
  gl.activeTexture(gl.TEXTURE3);
  gl.uniform1i(u.uModuleLightField,3);
  gl.uniform2f(u.uModuleGrid,moduleLight?.width ?? 1,moduleLight?.rows ?? 1);
  if (!gpu.moduleLightField) {
    gpu.moduleLightField = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,gpu.moduleLightField);
    for (const name of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,name,gl.NEAREST);
    for (const name of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,name,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  }
  gl.bindTexture(gl.TEXTURE_2D,gpu.moduleLightField);
  if (moduleLight && (gpu.moduleLightSource !== moduleLight || gpu.moduleLightRevision !== moduleLight.revision)) {
    if (gpu.moduleLightSource !== moduleLight)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,moduleLight.width,moduleLight.rows,0,gl.RGBA,gl.UNSIGNED_BYTE,moduleLight.output);
    else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,moduleLight.width,moduleLight.rows,gl.RGBA,gl.UNSIGNED_BYTE,moduleLight.output);
    gpu.moduleLightSource = moduleLight;
    gpu.moduleLightRevision = moduleLight.revision;
  }
  gl.uniform1f(u.uSurfaceScale,gpu.mesh.renderSurfaces ? h/(2*half) : 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D,gpu.finishAtlas ?? null);
  gl.uniform1i(u.uFinishAtlas,1);
  const study = gpu.mesh.dockStudy, shadow = !study && gpu.preciseCoordinates && gpu.mesh.renderSunMap,
    shadowControls = shadow ? [shadow.scale/shadow.size,1/shadow.size,1/(2*shadow.range),0] : [0,0,0,0];
  gl.activeTexture(gl.TEXTURE2);
  if (shadow && gpu.sunMap !== shadow) {
    gpu.sunMap = shadow;
    gpu.sunDepth ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,gpu.sunDepth);
    for (const name of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,name,gl.NEAREST);
    for (const name of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,name,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE_ALPHA,shadow.size,shadow.size,
      0,gl.LUMINANCE_ALPHA,gl.UNSIGNED_BYTE,shadow.packed);
  }
  gl.bindTexture(gl.TEXTURE_2D,shadow ? gpu.sunDepth : null);
  gl.uniform1i(u.uSunDepth,2);
  if (shadow) {
    gl.uniform3fv(u.uShadowOrigin,shadow.origin);
    gl.uniform3fv(u.uShadowRight,shadow.right);
    gl.uniform3fv(u.uShadowUp,shadow.up);
    gl.uniform3fv(u.uShadowSun,shadow.sun);
  }
  gl.uniform4fv(u.uShadowData,shadowControls);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform4f(u.uSiteSun, ...(district?.direction ?? [0, 1, 0]), district ? 1 : 0);
  gl.uniform4f(u.uSiteLight, district?.ambient ?? 1, district?.direct ?? 0, district?.darkness ?? 0, 0);
  gl.uniform3fv(u.uSiteColor, district?.color ?? [1, 1, 1]);
  const lightingControls = light ? [1,light.daylight,light.interior,light.roofTransmission ?? 1] : [0,0,0,1];
  gl.uniform4fv(u.uLightControls,lightingControls);
  if (light) {
    gl.uniform4f(u.uLightGeometry, light.radius, light.outer, light.base, light.top);
    gl.uniform4f(u.uLightData, light.extent, light.pitch, light.levels, light.size);
    gl.uniform3fv(u.uLightOrigin, light.placement?.origin ?? [0, 0, 0]);
    gl.uniform3f(u.uLightFrame, light.placement?.cos ?? 1, light.placement?.sin ?? 0, Number(light.siteLit));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, gpu.lightField);
    gl.uniform1i(u.uLightField, 0);
  }
  gl.uniform3fv(u.uTarget, target);
  gl.uniform3fv(u.uRight, right);
  gl.uniform3fv(u.uUp, up);
  gl.uniform3fv(u.uBack, back);
  gl.uniform2f(u.uScale, 1 / (half * aspect), 1 / half);
  // The district terrain extends well beyond the building-scale depth range.
  // Leave the smaller range in place for the closer assembly views.
  const { extent, H } = gpu.mesh,
    [pivotX, , pivotZ] = modelViewPivot(gpu.mesh),
    depth = Math.hypot(extent + Math.abs(pivotX), extent + Math.abs(pivotZ), H) + 32;
  gl.uniform1f(u.uDepth, Math.max(500, depth));
  const city = gpu.city?.visible ? gpu.city : null;
  const far = city ? 12100 : 2600, near = 0.065;
  if (city && !perspective) gl.uniform1f(u.uDepth,Math.max(far,depth));
  gl.uniform3f(u.uLens, Number(Boolean(perspective)), (far + near) / (far - near), 2 * far * near / (far - near));
  gl.uniform4f(u.uTint, 0, 0, 0, 0);
  gl.uniform4f(u.uCrowd,0,0,0,1);
  function bindBatch(k,buffer = gpu.buffers[k]) {
    if (k === 'solid' && gpu.mesh.finishCoordinates) {
      gl.bindBuffer(gl.ARRAY_BUFFER,gpu.surfaceBuffers.uv);
      gl.enableVertexAttribArray(gpu.at.aMappedUV);
      gl.vertexAttribPointer(gpu.at.aMappedUV,2,gl.FLOAT,false,0,0);
    } else {
      gl.disableVertexAttribArray(gpu.at.aMappedUV);
      gl.vertexAttrib2f(gpu.at.aMappedUV,-4096,0);
    }
    const finish = gpu.mesh.renderSurfaces && gpu.surfaceBuffers[k];
    if (finish) {
      gl.bindBuffer(gl.ARRAY_BUFFER,finish);
      gl.enableVertexAttribArray(gpu.at.aFinish);
      gl.vertexAttribPointer(gpu.at.aFinish,1,gl.UNSIGNED_BYTE,false,0,0);
    } else {
      gl.disableVertexAttribArray(gpu.at.aFinish);
      gl.vertexAttrib1f(gpu.at.aFinish,0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [key, size, offset] of [
      ['aPosition', 3, 0],
      ['aNormal', 3, 12],
      ['aColor', 4, 24]
    ]) {
      gl.enableVertexAttribArray(gpu.at[key]);
      gl.vertexAttribPointer(gpu.at[key], size, gl.FLOAT, false, 40, offset);
    }
  }
  function batch(k, mode, offset = 0, count = gpu.lengths[k]) {
    if (!count) return;
    bindBatch(k);
    gl.drawArrays(mode, offset, count);
  }
  function drawScene(kind, mode) {
    if (study) {
      bindBatch(kind);
      for (const [start,end] of study.ranges[kind])
        gl.drawArrays(mode,start/10,(end-start)/10);
      return;
    }
    const ranges = gpu.mesh.perspectiveRanges?.[kind];
    if (!ranges) return batch(kind, mode);
    for (const { start,count } of exploreVisibleRanges(ranges,target,{ back,right,up },aspect,half,Boolean(perspective)))
      batch(kind,mode,start,count);
  }
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1, 1);
  if (city) {
    gl.uniform4f(u.uLightControls,0,0,0,1);
    gl.uniform4f(u.uShadowData,0,0,0,0);
    gl.disableVertexAttribArray(gpu.at.aMappedUV);
    gl.vertexAttrib2f(gpu.at.aMappedUV,-4096,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,city.buffer);
    for (const [name,size,type,normalized,offset] of [
      ['aPosition',3,gl.FLOAT,false,0], ['aNormal',3,gl.BYTE,true,12],
      ['aFinish',1,gl.UNSIGNED_BYTE,false,15], ['aColor',3,gl.UNSIGNED_BYTE,true,16]
    ]) {
      gl.enableVertexAttribArray(gpu.at[name]);
      gl.vertexAttribPointer(gpu.at[name],size,type,normalized,20,offset);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const sx = half*aspect, dx = Math.hypot(sx,1), dy = Math.hypot(half,1);
    for (const {start,count,center,radius,range} of city.cells) {
      let opacity = 1;
      if (center) {
        const relative = sub(center,target), distance = Math.hypot(relative[0],relative[2]),
          horizontal = Math.abs(dot(relative,right));
        if (distance >= range+400) continue;
        if (perspective) {
          const depth = -dot(relative,back);
          if (depth+radius < near || horizontal > sx*depth+dx*radius ||
              Math.abs(dot(relative,up)) > half*depth+dy*radius) continue;
        } else if (horizontal > sx+radius || Math.abs(dot(relative,up)) > half+radius) continue;
        opacity = 1-clamp((distance-range+400)/800,0,1);
      }
      gl.uniform4f(u.uCrowd,0,0,0,opacity);
      gl.drawArrays(gl.TRIANGLES,start,count);
    }
    gl.uniform4f(u.uCrowd,0,0,0,1);
    gl.uniform4fv(u.uLightControls,lightingControls);
    gl.uniform4fv(u.uShadowData,shadowControls);
    gl.disable(gl.BLEND);
  }
  const preview = gpu.mesh.programPreview;
  if (preview) {
    const start = preview.start / 10,
      end = preview.end / 10;
    batch('solid', gl.TRIANGLES, 0, start);
    gl.uniform4fv(u.uTint, PROGRAM_PREVIEW_TINT);
    batch('solid', gl.TRIANGLES, start, end - start);
    gl.uniform4f(u.uTint, 0, 0, 0, 0);
    batch('solid', gl.TRIANGLES, end, gpu.lengths.solid - end);
  } else drawScene('solid', gl.TRIANGLES);
  if (study) {
    const buffer = gpu.buffers.dock_study ??= gl.createBuffer();
    if (gpu.dockStudyVertices !== study.vertices) {
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,study.vertices,gl.DYNAMIC_DRAW);
      gpu.dockStudyVertices = study.vertices;
    }
    batch('dock_study',gl.TRIANGLES,0,study.vertices.length/10);
  }
  batch('agent_solid', gl.TRIANGLES);
  batch('swing_companions', gl.TRIANGLES);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  drawScene('lines', gl.LINES);
  batch('agent_lines', gl.LINES);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  if (perspective && gpu.lengths.crowd) {
    const visible = [];
    for (const person of gpu.crowd) {
      const position = sub(person.point,target), distance = -dot(position,back), margin = 3.6;
      if (distance > -margin && Math.abs(dot(position,right)) < distance*half*aspect+margin &&
          Math.abs(dot(position,up)) < distance*half+margin) visible.push({ person,distance });
    }
    visible.sort((a,b)=>a.distance-b.distance);
    bindBatch('crowd');
    if (gpu.stencil) {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
    } else gl.enable(gl.CULL_FACE);
    // One silhouette per figure. Its trailing surface fades in the direction of travel.
    if (gpu.stencil) gl.stencilFunc(gl.NOTEQUAL,1,255);
    for (const { person } of visible) {
      const [x,y,z] = person.trail;
      gl.uniform3fv(u.uCrowdPivot,person.point);
      gl.uniform4f(u.uCrowd,x,y,z,0.65);
      gl.drawArrays(gl.TRIANGLES,person.start/10,(person.end-person.start)/10);
    }
    if (gpu.stencil) gl.disable(gl.STENCIL_TEST);
    else gl.disable(gl.CULL_FACE);
    gl.uniform4f(u.uCrowd,0,0,0,1);
  }
  drawScene('glass', gl.TRIANGLES);
  if (weather?.precipitation)
    drawWebPrecipitation(gl,gpu,{back,right,up,target,half,aspect,perspective,far,near,depth:Math.max(500,depth)},seconds,dpr);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
}
const DETAIL_CAMERA_ZOOM = 0.012;

// Model canvases share pointer gestures and camera presets across workspaces.
function bindModelCamera({
  canvas, getCamera, getMesh, onChange, buttons, panLimit = 180,
  minimumZoom = 0.06, minimumFrameHeight = 0, zoomToPointer = false, enabled = () => true
}) {
  const pointers = new Map();
  const topView = Math.PI / 2;
  function setZoom(camera, zoom, x, y) {
    const mesh = (zoomToPointer || minimumFrameHeight) && getMesh(),
      bounds = mesh && canvas.getBoundingClientRect(),
      frameHeight = bounds?.width && bounds.height ? 2 * baseViewHalf(mesh, camera, bounds.width / bounds.height) : 0,
      // A detail remains the same physical size whether the view starts at the building or whole district.
      floor = minimumFrameHeight && frameHeight ? minimumFrameHeight / frameHeight : minimumZoom,
      next = clamp(zoom, floor, 3);
    if (zoomToPointer && frameHeight && next !== camera.zoom) {
      const { left, top, width, height } = bounds;
      const shift = frameHeight * (camera.zoom - next) / height;
      // Keep the point under the cursor or pinch midpoint at the same screen position.
      camera.panX = clamp((camera.panX ?? 0) + (x - left - width / 2) * shift, -panLimit, panLimit);
      camera.pan = clamp(camera.pan + (top + height / 2 - y) * shift, -panLimit, panLimit);
    }
    camera.zoom = next;
  }
  function pan(camera, dx, dy) {
    const height = Math.max(1, canvas.clientHeight),
      mesh = getMesh(),
      half = mesh ? baseViewHalf(mesh, camera, canvas.clientWidth / height) : 100,
      metresPerPixel = (2 * half * camera.zoom) / height;
    camera.panX = clamp((camera.panX ?? 0) - dx * metresPerPixel, -panLimit, panLimit);
    camera.pan = clamp(camera.pan + dy * metresPerPixel, -panLimit, panLimit);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!enabled() || pointers.size === 2 || (event.button !== 0 && event.button !== 2)) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, pan: event.button === 2 });
  });
  canvas.addEventListener('pointermove', (event) => {
    const old = pointers.get(event.pointerId);
    if (!old || !enabled()) return;
    const next = { x: event.clientX, y: event.clientY, pan: old.pan },
      dx = next.x - old.x,
      dy = next.y - old.y,
      camera = getCamera();
    if (pointers.size === 2) {
      // Each event moves one finger, so the midpoint travels half that distance.
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1],
        before = Math.hypot(old.x - other.x, old.y - other.y),
        after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before > 0 && after > 0)
        setZoom(camera, (camera.zoom * before) / after, (old.x + other.x) / 2, (old.y + other.y) / 2);
      pan(camera, dx / 2, dy / 2);
    } else if (old.pan) pan(camera, dx, dy);
    else {
      camera.az += 0.009 * dx;
      camera.el = clamp(camera.el + 0.008 * dy, 0, topView);
    }
    pointers.set(event.pointerId, next);
    onChange();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(type, (event) => pointers.delete(event.pointerId));
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (!enabled()) return;
      event.preventDefault();
      const camera = getCamera();
      setZoom(camera, camera.zoom * Math.exp(event.deltaY * 0.001), event.clientX, event.clientY);
      onChange();
    },
    { passive: false }
  );

  const views = {
    axo: (camera) => Object.assign(camera, { az: -0.84, el: 0.57 }),
    plan: (camera) => Object.assign(camera, { az: getMesh()?.northAzimuth ?? -Math.PI / 2, el: topView }),
    side: (camera) => {
      camera.el = 0;
    },
    fit: (camera) => fitModel(getMesh(), camera, canvas)
  };
  for (const [view, id] of Object.entries(buttons))
    $(id).onclick = () => {
      if (!enabled()) return;
      views[view](getCamera());
      onChange();
    };
}

bindModelCamera({
  canvas,
  getCamera: () => camera,
  getMesh: () => softwareMesh || gpu?.mesh,
  onChange: () => {
    draw();
    queueSave();
  },
  minimumZoom: DETAIL_CAMERA_ZOOM,
  zoomToPointer: true,
  buttons: { axo: 'axo', plan: 'plan', side: 'side', fit: 'fit' }
});
new ResizeObserver(draw).observe(canvas);
function warning(id, msg) {
  const el = $(id);
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}
const viewKeys = {
  viewXray: 'xray',
  viewRooms: 'showRooms',
  viewModules: 'showModules',
  viewModuleCutPlans: 'moduleCutPlans',
  viewFacade: 'showFacade',
  viewRoof: 'showRoofDeck',
  viewSwing: 'animateSwing',
  viewPeople: 'showPeople',
  viewAnimals: 'showAnimals',
  viewSim: 'simRunning'
};
for (const [id, key] of Object.entries(viewKeys))
  $(id).onclick = () => {
    state[key] = !state[key];
    refreshView();
    renderCrossScore();
  };
let finishScheduledUpdate;
function update(options) {
  if (pending) cancelAnimationFrame(pending);
  pending = 0;
  const finish = finishScheduledUpdate;
  finishScheduledUpdate = null;
  try {
    rebuildDesign(options);
  } finally {
    finish?.();
  }
}

// Recalculate the model, synchronize the controls and readouts, and schedule an autosave.
function rebuildDesign({ preserveAllocation = false, notifyViews = true, deferMassing = false } = {}) {
  const R = Math.sqrt(state.footprint / Math.PI);
  $('ringWidth').max = state.autoCore
    ? 35
    : Math.max(0.5, Math.min(35, Math.floor((R - 3) * 2) / 2));
  $('ringWidth').min = state.autoCore ? 5 : Math.min(5, +$('ringWidth').max);
  state.ringWidth = clamp(state.ringWidth, +$('ringWidth').min, +$('ringWidth').max);
  syncControls();
  syncMassingViewButtons();
  model = derive();
  if (!preserveAllocation && state.allocationMoves.length && !model.allocationApplied) {
    state.allocationMoves = [];
    setOptimizationStatus('The updated design cleared the saved allocation exchanges.');
  }
  if (programEditing) syncProgrammingHint(model);
  refreshTrialDashboard();
  const m = model;
  refreshCraneControls(m);
  const c = m.feature.climbing,
    s = m.feature.slide;
  $('climbSize').textContent = c
    ? c.width.toFixed(1) + ' m × ' + c.height.toFixed(1) + ' m'
    : m.siteGeometry && state.climbWidth ? 'No dry landing' : 'Off';
  $('climbBlocked').textContent = c ? c.blocked.size + ' slots' : '0 slots';
  $('climbClearance').textContent = s?.climbCrossing
    ? s.climbClearance.toFixed(1) + ' m (conceptual)'
    : c && s
      ? 'No crossing'
      : '—';
  $('roofPublic').textContent = fmt(m.roofPlan.publicArea) + ' m²';
  const twoStoreyPavilions = m.roofPlan.pavilions.filter((pavilion) => pavilion.upper).length;
  $('roofRetail').textContent =
    m.roofPlan.pavilions.length +
    ' / ' +
    fmt(m.roofPlan.retailArea) +
    ' m²' +
    (twoStoreyPavilions ? ' · ' + twoStoreyPavilions + ' two-storey' : '');
  $('roofService').textContent = fmt(m.roofPlan.serviceArea) + ' m²';
  $('slideConnections').textContent = m.feature.slide
    ? m.feature.slide.connections.length + ' direct landings'
    : '—';
  if (state.autoCore || m.manualClamped) {
    $('footprint').value = Math.PI * m.R * m.R;
    $('footprintOut').textContent = fmt(Math.PI * m.R * m.R) + ' m²';
    $('footprint').closest('.field').querySelector('.num-edit').value = Math.round(
      Math.PI * m.R * m.R
    );
  }
  $('actualWidth').textContent = m.width.toFixed(2) + ' m';
  $('wallThickness').textContent = Math.round(facadeThickness(m) * 1000) + ' mm';
  $('corridorActual').textContent = m.circulation.width.toFixed(2) + ' m';
  const bridgeInfo = $('bridgeInfo');
  const bridges = m.circulation.bridges.length,
    stairCount = m.circulation.stairs?.length ?? 0;
  bridgeInfo.hidden = state.atriumBridges === 'off';
  bridgeInfo.textContent = state.floors === 1
    ? 'Atrium bridges need an upper floor.'
    : `${bridges} of ${state.floors - 1} upper floors bridged · ${stairCount} down ${stairCount === 1 ? 'stair' : 'stairs'}`;
  $('corridorArea').textContent = fmt(m.circulation.corridorArea) + ' m²';
  $('elevatorArea').textContent = fmt(m.circulation.elevatorArea) + ' m²';
  $('hubArea').textContent = fmt(m.circulation.hubArea) + ' m²';
  $('hubCount').textContent = m.circulation.hubs.length;
  // Read out the shared rooms separately so a topology preference can be compared with what actually fits.
  const hubPairs = [];
  for (let i = 0; i < 5; i++)
    for (let j = i + 1; j < 5; j++)
      if (relationMode(i, j) === 'attract') {
        const n = m.circulation.hubs.filter(
          (h) => relationKey(...h.pair) === relationKey(i, j)
        ).length;
        hubPairs.push({ i, j, n });
      }
  $('hubCoverage').textContent = hubPairs.filter((p) => p.n > 0).length + ' / ' + hubPairs.length;
  $('hubPairs').innerHTML = hubPairs.length
    ? hubPairs
        .map(
          (p) =>
            `<div class="readout" style="font-size:11px"><span>${PROGRAMS[p.i].short} + ${PROGRAMS[p.j].short}</span><b style="color:${p.n ? '#47866a' : '#a06b40'}">${p.n ? p.n + ' shared' : 'No shared hub'}</b></div>`
        )
        .join('')
    : '<p class="hint">No pairs set to attract.</p>';
  $('circulationArea').textContent = fmt(m.circulation.total) + ' m²';
  warning(
    'circulationWarning',
    [
      m.circulation.width < state.corridorWidth - 0.02
        ? 'Corridor width reduced to fit the narrow ring.'
        : '',
      m.lobby.voidArea
        ? 'Level 2 galleries keep the outer corridor connected across both lobby atriums.'
        : ''
    ]
      .filter(Boolean)
      .join(' ')
  );
  warning(
    'geometryWarning',
    m.manualClamped
      ? 'Requested core too large; scaled down to the floor-area cap.'
      : Math.abs(m.width - state.ringWidth) > 0.01
        ? 'Ring width adjusted to keep the greenhouse within its allocated area.'
        : ''
  );
  PROGRAMS.forEach((p, i) => {
    $('actual' + i).textContent =
      `Adjusted goal: ${fmt(m.goals[i])} m² · Actual: ${fmt(m.core[i])} m² permanent · ${m.counts[i]} pods (${fmt(m.counts[i] * 81)} m²)`;
  });
  $('diameter').textContent = (m.R * 2).toFixed(1) + ' m';
  $('ringArea').textContent = fmt(m.ringPer) + ' m²';
  $('courtArea').textContent = fmt(m.court) + ' m²';
  const lobbyArea = m.lobby.siteArea ?? m.lobby.area;
  $('lobbyArea').textContent = fmt(lobbyArea) + ' m²';
  $('lobbyVoid').textContent = fmt(m.lobby.voidArea) + ' m²';
  $('lobbyVolume').textContent = fmt(m.lobby.volume) + ' m³';
  $('lobbyBlocked').textContent = m.lobby.blocked.size + ' slots';
  $('plazaArea').textContent = fmt(m.plaza?.area || 0) + ' m²';
  $('slots').textContent = m.slotN;
  $('actualModuleSpacing').textContent = m.moduleEntranceGap == null ? '—' : m.moduleEntranceGap.toFixed(2) + ' m';
  $('maxModules').textContent = m.max;
  $('blockedSlots').textContent = (m.feature?.blocked.size || 0) + ' slots';
  $('slideDetours').textContent = m.feature.slide?.facadeDetours?.length || 0;
  $('rideHeight').textContent = (m.feature?.ride.height || 117).toFixed(0) + ' m';
  $('slideRun').textContent = m.feature.slide ? fmt(m.feature.slide.run) + ' m' : 'Off';
  $('slideLevels').textContent = m.feature.slide
    ? `L${m.feature.slide.startFloor + 1} → L${m.feature.slide.endFloor + 1} · ${Math.round(m.feature.slide.grade * 100)}%`
    : '—';
  warning(
    'slideWarning',
    state.slideLength && !m.feature.slide
      ? m.siteGeometry
        ? 'No Infinite Rinse room pair fits the slide and clears the current terrain and canal.'
        : 'No suitable vertically separated Infinite Rinse facade rooms. Try another variation or more core Rinse area / floors.'
      : ''
  );
  warning(
    'capacityWarning',
    state.modules > m.count
      ? `${m.count} of ${state.modules} requested modules installed. Docking space or eligible program demand limits capacity; remaining primary area stays in the core.`
      : ''
  );
  VACANCY.forEach((v, i) => {
    $('vacCount' + i).textContent = m.vacancyCounts[i] + ' slots';
  });
  $('vacancyBar').innerHTML = VACANCY.map(
    (v, i) =>
      `<div style="background:${v.color};width:${m.max > m.count ? (m.vacancyCounts[i] / (m.max - m.count)) * 100 : 0}%"></div>`
  ).join('');
  const firehallStatus = $('firehallStatus');
  firehallStatus.hidden = !m.firehallUnplaced && !m.firehallOmitted.size;
  firehallStatus.textContent = m.firehallUnplaced
    ? m.firehallUnplaced + ' requested Firehall modules could not fit under the ground-first rule.'
    : 'Some saved Firehall docks conflict with the ground-first rule.';
  const repelStatus = $('repelStatus');
  repelStatus.hidden = m.repelConflicts === 0;
  repelStatus.textContent =
    m.repelConflicts === 0
      ? ''
      : m.repelConflicts +
        ' same-floor Repel ' +
        (m.repelConflicts === 1 ? 'conflict remains.' : 'conflicts remain.');
  warning(
    'allocationWarning',
    [
      m.circulation.total > 0
        ? 'Circulation is deducted from remaining core program room areas, not added to the total.'
        : '',
      m.lobby.area > 0
        ? 'The lobby shares the area budget with all programs; its upper-level void is excluded.'
        : '',
      m.lobby.area < state.lobby - 0.1 ? 'Lobby footprint limited by available ring geometry.' : '',
      m.retail > 0
        ? 'Retail occupies part of the area budget; the five base goals are reduced proportionally.'
        : '',
      m.vacancyCounts[3] < m.retailRequested
        ? 'Retail share limited by the cap or docking geometry; overflow assigned to other vacancy uses.'
        : '',
      !state.autoCore &&
      PROGRAMS.some((p, i) => Math.abs(m.core[i] + m.counts[i] * 81 - m.goals[i]) > 0.01)
        ? 'Manual geometry does not match one or more adjusted program goals. Re-enable auto-size to rebalance.'
        : ''
    ]
      .filter(Boolean)
      .join(' ')
  );
  if ($('massingPhase').hidden) massingMeshDirty = true;
  else {
    syncMassingSchedule(m);
    if (deferMassing) massingMeshDirty = true;
    else upload(m);
  }
  if (notifyViews) document.dispatchEvent(new Event('poly-nation-design-change'));
  queueSave();
}
// Combine bursts of form and pointer changes and paint the status before deriving.
function scheduleUpdate() {
  if (pending) return;
  finishScheduledUpdate = appWork.begin('Updating the building…');
  pending = requestAnimationFrame(() => {
    pending = requestAnimationFrame(() => update());
  });
}
$('shuffle').onclick = () => {
  state.seed = (state.seed + 1) >>> 0;
  state.dockVariant = 0;
  state.allocationMoves = [];
  scheduleUpdate();
};
for (const k of ['roof', 'grid', 'supports', 'showModules', 'showPeople', 'showAnimals'])
  $(k).onchange = () => {
    state[k] = $(k).checked;
    refreshView();
  };
const PROJECT_SCHEMA_VERSION = 20;
let projectNavigation;

function exportCraneMotion() {
  const { angle, elapsed, exchangeTime, dwell, boarding, paused } = craneAnimation;
  return { angle, elapsed, exchangeTime, dwell, boarding, paused };
}

// A portable save includes framing without depending on the viewport or GPU of the next instance.
function restoreProjectCamera(target, saved) {
  if (!saved || !['az', 'el', 'zoom', 'pan'].every(key => Number.isFinite(saved[key])) || saved.zoom <= 0)
    return false;
  Object.assign(target, {
    az: saved.az,
    el: clamp(saved.el, 0, Math.PI / 2),
    zoom: saved.zoom,
    pan: saved.pan,
    panX: Number.isFinite(saved.panX) ? saved.panX : 0
  });
  return true;
}

function restoreProjectSelect(control, value) {
  if ([...control.options].some(option => option.value === value)) control.value = value;
}

// The portable study keeps authored settings, site placement and trial records beside derived geometry.
function exportProjectData() {
  if (pending) update();
  if (!model) return;
  const m = model, placed = siteWorkspace.designModel(m), site = placed.sitePlan,
    materials = materialWorkspace.exportDesign(),
    roomProgrammes = coreProgrammePlans(m),
    balconies = moduleExteriorDetails(placed, state.seed).balconies,
    data = {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      workspaces: {
        materials,
        build: openBuildWorkspace.exportDesign(),
        drawings: openDrawingWorkspace.exportDesign(),
        render: openRenderWorkspace.exportDesign(),
        explore: exploreWorkspace.exportDesign(),
        climate: climateWorkspace.exportDesign(),
        print: printWorkspace.exportDesign(),
        craneMotion: exportCraneMotion(),
        navigation: projectNavigation.exportDesign()
      },
      crossPollination: {
        live: occupancy
          ? {
              clock: occupancy.clock,
              rate: crossRate(occupancy),
              ...Object.fromEntries(Object.entries(occupancy.score).filter(([k]) => k !== 'pairs'))
            }
          : null,
        comparisons: cpHistory
      },
      units: 'meters, square meters',
      crane: m.crane,
      state,
      site: siteWorkspace.exportDesign(),
      ...(m.siteGeometry && { siteGeometry: {
        ...m.siteGeometry,
        wetBays: [...m.siteGeometry.wetBays],
        waterDocks: [...(m.siteGeometry.waterDocks ?? [])],
        contextBays: [...(m.siteGeometry.contextBays ?? [])],
        insertionBays: [...(m.siteGeometry.insertionBays ?? [])],
        groundFloorElevation: site ? site.terrain.datum + site.floor : null,
        additionalDryArea: site?.lowerRooms.reduce((sum, room) => sum + room.area, 0) ?? 0,
        permanentFirehallArea: m.marineHall?.area ?? 0,
        firehallWing: m.marineHall ? {
          berths: m.marineHall.capacity, footprint: m.marineHall.outline,
          sharedBay: m.marineHall.connection.slot, reservedDocks: m.marineHall.blockedDocks
        } : null
      } }),
      geometry: {
        outerFootprint: Math.PI * m.R * m.R,
        outerWallThickness: facadeThickness(m),
        ringWidth: m.width,
        outerRadius: m.R,
        innerRadius: m.r,
        floorHeight: m.floorHeight,
        slabThickness: m.slabThickness,
        module: MODULE,
        dockingGrid: { baysPerFloor: m.slotN, minimumEntranceGap: state.moduleSpacing, actualEntranceGap: m.moduleEntranceGap },
        ringAreaPerFloor: m.ringPer,
        netRingArea: m.ringArea,
        programRingArea: m.programRing,
        courtyardArea: m.court
      },
      features: {
        swingRide: m.feature?.ride || null,
        waterSlide: m.feature?.slide || null,
        climbingWall: m.feature.climbing
          ? { ...m.feature.climbing, blocked: [...m.feature.climbing.blocked] }
          : null,
        atriumClimbingWall: planAtriumClimbing(placed),
        blockedSlots: [...m.blocked],
        slideBlockedSlots: [...m.feature.blocked]
      },
      programs: P.map((p, i) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        goal: p.goal,
        adjustedGoal: m.goals[i] ?? 0,
        coreArea: i === FIREHALL && m.marineHall ? 0 : m.core[i],
        permanentArea: m.core[i],
        moduleCount: m.counts[i],
        actualArea: m.core[i] + m.counts[i] * 81
      })),
      circulation: {
        width: m.circulation.width,
        axis: m.circulation.axis,
        bridgeAngle: m.circulation.bridgeAngle,
        totalArea: m.circulation.total,
        corridorArea: m.circulation.corridorArea,
        elevatorArea: m.circulation.elevatorArea,
        sharedLobbyArea: m.circulation.hubArea,
        bridgeArea: m.circulation.bridgeArea,
        stairArea: m.circulation.stairArea,
        stairs: m.circulation.stairs,
        bridges: m.circulation.bridges,
        bridgeSeating: bridgeLounges(m).map(({ court, matRadius, ...lounge }) => ({
          ...lounge,
          court,
          rug: bridgeMatOutline.map(([u, v]) => [court[0] + u * matRadius, court[1] + v * matRadius])
        })),
        roomPacking: m.circulation.roomPacking,
        regions: m.circulation.regions,
        hubs: m.circulation.hubs,
        doors: [...m.circulation.doors, ...additionalProgrammeDoors(m)]
      },
      coreRooms: m.rooms.map((s) => ({ ...s, program: P[s.id].id, interior: roomProgrammes.get(s) })),
      vacancies: VACANCY.map((v, i) => ({
        ...v,
        percentage: state.vacancy[i],
        actualPercentage: m.max > m.count ? (100 * m.vacancyCounts[i]) / (m.max - m.count) : 0,
        slots: m.vacancyCounts[i]
      })),
      areaCap: state.areaCap,
      remainingArea: Math.max(0, state.areaCap - m.total),
      primaryTarget: state.areaCap - m.retail - m.roofPlan.retailArea,
      programTarget:
        state.areaCap - m.retail - m.roofPlan.area - (m.lobby.siteArea ?? m.lobby.area) - m.circulation.total,
      camera,
      lobby: { ...m.lobby, blocked: [...m.lobby.blocked] },
      greenhouse: m.greenhouse,
      primaryArea: m.primary,
      retailArea: m.retail,
      outdoorPublicArea: m.outdoor + (m.plaza?.area || 0) + m.roofPlan.publicArea,
      roofPlan: m.roofPlan,
      roofRetailArea: m.roofPlan.retailArea,
      roofServiceArea: m.roofPlan.serviceArea,
      outdoorBalconiesAndGardens: m.outdoor,
      entrancePlaza: m.plaza,
      slots: m.slots.map((slot) => {
        // Keep the resolved enclosure, finish and openings alongside the editable design inputs.
        let moduleDesign;
        if (!slot.blocked && !slot.siteCanalLookout && (slot.p >= 0 || slot.use === 'retail')) {
          const plan = furnishedModulePlan(placed, slot, materials.assignments, state.seed, balconies.has(slot.i)),
            paint = slot.p >= 0 ? modulePaint(materials.assignments, slot.p) : null;
          moduleDesign = { ...plan, appearance: moduleFacadeAppearance(plan, paint, null) };
        }
        return {
          ...slot,
          program: slot.p < 0 ? null : P[slot.p].id,
          moduleDesign,
          center: [
            (m.R + 0.65 + 9) * Math.cos(slot.angle),
            buildStorey(m, slot.f).base,
            (m.R + 0.65 + 9) * Math.sin(slot.angle)
          ]
        };
      }),
      totalArea: m.total
    };
  return data;
}
$('export').onclick = () => {
  const data = exportProjectData();
  if (data) downloadBlob(JSON.stringify(data, null, 2), 'application/json', 'poly-nation-project-' + state.seed + '.json');
};
// Local save + portable state import. File URLs may have browser-specific storage behavior.
// Local working state stays available offline between visits to the studio model.
const STORAGE_KEY = 'poly-nation-massing-lab-v2.5';
let saveTimer;
function saveNow() {
  if (!model) return;
  try {
    const crossPollination = { comparisons: cpHistory },
      workspaces = { explore: exploreWorkspace.exportDesign(), craneMotion: exportCraneMotion() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: PROJECT_SCHEMA_VERSION, state, camera, crossPollination, workspaces }));
    $('saveStatus').textContent = 'Saved locally';
  } catch (e) {
    $('saveStatus').textContent = 'Local save unavailable — use JSON';
  }
}
function queueSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 180);
}
// Validate saved values against current defaults and ranges, while accepting legacy saved settings.
function applySaved(data) {
  if (!data || typeof data !== 'object' || !data.state || typeof data.state !== 'object')
    throw Error('Choose a Poly Nation JSON export.');
  const d = defaults(),
    s = data.state;
  if (SLAB_DEPTHS.includes(s.slabThickness)) d.slabThickness = s.slabThickness;
  const ranges = {
    floors: [1, 10],
    footprint: [100, 22000],
    ringWidth: [0.5, 35],
    modules: [0, 300],
    moduleSpacing: [MODULE_SPACING.min, MODULE_SPACING.max],
    affinity: [0, 100],
    seed: [0, 4294967295],
    dockVariant: [0, 4294967295],
    inspect: [0, 10],
    mix: [0, 100],
    slideLength: [0, 100],
    climbWidth: [0, 24],
    atriumOpaquePct: [0, 80],
    lobby: [0, 1000],
    corridorWidth: [1.5, 5],
    areaCap: [5000, 50000],
    craneBearing: [0, 359],
    craneFloor: [1, 10],
    minRoomArea: [40, 200],
    simSpeed: [1, 12],
    visitorCount: [8, 70]
  };
  for (const [k, [a, b]] of Object.entries(ranges))
    if (typeof s[k] === 'number' && Number.isFinite(s[k])) d[k] = clamp(s[k], a, b);
  if (Object.hasOwn(BRIDGE_MODES, s.atriumBridges)) d.atriumBridges = s.atriumBridges;
  if (CORE_ENVELOPES.includes(s.coreEnvelope)) d.coreEnvelope = s.coreEnvelope;
  if (DOCK_SEASONS.includes(s.dockSeal)) d.dockSeal = s.dockSeal;
  if (ATRIUM_FIN_MODES.includes(s.atriumFinMode)) d.atriumFinMode = s.atriumFinMode;
  if (s.canalAtriumSeal === 'glazed') d.canalAtriumSeal = 'floor-glass';
  else if (CANAL_ATRIUM_MODES.includes(s.canalAtriumSeal)) d.canalAtriumSeal = s.canalAtriumSeal;
  if (['off', 'tempered'].includes(s.atriumHeat)) d.atriumHeat = s.atriumHeat;
  d.atriumOpaquePct = Math.round(d.atriumOpaquePct);
  if (s.craneStage === 'ride' || s.craneStage === 'parked' && !(data.schemaVersion >= 18)) d.craneStage = 'idle';
  else if (Object.hasOwn(CRANE_STAGES, s.craneStage)) d.craneStage = s.craneStage;
  if (Object.hasOwn(CRANE_RUNWAYS, s.craneRunway)) d.craneRunway = s.craneRunway;
  if (d.craneRunway !== 'elevated' && d.craneStage === 'caterpillar') d.craneStage = 'travel';
  d.craneFloor = Math.round(d.craneFloor);
  d.craneBearing = Math.round(d.craneBearing);
  d.moduleSpacing = Number(d.moduleSpacing.toFixed(1));
  for (const k of ['floors', 'modules', 'seed', 'dockVariant', 'inspect', 'visitorCount'])
    d[k] = Math.round(d[k]);
  for (const k of [
    'autoCore',
    'roof',
    'grid',
    'supports',
    'showModules',
    'moduleCutPlans',
    'showPeople',
    'showAnimals',
    'xray',
    'showRooms',
    'showRoofDeck',
    'showFacade',
    'animateSwing',
    'bridgeSeating',
    'solarMast',
    'solarGantry',
    'simRunning'
  ])
    if (typeof s[k] === 'boolean') d[k] = s[k];
  if (Array.isArray(s.split) && s.split.length === 5 && s.split.every(Number.isFinite))
    d.split = s.split.map((x) => clamp(x, 0, 100));
  if (
    Array.isArray(s.points) &&
    s.points.length === 5 &&
    s.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
  )
    d.points = s.points.map((p) => {
      let n = Math.max(1, Math.hypot(...p) / 0.86);
      return p.map((x) => x / n);
    });
  if (
    Array.isArray(s.vacancy) &&
    s.vacancy.length === 4 &&
    s.vacancy.every((x) => Number.isFinite(x) && x >= 0) &&
    s.vacancy.some(Boolean)
  )
    d.vacancy = apportion(s.vacancy, 100);
  if (s.relations && typeof s.relations === 'object')
    for (let i = 0; i < 5; i++)
      for (let j = i + 1; j < 5; j++) {
        const k = relationKey(i, j),
          v = s.relations[k];
        if (['attract', 'neutral', 'repel'].includes(v)) d.relations[k] = v;
      }
  if (s.roomPrograms && typeof s.roomPrograms === 'object')
    for (const [key, program] of Object.entries(s.roomPrograms).slice(0, 300)) {
      if (
        /^\d+:\d+:\d+:\d+\.\d{5}:\d+\.\d{5}$/.test(key) &&
        Number.isInteger(program) &&
        PROGRAMS[program]
      )
        d.roomPrograms[key] = program;
    }
  if (s.modulePrograms && typeof s.modulePrograms === 'object')
    for (const [key, edit] of Object.entries(s.modulePrograms).slice(0, 300)) {
      const [columns, floor, dock] = key.split(':').map(Number);
      if (
        /^[1-9]\d*:\d+:\d+$/.test(key) &&
        columns <= 200 &&
        floor < 10 &&
        dock < columns &&
        edit &&
        Number.isInteger(edit.program) &&
        PROGRAMS[edit.program] &&
        (edit.from === null || (Number.isInteger(edit.from) && PROGRAMS[edit.from]))
      )
        d.modulePrograms[key] = { program: edit.program, from: edit.from };
    }
  if (Array.isArray(s.cluster) && s.cluster.length === 5) d.cluster = s.cluster.map(Boolean);
  if (Array.isArray(s.allocationMoves)) {
    const roomKey = /^\d+:\d+:\d+:\d+\.\d{5}:\d+\.\d{5}$/;
    d.allocationMoves = s.allocationMoves
      .slice(0, 300)
      .filter(
        (move) =>
          move &&
          typeof move.left === 'string' &&
          typeof move.right === 'string' &&
          roomKey.test(move.left) &&
          roomKey.test(move.right) &&
          Number.isInteger(move.leftProgram) &&
          PROGRAMS[move.leftProgram] &&
          Number.isInteger(move.rightProgram) &&
          PROGRAMS[move.rightProgram] &&
          Number.isInteger(move.count) &&
          move.count !== 0 &&
          Math.abs(move.count) <= ALLOCATION_EXCHANGE_LIMIT
      );
  }
  if (s.encounterWeights && typeof s.encounterWeights === 'object')
    for (const k of Object.keys(d.encounterWeights))
      if (Number.isFinite(s.encounterWeights[k]))
        d.encounterWeights[k] = clamp(s.encounterWeights[k], 0, 10);
  for (const k of ['memoryBonus', 'programBonus', 'funBonus', 'speciesBonus'])
    if (Number.isFinite(s[k])) d[k] = clamp(s[k], 1, 3);
  state = d;
  const craneMotion = data.workspaces?.craneMotion;
  Object.assign(craneAnimation, {
    angle: Number.isFinite(craneMotion?.angle) ? mod(craneMotion.angle, TAU) : 0,
    exchangeTime: Number.isFinite(craneMotion?.exchangeTime) ? Math.max(0, craneMotion.exchangeTime) : 0,
    elapsed: Number.isFinite(craneMotion?.elapsed) ? clamp(craneMotion.elapsed, 0, CRANE_TRANSFER_SECONDS) : 0,
    dwell: Number.isFinite(craneMotion?.dwell) ? clamp(craneMotion.dwell, 0, 8.5) : 0,
    boarding: Number.isFinite(craneMotion?.boarding) ? clamp(craneMotion.boarding, 0, 1) : 0,
    last: 0,
    paused: craneMotion?.paused === true
  });
  const c = data.camera || {};
  camera = {
    az: Number.isFinite(c.az) ? c.az : -0.84,
    el: clamp(Number.isFinite(c.el) ? c.el : 0.57, 0, Math.PI / 2),
    zoom: clamp(Number.isFinite(c.zoom) ? c.zoom : 1, DETAIL_CAMERA_ZOOM, 3),
    pan: clamp(Number.isFinite(c.pan) ? c.pan : 0, -180, 180),
    panX: clamp(Number.isFinite(c.panX) ? c.panX : 0, -180, 180)
  };
  const comparisons = data.crossPollination?.comparisons;
  cpHistory = Array.isArray(comparisons)
    ? comparisons
        .filter(isTrialRecord)
        .slice(0, 8)
        .map((trial) => ({
          ...trial,
          thumbnail: trialThumbnailSource(trial.thumbnail)
        }))
    : [];
  cpTrialNotice = '';
}

function isTrialRecord(trial) {
  const fields = ['rate', 'rooms', 'modules', 'hubs', 'core', 'encounters', 'cross', 'species', 'seed', 'visitors'];
  return trial && typeof trial.signature === 'string' && fields.every((key) => Number.isFinite(trial[key]));
}
function restoreSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (!saved) return false;
    applySaved(saved);
    if (saved.workspaces && Object.hasOwn(saved.workspaces, 'explore'))
      exploreWorkspace.restoreDesign(saved.workspaces.explore);
    // Older installations kept this selection in Build only. Migrate it into the design once.
    const legacySlab = Number(localStorage.getItem(LEGACY_SLAB_KEY));
    if (saved?.state?.slabThickness == null && SLAB_DEPTHS.includes(legacySlab))
      state.slabThickness = legacySlab;
    return true;
  } catch (e) {
    $('saveStatus').textContent = 'Local save unavailable';
    return false;
  }
}
$('import').onclick = () => $('importFile').click();
// Restore the authored design and its site inputs before deriving rooms, docks, routes and readouts.
function restoreProjectInputs(data, { resumeDrawing = false } = {}) {
  applySaved(data);
  const settings = data.workspaces;
  if (settings?.materials) materialWorkspace.restoreDesign(settings.materials);
  if (settings?.build) openBuildWorkspace.restoreDesign(settings.build);
  if (settings?.drawings) openDrawingWorkspace.restoreDesign(settings.drawings, resumeDrawing);
  if (settings?.render) openRenderWorkspace.restoreDesign(settings.render);
  if (settings && Object.hasOwn(settings,'explore')) exploreWorkspace.restoreDesign(settings.explore);
  if (settings?.climate) climateWorkspace.restoreDesign(settings.climate);
  if (settings?.print) printWorkspace.restoreDesign(settings.print);
  siteWorkspace.restoreDesign(data.site, data.schemaVersion >= 20);
  initCrossUI();
  wheelRender();
  update({ preserveAllocation: true, notifyViews: false, deferMassing: true });
}
function openProject(data) {
  restoreProjectInputs(data);
  projectNavigation.restoreDesign(data.workspaces?.navigation);
  saveNow();
}

function openDefaultProject(workspace) {
  const project = structuredClone(POLY_NATION_DEFAULT_PROJECT);
  if (workspace) project.workspaces.navigation = { ...project.workspaces.navigation, workspace };
  openProject(project);
}

async function resetDefaultProject() {
  if (!confirm('Replace this project and its site with the 609 defaults? Use Save JSON first to keep your current work.')) return;
  await appWork.run('Restoring the 609 defaults…', openDefaultProject);
}

$('resetDefaults').onclick = $('reset').onclick = resetDefaultProject;
$('importFile').onchange = async () => {
  const f = $('importFile').files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    await appWork.run('Restoring the design…', () => openProject(data));
  } catch (e) {
    alert('Could not restore configuration: ' + e.message);
  } finally {
    $('importFile').value = '';
  }
};
window.addEventListener('pagehide', saveNow);
// Native Rhino export: shared semantic geometry, meters, right-handed Z-up.
// Send the full study to both Rhino routes. Separate glazing and linework for downstream drawing edits.
function exportGeometry(m) {
  const mesh = siteWorkspace.hasTerrain ?
      siteWorkspace.composeExport(buildMesh(siteWorkspace.placedModel(m), true), m, materialWorkspace.assignments()) :
      buildMesh(m, true),
    groups = mesh.groups,
    objects = [];
  const point = (a, i) => [+a[i].toFixed(5), +(-a[i + 2]).toFixed(5), +a[i + 1].toFixed(5)];
  const color = (a, i) => a.slice(i + 6, i + 9).map((x) => Math.round(clamp(x, 0, 1) * 255));
  for (let k = 0; k < groups.length; k++) {
    const g = groups[k],
      next = groups[k + 1] || {
        solid: mesh.solid.length,
        glass: mesh.glass.length,
        lines: mesh.lines.length
      };
    if (g.layer === 'Reference') continue;
    for (const kind of ['solid', 'glass', 'lines']) {
      if (next[kind] <= g[kind]) continue;
      const a = mesh[kind],
        layer = g.layer + (kind === 'glass' ? '_Glazing' : kind === 'lines' ? '_Lines' : '');
      const item = {
        layer,
        name: g.name + (kind === 'glass' ? ' glazing' : kind === 'lines' ? ' linework' : ''),
        color: color(a, g[kind]),
        kind: kind === 'lines' ? 'lines' : 'mesh'
      };
      if (kind === 'lines') {
        item.segments = [];
        const seen = new Set();
        for (let i = g.lines; i < next.lines; i += 20) {
          const p = point(a, i),
            q = point(a, i + 10),
            x = p.join(','),
            y = q.join(','),
            key = x < y ? x + '|' + y : y + '|' + x;
          if (x === y || seen.has(key)) continue;
          seen.add(key);
          item.segments.push([p, q]);
        }
        if (item.segments.length) objects.push(item);
        continue;
      }
      const vertices = [],
        faces = [],
        lookup = new Map(),
        seen = new Set();
      for (let i = g[kind]; i < next[kind]; i += 30) {
        const tri = [point(a, i), point(a, i + 10), point(a, i + 20)];
        const u = sub(tri[1], tri[0]),
          v = sub(tri[2], tri[0]);
        if (Math.hypot(...cross(u, v)) < 1e-9) continue;
        const ids = tri.map((p) => {
          const key = p.join(',');
          if (!lookup.has(key)) {
            lookup.set(key, vertices.length);
            vertices.push(p);
          }
          return lookup.get(key);
        });
        const key = ids
          .slice()
          .sort((a, b) => a - b)
          .join(',');
        if (new Set(ids).size !== 3 || seen.has(key)) continue;
        seen.add(key);
        faces.push(ids);
      }
      if (faces.length) {
        item.vertices = vertices;
        item.faces = faces;
        objects.push(item);
      }
    }
  }
  return { units: 'meters', axis: 'Z-up', filename: 'poly-nation-' + state.seed + '.3dm', objects };
}
function downloadBlob(data, type, name) {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
const RHINO_CDN = 'https://cdn.jsdelivr.net/npm/rhino3dm@8.17.0/';
let rhinoPromise = null;
// Load the pinned Rhino library on demand and clear the cached request if loading fails.
function loadRhino() {
  if (!rhinoPromise) {
    rhinoPromise = (async () => {
      const mod = await import(RHINO_CDN + 'rhino3dm.module.min.js');
      return await mod.default({ locateFile: (name) => RHINO_CDN + name });
    })();
    rhinoPromise.catch(() => {
      rhinoPromise = null;
    });
  }
  return rhinoPromise;
}
function timed(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Rhino library download timed out')), ms);
    })
  ]).finally(() => clearTimeout(timer));
}
const dispose = (o) => {
  if (o && typeof o.delete === 'function') o.delete();
  else if (o && typeof o.destroy === 'function') o.destroy();
};
// Write semantic mesh and line layers to a new Rhino document, then read it back to confirm the payload.
function nativeBytes(r, geom) {
  const doc = new r.File3dm();
  let expected = 0;
  try {
    const settings = doc.settings();
    settings.modelUnitSystem = r.UnitSystem.Meters;
    settings.modelAbsoluteTolerance = 0.001;
    const layerTable = doc.layers(),
      table = doc.objects(),
      layers = new Map();
    for (const item of geom.objects) {
      if (!layers.has(item.layer)) {
        const [red, g, b] = item.color,
          idx = layerTable.addLayer(item.layer, { r: red, g, b, a: 255 });
        if (idx < 0) throw Error('Layer creation failed: ' + item.layer);
        layers.set(item.layer, idx);
      }
      const attr = new r.ObjectAttributes();
      attr.layerIndex = layers.get(item.layer);
      attr.name = item.name;
      try {
        if (item.kind === 'mesh') {
          const mesh = new r.Mesh();
          try {
            const verts = mesh.vertices(),
              faces = mesh.faces();
            for (const p of item.vertices) verts.add(...p);
            for (const f of item.faces) faces.addTriFace(...f);
            mesh.normals().computeNormals();
            mesh.compact();
            const id = table.add(mesh, attr);
            if (!id || id === '00000000-0000-0000-0000-000000000000')
              throw Error('Mesh creation failed: ' + item.name);
            expected++;
          } finally {
            dispose(mesh);
          }
        } else
          for (const [a, b] of item.segments) {
            const id = table.addLine(a, b, attr);
            if (!id || id === '00000000-0000-0000-0000-000000000000')
              throw Error('Line creation failed: ' + item.name);
            expected++;
          }
      } finally {
        dispose(attr);
      }
    }
    const raw = doc.toByteArray();
    const bytes = new Uint8Array(raw);
    if (bytes.length < 64) throw Error('Rhino returned an empty file');
    // Round-trip with the same OpenNURBS library before offering the file.
    const check = r.File3dm.fromByteArray(bytes);
    if (!check) throw Error('3DM read-back failed');
    try {
      if (check.objects().count !== expected || check.layers().count < layers.size)
        throw Error('3DM read-back object or layer count mismatch');
    } finally {
      dispose(check);
    }
    return { bytes, objects: expected, layers: layers.size };
  } finally {
    dispose(doc);
  }
}
$('export3DM').onclick = async () => {
  const button = $('export3DM'),
    status = $('exportStatus');
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = 'Preparing Rhino geometry…';
  try {
    if (pending) update();
    if (!model) return;
    const geom = exportGeometry(model);
    status.textContent = 'Loading Rhino3dm.js (internet required on first load)…';
    const r = await timed(loadRhino(), 25000);
    status.textContent = 'Writing native 3DM…';
    await new Promise((resolve) => setTimeout(resolve, 0));
    const result = nativeBytes(r, geom);
    downloadBlob(result.bytes, 'application/octet-stream', geom.filename);
    status.textContent = `3DM saved · ${result.layers} layers · ${result.objects} objects`;
  } catch (e) {
    console.error(e);
    status.textContent = '3DM export unavailable: ' + e.message + '. Use Rhino script (offline).';
  } finally {
    button.disabled = false;
  }
};
// Offline Rhino exporter. Inject the same geometry payload used by the native exporter.
const RHINO_SCRIPT = `# -*- coding: utf-8 -*-
# Poly Nation: standalone Rhino 8 script. Run with _RunPythonScript.
# Creates a new 3DM on disk, without modifying the active Rhino document.
import json
import Rhino
import rhinoscriptsyntax as rs
from System.Drawing import Color
from System import Guid

DATA = json.loads(__GEOMETRY_JSON__)

def main():
    path = rs.SaveFileName("Save Poly Nation native Rhino model", "Rhino 3D Model (*.3dm)|*.3dm||", filename=DATA["filename"])
    if not path:
        return
    if not path.lower().endswith(".3dm"):
        path += ".3dm"
    doc = Rhino.FileIO.File3dm()
    doc.Settings.ModelUnitSystem = Rhino.UnitSystem.Meters
    doc.Settings.ModelAbsoluteTolerance = 0.001
    layers = {}
    count = 0
    try:
        for item in DATA["objects"]:
            name = item["layer"]
            if name not in layers:
                layer = Rhino.DocObjects.Layer()
                layer.Name = name
                layer.Color = Color.FromArgb(*item["color"])
                index = doc.Layers.Add(layer)
                if index < 0:
                    raise Exception("Could not add layer: " + name)
                layers[name] = index
            attr = Rhino.DocObjects.ObjectAttributes()
            attr.LayerIndex = layers[name]
            attr.Name = item["name"]
            if item["kind"] == "mesh":
                mesh = Rhino.Geometry.Mesh()
                for v in item["vertices"]:
                    mesh.Vertices.Add(v[0], v[1], v[2])
                for f in item["faces"]:
                    mesh.Faces.AddFace(f[0], f[1], f[2])
                mesh.Normals.ComputeNormals()
                mesh.Compact()
                if not mesh.IsValid:
                    raise Exception("Invalid mesh: " + item["name"])
                oid = doc.Objects.AddMesh(mesh, attr)
                if oid == Guid.Empty:
                    raise Exception("Could not add mesh: " + item["name"])
                count += 1
            else:
                for line in item["segments"]:
                    a = Rhino.Geometry.Point3d(*line[0]); b = Rhino.Geometry.Point3d(*line[1])
                    oid = doc.Objects.AddLine(a, b, attr)
                    if oid == Guid.Empty:
                        raise Exception("Could not add curve: " + item["name"])
                    count += 1
        if not doc.Write(path, 8):
            raise Exception("Rhino could not write the selected file.")
        rs.MessageBox("Saved {0} objects on {1} layers.\\n{2}\\nOpen the new 3DM in Rhino.".format(count, len(layers), path), 0, "Poly Nation")
    finally:
        doc.Dispose()

if __name__ == "__main__":
    main()
`;
$('exportRhinoScript').onclick = () => {
  if (pending) update();
  if (!model) return;
  const geom = exportGeometry(model);
  const payload = JSON.stringify(geom);
  const code = RHINO_SCRIPT.replace('__GEOMETRY_JSON__', () => JSON.stringify(payload));
  downloadBlob(code, 'text/x-python', geom.filename.replace('.3dm', '-rhino.py'));
  $('exportStatus').textContent = 'Script saved. In Rhino, run _RunPythonScript to create the 3DM.';
};

function saveModuleCutPlanView(enabled) {
  state.moduleCutPlans = enabled;
  massingMeshDirty = true;
  queueSave();
}

function syncMassingViewButtons() {
  for (const [id, key] of Object.entries(viewKeys))
    $(id).setAttribute('aria-pressed', String(state[key]));
  $('viewModuleCutPlans').disabled = !state.inspect || !state.showModules;
}

// Update the existing model display without rerunning the layout or resetting the simulation.
function refreshView() {
  if (!model || pending) {
    scheduleUpdate();
    return;
  }
  syncMassingViewButtons();
  for (const k of ['roof', 'grid', 'supports', 'showModules', 'showPeople', 'showAnimals'])
    $(k).checked = state[k];
  if ($('massingPhase').hidden) massingMeshDirty = true;
  else upload(model);
  queueSave();
}
// The Massing schedule explains how the main programme and shared spaces fit the enclosed budget.
let scheduleDesign;
function syncMassingSchedule(m) {
  if (scheduleDesign === m) return;
  scheduleDesign = m;
  const lobbyArea = m.lobby.siteArea ?? m.lobby.area;
  $('totalArea').textContent = fmt(m.total);
  $('coreArea').textContent = fmt(
    m.ringArea + m.circulation.bridgeArea + m.court + m.roofPlan.area +
    (m.marineHall?.area ?? 0)
  );
  $('moduleArea').textContent = fmt(m.count * 81);
  $('totalModules').textContent = m.count;
  $('vacantCount').textContent = m.max - m.count;
  $('outdoorArea').textContent = fmt(m.outdoor) + ' m²';
  $('retailArea').textContent = fmt(m.retail) + ' m²';
  $('roomCount').textContent =
    m.rooms.length +
    (m.rooms.length ? ' · min ' + fmt(Math.min(...m.rooms.map((q) => q.area))) + ' m²' : '');
  $('primaryArea').textContent = fmt(m.primary) + ' m²';
  $('areaDelta').textContent =
    fmt(Math.max(0, state.areaCap - m.total)) + ' m² remaining of ' + fmt(state.areaCap) + ' m²';
  let rows = '',
    bar = '';
  P.forEach((p, i) => {
    const total = m.core[i] + m.counts[i] * 81,
      d = total - p.goal;
    if (i === UNUSED && total < 0.01) return;
    rows += `<tr><td><i class="dot" style="background:${p.color}"></i>${p.name}</td><td>${fmt(p.goal)}</td><td>${fmt(m.core[i])}</td><td>${m.counts[i]}</td><td><b>${fmt(total)}</b></td><td class="${d < -0.5 ? 'negative' : d > 0.5 ? 'positive' : ''}">${signed(d)}</td></tr>`;
    bar += `<div title="${p.name}: ${fmt(total)} m²" style="background:${p.color};width:${(total / m.total) * 100}%"></div>`;
  });
  if (lobbyArea) {
    rows += `<tr><td><i class="dot" style="background:#e5d3ae"></i>Lobby atriums</td><td>—</td><td>${fmt(lobbyArea)}</td><td>—</td><td><b>${fmt(lobbyArea)}</b></td><td>—</td></tr>`;
    bar += `<div style="background:#e5d3ae;width:${(lobbyArea / m.total) * 100}%"></div>`;
  }
  if (m.circulation.total) {
    for (const [name, value, color] of [
      ['Corridors / links', m.circulation.corridorArea - m.circulation.bridgeArea, '#eee9da'],
      ['Atrium bridges / stairs', m.circulation.bridgeArea, '#d9bb87'],
      ['Elevator blocks', m.circulation.elevatorArea, '#777a91'],
      ['Shared lobbies', m.circulation.hubArea, '#80509e']
    ]) {
      if (value < 0.01) continue;
      rows += `<tr><td><i class="dot" style="background:${color}"></i>${name}</td><td>—</td><td>${fmt(value)}</td><td>—</td><td><b>${fmt(value)}</b></td><td>—</td></tr>`;
      bar += `<div title="${name}: ${fmt(value)} m²" style="background:${color};width:${(value / m.total) * 100}%"></div>`;
    }
  }
  if (m.retail) {
    rows += `<tr><td><i class="dot" style="background:${VACANCY[3].color}"></i>Commercial / retail</td><td>—</td><td>—</td><td>${m.vacancyCounts[3]}*</td><td><b>${fmt(m.retail)}</b></td><td>—</td></tr>`;
    bar += `<div title="Retail: ${fmt(m.retail)} m²" style="background:${VACANCY[3].color};width:${(m.retail / m.total) * 100}%"></div>`;
  }
  for (const [name, value, color] of [
    ['Roof retail pavilions', m.roofPlan.retailArea, '#ad91c7'],
    ['Roof lift access + services', m.roofPlan.serviceArea, '#777a91']
  ]) {
    if (value < 0.001) continue;
    rows += `<tr><td><i class="dot" style="background:${color}"></i>${name}</td><td>—</td><td>${fmt(value)}</td><td>—</td><td><b>${fmt(value)}</b></td><td>—</td></tr>`;
    bar += `<div title="${name}: ${fmt(value)} m²" style="background:${color};width:${(value / m.total) * 100}%"></div>`;
  }
  $('schedule').innerHTML = rows;
  $('areaBar').innerHTML = bar;
  updateBudget(m);
}

// Count enclosed floor area against the budget, with outdoor public space reported separately in the schedule.
function updateBudget(m) {
  const cap = state.areaCap,
    used = Math.min(100, Math.max(0, (m.total / cap) * 100)),
    remaining = Math.max(0, cap - m.total);
  $('budgetFill').style.width = used + '%';
  $('budgetTrack').setAttribute('aria-valuemax', String(cap));
  $('budgetTrack').setAttribute('aria-valuenow', String(Math.round(m.total)));
  $('budgetText').textContent = fmt(remaining) + ' m² available · ' + fmt(cap) + ' m² budget';
}
const designSettings = $('designSettings');
for (const nav of document.querySelectorAll('.panel-tabs')) {
  const bs = [...nav.querySelectorAll('[role=tab]')], key = 'poly-nation-project-settings-tab';
  const select = (b) => {
    for (const q of bs) {
      const on = q === b;
      q.setAttribute('aria-selected', String(on));
      q.tabIndex = on ? 0 : -1;
      $(q.dataset.panel).hidden = !on;
    }
    designSettings.scrollTop = 0;
    try { sessionStorage.setItem(key, b.id); } catch { /* Keep using the in-memory tab. */ }
    document.dispatchEvent(new Event('poly-nation-settings-tab-change'));
  };
  try {
    const last = bs.find(button => button.id === sessionStorage.getItem(key));
    if (last) select(last);
  } catch { /* Keep the default tab. */ }
  for (const b of bs) b.onclick = () => select(b);
  nav.addEventListener('keydown', (e) => {
    const i = bs.indexOf(document.activeElement);
    if (i < 0) return;
    let j =
      e.key === 'ArrowRight'
        ? (i + 1) % bs.length
        : e.key === 'ArrowLeft'
          ? (i + bs.length - 1) % bs.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? bs.length - 1
              : -1;
    if (j < 0) return;
    e.preventDefault();
    select(bs[j]);
    bs[j].focus();
  });
}
function goToModel() {
  if (innerWidth < 900) document.querySelector('.model-stage').scrollIntoView({ block: 'start' });
}
const areaSchedule = $('areaSchedulePanel');
const areaDetails = $('focusSchedule');
const trialDrawer = $('trialDrawer');
const trialLogButton = $('openTrialLog');
// Both tools use the same right-hand space. Closing the trial log leaves an active run going.
function openMassingDrawer(drawer, trigger) {
  areaSchedule.hidden = drawer !== areaSchedule;
  trialDrawer.hidden = drawer !== trialDrawer;
  areaDetails.setAttribute('aria-expanded', String(!areaSchedule.hidden));
  trialLogButton.setAttribute('aria-expanded', String(!trialDrawer.hidden));
  if (drawer) {
    if (innerWidth < 900) drawer.scrollIntoView({ block: 'start' });
    drawer.focus({ preventScroll: true });
    return;
  }
  goToModel();
  trigger.focus();
}
areaDetails.onclick = () => openMassingDrawer(areaSchedule);
trialLogButton.onclick = () => openMassingDrawer(trialDrawer);
$('collapseSchedule').onclick = () => openMassingDrawer(null, areaDetails);
$('collapseTrial').onclick = () => openMassingDrawer(null, trialLogButton);
$('returnModelMobile').onclick = goToModel;
const topologyToggle = $('toggleTopology');
const topologyControls = $('topologyControls');
// Collapse the panel without changing any program relationships or clustering settings.
function setTopologyOpen(open) {
  topologyControls.hidden = !open;
  topologyToggle.setAttribute('aria-expanded', String(open));
  const label = open ? 'Collapse' : 'Expand';
  topologyToggle.textContent = label;
  topologyToggle.setAttribute('aria-label', label + ' Topology Designer');
}
topologyToggle.onclick = () => setTopologyOpen(topologyControls.hidden);
$('jumpTopology').onclick = () => {
  setTopologyOpen(true);
  $('program-panel-0').scrollIntoView({ block: 'start' });
};
$('openScoreDetails').onclick = () => {
  const tab = $('cpPaneScore-tab');
  tab.click();
  if (innerWidth < 900 || innerHeight <= 600) tab.parentElement.scrollIntoView({ block: 'start' });
};
const exportMenu = document.querySelector('.file-menu');
// Follow the same published Windows release as Studio's updater.
exportMenu.addEventListener('toggle', async () => {
  if (!exportMenu.open) return;
  const channel = 'https://raw.githubusercontent.com/heyvian/poly-nation/desktop-distribution/';
  try {
    const response = await fetch(channel + 'windows-package-latest.json', { cache: 'no-cache' });
    if (!response.ok) return;
    const {tag,installer} = await response.json();
    if (typeof tag === 'string' && /^desktop-v\d+\.\d+\.\d+$/.test(tag) && installer === 'Poly-Nation-Studio-Setup.exe')
      $('windowsStudioDownload').href = channel + tag + '/' + installer;
  } catch {
    // The link still opens the release page if the manifest is unavailable.
  }
});
document.addEventListener('click', (e) => {
  if (!exportMenu.contains(e.target) || e.target.closest('.file-menu-content button, .file-menu-content a'))
    exportMenu.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') exportMenu.open = false;
});

$('simRestart').onclick = () => {
  if (model) {
    occupancy = makeLiveOccupancy(siteWorkspace.designModel(model));
    simLast = 0;
    refreshPopulation();
    draw();
  }
};
