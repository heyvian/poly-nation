'use strict';

const ATRIUM_ACCENT_FRAME = [0.23,0.19,0.15];
const ATRIUM_ACCENT_LENS = [1.03,0.81,0.57];
const ATRIUM_ACCENT_GLOW = [0.92,0.69,0.44];
const ATRIUM_MAST_LAMP = { width:.28, height:.11, depth:.115 };

function atriumLampFrame([x,y,z], angle) {
  const c=Math.cos(angle), s=Math.sin(angle);
  return (d,u,h)=>[x+d*c-u*s,y+h,z+d*s+u*c];
}

// Low-output fixtures get a fitted wash on the surface receiving the light.
// This also keeps the soft lighting visible outside Studio's nearby spotlight budget.
function drawAtriumAccentWash(mesh, at, opacity, segments = 20) {
  const center = at(0,0), rings = Array.from({length:segments},(_,i) => {
    const t = i*TAU/segments, x = Math.cos(t), y = Math.sin(t);
    return [at(x*.47,y*.47),at(x,y)];
  });
  for (const [i,[middle,edge]] of rings.entries()) {
    const [next,outer] = rings[(i+1)%segments], fade = opacity*.46;
    mesh.tri(center,middle,next,ATRIUM_ACCENT_GLOW,mesh.glass,[opacity,fade,fade]);
    mesh.tri(middle,edge,outer,ATRIUM_ACCENT_GLOW,mesh.glass,[fade,0,0]);
    mesh.tri(middle,outer,next,ATRIUM_ACCENT_GLOW,mesh.glass,[fade,0,fade]);
  }
}

function drawAtriumBridgeAccents(mesh, bridge, spanAt, point, bottom, timber) {
  const {offset,width} = bridge;
  for (const side of [-1,1]) {
    const edge = offset+side*width/2, across = edge-side*.086,
      span = spanAt(edge)-.11, station = (u,v,y) => point(across-side*v,u,y), low = bottom-(timber ? .154 : .025);
    if (span < .35) continue;
    mesh.mark('Assembly_Atrium_Accent_Housings','Continuous channel beneath the bridge edge');
    mesh.box(...station(0,0,low),2*span,.050,.067,bridge.heading,ATRIUM_ACCENT_FRAME);
    const atriumLamps=[-.70,0,.70].map(fraction=>({position:station(span*fraction,0,low-.023),
      target:station(span*fraction,-.72,low-2.4),reach:4.3,intensity:.32}));
    mesh.mark('Assembly_Atrium_Accent_Lenses','Continuous warm bridge strip',{atriumLamps});
    mesh.quad(station(-span,-.025,low-.003),station(-span,.025,low-.003),
      station(span,.025,low-.003),station(span,-.025,low-.003),ATRIUM_ACCENT_LENS);
    mesh.mark('Assembly_Atrium_Accent_Wash','Warm light grazing the solid soffit border');
    for (const [near,far,start,end] of [[-.065,0,0,.29],[0,.145,.29,0]]) {
      const a=station(-span,near,bottom-.009), b=station(span,near,bottom-.009),
        c=station(span,far,bottom-.009), d=station(-span,far,bottom-.009);
      mesh.tri(a,b,c,ATRIUM_ACCENT_GLOW,mesh.glass,[start,start,end]);
      mesh.tri(a,c,d,ATRIUM_ACCENT_GLOW,mesh.glass,[start,end,end]);
    }
  }
}

function atriumSconceSpans(model, f, climbing) {
  const r = model.r, heat = atriumHeatLayout(model), blocked = atriumRoomServiceSpans(model,heat[f]);
  if (climbing && climbing.top > buildStorey(model,f).base)
    blocked.push([climbing.pad.angle,climbing.pad.half+.55/r]);
  for (const floor of [f-1,f,f+1]) {
    if (floor < 0 || floor >= model.layers.length) continue;
    const planter = atriumIrrigatedPlanter(model,floor,climbing);
    if (planter) blocked.push([planter.angle,(planter.width/2+planter.spread+.20)/r]);
  }
  return intersectRoomArcs(atriumHeatClearArcs(model,f),openArcs(blocked));
}

function addAtriumSconceSites(sites, room, openings, clear, r) {
  const pad = .25/r, span = [room.start+pad,room.end-pad],
    holes = openings.map(o=>[(o.start+o.end)/2,(o.end-o.start)/2+(o.projection ? .46 : .22)/r]),
    usable = intersectRoomArcs(clear,openArcs(holes));
  for (const [a,b] of usable) for (const shift of [-TAU,0,TAU]) {
    const start = Math.max(span[0],a+shift), end = Math.min(span[1],b+shift), length = (end-start)*r;
    if (length >= 1.08) sites.push({angle:(start+end)/2,length});
  }
}

function drawAtriumSconces(mesh, model, storey, sites) {
  const r = model.r, y = Math.min(storey.base+2.62,storey.soffit-.29), placed = [];
  if (y-storey.base < 2.38) return;
  for (const {angle,length} of sites.sort((a,b)=>b.length-a.length)) {
    if (placed.some(a=>angDist(a,angle)*r < 9.5)) continue;
    const point = (inset,u,level) => mesh.ringPoint(r-inset,angle+u/r,level),
      width = Math.min(.66,length/2-.10),
      at = atriumLampFrame(point(0,0,y),angle+Math.PI);
    drawAtriumSconceShade(mesh,at,angle);
    mesh.mark('Assembly_Atrium_Accent_Wash','Soft falloff grazing the timber beneath the sconce');
    drawAtriumAccentWash(mesh,(u,v)=>point(.012,u*width*(1-.22*v),y-.79+.68*v),.26);
    placed.push(angle);
    if (placed.length === 3) break;
  }
}

function drawAtriumSconceShade(mesh, at, angle) {
  const wood=rgb('#815737'), inner=rgb('#65432d'), half=.158,
    outerProfile=[[-.012,.106],[.154,.106],[.192,.080],[.207,.037],[.207,-.088],[.189,-.104]],
    innerProfile=[[-.012,.085],[.149,.085],[.175,.066],[.186,.031],[.186,-.077],[.174,-.094]],
    section=(profile,u)=>profile.map(([d,h])=>at(d,u,h)),
    left=section(outerProfile,-half), right=section(outerProfile,half),
    innerLeft=section(innerProfile,-half+.018), innerRight=section(innerProfile,half-.018);
  mesh.mark('Assembly_Atrium_Sconce_Timber_Shades','Downlight with a shaped timber shade',{
    finishMap:{kind:'linear',heading:angle,wood:true}
  });
  for (let i=1;i<left.length;i++) {
    mesh.quad(left[i-1],right[i-1],right[i],left[i],wood);
    mesh.quad(innerLeft[i-1],innerLeft[i],innerRight[i],innerRight[i-1],inner);
    if (i+1<left.length) {
      mesh.tri(left[0],left[i],left[i+1],wood);
      mesh.tri(right[0],right[i+1],right[i],wood);
    }
  }
  const heelLeft=at(-.012,-half,-.088), heelRight=at(-.012,half,-.088),
    innerHeelLeft=at(-.012,-half+.018,-.088), innerHeelRight=at(-.012,half-.018,-.088);
  mesh.tri(left[0],left.at(-1),heelLeft,wood);
  mesh.tri(right[0],heelRight,right.at(-1),wood);
  mesh.quad(heelLeft,left.at(-1),innerLeft.at(-1),innerHeelLeft,wood);
  mesh.quad(heelRight,innerHeelRight,innerRight.at(-1),right.at(-1),wood);
  mesh.quad(left.at(-1),right.at(-1),innerRight.at(-1),innerLeft.at(-1),wood);
  mesh.box(...at(.004,0,-.081),.290,.173,.037,angle,inner);
  // The opal plate sits above the skirt and faces the open underside.
  mesh.mark('Assembly_Atrium_Accent_Lenses','Angled opal behind the timber sconce shade',{atriumLamp:{
    position:at(.170,0,-.109),target:at(.86,0,-.99),reach:2.9,intensity:.33,spotAngle:25}});
  mesh.quad(at(.049,-.092,-.034),at(.127,-.092,.027),at(.127,.092,.027),at(.049,.092,-.034),ATRIUM_ACCENT_LENS);
}

function drawAtriumPoolLights(mesh, model, top, cell) {
  const {outline,frame,length,seating} = cell, lawn = atriumDryFootprint(model), center = frame(0,0),
    paths = model.greenhouse.approaches ?? [], around = p => {
      if (Math.hypot(...p)>model.r-ATRIUM_PERIMETER_WALK_WIDTH ||
          paths.some(([a,b])=>canalWalkDistance(p,[a,b]).distance<model.greenhouse.width/2)) return top;
      return top-ATRIUM_WALK_FINISH_DEPTH;
    }, count = seating && length>7 ? 4 : 2;
  for (let i=0;i<count;i++) {
    const root=outline[Math.floor((i+.50)*outline.length/count)%outline.length],
      [nx,nz]=unit(sub(root,center)), angle=Math.atan2(nz,nx),
      field=(u,v)=>[root[0]+nx*u-nz*v,root[1]+nz*u+nx*v],
      at=(u,v,h)=>{ const [x,z]=field(u,v); return [x,around([x,z])+h,z]; };
    if (!lawn([field(.12,-.44),field(1,-.44),field(1,.44),field(.12,.44)])) continue;
    mesh.mark('Assembly_Atrium_Accent_Housings','Recessed pool toe light');
    mesh.box(...at(.018,0,.10),.236,.11,.079,angle,ATRIUM_ACCENT_FRAME);
    mesh.mark('Assembly_Atrium_Accent_Lenses','Pool toe light diffuser',{atriumLamp:{
      position:at(.10,0,.15),target:at(.73,0,.035),reach:1.8,intensity:.35}});
    mesh.box(...at(.062,0,.122),.167,.031,.020,angle,ATRIUM_ACCENT_LENS);
    mesh.mark('Assembly_Atrium_Accent_Wash','Warm floor wash beside the pool');
    drawAtriumAccentWash(mesh,(u,v)=>at(.64+u*.55,v*.64,.012),.31);
  }
}

function atriumMastLampStations(model, thickness) {
  if (!model.greenhouse) return [];
  return (model.circulation.bridges ?? []).flatMap(bridge=>{
    const {f,heading,offset} = bridge, deck = buildStorey(model,f,thickness).base,
      y = deck-atriumBridgeDepth(model.r,bridge)-.42, axis = heading+(offset<0 ? Math.PI : 0);
    return [0,1,2,3].map(i=>({f,y,angle:axis+i*TAU/4}));
  });
}

function atriumMastLampRecess(station, radius) {
  const {angle,y}=station, {width,height,depth}=ATRIUM_MAST_LAMP,
    c=Math.cos(angle), s=Math.sin(angle), half=height/2;
  // In section, d+h bounds the sloping throat and d-h sets the tilted rear cap.
  // The top lip of the opening is below the lowest point on the diffuser.
  return {...station,radius,at:atriumLampFrame([radius*c,y,radius*s],angle),
    low:y-half-.004,high:y+depth+half/2,halfArc:Math.asin((width/2+.018)/(radius-depth)),
    planes:[
      {x:-s,y:0,z:c,level:width/2},{x:s,y:0,z:-c,level:width/2},
      {x:c,y:1,z:s,level:radius+y+half},{x:-c,y:-1,z:-s,level:-radius-y+half},
      {x:-c,y:1,z:-s,level:2*depth-radius+y},{x:c,y:0,z:s,level:radius+.01}
    ]};
}

function drawAtriumMastRecesses(mesh, inner, outer, from, to, bottom, height, color, lamps) {
  const middle=(from+to)/2,
    cuts=lamps.filter(lamp=>lamp.high>bottom && lamp.low<bottom+height &&
      angDist(lamp.angle,middle)<(to-from)/2+lamp.halfArc).map(({planes})=>planes),
    start=cuts.length ? mesh.solid.length : 0;
  mesh.sector(inner,outer,from,to,bottom,height,color);
  cutAtriumSolidRegions(mesh,start,cuts);
}

function drawAtriumMastLights(mesh, lamps, timber) {
  const {width,height,depth}=ATRIUM_MAST_LAMP, half=height/2;
  for (const {at,radius,angle,y} of lamps) {
    const cap=(u,s,offset=0)=>at(-depth+s/2+offset,u,depth+s/2-offset),
      mouth=(u,s)=>{
        const d=Math.sqrt(radius**2-u**2)-radius-.002;
        return at(d,u,s-d);
      };
    mesh.mark('Assembly_Atrium_Accent_Housings','Sloping mast recess and cutoff lip');
    for (const s of [-half,half]) {
      for (let i=0;i<4;i++) {
        const a=width*(i/4-.5), b=a+width/4,
          face=[mouth(a,s),mouth(b,s),cap(b,s),cap(a,s)];
        mesh.quad(...(s<0 ? face.reverse() : face),ATRIUM_ACCENT_FRAME);
      }
    }
    for (const side of [-1,1]) {
      const u=side*width/2, face=[mouth(u,-half),mouth(u,half),cap(u,half),cap(u,-half)];
      mesh.quad(...(side>0 ? face.reverse() : face),ATRIUM_ACCENT_FRAME);
    }
    mesh.quad(cap(-width/2,-half),cap(-width/2,half),cap(width/2,half),cap(width/2,-half),ATRIUM_ACCENT_FRAME);
    mesh.mark('Assembly_Atrium_Accent_Lenses','Inset mast diffuser at bridge bearing',{atriumLamp:{
      position:at(.013,0,-.013),target:at(1.66,0,-1.66),reach:4.0,intensity:.35,spotAngle:17}});
    const w=width/2-.032, s=half-.018;
    mesh.quad(cap(-w,-s,.002),cap(-w,s,.002),cap(w,s,.002),cap(w,-s,.002),ATRIUM_ACCENT_LENS);
    if (timber) {
      mesh.mark('Assembly_Atrium_Accent_Wash','Warm vertical wash on the CLT mast');
      drawAtriumAccentWash(mesh,(u,v)=>mesh.ringPoint(radius+.006,angle+u*.57/radius,y-.70+v*.60),.20);
    }
  }
}
