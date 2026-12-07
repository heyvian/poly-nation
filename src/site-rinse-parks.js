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
      ...wells.map(point => siteDistrictRegion(siteFootprintAt(point,2.7)))],
    grade = point => siteTerrainHeight(terrain,...point),
    dry = bounds => !water.overlapsFootprint(bounds,0.42) && !plan.moat?.footprint.overlapsFootprint(bounds),
    inside = bounds => bounds.every(point => siteInsideOutline(point,parcel)),
    collides = (bounds,low,high,walking = true) => {
      const region = siteDistrictRegion(bounds), face = bounds.map(([x,z])=>[x,0,z]);
      return blocked(bounds,low,high,walking) || occupied.some(({planes,minX,maxX,minZ,maxZ}) =>
        region.minX < maxX && region.maxX > minX && region.minZ < maxZ && region.maxZ > minZ &&
        trimDrawingFace(face,planes).length >= 3);
    }, parks = [];
  for (const [kind,width,depth,reach] of [['towers',20,18,15],['play',13,11,3.2]]) {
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
          const entry = siteLine(center,angle,-width/2+0.18)(0),
            link = sitePublicPathLink(entry,landing,2.35,terrain,water,
              (foot,low,high)=>collides(foot,low,high,false),level,grade(landing)+SITE_PATH_SURFACE);
          if (!link?.outline || !inside(link.outline)) continue;
          const northPenalty = kind === 'towers' ? Math.max(0,position[1]-center[1])*3 : 0,
            distance = Math.hypot(...sub(center,kind === 'towers' ? target : position)),
            score = distance+relief*17+setback*2+northPenalty;
          choices.push({kind,width,depth,angle,center,bounds,level,link,score});
        }
      }
    }
    const best = choices.sort((a,b)=>a.score-b.score)[0];
    if (!best) continue;
    parks.push(best);
    occupied.push(...[best.bounds,best.link.outline].map(siteDistrictRegion));
  }
  return parks;
}

const RINSE_TOWER_POSITIONS = [[-5.7,5.7,10.8,1.21],[-2.6,6.5,8.9,1.12],
  [0.6,6.0,14.1,1.34],[3.8,5.35,7.0,0.94]];

function siteRinseParkVolumes(park) {
  const {level,bounds,link} = park;
  return [
    { ...siteDistrictRegion(bounds), low:level-0.9, high:level+3.2 },
    { ...siteDistrictRegion(link.outline), low:Math.min(link.low,link.high)-0.16, high:Math.max(link.low,link.high)+2.7 },
    ...siteRinseTowerFootprints(park).map(({point,height,radius})=>({
      ...siteDistrictRegion(siteFootprintAt(point,2*radius+0.55)), low:level, high:level+height+.8
    }))
  ];
}

function siteRinseParkContext(context, parks) {
  if (!parks.length) return context;
  const query = siteDistrictIndex(parks.flatMap(siteRinseParkVolumes));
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

function siteRinseTowerFootprints(park) {
  if (park.kind !== 'towers') return [];
  return RINSE_TOWER_POSITIONS.map(([u,v,height,radius])=>({
    point:siteLine(park.center,park.angle,v)(u),height,radius
  }));
}

// A turned tank with dished heads, coloured jacket courses and visible lower connections.
function drawRinseTower(mesh, point, grade, height, radius, index) {
  const [x,z] = point, neck = grade+height, bottom = neck-3.72*radius,
    steel = rgb('#797087'), plate = rgb('#aca89a'), collar = rgb('#5f576e'),
    courses = ['#736280','#9a80a4','#ad91b1','#c5b396','#9baeb0','#8ca6a6','#a792b1','#90749c','#796986'].map(rgb),
    profile = [[0,0.22],[.10,.61],[.31,.87],[.58,.99],[.79,1],[.85,1],[.92,1],[.98,1],[1,0.98],
      [1.08,0.96]],
    body = profile.map(([h,r],i)=>[i===9 ? neck-0.78*radius : bottom+h*2.73*radius,r*radius]);
  const rings = [...body,[neck-.50*radius,.87*radius],[neck-.23*radius,.61*radius],[neck,.22*radius]],
    segments = 24,
    ring = ([y,r],k)=>[x+Math.cos(k*TAU/segments)*r,y,z+Math.sin(k*TAU/segments)*r];
  const riser = (px,pz,a,b,diameter,color) => drawAtriumServiceTube(mesh,[[px,a,pz],[px,b,pz]],diameter,color,14);
  riser(x,z,grade-0.10,grade+0.23,radius*1.32,plate);
  riser(x,z,grade+0.23,bottom+0.14,radius*0.41,steel);
  riser(x,z,grade+0.22,grade+0.36,radius*0.64,collar);
  riser(x,z,bottom-0.16,bottom+0.06,radius*0.61,collar);
  riser(x,z,neck-0.035,neck+0.52,radius*0.27,steel);
  riser(x,z,neck+0.46,neck+0.53,radius*0.38,collar);
  for (let i=1;i<rings.length;i++) for (let j=0;j<segments;j++) {
    const a=rings[i-1], b=rings[i], tone=courses[Math.min(courses.length-1,Math.max(0,i-2))];
    const color = j%6 === index%6 && i>3 && i<10 ? tone.map(v=>v*.90) : tone;
    mesh.quad(ring(a,j+1),ring(a,j),ring(b,j),ring(b,j+1),color);
  }
  for (let j=0;j<segments;j++) {
    mesh.tri([x,bottom,z],ring(rings[0],j),ring(rings[0],j+1),collar);
    mesh.tri([x,neck,z],ring(rings.at(-1),j+1),ring(rings.at(-1),j),collar);
  }
  for (const turn of [0,TAU/3,2*TAU/3]) {
    const a = turn+index*0.32, px=x+Math.cos(a)*radius*.36, pz=z+Math.sin(a)*radius*.36;
    drawAssemblyMember(mesh,[px,grade+.22,pz],[x+Math.cos(a)*radius*.16,bottom-.14,z+Math.sin(a)*radius*.16],0.09,steel);
  }
}

function drawSiteRinseParks(mesh, plan, parks, winter) {
  const paving = rgb(winter ? '#bfc2be' : '#bab5a5'), stone = rgb('#a8a69c'),
    timber = rgb('#ab8761'), frame = rgb('#685d74'), clean = rgb('#78b9c8'), bronze = rgb('#b97853');
  for (const park of parks) {
    const { kind, width, depth, angle, level, center, bounds, link } = park, main = kind === 'towers',
      at = (u,v,y=0) => { const [x,z] = siteLine(center,angle,v)(u); return [x,level+y,z]; },
      box = (u,v,y,w,h,d,color) => mesh.box(...at(u,v,y),w,h,d,angle,color,true),
      tube = (points,diameter,color,sides = 10) => drawAtriumServiceTube(mesh,points,diameter,color,sides),
      surface = (u,v,hx,hz,y,c) => mesh.quad(at(u-hx,v-hz,y),at(u-hx,v+hz,y),at(u+hx,v+hz,y),at(u+hx,v-hz,y),c),
      pad = main ? [0,-3.2,6.95,3.60] : [0,0.55,4.35,3.45],
      [u,v,hx,hz] = pad, title = main ? 'Infinite Rinse monument court' : 'Infinite Rinse neighbourhood splash park';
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
      mesh.mark('Site_Infinite_Rinse_Monument_Towers','Four staggered vessels marking the Infinite Rinse works');
      siteRinseTowerFootprints(park).forEach(({point,height,radius},i)=>drawRinseTower(mesh,point,level,height,radius,i));
      mesh.mark('Site_Infinite_Rinse_Warming_Shelter','Timber wind shelter with hydronic benches beside the tower field');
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
      drawRinseHeatConnection(mesh,plan,park,at,bronze);
    } else {
      mesh.mark('Site_Infinite_Rinse_Court_Seating','Low timber seat beside the smaller splash park');
      box(0,4.58,.0,3.80,.37,.33,stone);
      box(0,4.52,.37,3.84,.082,.48,timber);
    }
    if (winter) drawRinseWinterPlay(mesh,at,pad,main,surface);
    else drawRinseSplashPlay(mesh,at,pad,main,tube,clean,frame);
  }
}

function drawRinseHeatConnection(mesh, plan, park, at, bronze) {
  if (!plan.rinseWells) return;
  const [x,,z] = plan.rinseWells.endpoint, depth = Math.min(park.level-1.45,plan.water.level-1.3,plan.floor-2.75);
  mesh.mark('Site_Infinite_Rinse_Buried_Heat_Loop','Schematic secondary supply and return between the core heat exchanger and warming benches');
  for (const offset of [-0.22,0.22]) {
    const [a,,b] = at(7.0+offset,2.15), shift = offset>0 ? .20 : 0,
      points = [[x+offset+.85,depth+.72,z+.68],[x+offset+.85,depth+shift,z+.68],
        [a,depth+shift,b],[a,park.level-.34,b]],
      local = [at(7.0+offset,2.15,-.34),at(3.05,2.15+offset,-.34),at(3.05,2.15+offset,.22)];
    drawAtriumServiceTube(mesh,atriumPipeElbows(points,.28),.126,bronze,10);
    drawAtriumServiceTube(mesh,atriumPipeElbows(local,.14),.083,bronze,10);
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
  for (const x of hoops) for (const side of [-1,1]) {
    for (const offset of [-0.22,0.22]) {
      const curve = Array.from({length:18},(_,i)=>{
        const t=i/17;
        return at(x+.6+offset*t,v+side*(hz-.55-1.9*t),.06+(1.46+offset)*4*t*(1-t));
      });
      for (let i=1;i<curve.length;i++) {
        const a=curve[i-1], b=curve[i], d=.040*(1-i/22)+.01;
        mesh.quad([a[0]-d,a[1],a[2]],a.map((value,k)=>k===0 ? value+d : value),
          [b[0]+d,b[1],b[2]],[b[0]-d,b[1],b[2]],water,mesh.glass,.66);
        mesh.quad([a[0],a[1],a[2]-d],[a[0],a[1],a[2]+d],
          [b[0],b[1],b[2]+d],[b[0],b[1],b[2]-d],water,mesh.glass,.64);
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
