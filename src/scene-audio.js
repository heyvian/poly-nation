'use strict';

// Both players use this inventory. Coordinates are taken after the scene is placed.
const SCENE_SOUNDS = {
  fountain: { gain:.43, near:2, far:19, zone:'interior' },
  spray: { gain:.34, near:4, far:27, zone:'outdoor' },
  river: { gain:.33, near:13, far:125, zone:'outdoor' },
  canal: { gain:.34, near:4, far:43, zone:'outdoor' },
  wake: { gain:.30, near:6, far:38, zone:'outdoor', category:'ride' },
  crowd: { gain:.24, near:9, far:64, category:'people' },
  district: { gain:.22, near:12, far:205, zone:'outdoor', category:'people' },
  daycare: { gain:.35, near:2.5, far:19, zone:'interior', category:'people' },
  line: { gain:.22, near:2, far:13, zone:'interior', category:'people' },
  ride: { gain:.41, near:5, far:95, zone:'outdoor', category:'ride' },
  chain: { gain:.25, near:4, far:40, zone:'outdoor', category:'ride' },
  bird: { gain:.32, near:4, far:48, category:'wildlife', interval:[9,23] },
  squirrel: { gain:.28, near:2, far:16, category:'wildlife', interval:[19,42] },
  dog: { gain:.24, near:4, far:35, category:'wildlife', interval:[20,45] },
  wind: { gain:.26, near:1, far:2, diffuse:true },
  rain: { gain:.31, near:1, far:2, diffuse:true }
};
const SCENE_SOUND_SAMPLE = { district:'crowd', line:'daycare' };

function audioWorldPoint(placement, [x,y,z]) {
  if (!placement) return [x,y,z];
  const c = Math.cos(placement.angle), s = Math.sin(placement.angle);
  return [placement.position[0]+x*c-z*s,placement.foundation+y,placement.position[1]+x*s+z*c];
}

function audioDistance(a,b) {
  return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
}

function audioNearest(point, lines) {
  let closest = null, gap = Infinity;
  for (const [a,b] of lines) {
    const length = (b[0]-a[0])**2+(b[2]-a[2])**2;
    const t = length ? clamp(((point[0]-a[0])*(b[0]-a[0])+(point[2]-a[2])*(b[2]-a[2]))/length,0,1) : 0;
    const x = a[0]+(b[0]-a[0])*t, z = a[2]+(b[2]-a[2])*t,
      d = (x-point[0])**2+(a[1]-point[1])**2+(z-point[2])**2;
    if (d < gap) { closest = [x,a[1],z]; gap = d; }
  }
  return closest;
}

// Pick the fitted door and stay on the same floor. Find a turn-around on the public
// circulation network, and leave enough room to reverse the order of the line there.
const daycareRoutes = new WeakMap();
function sceneDaycareRoutes(graph) {
  if (daycareRoutes.has(graph)) return daycareRoutes.get(graph);
  const daycare = PROGRAMS.findIndex(program => program.id === 'day'), routes = [];
  for (const room of graph.nodes.filter(node => node.kind === 'room' && node.program === daycare)) {
    if (routes.some(route => route.floor === room.f)) continue;
    const targets = graph.nodes.filter(node => node.f === room.f &&
      ['corridor','hub','lobby'].includes(node.kind) && audioDistance(node.p,room.p) < 37)
      .sort((a,b) => Math.abs(audioDistance(a.p,room.p)-19)-Math.abs(audioDistance(b.p,room.p)-19));
    for (const target of targets) {
      const path = shortestPath(graph,room.id,target.id,'human',false);
      if (!path?.length || path.some(leg => leg.kind === 'lift' || graph.nodes[leg.to].f !== room.f)) continue;
      const entry = path[0].path, from = entry[0], to = entry[1];
      // Start just inside the entry. Classroom furniture stays clear of the procession.
      const start = entry.length > 2 ? drawingMix(to,from,Math.min(1,1.45/audioDistance(from,to))) : from;
      const points = [start,...entry.slice(1),...path.slice(1).flatMap(leg => leg.path.slice(1))]
        .filter((p,i,all) => !i || audioDistance(p,all[i-1]) > .002);
      const lengths = [0];
      for (let i=1;i<points.length;i++) lengths.push(lengths[i-1]+audioDistance(points[i-1],points[i]));
      const length = lengths.at(-1);
      if (length < 6 || length > 42) continue;
      routes.push({ points, lengths, length, floor:room.f, phase:routes.length*17+3, speed:.72, gap:.68, count:5 });
      break;
    }
    if (routes.length === 2) break;
  }
  daycareRoutes.set(graph,routes);
  return routes;
}

function sampleDaycare(route,time,index) {
  const { points,lengths,length,phase,speed,gap,count } = route,
    margin = gap*(count-1), travelTime = (length-margin)/speed,
    period = 2*(travelTime+7), t = ((time+phase)%period+period)%period,
    returning = t >= travelTime+7, leg = returning ? t-travelTime-7 : t,
    run = Math.min(leg,travelTime)*speed,
    distance = returning ? length-run-index*gap : margin+run-index*gap;
  let i = 1;
  while (i < lengths.length-1 && lengths[i] < distance) i++;
  const a = points[i-1], b = points[i], p = drawingMix(a,b,(distance-lengths[i-1])/(lengths[i]-lengths[i-1])),
    turn = clamp((leg-travelTime-5.4)/1.6,0,1),
    angle = Math.atan2(b[2]-a[2],b[0]-a[0])+Math.PI*(Number(returning)+turn*turn*(3-2*turn));
  return { p, angle, travel:leg < travelTime ? run+index*.21 : undefined };
}

function drawSceneDaycare(mesh,sim,cut,roofVisible,view) {
  if (!state.showPeople || !view?.daycarePopulation) return;
  const colours = ['#954755','#ceb460','#668d90','#826e9d','#bc7358'];
  const time = view.daycareTime ?? sim.clock+(sim.stepBalance ?? 0);
  for (const [group,route] of sceneDaycareRoutes(sim.graph).entries()) {
    if (route.points[0][1]>=cut || (!roofVisible && route.floor===sim.graph.roofLevel)) continue;
    for (let i=0;i<route.count;i++) {
      const {p,angle,travel} = sampleDaycare(route,time,i);
      const detail = visitorViewDetail(view.exploreObserver,audioWorldPoint(view.motionPlacement,p));
      if (detail === 'hidden') continue;
      const height = i ? [.91,.99,.88,1.05][i-1] : 1.68,
        style = visitorAppearance(301+group*19+i,{h:height,w:i ? .36 : .57,cloth:colours[i],
          skin:['#b37e5c','#e5ba8c','#80573f','#ca9873','#a87558'][i],hair:'#47382f'},false);
      lowPolyPerson(mesh,...p,angle,{...style,h:height,w:i ? .36 : .57,aid:null,winter:view.daycareWinter,travel,detail});
    }
  }
}

function soundGroupCenters(mesh, layers) {
  const centers = [];
  for (let i=0;i<mesh.groups.length;i++) {
    const group = mesh.groups[i], kind = layers[group.layer];
    if (!kind) continue;
    const vertices = mesh[kind], end = mesh.groups[i+1]?.[kind] ?? vertices.length;
    if (end === group[kind]) continue;
    const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
    for (let j=group[kind];j<end;j+=10)
      for (let k=0;k<3;k++) { min[k] = Math.min(min[k],vertices[j+k]); max[k] = Math.max(max[k],vertices[j+k]); }
    centers.push([group.layer,drawingMix(min,max,.5)]);
  }
  return centers;
}

function soundShorelines(triangles,y,origin,reach) {
  const edges = new Map();
  for (const tri of triangles ?? []) {
    for (let i=0;i<3;i++) {
      const a = tri[i], b = tri[(i+1)%3];
      if (Math.hypot(a[0]-origin[0],a[1]-origin[2])>reach && Math.hypot(b[0]-origin[0],b[1]-origin[2])>reach) continue;
      const key = [a,b].map(p => p.map(x => x.toFixed(3)).join('/')).sort().join('|');
      const found = edges.get(key);
      if (found) found.count++;
      else edges.set(key,{line:[[a[0],y,a[1]],[b[0],y,b[1]]],count:1});
    }
  }
  return [...edges.values()].filter(edge => edge.count===1).map(edge => edge.line);
}

const sceneAudioLayouts = new WeakMap();
function sceneAudioLayout(scene, graph) {
  const {mesh,placed,motion,district,cut = Infinity} = scene;
  if (sceneAudioLayouts.has(mesh)) return sceneAudioLayouts.get(mesh);
  const plan = district ? placed.sitePlan : null, origin = audioWorldPoint(plan,[0,0,0]), sources = [],
    add = (kind,point,extra = {}) => {
      if (point[1]<cut) sources.push({ id:kind+'/'+sources.length,kind,point,...extra });
    };
  const layers = {
    Atrium_Filter_Fountain_Nozzles:'solid', Atrium_Filter_Inlet_Nozzle:'solid', Site_Infinite_Rinse_Clean_Water_Spray:'glass',
    Site_Attraction_River_Wheel_Structure:'solid', Site_Attraction_Canal_Swing_Structure:'solid'
  };
  for (const [layer,p] of soundGroupCenters(mesh,layers)) {
    if (layer === 'Atrium_Filter_Fountain_Nozzles' || layer === 'Atrium_Filter_Inlet_Nozzle') add('fountain',p);
    else if (layer === 'Site_Infinite_Rinse_Clean_Water_Spray') add('spray',p);
    else add('chain',p);
  }
  graph ??= buildNavigation(placed);
  const daycare = sceneDaycareRoutes(graph).filter(route=>audioWorldPoint(plan,route.points[0])[1]<cut)
    .map(route=>({...route,points:route.points.map(p=>audioWorldPoint(plan,p))}));
  const roomProgram = PROGRAMS.findIndex(program=>program.id==='day'), rooms = graph.nodes.filter(node=>node.kind==='room' && node.program===roomProgram);
  const floors = new Set();
  for (const room of rooms) {
    if (floors.has(room.f)) continue;
    floors.add(room.f);
    add('daycare',audioWorldPoint(plan,[room.p[0],room.p[1]+1,room.p[2]]));
  }
  for (const node of graph.nodes.filter(node=>node.kind==='lobby' || node.kind==='hub')) {
    if (node.kind==='hub' && node.f%2) continue;
    add('crowd',audioWorldPoint(plan,[node.p[0],node.p[1]+1.15,node.p[2]]),{zone:'interior'});
  }
  const coasters = (motion?.features?.coasters ?? []).filter(Boolean);
  for (const [i,coaster] of coasters.entries()) {
    const {p} = siteCoasterTrainPose(coaster,0).car(0);
    add('ride',p,{binding:'coaster-'+i+'-0',coaster:i});
  }
  if (mesh.groups.some(group=>group.layer==='Swing_Crown_and_Seats'))
    add('chain',audioWorldPoint(plan,[0,placed.roofPlan.y+14,0]),{swing:true});
  if (placed.crane?.enabled !== false) {
    const p = audioWorldPoint(plan,[placed.R+19,placed.roofPlan.y*.64,0]);
    if (mesh.groups.some(group=>/Gantry.*Ride|Caterpillar/.test(group.layer))) add('chain',p);
  }
  for (const [i,plaza] of [...(plan?.publicZones ?? []),...(motion?.features?.plazas ?? [])].filter(Boolean).entries()) {
    const p = plaza.centre ?? plaza.center ?? plaza.point;
    if (!Array.isArray(p) || p.length!==2) continue;
    const elevation = plaza.level ?? siteTerrainHeight(plan.terrain,...p);
    add('district',[p[0],elevation+1.2,p[1]],{id:'plaza/'+i});
    if (plaza.kind==='fountain') add('spray',[p[0],elevation+.55,p[1]],{level:.48});
  }
  if (plan) for (const id of graph.siteEntries) {
    const node = graph.nodes[id];
    if (node) add('district',audioWorldPoint(plan,[node.p[0],node.p[1]+1,node.p[2]]));
  }
  if (plan && !sources.some(source=>source.kind==='district'))
    add('district',audioWorldPoint(plan,[placed.R+15,1.2,0]));
  const surface = plan?.surface,
    river = surface ? soundShorelines(surface.existing,surface.level-plan.terrain.datum,origin,1900) : [],
    canal = surface ? soundShorelines(surface.proposed,surface.level-plan.terrain.datum,origin,1500) : [];
  const dispatch = motion?.dispatch;
  const boats = dispatch?.bay.slipCenters.map((offset,i)=>{
    const [x,z] = dispatch.bay.point(dispatch.state(i,0).center,offset);
    return {binding:'fireboat-'+i,point:[x,dispatch.bay.level,z]};
  }) ?? [];
  for (const route of motion?.nativeCanal ?? []) {
    if (route.kind==='electric')
      boats.push({binding:route.id,point:siteCanalLifePose(route,0).p,publicLaunch:true});
  }
  const layout = { origin,radius:placed.R,roof:origin[1]+placed.roofPlan.y,sources,river,canal,daycare,boats };
  sceneAudioLayouts.set(mesh,layout);
  return layout;
}

function sceneAudioMix(source,layout,listener,environment) {
  const cue = SCENE_SOUNDS[source.kind], distance = audioDistance(source.point,listener);
  const winter = environment.seasonMix ?? Number(Boolean(environment.winter));
  if (distance >= cue.far || cue.category && !environment[cue.category] || source.kind==='spray' && winter>=1) return null;
  const inside = Math.hypot(listener[0]-layout.origin[0],listener[2]-layout.origin[2]) < layout.radius &&
    listener[1] >= layout.origin[1]-1.5 && listener[1] <= layout.roof+.5,
    zone = source.zone ?? cue.zone, through = zone && inside !== (zone==='interior'),
    t = clamp((distance-cue.near)/(cue.far-cue.near),0,1),
    floorGap = zone==='interior' && inside && Math.abs(listener[1]-source.point[1])>5,
    seasonal = source.kind==='spray' ? (1-winter)**1.3 :
      1-winter*(1-({river:.69,canal:.22,district:.72,bird:.49}[source.kind] ?? 1));
  return { gain:cue.gain*(1-t)**2.4*seasonal*(through ? .28 : floorGap ? .57 : 1)*(source.level ?? 1),
    cutoff:(12000-11000*t)*(through ? .24 : floorGap ? .48 : source.kind==='district' && t>.25 ? .55 : 1),
    diffuse:Boolean(cue.diffuse || source.kind==='district' && t>.28) };
}
