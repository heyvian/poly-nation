'use strict';

// Fit the civic works on registered dry land before placing adjacent attractions.
function fitSiteRinseParks(plan, registration, paths, blocked) {
  if (!plan || !paths.paths.length) return [];
  const { terrain, water, position, rinseWells } = plan, parcel = westVillageParcel(registration),
    wells = rinseWells?.wellheads ?? [], target = wells.length ? wells[Math.floor(wells.length / 2)] : position,
    edge = Math.max(plan.radius + MODULE.depth + 2, (plan.runway?.radii.at(-1) ?? 0) + 2),
    occupied = [...siteLobbyGroundRegions(plan.accesses), ...(plan.gantryBoarding?.protection ?? []),
      ...(plan.boatBay ? [...siteFirehallFootprints(plan.boatBay),plan.boatBay.connection.outline].map(siteDistrictRegion) : []),
      ...[plan.climbingPlaza, plan.pumphousePlaza].filter(Boolean)
        .flatMap(zone => [zone.bounds,zone.link?.outline,zone.tie?.outline].filter(Boolean).map(siteDistrictRegion)),
      ...wells.map(point => siteDistrictRegion(siteFootprintAt(point,2.7))),
      ...siteRinseMonumentVolumes(plan.rinseMonuments)],
    grade = point => siteTerrainHeight(terrain,...point),
    dry = bounds => !water.overlapsFootprint(bounds,0.42) && !plan.moat?.footprint.overlapsFootprint(bounds),
    inside = bounds => bounds.every(point => siteInsideOutline(point,parcel)),
    collides = (bounds,low,high,walking = true) => {
      const region = siteDistrictRegion(bounds), face = bounds.map(([x,z])=>[x,0,z]);
      return blocked(bounds,low,high,walking) || occupied.some(({planes,minX,maxX,minZ,maxZ}) =>
        region.minX < maxX && region.maxX > minX && region.minZ < maxZ && region.maxZ > minZ &&
        trimDrawingFace(face,planes).length >= 3);
    }, parks = [];
  for (const [kind,width,depth,reach] of [['splash',20,18,3.2],['play',13,11,3.2]]) {
    const choices = [];
    for (const path of paths.paths) {
      const route = siteDistrictRoute(path.points);
      for (let station=6; station<route.length-6; station+=4.2) {
        const landing = route.at(station), tangent = route.locate(station).angle;
        if (!siteInsideOutline(landing,parcel) || water.overlaps(landing,0.55)) continue;
        for (const side of [-1,1]) for (const setback of [1.65,3.4,6.8]) {
          const angle = tangent + (side < 0 ? Math.PI : 0),
            center = route.at(station,side*(path.width/2+width/2+setback)),
            bounds = siteFootprintAt(center,width,depth,angle),
            separation = parks.length ? Math.hypot(...sub(center,parks[0].center)) : 0;
          if (Math.hypot(...sub(center,position)) < edge+4 || bounds.some(p=>Math.hypot(...sub(p,position)) < edge) ||
              (parks.length && separation < 41) || !inside(bounds)) continue;
          const levels = [center,...bounds,...bounds.map((point,i)=>drawingMix(point,bounds[(i+1)%4],0.5))].map(grade),
            level = Math.max(...levels)+0.065, relief = level-Math.min(...levels);
          if (relief > 0.83 || !dry(bounds) || collides(bounds,level-0.9,level+reach)) continue;
          const entry = siteLine(center,angle,-width/2)(0), near = paths.nearest(landing,0.03),
            link = sitePublicPathLink(entry,landing,2.35,terrain,water,
              (foot,low,high)=>collides(foot,low,high,false),level,grade(landing)+SITE_PATH_SURFACE,{arrival:near});
          if (!link?.outline || !inside(link.outline)) continue;
          const northPenalty = kind === 'splash' ? Math.max(0,position[1]-center[1])*3 : 0,
            distance = Math.hypot(...sub(center,kind === 'splash' ? target : position)),
            score = distance+relief*17+setback*2+northPenalty,
            walk = sitePathLinkPoints(link),
            pathGrade = Math.max(...walk.slice(1).map(([x,y,z],i)=>{
              const [a,b,c] = walk[i];
              return Math.abs(y-b)/Math.max(0.001,Math.hypot(x-a,z-c));
            }));
          choices.push({kind,width,depth,angle,center,bounds,level,link,landing,score,pathGrade,route,station,side});
        }
      }
    }
    const gentle = choices.filter(({pathGrade})=>pathGrade<=0.050001),
      best = (gentle.length ? gentle : choices).sort((a,b)=>a.score-b.score)[0];
    if (!best) continue;
    const { route,station,side,...park } = best, from = Math.max(0,station-18), to = Math.min(route.length,station+18),
      steps = Math.max(1,Math.ceil(to-from));
    const promenade = Array.from({length:steps+1},(_,i)=>{
      const t = i/steps, at = route.at(from+(to-from)*(side > 0 ? t : 1-t));
      return [at[0],grade(at)+SITE_PATH_SURFACE,at[1]];
    });
    parks.push({...park,promenade});
    occupied.push(...[best.bounds,best.link.outline].map(siteDistrictRegion));
  }
  return parks;
}

function siteRinseParkVolumes(park) {
  const {level,bounds,link} = park;
  return [
    { ...siteDistrictRegion(bounds), low:level-0.9, high:level+3.2 },
    { ...siteDistrictRegion(link.outline), low:Math.min(link.low,link.high)-0.16, high:Math.max(link.low,link.high)+2.7 },
  ];
}

function siteRinseVolumes(plan) {
  return [...(plan?.rinseParks ?? []).flatMap(siteRinseParkVolumes),...siteRinseMonumentVolumes(plan?.rinseMonuments)];
}

function siteRinseContext(context, volumes) {
  if (!volumes.length) return context;
  const query = siteDistrictIndex(volumes);
  const overlaps = corners => {
    const footprint = siteDistrictRegion(corners), face = corners.map(([x,z])=>[x,0,z]);
    return footprint ? query(footprint).flatMap(region=>{
      const contact = trimDrawingFace(face,region.planes);
      return contact.length >= 3 ? [{ region,contact }] : [];
    }) : [];
  };
  const test = (corners,low = -Infinity,high = Infinity,walking = true) =>
    context(corners,low,high,walking) || overlaps(corners).some(({region,contact})=>
      region.low < high+.10 && region.high > (typeof low === 'function' ? Math.min(...contact.map(low)) : low)-.10);
  test.highest = corners => Math.max(context.highest(corners),...overlaps(corners).map(({region})=>region.high));
  return test;
}

function drawSiteRinseParks(mesh, plan, parks, winter) {
  const paving = rgb(winter ? '#bfc2be' : '#bab5a5'), stone = rgb('#a8a69c'),
    timber = rgb('#ab8761'), frame = rgb('#685d74'), clean = rgb('#78b9c8'), bronze = rgb('#b97853');
  for (const park of parks) {
    const { kind, width, depth, angle, level, center, bounds, link } = park, main = kind === 'splash',
      at = (u,v,y=0) => { const [x,z] = siteLine(center,angle,v)(u); return [x,level+y,z]; },
      box = (u,v,y,w,h,d,color) => mesh.box(...at(u,v,y),w,h,d,angle,color,true),
      tube = (points,diameter,color,sides = 10) => drawAtriumServiceTube(mesh,points,diameter,color,sides),
      surface = (u,v,hx,hz,y,c) => mesh.quad(at(u-hx,v-hz,y),at(u-hx,v+hz,y),at(u+hx,v+hz,y),at(u+hx,v-hz,y),c),
      pad = main ? [0,-3.2,6.95,3.60] : [0,0.55,4.35,3.45],
      [u,v,hx,hz] = pad, title = main ? 'Infinite Rinse splash and warming court' : 'Infinite Rinse neighbourhood splash park';
    mesh.mark('Site_Infinite_Rinse_Court',title);
    const top = bounds.map(([x,z])=>[x,level,z]), bottom = bounds.map(([x,z])=>[x,siteTerrainHeight(plan.terrain,x,z)-.08,z]);
    mesh.quad(...top.slice().reverse(),paving);
    for (let i=0;i<top.length;i++) {
      const next = (i+1)%top.length;
      mesh.quad(top[i],top[next],bottom[next],bottom[i],stone);
    }
    drawSiteLobbyTie(mesh,link,winter);
    mesh.mark('Site_Infinite_Rinse_Pad','Flush paved play surface with recessed drain channels');
    surface(...pad,0.018,rgb('#a8b3ae'));
    for (const side of [-1,1]) {
      surface(u,v+side*(hz+0.025),hx,.078,.021,frame);
      for (let s=-hx+.20;s<hx-.12;s+=.31) surface(u+s,v+side*(hz+.025),.029,.08,.023,stone);
    }
    if (main) {
      mesh.mark('Site_Infinite_Rinse_Warming_Shelter','Timber wind shelter with hydronic benches beside the splash court');
      for (const s of [-3.6,3.6]) for (const t of [-.54,2.64]) box(s,t,0,.13,2.48,.13,frame);
      box(0,2.62,.14,7.24,2.24,.095,frame);
      for (let s=-3.48;s<3.6;s+=.31) box(s,2.54,.12,.15,2.20,.068,timber);
      box(0,1.08,2.48,7.68,.175,3.70,frame);
      for (const s of [-1.79,1.79]) {
        box(s,2.08,0,2.99,.39,.48,stone);
        box(s,2.06,.39,3.08,.092,.61,timber);
        for (let k=0;k<3;k++) box(s,2.34,.49+k*.13,3.08,.086,.11,timber);
        mesh.mark('Site_Infinite_Rinse_Hydronic_Supply_and_Return','Recovered heat circulates through separate bench supply and return pipes');
        for (const offset of [0,.17]) tube([at(s-1.42,1.91+offset,.14),at(s+1.42,1.91+offset,.14)],.076,bronze);
        mesh.mark('Site_Infinite_Rinse_Shelter_Downlights', 'Recessed lights under the wind shelter');
        drawSiteCutoffLight(mesh,at(s,2.48,1.94),siteLine(center,angle,.83)(s),{
          mounted:true,height:.44,angle,width:1.0,length:1.25,surface:()=>level});
      }
      if (winter) {
        mesh.mark('Site_Infinite_Rinse_Shelter_Snow','Snow on the shelter roof and clear pavement below');
        box(0,1.09,2.656,7.5,.085,3.55,rgb('#e2e9e8'));
      }
    } else {
      mesh.mark('Site_Infinite_Rinse_Court_Seating','Low timber seat beside the smaller splash park');
      box(0,4.58,.0,3.80,.37,.33,stone);
      box(0,4.52,.37,3.84,.082,.48,timber);
    }
    const heater = main ? [4.75,2.06] : [3.05,4.52], [x,,z] = at(...heater);
    mesh.mark('Site_Infinite_Rinse_Heat_Cattail',`Hydronic cattail · ${main ? 'warming court' : 'neighbourhood court'}`);
    drawSiteRinseCattail(mesh,{point:[x,z],base:level-.07,level,height:2.54,head:1.12,radius:.32,
      color:winter ? '#b96d51' : '#7b6855',band:winter ? '#e5b37b' : '#ad9572'},{radius:.38,top:level+.065});
    const collector = at(...(main ? [.0,1.08,2.77] : [4.73,4.63,.43]));
    drawRinseSolarCollector(mesh,collector,winter);
    drawRinseHeatConnection(mesh,plan,park,at,heater,collector,main,bronze);
    if (!winter) drawSiteCoolingMist(mesh,at(...heater,3.15),at(heater[0],heater[1]-2.0,2.42));
    if (winter) drawRinseWinterPlay(mesh,at,pad,main,surface);
    else drawRinseSplashPlay(mesh,at,pad,main,tube,clean,frame);
  }
}

function drawRinseSolarCollector(mesh, [x,y,z], winter) {
  const front = [x-.65,y+.064,z-.36], rear = [x-.65,y+.38,z+.36],
    right = point=>[point[0]+1.30,point[1],point[2]],
    frame = rgb('#405956'), glass = rgb('#355a68'), bars = rgb('#7d9198');
  mesh.mark('Site_Infinite_Rinse_Solar_Thermal','South-facing solar thermal collector on the winter hot-water circuit');
  mesh.quad(front,rear,right(rear),right(front),glass);
  for (const [a,b] of [[front,rear],[rear,right(rear)],[right(rear),right(front)],[right(front),front]])
    drawAssemblyMember(mesh,a,b,.053,frame);
  for (const step of [.26,.52,.78,1.04])
    drawAssemblyMember(mesh,[front[0]+step,front[1]+.008,front[2]], [rear[0]+step,rear[1]+.008,rear[2]],.013,bars);
  for (const side of [-1,1]) drawAssemblyMember(mesh,[x+side*.59,y,z+.34],[x+side*.59,rear[1],z+.34],.052,frame);
  mesh.box(x+.68,y+.11,z+.22,.10,.12,.12,0,rgb(winter ? '#bc845a' : '#77776d'),true);
}

function drawRinseHeatConnection(mesh, plan, park, at, heater, collector, main, bronze) {
  const [x,,z] = plan.rinseWells?.endpoint ?? [plan.position[0],plan.floor,plan.position[1]],
    depth = Math.min(park.level-1.45,plan.water.level-1.3,plan.floor-2.75);
  for (const offset of [-0.22,0.22]) {
    const junction = main ? [7.0+offset,2.15] : [heater[0]+offset,heater[1]],
      [a,,b] = at(...junction), shift = offset>0 ? .20 : 0,
      points = [[x+offset+.85,depth+.72,z+.68],[x+offset+.85,depth+shift,z+.68],
        [a,depth+shift,b],[a,park.level-.34,b]],
      emitter = at(heater[0]+offset*.21,heater[1],-.12);
    mesh.mark('Site_Infinite_Rinse_Buried_Heat_Loop','Hot-water supply and return from Infinite Rinse to the court cattail');
    drawAtriumServiceTube(mesh,atriumPipeElbows(points,.28),.126,bronze,10);
    mesh.mark('Site_Infinite_Rinse_Heat_Loop_Terminations','Local connections to the solar collector and warming court fixtures');
    drawAtriumServiceTube(mesh,[at(...junction,-.34),emitter,[emitter[0],park.level+1.95,emitter[2]]],.073,bronze,10);
    const c = [collector[0]+.69,collector[1]+.10+offset*.19,collector[2]+.18],
      leg = main ? at(3.59+offset*.18,2.60,2.56) : [c[0],collector[1],c[2]],
      solar = [c,[c[0],leg[1],c[2]],...(main ? [leg] : []),[leg[0],park.level-.34,leg[2]],at(...junction,-.34)];
    drawAtriumServiceTube(mesh,atriumPipeElbows(solar,.10),.046,bronze,8);
    if (main) {
      const bench = [at(...junction,-.34),at(3.05,2.15+offset,-.34),at(3.05,2.15+offset,.22)];
      drawAtriumServiceTube(mesh,atriumPipeElbows(bench,.14),.083,bronze,10);
    }
  }
}

function fitSiteMistingTowers(plan, landscape) {
  const towers = [], parks = plan.rinseParks ?? [];
  for (const path of siteDistrictReroutedVectors(landscape.network,plan.reroute).paths) {
    const route = siteDistrictRoute(path.points);
    for (let station=7.6; station<route.length-6; station+=18.6) {
      const target = route.at(station);
      if (Math.hypot(...sub(target,plan.position))>295) continue;
      for (const side of [-1,1]) {
        const point = route.at(station,side*(path.width/2+1.35));
        if (!landscape.clear(point,.43) || parks.some(park=>siteInsideOutline(point,park.bounds)) ||
            towers.some(other=>Math.hypot(...sub(other.point,point))<23)) continue;
        towers.push({point,target});
        break;
      }
    }
  }
  // Sample all fitted path corridors, including the ones encountered last.
  return towers.length <= 32 ? towers : Array.from({length:32},(_,i)=>towers[Math.round(i*(towers.length-1)/31)]);
}

function drawSiteMistingTowers(mesh, plan, towers, winter) {
  for (const {point:[x,z],target:[a,b]} of towers) {
    const y = siteTerrainHeight(plan.terrain,x,z), dx = a-x, dz = b-z, span = Math.hypot(dx,dz),
      nozzle = [x+.32*dx/span,y+2.62,z+.32*dz/span], head = [x,y+2.62,z],
      metal = rgb('#537875');
    mesh.mark('Site_Infinite_Rinse_Mist_Tower','Seasonal clean-water misting tower beside the promenade');
    drawAtriumServiceTube(mesh,[[x,y-.07,z],[x,y+.08,z]],.47,rgb('#b8b6a5'),12);
    drawAtriumServiceTube(mesh,[[x,y,z],head,nozzle],.125,metal,10);
    drawAtriumServiceTube(mesh,[head,nozzle],.176,rgb('#647f7b'),10);
    if (!winter) drawSiteCoolingMist(mesh,nozzle,[x+2.45*dx/span,y+1.83,z+2.45*dz/span]);
  }
}

function drawSiteCoolingMist(mesh, start, end) {
  mesh.mark('Site_Infinite_Rinse_Cooling_Mist','Fine summer mist from the independent clean-water network');
  const [dx,,dz] = sub(end,start), span = Math.hypot(dx,dz),
    color = rgb('#cfdee0'), horizontal = [-dz/span,0,dx/span],
    stations = [[0,.07,.04],[.36,.29,.26],[.72,.66,.12],[1.0,.88,0]],
    profile = [-1,0,1];
  for (const turn of [-.82,0,.82]) {
    const axis = [horizontal[0]*Math.cos(turn),Math.sin(turn),horizontal[2]*Math.cos(turn)],
      point = ([t,w],side)=>drawingMix(start,end,t).map((v,i)=>v+axis[i]*w*side);
    for (let i=1;i<stations.length;i++) for (let edge=1;edge<profile.length;edge++) {
      const a = stations[i-1], b = stations[i], u = profile[edge-1], v = profile[edge],
        p = point(a,u), q = point(a,v), r = point(b,v), s = point(b,u),
        alpha = (station,value)=>(1-Math.abs(value))*station[2];
      mesh.tri(p,q,r,color,mesh.glass,[alpha(a,u),alpha(a,v),alpha(b,v)]);
      mesh.tri(p,r,s,color,mesh.glass,[alpha(a,u),alpha(b,v),alpha(b,u)]);
    }
  }
}

function drawRinseSplashPlay(mesh, at, [u,v,hx,hz], main, tube, water, iron) {
  const hoops = main ? [-3.7,0,3.7] : [-1.75,1.75];
  mesh.mark('Site_Infinite_Rinse_Splash_Fixtures','Ground nozzles and spray hoops on a separate clean-water loop');
  for (const x of hoops) {
    const arc = Array.from({length:17},(_,i)=>at(x,v+Math.cos(i*Math.PI/16)*1.57,.08+2.30*Math.sin(i*Math.PI/16)));
    tube(arc,.105,rgb('#c8a360'),12);
    for (const s of [-1,1]) tube([at(x,v+s*1.57,.022),at(x,v+s*1.57,.102)],.24,iron);
  }
  for (const x of hoops) for (const side of [-1,1])
    tube([at(x+.6,v+side*(hz-.55),.023),at(x+.6,v+side*(hz-.55),.055)],.23,iron);
  mesh.mark('Site_Infinite_Rinse_Clean_Water_Spray','Summer jets from the independent clean-water circuit');
  const live = window.polyNationNativeLife === true, count = live ? 28 : 18,
    ribbon = (a,b,c,d,start,end,alpha) => {
      if (live) {
        mesh.tri(a,b,c,water,mesh.glass,[start,start,end]);
        mesh.tri(a,c,d,water,mesh.glass,[start,end,end]);
      } else mesh.quad(a,b,c,d,water,mesh.glass,alpha);
    };
  for (const x of hoops) for (const side of [-1,1]) {
    for (const offset of [-0.22,0.22]) {
      const curve = Array.from({length:count},(_,i)=>{
        const t=i/(count-1);
        return at(x+.6+offset*t,v+side*(hz-.55-1.9*t),.06+(1.46+offset)*4*t*(1-t));
      });
      for (let i=1;i<curve.length;i++) {
        const a=curve[i-1], b=curve[i], t=i/(count-1), d=live ? .024+t*.018 : .040*(1-i/22)+.01,
          end=.08+.84*t, start=end-.84/(count-1);
        ribbon([a[0]-d,a[1],a[2]],[a[0]+d,a[1],a[2]],
          [b[0]+d,b[1],b[2]],[b[0]-d,b[1],b[2]],start,end,.66);
        ribbon([a[0],a[1],a[2]-d],[a[0],a[1],a[2]+d],
          [b[0],b[1],b[2]+d],[b[0],b[1],b[2]-d],start,end,.64);
      }
    }
  }
}

function drawRinseWinterPlay(mesh, at, [u,v,hx,hz], main, surface) {
  if (main) {
    mesh.mark('Site_Infinite_Rinse_Winter_Practice_Ice','Seasonal practice-skating surface on the drained splash court');
    const ice = rgb('#b4ccd0'), boards = rgb('#829b9b');
    surface(u,v,hx-.15,hz-.15,.042,ice);
    for (const side of [-1,1]) for (const end of [-1,1]) {
      const a = end*(hx-.24), b = side*(hz-.17);
      drawAssemblyMember(mesh,at(a,v+b,.11),at(a*.37,v+b,.11),.18,boards);
      drawAssemblyMember(mesh,at(a,v+b,.11),at(a,v+b*.6,.11),.18,boards);
    }
    for (let i=0;i<20;i++) {
      const a=i*TAU/20,b=(i+.54)*TAU/20,
        point=(t)=>at(Math.cos(t)*(hx*.67),v+Math.sin(t)*(hz*.60),.045);
      mesh.line(point(a),point(b),rgb('#819eae'));
    }
  } else {
    mesh.mark('Site_Infinite_Rinse_Winter_Snow_Play','Shallow snow-play mounds and loose blocks on the smaller drained park');
    const snow = rgb('#dce6e8');
    surface(u,v,hx-.10,hz-.1,.065,snow);
    for (const [x,z,r,height] of [[-2.0,1.1,1.68,.58],[1.31,.56,1.39,.46],[2.64,2.48,.88,.29]]) {
      const [cx,,cz] = at(x,z);
      drawSnowDrift(mesh,[cx,cz],()=>at(0,0,.065)[1],r,.75,height,0.35+x);
    }
    for (const [x,z] of [[-2.85,-.60],[-1.70,-.91],[.12,2.22]]) {
      const [cx,y,cz] = at(x,z,.06);
      mesh.box(cx,y,cz,.51,.32,.38,x*.65,snow,true);
    }
  }
}
