'use strict';

function visitorLiftBanks(graph) {
  return new Map(graph.liftNodes.filter(stops => stops.length).map(stops => {
    const { q, base } = stops[0].lift;
    return [q.block,{ id:q.block, y:base, queue:[], trip:null, door:null, open:0, reserved:false }];
  }));
}

function requestVisitorLift(sim, agent, from, to) {
  const bank = sim.lifts.get(from.q.block);
  if (!bank || agent.lift) return;
  const position = bank.queue.filter(request=>request.from.name===from.name).length,
    side = (position%3-1)*.58, back = .39+.55*Math.floor(position/3),
    c = Math.cos(from.yaw), s = Math.sin(from.yaw), [x,y,z] = from.landing;
  const request = { agent, from, to, waitAt:[x+c*back-s*side,y,z+s*back+c*side], walkTo:null };
  agent.lift = request;
  bank.queue.push(request);
}

function visitorLiftPlan(bank, request) {
  const {agent,from,to} = request, doorTime = .46, speed = 2.7,
    travel = (a,b) => Math.abs(a-b) < .005 ? 0 : Math.max(.82,Math.abs(a-b)/speed),
    walk = (start,end) => Math.hypot(...sub(end,start))/agent.speed,
    start = [...agent.p];
  // Use the fitted landing and the centre of the actual door for each boarding leg.
  const stages = [
    { seconds:travel(bank.y,from.base), cab:[bank.y,from.base] },
    { seconds:doorTime, door:from, opening:[0,1] },
    { seconds:walk(start,from.landing), door:from, opening:[1,1], walk:[start,from.landing] },
    { seconds:walk(from.landing,from.seat), door:from, opening:[1,1], walk:[from.landing,from.seat] },
    { seconds:doorTime, door:from, opening:[1,0] },
    { seconds:travel(from.base,to.base), cab:[from.base,to.base], riding:true },
    { seconds:doorTime, door:to, opening:[0,1] },
    { seconds:walk(to.seat,to.landing), door:to, opening:[1,1], walk:[to.seat,to.landing] },
    { seconds:doorTime, door:to, opening:[1,0] }
  ].filter(stage=>stage.seconds > 1e-6);
  return {request,stages,index:0,time:0};
}

function visitorLiftPose(bank, ahead = 0) {
  const stage = bank.trip?.stages[bank.trip.index];
  if (!stage) return {y:bank.y, door:bank.door, open:bank.open};
  const u = clamp((bank.trip.time+ahead)/stage.seconds,0,1), t = u*u*(3-2*u),
    mix = pair => pair[0]+(pair[1]-pair[0])*t;
  return {y:stage.cab ? mix(stage.cab) : bank.y, door:stage.door ?? null,
    open:stage.opening ? mix(stage.opening) : 0, riding:stage.riding};
}

function moveLiftVisitor(request, target, distance = Infinity) {
  const a = request.agent, [x,y,z] = sub(target,a.p), length = Math.hypot(x,y,z),
    u = length <= distance ? 1 : distance/length;
  if (Math.hypot(x,z) > .001) a.angle = Math.atan2(z,x);
  a.travel = (a.travel ?? 0)+u*Math.hypot(x,z);
  a.p = drawingMix(a.p,target,u);
  request.walkTo = u < 1 ? target : null;
}

function advanceVisitorLift(bank, dt) {
  if (!bank.trip && !bank.reserved && bank.queue.length) bank.trip = visitorLiftPlan(bank,bank.queue.shift());
  for (const request of bank.queue) moveLiftVisitor(request,request.waitAt,request.agent.speed*dt);
  let remaining = dt;
  while (bank.trip && remaining > 1e-7) {
    const trip = bank.trip, stage = trip.stages[trip.index], step = Math.min(remaining,stage.seconds-trip.time),
      {request} = trip, {agent,from} = request;
    trip.time += step;
    remaining -= step;
    const {y,door,open,riding} = visitorLiftPose(bank);
    Object.assign(bank,{y,door,open});
    request.walkTo = null;
    if (stage.walk) {
      const p = drawingMix(...stage.walk,Math.min(1,trip.time/stage.seconds));
      moveLiftVisitor(request,p);
      if (trip.time < stage.seconds) request.walkTo = stage.walk[1];
    } else if (riding) agent.p = [from.seat[0],y,from.seat[2]];
    if (trip.time+1e-7 < stage.seconds) break;
    trip.time = 0;
    trip.index++;
    if (trip.index < trip.stages.length) continue;
    agent.p = [...request.to.landing];
    agent.lift = null;
    agent.step++;
    bank.trip = bank.door = null;
    bank.open = 0;
  }
}
