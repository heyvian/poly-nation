'use strict';

const MODULE_ROOM_LABELS = {
  bath:'Bathroom', wc:'WC', bed:'Bedroom', bunk:'Crew cabin', office:'Watch office',
  meeting:'Briefing room', quiet:'Quiet room', 'quiet-nook':'Sensory room', nap:'Nap room',
  dressing:'Dressing', cubbies:'Cubbies', locker:'Lockers', storage:'Store',
  kitchen:'Kitchen / dining', living:'Living room', 'garden-living':'Garden lounge', studio:'Studio living',
  lounge:'Guest lounge', crew:'Crew kitchen / lounge', breakout:'Crew lounge', gear:'Gear preparation',
  'play-bench':'Private play room', sling:'Sling room', 'play-salon':'Private salon',
  play:'Playroom', movement:'Movement room', art:'Art studio', family:'Family room',
  rinse:'Wash-up', lab:'Sampling laboratory', classroom:'Field classroom', grow:'Propagation',
  sauna:'Sauna', steam:'Steam room', 'water-play':'Water play', filters:'Filter workshop',
  pumps:'Heat recovery plant', 'pilot-plant':'Pilot treatment', exhibit:'Interpretation', repair:'Repair workshop',
  counter:'Service counter', shop:'Shop', flex:'Flexible room'
};

const MODULE_FIXTURE_COLOURS = Object.fromEntries(Object.entries({
  wood:'#b99a72', edge:'#735b46', fabric:'#ece1cf', ceramic:'#f3f1e7', steel:'#5a6c64',
  enamel:'#c4d8d8', basin:'#779196', graphite:'#484953', pot:'#ad7762', leaves:'#7c966a',
  linen:'#f3eadd', violet:'#796483', mat:'#d3c2ab', flame:'#9d6357'
}).map(([key,colour])=>[key,rgb(colour)]));

function furnishModuleZone(mesh, local, plan, zone, high, accent, reference) {
  const { use,start,end } = zone, floor = DOCK_ENTRY.finish, pad = 0.075,
    left = plan.aisleEdge + pad;
  furnishDetailedRoom(mesh,{
    point:(u,v,y)=>local.point(left+u,start+pad+v,floor+y),
    box:(u,v,y,...rest)=>local.box(left+u,start+pad+v,floor+y,...rest)
  },{ use,width:plan.inside-left-pad,depth:end-start-2*pad,height:high-floor,
    accent,reference,program:plan.program,location:'Module' });
}

function furnishDetailedRoom(mesh,{box,point,mirrored=false},{use,width,depth,height,accent,reference,program,location}) {
  const c = MODULE_FIXTURE_COLOURS;
  if (width < 0.47 || depth < 0.43) return;
  const edge = w => width-w/2-0.035;
  function legibleSize(u,v,w,d) {
    w = Math.min(width-0.025,w);
    d = Math.min(depth-0.025,d);
    return [clamp(u,w/2+0.012,width-w/2-0.012),clamp(v,d/2+0.012,depth-d/2-0.012),w,d];
  }
  function put(u,v,y,w,d,h,color) {
    [u,v,w,d] = legibleSize(u,v,w,d);
    h = Math.min(h,height-y);
    if (h > 0.006 && w > 0.018 && d > 0.018) box(u,v,y,w,d,h,color);
  }
  function oval(u,v,y,w,d,h,color,segments=10) {
    [u,v,w,d] = legibleSize(u,v,w,d);
    h = Math.min(h,height-y);
    if (h <= 0.007) return;
    const at = (a,k) => point(u+Math.cos(a)*w/2,v+Math.sin(a)*d/2,y+k),
      center = point(u,v,y+h), turn = mirrored ? -TAU : TAU;
    for (let i=0; i<segments; i++) {
      const a = i*turn/segments, b = (i+1)*turn/segments;
      mesh.tri(center,at(a,h),at(b,h),color);
      mesh.quad(at(a,0),at(b,0),at(b,h),at(a,h),color);
    }
  }
  function run(spacing,delimit) {
    const n = Math.max(1,Math.floor(depth/spacing));
    for (let i=0;i<n;i++) delimit((i+.5)*depth/n,depth/n,i);
  }
  function counter(v,d,w=.57,top=.89,color=c.wood) {
    const u = edge(w), bays = Math.max(1,Math.round(d/.56));
    put(u,v,.072,w-.09,d-.03,top-.097,c.edge);
    for (let i=0;i<bays;i++) {
      const at = v+d*((i+.5)/bays-.5);
      put(u-.032,at,.12,w,d/bays-.025,top-.16,color);
      put(u-w/2-.014,at,top-.18,.035,.116,.032,c.steel);
    }
    put(u-.017,v,top-.033,w+.045,d+.015,.033,c.fabric);
  }
  function sink(v,top=.89,w=.57,basin=.41) {
    const u = edge(w)-.034;
    oval(u,v,top,Math.min(basin,w*.79),.43,.018,c.steel);
    oval(u,v,top+.018,Math.min(basin*.80,w*.68),.35,.012,c.enamel);
    oval(u,v,top+.029,.040,.040,.016,c.basin,8);
    oval(u+w*.34,v,top,.042,.041,.12,c.steel,8);
    put(u+w*.24,v,top+.086,.17,.040,.027,c.steel);
  }
  function bath() {
    const tub = use !== 'wc' && width >= 1.9 && depth >= 2.23, shower = use !== 'wc' && !tub && depth >= 1.59,
      toiletV = tub ? depth-.43 : Math.min(depth-.30,depth*.69), basinV = tub ? .34 : Math.min(.35,depth*.27);
    if (tub) {
      const u = edge(.79), v = depth/2, d = Math.min(1.71,depth-.093);
      oval(u,v,0,.79,d,.53,c.ceramic,14);
      oval(u,v,.531,.62,d-.18,.016,c.enamel,14);
      oval(u,v+d*.30,.548,.076,.076,.022,c.steel,8);
      put(u+.29,v-d*.31,.537,.10,.15,.063,c.steel);
    } else if (shower) {
      const u = edge(.80), v = depth-.45;
      put(u,v,.015,.80,.82,.065,c.ceramic);
      put(u,v,.081,.714,.744,.016,c.enamel);
      oval(u,v,.098,.092,.092,.009,c.basin,8);
      put(u,v-.405,.095,.80,.032,Math.min(1.76,height-.1),c.steel);
      put(u+.32,v-.383,.14,.041,.042,1.65,c.steel);
    }
    const toiletU = tub || shower ? .32 : edge(.38);
    oval(toiletU,toiletV,.052,.34,.43,.36,c.ceramic);
    oval(toiletU,toiletV+.035,.413,.375,.44,.046,c.ceramic);
    oval(toiletU,toiletV+.065,.460,.247,.282,.012,c.enamel);
    put(toiletU,toiletV-.219,.22,.36,.15,.50,c.ceramic);
    if (tub) {
      put(.32,basinV,.092,.52,.54,.718,c.wood);
      oval(.32,basinV,.811,.48,.45,.047,c.ceramic);
      oval(.32,basinV,.859,.34,.33,.015,c.enamel);
      oval(.32+.16,basinV,.875,.035,.04,.077,c.steel,8);
    } else {
      counter(basinV,Math.min(.57,depth*.46),.57,.82,c.wood);
      sink(basinV,.82,.57,.38);
    }
  }
  function bed(v,d,bunk=false,single=false) {
    const w = Math.min(width*.80,single || bunk ? .92 : 1.48), u = edge(w)-.065, run = Math.min(2.03,d);
    for (const end of [-1,1]) put(u,v+end*run*.40,.02,w*.86,.09,bunk ? 1.39 : .24,c.edge);
    for (const level of (bunk ? [.37,1.49] : [.34])) {
      put(u,v,level-.14,w+.044,run+.025,.15,c.wood);
      put(u,v,level,w,run-.038,.13,c.linen);
      put(u,v-run*.156,level+.131,w*.989,run*.635,.043,accent);
      put(u,v-run*.065,level+.177,w*.983,.066,.018,c.fabric);
      for (const j of single || bunk ? [0] : [-1,1])
        oval(u+j*w*.217,v+run*.315,level+.132,w*(single || bunk ? .75 : .40),.344,.074,c.linen);
      put(u,v+run*.49,level-.12,w+.070,.070,.36,c.wood);
    }
    if (bunk) {
      for (const side of [-1,1]) put(u-w*.5,v+side*run*.25,.035,.043,.044,1.80,c.steel);
      for (let i=0;i<6;i++) put(u-w*.53,v,.22+i*.252,.058,run*.49,.040,c.steel);
      put(u-w*.50,v-run*.345,1.65,.050,run*.26,.16,c.steel);
    } else if (width-w>.55) {
      const nightstand = Math.min(.43,width-w-.16);
      put(u-w/2-nightstand/2-.045,v+run*.35,.05,nightstand,.40,.46,c.wood);
      oval(u-w/2-nightstand/2-.045,v+run*.36,.51,.23,.23,.094,c.ceramic,8);
    }
  }
  function couch(v,d,color=accent,sectional=false) {
    const u = edge(.78), n = Math.max(1,Math.round(d/.57));
    put(u,v,.06,.79,d,.27,c.wood);
    put(u+.32,v,.32,.15,d,.45,color);
    for (let i=0;i<n;i++) {
      const at = v+d*((i+.5)/n-.5);
      put(u-.080,at,.325,.60,d/n-.025,.12,color);
      put(u+.221,at,.444,.18,d/n-.038,.26,color);
    }
    for (const side of [-1,1]) put(u-.014,v+side*(d/2-.07),.37,.72,.14,.21,color);
    if (sectional && width>=1.9) {
      put(u-.53,v+d/2-.39,.07,.58,.78,.27,c.wood);
      put(u-.53,v+d/2-.39,.34,.58,.76,.107,color);
      put(u-.53,v+d/2-.075,.438,.58,.14,.26,color);
    }
  }
  function chair(u,v,w=.44,back=1,color=accent,level=.42) {
    for (const x of [-1,1]) for (const z of [-1,1])
      put(u+x*w*.36,v+z*w*.36,.028,.044,.044,level-.028,c.steel);
    oval(u,v,level,w,w,.075,color,8);
    put(u,v+back*w*.40,level+.065,w*.82,.058,.275,color);
  }
  function table(u,v,w,d,level=.73,color=c.wood) {
    for (const x of [-1,1]) for (const z of [-1,1])
      put(u+x*w*.39,v+z*d*.39,.02,.056,.056,level-.058,c.steel);
    put(u,v,level-.040,w,d,.040,color);
  }
  function lounge(v,d,chaise=false) {
    const at = edge(.80);
    put(width*.52,v,.004,width*.92,d*.91,.013,c.mat);
    couch(v,Math.min(2.35,d*.77),accent,chaise);
    if (width>=1.46) {
      const u = at-.78;
      oval(u,v,.022,.21,.34,.345,c.wood,8);
      oval(u,v,.370,.50,Math.min(.94,d*.43),.043,c.wood,12);
      put(u+.06,v-.09,.415,.17,.24,.033,c.linen);
      if (d>3.0) chair(u,v+d*.34,.49,1,c.fabric);
    }
  }
  function kitchen(v,d,tableAt=true) {
    const span = Math.min(d,3.45);
    counter(v,span);
    if (span >= 1.45) {
      const at = v-span*.32, u = edge(.53)-.027;
      put(u,at,.89,.49,.47,.024,c.graphite);
      for (const x of [-1,1]) for (const z of [-1,1])
        oval(u+x*.109,at+z*.108,.915,.129,.127,.013,c.steel,8);
      if (span >= 2.68) {
        const p = v-span*.50+.28, edgeOfCabinet = edge(.57);
        put(edgeOfCabinet-.02,p,.12,.615,.59,.76,c.enamel);
        put(edgeOfCabinet-.34,p-.19,.53,.043,.049,.21,c.steel);
      }
    }
    sink(v+span*.24);
    if (width>=1.97 && d>=2.14 && tableAt) {
      const u = Math.min(.50,width-1.56), at = v+.12, td = Math.min(1.20,d*.40);
      table(u,at,.72,td);
      chair(u,at-td/2-.32,.407,-1);
      chair(u,at+td/2+.32);
    }
  }
  function workbench(v,d,wet=false) {
    counter(v,d,.64,.88,c.enamel);
    if (wet) sink(v+d*.18,.88,.64,.43);
    put(edge(.39),v-d*.26,.91,.34,.28,.055,c.steel);
    for (const side of [-1,1]) oval(edge(.39)+side*.071,v-d*.26,.966,.101,.105,.151,c.enamel,8);
    if (width>1.5) chair(edge(.64)-.71,v,.38,-1,c.steel,.46);
  }
  function lockers(low=false) {
    const h = low ? .93 : 1.77;
    run(low ? .56 : .49,(at,span,i)=>{
      const d = Math.min(.72,span-.03);
      put(edge(.52),at,.06,.51,d,h-.075,i%2 ? c.wood : accent);
      put(edge(.52)-.269,at,h*.52,.031,d*.23,.10,c.steel);
      put(edge(.52)-.273,at,h*.84,.018,d*.67,.042,c.fabric);
    });
    if (width>=1.4) {
      put(edge(.91),depth/2,.09,.36,depth*.87,.306,c.wood);
      put(edge(.91),depth/2,.4,.38,depth*.92,.052,c.fabric);
    }
  }

  switch (use) {
    case 'bath': case 'wc': bath(); return;
    case 'bed': bed(depth/2,depth-.09,false,program==='fire'); return;
    case 'bunk': bed(depth/2,depth-.09,true); return;
    case 'cubbies': case 'locker': case 'storage': case 'dressing': lockers(use==='cubbies'); return;
    case 'kitchen':
      run(3.8,(at,span,i)=>kitchen(at,span-.08,location==='Module' || i%2===1));
      return;
    case 'living': case 'lounge': case 'garden-living': case 'breakout': case 'reception':
      lounge(depth/2,depth,true);
      if (use==='reception' && depth>4.6) counter(depth*.13,Math.min(1.35,depth*.22),.57,1.04,c.wood);
      if (use==='garden-living' && depth>2.7) {
        oval(edge(.40),depth*.16,.017,.40,.39,.29,c.pot);
        oval(edge(.40),depth*.16,.29,.43,.43,.38,c.leaves,8);
      }
      return;
    case 'crew':
      if (depth > 4.65) { kitchen(depth*.235,depth*.44); lounge(depth*.735,depth*.52,true); }
      else lounge(depth/2,depth);
      return;
    case 'studio':
      if (depth>=4.5) { lounge(depth*.25,depth*.44,true); bed(depth*.765,depth*.43); }
      else { if (depth>2.85) kitchen(.62,1.14,false); bed(depth*.66,depth*.56); }
      return;
    case 'office': case 'meeting': case 'classroom': case 'dispatch': case 'consult': {
      const meeting = ['meeting','classroom'].includes(use), clear = width>=1.65,
        w = clear ? Math.min(width-.7,1.06) : .62, u = clear ? width*.55 : edge(w);
      if (meeting && depth>2.85) {
        const d = Math.min(depth-.94,4.25);
        table(u,depth/2,w,d);
        const count = Math.min(5,Math.max(2,Math.floor(d/.62)));
        for (let i=0;i<count;i++) {
          const at = depth/2+d*((i+.5)/count-.5);
          chair(u-w/2-.28,at,.375,i%2?-1:1);
          if (width>=2.60) chair(u+w/2+.27,at,.375,i%2?1:-1);
        }
        if (depth>4.8) counter(depth*.86,Math.min(1.24,depth*.19),.37,.91,c.enamel);
      } else {
        const at = depth*.54;
        table(u+.12,at,Math.min(.83,w+.18),Math.min(1.46,depth*.63));
        put(u+.24,at+.16,.734,.050,.49,.33,c.graphite);
        put(u+.092,at+.15,.737,.20,.34,.031,c.steel);
        put(u+.17,at-.28,.735,.21,.28,.035,c.linen);
        if (width>1.5) chair(u-.66,at,.43,-1,c.graphite);
      }
      return;
    }
    case 'dining':
      run(2.68,(at,span)=>{
        const u = width*.53, w = Math.min(.95,width*.55), d = Math.min(1.28,span*.49);
        table(u,at,w,d);
        for (const side of [-1,1]) {
          chair(u,at+side*(d/2+.32),.44,side);
          if (width>=2.30) chair(u+side*(w/2+.30),at,.43,side);
        }
        for (const side of [-1,1]) oval(u,at+side*d*.28,.733,.19,.19,.025,c.ceramic,8);
      });
      return;
    case 'laundry':
      run(.83,(at,span,i)=>{
        if (i%4===3) {
          counter(at,span*.87,.62,.86);
          for (let towel=0;towel<4;towel++)
            put(edge(.47),at,.864+towel*.049,.34,.39,.043,towel%2 ? c.enamel : c.fabric);
          return;
        }
        const w = .63, d = Math.min(.67,span*.86), u = edge(w), face = u-w/2-.019,
          bore = Math.min(.406,d*.71);
        put(u,at,.035,w,d,.84,i%2 ? c.ceramic : c.enamel);
        for (const [x,r,colour] of [[face,.98,c.steel],[face-.014,.76,c.basin],[face-.024,.45,c.graphite]])
          drawAtriumServiceTube(mesh,[point(x,at,.40),point(x-.016,at,.40)],r*bore,colour,12);
        put(face,at-.051,.754,.022,d*.50,.047,c.graphite);
        put(face,at+d*.29,.751,.03,.049,.048,c.steel);
      });
      return;
    case 'library': case 'linen':
      run(.96,(at,span,i)=>{
        const u = edge(.39);
        for (const end of [-1,1]) put(u,at+end*span*.40,.045,.38,.054,1.63,c.wood);
        for (let shelf=0;shelf<4;shelf++) {
          const level = .24+shelf*.443;
          put(u,at,level,.393,span*.83,.041,c.wood);
          for (let item=0;item<4;item++) {
            const v = at+span*(item-1.5)*.15, h = .11+(item+i+shelf)%3*.073;
            put(u-.03,v,level+.045,.26,span*.115,h,(item+i)%2 ? c.enamel : accent);
          }
        }
      });
      return;
    case 'nap':
      run(1.43,(at,span)=>bed(at,Math.min(1.20,span-.12),false,true));
      return;
    case 'play': case 'art': case 'family': case 'movement': case 'quiet-nook': {
      const useTables = use==='art' || use==='family' || use==='play';
      put(width*.51,depth*.54,.008,width*.92,depth*.82,.015,use==='movement' ? c.enamel : c.mat);
      if (!useTables) {
        lounge(depth*.55,depth*.72);
        if (use==='movement') run(1.70,(v,i)=>put(edge(.61),v,.02,.61,Math.min(1.13,i*.69),.15,c.enamel));
      } else run(2.75,(at,span,i)=>{
        const u = width*.52, d = Math.min(1.11,span*.52), w = Math.min(width*.64,.86);
        table(u,at,w,d,.53,i%2 ? c.fabric : c.wood);
        for (const side of [-1,1]) chair(u,at+side*(d/2+.29),.35,side,accent,.28);
        for (const side of [-1,1]) put(u+side*.16,at,.534,.20,.28,.02,i%2 ? c.enamel : c.fabric);
        if (width>1.92 && use==='art') counter(at,Math.min(.94,span*.68),.36,.68,c.enamel);
      });
      return;
    }
    case 'rinse': case 'lab': case 'repair': case 'gear':
      run(2.75,(v,span,i)=>workbench(v,Math.min(span*.71,2.18),use==='rinse' || use==='lab' && i%2===0));
      return;
    case 'grow':
      run(2.72,(v,span,i)=>{
        const d = Math.min(span*.78,2.1), u = edge(.76);
        table(u,v,.77,d,.86,c.steel);
        put(u,v,.862,.73,d,.052,c.pot);
        for (const x of [-1,1]) for (let j=0;j<4;j++) {
          const at=v+d*((j+.5)/4-.5);
          oval(u+x*.157,at,.919,.19,.19,.08,c.pot,8);
          oval(u+x*.157,at,1,.23,.25,.14+(j+i)%3*.08,c.leaves,8);
        }
      });
      return;
    case 'filters': case 'pumps': case 'pilot-plant':
      furnishRinseModulePlant(mesh,point,put,oval,use,width,depth,height,reference,location);
      return;
    default:
      furnishProgrammeStrip(put,use,width,depth,accent);
  }
}

// Bolt the plant to the service side of the cassette. Supply and return share
// the wall, with staggered branches to the skids and a separate wash-down drain.
function furnishRinseModulePlant(mesh,point,box,oval,use,width,depth,height,reference,location) {
  const c = MODULE_FIXTURE_COLOURS, group = 'Assembly_' + location + '_Interior_Process_';
  if (width<.82 || depth<1.18) {
    furnishProgrammeStrip(box,use==='pilot-plant' ? 'lab' : use,width,depth,c.basin);
    return;
  }
  const teal = rgb('#278b94'), blue = rgb('#4666aa'), brass = rgb('#ad9469'), safety = rgb('#d69b4d'),
    counts = Math.min(5,Math.max(1,Math.floor(depth/2.35))), span = depth/counts,
    w = Math.min(1.12,width*.52), d = Math.min(1.43,span*.69),
    u = width-w/2-Math.min(.40,width*.32), diameter = Math.min(.145,width*.12),
    manifoldU = width-diameter*.74, returnU = manifoldU-diameter*1.25,
    supplyY = Math.min(.97,height*.57), returnY = supplyY-.29,
    first = .15, last = depth-.15, portU = u+w*.30;
  const tube = (points,diameter,color,elbow=0,sides=10) => {
    const world = points.map(p=>point(...p));
    drawAtriumServiceTube(mesh,elbow ? atriumPipeElbows(world,elbow) : world,diameter,color,sides);
  };
  const tank = (station,index) => {
    const length = Math.min(d,w*.92), vessel = Math.min(height-.33,index%2 ? 1.18 : 1.48);
    for (const direction of [-1,1])
      box(u+direction*w*.27,station,.14,.093,length*.72,.24,c.steel);
    oval(u,station,.30,w*.84,length,vessel,index%2 ? c.basin : c.enamel,14);
    oval(u,station,vessel+.29,w*.78,length*.90,.085,c.steel,14);
    oval(u,station,.47,w*.86,length*1.015,.054,c.steel,14);
    oval(u,station,.91,w*.86,length*1.015,.054,c.steel,14);
    for (let bolt=0;bolt<8;bolt++) {
      const angle = bolt*TAU/8;
      oval(u+w*.29*Math.cos(angle),station+length*.33*Math.sin(angle),vessel+.38,.045,.045,.027,brass,6);
    }
    box(u-w*.435,station,.76,.042,length*.29,.18,c.graphite);
    box(u-w*.464,station,.79,.014,length*.21,.09,c.fabric);
  };
  const exchanger = station => {
    const plates = Math.min(10,Math.max(4,Math.floor(d/.11)));
    for (let plate=0;plate<plates;plate++) {
      const at = station+d*.80*((plate+.5)/plates-.5);
      box(u,at,.26,w*.69,.054,.85,plate%2 ? c.steel : c.enamel);
    }
    for (const end of [-1,1]) {
      const at = station+end*d*.44;
      box(u,at,.20,w*.84,.08,1.01,teal);
      box(u,at,.11,w*.91,.14,.16,c.steel);
    }
    for (const side of [-1,1]) for (const y of [.35,1.06])
      tube([[u+side*w*.39,station-d*.46,y],[u+side*w*.39,station+d*.46,y]],.041,brass,0,8);
  };
  const pumps = station => {
    const dist = Math.min(.33,d*.35);
    for (const off of [-dist,dist]) {
      const at = station+off, y = .37, motor = Math.min(w*.37,.32);
      tube([[u-w*.32,at,y],[u+w*.12,at,y]],motor,c.basin);
      tube([[u+w*.12,at,y],[u+w*.35,at,y]],motor*.88,c.steel);
      for (let rib=0;rib<4;rib++) {
        const f = u+w*(rib*.075-.25);
        tube([[f-.012,at,y],[f+.012,at,y]],motor+.041,c.steel,0,8);
      }
      oval(u+w*.26,at,.35,motor*.83,motor*.80,.24,teal,10);
      box(u-w*.14,at,.39,motor*.56,.115,.14,c.enamel);
    }
  };

  mesh.mark(group+'Equipment',reference);
  for (let index=0;index<counts;index++) {
    const at = (index+.5)*span;
    box(u,at,.035,w,d,.12,c.steel);
    for (const side of [-1,1]) for (const end of [-1,1])
      oval(u+side*w*.42,at+end*d*.41,.155,.061,.061,.022,brass,6);
    if (use==='filters' && index%3!==2 || use==='pilot-plant' && index%2===0) tank(at,index);
    else if (use==='pumps' && index%2===1) pumps(at);
    else exchanger(at);
  }
  if (width>=1.65 && depth>=4.4) {
    const cabinet = u-w/2-.25, at = span*.27;
    box(cabinet,at,.09,.43,.53,1.36,c.graphite);
    box(cabinet,at,.97,.42,.42,.39,c.enamel);
    box(cabinet-.221,at-.065,1.16,.024,.16,.103,teal);
    for (let i=0;i<3;i++)
      box(cabinet-.222,at+.044+i*.057,1.119,.028,.026,.035,i===2 ? safety : brass);
  }

  mesh.mark(group+'Services',reference);
  tube([[manifoldU,first,supplyY],[manifoldU,last,supplyY]],diameter,teal);
  tube([[returnU,first,returnY],[returnU,last,returnY]],diameter*.62,blue);
  for (let i=0;i<counts;i++) {
    const at = (i+.5)*span, offset = Math.min(.24,d*.20);
    tube([[manifoldU,at-offset,supplyY],[portU,at-offset,supplyY],[portU,at-offset,.50]],
      diameter*.65,teal,.095,8);
    tube([[returnU,at+offset,returnY],[portU,at+offset,returnY],[portU,at+offset,.41]],
      diameter*.48,blue,.065,8);
    for (const [x,y,r] of [[manifoldU,supplyY,diameter],[returnU,returnY,diameter*.62]]) {
      tube([[x,at-.36,y],[x,at-.30,y]],r*1.36,c.steel,0,8);
      box((x+width)/2,at-.33,y-.026,width-x+.005,.065,.051,c.steel);
    }
    oval(portU+.115,at-offset,supplyY,.081,.081,.13,brass,8);
    oval(portU+.115,at-offset,supplyY+.13,.17,.17,.032,safety,10);
  }
  if (width>=1.42) {
    mesh.mark(group+'Floor_Drain',reference);
    const trench = u-w/2-.10, length = depth-.30;
    box(trench,depth/2,.010,.108,length,.021,c.graphite);
    for (let at=.22;at<depth-.15;at+=.15)
      box(trench,at,.031,.092,.019,.010,c.steel);
  }
}
