'use strict';

// Survey positions follow the registered water sheet. The north fork is a deliberate exception
// to the parcel limit. Use the coaster outline for its canal mural when an outline is present.
const SITE_CANAL_MURALS = [
  { id:'wien', title:'Little Wien / I miss my crush', anchor:[395.6,459.95], reach:23, width:17.8, rise:2.55, ink:3 },
  { id:'pumphouse', title:'N + P', anchor:[304,441.3], reach:29, width:15.2, rise:3.6, ink:1 },
  { id:'coaster', title:'Queen Señora Kaka Head', anchor:[347,360], reach:42, width:25.8, rise:2.85, ink:0, align:'water' },
  { id:'mountains', title:'Remember the smell of the mountains?', anchor:[340,480], reach:46, width:17.4, rise:2.5, ink:5 }
];

function siteMuralAnchors(registration, coaster, swing) {
  const anchors = Object.fromEntries(SITE_CANAL_MURALS.map(spec => [spec.id,westVillageToGround(spec.anchor,registration)]));
  if (coaster?.length) {
    // Keep the studio location through small outline changes. Move with a coaster placed elsewhere.
    const near = anchors.coaster.every((coord,i) => {
      const values = coaster.map(point => point[i]);
      return coord >= Math.min(...values)-14 && coord <= Math.max(...values)+14;
    });
    if (!near) {
      const north = Math.max(...coaster.map(([,z]) => z)), upper = coaster.filter(([,z]) => z > north-36);
      anchors.coaster = upper.reduce((sum,point) => sum.map((v,i) => v+point[i]/upper.length),[0,0]);
    }
  }
  // The mountain reminder belongs to the canal reach where Ocean Motion actually fits.
  if (swing) anchors.mountains = swing.at(0,(swing.from+swing.to)/2);
  return anchors;
}

function siteShiftPaintFace(panel, run, shift) {
  return { ...siteCanalPaintFace({
    run, from:panel.from+shift, to:panel.to+shift,
    top:s => panel.top(s-shift), bottom:s => panel.bottom(s-shift)
  }), segment:panel.run, shift };
}

// Unfold the actual wall. A stroke can cross a corner in the drawing while each piece
// stays on its own retaining face. A stair opening or detached bank ends the run.
function siteMuralBanks(banks) {
  const segments = [];
  for (const sections of banks.values()) for (const face of sections) {
    const previous = segments.at(-1);
    if (previous?.run === face.run && face.from <= previous.to+0.025) {
      previous.to = Math.max(previous.to,face.to);
      continue;
    }
    segments.push({ run:face.run, from:face.from, to:face.to });
  }
  const key = ([x,,z]) => Math.round(x*100)+'/'+Math.round(z*100),
    joins = new Map(), next = new Map(), entered = new Set();
  for (const part of segments) {
    const id = key(part.run.at(part.from,part.run.level));
    if (!joins.has(id)) joins.set(id,[]);
    joins.get(id).push(part);
  }
  for (const part of segments) {
    const end = part.run.at(part.to,part.run.level),
      d = unit(sub(end,part.run.at(part.from,part.run.level))),
      candidates = joins.get(key(end)) ?? [],
      continuation = candidates.find(candidate => candidate !== part && !entered.has(candidate) &&
        candidate.run.reverse === part.run.reverse &&
        dot(d,unit(sub(candidate.run.at(candidate.to,candidate.run.level),end))) > 0.11);
    if (!continuation) continue;
    next.set(part,continuation);
    entered.add(continuation);
  }
  const taken = new Set(), roads = [];
  for (const first of [...segments.filter(part => !entered.has(part)),...segments]) {
    if (taken.has(first)) continue;
    const chain = [], { level, reverse } = first.run;
    let length = 0;
    for (let part = first; part && !taken.has(part); part = next.get(part)) {
      const start = length;
      length += part.to-part.from;
      chain.push({ ...part, start, end:length, shift:start-part.from });
      taken.add(part);
    }
    const run = { key:'mural/'+first.run.key+'/'+first.from, level, reverse, length, chain,
      at(station,y,offset=0) {
        const part = chain.find(p => station < p.end-1e-7) ?? chain.at(-1);
        return part.run.at(station-part.shift,y,offset);
      }
    };
    const surfaces = chain.flatMap(part => banks.get(part.run.key)
      .filter(face => face.to > part.from+0.005 && face.from < part.to-0.005)
      .map(face => siteShiftPaintFace(face,run,part.shift)));
    roads.push(surfaces);
  }
  return roads;
}

const MURAL_INK = '#263845', MURAL_YELLOW = '#f2cd51', MURAL_CREAM = '#f4e3b3';
const MURAL_HEART = [[0,-0.60],[-0.37,-0.29],[-0.68,0.02],[-0.79,0.28],[-0.70,0.54],[-0.48,0.70],
  [-0.23,0.67],[0,0.43],[0.22,0.66],[0.48,0.70],[0.71,0.53],[0.79,0.28],[0.67,0.02],[0.38,-0.28]];

function paintSiteCanalMural(piece, painter) {
  const { spec, run, base, width, artworkHeight:h } = piece, role = 'Mural_'+spec.id;
  // One canal-side composition can move its figures independently to the water and coping.
  function pen(origin = 0, span = 1, datum = base) {
    const y = datum-run.level, ux = u => (origin+u*span)*width,
      coords = points => points.map(([u,v]) => [ux(u),y+v*h]),
      shape = (points,color,offset=0.078) => painter.fill(coords(points),offset,color,role),
      line = (points,color,weight=0.025,offset=0.090) => painter.stroke(coords(points),weight*h,offset,color,role),
      oval = (x,z,a,b,color,offset=0.086,angle=0) => {
        const c=Math.cos(angle), s=Math.sin(angle), ratio=h/(span*width);
        shape(Array.from({length:14},(_,i) => {
          const u=a*Math.cos(TAU*i/14), v=b*Math.sin(TAU*i/14);
          return [x+u*c-v*s*ratio,z+u*s/ratio+v*c];
        }),color,offset);
      },
      heart = (x,z,horizontal,vertical,color,offset) =>
        shape(MURAL_HEART.map(([u,v]) => [x+u*horizontal,z+v*vertical]),color,offset),
      text = (word,x,z,height,limit,inks,style='piece',offset=0.104) =>
        painter.lettering(word,ux(x),y+z*h,height*h,limit*span*width,offset,inks,style),
      shine = (x,z) => {
        line([[x-0.012,z],[x+0.012,z]],MURAL_CREAM,0.015);
        line([[x,z-0.04],[x,z+0.04]],MURAL_CREAM,0.015);
      };
    return { shape,line,oval,heart,text,shine };
  }
  const { shape,line,oval,heart,text,shine } = pen(),
    palette = [MURAL_INK,MURAL_CREAM,'#fbf0ce'];
  if (spec.id === 'wien') {
    // An indigo sweep links the notes and four yellow suit marks across the fork.
    line([[-0.44,0.45],[-0.34,0.77],[-0.21,0.83],[-0.04,0.64],[0.15,0.72],[0.38,0.54]],
      '#436075',0.27,0.077);
    line([[-0.46,0.22],[-0.31,0.31],[-0.10,0.18],[0.12,0.35],[0.41,0.23]],'#657d88',0.11,0.079);
    text('LITTLE WIEN',-0.25,0.64,0.31,0.45,palette);
    text('I MISS MY CRUSH',-0.25,0.14,0.37,0.45,['#432f40','#ffd3c8','#ffede4'],'mural');
    heart(0.16,0.53,0.117,0.52,MURAL_INK,0.088);
    heart(0.16,0.55,0.107,0.46,MURAL_YELLOW,0.094);
    // The sketch puts two hand-drawn Vs side by side and the third low in the heart.
    const marker = '#332e2f';
    line([[0.106,0.710],[0.116,0.609],[0.127,0.515],[0.139,0.621],[0.146,0.718]],marker,0.032,0.108);
    line([[0.177,0.725],[0.190,0.644],[0.200,0.540],[0.211,0.623],[0.228,0.756]],marker,0.037,0.108);
    line([[0.142,0.512],[0.152,0.440],[0.159,0.354],[0.169,0.445],[0.181,0.518]],marker,0.034,0.108);
    // Give the other three suits the heart's yellow paint and dark edge.
    const suit = (points,x,z,w,rise) => {
      const outline = points.map(([u,v]) => [x+u*w,z+v*rise]);
      line([...outline,outline[0]],MURAL_INK,0.056,0.088);
      shape(outline,MURAL_YELLOW,0.094);
    };
    suit([[0,0.5],[0.44,0.19],[0.50,0.01],[0.46,-0.12],[0.33,-0.20],[0.19,-0.18],[0.07,-0.09],
      [0.10,-0.30],[0.22,-0.5],[-0.22,-0.5],[-0.10,-0.30],[-0.07,-0.09],[-0.19,-0.18],[-0.33,-0.20],
      [-0.46,-0.12],[-0.50,0.01],[-0.44,0.19]],0.315,0.747,0.122,0.45);
    suit([[0,0.5],[0.16,0.46],[0.26,0.36],[0.28,0.24],[0.20,0.12],[0.34,0.17],[0.46,0.10],
      [0.50,-0.05],[0.46,-0.18],[0.34,-0.25],[0.20,-0.24],[0.07,-0.14],[0.12,-0.33],[0.23,-0.5],
      [-0.23,-0.5],[-0.12,-0.33],[-0.07,-0.14],[-0.20,-0.24],[-0.34,-0.25],[-0.46,-0.18],
      [-0.50,-0.05],[-0.46,0.10],[-0.34,0.17],[-0.20,0.12],[-0.28,0.24],[-0.26,0.36],[-0.16,0.46]],
      0.422,0.535,0.125,0.53);
    suit([[0,0.5],[0.5,0],[0,-0.5],[-0.5,0]],0.315,0.224,0.129,0.435);
    shine(-0.05,0.35);
  }
  if (spec.id === 'pumphouse') {
    line([[-0.43,0.26],[-0.27,0.51],[-0.19,0.34],[0,0.53],[0.22,0.39],[0.43,0.65]],'#456e64',0.22,0.075);
    heart(0,0.52,0.235,0.68,'#493847',0.080);
    heart(0,0.54,0.215,0.61,'#c25d6b',0.086);
    line([[-0.145,0.65],[-0.105,0.80],[-0.064,0.81]],'#eb9997',0.031,0.099);
    text('N + P',0,0.45,0.29,0.30,palette);
    for (const [i,[x,z,size]] of [[-0.39,0.47,0.76],[-0.29,0.78,0.92],[-0.29,0.28,1.10],
      [-0.16,0.20,0.73],[0.19,0.24,0.92],[0.29,0.55,1.10],[0.38,0.34,0.78],[0.40,0.78,0.69]].entries()) {
      line([[x+0.035,z-0.22],[x+0.011,z-0.09],[x,z]],'#527957',0.025,0.089);
      oval(x+0.025,z-0.13,0.038*size,0.025,'#8a9c64',0.090,0.26);
      for (let petal=0;petal<5;petal++) {
        const a=TAU*petal/5, u=x+Math.cos(a)*0.025*size, v=z+Math.sin(a)*0.085*size;
        oval(u,v,0.026*size,0.054*size,i%3===0 ? '#dfb2c5' : i%3===1 ? '#e5a552' : '#f6dca4',0.096,a);
      }
      oval(x,z,0.016*size,0.047*size,i%2 ? '#765039' : '#d27f3c',0.101);
    }
    shine(-0.44,0.77); shine(0.23,0.76);
  }
  if (spec.id === 'coaster') {
    const { shape,line,oval } = pen(-0.19,0.65,base-h*0.05);
    const waterline = [[-0.45,0.13],[-0.35,0.19],[-0.29,0.11],[-0.22,0.15],[-0.16,0.12],[-0.05,0.13]];
    line(waterline,'#337e87',0.088,0.085);
    line(waterline.map(([u,v])=>[u,v-0.047]),'#86bab0',0.030,0.087);
    const body = [[-0.447,0.32],[-0.403,0.31],[-0.378,0.40],[-0.321,0.45],[-0.272,0.43],
      [-0.229,0.48],[-0.215,0.60],[-0.220,0.74],[-0.199,0.85],[-0.154,0.91],[-0.111,0.87],
      [-0.091,0.79],[-0.112,0.73],[-0.150,0.74],[-0.162,0.66],[-0.153,0.53],
      [-0.158,0.41],[-0.188,0.26],[-0.243,0.16],[-0.322,0.12],[-0.386,0.17],[-0.421,0.24]];
    shape(body,MURAL_CREAM,0.091);
    line([...body,body[0]],MURAL_INK,0.045,0.096);
    shape([[-0.393,0.27],[-0.356,0.37],[-0.286,0.38],[-0.238,0.31],[-0.275,0.21],[-0.337,0.19]],'#a1a9a1',0.099);
    for (const [u,v] of [[-0.35,0.29],[-0.317,0.26],[-0.285,0.28]])
      line([[u-0.038,v+0.066],[u,v],[u+0.02,v+0.03]],'#597981',0.026,0.102);
    shape([[-0.112,0.785],[-0.085,0.792],[-0.052,0.742],[-0.086,0.717],[-0.113,0.740]],'#e99a4e',0.103);
    line([[-0.092,0.746],[-0.058,0.740]],MURAL_INK,0.017,0.106);
    oval(-0.131,0.812,0.009,0.031,MURAL_INK,0.108);
    oval(-0.128,0.82,0.0030,0.01,MURAL_CREAM,0.111);
    line([[-0.229,0.91],[-0.216,0.978],[-0.197,0.948],[-0.182,0.994],[-0.162,0.949],[-0.145,0.969]],
      MURAL_YELLOW,0.026,0.104);
    text('QUEEN SEÑORA',0.008,0.62,0.30,0.40,palette,'mural');
    text('KAKA HEAD',0.010,0.22,0.36,0.41,[MURAL_INK,'#e9a363',MURAL_CREAM],'mural');
    shine(0.164,0.27); shine(-0.197,0.49);
  }
  if (spec.id === 'coaster') {
    const origin=0.35, span=0.31, coping = x => {
      const u = origin+x*span, station = piece.center+(run.reverse ? -u : u)*width,
        face = piece.surfaces.find(({from,to}) => station >= from && station <= to);
      return face?.top(station);
    };
    const rim = [coping(-0.25),coping(0.27)].filter(Number.isFinite),
      datum = rim.length ? Math.min(...rim)-h-0.045 : base,
      {line,oval,shine} = pen(origin,span,datum);
    const tail=[[-0.12,0.36],[-0.24,0.34],[-0.35,0.46],[-0.37,0.62],[-0.31,0.70],[-0.24,0.64],[-0.25,0.55]];
    line(tail,MURAL_INK,0.11,0.086);
    line(tail,'#a86f57',0.070,0.091);
    // Hand ends use the fitted wall height at their own stations, just under the coping.
    const reach = x => Math.min(1.14,((coping(x) ?? datum+h)-datum-0.045)/h);
    const left=reach(-0.25), right=reach(0.27);
    for (const [x,high] of [[-0.25,left],[0.27,right]]) {
      const arm=[[x,high-0.08],[x*1.08,0.76],[x*0.81,0.62],[x*0.44,0.56]];
      line(arm,MURAL_INK,0.135,0.086);
      line(arm,'#a96e59',0.088,0.092);
      oval(x,high-0.065,0.033,0.055,'#dca379',0.104);
      for (const f of [-0.020,0,0.020]) line([[x+f,high-0.077],[x+f,high-0.012]],'#dca379',0.020,0.103);
    }
    oval(-0.024,0.38,0.13,0.24,MURAL_INK,0.088);
    oval(-0.026,0.39,0.115,0.216,'#a86f57',0.093);
    oval(-0.020,0.39,0.081,0.159,'#d49a70',0.095);
    for (const [x,z] of [[-0.095,0.23],[0.044,0.19]]) {
      line([[x,z],[x-0.028,0.12],[x+0.023,0.083]],MURAL_INK,0.10,0.098);
      line([[x,z],[x-0.028,0.12],[x+0.023,0.083]],'#b17a61',0.065,0.102);
    }
    for (const x of [-0.101,0.144]) {
      oval(x,0.62,0.054,0.092,MURAL_INK,0.095);
      oval(x,0.62,0.040,0.063,'#db9876',0.099);
    }
    oval(0.021,0.635,0.135,0.182,MURAL_INK,0.099);
    oval(0.021,0.635,0.125,0.167,'#945a4d',0.101);
    for (const x of [-0.028,0.063]) oval(x,0.658,0.058,0.085,'#ebbc8c',0.107);
    oval(0.021,0.581,0.086,0.076,'#ebbc8c',0.107);
    for (const x of [-0.025,0.061]) {
      oval(x,0.661,0.011,0.026,MURAL_INK,0.111);
      oval(x+0.004,0.671,0.004,0.009,MURAL_CREAM,0.114);
    }
    line([[-0.026,0.58],[0.009,0.548],[0.053,0.553],[0.075,0.582]],'#743b45',0.020,0.115);
    oval(0.022,0.605,0.015,0.016,MURAL_INK,0.113);
    shine(-0.37,0.26); shine(0.40,0.57);
  }
  if (spec.id === 'mountains') {
    shape([[-0.46,0.55],[-0.34,0.83],[-0.26,0.71],[-0.17,0.89],[-0.09,0.76],
      [-0.025,0.64],[0.085,0.97],[0.19,0.68],[0.27,0.86],[0.38,0.67],[0.46,0.54],
      [0.38,0.16],[-0.39,0.20]],'#597d81',0.079);
    shape([[-0.26,0.72],[-0.17,0.89],[-0.106,0.786],[-0.146,0.80],[-0.18,0.752],[-0.204,0.806]],'#b8cfcb',0.088);
    shape([[0.013,0.75],[0.085,0.97],[0.164,0.76],[0.102,0.824],[0.079,0.790],[0.062,0.853]],'#d6dace',0.088);
    for (const [u,v,f] of [[-0.41,0.22,1],[-0.33,0.21,0.8],[0.37,0.2,1.1],[0.43,0.19,0.67]]) {
      shape([[u,v+0.39*f],[u-0.037*f,v],[u+0.037*f,v]],'#2c5853',0.097);
      shape([[u-0.004,v],[u-0.004,v-0.04],[u+0.004,v-0.04],[u+0.004,v]],'#5d6450',0.099);
    }
    text('REMEMBER THE SMELL',0.012,0.45,0.23,0.79,palette,'mural');
    text('OF THE MOUNTAINS?',0.008,0.185,0.24,0.78,palette,'mural');
  }
}
