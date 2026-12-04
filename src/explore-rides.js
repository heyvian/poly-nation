'use strict';

// Boarding points belong to the generated access geometry. The passenger eye follows the
// same carriage pose as the visible seat for the entire circuit.
function exploreRides(scene, graph, toWorld) {
  const { placed, motion } = scene, rides = [], features = motion?.features,
    point = ([x,z], y) => [x,y,z], heading = angle => [Math.cos(angle),0,Math.sin(angle)],
    worldDirection = vector => sub(toWorld(vector), toWorld([0,0,0])),
    distance = (p, q) => Math.hypot(p[0]-q[0], p[2]-q[2]),
    approachEnd = ({ levels, at }) => {
      const [s,y] = levels.at(-1);
      return point(at(s),y);
    };
  const swing = graph.nodes.find(node => node.kind === 'swing' && graph.reachable.has(node.id));
  if (swing) {
    const ride = placed.feature.ride, anchor = toWorld(swing.p);
    rides.push({ id: 'tower-swing', name: 'Tower swings', anchor, range: 2.6,
      docked: () => ['Boarding','Unloading'].includes(renderedSwingPose(ride).phase),
      seat: () => {
        const pose = renderedSwingPose(ride);
        let nearest = Infinity, index = 0;
        for (let i = 0; i < pose.gondolas * 2; i += 2) {
          const gap = distance(swing.p, swingRiderFrame(pose, i).point(0));
          if (gap < nearest) [nearest,index] = [gap,i];
        }
        return index;
      },
      eye(index) {
        const rider = swingRiderFrame(renderedSwingPose(ride), index);
        return { point: toWorld(rider.point(SWING_RIDER_EYE)),
          forward: worldDirection(rider.forward), up: worldDirection(rider.up) };
      },
      companionSeats(index) {
        return swingCompanionSeats(renderedSwingPose(ride), index);
      },
      drawCompanions(mesh,index) {
        const pose = renderedSwingPose(ride), [left,ahead] = swingCompanionSeats(pose,index),
          blonde = swingRiderFrame(pose,ahead).at;
        drawSwingCompanion(mesh,swingRiderFrame(pose,left).at,false);
        drawSwingCompanion(mesh,blonde,true);
        for (const [lock,shape] of SWING_BLONDE_LOCKS.entries())
          drawSwingHairLock(mesh,blonde,shape,swingHairBend(lock,pose.wind,liveSwingClock));
      } });
  }
  const station = scene.district && placed.sitePlan.gantryBoarding, crane = placed.crane;
  const cycle = scene.mesh.craneExchange;
  if (station && crane?.boarding && craneRideStage(state.craneStage)) {
    // Stop on the outer platform near the side-loading cabins, clear of the arriving stair.
    const landings = [-1,1].map(side => point(station.at(side*7.0, station.platformInside+0.60), station.deck));
    for (const [side, anchor] of landings.entries()) {
      const carIndex = side * (crane.boarding.cars ?? 5);
      rides.push({ id: 'gantry-' + side, name: 'Gantry ride', anchor, range: 2.7,
        docked: () => cycle ? cycle.frame?.boarding : craneAnimation.dwell > 0 && craneAnimation.boarding > 0.8,
        unloading: () => cycle?.frame?.unload, seat: () => carIndex,
        eye(index) {
          const position = cycle?.frame?.poses.gantry[3] ?? (state.craneBearing * Math.PI / 180) + craneAnimation.angle,
            { angle, shift, lift } = craneCaterpillarPose(crane, position, cycle?.frame?.carBoarding ?? craneAnimation.boarding)[index],
            r = crane.tower+shift;
          return { point: toWorld([r*Math.cos(angle),crane.groundRail+lift+1.38,r*Math.sin(angle)]),
            forward: worldDirection(heading(angle+Math.PI/2)) };
        } });
    }
  }
  const wheel = features?.wheel;
  if (wheel) {
    const anchor = point(wheel.at(0,wheel.center-2.53),wheel.water+0.47);
    rides.push({ id: 'river-wheel', name: 'Ferris wheel', anchor, range: 2.3,
      docked: () => siteWheelPose(motion.phase).docked,
      seat: () => {
        const { spokes, angle } = siteWheelPose(motion.phase);
        return mod(-Math.round(angle*spokes/TAU),spokes);
      },
      eye(index) {
        const { spokes,angle } = siteWheelPose(motion.phase), a = angle+index*TAU/spokes-Math.PI/2,
          r = SITE_WHEEL_RADIUS-1.7, y = Math.max(wheel.water+0.022,wheel.y+r*Math.sin(a)-2.25);
        return { point: point(wheel.at(r*Math.cos(a),wheel.center),y+1.66), forward: heading(wheel.normal) };
      } });
  }
  for (const [index, coaster] of (features?.coasters ?? []).entries()) if (coaster) {
    const [,y] = coaster.approach.levels.at(-1), anchor = point(coaster.station,y);
    rides.push({ id: 'coaster-' + index, name: 'Roller coaster', anchor, range: 3.4,
      docked: () => siteCoasterTrainPose(coaster,motion.phase).docked,
      seat: () => Math.floor((coaster.cars-1)/2),
      eye(car) {
        const { p, forward, up } = siteCoasterTrainPose(coaster,motion.phase).car(car);
        return { point: p.map((value,i) => value+up[i]*1.45), forward, up };
      } });
  }
  for (const [index, boat] of (features?.swings ?? []).entries()) if (boat) {
    const anchor = point(boat.landing,boat.water+0.64), terrain = motion.terrain ?? placed.sitePlan.terrain;
    rides.push({ id: 'ocean-motion-' + index, name: 'Ocean Motion', anchor, range: 2.5,
      docked: () => siteSwingBoatPose(boat,terrain,motion.phase).docked,
      seat: () => 0,
      eye() {
        const pose = siteSwingBoatPose(boat,terrain,motion.phase);
        return { point: pose.point(0.53,0,1.65), forward: heading(boat.tangent) };
      } });
  }
  for (const [index, boat] of (features?.bumpers ?? []).entries()) if (boat) {
    const anchor = approachEnd(boat.approach), cars = () => siteBumperFleet(boat, motion.phase);
    const seat = () => cars().reduce((best, car, i, fleet) =>
      best < 0 || distance(point([car.x, car.z],0),anchor) <
        distance(point([fleet[best].x,fleet[best].z],0),anchor) ? i : best,-1);
    const near = car => car && distance(point([car.x, car.z],0),anchor) <= 3.3;
    rides.push({ id: 'hovercraft-' + index, name: 'Bumper hovercraft', anchor, range: 2.4,
      docked: index => near(cars()[index ?? seat()]), seat,
      eye(index) {
        const car = cars()[index];
        return { point: [car.x,boat.water+1.48,car.z], forward: heading(car.angle) };
      } });
  }
  for (const node of graph.nodes.filter(node => node.slidePath && graph.reachable.has(node.id))) {
    const path = node.slidePath.map(toWorld), lengths = [0];
    for (let i = 1; i < path.length; i++) lengths.push(lengths.at(-1)+Math.hypot(...sub(path[i],path[i-1])));
    const duration = lengths.at(-1)/6.2;
    rides.push({ id: 'slide-' + node.id, name: 'Waterslide', anchor: path[0], range: 2.4,
      docked: () => true, seat: () => 0, duration, exit: path.at(-1),
      eye(_, elapsed) {
        const distance = Math.min(lengths.at(-1)-1e-4,elapsed*6.2),
          i = Math.max(1,lengths.findIndex(length => length > distance)),
          t = (distance-lengths[i-1])/Math.max(0.0001,lengths[i]-lengths[i-1]),
          ahead = Math.min(path.length-1,i+2), p = drawingMix(path[i-1],path[i],t);
        return { point: [p[0],p[1]+0.63,p[2]], forward: unit(sub(path[ahead],path[i-1])) };
      } });
  }
  return rides;
}
