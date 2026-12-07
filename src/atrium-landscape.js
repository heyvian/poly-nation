'use strict';

// The atrium has its own interior palette. Its finishes leave the program areas,
// structure and pedestrian graph available to the same architectural study.
const ATRIUM_MATERIAL_OPTIONS = {
  mast: { clt: 'Curved CLT rings', steel: 'Exposed steel' },
  walks: { larch: 'Larch decking', oak: 'Smoked oak decking', concrete: 'Brushed concrete' },
  walls: { clay: 'Earth plaster and glazed clay', limestone: 'Lime plaster and matte ceramic', concrete: 'Board-formed concrete' },
  filter: { marsh: 'Planted marsh and dark soil', gravel: 'Gravel beds and rushes' },
  pool: { planted: 'Planted beds only', bathing: 'Bathing pool where it fits' }
};
const ATRIUM_WALK_FINISH_DEPTH = 0.024;
const ATRIUM_PERIMETER_WALK_WIDTH = 1.25;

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
  return { ...settings, detail, timber: settings.walks !== 'concrete',
    boards: walk.map(rgb), earth: rgb(settings.walls === 'limestone' ? '#d4cbb6' : '#ae8c70'),
    tiles: (settings.walls === 'limestone' ? ['#828c80','#a9b0a1','#919e91','#bdbeac'] :
      ['#91755b','#688c83','#a6aa82','#547a76','#c4a777']).map(rgb) };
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
        boundary=atriumOval(frame,length,breadth,3.7),
        approach=[frame(-.74,breadth/2-.24),frame(.74,breadth/2-.24),
          frame(.74,r-d-.98),frame(-.74,r-d-.98)];
      if (clear(boundary) && clear(approach)) return {frame,length,breadth,boundary,approach};
    }
  }
  return null;
}

function atriumPoolBounds(court, pad = 0.42) {
  return court && siteDistrictRegion(atriumOval(court.frame,court.length+pad,court.breadth+pad,3.7))?.planes;
}

// Subdivide only over wet ground or around the bathing court. Each cell remains
// on the original planted row, outside the circulation reserved in the plan.
function atriumFilterCells(model, beds, top, palette) {
  const dry=atriumDryFootprint(model), axis=model.greenhouse.axis,
    pool=palette.pool==='bathing' ? atriumBathingCourt(model,dry,top) : null,
    setback=atriumPoolBounds(pool), walk=pool && siteDistrictRegion(pool.approach)?.planes;
  const cells = beds.flatMap(bed=>{
    const frame=atriumSectionFrame(bed.x,bed.z,axis), w=bed.width-.095, end=bed.depth/2-.08,
      count=Math.max(1,Math.ceil(2*end/.65)), runs=[];
    if (w<.38 || end<.55) return [];
    for (let i=0;i<count;i++) {
      const a=-end+2*end*i/count,b=-end+2*end*(i+1)/count,
        outline=[frame(a,-w/2),frame(b,-w/2),frame(b,w/2),frame(a,w/2)];
      if (!dry(outline) || [setback,walk].some(planes=>planes &&
          trimDrawingFace(outline.map(([x,z])=>[x,0,z]),planes).length>=3)) continue;
      if (runs.at(-1)?.[1]===a) runs.at(-1)[1]=b;
      else runs.push([a,b]);
    }
    return runs.flatMap(([start,end])=>{
      const n=Math.max(1,Math.ceil((end-start)/7.1));
      return Array.from({length:n},(_,i)=>{
        const span=(end-start)/n,
          local=(u,v)=>frame(start+span*(i+.5)+u,v);
        return {frame:local,length:span-.15,width:w,connects:i+1<n};
      }).filter(q=>q.length>1.04);
    });
  });
  return { pool,cells };
}

function atriumBasin(mesh, outline, waterline, top, trim, inside) {
  const rings = [outline(1,top),outline(.92,top+.05),outline(.79,top+.05),outline(.73,waterline-.09)];
  for (let i=0;i<rings[0].length;i++) {
    const j=(i+1)%rings[0].length;
    for (let row=0;row<rings.length-1;row++) {
      const a=rings[row],b=rings[row+1];
      mesh.quad(a[i],b[i],b[j],a[j],row<2 ? trim : inside);
    }
  }
  return outline(.77,waterline);
}

function drawAtriumWater(mesh, outline, center, y, hue, seed, kind) {
  mesh.mark('Atrium_' + kind + '_Water');
  for (let i=0;i<outline.length;i++)
    mesh.tri([center[0],y,center[1]],outline[(i+1)%outline.length],outline[i],hue);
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
function drawAtriumSedge(mesh, x,z,y,h,phase, tones, count) {
  for (let i=0;i<count;i++) {
    const a=phase+2.4*i,c=Math.cos(a),s=Math.sin(a),b=h*(.09+i*.013),w=.022+(i%3)*.012,
      root=[x+c*.032,y,z+s*.032], left=[x+b*c-w*s,y+h*.52,z+b*s+w*c],
      right=[x+b*c+w*s,y+h*.52,z+b*s-w*c], tip=[x+2*b*c,y+h*(.63+.042*i),z+2*b*s],
      fold=tones[i%tones.length];
    mesh.tri(root,left,right,fold);
    mesh.tri(left,tip,right,fold);
    mesh.tri(right,left,root,fold);
    mesh.tri(right,tip,left,fold);
  }
}

function drawAtriumFilterLandscape(mesh, model, top, beds, palette) {
  const { pool,cells }=atriumFilterCells(model,beds,top,palette),
    marsh=palette.filter==='marsh', rng=random((model.seed ?? 606)^0x344f21d),
    soil=(marsh ? ['#605348','#6c5948','#81705b'] : ['#a3997b','#9c927e','#8c8374']).map(rgb),
    water=rgb('#4b7468'), ceramic=palette.tiles[2], leaf=['#3e644d','#698154','#839769','#96a372','#ad995b'].map(rgb);
  for (const [index,{frame,length,width,connects}] of cells.entries()) {
    const point=(u,v,y)=>{ const [x,z]=frame(u,v); return [x,y,z]; },
      shape=(scale,y)=>atriumOval(frame,length*scale,width*scale,3.45).map(([x,z])=>[x,y,z]),
      stage=index%3, waterline=top+.14+(2-stage)*.018, cap=top+.29+(2-stage)*.042,
      name=['Gravel inlet and sediment bed','Planted reed and sedge filter','Open polishing water'][stage];
    mesh.mark('Atrium_Filter_Bed_Media', name);
    const outer=shape(1,top-.03), bank=shape(.96,cap);
    for (let i=0;i<outer.length;i++) {
      const j=(i+1)%outer.length;
      mesh.quad(outer[i],bank[i],bank[j],outer[j],soil[(i+index)%3]);
    }
    const wet=atriumBasin(mesh,shape,waterline,cap,soil[index%3],ceramic);
    drawAtriumWater(mesh,wet,frame(0,0),waterline,water,(model.seed ?? 606)+index,'Filter');
    mesh.mark('Atrium_Filter_Bed_Ceramic', 'Glazed overflow lip and inlet collars');
    for (const side of [-1,1]) {
      const x=side*(length*.45);
      drawAtriumServiceTube(mesh,[point(x,0,cap+.055),point(x-side*.24,0,cap+.055)],.15,ceramic);
    }
    if (connects) {
      const x=length*.46, y=top+.22;
      mesh.quad(point(x,-.13,y),point(x,.13,y),point(x+.40,.13,y-.03),point(x+.40,-.13,y-.03),ceramic);
      for(const side of [-.14,.14])
        drawAssemblyMember(mesh,point(x,side,y+.036),point(x+.40,side,y+.006),.036,ceramic);
    }
    mesh.mark('Atrium_Filter_Bed_Planting', 'Layered marsh planting with sedges and floating leaves');
    const tufts=Math.ceil(length*width*(marsh ? [.54,.98,.57][stage] : [.30,.56,.37][stage])*palette.detail);
    for (let i=0;i<tufts;i++) {
      const u=(rng()-.5)*length*.81, v=(i%2 ? -1 : 1)*width*(.23+.13*rng()), [x,z]=frame(u,v),
        h=(i%6===1 ? .86 : .41)+rng()*(marsh?.88:.55);
      drawAtriumSedge(mesh,x,z,waterline,h,rng()*TAU,leaf,palette.detail>1 ? 7 : 5);
      if (i%7===0 && marsh) {
        const tip=[x+.062,waterline+h*.91,z+.054];
        drawAssemblyMember(mesh,[x,waterline,z],tip,.012,leaf[1]);
        mesh.box(tip[0],tip[1]-.09,tip[2],.055,.16,.054,0,rgb('#885d46'));
      }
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
  }
  if (pool) drawAtriumBathingCourt(mesh,model,top,pool,palette);
}

function drawAtriumBathingCourt(mesh, model, top, pool, palette) {
  const {frame,length,breadth}=pool, waterY=top+.49, lip=top+.63,
    porcelain=rgb('#799c95'), coping=rgb('#c4b59d'), timber=palette.boards[1],
    shape=(scale,y)=>atriumOval(frame,length*scale,breadth*scale,3.7,32).map(([x,z])=>[x,y,z]),
    at=(u,v,y)=>{const [x,z]=frame(u,v);return [x,y,z];},
    angle=Math.atan2(at(1,0,0)[2]-at(0,0,0)[2],at(1,0,0)[0]-at(0,0,0)[0]);
  mesh.mark('Atrium_Bathing_Pool_Ceramic', 'Independent glazed-clay bathing basin');
  const outer=shape(1,top-.04), high=shape(1,lip);
  for(let i=0;i<outer.length;i++) {
    const j=(i+1)%outer.length;
    mesh.quad(outer[i],high[i],high[j],outer[j],coping);
  }
  const wet=atriumBasin(mesh,shape,waterY,lip,coping,porcelain);
  drawAtriumWater(mesh,wet,frame(0,0),waterY,rgb('#71a49e'),(model.seed??606)^91,'Bathing');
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

// Three curved CLT panels form each course around the fixed steel. Alternate
// courses rotate by half a panel to stagger their vertical joints.
function drawAtriumMastTimber(mesh, model, cut, palette) {
  if (!model.greenhouse || palette?.mast !== 'clt') return;
  const { greenhouse, feature: { ride } } = model,
    ground = buildStorey(model,0).base, base = ground + 0.024,
    canopy = (ride.roofPitch?.ridgeGlazingY ?? model.roofPlan.y) - 0.46,
    top = Math.min(cut, canopy),
    inner = ride.towerRadius + 0.025,
    walkway = greenhouse.ringRadius - greenhouse.width / 2,
    bridges = (model.circulation.bridges ?? []).map(bridge => Math.abs(bridge.offset) - bridge.width / 2),
    outer = Math.min(inner + 0.21, walkway - 0.025, ...bridges.map(edge => edge - 0.10));
  if (top <= base || outer <= inner) return;
  const courseCount = Math.max(1, Math.round((canopy - base) / 1.4)),
    courseHeight = (canopy - base) / courseCount,
    panelAngle = TAU / 3,
    halfJoint = 0.015 / outer,
    tones = ['#bc9269', '#b88d64', '#be956c', '#b58a63'].map(rgb);
  // A recessed liner closes the joints before they can expose the lattice or
  // bridge collars. It runs to the slab and stops just below the viewing cut.
  const backing = Math.min(0.032,(outer-inner)*0.5);
  if (top-base > 0.008) {
    mesh.mark('Atrium_Mast_Timber_Backing','Recessed timber behind the staggered CLT joints');
    mesh.sector(inner-0.012,outer-backing,0,TAU,ground,Math.min(top-0.004,canopy-0.022)-ground,rgb('#775940'));
  }
  for (let course = 0; course < courseCount; course++) {
    const bottom = base + course * courseHeight,
      height = Math.min(top - bottom, courseHeight - 0.018),
      rotation = greenhouse.axis + (course % 2) * panelAngle / 2;
    if (height <= 0) break;
    for (let panel = 0; panel < 3; panel++) {
      const start = rotation + panel * panelAngle;
      mesh.mark('Atrium_Mast_Timber_CLT', `Course ${course + 1} · Panel ${panel + 1}`);
      mesh.sector(inner, outer, start + halfJoint, start + panelAngle - halfJoint, bottom, height,
        tones[(course * 3 + panel) % tones.length]);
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

function drawAtriumBridgeTimber(mesh, radius, bridge, top, palette) {
  if (!palette?.timber) return;
  const { heading,offset,width }=bridge, c=Math.cos(heading),s=Math.sin(heading),
    left=offset-width/2+.045,right=offset+width/2-.045,
    bottom=top-atriumBridgeDepth(radius,bridge),
    span=Math.min(Math.sqrt(radius**2-left**2),Math.sqrt(radius**2-right**2))-.06,
    at=(along,across,y)=>[across*c-along*s,y,across*s+along*c];
  drawAtriumWalkJoints(mesh,(a,b)=>at(a,b,top+.006),-span,span,left,right,palette.boards[3]);
  mesh.mark('Assembly_Atrium_Timber_Soffit','Laminated timber ribs under the bridge deck');
  const count=Math.ceil(2*span/.72);
  for(let i=0;i<count;i++) {
    const along=-span+(i+.5)*2*span/count;
    drawAssemblyMember(mesh,at(along,left,bottom+.06),at(along,right,bottom+.06),.13,palette.boards[i%3],.115);
  }
  for(const cross of [left+.17,right-.17]) {
    drawAssemblyMember(mesh,at(-span,cross,bottom+.09),at(span,cross,bottom+.09),.095,palette.boards[3],.12);
  }
}

// The low ceramic band keeps its own joints at the workshop edge. Earth or
// lime plaster sits above it between the actual room doors and stairs.
function drawAtriumRoomFinish(mesh,model,floor,storey,palette,massingRooms=false,windows=new Map()) {
  if (!palette || palette.walls==='concrete') return;
  const r=model.r,bottom=storey.base+.022,top=storey.soffit-.026,
    walls=atriumHeatClearArcs(model,floor), wainscot=Math.min(top-.1,bottom+1.08);
  for(const room of model.rooms) {
    if(room.f!==floor || Math.abs(r-room.r)>.002 || room.R-r<.2) continue;
    const k=(room.start+room.end)/2,gap=Math.min((massingRooms ? .16 : .008)/r,(room.end-room.start)*.17),
      door=Math.min(.60/r,(room.end-room.start)*.28)+.07/r,
      spans=room.facadeFacing ? [[room.start+gap,k-door],[k+door,room.end-gap]] :
        [[room.start+gap,room.end-gap]];
    const surface=massingRooms && model.bandN===2 && !room.facadeFacing ? r+.13 : r;
    const window=windows.get(room), outline=massingRooms ? null : coreOutline(model);
    function finish(u,v,low,high) {
      if(v-u<1e-7 || high-low<1e-7) return;
      if(high>wainscot) {
        const y=Math.max(low,wainscot);
        mesh.mark('Atrium_Earth_Plaster','Mineral plaster on the atrium room wall');
        mesh.sector(surface-.019,surface+.007,u,v,y,high-y,palette.earth,null,false,null,outline);
      }
      const end=Math.min(high,wainscot);
      if(end<=low) return;
      mesh.mark('Atrium_Wainscot_Mortar','Continuous backing at the ceramic joints');
      mesh.sector(surface-.021,surface+.004,u,v,low,end-low,rgb('#8c8271'),null,false,null,outline);
      mesh.mark('Atrium_Ceramic_Wainscot','Glazed clay around the atrium');
      const n=Math.ceil((v-u)*r/.36), count=4, h=(wainscot-bottom)/count;
      for(let i=0;i<n;i++) for(let j=0;j<count;j++) {
        const s=u+(v-u)*i/n+.001/r,t=u+(v-u)*(i+1)/n-.001/r;
        const y=Math.max(low,bottom+j*h)+.005,z=Math.min(end,bottom+(j+1)*h)-.005,face=surface-.037,
          point=outline?.point ?? mesh.ringPoint;
        if(t>s && z>y) mesh.quad(point(face,s,y),point(face,t,y),point(face,t,z),point(face,s,z),
          palette.tiles[(i*3+j*7+floor)%palette.tiles.length]);
      }
    }
    for(const [a,b] of spans) for(const [lo,hi] of walls) for(const delta of [-TAU,0,TAU]) {
      const u=Math.max(a+delta,lo),v=Math.min(b+delta,hi);
      if((v-u)*r<.21) continue;
      const first=window && Math.max(u,window.start+delta), last=window && Math.min(v,window.end+delta);
      if(!window || last<=first) {
        finish(u,v,bottom,top);
        continue;
      }
      finish(u,first,bottom,top);
      finish(last,v,bottom,top);
      finish(first,last,bottom,Math.min(top,window.bottom));
      finish(first,last,Math.max(bottom,window.top),top);
    }
  }
}
