'use strict';

// The atrium has its own interior palette. Its finishes leave the program areas,
// structure and pedestrian graph available to the same architectural study.
const ATRIUM_MATERIAL_OPTIONS = {
  mast: { clt: 'Curved CLT rings', steel: 'Exposed steel' },
  walks: { larch: 'Larch decking', oak: 'Smoked oak decking', concrete: 'Brushed concrete' },
  filter: { marsh: 'Planted marsh and dark soil', gravel: 'Gravel beds and rushes' },
  pool: { planted: 'Planted beds only', bathing: 'Bathing pool where it fits' }
};
const ATRIUM_WALK_FINISH_DEPTH = 0.024;
const ATRIUM_PERIMETER_WALK_WIDTH = 1.25;
const ATRIUM_FILTER_AISLE = 1.65;
const ATRIUM_FILTER_DEPTH = 1;
const ATRIUM_POOL_SIDES = 48;
const CORE_DLT_WOOD = rgb('#c1a37b');
const LIFT_PLANK_WOOD = rgb('#b28f65');
const ATRIUM_GUARD_WOOD = rgb('#634d3c');

function atriumMaterialSettings(assignments) {
  return Object.fromEntries(Object.entries(ATRIUM_MATERIAL_OPTIONS).map(([field, options]) => {
    const chosen = assignments?.atrium?.[field];
    return [field, Object.hasOwn(options, chosen) ? chosen : Object.keys(options)[0]];
  }));
}

function atriumMaterialPalette(assignments, detail = 1) {
  const settings = atriumMaterialSettings(assignments),
    walk = settings.walks === 'larch' ? ['#b99b70','#c6aa82','#a48966','#8c724e'] :
      settings.walks === 'oak' ? ['#8b6c52','#a18365','#7d644f','#684f40'] :
        ['#aaa99e','#afaea4','#a29f94','#838d86'];
  return { ...settings, detail, timber: settings.walks !== 'concrete', boards: walk.map(rgb) };
}

function atriumDryFootprint(model) {
  const plan = model.sitePlan;
  if (!plan?.water) return () => true;
  const [x,z] = plan.position, c = Math.cos(plan.angle), s = Math.sin(plan.angle);
  return points => !plan.water.overlapsFootprint(points.map(([u,v])=>[x+c*u-s*v,z+s*u+c*v]));
}

function atriumOval(frame, length, breadth, shape = 3.2, count = 24) {
  const power = 2 / shape, curve = v => Math.sign(v) * Math.abs(v) ** power;
  return Array.from({length:count},(_,i)=>{
    const angle = i*TAU/count;
    return frame(curve(Math.cos(angle))*length/2,curve(Math.sin(angle))*breadth/2);
  });
}

function atriumSectionFrame(x,z,angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return (u,v) => [x + u*c - v*s,z + u*s + v*c];
}

// Fit a separate bathing court in a dry pocket. Preserve both approaches, the
// circular walk, the canal access, and the climbing belay area at ground level.
function atriumBathingCourt(model, dry, top) {
  const { greenhouse:g, r } = model, climb = planAtriumClimbing(model)?.pad,
    paths = g.approaches ?? g.points.slice(1).map((p,i)=>[g.points[i],p]),
    protectedAreas = (model.circulation.stairs ?? []).filter(({f})=>f===1),
    stairClear = (a,d) => protectedAreas.every(q=> d < r-q.width-.62 ||
      angDist(a,(q.top+q.bottom)/2) > Math.abs(q.top-q.bottom)/2+q.half+.62/r),
    deckClear = atriumClimbClearance(model);
  const clear = points => dry(points) && points.every(([x,z])=>{
    const d = Math.hypot(x,z), a = Math.atan2(z,x);
    return d > g.ringRadius + g.width/2 + .66 && d < r-.22 && stairClear(a,d) &&
      deckClear(a,top+2.05,d-.04,d+.04,.15/r) &&
      (!climb || d < climb.inner-.3 || angDist(a,climb.angle) > climb.half+.31/r) &&
      paths.every(path=>canalWalkDistance([x,z],path).distance > g.width/2+.65);
  });
  for (const [length,breadth] of [[7.4,4.8],[6.1,4.05],[4.9,3.55]]) {
    const d=r-2.0-breadth/2;
    if (d < g.ringRadius+g.width/2+breadth/2+.66) continue;
    for (let i=0;i<48;i++) {
      const angle=g.axis+Math.PI/3+TAU*i/48, c=Math.cos(angle),s=Math.sin(angle),
        frame=(u,v)=>[(d+v)*c+u*s,(d+v)*s-u*c],
        boundary=atriumOval(frame,length,breadth,3.7,ATRIUM_POOL_SIDES),
        approach=[frame(-.74,breadth/2-.24),frame(.74,breadth/2-.24),
          frame(.74,r-d-.98),frame(-.74,r-d-.98)];
      if (clear(boundary) && clear(approach)) return {frame,length,breadth,boundary,approach};
    }
  }
  return null;
}

function atriumPoolBounds(court, pad = 0.42) {
  return court && siteDistrictRegion(atriumOval(court.frame,court.length+pad,court.breadth+pad,3.7,ATRIUM_POOL_SIDES))?.planes;
}

const atriumFilterLayouts = new WeakMap();

function atriumGroundStairClear(model) {
  const stairs = (model.circulation.stairs ?? []).filter(stair=>stair.f===1);
  return ([x,z], margin)=>stairs.every(q=>Math.hypot(x,z)<model.r-q.width-margin ||
    angDist(Math.atan2(z,x),(q.top+q.bottom)/2)>Math.abs(q.top-q.bottom)/2+q.half+margin/model.r);
}

function atriumFilterMode() {
  return atriumMaterialSettings(materialWorkspace.assignments()).pool;
}

// Keep level aisles along the basin rows and carry them through the
// breaks between larger cells. Layout does not depend on the rendering detail.
function atriumFilterLayout(model, mode) {
  const saved = atriumFilterLayouts.get(model);
  if (saved?.has(mode)) return saved.get(mode);
  const {greenhouse:g,r} = model, {axis} = g, dry=atriumDryFootprint(model),
    top=dockWalkLevel(buildStorey(model,0)), stairs=atriumGroundStairClear(model),
    pool=mode==='bathing' ? atriumBathingCourt(model,dry,top) : null,
    reserved=[atriumPoolBounds(pool),pool && siteDistrictRegion(pool.approach)?.planes].filter(Boolean),
    clear = outline=>dry(outline) && outline.every(p=>stairs(p,.62)) &&
      !reserved.some(planes=>trimDrawingFace(outline.map(([x,z])=>[x,0,z]),planes).length>=3),
    beds=atriumClimbBeds(model,g.beds,axis), cells=[];
  function add(frame,length,width,satellite = false) {
    const outline=atriumOval(frame,length,width,3.45,ATRIUM_POOL_SIDES);
    cells.push({frame,length,width,outline,satellite,seating:!satellite && length>=4.2 && width>=1.95});
  }
  for (const bed of beds) {
    const frame=atriumSectionFrame(bed.x,bed.z,axis), w=bed.width-(ATRIUM_FILTER_AISLE-.90),
      end=bed.depth/2-.08, count=Math.max(1,Math.ceil(2*end/.53)), runs=[];
    if (w<.8 || end<.74) continue;
    for (let i=0;i<count;i++) {
      const a=-end+2*end*i/count,b=-end+2*end*(i+1)/count,
        outline=[frame(a,-w/2),frame(b,-w/2),frame(b,w/2),frame(a,w/2)];
      if (!clear(outline)) continue;
      if (runs.at(-1)?.[1]===a) runs.at(-1)[1]=b;
      else runs.push([a,b]);
    }
    for (const [a,b] of runs) {
      const count=Math.max(1,Math.round((b-a)/11.2)),
        length=(b-a-(count-1)*ATRIUM_FILTER_AISLE)/count;
      if (length<1.45) continue;
      for (let i=0;i<count;i++)
        add((u,v)=>frame(a+length*.5+i*(length+ATRIUM_FILTER_AISLE)+u,v),length,w);
    }
  }

  // A few small polishing pools fit beside the crossing when there is room
  // for dry access between them and the planted rows.
  const local = atriumSectionFrame(0,0,axis), reach = g.width/2+1.85,
    climb = planAtriumClimbing(model)?.pad, inner = g.ringRadius+g.width/2+.72,
    length = 3.65, width = 1.52;
  for (const side of [-1,1]) for (const end of [-1,1]) {
    for (const station of [r*.50,r*.64,r*.77]) {
      const frame=(u,v)=>local(end*station+u,side*reach+v), outline=atriumOval(frame,length,width,3.45),
        buffer=atriumOval(frame,length+2*ATRIUM_FILTER_AISLE,width+2*ATRIUM_FILTER_AISLE,3.45);
      if (!clear(outline) || outline.some(([x,z])=>{
        const distance=Math.hypot(x,z), a=Math.atan2(z,x);
        return distance<inner || distance>r-ATRIUM_PERIMETER_WALK_WIDTH-.55 ||
          (climb && distance>climb.inner-.8 && angDist(a,climb.angle)<climb.half+.8/r);
      })) continue;
      const planes=siteDistrictRegion(buffer).planes;
      if (cells.some(cell=>trimDrawingFace(cell.outline.map(([x,z])=>[x,0,z]),planes).length>=3)) continue;
      add(frame,length,width,true);
      break;
    }
  }
  const layout = {pool,cells};
  const modes = saved ?? new Map();
  modes.set(mode,layout);
  atriumFilterLayouts.set(model,modes);
  return layout;
}

function atriumFilterExcavations(layout) {
  return layout.cells.map(({frame,length,width})=>atriumOval(frame,length*.975,width*.975,3.45,ATRIUM_POOL_SIDES));
}

function atriumPoolRimInset(outline, distance) {
  const planes=siteDistrictRegion(outline).planes,
    center=outline.reduce(([x,z],p)=>[x+p[0]/outline.length,z+p[1]/outline.length],[0,0]);
  // Intersect the same ordered rays with all offset side planes. Adjacent
  // offset sides can disappear at a tight corner, so a miter per vertex folds over.
  return outline.map(([x,z])=>{
    const dx=x-center[0], dz=z-center[1];
    let reach=1;
    for (const p of planes) {
      const along=p.x*dx+p.z*dz;
      if (along>1e-8) reach=Math.min(reach,
        (p.level-p.x*center[0]-p.z*center[1]-distance*Math.hypot(p.x,p.z))/along);
    }
    return [center[0]+reach*dx,center[1]+reach*dz];
  });
}

function cutAtriumSolidRegions(mesh, start, regions) {
  if (!regions.length) return;
  const source=mesh.solid.splice(start);
  for (let i=0;i<source.length;i+=30) {
    const triangle=[0,10,20].map(j=>source.slice(i+j,i+j+10));
    for (const face of outsideDrawingRegions(triangle,regions))
      for (let j=1;j+1<face.length;j++) mesh.solid.push(...face[0],...face[j],...face[j+1]);
  }
}

// Sample the actual dry aisles beside and between basins. Padded convex
// footprints also guard the full segment when a walker cuts a corner.
function atriumFilterWalks(model, layout, anchors, y) {
  const {greenhouse:g,r}=model, {cells,pool}=layout, dry=atriumDryFootprint(model),
    stairs=atriumGroundStairClear(model), pad=.64,
    footprints=[...cells.map(cell=>cell.outline),...(pool ? [pool.boundary,pool.approach] : [])],
    obstacles=footprints.map(outline=>siteDistrictRegion(outline).planes.map(plane=>({
      ...plane, level:plane.level+pad*Math.hypot(plane.x,plane.z)
    }))),
    at=([x,z])=>[x,y,z], keep=([x,,z])=>Math.hypot(x,z)>g.ringRadius-g.width/2+.16 && Math.hypot(x,z)<r-.28 && stairs([x,z],.46);
  function clear(a,b) {
    if (obstacles.some(planes=>clipDrawingLine(a,b,planes))) return false;
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    const steps=Math.max(1,Math.ceil(length/.45));
    for (let i=0;i<=steps;i++) if (!keep(drawingMix(a,b,i/steps))) return false;
    const across=length>.01 ? [-dz*.48/length,dx*.48/length] : [.48,0],
      outline=[a,b].flatMap(([x,,z],i)=>[1,-1].map(side=>[x+across[0]*side*(i ? -1 : 1),z+across[1]*side*(i ? -1 : 1)]));
    return length>.01 ? dry(outline) : dry([[a[0]-.45,a[2]-.45],[a[0]+.45,a[2]-.45],
      [a[0]+.45,a[2]+.45],[a[0]-.45,a[2]+.45]]);
  }
  const places = [], gap = ATRIUM_FILTER_AISLE/2;
  function add(place) {
    if (clear(place.p,place.p) && !places.some(({p})=>Math.hypot(...sub(p,place.p))<.34)) places.push(place);
  }
  for (const {frame,length,width} of cells) {
    for (const side of [-1,1]) {
      const across=side*(width/2+gap), steps=Math.max(2,Math.ceil(length/2.65)),
        span=length/2-.22, points=[];
      for (let i=0;i<=steps;i++) points.push({p:at(frame(-span+2*span*i/steps,across)),stop:i===Math.floor(steps/2)});
      points.push({p:at(frame(-length/2-gap,across))},{p:at(frame(length/2+gap,across))});
      for (const place of points) add(place);
    }
  }
  const links = [], candidates=[...places,...anchors.map(p=>({p}))];
  for (const [i,from] of places.entries()) {
    const closest = candidates.map(({p},j)=>({j,gap:Math.hypot(...sub(p,from.p))}))
      .filter(link=>link.j!==i && link.gap<5.1).sort((a,b)=>a.gap-b.gap);
    let count=0;
    for (const {j} of closest) {
      if (!clear(from.p,candidates[j].p)) continue;
      if (!links.some(([a,b])=>a===j && b===i)) links.push([i,j]);
      if (++count>=5) break;
    }
  }
  return {places,links};
}

// The seat bears on the coping and cantilevers inward over the basin wall.
// Its outer edge stays inside the footprint used by the walking graph.
function drawAtriumPoolRimSeat(mesh, outline, cap, index) {
  const wood=rgb('#957858'), fabric=rgb(['#758a7b','#a4776d','#a38c65','#847b8c'][index%4]),
    outer=atriumPoolRimInset(outline,.012), inside=atriumPoolRimInset(outline,.58), lengths=[0];
  for (const [i,p] of outer.entries()) lengths.push(lengths.at(-1)+Math.hypot(...sub(outer[(i+1)%outer.length],p)));
  const total=lengths.at(-1), count=4*Math.ceil(total/(4*.84));
  let edge=0;
  const stations=Array.from({length:count+1},(_,i)=>{
    const distance=i*total/count;
    while (edge+1<outer.length && distance>lengths[edge+1]) edge++;
    const next=(edge+1)%outer.length, t=(distance-lengths[edge])/(lengths[edge+1]-lengths[edge]);
    return [drawingMix(outer[edge],outer[next],t),drawingMix(inside[edge],inside[next],t)];
  });
  function panel(i) {
    return (u,v,h)=>{
      const side=stations[i].map((p,j)=>drawingMix(p,stations[i+1][j],u)),
        [x,z]=drawingMix(...side,v);
      return [x,cap+h,z];
    };
  }
  const quarter=count/4, backing=i=>mod(i+Math.floor(quarter/2)+index%2*quarter,2*quarter)<quarter;
  function board(at,from,to,low,high,start=false,end=false) {
    const a=at(0,from,low),b=at(1,from,low),c=at(1,to,low),d=at(0,to,low),
      e=at(0,from,high),f=at(1,from,high),g=at(1,to,high),h=at(0,to,high);
    mesh.quad(e,h,g,f,wood);
    mesh.quad(a,b,c,d,wood);
    mesh.quad(a,e,f,b,wood);
    mesh.quad(d,c,g,h,wood);
    if (start) mesh.quad(a,d,h,e,wood);
    if (end) mesh.quad(b,f,g,c,wood);
  }
  function pad(at,center,width,low,height) {
    const wrap=(scale,h)=>atriumOval((u,v)=>at(.5+u,center+v,h),.982*scale,width*scale,6,16),
      rings=[wrap(.96,low),wrap(1,low+height*.27),wrap(.96,low+height*.84),wrap(.86,low+height)];
    for (let i=0;i<rings[0].length;i++) {
      const j=(i+1)%rings[0].length;
      for (let row=1;row<rings.length;row++)
        mesh.quad(rings[row-1][i],rings[row][i],rings[row][j],rings[row-1][j],fabric);
      mesh.tri(at(.5,center,low+height),rings[3][j],rings[3][i],fabric);
    }
  }
  mesh.mark('Atrium_Filter_Bench_Timber','Continuous laminated seat built into the pool coping');
  for (let i=0;i<count;i++) {
    const at=panel(i);
    board(at,0,.88,.019,.045);
    if (backing(i)) {
      const lean=(u,v,h)=>at(u,v+h*.21,h);
      board(lean,.858,.98,.039,.66,!backing(i-1),!backing(i+1));
    }
  }
  mesh.mark('Atrium_Filter_Bench_Upholstery','Fitted woven cushions around the pool perimeter');
  for (let i=0;i<count;i++) {
    const at=panel(i);
    pad(at,.423,.814,.045,.065);
    if (backing(i)) {
      const upright=(u,v,thickness)=>at(u,.878+v*.21-thickness,v);
      pad(upright,.38,.52,.023,.049);
    }
  }
}

function atriumBasin(mesh, outline, waterline, top, trim, inside, depth = .09) {
  const floor=waterline-depth, innerTop=depth>.1 ? .92 : .87,
    innerBottom=depth>.1 ? .80 : .76, basin=outline(innerBottom,floor),
    rings=[outline(1,top),outline(.975,top+.035),outline(innerTop,top+.035),basin];
  for (let i=0;i<rings[0].length;i++) {
    const j=(i+1)%rings[0].length;
    for (let row=0;row<rings.length-1;row++) {
      const a=rings[row],b=rings[row+1];
      mesh.quad(a[i],b[i],b[j],a[j],row<2 ? trim : inside);
    }
  }
  if (depth>.1) {
    const center = basin.reduce((p,vertex)=>p.map((v,j)=>v+vertex[j]/basin.length),[0,0,0]);
    for (let i=0;i<basin.length;i++) mesh.tri(center,basin[(i+1)%basin.length],basin[i],inside);
  }
  return outline(innerBottom+(innerTop-innerBottom)*depth/(top+.035-floor),waterline);
}

function drawAtriumWater(mesh, outline, center, y, hue, seed, kind, depth, opacity = 1) {
  mesh.mark('Atrium_' + kind + '_Water', undefined, { drawingWaterDepth: depth });
  for (let i=0;i<outline.length;i++)
    mesh.tri([center[0],y,center[1]],outline[(i+1)%outline.length],outline[i],hue,
      opacity<1 ? mesh.glass : mesh.solid,opacity);
  if (opacity<1) return;
  mesh.mark('Atrium_' + kind + '_Water_Ripples');
  const rng=random(seed), limits=siteDistrictRegion(outline.map(([x,,z])=>[x,z])).planes,
    span=Math.max(...outline.map(([x,,z])=>Math.hypot(x-center[0],z-center[1]))),
    glint=hue.map(c=>c*.69+.19);
  for (let i=0;i<Math.ceil(span*3.2);i++) {
    const x=center[0]+(rng()-.5)*2*span,z=center[1]+(rng()-.5)*2*span,a=rng()*1.1+.33,
      l=.12+.62*rng(), line=clipDrawingLine([x,y+.009,z],[x+l*Math.cos(a),y+.009,z+l*Math.sin(a)],limits);
    if (line) mesh.line(...line,glint);
  }
}

// Tufts follow the wet margins with varying leaf shape, inclination and height.
function drawAtriumSedge(mesh, x,z,y,h,phase, tones, count, spread = 1) {
  for (let i=0;i<count;i++) {
    const a=phase+2.4*i,c=Math.cos(a),s=Math.sin(a),b=h*(.09+i*.013)*spread,w=.022+(i%3)*.012,
      root=[x+c*.032,y,z+s*.032], left=[x+b*c-w*s,y+h*.52,z+b*s+w*c],
      right=[x+b*c+w*s,y+h*.52,z+b*s-w*c], tip=[x+2*b*c,y+h*(.63+.042*i),z+2*b*s],
      fold=tones[i%tones.length];
    mesh.tri(root,left,right,fold);
    mesh.tri(left,tip,right,fold);
  }
}

function drawAtriumFilterFountain(mesh, frame, waterline, width, height) {
  const at=(x,y,z)=>{const [u,v]=frame(x,z);return [u,waterline+y,v];},
    radius=Math.min(.64,width*.31), stem=rgb('#7e9381'), water=rgb('#b8dcd8');
  mesh.mark('Atrium_Filter_Fountain_Nozzles','Small bronze jets in the polishing pools');
  drawAtriumServiceTube(mesh,[at(0,-.08,0),at(0,.045,0)],.109,stem,8);
  mesh.mark('Atrium_Filter_Fountain_Spray','Low recirculating fountain arcs and rings');
  function ribbon(a,b,c,d,from,to) {
    const p=.08+.84*from, q=.08+.84*to;
    mesh.tri(a,b,c,water,mesh.glass,[p,p,q]);
    mesh.tri(a,c,d,water,mesh.glass,[p,q,q]);
  }
  for (let j=0;j<4;j++) {
    const angle=j*TAU/4+.43, c=Math.cos(angle), s=Math.sin(angle), divisions=14;
    const arc=(t,side,tilt)=>{
      const reach=radius*t+.016, droplet=.016-t*.006;
      return at(c*reach-s*side*droplet,.053*(1-t)+height*4*t*(1-t)+tilt*droplet,s*reach+c*side*droplet);
    };
    for (let i=0;i<divisions;i++) {
      const a=i/divisions,b=(i+1)/divisions;
      ribbon(arc(a,-1,0),arc(a,1,0),arc(b,1,0),arc(b,-1,0),a,b);
      if (i+1<divisions) ribbon(arc(a,0,-1),arc(a,0,1),arc(b,0,1),arc(b,0,-1),a,b);
    }
  }
  const reach=radius*.97, radial=(a,r)=>at(Math.cos(a)*r,.013,Math.sin(a)*r);
  for (let band=0;band<7;band++) {
    const a=band/7,b=(band+1)/7, near=reach*(.20+.80*a),far=reach*(.20+.80*b);
    for (let i=0;i<18;i++) {
      const u=i*TAU/18,v=(i+1)*TAU/18;
      ribbon(radial(u,near),radial(v,near),radial(v,far),radial(u,far),a,b);
    }
  }
}

function drawAtriumCattails(mesh, frame, length, width, waterline, tones, rng, highDetail, plantingSpace) {
  const studio = globalThis.polyNationNativeLife === true,
    heads=['#654132','#795443','#50392e'].map(rgb), groups=Math.max(2,Math.ceil(length/2.9)),
    a=frame(0,0), b=frame(1,0), angle=Math.atan2(b[1]-a[1],b[0]-a[0]), media=rgb('#81866d'),
    roots=waterline-.14;
  mesh.mark('Atrium_Filter_Bed_Cattail_Planting','Tall cattails echo the district monuments');
  for (let i=0;i<groups;i++) {
    const side=i%2 ? 1 : -1, u=length*(.74*(i+.5)/groups-.37),
      v=side*width*.28, [x,z]=frame(u,v), stalks=highDetail ? 5 : 3, room=plantingSpace(x,z);
    if (room<.20) continue;
    const scale=Math.min(1,(room-.04)/.68), spread=Math.min(1,room/.46);
    mesh.box(x,roots-.11,z,Math.min(.41,width*.36)*spread,.11,.71*spread,angle,media);
    drawAtriumSedge(mesh,x,z,roots,1.31+rng()*.66,rng()*TAU,tones,7,scale);
    for (let j=0;j<stalks;j++) {
      const [a,b]=frame(u+(rng()-.5)*.43*spread,v+(rng()-.5)*.29*spread),
        h=1.07+rng()*.72, lean=(rng()-.5)*.24*spread, bottom=[a,roots,b],
        top=[a+lean,waterline+h,b+lean*.68], end=top.map((p,k)=>p+[lean*.18,.14+rng()*.13,lean*.12][k]);
      drawAtriumServiceTube(mesh,[bottom,end],.018,tones[(i+j)%tones.length],studio ? 12 : 6,null,studio);
      drawAtriumServiceTube(mesh,[top,end],.058+rng()*.022,heads[j%3],studio ? 24 : 8,null,studio);
    }
  }
}

function atriumPoolCircuit(model,cells,top) {
  const ground=buildStorey(model,0), radius=model.r, bays=atriumHeatLayout(model)[0]?.bays ?? [],
    y=Math.min(top+3.34,ground.soffit-.44), clearStair=atriumGroundStairClear(model),
    climb=planAtriumClimbing(model)?.pad, soffits=(model.circulation.bridges ?? []).map(bridge=>({
      ...bridge, bottom:buildStorey(model,bridge.f).underside-.40
    }));
  if (y-top<3.02) return [];
  function wallPort(tip,bay) {
    const target=mod(Math.atan2(tip[1],tip[0]),TAU), pad=.38/radius,
      angle=clamp(target,bay.from+pad,bay.to-pad),
      edge=coreBoundaryRadius(model,radius,angle), c=Math.cos(angle), s=Math.sin(angle),
      wall=[(edge+.15)*c,y,(edge+.15)*s], elbow=[(edge-.57)*c,y,(edge-.57)*s],
      drop=[tip[0],y,tip[1]], span=Math.hypot(drop[0]-elbow[0],drop[2]-elbow[2]);
    if (span<1.1 || span>12 || Math.abs(angle-target)*radius>3.3) return null;
    if (bay.riserPorts?.some(port=>angDist(angle,port)*radius<.62)) return null;
    // Keep the overhead reach clear of both sides of the bridge bearing,
    // including the top of the routed pipe and its collars.
    const samples=Math.ceil(span/.24);
    for (let i=0;i<=samples;i++) {
      const [x,,z]=drawingMix(elbow,drop,i/samples);
      if (!clearStair([x,z],.36) ||
          climb && Math.hypot(x,z)>climb.inner-.30 && angDist(Math.atan2(z,x),climb.angle)<climb.half+.32/radius ||
          soffits.some(bridge=>y+.20>=bridge.bottom && y-.20<=bridge.bottom+1.7 &&
            Math.abs(-x*Math.sin(bridge.heading)+z*Math.cos(bridge.heading)-bridge.offset)<bridge.width/2+.34)) return null;
    }
    return {angle,wall,elbow,drop,span};
  }
  function separate(a,b) {
    if (angDist(a.angle,b.angle)*radius<1.05) return false;
    const [ab,cd]=[[a.elbow,a.drop],[b.elbow,b.drop]].map(line=>line.map(([x,,z])=>[x,z])),
      cross2=([x,z],[u,v])=>x*v-z*u, delta=sub(ab[1],ab[0]), other=sub(cd[1],cd[0]),
      between=sub(cd[0],ab[0]), denominator=cross2(delta,other),
      t=cross2(between,other)/denominator, u=cross2(between,delta)/denominator;
    return !(t>=0 && t<=1 && u>=0 && u<=1) &&
      [...ab.map(p=>canalWalkDistance(p,cd).distance),...cd.map(p=>canalWalkDistance(p,ab).distance)]
        .every(distance=>distance>=.63);
  }
  const axis=model.greenhouse.axis, across=([x,z])=>z*Math.cos(axis)-x*Math.sin(axis),
    pools=cells.flatMap((cell,index)=>{
      if (!cell.seating || cell.length<5.2 || cell.width<2.05) return [];
      const center=cell.frame(0,0), side=Math.sign(across(center)), wet=siteDistrictRegion(cell.outline).planes;
      const ends=[-.32,.32].map(end=>{
        const tip=cell.frame(cell.length*end,0), [x,z]=tip;
        if (wet.some(p=>p.x*x+p.z*z+Math.hypot(p.x,p.z)*.99>p.level)) return [];
        const inward=unit(sub(center,tip));
        return bays.map(bay=>wallPort(tip,bay)).filter(Boolean).map(port=>({...port,index,side,tip,inward}));
      });
      return [ends];
    });
  // Keep the existing yellow connection even when its original blue neighbour moves.
  let yellow=null, shortest=Infinity;
  for (const [left,right] of pools) for (const a of left) for (const b of right) {
    if (a.span+b.span<shortest && separate(a,b)) {
      yellow=b;
      shortest=a.span+b.span;
    }
  }
  const options=pools.flat(2), returns=yellow ? [yellow] : pools.flatMap(([,right])=>right);
  let pair=[], length=Infinity;
  for (const b of returns) for (const a of options) {
    if (a.side*b.side>=0 || a.span+b.span>=length || !separate(a,b)) continue;
    pair=[{...a,supply:true},{...b,supply:false}];
    length=a.span+b.span;
  }
  return pair.length ? pair : yellow ? [{...yellow,supply:false}] : [];
}

function drawAtriumPoolPipe(mesh,{supply,wall,elbow,drop,span,inward},waterline,detail) {
  const steel=rgb('#4c6862'), brass=rgb('#ab9061'), bolts=rgb('#5a5446'),
    foliage=['#426944','#6d8950','#7a9b57','#3b654d'].map(rgb),
    place=(p,y)=>[p[0],y,p[2]];
  const diameter=supply ? .235 : .19, pipe=rgb(supply ? '#568f83' : '#bb945a'),
    base=place(drop,waterline+(supply ? .20 : -.18)), neck=drop[1]-.40,
    [ax,az]=inward, mouth=[base[0]+ax*.35,base[1],base[2]+az*.35],
    path=atriumPipeElbows(supply ? [wall,elbow,drop,base,mouth] : [wall,elbow,drop,base],.36);
  mesh.mark(supply ? 'Infinite_Rinse_Pool_Supply' : 'Infinite_Rinse_Pool_Return',
    supply ? 'Supply from Infinite Rinse into the planted basin' : 'Return from the planted basin to Infinite Rinse');
  drawAtriumServiceTube(mesh,path,diameter,pipe,detail>1 ? 16 : 12);
  const sleeve=drawingMix(wall,elbow,.22);
  drawAtriumServiceTube(mesh,[drawingMix(wall,elbow,.08),drawingMix(wall,elbow,.34)],diameter+.095,steel,14);
  const direction=unit(sub(drop,elbow));
  for (const distance of [.64,span*.52,span-.59]) {
    const p=elbow.map((v,j)=>v+direction[j]*distance);
    drawAtriumServiceTube(mesh,[p,p.map((v,j)=>v+direction[j]*.065)],diameter+.052,bolts,12);
  }
  for (const h of [supply ? waterline+.43 : waterline+.16,neck-.14])
    drawAtriumServiceTube(mesh,[place(drop,h),place(drop,h+.081)],diameter+.067,steel,12);
  const brace=elbow.map((v,j)=>v+direction[j]*Math.min(1.27,span*.37));
  drawAssemblyMember(mesh,place(sleeve,wall[1]+.26),place(brace,wall[1]+diameter/2),.039,steel);
  if (supply) {
    mesh.mark('Atrium_Filter_Inlet_Nozzle','Low spreader on the supply downpipe');
    drawAtriumServiceTube(mesh,[mouth,mouth.map((v,j)=>v+[ax*.069,0,az*.069][j])],diameter+.048,brass,14);
    mesh.mark('Atrium_Filter_Fountain_Spray','Water falling from the supply spout');
    const water=rgb('#b8dcd8'), edge=(t,sign)=>[
      mouth[0]+ax*(.068+t*.27)-sign*az*.063,
      mouth[1]-.056-t*t*.15,
      mouth[2]+az*(.068+t*.27)+sign*ax*.063
    ];
    for (let j=0;j<10;j++) {
      const a=j/10,b=(j+1)/10;
      const f=.2+.6*a,g=.2+.6*b;
      mesh.tri(edge(a,-1),edge(a,1),edge(b,1),water,mesh.glass,[f,f,g]);
      mesh.tri(edge(a,-1),edge(b,1),edge(b,-1),water,mesh.glass,[f,g,g]);
    }
  } else drawAtriumServiceTube(mesh,[place(drop,waterline-.08),place(drop,waterline-.17)],diameter+.12,brass,14);
  const x=drop[0], z=drop[2], radius=diameter/2+.021, height=Math.min(2.22,neck-waterline-.38), segments=22;
  mesh.mark('Infinite_Rinse_Pool_Trailing_Plants','Vines rooted in the planted water and climbing the pipe drops');
  for (let stem=0;stem<3;stem++) {
    const at=t=>{
      const a=stem*TAU/3+t*(5.8+stem*.63), r=radius+.06*Math.max(0,1-t*5);
      return [x+r*Math.cos(a),waterline-.05+t*(height-stem*.13),z+r*Math.sin(a)];
    };
    for (let j=0;j<segments;j++) {
      const a=at(j/segments), b=at((j+1)/segments);
      drawAssemblyMember(mesh,a,b,.011,foliage[stem]);
      if (j===0 || (j+stem)%4===1) continue;
      const ang=Math.atan2(b[2]-z,b[0]-x), length=.076+.020*(j%4),
        leaf=(along,across,h)=>[b[0]+along*Math.cos(ang)-across*Math.sin(ang),b[1]+h,
          b[2]+along*Math.sin(ang)+across*Math.cos(ang)],
        tip=leaf(length,0,.057), rib=leaf(length*.45,0,.029);
      mesh.tri(b,leaf(length*.44,.040,.002),rib,foliage[(j+stem)%4]);
      mesh.tri(rib,leaf(length*.44,.040,.002),tip,foliage[(j+stem+1)%4]);
      mesh.tri(b,rib,leaf(length*.42,-.038,.011),foliage[(j+stem+2)%4]);
      mesh.tri(rib,tip,leaf(length*.42,-.038,.011),foliage[(j+stem)%4]);
    }
  }
}

function drawAtriumFilterLandscape(mesh, model, top, palette) {
  const { pool,cells }=atriumFilterLayout(model,palette.pool),
    pipes=atriumPoolCircuit(model,cells,top),
    marsh=palette.filter==='marsh', rng=random((model.seed ?? 606)^0x344f21d),
    soil=(marsh ? ['#605348','#6c5948','#81705b'] : ['#a3997b','#9c927e','#8c8374']).map(rgb),
    water=rgb('#4b7468'), ceramic=rgb('#a6aa82'), leaf=['#3e644d','#698154','#839769','#96a372','#ad995b'].map(rgb);
  const excavationLevels = mesh.atriumPoolExcavationLevels = [];
  for (const [index,{frame,length,width,satellite,seating,outline}] of cells.entries()) {
    const point=(u,v,y)=>{ const [x,z]=frame(u,v); return [x,y,z]; },
      shape=(scale,y)=>atriumOval(frame,length*scale,width*scale,3.45,ATRIUM_POOL_SIDES).map(([x,z])=>[x,y,z]),
      stage=satellite ? 2 : index%3, waterline=top+(seating ? .21 : .41)+(2-stage)*.021, cap=waterline+.16,
      name=['Gravel inlet and sediment bed','Planted reed and sedge filter','Open polishing water'][stage];
    mesh.mark('Atrium_Filter_Bed_Media', name);
    const outer=shape(1,top-.035), bank=shape(1,cap), wall=soil[index%3],
      footing=shape(.865,waterline-ATRIUM_FILTER_DEPTH-.10);
    excavationLevels.push(footing[0][1]);
    for (let i=0;i<outer.length;i++) {
      const j=(i+1)%outer.length;
      mesh.quad(outer[i],bank[i],bank[j],outer[j],wall);
      mesh.quad(footing[i],outer[i],outer[j],footing[j],wall);
      mesh.tri(point(0,0,footing[i][1]),footing[i],footing[j],wall);
    }
    const wet=atriumBasin(mesh,shape,waterline,cap,soil[index%3],ceramic,ATRIUM_FILTER_DEPTH);
    drawAtriumWater(mesh,wet,frame(0,0),waterline,water,(model.seed ?? 606)+index,'Filter',ATRIUM_FILTER_DEPTH,.71);
    mesh.mark('Atrium_Filter_Bed_Ceramic', 'Glazed overflow lip and inlet collars');
    for (const side of [-1,1]) {
      const x=side*(length*.45);
      drawAtriumServiceTube(mesh,[point(x,0,cap+.055),point(x-side*.24,0,cap+.055)],.15,ceramic);
    }
    const fountain=stage!==1 && width>=1.45 && length>=3.1;
    if (fountain) drawAtriumFilterFountain(mesh,frame,waterline,width-(seating ? .92 : 0),satellite ? .32 : .49+index%2*.08);
    // Contain the whole leaf and stem envelope inside the seat, including at the curved ends.
    const pipe=pipes.find(port=>port.index===index), plantingEdge=seating ? siteDistrictRegion(outline).planes : [],
      drops=pipe ? [pipe.tip,...(pipe.supply ? [pipe.tip.map((v,i)=>v+pipe.inward[i]*.407)] : [])] : [],
      plantingSpace=(x,z)=>plantingEdge.reduce((space,p)=>Math.min(space,
        (p.level-p.x*x-p.z*z)/Math.hypot(p.x,p.z)-.72),Math.min(Infinity,...drops.map(([a,b])=>Math.hypot(x-a,z-b)-.40)));
    if (!satellite && width>=1.45) drawAtriumCattails(mesh,frame,length,width*(seating ? .30 : 1),waterline,leaf,rng,palette.detail>1,plantingSpace);
    mesh.mark('Atrium_Filter_Bed_Planting', 'Layered marsh planting with sedges and floating leaves');
    const tufts=Math.ceil(length*width*(marsh ? [.30,.70,.19][stage] : [.17,.34,.14][stage])*palette.detail);
    for (let i=0;i<tufts;i++) {
      const u=(rng()-.5)*length*.81, v=(i%2 ? -1 : 1)*width*(seating ? .075+.12*rng() : .23+.13*rng()), [x,z]=frame(u,v),
        h=(i%6===1 ? .86 : .41)+rng()*(marsh?.88:.55), room=plantingSpace(x,z);
      if (fountain && Math.hypot(u,v)<Math.min(.82,width*.52)) continue;
      if (room<.13) continue;
      drawAtriumSedge(mesh,x,z,waterline,h,rng()*TAU,leaf,palette.detail>1 ? 7 : 5,Math.min(1,(room-.05)/(h*.34)));
      if (marsh && i%4===0) {
        const [a,b]=frame(u,v*.46),y=waterline+.014, d=.12+rng()*.17;
        for (let j=0;j<7;j++) {
          const l=(j+.45)*TAU/8,m=(j+1.45)*TAU/8;
          mesh.tri([a,y,b],[a+d*Math.cos(m),y,b+d*.8*Math.sin(m)],
            [a+d*Math.cos(l),y,b+d*.8*Math.sin(l)],leaf[i%leaf.length]);
        }
      }
    }
    mesh.mark('Atrium_Filter_Bed_Gravel', 'Rounded gravel on the saturated margins');
    if (palette.detail>1) for (let i=0;i<Math.ceil(length*width*1.5);i++) {
      const a=TAU*rng(), k=.825+.055*rng(), p=point(length/2*k*Math.cos(a),width/2*k*Math.sin(a),cap-.051),
        d=.032+.062*rng();
      const rim=Array.from({length:5},(_,j)=>[p[0]+d*Math.cos(a+j*TAU/5),p[1],p[2]+d*Math.sin(a+j*TAU/5)]);
      for (let j=0;j<rim.length;j++) mesh.tri(rim[j],[p[0],p[1]+d*.68,p[2]],rim[(j+1)%rim.length],soil[i%3]);
    }
    if (seating) drawAtriumPoolRimSeat(mesh,outline,cap,index);
    if (palette.detail>1) drawAtriumPoolLights(mesh,model,top,cells[index]);
    if (pipe) drawAtriumPoolPipe(mesh,pipe,waterline,palette.detail);
  }
  if (pool) drawAtriumBathingCourt(mesh,model,top,pool,palette);
}

function drawAtriumBathingCourt(mesh, model, top, pool, palette) {
  const {frame,length,breadth}=pool, waterY=top+.49, lip=top+.63,
    porcelain=rgb('#799c95'), coping=rgb('#c4b59d'), timber=palette.boards[1],
    shape=(scale,y)=>atriumOval(frame,length*scale,breadth*scale,3.7,ATRIUM_POOL_SIDES).map(([x,z])=>[x,y,z]),
    at=(u,v,y)=>{const [x,z]=frame(u,v);return [x,y,z];},
    angle=Math.atan2(at(1,0,0)[2]-at(0,0,0)[2],at(1,0,0)[0]-at(0,0,0)[0]);
  mesh.mark('Atrium_Bathing_Pool_Ceramic', 'Independent glazed-clay bathing basin');
  const outer=shape(1,top-.04), high=shape(1,lip);
  for(let i=0;i<outer.length;i++) {
    const j=(i+1)%outer.length;
    mesh.quad(outer[i],high[i],high[j],outer[j],coping);
  }
  const wet=atriumBasin(mesh,shape,waterY,lip,coping,porcelain);
  drawAtriumWater(mesh,wet,frame(0,0),waterY,rgb('#71a49e'),(model.seed??606)^91,'Bathing',.09);
  mesh.mark('Atrium_Bathing_Pool_Approach_Deck_Surface','Three timber steps off the dry perimeter walk');
  for(let i=0;i<3;i++) {
    const [x,y,z]=at(0,breadth*.5+.16+.33*i,top);
    mesh.box(x,y-.005,z, .34,(3-i)*.17,1.38,angle,timber);
  }
  const front=breadth*.50;
  for(const side of [-.55,.55]) {
    const base=at(side,front+.15,top+.56),head=at(side,front+.15,lip+.60),
      tip=at(side,front*.46,lip+.35);
    drawAtriumServiceTube(mesh,[base,head,tip],.048,rgb('#657b70'));
  }
}

function atriumMastWrapRadius(model) {
  const inner = model.feature.ride.towerRadius + .025, {ringRadius,width} = model.greenhouse,
    bridgeEdges = (model.circulation.bridges ?? []).map(bridge=>Math.abs(bridge.offset)-bridge.width/2-.10);
  return Math.min(inner+.21,ringRadius-width/2-.025,...bridgeEdges);
}

// Keep the regular staggered panel setout except where a joint would cross a light.
function atriumMastPanelRotation(nominal, panelAngle, bottom, top, lamps) {
  const near=lamps.filter(lamp=>lamp.high+.028>bottom && lamp.low-.028<top),
    local=angle=>mod(angle-nominal+panelAngle/2,panelAngle)-panelAngle/2,
    blocks=near.map(lamp=>({angle:lamp.angle,half:lamp.halfArc+.055/lamp.radius})),
    candidates=[0,...blocks.flatMap(({angle,half})=>[local(angle-half-.001),local(angle+half+.001)])];
  candidates.sort((a,b)=>Math.abs(a)-Math.abs(b));
  return nominal+(candidates.find(shift=>blocks.every(({angle,half})=>
    Math.abs(local(angle-shift))>=half)) ?? 0);
}

// Three curved CLT panels form each course around the fixed steel.
function drawAtriumMastTimber(mesh, model, cut, palette, lamps = []) {
  if (!model.greenhouse || palette?.mast !== 'clt') return;
  const { greenhouse, feature: { ride } } = model,
    ground = buildStorey(model,0).base, base = ground + 0.024,
    canopy = (ride.roofPitch?.ridgeGlazingY ?? model.roofPlan.y) - 0.46,
    top = Math.min(cut, canopy),
    inner = ride.towerRadius + 0.025,
    outer = atriumMastWrapRadius(model);
  if (top <= base || outer <= inner) return;
  const courseCount = Math.max(1, Math.round((canopy - base) / 1.4)),
    courseHeight = (canopy - base) / courseCount,
    panelAngle = TAU / 3,
    halfJoint = 0.015 / outer,
    joints = Array.from({length:courseCount+1},(_,course)=>{
      const nominal=base+course*courseHeight;
      if (!course || course===courseCount) return nominal;
      let joint=nominal;
      for (const {low,high} of lamps) {
        if (joint<low-.028 || joint>high+.028) continue;
        joint=nominal-low<high-nominal ? low-.029 : high+.029;
      }
      return joint;
    }),
    tones = ['#bc9269', '#b88d64', '#be956c', '#b58a63'].map(rgb);
  // A recessed liner closes the joints before they can expose the lattice or
  // bridge collars. It runs to the slab and stops just below the viewing cut.
  const backing = Math.min(0.032,(outer-inner)*0.5);
  if (top-base > 0.008) {
    mesh.mark('Atrium_Mast_Timber_Backing','Recessed timber behind the staggered CLT joints');
    drawAtriumMastRecesses(mesh,inner-.012,outer-backing,0,TAU,ground,
      Math.min(top-.004,canopy-.022)-ground,rgb('#775940'),lamps);
  }
  for (let course = 0; course < courseCount; course++) {
    const bottom = joints[course], height = Math.min(top,joints[course+1]-.018)-bottom,
      rotation = atriumMastPanelRotation(greenhouse.axis+(course%2)*panelAngle/2,panelAngle,bottom,bottom+height,lamps);
    if (height <= 0) break;
    for (let panel = 0; panel < 3; panel++) {
      const start = rotation + panel * panelAngle;
      mesh.mark('Atrium_Mast_Timber_CLT', `Course ${course + 1} · Panel ${panel + 1}`,{
        finishMap:{kind:'ringWall',heading:start+panelAngle/2,radius:outer,wood:true}
      });
      drawAtriumMastRecesses(mesh,inner,outer,start+halfJoint,start+panelAngle-halfJoint,
        bottom,height,tones[(course*3+panel)%tones.length],lamps);
    }
  }
}

function drawAtriumWalkJoints(mesh, point, start, end, acrossA, acrossB, tone, spacing=.22, limits=[], opening=[]) {
  const count=Math.ceil((end-start)/spacing);
  for (let i=1;i<count;i++) {
    const q=start+(end-start)*i/count;
    const line = clipDrawingLine(point(q,acrossA),point(q,acrossB),limits);
    if (!line) continue;
    const cut = opening.length ? clipDrawingLine(...line,opening) : null,
      visible = cut ? [[line[0],cut[0]],[cut[1],line[1]]] : [line];
    for (const [a,b] of visible)
      if (Math.hypot(...sub(b,a)) > 0.004) mesh.textureLine(a,b,tone);
  }
}

function drawAtriumBridgeTimber(mesh, radius, bridge, top, palette, courses) {
  if (!palette?.timber) return;
  const { heading,offset,width }=bridge, c=Math.cos(heading),s=Math.sin(heading),
    left=offset-width/2+.045,right=offset+width/2-.045,
    bottom=top-atriumBridgeDepth(radius,bridge),
    span=Math.min(Math.sqrt(radius**2-left**2),Math.sqrt(radius**2-right**2))-.06,
    at=(along,across,y)=>[across*c-along*s,y,across*s+along*c];
  function acrossTimber(along, padding, draw) {
    let start = left;
    for (const {a,b,openings} of courses) {
      if (!openings.some(({from,to}) => along+padding >= from && along-padding <= to)) continue;
      if (a-start > .004) draw(start,a);
      start = b;
    }
    if (right-start > .004) draw(start,right);
  }
  const joints = Math.ceil(2*span/.22), jointY = top+.006;
  for (let i=1;i<joints;i++) {
    const along = -span+2*span*i/joints;
    acrossTimber(along,0,(a,b)=>mesh.textureLine(at(along,a,jointY),at(along,b,jointY),palette.boards[3]));
  }
  mesh.mark('Assembly_Atrium_Timber_Soffit','Laminated timber ribs under the bridge deck',{
    finishMap:{kind:'linear',heading,wood:true}
  });
  const count=Math.ceil(2*span/.72);
  for(let i=0;i<count;i++) {
    const along=-span+(i+.5)*2*span/count, width=.13;
    acrossTimber(along,width/2,(a,b)=>{
      drawAssemblyMember(mesh,at(along,a,bottom+.06),at(along,b,bottom+.06),width,palette.boards[i%3],.115);
    });
  }
  mesh.mark('Assembly_Atrium_Timber_Soffit','Longitudinal timber members at the soffit edges',{
    finishMap:{kind:'linear',heading:heading+Math.PI/2,wood:true}
  });
  for(const cross of [left+.12,right-.12]) {
    drawAssemblyMember(mesh,at(-span,cross,bottom+.09),at(span,cross,bottom+.09),.095,palette.boards[3],.12);
  }
}

// Show the same timber finish in the simplified room masses used by studies.
function drawAtriumRoomFinish(mesh,model,floor,storey) {
  const r=model.r,bottom=storey.base+.022,top=storey.soffit-.026,
    walls=atriumHeatClearArcs(model,floor);
  mesh.mark('Atrium_Room_Timber','Dowel-laminated timber on the atrium room walls',{
    finishMap:{kind:'ringWall',radius:r,wood:true}
  });
  for(const room of model.rooms) {
    if(room.f!==floor || Math.abs(r-room.r)>.002 || room.R-r<.2) continue;
    const k=(room.start+room.end)/2,gap=Math.min(.16/r,(room.end-room.start)*.17),
      door=Math.min(.60/r,(room.end-room.start)*.28)+.07/r,
      spans=room.facadeFacing ? [[room.start+gap,k-door],[k+door,room.end-gap]] :
        [[room.start+gap,room.end-gap]];
    const surface=model.bandN===2 && !room.facadeFacing ? r+.13 : r;
    for(const [a,b] of spans) for(const [lo,hi] of walls) for(const delta of [-TAU,0,TAU]) {
      const u=Math.max(a+delta,lo),v=Math.min(b+delta,hi);
      if((v-u)*r>=.21 && top>bottom)
        mesh.sector(surface-.019,surface+.007,u,v,bottom,top-bottom,CORE_DLT_WOOD,null,false,null,coreOutline(model));
    }
  }
}
