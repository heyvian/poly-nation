'use strict';

// Viewpoints are tied to the fitted project. Optional features are offered
// only when their current placement provides a subject.
function rationaleSiteViews(scene, site, slide) {
  const {placed, district, mesh} = scene, plan = district ? site.plan : null, rides = plan ? site.fitted : null,
    bearing = plan?.angle ?? 0, ground = plan?.floor ?? buildStorey(placed,0).base,
    world = ([x,y,z])=>plan ? [plan.position[0]+x*Math.cos(bearing)-z*Math.sin(bearing),y+plan.foundation,
      plan.position[1]+x*Math.sin(bearing)+z*Math.cos(bearing)] : [x,y,z],
    at = (point,y)=>[point[0],y,point[1]],
    parcel = plan ? westVillageParcel(site.registration) : [],
    parcelCenter = parcel.length ? [0,1].map(axis=>
      (Math.min(...parcel.map(point=>point[axis]))+Math.max(...parcel.map(point=>point[axis])))/2) : null,
    parcelReach = parcelCenter ? Math.max(...parcel.map(point=>Math.hypot(...sub(point,parcelCenter)))) : 0,
    shot = (label,target,half,az,el,mark = true)=>({label,target,half,az,el,mark}),
    whole = shot(plan ? 'Parcel 4' : 'Poly Nation',parcelCenter ? at(parcelCenter,ground+10) : modelViewPivot(mesh),
      parcelCenter ? Math.max(105,parcelReach*.92) : placed.R*2.0,-.94,.65,false),
    ring = shot('The permanent ring and its modules',world([0,placed.roofPlan.y*.40,0]),placed.R+19,-1.05,.61,false),
    roof = shot('Public roof and atrium canopy',world([0,placed.roofPlan.y,0]),placed.R+6,-.91,.82),
    atrium = shot('Inside the filtration atrium',world([0,buildStorey(placed,0).base+3,0]),
      Math.min(9.4,placed.r*.40),placed.lobby.angle+bearing+.28,.13,false),
    lobbyPoint = siteLine(plan?.position ?? [0,0],placed.lobby.angle+bearing)(placed.R+1.2),
    entry = shot('Lobby threshold and public approach',at(lobbyPoint,ground+2.2),14,placed.lobby.angle+bearing+.34,.25),
    hub = placed.circulation.hubs.find(item=>item.layout),
    lobby = hub && shot('Furnished shared lobby',
      world(sharedLobbyPoint(hub,0,0,buildStorey(placed,hub.f).base+1.32)),3.15,hub.layout.heading+bearing+.46,.08,false),
    plaza = plan?.pumphousePlaza,
    forecourt = plaza && shot('Pumphouse forecourt',at(plaza.center,plaza.level+1.25),10,plaza.angle+.8,.46),
    towerPark = rides?.rinseParks?.find(park=>park.kind==='towers'),
    towers = towerPark && shot('Infinite Rinse towers and seasonal court',
      at(towerPark.center,towerPark.level+4.8),15,
      Math.atan2(towerPark.center[1]-plan.position[1],towerPark.center[0]-plan.position[0])+.64,.40),
    splashPark = rides?.rinseParks?.find(park=>park.kind==='play'),
    splash = splashPark && shot(scene.conditions.winter ? 'Neighbourhood snow-play court' : 'Neighbourhood splash park',
      at(splashPark.center,splashPark.level+1),12,splashPark.angle-Math.PI/2+.30,.51),
    well = plan?.rinseWells?.wellheads?.[Math.floor((plan?.rinseWells?.wellheads?.length ?? 0)/2)],
    wells = well && shot('North injection wellheads',at(well,siteTerrainHeight(plan.terrain,...well)+.4),16,-.94,.62),
    mast = shot('Tower swings and boarding level',world([0,placed.feature.ride.height*.77,0]),
      Math.max(24,placed.feature.ride.height*.28),-.91,.30,false),
    berth = plan?.moduleBerth,
    transfer = berth && shot('Gantry and barge transfer',at(berth.point,berth.deck+3),27,berth.heading+1.33,.49),
    wheel = rides?.wheel, coast = rides?.coaster, boat = plan?.boatBay,
    ferris = wheel && shot('Ferris wheel and river bank',at(wheel.at(0,wheel.center),wheel.y+7),28,wheel.normal+.55,.33),
    coaster = coast && shot('Coaster alignment',at(coast.station,siteTerrainHeight(plan.terrain,...coast.station)+7),44,-1.12,.72),
    firehallPoint = boat?.at((boat.rim+boat.back)/2),
    firehall = firehallPoint && shot('Marine Firehall and launch',at(firehallPoint,boat.deck+3.3),19,(boat.angle ?? -1.56)+.72,.47),
    slot = placed.slots.find(slot=>slot.f===Math.min(3,placed.layers.length-1) && !slot.blocked && dockInUse(slot)),
    cassette = slot && shot('Removable cassette and dock',world([(placed.R+MODULE.depth*.38)*Math.cos(slot.angle),
      buildStorey(placed,slot.f).base+1.4,(placed.R+MODULE.depth*.38)*Math.sin(slot.angle)]),12,slot.angle+bearing+.73,.34),
    groups = {
      drTitle:[whole,ring], drSite:[towers,wells,atrium,whole], dr01:[ring,cassette,roof], dr02:[cassette,ring],
      dr03:[lobby,ring,entry], dr04:[entry,lobby,atrium,roof], drAtrium:[atrium,roof,mast], dr05:[forecourt,roof,entry,whole],
      dr06:[transfer,mast,coaster,ferris,whole], drParcel4:[towers,splash,ferris,whole],
      dr07:[entry,forecourt,whole], dr08:[lobby,entry,atrium], dr09:[ring,whole], dr10:[firehall,cassette,ring],
      drStructure:[transfer,cassette,ring], dr11:[cassette,atrium,towers], dr12:[whole,ring], drEvolution:[whole,ring]
    };
  const result = (groups[slide] ?? [whole]).filter(Boolean);
  return result.length ? result : [ring];
}

function initRationalePresentation(root, inputs) {
  const panel = root.querySelector('#drLiveSite'), canvas = root.querySelector('#drLiveCanvas'),
    toggle = root.querySelector('#drPresent'), chooser = root.querySelector('#drLiveView'),
    conditionsLabel = root.querySelector('#drLiveConditions'), marker = root.querySelector('#drLiveMarker'),
    reduce = matchMedia('(prefers-reduced-motion: reduce)'),
    camera = { az:-.94,el:.65,zoom:1,pan:0,panX:0 };
  let context, renderer, fallback, scene, source, key, lightKey, site, views = [], current, slideId,
    request = 0, flight = 0, travel, active = false;
  const isVisible = ()=>active && !root.hidden;
  const aspect = ()=>Math.max(.1,canvas.clientWidth/Math.max(1,canvas.clientHeight));

  function present() {
    if (!scene || !isVisible()) return;
    const {mesh} = scene, projection = modelProjection(mesh,camera,aspect()), {target,half,back,right,up} = projection;
    const distance = half/Math.tan(26*Math.PI/180);
    if (renderer) {
      paintWebGL(canvas,context,renderer,{ ...camera,eye:target.map((value,i)=>value+back[i]*distance),fov:52 });
    } else if (fallback) paintSoftware(mesh,fallback,camera,canvas,1);
    if (!current?.mark || travel) { marker.hidden = true; return; }
    const delta = sub(current.target,target), depth = distance-dot(delta,back),
      perspective = renderer ? distance/Math.max(.1,depth) : 1,
      screen = [.5+perspective*dot(delta,right)/(2*half*aspect()),.5-perspective*dot(delta,up)/(2*half)];
    marker.hidden = (renderer && depth<=0) || screen.some(value=>value<.07 || value>.93);
    marker.style.left = (screen[0]*100)+'%';
    marker.style.top = (screen[1]*100)+'%';
  }

  function stopFlight() {
    cancelAnimationFrame(flight);
    flight = 0;
    travel = null;
  }

  function frame(index, animate = true) {
    current = views[index];
    if (!scene || !current) return;
    stopFlight();
    const {mesh} = scene, incoming = current, from = modelProjection(mesh,camera,aspect()),
      az = camera.az, el = camera.el, turn = mod(incoming.az-az+Math.PI,TAU)-Math.PI,
      scale = incoming.half*Math.max(1,.75/aspect());
    const finish = t => {
      camera.az = az+turn*t;
      camera.el = el+(incoming.el-el)*t;
      camera.pan = camera.panX = 0;
      mesh.orbitPivot = drawingMix(from.target,incoming.target,t);
      camera.zoom = (from.half*(scale/from.half)**t)/baseViewHalf(mesh,camera,aspect());
    };
    if (!animate || reduce.matches) { finish(1); present(); return; }
    travel = incoming;
    let start;
    const move = now => {
      if (!isVisible()) { stopFlight(); return; }
      start ??= now;
      const t = clamp((now-start)/1050,0,1);
      finish(t*t*(3-2*t));
      if (t < 1) flight = requestAnimationFrame(move);
      else stopFlight();
      present();
    };
    marker.hidden = true;
    flight = requestAnimationFrame(move);
  }

  function chooseTopic(id, animate = true) {
    if (!scene || !id) return;
    slideId = id;
    views = rationaleSiteViews(scene,site,id);
    chooser.replaceChildren(...views.map((view,i)=>new Option(view.label,String(i))));
    chooser.disabled = views.length === 1;
    frame(0,animate);
  }

  function refresh() {
    if (!isVisible()) return;
    const {model,assignments} = inputs();
    if (!model) return;
    const next = JSON.stringify([assignments,siteWorkspace.revision,siteWorkspace.renderRevision,
      state.craneStage,state.craneBearing,state.craneFloor,buildViewLayers().dockStructure]);
    if (!renderer && !fallback) {
      context = canvas.getContext('webgl',{antialias:true,alpha:false});
      renderer = createWebGLRenderer(context);
      if (!renderer) fallback = createSoftwareRenderer(canvas);
    }
    try {
      const rebuild = source !== model || key !== next || !scene;
      if (rebuild) {
        scene = buildRenderScene(model,assignments,{extent:'parcel',gpu:Boolean(renderer)});
        source = model;
        key = next;
        site = siteWorkspace.phase3Plan(model);
        prepareCompanionMotion(scene.mesh,scene.placed,context,renderer,scene.cut,scene.district);
      }
      const conditions = siteWorkspace.renderConditions(), {daylight,interior} = openRenderWorkspace.exportDesign(),
        lighting = [conditions.date,conditions.minutes,conditions.weather,daylight,interior].join('/');
      scene.conditions = conditions;
      if (rebuild || lighting !== lightKey) {
        lightKey = lighting;
        scene.mesh.renderLighting.roofTransmission = renderRoofTransmission(climateEnvelope(scene.placed,conditions.winter),conditions.light);
        lightRenderScene(scene.mesh,conditions,daylight/100,interior/100);
      }
      conditionsLabel.textContent = scene.district ? `${conditions.winter ? 'Winter' : 'Summer'} · ${conditions.clock}` : 'Current building · site terrain unavailable';
      panel.dataset.liveState = 'ready';
      const selected = root.querySelector('[data-current-slide]');
      const id = selected?.id || selected?.querySelector('h2')?.id;
      if (rebuild || id !== slideId) chooseTopic(id,!rebuild);
      else present();
    } catch (error) {
      console.error(error);
      scene = null;
      panel.dataset.liveState = 'unavailable';
      conditionsLabel.textContent = 'The live project view could not load.';
      marker.hidden = true;
    }
  }
  function schedule() {
    if (!isVisible() || request) return;
    request = requestAnimationFrame(()=>{
      request = 0;
      refresh();
    });
  }
  function close() {
    active = false;
    stopFlight();
    cancelAnimationFrame(request);
    request = 0;
    panel.hidden = true;
    root.classList.remove('dr-presenting');
    toggle.setAttribute('aria-pressed','false');
    toggle.textContent = 'Presentation mode';
    releaseModelRenderer(canvas,context,renderer,fallback);
    source = key = lightKey = scene = site = context = renderer = fallback = current = slideId = null;
  }
  function open() {
    active = true;
    panel.hidden = false;
    panel.dataset.liveState = 'loading';
    root.classList.add('dr-presenting');
    toggle.setAttribute('aria-pressed','true');
    toggle.textContent = 'Exit presentation';
    conditionsLabel.textContent = 'Preparing the current project…';
    schedule();
  }
  toggle.addEventListener('click',()=>active ? close() : open());
  chooser.onchange = ()=>frame(chooser.selectedIndex);
  root.querySelector('#drLiveReframe').onclick = ()=>frame(chooser.selectedIndex);
  root.addEventListener('keydown',event=>{
    if (event.key === 'Escape' && isVisible() && !event.target.closest('dialog')) {
      close();
      toggle.focus();
    }
  });
  bindModelCamera({canvas,getCamera:()=>camera,getMesh:()=>scene?.mesh,onChange:()=>{
    stopFlight();
    present();
  },buttons:{},panLimit:WEST_VILLAGE_PLAN.terrainSize,minimumFrameHeight:1.5,zoomToPointer:true});
  new ResizeObserver(present).observe(canvas);
  for (const name of ['west-village-change','west-village-light','west-village-weather'])
    document.addEventListener(name,schedule);
  registerModelMotion(panel,()=>scene && isVisible() ? {mesh:scene.mesh,context,renderer,cut:scene.cut,present,
    tick:now=>siteWorkspace.animateSeasonalScene(now,scene.mesh,scene.motion,context,renderer,scene.cut)} : null);
  return {open,close,refresh(slide) {
    const id = slide?.id || slide?.querySelector('h2')?.id;
    if (scene && isVisible() && id && id !== slideId) chooseTopic(id);
    schedule();
  }};
}
