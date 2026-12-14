'use strict';

// Fit public canal trips around the emergency route and the amusement ride envelopes.
function fitSiteCanalLife(plan, features, winter) {
  const docks = (features.docks ?? []).filter(dock => dock?.float), routes = [], ramps = [];
  if (!docks.length || !plan.surface.proposed?.length) return { routes, ramps };
  const publicWater = siteDistrictIndex(plan.surface.proposed.map(siteDistrictRegion).filter(Boolean)),
    wet = ([x,z]) => publicWater({minX:x,maxX:x,minZ:z,maxZ:z}).some(({planes}) =>
      planes.every(plane=>drawingDistance([x,0,z],plane)<=0.001)),
    berth = plan.moduleBerth, shipping = berth && [siteLine(berth.point,berth.heading)(-MODULE_FLOAT.length/2),
      siteLine(berth.point,berth.heading)(MODULE_FLOAT.length/2),berth.launch],
    privateWater = [plan.boatBay?.clearance, ...docks.map(dock=>dock.float.footprint)],
    rescueLane = siteFirehallResponseClearance(plan,features,winter),
    clear = p => wet(p) && !privateWater.some(outline=>outline?.length && siteInsideOutline(p,outline)) &&
      !(shipping && (canalWalkDistance(p,shipping.slice(0,2)).distance<MODULE_FLOAT.width/2+0.5 ||
        canalWalkDistance(p,[berth.point,berth.launch]).distance<MODULE_FLOAT.width/2+0.5)) &&
      !(features.swings ?? []).some(boat => boat && Math.hypot(...sub(p,boat.at(0,(boat.to+boat.from)/2))) < 12) &&
      !(features.bumpers ?? []).some(ride => ride?.launch.some(([x,z]) => Math.hypot(p[0]-x,p[1]-z)<5.0));
  for (const [i,dock] of docks.slice(0,3).entries()) {
    const { tangent, from, at, water, float } = dock, [x,z] = float.center,
      centreStation = (x-dock.landing[0])*Math.cos(tangent)+(z-dock.landing[1])*Math.sin(tangent),
      level = water + (winter ? 0.024 : 0.04), fleet = float.fleet[winter ? 'winter' : 'summer'];
    if (winter) {
      const edge = from+0.81+float.width/2, head = centreStation+float.length/2, tail = centreStation-float.length/2,
        candidates = [
          [at(head-0.17,edge-float.width/2),at(head+1.55,edge-float.width/2)],
          [at(tail+0.17,edge-float.width/2),at(tail-1.55,edge-float.width/2)],
          ...[head-0.62,tail+0.62,centreStation].map(along=>[at(along,edge-0.18),at(along,edge+1.55)])
        ];
      for (const [a,b] of candidates) {
        const axis = Math.atan2(b[1]-a[1],b[0]-a[0]), half = Math.hypot(...sub(b,a))/2,
          centre = drawingMix(a,b,0.5), bounds = siteFootprintAt(centre,1.02,half*2,axis),
          banksClear = [-0.50,0,0.50].every(offset =>
            clear(siteLine(b,axis,offset)(0)) && wet(siteLine(centre,axis,offset)(0))),
          equipmentClear = !fleet.some(item => {
            const region = siteDistrictRegion(item.footprint);
            return trimDrawingFace(bounds.map(([x,z])=>[x,0,z]),region.planes).length>=3;
          });
        if (!banksClear || !equipmentClear) continue;
        ramps.push({ a,b,axis,top:water+0.35,bottom:water+0.012 });
        break;
      }
    }

    let points;
    // Check the full boat envelope as it travels. Try a long circuit before a narrower basin.
    fit: for (const [half,width] of [[21,2.8],[15,2.25],[10,2.0],[6.5,1.65]]) {
      for (const across of [5.25,7.35,9.7,12.5,15.8]) for (const station of [0,-9,9,-16,16,-23,23]) {
        const count = 96, samples = Array.from({length:count+1},(_,j)=>{
          const t = j*TAU/count, [x,z] = at(station+half*Math.cos(t),from+across+width*Math.sin(t));
          return [x,level,z];
        });
        if (!samples.every(([u,,v],j) => {
          const next = samples[(j+1)%count], before = samples[(j+count-1)%count],
            angle = Math.atan2(next[2]-before[2],next[0]-before[0]),
            corners = siteFootprintAt([u,v],1.65,3.85,angle);
          return clear([u,v]) && corners.every(clear) &&
            !rescueLane(siteFootprintAt([u,v],2.45,4.8,angle)) &&
            !routes.some(route=>route.points.some(([x,,z])=>Math.hypot(u-x,v-z)<2.1));
        })) continue;
        points = samples;
        break fit;
      }
    }
    if (!points) continue;
    const lengths = [0];
    for (let j=1;j<points.length;j++) lengths.push(lengths.at(-1)+Math.hypot(...sub(points[j],points[j-1])));
    const action = winter ? i === 0 ? ['iceWalk','skates','skis'] : ['iceBike','sled','snowmobile'] :
      fleet.slice(0,3).map(item=>item.kind);
    for (const [j,kind] of action.entries()) {
      const style = fleet.find(item=>item.kind===kind) ??
        SITE_DOCK_FLEETS[winter?'winter':'summer'].find(item=>item.kind===kind),
        duration = lengths.at(-1)/(winter ? i === 0 ? 1.75 : 3.55 : 2.05);
      routes.push({ id:'canal-'+i+'-'+j, kind, points, lengths, duration, offset:j/action.length, style });
    }
  }
  return { routes, ramps };
}

function siteCanalLifePose(route, time) {
  const { points, lengths, duration, offset } = route, distance = mod(time/duration+offset,1)*lengths.at(-1),
    i = Math.max(1,lengths.findIndex(length=>length>distance)), a = points[i-1], b = points[i],
    p = drawingMix(a,b,(distance-lengths[i-1])/(lengths[i]-lengths[i-1])),
    point = (j) => points[mod(j,points.length-1)], direction = sub(point(i+1),point(i-2));
  return { p, angle:Math.atan2(direction[2],direction[0]) };
}

function drawSiteIceAccess(mesh, ramps) {
  for (const {a,b,axis,top,bottom} of ramps) {
    const edge = (p,side,y) => {
      const [x,z] = siteLine(p,axis,side*0.51)(0);
      return [x,y,z];
    };
    mesh.mark('Site_Public_Canal_Ice_Access','Seasonal gangway from the low public float to the proposed canal ice');
    mesh.quad(edge(a,-1,top),edge(a,1,top),edge(b,1,bottom),edge(b,-1,bottom),rgb('#a49271'));
    for (const side of [-1,1]) drawAssemblyMember(mesh,edge(a,side,top-0.043),edge(b,side,bottom-0.043),0.075,rgb('#92a49e'));
  }
}

function drawSiteCanalLife(mesh, routes, time, nativeMotion = false) {
  const timber = rgb('#bda174'), steel = rgb('#5a716e');
  for (const [i, route] of routes.entries()) {
    const { p:[x,y,z], angle } = siteCanalLifePose(route,time), { kind,style } = route,
      at = (u,v,h) => [x+u*Math.cos(angle)-v*Math.sin(angle),y+h,z+u*Math.sin(angle)+v*Math.cos(angle)],
      winter = ['iceWalk','skates','skis','sled','iceBike','snowmobile'].includes(kind);
    const mark = () => {
      mesh.mark('Site_Canal_Public_Travel',kind+' on the fitted public canal reach');
      if (nativeMotion) mesh.groups.at(-1).nativeMotion = route.id;
    };
    const rider = (atSeat,style,facing = 1) => {
      if (nativeMotion) describeStudioPassenger(mesh,route.id,atSeat,style,facing);
      else drawExposurePerson(mesh,route.id,atSeat(0,0,0.35),figure =>
        drawDistrictSeatedPerson(figure,atSeat,style,facing));
    };
    mark();
    if (!winter) {
      drawSiteSmallBoat(mesh,[x,z],y,angle,style.length,rgb(style.color),timber,0,kind,nativeMotion);
      const seat = kind === 'electric' ? -0.55 : 0.02;
      rider((u,v,h)=>at(seat+u,v,h+(kind==='electric'?0.42:0.24)),i+5,kind==='rowboat'?-1:1);
      if (kind==='rowboat' || kind==='kayak' || kind==='canoe') {
        const sweep = nativeMotion ? 0.12 : Math.sin(time*2.8+i)*0.48;
        drawAssemblyMember(mesh,at(seat+sweep,-0.76,0.21),at(seat+0.22,0.62,0.72),0.031,timber);
        drawAssemblyMember(mesh,at(seat+sweep,-0.91,0.14),at(seat+sweep,-0.60,0.29),0.09,timber);
      }
    } else if (style) {
      drawSiteIceEquipment(mesh,{ ...style, point:[x,z],y,angle },timber,steel);
      const seat = kind === 'iceBike' ? [-0.27,0.97] : kind === 'snowmobile' ? [-0.57,0.69] : [-0.17,0.30];
      rider((u,v,h)=>at(seat[0]+u,v,seat[1]+h),i+6);
    } else {
      const glide = nativeMotion ? 0.12 : Math.sin(time*(kind==='iceWalk'?6.85:2.8)+i),
        balance = kind==='iceWalk' ? 0 : 0.04*glide;
      if (nativeMotion) describeStudioPassenger(mesh,route.id,(u,v,h)=>at(u,v,h+0.035),i+17,1,
        kind === 'iceWalk' ? 'walk' : 'glide');
      else drawExposurePerson(mesh,route.id,[x,y,z],figure => {
        const opts = {cloth:['#a06553','#556c86','#826347'][i%3],
          travel:kind === 'iceWalk' && !nativeMotion ? time*route.lengths.at(-1)/route.duration : undefined};
        lowPolyPerson(figure,x,y+0.03,z,angle,visitorAppearance(i+79,opts,kind !== 'iceWalk'));
      });
      if (kind !== 'iceWalk') for (const side of [-1,1]) {
        const tips = kind==='skis' ? [-0.79,0.80] : [-0.14,0.23], along = balance*side*4,
          lead = tips.map(v=>at(v+along,side*0.123,0.041));
        drawAssemblyMember(mesh,...lead,kind === 'skis' ? 0.075 : 0.024,steel,0.033);
        if (kind === 'skis') drawAssemblyMember(mesh,at(-0.60+glide*side*0.21,side*0.32,0.02),
          at(0.19+glide*side*0.16,side*0.31,0.98),0.027,timber);
      }
    }
  }
}

// The Studio viewer fits its shared, textured avatars to these seat frames.
function describeStudioPassenger(mesh, binding, at, style, facing = 1, pose = 'seat') {
  const origin = at(0,0,0), forward = unit(sub(at(facing,0,0),origin)), up = unit(sub(at(0,0,1),origin));
  (mesh.nativePeople ??= []).push({ binding, pose, style, frame:[...origin,...forward,...up],
    appearance:visitorAppearance(style+62,{},pose === 'seat') });
}

// Seat-relative joints are shared by the boats and amusement rides.
function drawDistrictSeatedPerson(mesh, at, style, facing = 1, appearance = visitorAppearance(style+62,{},true)) {
  const s = appearance.seatScale, frame = (u,h,v) => at(u*s*facing,v*s*facing,h*s),
    coats = ['#aa6749','#658987','#6d6d87','#797246','#ba915c','#995f6d'],
    coat = rgb(appearance.cloth ?? coats[style%coats.length]), skin = rgb(appearance.skin),
    trousers = rgb('#414d50'), shoes = rgb('#363939');
  figureShell(mesh,frame,[[-0.01,0.06,0,0.225,0.30],[0,0.36,0,0.23,0.39],[-0.016,0.45,0,0.16,0.335]],coat);
  figureLimb(mesh,frame,[-0.008,0.40,0],[0.01,0.52,0],0.11,0.092,skin);
  figureHead(mesh,frame,[0.01,0.58,0],0.219,appearance);
  for (const side of [-1,1]) {
    const knee = [0.245,0.061,side*0.107], ankle = [0.267,-0.17,side*0.109],
      elbow = [0.097,0.23,side*0.22], hand = [0.22,0.19,side*0.183];
    figureLimb(mesh,frame,[0,0.087,side*0.09],knee,0.132,0.106,trousers);
    figureLimb(mesh,frame,knee,ankle,0.106,0.077,trousers);
    figureLimb(mesh,frame,ankle,[0.365,-0.185,ankle[2]],0.069,0.062,shoes);
    figureLimb(mesh,frame,[0,0.38,side*0.187],elbow,0.100,0.085,coat);
    figureLimb(mesh,frame,elbow,hand,0.080,0.058,coat);
    figureLimb(mesh,frame,hand,[0.274,0.178,hand[2]],0.059,0.049,skin);
  }
}

function districtCanalTravel(motion, count) {
  return motion.canal.slice(0,Math.floor(count/4));
}

function drawDistrictRidePassengers(mesh, motion, plan, limit, nativeMotion = false) {
  if (limit < 1) return 0;
  const { features, terrain, phase:time, crane } = motion;
  let used = 0;
  const seats = (binding, frames) => {
    if (!frames.length || used >= limit) return;
    if (!nativeMotion) mesh.mark('Site_Attraction_Passengers','Passengers seated in the actual moving carriage');
    for (const [i,[at,style,facing]] of frames.entries()) {
      if (used >= limit) break;
      if (nativeMotion) describeStudioPassenger(mesh,binding,at,style,facing);
      else drawExposurePerson(mesh,'ride-'+binding+'-'+i,at(0,0,0.35),figure =>
        drawDistrictSeatedPerson(figure,at,style,facing));
      used++;
    }
  };
  const wheel = features.wheel;
  if (wheel) {
    const { spokes, angle } = siteWheelPose(time);
    for (const i of [0,9]) {
      const t = angle+TAU*i/spokes-Math.PI/2, r = nativeMotion ? STUDIO_WHEEL_CABIN_RADIUS : SITE_WHEEL_RADIUS-1.7,
        [x,z] = wheel.at(r*Math.cos(t),wheel.center),
        y = Math.max(wheel.water+0.022,wheel.y+r*Math.sin(t)-(nativeMotion ? STUDIO_WHEEL_CABIN_DROP : 2.25)),
        frame = side => [(u,v,h)=> {
          const yaw = wheel.tangent, along = nativeMotion ? side*(0.62-u) : u+side*0.42, across = v+0.13;
          return [x+along*Math.cos(yaw)-across*Math.sin(yaw),y+(nativeMotion ? 0.83 : 0.72)+h,z+along*Math.sin(yaw)+across*Math.cos(yaw)];
        },i+side+1];
      seats('wheel-cabin-'+i,[-1,1].map(frame));
    }
  }
  for (const [index,coaster] of (features.coasters ?? []).filter(Boolean).entries()) {
    const train = siteCoasterTrainPose(coaster,time);
    for (const i of new Set([0,Math.floor(coaster.cars/2)])) {
      const {p,forward,side,up} = train.car(i);
      seats('coaster-'+index+'-'+i,[-1,1].map(row=>[
        (u,v,h)=>p.map((x,j)=>x+forward[j]*(u-0.21)+side[j]*(v+row*0.245)+up[j]*(h+0.66)),i*2+row+1]));
    }
  }
  for (const [index,boat] of (features.swings ?? []).filter(Boolean).entries()) {
    const pose = siteSwingBoatPose(boat,terrain,time);
    seats('boat-'+index,[-1.45,-0.35,0.79,1.79].map((along,i)=>[
      (u,v,h)=>pose.point(along+u,v+(i%2===0?-0.41:0.41),0.82+h),i+3,i<2?1:-1]));
  }
  if (!crane?.boarding || crane.runway !== 'elevated' || !craneRideStage(state.craneStage)) return used;
  const exchange = motion.exchange?.frame;
  const angle = nativeMotion ? crane.boarding.angle :
    exchange?.poses.gantry[3] ?? state.craneBearing*Math.PI/180+craneAnimation.angle,
    boarding = nativeMotion ? 1 : exchange?.carBoarding ?? craneAnimation.boarding,
    cars = craneCaterpillarPose(crane,angle,boarding), [x,z] = plan.position;
  for (const index of [0,crane.boarding.cars ?? 5]) {
    const car = cars[index];
    if (!car) continue;
    const {angle:yaw,shift,lift,pitch,roll} = car, bearing = yaw+plan.angle,
      at = (u,v,h) => {
        const height = h+0.70, along = u+0.22,
          tangent = along*Math.cos(pitch)-height*Math.sin(pitch),
          tilted = height*Math.cos(pitch)+along*Math.sin(pitch),
          radial = crane.tower+shift+v*Math.cos(roll)-tilted*Math.sin(roll);
        return [x+radial*Math.cos(bearing)-tangent*Math.sin(bearing),
          plan.foundation+crane.groundRail+lift+v*Math.sin(roll)+tilted*Math.cos(roll),
          z+radial*Math.sin(bearing)+tangent*Math.cos(bearing)];
      };
    // Both pairs share the same carriage animation binding in the Studio bake.
    seats(nativeMotion ? 'gantry' : 'gantry-'+index,
      [[(u,v,h)=>at(u,v-0.39,h),index+2],[(u,v,h)=>at(u,v+0.39,h),index+4]]);
  }
  return used;
}
