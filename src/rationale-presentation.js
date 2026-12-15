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
    planting = slide === 'dr11' && placed.layers.map((_,f)=>atriumIrrigatedPlanter(placed,f,climb))
      .filter(Boolean).sort((a,b)=>b.drop-a.drop)[0],
    plantedWall = planting && inside('Atrium wall · dowel-laminated timber and irrigated planting',
      polar(placed.r-3.6,planting.angle-.08,planting.base+1.76),
      polar(placed.r-.43,planting.angle,planting.base+planting.height-planting.drop*.40),68),
    glazedRoom = slide === 'dr11' && placed.rooms.map(room=>{
      const detail = coreProgrammePlans(placed).get(room), storey = buildStorey(placed,room.f),
        entry = room.facadeFacing && (!room.sharedLobby || detail?.directEntry) ?
          Math.min(.6/room.r,(room.end-room.start)*.28) : 0,
        window = coreRoomWindows(placed,room,detail?.use,storey,entry,climb).find(w=>w.projection);
      return window && {window,base:storey.base,library:detail.use==='library'};
    }).filter(Boolean).sort((a,b)=>Number(b.library)-Number(a.library) || b.window.projection-a.window.projection)[0],
    bayWindow = glazedRoom && (() => {
      const {window,base} = glazedRoom, angle = (window.start+window.end)/2;
      return inside('Projected window bay · view into a core room',
        polar(placed.r-3.9,angle+.10,base+1.63),polar(placed.r-.54,angle,base+1.60),67);
    })(),
    backRing = shot('Rear elevation and module stacks',world([0,placed.roofPlan.y*.48,0]),
      placed.R+13,placed.lobby.angle+bearing+2.78,.38,false),
    berth = plan?.moduleBerth,
    transfer = berth && shot('Gantry and barge transfer',at(berth.point,berth.deck+4.4),26,berth.heading+1.23,.85),
    wheel = rides?.wheel, coast = rides?.coaster, boat = plan?.boatBay,
    ferris = wheel && shot('Ferris wheel and river bank',at(wheel.at(0,wheel.center),wheel.y+7),28,wheel.normal+.55,.33),
    coaster = coast && shot('Coaster alignment',at(coast.station,siteTerrainHeight(plan.terrain,...coast.station)+7),44,-1.12,.72),
    firehallPoint = boat?.at((boat.rim+boat.back)/2),
    firehall = firehallPoint && shot('Marine Firehall and launch',at(firehallPoint,boat.roofLevel+.30),19,boat.angle-1.85,.57),
    launch = slide === 'dr10' && boat && (() => {
      const route = fitFirehallResponse(plan,rides), berth = route?.offset ?? boat.slipCenters[0],
        cameraLane = clamp(berth-8.2,-boat.halfWidth+2.8,boat.halfWidth-2.8),
        eye = at(boat.point(boat.rim+9,cameraLane),boat.level+1.93),
        target = at(boat.point(boat.rim+1.65,berth+.75),boat.level+1.70),
        [x,y,z] = sub(eye,target), fov = 76;
      return {...shot('Canal level · emergency departure',target,Math.hypot(x,y,z)*Math.tan(fov*Math.PI/360),
        Math.atan2(z,x),Math.atan2(y,Math.hypot(x,z)),false),fov};
    })(),
    slot = placed.slots.find(slot=>slot.f===Math.min(3,placed.layers.length-1) && !slot.blocked && dockInUse(slot)),
    module = slot && shot('Removable module and dock',world([(placed.R+MODULE.depth*.38)*Math.cos(slot.angle),
      buildStorey(placed,slot.f).base+1.4,(placed.R+MODULE.depth*.38)*Math.sin(slot.angle)]),12,slot.angle+bearing+.73,.34),
    metalwork = slot && shot('Exterior · trusses, docks and mixed module skins',
      world(polar(placed.R+MODULE.depth*.52,slot.angle,buildStorey(placed,slot.f).base+.72)),
      15.7,slot.angle+bearing+.64,.035,false),
    cradle = slot && shot('Dock jamb, module frame and support',world([(placed.R+3.6)*Math.cos(slot.angle),
      buildStorey(placed,slot.f).base-.40,(placed.R+3.6)*Math.sin(slot.angle)]),10.3,slot.angle+bearing+.74,.45),
    circulation = shot('Galleries, bridges and entrances in plan',world([0,firstFloor+9,0]),
      placed.R+12,placed.lobby.angle+bearing-1.48,1.02,false),
    experiments = shot('Dock placement study',world([0,firstFloor+9,0]),
      placed.R+30,placed.lobby.angle+bearing-1.48,.84,false),
    riverSide = wheel && shot('The civic ring in its river district',world([0,firstFloor+11,0]),
      placed.R+43,Math.atan2(wheel.at(0,wheel.center)[1]-plan.position[1],
        wheel.at(0,wheel.center)[0]-plan.position[0])+.27,.38,false),
    groups = {
      drTitle:[whole,ring], drWaterCity:[towerDetail,plantedWalk], drSite:[towerDetail,towerRow,wells,plantedWalk],
      dr01:[ring,module,roof], dr02:[module,backRing],
      dr03:[roof,ring,entry], dr04:[approaches,bridgeLight,lobbyInterior,atrium,roofWalk], drAtrium:[atrium,plantedWalk,roof,mast],
      dr05:[forecourt,entry,roofWalk], dr06:[transfer,mast,coaster,ferris], drParcel4:[splash,play,towerRow,ferris],
      dr08:[lobbyInterior,plantedWalk], dr09:[experiments,circulation,backRing], dr10:[launch,firehall,backRing],
      drStructure:[cradle,transfer,backRing], dr11:[plantedWall,bayWindow,metalwork,timber], dr12:[roofWalk,whole],
      drEvolution:[riverSide,whole,backRing,ferris], drClosing:[ring,whole]
    };
  const result = (groups[slide] ?? [whole]).filter(view=>view && (scene.districtWide || view!==towerRow));
  return result.length ? result : [ring];
}

// Represent the original graphics as typed blocks so the native deck can
// draw values, group comparisons and retain headings and their descriptions.
function studioRationaleDeck(scene, site, allocationChart, firehallChart, dockPlan) {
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
      process = node.querySelector('.dr-process'),
      example = node.querySelector('.dr-score-example'), key = node.querySelector('.dr-relationship-key');
    copy?.querySelectorAll('.dr-project-image-source,button').forEach(element=>element.remove());
    const note = {text:content(copy),credit:content(details)};
    if (allocationChart && image?.dataset.projectImage === 'programme-area')
      return {kind:'figure',image:allocationChart,description:image.alt,...note,credit:`Variation ${scene.placed.seed} · loaded project`};
    if (firehallChart && image?.dataset.projectImage === 'firehall-plan')
      return {kind:'figure',image:firehallChart,description:image.alt,...note,credit:`Variation ${scene.placed.seed} · fitted site plan`};
    if (dockPlan && image?.dataset.projectImage === 'dock-module-plan')
      return {kind:'figure',image:dockPlan.image,description:dockPlan.alt,...note,credit:`Variation ${scene.placed.seed} · ${dockPlan.note}`};
    if (image?.getAttribute('src')?.startsWith('assets/'))
      return {kind:'figure',image:image.getAttribute('src'),description:image.alt,...note};
    if (weights) return {kind:'bars',title:'Encounter weights',rows:[...weights.querySelectorAll('.dr-weight')].map(row=>{
      const bar = row.querySelector('i');
      return {label:content(row.querySelector('span')),value:content(row.querySelector('b')),
        amount:parseFloat(bar.style.width)/100,color:bar.style.backgroundColor};
    }),...note};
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
      const presentationLink = tag === 'p' && node.querySelector(':scope > a[data-presentation-link]');
      if (presentationLink) {
        const href = presentationLink.getAttribute('href');
        return [{kind:'link',text:content(presentationLink),href:href.startsWith('assets/') ? href :
          new URL(href,'https://heyvian.github.io/poly-nation/').href}];
      }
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
    const lead = id==='dr08' ? contentBlocks.findIndex(block=>block.kind==='bars') : -1;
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

function cameraFlightPath(start, finish) {
  const angles = frame => {
    const [x,y,z] = frame.back,
      az = Math.hypot(x,z)>1e-6 ? Math.atan2(z,x) : Math.atan2(frame.right[0],-frame.right[2]),
      el = Math.asin(clamp(y,-1,1)), {right,up} = orbitBasis({az,el});
    return [az,el,Math.atan2(dot(frame.right,up),dot(frame.right,right))];
  };
  const from = angles(start), to = angles(finish),
    change = to.map((angle,i)=>mod(angle-from[i]+Math.PI,TAU)-Math.PI);
  return t=>{
    const [az,el,roll] = from.map((angle,i)=>angle+change[i]*t),
      {right,up,back} = orbitBasis({az,el}), c = Math.cos(roll), s = Math.sin(roll);
    return {eye:drawingMix(start.eye,finish.eye,t),back,
      right:right.map((n,i)=>n*c+up[i]*s),up:up.map((n,i)=>n*c-right[i]*s)};
  };
}

function initRationalePresentation(root, inputs) {
  const panel = root.querySelector('#drLiveSite'), canvas = root.querySelector('#drLiveCanvas'),
    toggle = root.querySelector('#drPresent'), chooser = root.querySelector('#drLiveView'),
    readingPanel = root.querySelector('.dr-wrap'), closingControls = root.querySelector('.dr-closing-controls'),
    conditionsLabel = root.querySelector('#drLiveConditions'), marker = root.querySelector('#drLiveMarker'),
    cover = root.querySelector('#drLiveFade'),
    winterPane = root.querySelector('#drWinterPane'), winterCanvas = root.querySelector('#drWinterCanvas'),
    seasonTags = root.querySelector('#drSeasonTags'), adjust = root.querySelector('#drAdjustSplit'),
    splitControls = root.querySelector('#drSplitControls'), splitPosition = root.querySelector('#drSplitPosition'),
    splitAngle = root.querySelector('#drSplitAngle'), splitAuto = root.querySelector('#drSplitAuto'),
    reduce = matchMedia('(prefers-reduced-motion: reduce)'),
    camera = { az:-.94,el:.65,zoom:1,pan:0,panX:0,fov:52 };
  let context, renderer, fallback, scene, source, key, lightKey, site, views = [], current, slideId,
    request = 0, flight = 0, travel, lastFrame, active = false, savedCamera, failedSlide = null,
    looks = {}, published = {slides:{}}, settingsReady = false, winter, rideStarted = 0, dockShapes,
    splitFrame = 0, splitStart = 0, visibleSplit = .5;
  const settings = name => fetch(`assets/rationale/presentation-${name}.json`,{cache:'no-cache'})
    .then(response=>response.ok ? response.json() : null).catch(()=>null);
  const loadDockShapes = fetch('assets/rationale/dock-study.json').then(response=>response.ok ? response.json() : null).catch(()=>null);
  let refreshSettings;
  function readLiveSettings() {
    if (refreshSettings) return refreshSettings;
    refreshSettings = loadSharedPresentation().then(exported => {
      if (!exported || JSON.stringify(exported) === JSON.stringify(published)) return;
      const previousScene = scene;
      published = exported;
      root.dispatchEvent(new CustomEvent('presentation-order',{detail:exported.order}));
      splitPosition.value = Number.isFinite(exported.seasonSplit?.position) ? exported.seasonSplit.position*100 : 50;
      splitAngle.value = Number.isFinite(exported.seasonSplit?.angle) ? exported.seasonSplit.angle : 0;
      splitAuto.checked = exported.seasonSplit?.automatic ?? !reduce.matches;
      startSplit();
      if (previousScene && isVisible() && slideId) chooseTopic(slideId,false);
    }).finally(()=> { refreshSettings = null; });
    return refreshSettings;
  }
  Promise.all([settings('looks'),readLiveSettings(),loadDockShapes]).then(([defaults,,shapes])=>{
    looks = defaults ?? {};
    dockShapes = shapes;
    settingsReady = true;
    schedule();
  });
  window.addEventListener('focus',()=> { if (active) readLiveSettings(); });
  setInterval(()=> { if (active && !document.hidden) readLiveSettings(); },30000);
  const isVisible = ()=>active && !root.hidden;
  const aspect = ()=>Math.max(.1,canvas.clientWidth/Math.max(1,canvas.clientHeight));
  const selectedSlideId = (slide = root.querySelector('[data-current-slide]')) => slide?.id || slide?.querySelector('h2')?.id;

  function protectLiveView(action) {
    return (...args) => {
      try {
        action(...args);
      } catch (error) {
        liveViewUnavailable(error);
      }
    };
  }

  const present = limitWebPaint(protectLiveView(paintPresentation));
  function paintPresentation() {
    if (!scene || !isVisible()) return;
    const {mesh} = scene, projection = modelProjection(mesh,camera,aspect()), {target,half,back,right,up} = projection;
    const fov = camera.fov, distance = half/Math.tan(fov*Math.PI/360),
      frameFov = current?.interior && !travel ? Math.min(112,2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1,.83/aspect()))*180/Math.PI) : fov;
    const view = { ...camera,eye:target.map((value,i)=>value+back[i]*distance),fov:frameFov },
      seated = !savedCamera && rideStarted && renderer && mesh.swingParts?.length && !travel,
      elapsed = seated ? (performance.now()-rideStarted)*.001 : 0;
    if (savedCamera) {
      view.eye = savedCamera.eye;
      view.basis = {right:savedCamera.right,up:savedCamera.up,back:savedCamera.back};
    } else if (seated) {
      Object.assign(view,rideView(elapsed));
    }
    webSound.listen(scene,view,canvas,{slide:slideId,riding:Boolean(rideStarted),rides:rideStarted || scene.motion?.firehallCue ? true : undefined,
      seasonMix:winter ? 1-visibleSplit : null});
    if (renderer) {
      updateSwingCompanions(mesh,context,renderer,seated ? 0 : undefined,elapsed,true);
      paintWebGL(canvas,context,renderer,view,canvas,winter ? .80 : undefined);
    } else if (fallback) paintSoftware(mesh,fallback,camera,canvas,1);
    if (winter) {
      if (winter.renderer) paintWebGL(winterCanvas,winter.context,winter.renderer,view,winterCanvas,.80);
      else if (winter.fallback) {
        winter.scene.mesh.orbitPivot = mesh.orbitPivot;
        const zoom = half/baseViewHalf(winter.scene.mesh,camera,aspect());
        paintSoftware(winter.scene.mesh,winter.fallback,{...camera,zoom},winterCanvas,1);
      }
    }
    if (!current?.mark || travel) { marker.hidden = true; return; }
    const delta = sub(current.target,target), depth = distance-dot(delta,back),
      perspective = renderer ? distance/Math.max(.1,depth) : 1,
      screen = [.5+perspective*dot(delta,right)/(2*half*aspect()),.5-perspective*dot(delta,up)/(2*half)];
    marker.hidden = (renderer && depth<=0) || screen.some(value=>value<.07 || value>.93);
    marker.style.left = (screen[0]*100)+'%';
    marker.style.top = (screen[1]*100)+'%';
  }

  function rideView(elapsed) {
    const pose = renderedSwingPose(scene.mesh.swingRide,scene.mesh), here = swingRiderFrame(pose,0),
      [left,next] = swingCompanionSeats(pose,0),
      neighbour = swingRiderFrame(pose,left), ahead = swingRiderFrame(pose,next),
      plan = scene.district && scene.placed.sitePlan, localEye = here.point(SWING_RIDER_EYE),
      along = unit(sub(here.at(1,SWING_RIDER_EYE,0),localEye)), right = unit(cross(along,here.up)),
      phase = mod(elapsed,20.1),
      ease = (start,end,time = phase)=>{
        const t = clamp((time-start)/(end-start),0,1);
        return t*t*t*(t*(t*6-15)+10);
      },
      groundLeft = ease(3.12,4.84), blonde = ease(6.96,8.84),
      groundRight = ease(11.28,13.18), backToSeatmate = ease(15.58,18.14),
      weights = [1-groundLeft+backToSeatmate,groundLeft-blonde,blonde-groundRight,groundRight-backToSeatmate],
      fov = clamp(72*Math.max(1,.75/Math.max(.25,aspect())),72,105), half = Math.tan(fov*Math.PI/360),
      angleTo = point => {
        const aim = unit(sub(point,localEye));
        return [Math.atan2(dot(aim,right),dot(aim,along)),Math.asin(clamp(dot(aim,here.up),-1,1))];
      },
      frameEdge = ([yaw,elevation], x,y) => {
        const [a,b,c] = unit([x*half*aspect(),y*half,1]),
          pitch = Math.asin(clamp(Math.sin(elevation)/Math.hypot(b,c),-1,1))-Math.atan2(b,c);
        return [yaw-Math.atan2(a,c*Math.cos(pitch)-b*Math.sin(pitch)),pitch];
      },
      seatmateFace = angleTo(neighbour.point(1.075)), blondeFace = angleTo(ahead.point(1.035)),
      opening = .227*(1-ease(0,.90,elapsed)),
      angles = [[seatmateFace[0]+opening,seatmateFace[1]],frameEdge(seatmateFace,-.86,.64),
        blondeFace,frameEdge(blondeFace,.73,.83)],
      [yaw,pitch] = angles.reduce(([a,b],[x,y],i)=>[a+weights[i]*x,b+weights[i]*y],[0,0]),
      aim = unit(along.map((v,i)=>Math.cos(pitch)*(v*Math.cos(yaw)+right[i]*Math.sin(yaw))+here.up[i]*Math.sin(pitch))),
      rotate = ([x,y,z])=>!plan ? [x,y,z] : [x*Math.cos(plan.angle)-z*Math.sin(plan.angle),y,x*Math.sin(plan.angle)+z*Math.cos(plan.angle)],
      eye = rotate(localEye).map((v,i)=>v+(plan ? [plan.position[0],plan.foundation,plan.position[1]][i] : 0)),
      rear = rotate(aim).map(v=>-v), up = rotate(here.up), screenRight = unit(cross(up,rear));
    return {eye,fov,basis:{back:rear,right:screenRight,up:unit(cross(rear,screenRight))}};
  }

  function frameSplit(now = performance.now()) {
    const reach = Math.tan(splitAngle.valueAsNumber*Math.PI/180)*50/aspect();
    let position = splitPosition.valueAsNumber;
    if (splitAuto.checked) {
      const phase = (now-splitStart)/1000 % 24.4, t = Math.min(1,(phase%12.2)/11),
        eased = t*t*(3-2*t), overrun = Math.abs(reach)+1.2;
      position = 100+overrun-(100+2*overrun)*(phase < 12.2 ? eased : 1-eased);
    }
    visibleSplit = clamp(position/100,0,1);
    const top = position-reach, bottom = position+reach;
    const summerClip = `polygon(0 0, ${top}% 0, ${bottom}% 100%, 0 100%)`;
    canvas.style.clipPath = summerClip;
    if (fallback) fallback.canvas.style.clipPath = summerClip;
    winterPane.style.clipPath = `polygon(${top}% 0, 100% 0, 100% 100%, ${bottom}% 100%)`;
  }

  function startSplit() {
    cancelAnimationFrame(splitFrame);
    if (!winter) return;
    splitStart = performance.now();
    const animate = now => {
      frameSplit(now);
      if (splitAuto.checked) splitFrame = requestAnimationFrame(animate);
    };
    animate(splitStart);
  }

  function releaseWinter() {
    cancelAnimationFrame(splitFrame);
    if (winter) releaseModelRenderer(winterCanvas,winter.context,winter.renderer,winter.fallback);
    winter = null;
    adjust.hidden = splitControls.hidden = winterPane.hidden = seasonTags.hidden = true;
    canvas.style.clipPath = '';
    if (fallback) fallback.canvas.style.clipPath = '';
  }

  function setupLook(look = {}, restartCue = true) {
    const compare = Boolean(look.season_compare && site?.plan), master = compare ? {...look,season:'summer'} : look,
      conditions = siteWorkspace.renderConditions(undefined,master),
      {daylight,interior} = openRenderWorkspace.exportDesign();
    const extent = compare ? 'parcel' : 'district',
      nightSwing = master.kind === 'swing' && conditions.light.darkness > .95,
      lighting = [conditions.date,conditions.minutes,conditions.weather,conditions.winter,daylight,interior,nightSwing].join('/'),
      rebuild = scene.conditions.winter !== conditions.winter || scene.presentationExtent !== extent,
      relight = rebuild || lighting !== lightKey;
    if (!restartCue && !relight) return;
    if (rebuild) {
      const {model,assignments} = inputs(), pivot = modelViewPivot(scene.mesh),
        half = modelProjection(scene.mesh,camera,aspect()).half;
      scene = buildRenderScene(model,assignments,{extent,gpu:Boolean(renderer),conditions,presentationStudy:true});
      scene.presentationExtent = extent;
      scene.districtWide = true;
      scene.mesh.orbitPivot = pivot;
      camera.zoom = half/baseViewHalf(scene.mesh,camera,aspect());
      prepareCompanionMotion(scene.mesh,scene.placed,context,renderer,scene.cut,scene.district);
    }
    const light = (target, climate) => {
      target.conditions = climate;
      target.mesh.renderLighting.roofTransmission = renderRoofTransmission(climateEnvelope(target.placed,climate.winter),climate.light);
      lightRenderScene(target.mesh,climate,daylight/100,interior/100);
      if (nightSwing) target.mesh.siteLighting.ambient *= 1.55;
    };
    if (relight) light(scene,conditions);
    if (compare) {
      const winterConditions = siteWorkspace.renderConditions(undefined,{...master,season:'winter'});
      if (!winter) {
        const {model,assignments} = inputs(), gl = winterCanvas.getContext('webgl',{antialias:false,alpha:false}),
          winterRenderer = createWebGLRenderer(gl);
        winter = {context:gl,renderer:winterRenderer,fallback:winterRenderer ? null : createSoftwareRenderer(winterCanvas),
          crowdSource:scene.mesh.sitePopulation};
        const winterScene = winter.scene = buildRenderScene(model,assignments,
          {extent,gpu:Boolean(winterRenderer),conditions:winterConditions,presentationStudy:true});
        winterScene.mesh.siteVisitorMotion = null;
        siteWorkspace.mirrorSeasonalPopulation(scene.mesh,winterScene.mesh,winterScene.motion);
        prepareCompanionMotion(winterScene.mesh,winterScene.placed,gl,winterRenderer,winterScene.cut,winterScene.district);
        adjust.hidden = winterPane.hidden = seasonTags.hidden = false;
        light(winterScene,winterConditions);
        startSplit();
      } else if (relight) {
        light(winter.scene,winterConditions);
      }
    } else if (winter) releaseWinter();
    lightKey = lighting;
    if (!scene.mesh.dockStudy || restartCue)
      conditionsLabel.textContent = compare ? 'Matched time · Shared crowd and camera' : scene.district
        ? `${conditions.winter ? 'Winter' : 'Summer'} · ${conditions.clock} · ${siteWeatherLabel(conditions.weather,conditions.winter)}`
        : 'Current building · site terrain unavailable';
    if (!restartCue && !rebuild) return;
    scene.mesh.dockStudy = null;
    if (scene.motion) {
      const route = look.firehall_response && scene.motion.dispatch && fitFirehallResponse(scene.placed.sitePlan,scene.motion.features);
      if (route) scene.motion.firehallCue = {route,start:null};
      else siteWorkspace.clearFirehallResponse(scene.mesh,scene.motion,context,renderer);
    }
    if (look.kind === 'dock_study' && dockShapes) {
      const plan = scene.district ? scene.placed.sitePlan : null, angle = plan?.angle ?? 0,
        c = Math.cos(angle), s = Math.sin(angle),
        point = ([x,y,z])=>plan ? [plan.position[0]+c*x-s*z,y+plan.foundation,plan.position[1]+s*x+c*z] : [x,y,z],
        floors = dockStudyFloors(dockStudySlots(scene.placed,point,angle));
      if (floors.length) {
        scene.mesh.dockStudy = {floors,ranges:dockStudyRanges(scene.mesh),start:performance.now(),option:-1};
        showDockOption(performance.now());
      }
    }
  }

  function showDockOption(now) {
    const study = scene.mesh.dockStudy;
    const option = reduce.matches ? 0 : Math.max(0,Math.floor((now-study.start)/(1000*dockShapes.seconds)));
    if (option === study.option) return false;
    study.option = option;
    study.vertices = dockStudyVertices(study.floors,dockShapes,option);
    conditionsLabel.textContent = `Illustrative dock layouts · Option ${String(option+1).padStart(2,'0')}`;
    return true;
  }

  function publishedViews(id) {
    const configured = published.slides[id]?.views;
    const validVector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
    if (Array.isArray(configured) && configured.length) {
      const fitted = rationaleSiteViews(scene,site,id)[0];
      const views = configured.flatMap(shot=>{
        if (!shot || typeof shot.label !== 'string') return [];
        const look = {...looks[id],...shot.look};
        if (look.season && !['summer','winter'].includes(look.season)) delete look.season;
        if (look.weather && !Object.hasOwn(SITE_WEATHER,look.weather)) delete look.weather;
        if (!Number.isFinite(look.minute) || look.minute < 0 || look.minute >= 1440) delete look.minute;
        const lens = Number.isFinite(shot.fov) ? clamp(shot.fov,1,178) : 52, view = shot.camera;
        if (view && [view.eye,view.right,view.up,view.back].every(validVector)) {
          const distance = (fitted?.half ?? 12)/Math.tan(lens*Math.PI/360);
          return [{...shot,look,fov:lens,half:fitted?.half ?? 12,az:Math.atan2(view.back[2],view.back[0]),
            el:Math.asin(clamp(view.back[1],-1,1)),target:view.eye.map((x,i)=>x-distance*view.back[i]),mark:false}];
        }
        return validVector(shot.target) && [shot.az,shot.el,shot.half].every(Number.isFinite) && shot.half>0
          ? [{...shot,look,fov:lens}] : [];
      });
      if (views.length) return views;
    }
    const fitted = rationaleSiteViews(scene,site,id).map(shot=>({...shot,look:{...looks[id]}}));
    if (id === 'drParcel4' && site?.plan && fitted.length) {
      const base = fitted[0];
      fitted.splice(0,1,
        {...base,label:'Summer and winter · split view',el:Math.min(base.el,.27),mark:false,
          look:{...looks.seasonComparison}},
        {...base,label:'Summer splash courts'},
        {...base,label:'Winter play · snowfall',look:{...looks.winterCourt}});
    }
    if (id === 'dr06' && scene.placed.feature.ride && fitted.length && looks.swingRide) {
      fitted.unshift({...fitted[0],label:'Tower swings · clear summer night',mark:false,look:{...looks.swingRide}});
    }
    return fitted;
  }

  function stopFlight() {
    cancelAnimationFrame(flight);
    flight = 0;
    travel = null;
    cover.style.opacity = '0';
  }

  function frame(index, animate = true, transition) {
    current = views[index];
    if (!scene || !current) return;
    stopFlight();
    const incoming = current, previous = lastFrame, from = modelProjection(scene.mesh,camera,aspect()),
      az = camera.az, el = camera.el, turn = mod(incoming.az-az+Math.PI,TAU)-Math.PI,
      oldFov = camera.fov, arrivingAspect = slideId === 'drClosing' ? root.clientWidth/Math.max(1,root.clientHeight) : aspect(),
      scale = incoming.half*(incoming.pins ? 1.57 : 1)*(incoming.interior ? 1 : Math.max(1,.83/arrivingAspect)),
      endFov = incoming.fov ?? 52,
      orbitCamera = (target,basis,half,fov) => ({...basis,eye:target.map((n,i)=>n+basis.back[i]*half/Math.tan(fov*Math.PI/360))}),
      path = savedCamera || incoming.camera ? cameraFlightPath(
        savedCamera ?? orbitCamera(from.target,from,from.half,oldFov),
        incoming.camera ?? orbitCamera(incoming.target,orbitBasis(incoming),scale,endFov)) : null;
    lastFrame = incoming;
    savedCamera = null;
    rideStarted = 0;
    if (scene.mesh.reservedSwingSeats) {
      scene.mesh.swingPresentationCruise = null;
      scene.mesh.reservedSwingSeats = null;
      updateScenePopulation(scene.mesh,context,renderer,scene.cut,true);
    }
    const finish = t => {
      const {mesh} = scene;
      camera.az = az+turn*t;
      camera.el = el+(incoming.el-el)*t;
      camera.fov = oldFov+(endFov-oldFov)*t;
      camera.pan = camera.panX = 0;
      mesh.orbitPivot = drawingMix(from.target,incoming.target,t);
      camera.zoom = (from.half*(scale/from.half)**t)/baseViewHalf(mesh,camera,aspect());
      if (t < 1 && path) savedCamera = path(t);
      if (t === 1) {
        savedCamera = incoming.camera;
        if (!savedCamera && incoming.look?.kind === 'swing' && mesh.swingParts?.length && !rideStarted) {
          liveSwingClock = SWING_CYCLE_TOTAL*.42-SWING_CYCLE.boarding-SWING_CYCLE.ascent;
          const pose = swingPose(mesh.swingRide,liveSwingClock),
            speed = (swingPose(mesh.swingRide,liveSwingClock+.25).angle-pose.angle)*4;
          mesh.swingPresentationCruise = {pose,speed,start:liveSwingClock};
          rotateSwingMesh(mesh,context,renderer);
          mesh.reservedSwingSeats = new Set([0,...swingCompanionSeats(mesh.swingRenderPose,0)]);
          updateScenePopulation(mesh,context,renderer,scene.cut,true);
          rideStarted = performance.now();
        }
      }
    };
    if (!animate || reduce.matches) { setupLook(incoming.look); finish(1); present(); return; }
    const cut = transition === 'fade' || (transition !== 'fly' && (incoming.interior || previous?.interior || incoming.pins || previous?.pins ||
      Math.hypot(...sub(incoming.target,from.target))>165));
    if (!cut) setupLook(incoming.look);
    travel = incoming;
    let start, switched = false;
    const move = protectLiveView(now => {
      if (!isVisible()) { stopFlight(); return; }
      const t = start === undefined ? 0 : clamp((now-start)/(cut ? 385 : 1050),0,1);
      if (cut) {
        cover.style.opacity = String(t<.40 ? t/.40 : (1-t)/.60);
        if (t>=.40 && !switched) {
          setupLook(incoming.look);
          finish(1);
          switched = true;
        }
      } else {
        finish(t*t*(3-2*t));
      }
      present();
      if (!scene) return;
      start ??= performance.now();
      if (t < 1) flight = requestAnimationFrame(move);
      else stopFlight();
    });
    marker.hidden = true;
    flight = requestAnimationFrame(move);
  }

  const chooseTopic = protectLiveView((id, animate = true) => {
    if (!scene || !id) return;
    const departure = published.slides[slideId]?.departure;
    slideId = id;
    views = publishedViews(id);
    chooser.replaceChildren(...views.map((view,i)=>new Option(view.label,String(i))));
    chooser.disabled = views.length === 1;
    const arriving = published.slides[id]?.arrival ?? (id === 'drClosing' ? 'fly' : undefined);
    frame(0,animate,departure === 'fly' || departure === 'fade' ? departure : arriving);
    if (scene) setClosingLayout(id === 'drClosing');
  });

  function setClosingLayout(closing) {
    root.classList.toggle('dr-closing',closing);
    readingPanel.inert = closing;
    closingControls.hidden = !closing;
    if (closing) {
      panel.tabIndex = -1;
      panel.focus({preventScroll:true});
    }
  }

  function refresh() {
    if (!isVisible() || !settingsReady) return;
    const id = selectedSlideId();
    if (failedSlide !== null && failedSlide === id) return;
    failedSlide = null;
    try {
      const {model,assignments} = inputs();
      if (!model) return;
      const next = JSON.stringify([assignments,siteWorkspace.revision,siteWorkspace.renderRevision,
        state.craneStage,state.craneBearing,state.craneFloor,buildViewLayers().dockStructure]);
      if (!renderer && !fallback) {
        context = canvas.getContext('webgl',{antialias:true,alpha:false});
        renderer = createWebGLRenderer(context);
        if (!renderer) fallback = createSoftwareRenderer(canvas);
      }
      const rebuild = source !== model || key !== next || !scene;
      if (rebuild) {
        releaseWinter();
        lightKey = null;
        site = siteWorkspace.phase3Plan(model);
        const savedLook = published.slides[id]?.views?.[0],
          selectedLook = savedLook ? {...looks[id],...savedLook.look} :
            id === 'drParcel4' && site.plan ? looks.seasonComparison : looks[id],
          compare = selectedLook?.season_compare && site.plan,
          extent = compare ? 'parcel' : 'district';
        scene = buildRenderScene(model,assignments,{extent,gpu:Boolean(renderer),presentationStudy:true,
          conditions:siteWorkspace.renderConditions(undefined,compare ? {...selectedLook,season:'summer'} : selectedLook)});
        scene.presentationExtent = extent;
        scene.districtWide = true;
        source = model;
        key = next;
        prepareCompanionMotion(scene.mesh,scene.placed,context,renderer,scene.cut,scene.district);
      }
      panel.dataset.liveState = 'ready';
      if (rebuild || id !== slideId) chooseTopic(id,!rebuild);
      else {
        if (!travel) setupLook(current?.look,false);
        present();
      }
    } catch (error) {
      liveViewUnavailable(error);
    }
  }
  function schedule() {
    if (!isVisible() || request) return;
    request = requestAnimationFrame(()=>{
      request = 0;
      refresh();
    });
  }
  function resetLiveView() {
    webSound.listen(null, null, canvas);
    stopFlight();
    cancelAnimationFrame(request);
    request = 0;
    releaseWinter();
    releaseModelRenderer(canvas,context,renderer,fallback);
    source = key = lightKey = scene = site = context = renderer = fallback = current = slideId = lastFrame = savedCamera = null;
    marker.hidden = true;
  }
  function liveViewUnavailable(error) {
    console.error(error);
    failedSlide = selectedSlideId();
    setClosingLayout(false);
    panel.dataset.liveState = 'unavailable';
    conditionsLabel.textContent = 'Live view unavailable. Select Reframe to retry.';
    chooser.disabled = true;
    resetLiveView();
  }
  function close() {
    active = false;
    failedSlide = null;
    panel.hidden = true;
    setClosingLayout(false);
    root.classList.remove('dr-presenting');
    toggle.setAttribute('aria-pressed','false');
    toggle.textContent = 'Presentation mode';
    resetLiveView();
  }
  function open() {
    if (active) return;
    active = true;
    panel.hidden = false;
    panel.dataset.liveState = 'loading';
    root.classList.add('dr-presenting');
    toggle.setAttribute('aria-pressed','true');
    toggle.textContent = 'Exit presentation';
    conditionsLabel.textContent = 'Preparing the current project…';
    readLiveSettings();
    schedule();
  }
  toggle.addEventListener('click',()=>active ? close() : open());
  const showCurrentView = protectLiveView(()=>frame(chooser.selectedIndex));
  chooser.onchange = showCurrentView;
  root.querySelector('#drLiveReframe').onclick = ()=>{
    if (scene) showCurrentView();
    else {
      failedSlide = null;
      schedule();
    }
  };
  root.querySelector('#drClosingExit').onclick = ()=>{ close(); toggle.focus(); };
  adjust.onclick = ()=>{ splitControls.hidden = !splitControls.hidden; };
  splitPosition.oninput = ()=>{ splitAuto.checked = false; startSplit(); };
  splitAngle.oninput = ()=>frameSplit();
  splitAuto.onchange = startSplit;
  root.querySelector('#drSplitReset').onclick = ()=>{
    splitPosition.value = 50;
    splitAngle.value = 0;
    splitAuto.checked = !reduce.matches;
    startSplit();
  };
  root.addEventListener('keydown',event=>{
    if (event.key === 'Escape' && isVisible() && !event.target.closest('dialog')) {
      close();
      toggle.focus();
    }
  });
  bindModelCamera({canvas,getCamera:()=>camera,getMesh:()=>scene?.mesh,onChange:()=>{
    savedCamera = null;
    rideStarted = 0;
    stopFlight();
    present();
  },buttons:{},panLimit:WEST_VILLAGE_PLAN.terrainSize,minimumFrameHeight:1.5,zoomToPointer:true});
  new ResizeObserver(()=>{
    if (winter) frameSplit();
    if (!travel) present();
  }).observe(canvas);
  for (const name of ['west-village-change','west-village-light','west-village-weather'])
    document.addEventListener(name,schedule);
  registerModelMotion(panel,()=>scene && isVisible() ? {mesh:scene.mesh,context,renderer,cut:scene.cut,
    present:()=>{ if (!travel) present(); },
    seatedMotion:Boolean(renderer && rideStarted && !travel && !savedCamera),
    focusedMotion:Boolean(scene.motion?.firehallCue),
    tick:now=>{
      if (scene.mesh.dockStudy) return showDockOption(now);
      if (scene.motion?.firehallCue && !travel) scene.motion.firehallCue.start ??= now;
      if (winter && scene.motion && winter.scene.motion) {
        winter.scene.motion.time = scene.motion.time;
        winter.scene.motion.phase = scene.motion.phase;
      }
      const changed = siteWorkspace.animateSeasonalScene(now,scene.mesh,scene.motion,context,renderer,scene.cut);
      if (winter) {
        siteWorkspace.animateSeasonalScene(now,winter.scene.mesh,winter.scene.motion,winter.context,winter.renderer,winter.scene.cut);
        if (winter.crowdSource !== scene.mesh.sitePopulation) {
          winter.crowdSource = scene.mesh.sitePopulation;
          siteWorkspace.mirrorSeasonalPopulation(scene.mesh,winter.scene.mesh,winter.scene.motion);
          updateScenePopulation(winter.scene.mesh,winter.context,winter.renderer,winter.scene.cut,true);
        }
      }
      return changed;
    }} : null);
  return {open,close,refresh(slide) {
    const id = selectedSlideId(slide);
    if (scene && isVisible() && id && id !== slideId) chooseTopic(id);
    schedule();
  }};
}
