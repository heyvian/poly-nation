'use strict';

function siteCargoFlight(model, plan, attractions, registration) {
  const span = Math.max(model.R + MODULE.depth, model.crane?.extent ?? 0), radius = [span + 12, span + 38],
    parcel = registration ? westVillageParcel(registration) : null,
    center = parcel ? siteCargoParcelCenter(parcel) : plan.position,
    bearing = registration ? Math.atan2(-registration.b,-registration.a) : 0,
    roll = random((model.seed ^ 0x7a3299d1) >>> 0),
    waves = terms => terms.map(([rate,amount])=>({ rate,amount,phase:roll()*TAU })),
    width = waves([[1,0.08],[2,0.12],[4,0.075],[7,0.035]]),
    course = waves([[2,0.14],[5,0.075]]),
    level = waves([[1,1.35],[2,0.8],[5,0.45]]),
    reach = Math.max(...radius) * (1 + width.reduce((sum,wave)=>sum+wave.amount,0)),
    terrainTop = siteTerrainMaximum(plan.terrain,center,reach+40),
    towerTop = plan.foundation + Math.max(model.roofPlan.y, model.feature.ride?.height ?? 0, model.crane?.head ?? 0),
    gantryTop = (plan.runway?.head ?? plan.foundation) + (model.crane?.depth ?? 0),
    wheelTop = attractions.wheel ? attractions.wheel.y + SITE_WHEEL_RADIUS + 2 : -Infinity,
    coasterTop = Math.max(-Infinity, ...attractions.coasters.flatMap(ride => ride?.track.map(([,y]) => y + 2) ?? []));
  const cargoLevel = Math.max(terrainTop,towerTop,gantryTop,wheelTop,coasterTop)+6+
    level.reduce((sum,wave)=>sum+wave.amount,0);
  // The variation seed fits three distinct circuits into a continuous course around Parcel 4.
  return { center,bearing,radius,width,course,level,cargoLevel,duration:252 };
}

function siteCargoParcelCenter(parcel) {
  let x = 0, z = 0, area = 0;
  for (const [i,[a,b]] of parcel.entries()) {
    const [c,d] = parcel[(i+1)%parcel.length], cross = a*d-b*c;
    x += (a+c)*cross;
    z += (b+d)*cross;
    area += cross;
  }
  return [x/(3*area),z/(3*area)];
}

function siteCargoFlightPose({ center,bearing,radius:[rx,rz],width,course,level,cargoLevel,duration }, time) {
  const phase = TAU * mod(time,duration) / duration;
  function sample(terms) {
    let value = 0, slope = 0;
    for (const { rate,amount,phase:offset } of terms) {
      const angle = rate*phase+offset;
      value += amount*Math.sin(angle);
      slope += rate*amount*Math.cos(angle);
    }
    return [value,slope];
  }
  const [drift,driftRate] = sample(width), [turn,turnRate] = sample(course), [rise] = sample(level),
    angle = 1.14 + 3*phase + turn, radiusScale = 1+drift, turnSpeed = (3+turnRate)*radiusScale,
    x = Math.cos(angle), z = Math.sin(angle);
  return { position:siteLine(center,bearing,rz*radiusScale*z)(rx*radiusScale*x),
    heading:bearing+Math.atan2(rz*(driftRate*z+turnSpeed*x),rx*(driftRate*x-turnSpeed*z)),
    cargo:cargoLevel+rise };
}

function drawSiteCargoBlimpBody(mesh, position, heading, y, time, nativeMotion = false) {
  const teal = rgb('#427e78'), dark = rgb('#435b59'), warm = rgb('#d9af73'), glass = rgb('#84a4af'),
    canvas = rgb('#e2ddcf'),
    at = (u, v, h) => { const [x,z] = siteLine(position, heading, v)(u); return [x, y + h, z]; },
    box = (u,v,h,w,high,d,color) => siteRideBox(mesh, siteLine(position, heading, v)(u), y+h, w, high, d, heading, color),
    member = (a,b,w,color) => drawAssemblyMember(mesh,at(...a),at(...b),w,color),
    profile = [[-34,0.12],[-31,1.65],[-26,3.9],[-19,6.7],[-10,8.9],[0,9.8],[10,9.6],[19,8.5],[26,6.6],[31,4.0],[34,1.5],[35,0.12]],
    rings = profile.map(([u,r]) => Array.from({length:16}, (_,i) => at(u,r*Math.cos(i*TAU/16),r*0.88*Math.sin(i*TAU/16)))),
    normals = rings.map((ring,i) => ring.map((_,j) => unit(cross(
      sub(rings[Math.min(i+1,rings.length-1)][j],rings[Math.max(0,i-1)][j]),
      sub(ring[(j+1)%16],ring[(j+15)%16])
    ))));
  mesh.mark('Site_Cargo_Blimp_Envelope', 'Cargo blimp envelope and painted Poly Nation band');
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < 16; j++) {
    const k = (j+1)%16, band = (j >= 8 && j < 10 || j >= 14) && i > 2 && i < 10,
      paint = band ? teal : canvas;
    for (const [ring,station] of [[i-1,j],[i,j],[i,k],[i-1,j],[i,k],[i-1,k]])
      mesh.solid.push(...rings[ring][station],...normals[ring][station],...paint,1);
  }
  // Tail surfaces, a glazed gondola and twin steering propellers make the silhouette read at parcel scale.
  mesh.mark('Site_Cargo_Blimp_Fittings', 'Tail stabilizers, gondola and steering drives');
  for (const side of [-1,1]) {
    for (const vertical of [false,true]) {
      const p = (u,h,d) => vertical ? at(u,d,h*side) : at(u,h*side,d),
        a=p(-16,4,-0.32), b=p(-29,9.8,-0.32), c=p(-34,9.0,-0.32), d=p(-30,1.3,-0.32),
        e=p(-16,4,0.32), f=p(-29,9.8,0.32), g=p(-34,9.0,0.32), h=p(-30,1.3,0.32);
      mesh.quad(a,b,c,d,teal); mesh.quad(h,g,f,e,teal);
      mesh.quad(b,f,g,c,warm); mesh.quad(a,e,f,b,teal); mesh.quad(c,g,h,d,teal);
    }
    member([1,side*3.2,-7.25],[-2.8,side*7.2,-8.9],0.54,dark);
    box(-3,side*7.2,-9.55,1.65,1.28,4.2,teal);
    markSiteMotionPart(mesh,'Site_Cargo_Blimp_Propeller',`blimp-propeller-${side}`,nativeMotion);
    for (let blade=0; blade<3; blade++) {
      const phi=blade*TAU/3+time*16, v=side*7.2, h=-8.92;
      member([-5.2,v,h],[-5.2,v+Math.cos(phi)*1.55,h+Math.sin(phi)*1.55],0.14,dark);
    }
    if (nativeMotion) mesh.mark('Site_Cargo_Blimp_Fittings');
  }
  box(12,0,-10.45,3.5,2.27,7.4,teal);
  box(13.6,0,-9.62,3.58,0.8,4.5,glass);
  box(15.7,0,-9.62,3.43,0.80,0.73,glass);
  member([10,0,-8.5],[10,0,-7.2],0.54,dark);
  member([15,0,-8.5],[15,0,-6.9],0.54,dark);
}

function drawSiteCargoBlimp(mesh, flight, time, nativeMotion = false) {
  const { position, heading, cargo } = siteCargoFlightPose(flight, time), y = cargo + 22.8,
    teal = rgb('#427e78'), dark = rgb('#435b59'), warm = rgb('#d9af73'),
    at = (u, v, h) => { const [x,z] = siteLine(position, heading, v)(u); return [x, y + h, z]; },
    member = (a,b,w,color) => drawAssemblyMember(mesh,at(...a),at(...b),w,color);
  drawSiteCargoBlimpBody(mesh,position,heading,y,time,nativeMotion);
  mesh.mark('Site_Cargo_Blimp_Sling', 'Spreader frame and four cassette pickup lines');
  const { pickupOffset, pinHeight } = craneCassetteRig(), below = cargo + pinHeight - y;
  for (const u of [-pickupOffset,pickupOffset]) {
    member([u,0,-8.1],[u,0,-14.6],0.095,dark);
    member([u,-2.3,-14.6],[u,2.3,-14.6],0.23,warm);
    for (const side of [-1,1])
      member([u,side*2.25,-14.6],[u,side*(MODULE.width/2-0.05),below],0.075,dark);
  }
  member([-pickupOffset,0,-14.6],[pickupOffset,0,-14.6],0.22,warm);
  drawModuleDeliveryCassette(mesh, heading, [position[0],cargo,position[1]], teal, 'Site_Cargo_Blimp_Module');
}
