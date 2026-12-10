'use strict';

const rinsePathroomPlans = new WeakMap();

function rinsePathrooms(model) {
  if (rinsePathroomPlans.has(model)) return rinsePathroomPlans.get(model);
  const suites = new Map(), lobbies = lobbyBays(model.lobby);
  if (!lobbies.length) return suites;
  const rinse = PROGRAMS.findIndex(program => program.id === 'rinse'),
    base = dockWalkLevel(buildStorey(model,0)), level = model.sitePlan,
    corridors = model.circulation.regions.filter(q=>q.f===0 && q.kind==='outer' && q.R-q.r>=1.65),
    candidates = [];
  for (const [index,room] of model.rooms.entries()) {
    if (room.id!==rinse || room.f!==0 || room.facadeFacing || room.sharedLobby || room.slideLanding || room.R-room.r<6.2) continue;
    const { r:front, angle:existingDoor } = coreRoomCorridorDoor(room),
      back = front-5.12, vestibule = front-1.91, width = 6.55, half = width/(2*back),
      margin = .46/back;
    for (const sign of [-1,1]) {
      const angle = sign<0 ? room.start+margin+half : room.end-margin-half,
        start = angle-half, end = angle+half,
        // Keep the existing workroom's centred furnishings and door clear.
        gap = angDist(angle,existingDoor)*back-half*back;
      if (start<room.start+1e-5 || end>room.end-1e-5 || gap<4.48) continue;
      const halfDoor = Math.atan2(.83,front);
      const corridor = corridors.find(q=>Math.abs(q.r-front)<1e-5 &&
        [angle,angle+TAU,angle-TAU].some(a=>a-halfDoor-.024>=q.start && a+halfDoor+.024<=q.end));
      if (!corridor) continue;
      const floor = (r,a)=>[r*Math.cos(a),base,r*Math.sin(a)];
      if (level?.anchor && [start,angle,end].some(a=>sitePathOverWater(level,floor(back,a),floor(front+1.25,a)))) continue;
      for (const [lobby,bay] of lobbies.entries())
        candidates.push({ room,index,lobby,angle,front,back,vestibule,start,end,halfDoor,corridor,
          distance:front*angDist(angle,bay.angle) });
    }
  }
  // Fit one vestibule at the corridor edge of each eligible room. Prefer a
  // different destination off each of the two lobbies.
  const served = new Set();
  for (const suite of candidates.sort((a,b)=>a.distance-b.distance)) {
    if (suites.has(suite.room) || served.has(suite.lobby)) continue;
    const divide = suite.start+(suite.end-suite.start)*.55,
      booths = [[suite.start,divide],[divide,suite.end]].map(([start,end],index)=>({
        start,end,index,angle:(start+end)/2,halfDoor:Math.atan2(index ? .51 : .57,suite.vestibule)
      }));
    suites.set(suite.room,{...suite,divide,booths});
    served.add(suite.lobby);
  }
  rinsePathroomPlans.set(model,suites);
  return suites;
}

function rinseSuiteWalls(suite, storey, thickness = .115) {
  const { start,end,divide,front,back,vestibule,booths } = suite, {base,soffit} = storey, walls = [],
    add = (r,R,start,end,bottom,head)=>walls.push({r,R,start,end,bottom,head}),
    side = (theta,r,R)=>add(r,R,theta-thickness/(r+R),theta+thickness/(r+R),base,soffit);
  for (const edge of [start,end]) side(edge,back,front);
  side(divide,back,vestibule);
  add(back,back+thickness,start,end,base,soffit);
  for (const booth of booths)
    coreRoomWallCourses(booth.start,booth.end,base,soffit,[{
      start:booth.angle-booth.halfDoor,end:booth.angle+booth.halfDoor,bottom:base,top:base+2.18
    }],(a,b,low,high)=>add(vestibule-thickness,vestibule,a,b,low,high));
  return walls;
}

// Raised lettering is part of the mesh, so the corridor signs survive export
// and have the same placement and wording in Web and Studio.
const wayfindingLettering = new Map();
function wayfindingSpans(label) {
  if (wayfindingLettering.has(label)) return wayfindingLettering.get(label);
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d',{willReadFrequently:true}),
    font = '700 36px sans-serif';
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(label).width)+4;
  canvas.height = 42;
  ctx.font = font;
  ctx.fillText(label,2,34);
  const { width,height } = canvas, pixels = ctx.getImageData(0,0,width,height).data, spans = [], open = new Map();
  for (let y=0;y<height;y++) {
    const active = new Set();
    for (let x=0;x<width;) {
      if (pixels[4*(x+y*width)+3]<135) { x++; continue; }
      const from=x++;
      while (x<width && pixels[4*(x+y*width)+3]>=135) x++;
      const id = from+':'+x;
      active.add(id);
      if (open.has(id)) open.get(id)[3]=y+1;
      else open.set(id,[from,y,x,y+1]);
    }
    for (const [id,rect] of open) if (!active.has(id)) {
      spans.push(rect);
      open.delete(id);
    }
  }
  const result={width,height,spans};
  wayfindingLettering.set(label,result);
  return result;
}

const RINSE_DIRECTORY_HEIGHT = .65;

function drawRinseSign(mesh, point, angle, width, title, subtitle, flip = '', height = subtitle ? RINSE_DIRECTORY_HEIGHT : .235) {
  const [x,y,z] = point, scale = subtitle ? height/RINSE_DIRECTORY_HEIGHT : 1,
    face = rgb('#294846'), ink = rgb('#fff1d6'), pale = rgb('#a8ccc0'), metal = rgb('#a48653');
  mesh.mark('Infinite_Rinse_Public_Wayfinding_Sign',title+(subtitle ? ' · '+subtitle : ''));
  mesh.box(x,y,z,width,height,.083,angle,face);
  mesh.box(x,y,z,width,.028,.087,angle,metal);
  function text(label, direction, middle, size, color) {
    const {width:columns,height:rows,spans} = wayfindingSpans(label),
      pitch = Math.min(size*scale/rows,(width-.18)/columns), beta = direction===1 ? angle : angle+Math.PI,
      c = Math.cos(beta), s = Math.sin(beta),
      at = (u,v)=>[x+c*.050+s*(u-columns*.5)*pitch,y+middle*scale+(rows*.5-v)*pitch,z+s*.050-c*(u-columns*.5)*pitch];
    for (const [a,b,c,d] of spans) mesh.quad(at(a,d),at(c,d),at(c,b),at(a,b),color);
  }
  mesh.mark('Infinite_Rinse_Public_Wayfinding_Lettering',title+(subtitle ? ' · '+subtitle : ''));
  text(title,1,subtitle ? .435 : .12,subtitle ? .235 : .158,ink);
  if (subtitle) text(subtitle,1,.195,.217,pale);
  if (flip) {
    text(title,-1,.435,.235,ink);
    text(flip,-1,.195,.217,pale);
  }
}

function drawRinsePathroom(mesh,model,suite,storey) {
  const { start,end,angle,back,vestibule,front,booths,index } = suite, {base} = storey,
    point = (r,a,y)=>[r*Math.cos(a),y,r*Math.sin(a)], wood = CORE_DLT_WOOD,
    floor = rgb('#80928b'), surround = rgb('#556f63'), bronze = rgb('#9b875f');
  mesh.mark('Infinite_Rinse_Public_Pathroom_Floor','Public washroom vestibule and washable floor');
  mesh.sector(back,front+.08,start,end,base+.006,.011,floor);
  mesh.sector(front-.76,front+.155,angle-suite.halfDoor,angle+suite.halfDoor,base+.012,.013,surround);
  const heading=lobbyBays(model.lobby)[suite.lobby].angle, toward=Math.sin(heading-angle)>0 ? 1 : -1,
    markAngle=clamp(angle+toward*5.2/front,suite.corridor.start+.025,suite.corridor.end-.025);
  mesh.mark('Infinite_Rinse_Public_Pathroom_Inlay','Ring corridor inlay to the washroom threshold');
  mesh.sector(front+.23,front+.31,Math.min(angle,markAngle),Math.max(angle,markAngle),base+.010,.012,bronze);
  mesh.mark('Infinite_Rinse_Public_Pathroom_Partitions','Timber partitions enclose two private all-gender washrooms',{
    finishMap:{kind:'ringWall',radius:front,heading:angle,wood:true}
  });
  for (const wall of rinseSuiteWalls(suite,storey))
    mesh.sector(wall.r,wall.R,wall.start,wall.end,wall.bottom,wall.head-wall.bottom,wood);
  const entryHead = Math.min(2.55,storey.soffit-base-.16);
  mesh.mark('Infinite_Rinse_Public_Pathroom_Portal','Open portal from the public ring corridor');
  for (const side of [-1,1]) {
    const a = angle+side*suite.halfDoor;
    mesh.box(...point(front-.025,a,base),.095,entryHead,.18,a,surround);
  }
  mesh.sector(front-.13,front+.073,angle-suite.halfDoor,angle+suite.halfDoor,base+entryHead-.08,.085,surround);
  drawRinseSign(mesh,point(front+.057,angle,base+entryHead+.06),angle,2.10,'ALL-GENDER WASHROOMS');
  const {angle:workroom,r:outer} = coreRoomCorridorDoor(suite.room),
    name = coreProgrammePlans(model).get(suite.room)?.name;
  if (name) drawRinseSign(mesh,point(outer+.055,workroom,base+2.21),workroom,2.34,name.toUpperCase());
  for (const booth of booths) {
    const a=booth.angle, c=Math.cos(a), s=Math.sin(a),
      width=2*back*Math.sin((booth.end-booth.start)/2)-.24, depth=vestibule-back-.32,
      local = (u,d,y)=>{
        const r = vestibule-.17-d, t = u-width/2;
        return [r*c+t*s,base+.018+y,r*s-t*c];
      },
      box=(u,d,y,w,l,h,color)=>mesh.box(...local(u,d,y),w,h,l,a,color);
    drawCoreRoomDoor(mesh,`public-washroom-${index}-${booth.index+1}`,
      point(vestibule-.055,a+booth.halfDoor,base+.018),point(vestibule-.055,a-booth.halfDoor,base+.018),
      2.16,'Washroom '+(booth.index+1),false);
    drawRinseSign(mesh,point(vestibule+.033,a,base+2.27),a,1.29,'WASHROOM 0'+(booth.index+1));
    mesh.mark('Infinite_Rinse_Public_Pathroom_Fixtures','WC, hand basin and wall-mounted fittings');
    furnishDetailedRoom(mesh,{point:local,box},{
      use:'wc',program:'rinse',width,depth,height:2.6,accent:surround,reference:'Public washroom',location:'Core'
    });
    if (!booth.index) {
      // The wider room keeps a clear central floor and puts support rails
      // beside the WC. The changing shelf folds against the back wall.
      const rail = [.65,.87].map(y => [local(width-.13,depth*.55,y),local(width-.13,depth*.84,y)]);
      for (const [p,q] of rail) drawAtriumServiceTube(mesh,[p,q],.037,bronze,9);
      box(.60,depth-.065,.91,.83,.092,.54,surround);
      box(.60,depth-.126,1.05,.30,.038,.024,bronze);
    }
  }
}

function lobbyChandeliers(model,slabThickness) {
  const {lobby,r} = model;
  if (!lobby?.levels || lobby.levels<2 || !lobby.gallery) return [];
  const base = dockWalkLevel(buildStorey(model,0,slabThickness)),
    ceiling = buildStorey(model,lobby.levels-1,slabThickness).soffit,
    radius = (r+lobby.gallery)*.5,
    along = Math.min(2.53,(lobby.gallery-r)/2-.87),
    across = Math.min(2.24,radius*Math.sin(lobbyBays(lobby)[0].span/2)-.82),
    drop = Math.min(3.23,ceiling-base-3.65);
  if (along<.85 || across<.85 || drop<1.55) return [];
  return lobbyBays(lobby).map(({angle},id)=>({id,angle,radius,base,ceiling,along,across,drop,
    center:[radius*Math.cos(angle),ceiling,radius*Math.sin(angle)]}));
}

function drawLobbyChandeliers(mesh,model,slabThickness,cut) {
  const iron=rgb('#45625e'), brass=rgb('#ad8951'), dark=rgb('#404c46');
  for (const f of lobbyChandeliers(model,slabThickness)) {
    if (f.ceiling>cut+.001) continue;
    const { center:[x,,z],angle,along,across,ceiling,drop,id }=f,
      title=id ? 'Cattail chandelier · opposite lobby' : 'Cattail chandelier · main lobby',
      c=Math.cos(angle), s=Math.sin(angle), crown=ceiling-drop*.44,
      at=(u,v,y)=>[x+c*u-s*v,y,z+s*u+c*v],
      orbit=(theta,scale,y)=>at(scale*along*Math.cos(theta),scale*across*Math.sin(theta),y);
    function ring(scale,y,tube,color) {
      const count=48, sides=8, points=Array.from({length:count},(_,i)=>{
        const a=TAU*i/count;
        return Array.from({length:sides},(_,j)=>{
          const b=TAU*j/sides, thick=tube*Math.cos(b);
          return at((scale*along+thick)*Math.cos(a),(scale*across+thick)*Math.sin(a),y+tube*Math.sin(b));
        });
      });
      for (let i=0;i<count;i++) for (let j=0;j<sides;j++) {
        const next=(i+1)%count, edge=(j+1)%sides;
        mesh.quad(points[i][j],points[i][edge],points[next][edge],points[next][j],color);
      }
    }
    mesh.mark('Assembly_Lobby_Chandelier_Frame',title);
    ring(1,crown,.068,iron);
    ring(.88,crown+.24,.041,brass);
    ring(.56,crown-.44,.064,iron);
    ring(.47,crown-.55,.035,brass);
    for (let i=0;i<8;i++) {
      const a=i*TAU/8, outer=orbit(a,1,crown), upper=orbit(a,.88,crown+.24), inner=orbit(a,.56,crown-.44);
      drawAssemblyMember(mesh,outer,upper,.049,brass);
      drawAssemblyMember(mesh,outer,inner,.052,iron);
      if (i%2===0) {
        const [u,,v]=orbit(a,.78,ceiling);
        drawAtriumServiceTube(mesh,[[u,ceiling-.09,v],outer],.034,dark,8);
        mesh.box(u,ceiling-.112,v,.21,.09,.21,angle,iron);
      }
    }
    const palette=['#ad7670','#9f8bb1','#76a396','#c6a668','#829fac'].map(rgb);
    for (const scale of [1,.56]) {
      const count=scale===1 ? 14 : 8, top=scale===1 ? crown : crown-.44;
      for (let i=0;i<count;i++) {
        const a=(i+.31)*TAU/count, [u,,v]=orbit(a,scale,top), outer=scale===1,
          cap=outer ? .16 : .13, height=drop*(outer ? .244 : .207),
          start = top-drop*(outer ? .056+.024*(i%3) : .029+.024*(i%3));
        mesh.mark('Assembly_Lobby_Chandelier_Hardware',title);
        drawAtriumServiceTube(mesh,[[u,top-.028,v],[u,start-.052,v]],.045,brass,10);
        for (const y of [start-.056,start-height-.012])
          drawAtriumServiceTube(mesh,[[u,y+.034,v],[u,y-.027,v]],cap*1.35,palette[(i+id*2)%palette.length],12);
        const opal = outer ? [1.117,1.015,.820] : [1.115,1.004,.848];
        mesh.mark('Assembly_Lobby_Chandelier_Lights',title,
          i===0 && outer ? {lobbyChandelier:[x,ceiling-drop*.885,z]} : null);
        drawAtriumServiceTube(mesh,
          [[u,start-.028,v],[u,start-.12,v],[u,start-height+.11,v],[u,start-height+.005,v]],
          cap*2.25,opal,16,[.34,1,1,.32]);
      }
    }
  }
}

function drawRinseLobbySigns(mesh,model,slabThickness) {
  const suites = [...rinsePathrooms(model).values()];
  if (!suites.length) return;
  const bays=lobbyBays(model.lobby), storey=buildStorey(model,0,slabThickness), base=dockWalkLevel(storey),
    radius=Math.min(model.R-1.65,(model.lobby.gallery ?? model.R-2.7)+.59), width=2.85,
    ceilingGroups=mesh.groups.flatMap(({layer,solid},i)=>
      /^Assembly_(Floor_2|Ring_Beams_2|Dock_Stay_Collectors_L2|Lobby_Galleries|Lobby_Transfer_Lintels)$/.test(layer)
        ? [[solid,mesh.groups[i+1]?.solid ?? mesh.solid.length]] : []);
  function overhead(x,z,span,depth,angle) {
    const planes=siteDistrictRegion(siteFootprintAt([x,z],span,depth,angle)).planes;
    let low=storey.soffit;
    for (const [first,last] of ceilingGroups) for (let i=first;i<last;i+=30) {
      const face=[0,10,20].map(j=>mesh.solid.slice(i+j,i+j+3));
      if (face.every(p=>p[1]>=low) || face.every(p=>p[1]<base+2.40)) continue;
      for (const [,y] of trimDrawingFace(face,planes)) low=Math.min(low,y);
    }
    return low;
  }
  for (const [id,bay] of bays.entries()) {
    const suite=suites.find(s=>s.lobby===id);
    if (!suite) continue;
    const angle=bay.angle, c=Math.cos(angle), s=Math.sin(angle), x=radius*c, z=radius*s,
      top=Math.min(base+2.75+RINSE_DIRECTORY_HEIGHT,overhead(x,z,width+.10,.19,angle)-.075),
      height=Math.min(RINSE_DIRECTORY_HEIGHT,top-base-2.40),
      across=Math.sin(suite.angle-angle)<0,
      target=(reverse)=>((across!==reverse) ? 'WASHROOMS  →' : '←  WASHROOMS');
    if (height<.36) continue;
    drawRinseSign(mesh,[x,top-height,z],angle,width,'INFINITE RINSE',target(false),target(true),height);
    mesh.mark('Infinite_Rinse_Public_Wayfinding_Hangers','Suspended lobby directory');
    for (const side of [-1,1]) {
      const u=x-side*.97*s, v=z+side*.97*c, mount=overhead(u,v,.052,.052,angle);
      drawAssemblyMember(mesh,[u,top-.003,v],[u,mount+.006,v],.044,rgb('#526156'));
    }
  }
}
