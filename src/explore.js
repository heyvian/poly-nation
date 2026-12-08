'use strict';

const exploreWorkspace = (() => {
  const panel = $('explorePhase'), canvas = $('exploreCanvas'), status = $('exploreStatus'), cityStatus = $('exploreCityStatus'),
    interact = $('exploreAction'), liftField = $('exploreLiftField'), liftLevel = $('exploreLiftLevel'), liftHint = $('exploreLiftHint'),
    lookButton = $('exploreLook'), recordButton = $('exploreRecord'), saveButton = $('exploreSave'),
    recordStatus = $('exploreRecordStatus'), recordSpeed = $('exploreRecordSpeed'), daylight = $('exploreDaylight'),
    clock = $('exploreClock'), eyeHeight = 1.64, keys = new Set(), touch = new Set();
  const camera = { eye: [0,eyeHeight,0], az: 0, el: 0, fov: 60 };
  let context, renderer, scene, citySource, ground, graph, toWorld, start, feet, rides = [],
    source, signature, opening = 0, queued, passenger, nearby, displayedAction, requestedView, access, liftTrip,
    yaw = 0, pitch = 0, lastTick = 0, lastPaint = 0, viewDirty = false, drag, recording, lastClip, daylightMinutes, roofEnvelope;

  const heading = (a, e = 0) => [Math.cos(a)*Math.cos(e), Math.sin(e), Math.sin(a)*Math.cos(e)];
  const azimuth = ([x,,z]) => Math.atan2(z,x);
  const around = (p, q, range) => Math.abs(p[1]-q[1]) <= 1.15 &&
    Math.hypot(p[0]-q[0],p[2]-q[2]) <= range;

  function present() {
    if (!scene || !renderer || panel.hidden) return;
    const settings = openRenderWorkspace.exportDesign();
    const cycling = Number(daylight.value) > 0;
    if (daylightMinutes !== undefined) scene.conditions = siteWorkspace.renderConditions(daylightMinutes);
    if (clock.textContent !== scene.conditions.clock) clock.textContent = scene.conditions.clock;
    scene.mesh.renderLighting.roofTransmission = renderRoofTransmission(roofEnvelope,scene.conditions.light);
    lightRenderScene(scene.mesh, scene.conditions, settings.daylight / 100, settings.interior / 100, cycling);
    renderer.lengths.swing_companions = 0;
    if (passenger?.ride.drawCompanions) {
      const people = meshBuilder();
      passenger.ride.drawCompanions(people,passenger.seat);
      if (scene.mesh.motionPlacement) placeMotionVertices(people.solid,0,people.solid.length,scene.mesh.motionPlacement);
      const buffer = renderer.buffers.swing_companions ??= context.createBuffer();
      context.bindBuffer(context.ARRAY_BUFFER,buffer);
      context.bufferData(context.ARRAY_BUFFER,new Float32Array(people.solid),context.DYNAMIC_DRAW);
      renderer.lengths.swing_companions = people.solid.length / 10;
    }
    paintWebGL(canvas, context, renderer, camera, canvas, Math.min(1.4, devicePixelRatio || 1));
    recording?.capture?.(performance.now());
  }

  function syncCamera() {
    if (passenger) {
      const pose = passenger.ride.eye(passenger.seat,passenger.elapsed),
        up = pose.up ?? [0,1,0], right = unit(cross(pose.forward,up)),
        straight = unit(cross(up,right)),
        direction = heading(yaw,pitch), forward = straight.map((value,i) =>
          value*direction[0] + up[i]*direction[1] + right[i]*direction[2]),
        screenRight = unit(cross(forward,up));
      camera.eye = pose.point;
      camera.basis = { back: forward.map(value => -value), right: screenRight, up: unit(cross(screenRight,forward)) };
    } else {
      camera.eye = [feet[0],feet[1]+eyeHeight,feet[2]];
      camera.az = yaw + Math.PI;
      camera.el = -pitch;
      camera.basis = null;
    }
  }

  function liftDestinations(node) {
    return node.bank.stops.filter(other => other.f !== node.f).sort((a,b) => a.f-b.f);
  }

  function closestLift() {
    let distance = Infinity, closest;
    for (const stop of access.stops) {
      if (Math.abs(feet[1] - stop.landing[1]) > 0.95 || stop.bank.stops.length < 2) continue;
      const dx = feet[0] - stop.landing[0], dz = feet[2] - stop.landing[2], range = Math.hypot(dx,dz);
      if (range < distance) [closest,distance] = [stop,range];
    }
    if (!closest) return null;
    const dx = feet[0] - closest.landing[0], dz = feet[2] - closest.landing[2],
      facing = dx * Math.cos(closest.yaw) + dz * Math.sin(closest.yaw),
      across = dx * Math.sin(closest.yaw) - dz * Math.cos(closest.yaw),
      bearing = mod(Math.atan2(-dz,-dx) - yaw + Math.PI,TAU) - Math.PI,
      direction = Math.abs(bearing) < Math.PI / 6 ? 'ahead' : Math.abs(bearing) > 5 * Math.PI / 6
        ? 'behind you' : bearing > 0 ? 'to your right' : 'to your left';
    return { stop: closest, distance, direction, atDoor: distance < 1.55 && facing > -0.54 && Math.abs(across) < 0.92 };
  }

  function updateAction() {
    const ride = rides.find(ride => around(feet,ride.anchor,ride.range)), closest = !passenger && !liftTrip && closestLift();
    nearby = passenger || liftTrip ? null : (closest?.atDoor ? closest.stop : access.nearestRoomDoor(feet) ?? ride ?? null);
    const hint = closest && !closest.atDoor && closest.distance < 70
      ? 'Nearest lift · ' + Math.max(1,Math.round(closest.distance)) + ' m ' + closest.direction : '';
    if (liftHint.textContent !== hint) liftHint.textContent = hint;
    liftHint.hidden = !hint;
    const chooseFloor = Boolean(liftTrip?.selecting && !liftTrip.to),
      text = chooseFloor ? 'Go to selected floor' : liftTrip ? 'Lift in use' : passenger
      ? passenger.ride.duration ? 'On ' + passenger.ride.name :
        (passenger.ride.docked(passenger.seat) ? 'Leave ' + passenger.ride.name :
          passenger.exiting ? 'Cancel exit request' : 'Exit at the next stop')
      : queued ? 'Cancel boarding request' :
        nearby?.kind === 'lift' ? 'Enter lift' :
        nearby?.kind === 'roomDoor' ? (nearby.open ? 'Close door' : 'Open door') + (nearby.label ? ' · '+nearby.label : '') :
        nearby ? (nearby.docked() ? 'Board ' : 'Queue for ') + nearby.name : 'No action nearby';
    const hideLift = !chooseFloor;
    if (liftField.hidden !== hideLift) liftField.hidden = hideLift;
    if (chooseFloor && liftLevel.dataset.lift !== String(liftTrip.from.id)) {
      const destinations = [liftTrip.from, ...liftDestinations(liftTrip.from)].sort((a,b) => a.f-b.f);
      liftLevel.replaceChildren(...destinations.map(node => new Option(node.label, String(node.id))));
      liftLevel.dataset.lift = String(liftTrip.from.id);
      liftLevel.value = String(destinations.find(node => node.f === graph.roofLevel)?.id ?? destinations[0].id);
    }
    const disabled = !chooseFloor && (Boolean(liftTrip || passenger?.ride.duration) || !(passenger || queued || nearby));
    if (interact.disabled !== disabled) interact.disabled = disabled;
    if (displayedAction !== text) {
      displayedAction = text;
      interact.textContent = text;
    }
  }

  function board(ride) {
    passenger = { ride, seat: ride.seat(), landing: [...feet], elapsed: 0, exiting: false };
    if (ride.companionSeats) {
      scene.mesh.reservedSwingSeats = new Set([passenger.seat,...ride.companionSeats(passenger.seat)]);
      scene.mesh.populationDirty = true;
    }
    queued = null;
    yaw = pitch = 0;
    status.textContent = 'On ' + ride.name + '.';
  }

  function leaveRide() {
    const { ride, landing } = passenger;
    const arrival = ride.exit ?? landing;
    feet = [arrival[0], ground.surface(arrival[0],arrival[2],arrival[1],0.36,0.65) ?? arrival[1], arrival[2]];
    yaw = azimuth(camera.basis?.back ? camera.basis.back.map(value => -value) : heading(yaw));
    pitch = 0;
    passenger = null;
    clearSwingSeats();
    viewDirty = true;
    status.textContent = 'Back on the walking route.';
  }
  function clearSwingSeats() {
    if (!scene.mesh.reservedSwingSeats) return;
    scene.mesh.reservedSwingSeats = null;
    scene.mesh.populationDirty = true;
  }

  function useLift() {
    if (liftTrip) {
      const { from } = liftTrip,
        to = from.bank.stops.find(node => node.id === Number(liftLevel.value));
      if (!to || !liftTrip.selecting) return;
      liftTrip.to = to;
      liftTrip.travel = Math.max(0.84, Math.abs(from.seat[1] - to.seat[1]) / 3.2);
      return;
    }
    const from = nearby, { bank } = from;
    liftTrip = { from, start: [...feet], initial: bank.y, time: 0,
      call: Math.abs(bank.y - from.seat[1]) / 3.4 };
    delete liftLevel.dataset.lift;
    yaw = from.yaw + Math.PI;
    pitch = 0;
    status.textContent = 'Calling the lift…';
  }

  function advanceLift(seconds) {
    const trip = liftTrip, { from, to, initial, call, travel } = trip, { bank } = from;
    trip.time += seconds;
    const t = trip.time - call, doorTime = 0.36, stepTime = 0.83, boarding = 2 * doorTime + stepTime,
      easing = fraction => {
        const u = clamp(fraction,0,1);
        return u*u*(3-2*u);
      },
      slide = u => Math.min(easing(u / doorTime), easing((boarding - u) / doorTime)),
      yBetween = (a,b,u) => a + (b - a) * easing(u);
    if (t < 0) {
      access.moveCab(bank, yBetween(initial,from.seat[1],trip.time / call));
    } else if (t < boarding) {
      access.moveCab(bank,from.seat[1]);
      access.moveDoor(from,slide(t));
      const u = clamp((t - doorTime) / stepTime,0,1);
      feet = u < 0.39 ? drawingMix(trip.start,from.landing,easing(u / 0.39)) :
        drawingMix(from.landing,from.seat,easing((u - 0.39) / 0.61));
    } else if (!to) {
      access.moveDoor(from,0);
      feet = [...from.seat];
      trip.time = call + boarding;
      if (!trip.selecting) {
        trip.selecting = true;
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        yaw = from.yaw;
        pitch = 0;
        status.textContent = 'Choose a floor inside the lift.';
      }
    } else if (t < boarding + travel) {
      access.moveDoor(from,0);
      access.moveCab(bank,yBetween(from.seat[1],to.seat[1],(t - boarding) / travel));
      feet = [from.seat[0],bank.y,from.seat[2]];
      if (!trip.riding) {
        trip.riding = true;
        status.textContent = 'Riding to ' + to.label + '.';
      }
    } else {
      const u = t - boarding - travel;
      access.moveDoor(from,0);
      access.moveCab(bank,to.seat[1]);
      access.moveDoor(to,slide(u));
      if (!trip.exiting) {
        trip.exiting = true;
        yaw = to.yaw;
        pitch = 0;
      }
      feet = drawingMix(to.seat,to.landing,easing((u - doorTime) / stepTime));
      if (u >= boarding) {
        liftTrip = null;
        status.textContent = 'Arrived at ' + to.label + '.';
      }
    }
  }

  function action() {
    if (!scene) return;
    updateAction();
    if (interact.disabled) return;
    if (liftTrip?.selecting) useLift();
    else if (passenger) {
      if (passenger.ride.docked(passenger.seat)) leaveRide();
      else {
        passenger.exiting = !passenger.exiting;
        status.textContent = passenger.exiting ? 'Leaving at the next stop.' : 'Staying on the ride.';
      }
    } else if (queued) {
      queued = null;
      status.textContent = 'Boarding request cancelled.';
    } else if (nearby?.kind === 'lift') useLift();
    else if (nearby?.kind === 'roomDoor') nearby.open = !nearby.open;
    else if (nearby?.docked()) board(nearby);
    else if (nearby) {
      queued = nearby;
      status.textContent = 'Waiting for the next loading stop. Stay on the platform.';
    }
    updateAction();
    syncCamera();
    present();
  }

  function returnToEntrance() {
    if (!start) return;
    if (liftTrip) {
      access.moveDoor(liftTrip.from,0);
      if (liftTrip.to) access.moveDoor(liftTrip.to,0);
      liftTrip = null;
    }
    passenger = queued = null;
    clearSwingSeats();
    feet = [...start.feet];
    yaw = start.yaw;
    pitch = 0;
    status.textContent = 'At the entrance.';
    syncCamera();
    updateAction();
    present();
  }

  function tick(now) {
    if (!scene) return false;
    const elapsed = lastTick ? (now-lastTick)/1000 : 0, dt = Math.min(0.36,elapsed);
    lastTick = now;
    const duration = Number(daylight.value);
    if (duration) daylightMinutes = mod((daylightMinutes ?? scene.conditions.minutes)+elapsed*1440/duration,1440);
    const animated = siteWorkspace.animateSeasonalScene(now,scene.mesh,scene.motion,context,renderer);
    const has = (...ids) => ids.some(id => keys.has(id) || touch.has(id));
    const turn = Number(has('ArrowRight','KeyL'))-Number(has('ArrowLeft','KeyJ')),
      tilt = Number(has('KeyI'))-Number(has('KeyK'));
    yaw += turn*dt*1.72;
    pitch = clamp(pitch+tilt*dt*1.38,-1.39,1.39);
    const lifting = Boolean(liftTrip);
    if (liftTrip) advanceLift(dt);
    else if (passenger) {
      passenger.elapsed += dt;
      if (passenger.ride.duration ? passenger.elapsed >= passenger.ride.duration :
          passenger.ride.unloading?.() || passenger.exiting && passenger.ride.docked(passenger.seat)) leaveRide();
    } else {
      const u = Number(has('KeyW','ArrowUp'))-Number(has('KeyS','ArrowDown')),
        v = Number(has('KeyD'))-Number(has('KeyA')), stride = (has('ShiftLeft','ShiftRight') ? 5.1 : 2.65)*dt;
      if ((u || v) && stride) {
        const dx = Math.cos(yaw)*u-Math.sin(yaw)*v, dz = Math.sin(yaw)*u+Math.cos(yaw)*v,
          run = stride/Math.hypot(u,v), steps = Math.ceil(stride/0.14);
        for (let i = 0; i < steps; i++) feet = ground.step(feet,dx*run/steps,dz*run/steps);
      }
      if (queued) {
        if (!around(feet,queued.anchor,queued.range)) {
          queued = null;
          status.textContent = 'Boarding request cancelled after leaving the platform.';
        } else if (queued.docked()) board(queued);
      }
    }
    const doorsMoving = access.updateEntryDoors(feet, dt);
    syncCamera();
    updateAction();
    if (now-lastPaint < 32) return false;
    lastPaint = now;
    const changed = duration > 0 || viewDirty || animated || doorsMoving || lifting || Boolean(passenger || keys.size || touch.size || recording);
    viewDirty = false;
    return changed;
  }

  registerModelMotion(panel, () => scene ? { mesh: scene.mesh, context, renderer, cut: Infinity, present, tick } : null);

  function look(dx,dy) {
    yaw = mod(yaw+dx*0.0026,TAU);
    pitch = clamp(pitch-dy*0.0026,-1.39,1.39);
    viewDirty = true;
  }

  const moveKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
    'KeyI','KeyJ','KeyK','KeyL','ShiftLeft','ShiftRight']);
  document.addEventListener('keydown', event => {
    if (!scene || panel.hidden || event.ctrlKey || event.altKey || event.metaKey ||
        event.target.closest?.('select,input,textarea,[contenteditable],dialog')) return;
    if (event.code === 'KeyE' && !event.repeat) {
      event.preventDefault();
      action();
    } else if (moveKeys.has(event.code)) {
      keys.add(event.code);
      event.preventDefault();
    }
  });
  document.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', () => { keys.clear(); touch.clear(); drag = null; });
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    lookButton.textContent = locked ? 'Release mouse' : 'Capture mouse';
    if (!locked) keys.clear();
  });
  document.addEventListener('mousemove', event => {
    if (scene && document.pointerLockElement === canvas) look(event.movementX,event.movementY);
  });
  lookButton.onclick = async () => {
    if (!scene) return;
    if (document.pointerLockElement === canvas) return document.exitPointerLock();
    canvas.focus();
    try {
      if (!canvas.requestPointerLock) throw Error();
      await canvas.requestPointerLock();
    } catch {
      status.textContent = 'Drag the view to look around.';
    }
  };
  document.addEventListener('pointerlockerror', () => {
    if (!panel.hidden) status.textContent = 'Drag the view to look around.';
  });
  canvas.addEventListener('pointerdown', event => {
    if (!scene || event.button !== 0 || document.pointerLockElement === canvas) return;
    canvas.focus();
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointermove', event => {
    if (!scene || drag?.id !== event.pointerId) return;
    look(event.clientX-drag.x,event.clientY-drag.y);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  for (const button of panel.querySelectorAll('[data-explore-key]')) {
    button.addEventListener('pointerdown', event => {
      button.setPointerCapture(event.pointerId);
      touch.add(button.dataset.exploreKey);
      event.preventDefault();
    });
    button.addEventListener('lostpointercapture', () => touch.delete(button.dataset.exploreKey));
  }

  // Capture the painted viewport, excluding the controls and crosshair.
  function syncRecording() {
    const speed = Number(recordSpeed.value), hyperlapse = speed > 1;
    recordSpeed.disabled = !scene || Boolean(recording);
    recordButton.textContent = recording ? 'Stop recording' : hyperlapse ? 'Record hyperlapse' : 'Record walk';
    recordButton.setAttribute('aria-pressed',String(Boolean(recording)));
    recordButton.disabled = !scene || (hyperlapse ? !canvas.toBlob : !canvas.captureStream || !window.MediaRecorder);
    saveButton.disabled = Boolean(recording) || !lastClip;
  }

  function stopRecording() {
    recording?.stop();
  }

  daylight.onchange = () => { viewDirty = true; };
  recordSpeed.onchange = syncRecording;
  document.addEventListener('visibilitychange',() => {
    lastTick = 0;
    if (document.hidden) stopRecording();
  });
  recordButton.onclick = () => {
    if (recording) return stopRecording();
    if (!scene || recordButton.disabled) return;
    let stream;
    const seed = source.seed, speed = Number(recordSpeed.value);
    function finished(blob, notice = '') {
      if (!recording) return;
      recording = null;
      if (blob) lastClip = { blob, seed, speed };
      recordStatus.textContent = notice || (blob ? 'Recording ready to save.' : 'No frames recorded.');
      syncRecording();
    }
    try {
      present();
      if (speed > 1) {
        recording = recordExploreHyperlapse(canvas,speed,finished);
        recording.capture(performance.now());
      } else {
        stream = canvas.captureStream(30);
        const mimeType = ['video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4']
          .find(type => MediaRecorder.isTypeSupported(type));
        const recorder = new MediaRecorder(stream,{ ...(mimeType && { mimeType }),videoBitsPerSecond:4_000_000 }),
          chunks = [];
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recorder.onstop = () => {
          stream.getTracks().forEach(track => track.stop());
          finished(chunks.length ? new Blob(chunks,{ type:recorder.mimeType }) : null);
        };
        recorder.onerror = () => {
          stream.getTracks().forEach(track => track.stop());
          finished(null,'The browser stopped the recording.');
        };
        recorder.start(1000);
        recording = { stop:() => { if (recorder.state === 'recording') recorder.stop(); } };
      }
      recordStatus.textContent = speed > 1 ? 'Recording a ' + speed + '× hyperlapse.' : 'Recording the view.';
      syncRecording();
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      recordStatus.textContent = 'This browser could not record the view.';
    }
  };
  saveButton.onclick = () => {
    if (!lastClip) return;
    const { blob,seed,speed } = lastClip,
      extension = speed > 1 ? 'avi' : blob.type.includes('mp4') ? 'mp4' : 'webm',
      name = speed > 1 ? 'hyperlapse-' + speed + 'x' : 'walk';
    downloadBlob(blob,blob.type,'poly-nation-' + name + '-' + seed + '.' + extension);
  };
  interact.onclick = action;
  $('exploreReset').onclick = returnToEntrance;
  $('exploreLoadTerrain').onclick = () => $('loadSite').click();

  function syncCityContext(district, terrain, winter) {
    if (!district) {
      if (renderer.city) context.deleteBuffer(renderer.city.buffer);
      renderer.city = citySource = null;
      cityStatus.hidden = true;
      return;
    }
    const registration = siteWorkspace.registration;
    if (citySource?.terrain === terrain && citySource.registration === registration && citySource.winter === winter) return;
    const pending = citySource = { terrain,registration,winter };
    if (renderer.city) renderer.city.visible = false;
    cityStatus.textContent = 'Loading Calgary context…';
    cityStatus.hidden = false;
    loadCalgaryMassing().then(stock=>{
      if (citySource !== pending) return;
      uploadWebGLCity(context,renderer,terrain,registration,winter,stock);
      cityStatus.hidden = true;
      present();
    }).catch(()=>{
      if (citySource !== pending) return;
      citySource = null;
      cityStatus.textContent = 'Calgary context could not load. Reopen Explore to try again.';
    });
  }

  function build(model, materials, next) {
    context = canvas.getContext('webgl',{ antialias: true, alpha: false, stencil: true, preserveDrawingBuffer: true });
    renderer ??= createWebGLRenderer(context);
    if (!renderer) {
      status.textContent = 'Explore needs WebGL for the first-person Render view.';
      return;
    }
    source = model;
    signature = next;
    const previous = requestedView ?? (feet && !passenger ? { feet: liftTrip?.from.landing ?? feet,yaw,pitch } : null);
    requestedView = null;
    if (scene) {
      stopRecording();
      scene = ground = graph = renderer.mesh = null;
      rides = [];
    }
    scene = buildRenderScene(model,materials,{ moduleInteriors: true, walkthrough: true, extent:'district' });
    scene.mesh.explorePeople ??= new Map();
    const { placed,district } = scene, plan = placed.sitePlan;
    toWorld = district ? ([x,y,z]) => {
      const c = Math.cos(plan.angle), s = Math.sin(plan.angle);
      return [plan.position[0]+c*x-s*z,y+plan.foundation,plan.position[1]+s*x+c*z];
    } : value => [...value];
    if (scene.mesh.craneExchange) {
      const cycle = scene.mesh.craneExchange;
      scene.mesh.motionPlacement = district ? plan : null;
      cycle.hold = () => {
        const dock = cycle.docks.get(cycle.frame?.bay);
        return cycle.frame?.unload && !passenger && feet && craneCycleWithinDock(dock, craneCycleLocalFeet(scene.mesh,feet));
      };
    }
    ground = exploreGround(scene.mesh);
    graph = buildNavigation(placed);
    access = prepareExploreAccess(scene,graph,toWorld,ground,context,renderer);
    const entry = graph.nodes[graph.entry] ?? graph.nodes.find(node => node.kind === 'lobby' && node.f === 0),
      landing = toWorld(entry?.p ?? [placed.R+4,0,0]), toward = entry && graph.edges[entry.id][0]?.path.at(-1);
    landing[1] = ground.surface(landing[0],landing[2],landing[1],0.75,1.4) ?? landing[1];
    start = { feet: landing, yaw: azimuth(sub(toward ? toWorld(toward) : toWorld([0,0,0]),landing)) };
    rides = exploreRides(scene,graph,toWorld);
    passenger = queued = liftTrip = null;
    const level = previous && ground.surface(previous.feet[0],previous.feet[2],previous.feet[1],0.40,0.65);
    if (level != null) {
      feet = [previous.feet[0],level,previous.feet[2]];
      yaw = previous.yaw;
      pitch = previous.pitch;
    } else {
      feet = [...start.feet];
      yaw = start.yaw;
      pitch = 0;
    }
    status.textContent = district ? 'Walk to a loading platform to board.' : 'Load site terrain to explore West Village.';
    $('exploreLoadTerrain').hidden = district;
    lookButton.disabled = $('exploreReset').disabled = false;
    daylight.disabled = false;
    syncRecording();
    roofEnvelope = climateEnvelope(placed,scene.conditions.winter);
    prepareCompanionMotion(scene.mesh,placed,context,renderer,Infinity,district);
    access.updateEntryDoors(feet,1);
    syncCamera();
    updateAction();
    scene.mesh.perspectiveRanges = exploreDrawRanges(scene.mesh,scene.motion);
    syncCityContext(district,plan?.terrain,scene.conditions.winter);
    present();
  }

  function open(model, materials) {
    if (panel.hidden) return;
    const next = JSON.stringify([materials,buildViewLayers(),siteWorkspace.revision,siteWorkspace.renderRevision,
      state.craneStage,state.craneBearing,state.craneFloor]);
    if (scene && source === model && signature === next && !requestedView) {
      scene.conditions = siteWorkspace.renderConditions();
      present();
      return;
    }
    const serial = ++opening;
    return appWork.run('Preparing Explore…', () => {
      if (serial === opening && !panel.hidden) build(model,materials,next);
    });
  }

  for (const event of ['west-village-change','west-village-light']) {
    document.addEventListener(event, () => {
      daylightMinutes = undefined;
      if (!panel.hidden && model) open(model,materialWorkspace.assignments());
    });
  }
  document.addEventListener('west-village-weather', () => {
    if (panel.hidden || !scene) return;
    scene.conditions = siteWorkspace.renderConditions(daylightMinutes);
    present();
  });
  new ResizeObserver(present).observe(canvas);

  return { open,
    exportDesign: () => requestedView ?? (feet ? { feet: [...(liftTrip?.from.landing ?? feet)],yaw,pitch } : null),
    restoreDesign(saved) {
      if (Array.isArray(saved?.feet) && saved.feet.length === 3 && saved.feet.every(Number.isFinite) &&
          Number.isFinite(saved.yaw) && Number.isFinite(saved.pitch)) {
        requestedView = { feet: saved.feet, yaw: mod(saved.yaw,TAU), pitch: clamp(saved.pitch,-1.39,1.39) };
      } else if (saved === null) {
        requestedView = feet = null;
      }
    },
    close() {
      opening++;
      stopRecording();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      keys.clear();
      touch.clear();
      lastTick = lastPaint = 0;
      releaseModelRenderer(canvas,context,renderer,null);
      scene = ground = graph = source = start = toWorld = context = renderer = queued = passenger = nearby = drag = null;
      access = liftTrip = roofEnvelope = citySource = null;
      cityStatus.hidden = true;
      daylight.disabled = true;
      syncRecording();
      delete liftLevel.dataset.lift;
      rides = [];
      lookButton.disabled = $('exploreReset').disabled = recordButton.disabled = interact.disabled = true;
    }
  };
})();
