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
    seating = slide === 'dr04' && bridgeLounges(placed).find(group =>
      bridgeLoungeCeiling(placed,group) - buildStorey(placed,group.f).base >= 2.55),
    bridgeLight = seating && (() => {
      const floor = buildStorey(placed,seating.f).base,
        anchor = seating.seats[0].route[0], offset = sub(anchor,seating.court),
        reach = Math.hypot(...offset);
      if (reach <= .5) return null;
      const cameraGap = Math.min(3.6,reach+Math.min(.85,seating.passage*.30)),
        fov = Math.max(68,2*Math.atan(2.19/cameraGap)*180/Math.PI),
        eye = seating.court.map((value,i)=>value+offset[i]*cameraGap/reach);
      return inside('Bridge landing · table light',at(eye,floor+1.53),at(seating.court,floor+1.43),fov);
    })(),
    plaza = plan?.pumphousePlaza,
    forecourt = plaza && shot('Pumphouse forecourt',at(plaza.center,plaza.level+1.25),11,plaza.angle-1.0,.62),
    monuments = plan?.rinseMonuments?.towers ?? [],
    firstTower = monuments[0], lastTower = monuments.at(-1),
    bankCenter = firstTower && drawingMix(firstTower.point,lastTower.point,.5),
    nearTower = monuments.reduce((nearest,tower)=>!nearest ||
      Math.hypot(...sub(tower.point,plan.position)) < Math.hypot(...sub(nearest.point,plan.position)) ? tower : nearest,null),
    partner = nearTower && monuments.find(tower=>tower!==nearTower && tower.group===nearTower.group),
    servicePoint = partner ? drawingMix(nearTower.point,partner.point,.5) : nearTower?.point,
    towerDetail = nearTower && shot('Paired cattail in-pipes and river edge',
      at(servicePoint,nearTower.level+Math.max(nearTower.height,partner?.height ?? 0)*.55),17,nearTower.angle+1.46,.29,false),
    towerRow = bankCenter && {...shot('West Village north-bank in-pipe line',
      at(bankCenter,(firstTower.level+lastTower.level)/2+4),
      Math.max(29,Math.hypot(...sub(firstTower.point,lastTower.point))*.42),
      Math.atan2(lastTower.point[1]-firstTower.point[1],lastTower.point[0]-firstTower.point[0])+1.42,.91,false),
      pins:monuments.filter((tower,i)=>tower.group!==monuments[i-1]?.group).map(tower=>
        ({point:at(tower.point,tower.level+tower.height+.64),color:tower.color}))},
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
    backRing = shot('Rear elevation and module stacks',world([0,placed.roofPlan.y*.48,0]),
      placed.R+13,placed.lobby.angle+bearing+2.78,.38,false),
    berth = plan?.moduleBerth,
    transfer = berth && shot('Gantry and barge transfer',at(berth.point,berth.deck+4.4),26,berth.heading+1.23,.85),
    wheel = rides?.wheel, coast = rides?.coaster, boat = plan?.boatBay,
    ferris = wheel && shot('Ferris wheel and river bank',at(wheel.at(0,wheel.center),wheel.y+7),28,wheel.normal+.55,.33),
    coaster = coast && shot('Coaster alignment',at(coast.station,siteTerrainHeight(plan.terrain,...coast.station)+7),44,-1.12,.72),
    firehallPoint = boat?.at((boat.rim+boat.back)/2),
    firehall = firehallPoint && shot('Marine Firehall and launch',at(firehallPoint,boat.roofLevel+.30),19,boat.angle-1.85,.57),
    slot = placed.slots.find(slot=>slot.f===Math.min(3,placed.layers.length-1) && !slot.blocked && dockInUse(slot)),
    module = slot && shot('Removable module and dock',world([(placed.R+MODULE.depth*.38)*Math.cos(slot.angle),
      buildStorey(placed,slot.f).base+1.4,(placed.R+MODULE.depth*.38)*Math.sin(slot.angle)]),12,slot.angle+bearing+.73,.34),
    cradle = slot && shot('Dock jamb, module frame and support',world([(placed.R+3.6)*Math.cos(slot.angle),
      buildStorey(placed,slot.f).base-.40,(placed.R+3.6)*Math.sin(slot.angle)]),10.3,slot.angle+bearing+.74,.45),
    circulation = shot('Galleries, bridges and entrances in plan',world([0,firstFloor+9,0]),
      placed.R+12,placed.lobby.angle+bearing-1.48,1.02,false),
    riverSide = wheel && shot('The civic ring in its river district',world([0,firstFloor+11,0]),
      placed.R+43,Math.atan2(wheel.at(0,wheel.center)[1]-plan.position[1],
        wheel.at(0,wheel.center)[0]-plan.position[0])+.27,.38,false),
    groups = {
      drTitle:[whole,ring], drWaterCity:[towerDetail,plantedWalk], drSite:[towerDetail,towerRow,wells,plantedWalk],
      dr01:[ring,module,roof], dr02:[module,backRing],
      dr03:[roof,ring,entry], dr04:[approaches,bridgeLight,lobbyInterior,atrium,roofWalk], drAtrium:[atrium,plantedWalk,roof,mast],
      dr05:[forecourt,entry,roofWalk], dr06:[transfer,mast,coaster,ferris], drParcel4:[splash,play,towerRow,ferris],
      dr07:[entry,firehall], dr08:[lobbyInterior,plantedWalk], dr09:[circulation,plantedWalk,whole], dr10:[firehall,backRing],
      drStructure:[cradle,transfer,backRing], dr11:[timber,module,towerDetail], dr12:[roofWalk,whole],
      drEvolution:[riverSide,whole,backRing,ferris]
    };
  const result = (groups[slide] ?? [whole]).filter(view=>view && (scene.districtWide || view!==towerRow));
  return result.length ? result : [ring];
}

// Represent the original graphics as typed blocks so the native deck can
// draw values, group comparisons and retain headings and their descriptions.
function studioRationaleDeck(scene, site, allocationChart) {
  const root = document.querySelector('#designRationale'),
    links = new Map([...root.querySelectorAll('.dr-nav a')].map(link=>[link.hash.slice(1),link.textContent.trim()])),
    clean = value=>value.replace(/\s+/g,' ').trim(),
    content = node => clean(node?.textContent ?? ''),
    item = node=>{
      const heading = node.querySelector(':scope > b,:scope > strong'), href = node.querySelector('a')?.getAttribute('href') ?? '';
      const copy = node.cloneNode(true);
      copy.querySelector(':scope > b,:scope > strong')?.remove();
      return {title:content(heading),text:content(copy),href};
    },
    evidence = new Map([
      ['#drSite','assets/rationale/registered-site.webp'],['#drStructure','assets/rationale/dock-section.webp'],
      ['#dr04','assets/rationale/circulation-axo.webp']
    ]);
  function figure(node) {
    const caption = node.querySelector('figcaption'), details = caption?.querySelector('.dr-project-image-source'),
      copy = caption?.cloneNode(true), image = node.querySelector('img'), weights = node.querySelector('.dr-score-chart'),
      journey = node.querySelector('.dr-journey'), process = node.querySelector('.dr-process'),
      example = node.querySelector('.dr-score-example'), key = node.querySelector('.dr-relationship-key');
    copy?.querySelectorAll('.dr-project-image-source,button').forEach(element=>element.remove());
    const note = {text:content(copy),credit:content(details)};
    if (allocationChart && image?.dataset.projectImage === 'programme-area')
      return {kind:'figure',image:allocationChart,description:image.alt,...note,credit:`Variation ${scene.placed.seed} · loaded project`};
    if (image?.getAttribute('src')?.startsWith('assets/'))
      return {kind:'figure',image:image.getAttribute('src'),description:image.alt,...note};
    if (weights) return {kind:'bars',title:'Encounter weights',rows:[...weights.querySelectorAll('.dr-weight')].map(row=>{
      const bar = row.querySelector('i');
      return {label:content(row.querySelector('span')),value:content(row.querySelector('b')),
        amount:parseFloat(bar.style.width)/100,color:bar.style.backgroundColor};
    }),...note};
    if (journey) return {kind:'flow',title:'A visit through the building',steps:[...journey.children].map(node=>
      node.localName==='ul' ? [...node.children].map(item) : [item(node)]),...note};
    if (process) return {kind:'flow',title:'A matched comparison',steps:[...process.children].map(node=>[item(node)]),...note};
    if (example) return {kind:'calculation',title:content(example.querySelector('h3')),intro:content(example.querySelector('p')),
      rows:[...example.querySelectorAll('dl>div')].map(row=>[content(row.querySelector('dt')),content(row.querySelector('dd'))]),...note};
    if (key) return {kind:'cards',items:[...key.children].map(item),...note};
    return null;
  }
  function blocks(parent) {
    return [...parent.children].flatMap(node=>{
      const tag = node.localName;
      if (tag==='figure') {
        const visual = figure(node);
        return visual ? [visual] : blocks(node);
      }
      if (node.matches('.dr-media-pair,.dr-pair') && node.childElementCount>1 &&
          [...node.children].every(child=>child.localName==='figure' && figure(child)?.kind==='figure'))
        return [{kind:'comparison',items:[...node.children].map(figure)}];
      if (node.matches('.dr-water-systems,.dr-summary'))
        return [{kind:'cards',items:[...node.children].map(card=>({title:content(card.querySelector('h3')),
          text:[...card.querySelectorAll('p')].map(content).join(' ')}))}];
      if (tag==='table') return [{kind:'table',rows:[...node.rows].map(row=>[...row.cells].map(content))}];
      if (tag==='ul' || tag==='ol') return [{kind:'list',items:[...node.children].map(item)}];
      if (node.matches('.dr-evidence-links')) return [{kind:'evidence',title:content(node.querySelector('h3')),
        items:[...node.querySelectorAll('ul>li')].map(row=>({...item(row),image:evidence.get(item(row).href)}))}];
      if (node.matches('h2,button,nav,script,input,dialog,.dr-section-heading,.dr-kicker,.dr-lead')) return [];
      if (['h3','h4','summary','p','dt','dd','figcaption','blockquote'].includes(tag)) {
        const value = content(node);
        return value ? [{kind:['h3','h4','summary','dt'].includes(tag) ? 'heading' : 'body',text:value}] : [];
      }
      return blocks(node);
    });
  }
  const overview = site.plan?.rinseMonuments?.towers.length ? studioRiverDiagram(site) : null;
  return [...root.querySelectorAll('.dr-hero, article.dr-section')].map(slide=>{
    const heading = slide.querySelector('h2'), id = slide.id || heading.id, contentBlocks = blocks(slide);
    const leading = {dr08:'bars',dr09:'flow',dr12:'evidence'}[id],
      lead = leading ? contentBlocks.findIndex(block=>block.kind===leading) : -1;
    if (lead>0) contentBlocks.unshift(...contentBlocks.splice(lead,1));
    if (id==='drSite' && overview) contentBlocks.unshift(overview);
    return {id,title:content(heading),topic:links.get(id) ?? content(heading),
      eyebrow:content(slide.querySelector('.dr-kicker,.dr-section-heading>span')),
      lead:content(slide.querySelector('.dr-lead,.dr-section-heading>p')),blocks:contentBlocks,
      views:rationaleSiteViews({...scene,districtWide:true},site,id)};
  });
}

function studioRiverDiagram({plan,registration}) {
  const bank = westVillageNorthBank(), towers = plan.rinseMonuments.towers,
    map = p=>westVillageToPage(p,registration).map(value=>value.toFixed(2)).join(','),
    start = bank[0], end = bank.at(-1), top = Math.min(...bank.map(p=>p[1]))-51,
    bottom = Math.max(...bank.map(p=>p[1]))+66,
    shore = bank.map(p=>p.join(',')).join(' '),
    line = plan.rinseMonuments.feed.slice(0,2).map(([x,,z])=>map([x,z])).join(' '),
    ring = map(plan.position).split(',');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[start[0]-13,top,end[0]-start[0]+26,bottom-top].join(' ')+'">'+
    '<rect x="'+(start[0]-13)+'" y="'+top+'" width="'+(end[0]-start[0]+26)+'" height="'+(bottom-top)+'" fill="#e7e8dc"/>'+
    '<polygon points="'+start[0]+','+top+' '+end[0]+','+top+' '+[...bank].reverse().map(p=>p.join(',')).join(' ')+'" fill="#bfd3d2"/>'+
    '<polyline points="'+shore+'" fill="none" stroke="#557c77" stroke-width="2"/>'+
    '<polyline points="'+line+'" fill="none" stroke="#345f95" stroke-width="2.6" stroke-dasharray="5 4"/>'+
    '<circle cx="'+ring[0]+'" cy="'+ring[1]+'" r="12" fill="#133f34" stroke="#fffaf1" stroke-width="2"/>'+
    towers.map(tower=>{
      const [x,y] = map(tower.point).split(',');
      return '<circle cx="'+x+'" cy="'+y+'" r="3.7" stroke="#fffaf1" fill="'+tower.color+'"/>';
    }).join('')+'</svg>';
  return {kind:'diagram',title:'The northern river edge',svg,
    text:'Paired in-pipes trace the Bow River. The dashed connection leads to the Poly Nation core.'};
}

function initRationalePresentation(root, inputs) {
  const panel = root.querySelector('#drLiveSite'), canvas = root.querySelector('#drLiveCanvas'),
    toggle = root.querySelector('#drPresent'), chooser = root.querySelector('#drLiveView'),
    conditionsLabel = root.querySelector('#drLiveConditions'), marker = root.querySelector('#drLiveMarker'),
    cover = root.querySelector('#drLiveFade'),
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
    cover.style.opacity = '0';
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
    if (!animate || reduce.matches) { finish(1); present(); return; }
    const cut = incoming.interior || previous?.interior || incoming.pins || previous?.pins ||
      Math.hypot(...sub(incoming.target,from.target))>165;
    travel = incoming;
    let start, switched = false;
    const move = now => {
      if (!isVisible()) { stopFlight(); return; }
      start ??= now;
      const t = clamp((now-start)/(cut ? 385 : 1050),0,1);
      if (cut) {
        cover.style.opacity = String(t<.40 ? t/.40 : (1-t)/.60);
        if (t>=.40 && !switched) {
          finish(1);
          switched = true;
        }
      } else finish(t*t*(3-2*t));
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
