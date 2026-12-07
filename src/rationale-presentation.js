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
    firstFloor = buildStorey(placed,0).base, climb = planAtriumClimbing(placed),
    climbAngle = climb?.pad.angle ?? placed.greenhouse?.axis ?? placed.lobby.angle,
    inside = (label,eye,point,fov)=>{
      const target = world(point), [x,y,z] = sub(world(eye),target);
      return {...shot(label,target,Math.hypot(x,y,z)*Math.tan(fov*Math.PI/360),
        Math.atan2(z,x),Math.atan2(y,Math.hypot(x,z)),false), fov,interior:true};
    },
    [eyeX,eyeZ] = siteLine([0,0],climbAngle+.90)(-placed.r*.72),
    atrium = inside(climb ? 'Ground-level atrium · climbing wall, bridges and roof' : 'Ground-level atrium · bridges and glass roof',
      [eyeX,firstFloor+1.64,eyeZ],
      [placed.r*.53*Math.cos(climbAngle),firstFloor+(placed.roofPlan.y-firstFloor)*.49,placed.r*.53*Math.sin(climbAngle)],84),
    gardenAngle = (placed.greenhouse?.axis ?? placed.lobby.angle)+.38,
    polar = (radius,angle,y)=>[radius*Math.cos(angle),y,radius*Math.sin(angle)],
    plantedWalk = inside('Filtration beds and public walk',polar(-placed.r*.59,gardenAngle,firstFloor+2.7),
      polar(placed.r*.30,gardenAngle-.68,firstFloor+1.1),76),

    lobbyPoint = siteLine(plan?.position ?? [0,0],placed.lobby.angle+bearing)(placed.R+1.2),
    entry = shot('Lobby threshold and public approach',at(lobbyPoint,ground+2.2),14,placed.lobby.angle+bearing+.34,.25),
    hub = placed.circulation.hubs.find(item=>item.layout),
    lobby = hub && shot('Furnished shared lobby',
      world(sharedLobbyPoint(hub,0,0,buildStorey(placed,hub.f).base+1.32)),3.15,hub.layout.heading+bearing+.46,.08,false),
    lobbyInterior = lobby && {...lobby,interior:true},
    plaza = plan?.pumphousePlaza,
    forecourt = plaza && shot('Pumphouse forecourt',at(plaza.center,plaza.level+1.25),11,plaza.angle-1.0,.62),
    monuments = plan?.rinseMonuments?.towers ?? [],
    firstTower = monuments[0], lastTower = monuments.at(-1),
    bankCenter = firstTower && drawingMix(firstTower.point,lastTower.point,.5),
    nearTower = monuments.reduce((nearest,tower)=>!nearest ||
      Math.hypot(...sub(tower.point,plan.position)) < Math.hypot(...sub(nearest.point,plan.position)) ? tower : nearest,null),
    towerDetail = nearTower && shot('Coloured cattail in-pipes',
      at(nearTower.point,nearTower.level+nearTower.height*.58),13,nearTower.angle+.91,.25),
    towerRow = bankCenter && {...shot('West Village north-bank in-pipe line',
      at(bankCenter,(firstTower.level+lastTower.level)/2+4),
      Math.max(29,Math.hypot(...sub(firstTower.point,lastTower.point))*.42),
      Math.atan2(lastTower.point[1]-firstTower.point[1],lastTower.point[0]-firstTower.point[0])+1.42,.91,false),
      pins:monuments.map(tower=>({point:at(tower.point,tower.level+tower.height+.64),color:tower.color}))},
    splashPark = rides?.rinseParks?.find(park=>park.kind==='splash'),
    splash = splashPark && shot(scene.conditions.winter ? 'Practice ice and warming shelter' : 'Splash park and shelter',
      at(splashPark.center,splashPark.level+1),12,splashPark.angle-Math.PI/2+.30,.51),
    playPark = rides?.rinseParks?.find(park=>park.kind==='play'),
    play = playPark && shot(scene.conditions.winter ? 'Neighbourhood snow-play court' : 'Neighbourhood splash park',
      at(playPark.center,playPark.level+1),11,playPark.angle-Math.PI/2+.30,.51),
    well = plan?.rinseWells?.wellheads?.[Math.floor((plan?.rinseWells?.wellheads?.length ?? 0)/2)],
    wells = well && shot('North injection wellheads',at(well,siteTerrainHeight(plan.terrain,...well)+.4),16,-.94,.62),
    mast = shot('Tower swings and boarding level',world([0,placed.feature.ride.height*.77,0]),
      Math.max(24,placed.feature.ride.height*.28),-.91,.30,false),
    approaches = shot('Across the canal to the building entrances',world([0,firstFloor+4.8,0]),
      placed.R+19,placed.lobby.angle+bearing+.14,.32,false),
    roofWalk = shot('Roof promenade and occupied deck',world([0,placed.roofPlan.y+1,0]),
      placed.R+10,placed.lobby.angle+bearing+1.37,.48,false),
    timber = inside('Laminated mast and timber bridge soffits',
      [placed.r*.32*Math.cos(climbAngle+1),firstFloor+1.64,placed.r*.32*Math.sin(climbAngle+1)],
      [0,firstFloor+(placed.roofPlan.y-firstFloor)*.41,0],78),
    backRing = shot('Rear elevation and cassette stacks',world([0,placed.roofPlan.y*.48,0]),
      placed.R+13,placed.lobby.angle+bearing+2.78,.38,false),
    berth = plan?.moduleBerth,
    transfer = berth && shot('Gantry and barge transfer',at(berth.point,berth.deck+4.4),26,berth.heading+1.23,.85),
    wheel = rides?.wheel, coast = rides?.coaster, boat = plan?.boatBay,
    ferris = wheel && shot('Ferris wheel and river bank',at(wheel.at(0,wheel.center),wheel.y+7),28,wheel.normal+.55,.33),
    coaster = coast && shot('Coaster alignment',at(coast.station,siteTerrainHeight(plan.terrain,...coast.station)+7),44,-1.12,.72),
    firehallPoint = boat?.at((boat.rim+boat.back)/2),
    firehall = firehallPoint && shot('Marine Firehall and launch',at(firehallPoint,boat.roofLevel-.52),21,boat.angle+.36,.73),
    slot = placed.slots.find(slot=>slot.f===Math.min(3,placed.layers.length-1) && !slot.blocked && dockInUse(slot)),
    cassette = slot && shot('Removable cassette and dock',world([(placed.R+MODULE.depth*.38)*Math.cos(slot.angle),
      buildStorey(placed,slot.f).base+1.4,(placed.R+MODULE.depth*.38)*Math.sin(slot.angle)]),12,slot.angle+bearing+.73,.34),
    cradle = slot && shot('Dock jamb, module frame and support',world([(placed.R+3.6)*Math.cos(slot.angle),
      buildStorey(placed,slot.f).base-.40,(placed.R+3.6)*Math.sin(slot.angle)]),10.3,slot.angle+bearing+.74,.45),
    groups = {
      drTitle:[whole,ring], drSite:[towerDetail,towerRow,wells,plantedWalk], dr01:[ring,cassette,roof], dr02:[cassette,backRing],
      dr03:[roof,ring,entry], dr04:[approaches,lobbyInterior,atrium,roofWalk], drAtrium:[atrium,plantedWalk,roof,mast],
      dr05:[forecourt,entry,roofWalk], dr06:[transfer,mast,coaster,ferris], drParcel4:[splash,play,towerRow,ferris],
      dr07:[entry,firehall], dr08:[lobbyInterior,plantedWalk], dr09:[plantedWalk,whole], dr10:[firehall,backRing],
      drStructure:[cradle,transfer,backRing], dr11:[timber,cassette,towerDetail], dr12:[roofWalk,whole],
      drEvolution:[ferris,whole,backRing]
    };
  const result = (groups[slide] ?? [whole]).filter(view=>view && (scene.districtWide || view!==towerRow));
  return result.length ? result : [ring];
}

// The native renderer uses the same written deck and project-relative views.
function studioRationaleDeck(scene, site) {
  const root = document.querySelector('#designRationale'),
    links = new Map([...root.querySelectorAll('.dr-nav a')].map(link=>[link.hash.slice(1),link.textContent.trim()])),
    content = node => node.textContent.replace(/\s+/g,' ').trim();
  function blocks(parent) {
    return [...parent.children].flatMap(node=>{
      const tag = node.localName;
      if (tag === 'figure') {
        const image = node.querySelector('img'), caption = node.querySelector('figcaption');
        return image && image.getAttribute('src').startsWith('assets/') ?
          [{kind:'figure', image:image.getAttribute('src'), description:image.alt, text:caption ? content(caption) : ''}] :
          blocks(node);
      }
      if (tag === 'table') {
        return [{kind:'table',rows:[...node.rows].map(row=>[...row.cells].map(cell=>content(cell)))}];
      }
      if (['h2','button','nav','script','input','dialog'].includes(tag)) return [];
      if (['h3','h4','summary','p','li','dt','dd','span','figcaption','blockquote'].includes(tag)) {
        const text = content(node);
        if (!text) return [];
        if (tag === 'li' || tag === 'blockquote') return [{kind:'body',text:tag==='li' ? '• '+text : text}];
        return [{kind:['h3','h4','summary','dt'].includes(tag) ? 'heading' : tag==='span' ? 'kicker' : 'body',text}];
      }
      if (tag === 'img') {
        const image = node.getAttribute('src');
        return image?.startsWith('assets/') ? [{kind:'figure',image,description:node.alt,text:''}] : [];
      }
      return blocks(node);
    });
  }
  return [...root.querySelectorAll('.dr-hero, article.dr-section')].map(slide=>{
    const heading = slide.querySelector('h2'), id = slide.id || heading.id;
    return {id, title:content(heading), topic:links.get(id) ?? content(heading), blocks:blocks(slide),
      views:rationaleSiteViews({...scene,districtWide:true},site,id)};
  });
}

function initRationalePresentation(root, inputs) {
  const panel = root.querySelector('#drLiveSite'), canvas = root.querySelector('#drLiveCanvas'),
    toggle = root.querySelector('#drPresent'), chooser = root.querySelector('#drLiveView'),
    conditionsLabel = root.querySelector('#drLiveConditions'), marker = root.querySelector('#drLiveMarker'),
    reduce = matchMedia('(prefers-reduced-motion: reduce)'),
    camera = { az:-.94,el:.65,zoom:1,pan:0,panX:0,fov:52 };
  let context, renderer, fallback, scene, source, key, lightKey, site, views = [], current, slideId,
    request = 0, flight = 0, travel, lastFrame, active = false;
  const isVisible = ()=>active && !root.hidden;
  const aspect = ()=>Math.max(.1,canvas.clientWidth/Math.max(1,canvas.clientHeight));

  function present() {
    if (!scene || !isVisible()) return;
    const {mesh} = scene, projection = modelProjection(mesh,camera,aspect()), {target,half,back,right,up} = projection;
    const fov = camera.fov, distance = half/Math.tan(fov*Math.PI/360),
      frameFov = current?.interior && !travel ? Math.min(112,2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1,.83/aspect()))*180/Math.PI) : fov;
    if (renderer) {
      paintWebGL(canvas,context,renderer,{ ...camera,eye:target.map((value,i)=>value+back[i]*distance),fov:frameFov });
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
    const {mesh} = scene, incoming = current, previous = lastFrame, from = modelProjection(mesh,camera,aspect()),
      az = camera.az, el = camera.el, turn = mod(incoming.az-az+Math.PI,TAU)-Math.PI,
      oldFov = camera.fov, scale = incoming.half*(incoming.pins ? 1.57 : 1)*(incoming.interior ? 1 : Math.max(1,.83/aspect()));
    lastFrame = incoming;
    const finish = t => {
      camera.az = az+turn*t;
      camera.el = el+(incoming.el-el)*t;
      camera.fov = oldFov+((incoming.fov ?? 52)-oldFov)*t;
      camera.pan = camera.panX = 0;
      mesh.orbitPivot = drawingMix(from.target,incoming.target,t);
      camera.zoom = (from.half*(scale/from.half)**t)/baseViewHalf(mesh,camera,aspect());
    };
    if (!animate || reduce.matches || incoming.interior || previous?.interior) { finish(1); present(); return; }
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
        scene = buildRenderScene(model,assignments,{extent:'district',gpu:Boolean(renderer)});
        scene.districtWide = true;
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
