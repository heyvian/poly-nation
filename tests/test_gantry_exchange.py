"""Exercise two laps and the barge/crib/dock handoffs on the published layout."""
import os
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1], published_defaults=True) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--disable-webgl'],
    )
    page = browser.new_page()
    page.add_init_script('window.polyNationSceneBake = true')
    page.goto(url)
    page.evaluate('restoreProjectInputs(structuredClone(POLY_NATION_DEFAULT_PROJECT))')
    result = page.evaluate('''() => {
      const m = siteWorkspace.designModel(model), exchange = craneExchangePlan(m,'idle');
      if (!exchange) throw Error('The published site did not fit an exchange');
      const cycle = craneCycleTimetable(exchange,m.crane,m),
        point = (a,b) => Math.hypot(...a.slice(0,3).map((x,i)=>x-b[i])) < 1e-5,
        [first] = exchange.candidates, a = craneCycleModuleID(first.slot,0), b = craneCycleModuleID(first.slot,1),
        gate = craneCycleGateID(first.slot), dock = cycle.refs.get(a),
        at = action => {
          const phase = cycle.phases.find(p=>p.action === action);
          return craneCycleFrame(cycle,phase.end-1e-5);
        },
        check = (condition,msg) => { if (!condition) throw Error(msg); };
      const plan = m.sitePlan, registration = westVillageLandmarkRegistration(siteWorkspace.exportDesign().landmarks),
        cuts = siteDistrictWalkCuts(plan.terrain,registration,plan.surface,m,plan,[],WEST_VILLAGE_CIRCULATION),
        mainBridge = cuts.plan.bridges.find(bridge=>bridge.id === 'route-074-1'),
        shaft = siteFootprintAt(plan.moduleBerth.point,MODULE_FLOAT.width+0.58,MODULE_FLOAT.length+0.75,plan.moduleBerth.heading),
        obstacles = siteDistrictObstacles(registration,plan.originalTerrain,plan.surface);
      const fitted = siteWorkspace.phase3Plan(model).fitted,
        features = {wheel:fitted.wheel,coasters:[],swings:[],docks:[],bumpers:[]},
        airship = siteCargoFlight(m,plan,features,registration),
        blimp = craneCycleTimetable(craneExchangePlan(m,'idle',true),m.crane,m);
      const park = swingPoseAtHeight(m.feature.ride,0), rising = swingPoseAtHeight(m.feature.ride,62),
        top = swingPoseAtHeight(m.feature.ride,100);
      check(park.crown < rising.crown && rising.crown < top.crown && Math.abs((rising.crown-park.crown)/(top.crown-park.crown)-.62)<1e-7 &&
        park.tilt === 0 && rising.tilt > 0 && rising.tilt < top.tilt && rising.rad > park.rad,
        'The tower height and chair splay must follow the same ascent pose');
      const rides = {wheel:fitted.wheel,coasters:fitted.coasters,swings:fitted.swings,docks:[],bumpers:[]},
        rideParts = ['Site_Attraction_River_Wheel_Rotor','Site_Attraction_Coaster_Cars','Site_Attraction_Canal_Swing_Boat'],
        posedRideMesh = poses => {
          const mesh = meshBuilder();
          drawSiteAttractions(mesh,rides,plan.terrain,0,true,null,false,false,poses);
          return mesh;
        },
        baseRides = posedRideMesh(), movedRides = posedRideMesh({wheel:13,coaster:42,ocean:-33});
      for (const layer of rideParts) {
        const index = baseRides.groups.findIndex(group=>group.layer === layer), before = baseRides.groups[index],
          end = baseRides.groups[index+1]?.solid ?? baseRides.solid.length,
          after = movedRides.groups.find(group=>group.layer === layer);
        check(before && after && baseRides.solid.slice(before.solid,end).some((value,i)=>
          Math.abs(value-movedRides.solid[after.solid+i])>.01),layer+' ignored its drawing pose');
      }
      check(features.wheel && blimp.refs.has('blimp-hull'),'The rotation test needs a wheel and a crane-managed blimp');
      $('siteAnimateAttractions').checked = true;
      for (const exchange of [cycle,blimp]) {
        const mesh = meshBuilder(), motion = {features,terrain:plan.originalTerrain,airship,exchange,winter:false,
          phase:40,time:100,starts:{solid:0,glass:0,lines:0}};
        drawSiteAttractions(mesh,features,motion.terrain,motion.phase,true);
        const before = mesh.solid.slice();
        if (!exchange.refs.has('blimp-hull')) drawSiteCargoBlimp(mesh,airship,motion.phase);
        siteWorkspace.animateSeasonalScene(1400,mesh,motion,null,null);
        check(before.some((value,i)=>value!==mesh.solid[i]),'The wheel froze during a crane exchange');
      }
      check(mainBridge && Math.hypot(...sub(mainBridge.midpoint,plan.position))>m.crane.tower+10,
        'The realigned main crossing did not clear the gantry ring');
      check(!obstacles(shaft,plan.moduleBerth.deck,plan.foundation+m.crane.head,false),
        'An overhead obstruction returned to the barge pickup');
      check([cycle,blimp].every(timeline=>!timeline.refs.has('bridge') && !timeline.refs.has('bridgeHead')),
        'The live or presentation exchange has a telescoping carriage');
      check(exchange.candidates.length >= 3,'The published layout gives too little choice of docks');
      const size = exchange.candidates.length, visits = cycle.phases.filter(p=>p.unload).map(p=>p.bay),
        orders = Array.from({length:4},(_,i)=>visits.slice(i*size,(i+1)*size));
      check(orders.every(order=>new Set(order).size===size) && new Set(orders.map(JSON.stringify)).size>1 &&
        visits.every((id,i)=>id!==visits[(i+1)%visits.length]),'Dock order never reshuffled or repeated the same module');
      for (const [index,phase] of cycle.phases.entries()) {
        const f = craneCycleFrame(cycle,phase.start), mid = craneCycleFrame(cycle,(phase.start+phase.end)/2);
        check(Object.values(mid.poses).every(p=>p.every(Number.isFinite)),'Non-finite part pose');
        if (phase.attached) for (const fraction of [0,0.125,0.25,0.5,0.75,0.875]) {
          const { poses } = craneCycleFrame(cycle,phase.start+(phase.end-phase.start)*fraction),
            cargo = poses[phase.cargo], { hook, spreader } = poses, { rig } = cycle;
          check(point(hook,[cargo[0],cargo[1]+rig.pinHeight,cargo[2]]) && angDist(hook[3],cargo[3])<1e-6,
            'The loaded shoes slid or rotated through the cassette');
          check(spreader[1]-0.07>cargo[1]+MODULE.height+0.4,'The overhead crosshead touched the load');
          const inner = phase.docking ? cycle.docks.get(phase.bay).foot-0.21 : m.crane.dockTip+0.32;
          for (let i=0;i<4;i++) {
            const cable = poses['cable'+i], shoe = poses['shoe'+i], pin = poses['pin'+i],
              side = (cable[2]-hook[2])*Math.cos(hook[3])-(cable[0]-hook[0])*Math.sin(hook[3]);
            check(Math.abs(side) > MODULE.width/2+0.5 && point(cable,[shoe[0],shoe[1]+rig.socketTop,shoe[2]]) &&
              Math.abs(cable[1]+cable[4]-spreader[1]-rig.cableTop)<1e-6,'A vertical hoist line lost its clear lifting point');
            check(Math.hypot(cable[0],cable[2])>inner && pin[6]===1,
              'A hoist line crossed the dock threshold or its pin disengaged under load');
          }
        }
        if (!phase.travel) continue;
        const end = craneCycleFrame(cycle,phase.end-1e-5);
        check(Math.abs(end.poses.gantry[3]-f.poses.gantry[3]-TAU)<1e-5,'Ride lap was not a complete forward turn');
        check(Math.abs(Math.hypot(mid.poses.trolley[0],mid.poses.trolley[2])-m.crane.liftCenter)<1e-6,
          'Trolley left the radial rail on a circuit');
        check(index > 0 && cycle.phases[index-1].boarding,'Missing boarding stop');
      }
      check(cycle.phases.filter(p=>p.travel).length===8*size,'Lap count');
      check(visits.length===4*size,'Unload count');
      const crib = ({a,r,base}) => craneCyclePose(a,r,base);
      const staged = at('Set the incoming module on the ground');
      check(point(staged.poses[a],dock) && point(staged.poses[b],crib(first.pads[0])) && staged.locked===first.slot.i,
        'Incoming module did not reach its crib while the original stayed docked');
      const both = at('Set the outgoing module on the ground');
      check(point(both.poses[a],crib(first.pads[1])) && point(both.poses[b],crib(first.pads[0])) &&
        !point(both.poses[a],both.poses[b]),'The modules share a staging crib');
      check(both.poses[gate][1] > -10,'Dock shutter is missing');
      const clipped = at('Lock the four hoist pins into the outgoing chassis'),
        withdrawn = at('Withdraw the outgoing module on the gantry hoists');
      check(point(clipped.poses[a],dock) && clipped.poses.hook[4] > 0.999 &&
        withdrawn.attached && !point(withdrawn.poses[a],dock) && withdrawn.poses[a][1]===dock[1],
        'Pickup must clip in at the fixed dock before withdrawing the module');
      const installed = at('Seat the incoming module on the fixed dock');
      check(point(installed.poses[b],dock) && point(installed.poses[a],both.poses[a]),'Wrong module installed');
      const returned = at('Set the outgoing module on the barge');
      check(point(returned.poses[b],dock) && point(returned.poses[a],
        [exchange.berth.localPoint[0],returned.poses[a][1],exchange.berth.localPoint[1]]),'Wrong module returned to barge');
      const next = cycle.phases.filter(p=>p.unload).slice(size).find(p=>p.bay===first.slot.i);
      check(point(craneCycleFrame(cycle,next.start).poses[b],dock),'Original dock role failed to alternate');

      const assignments = materialWorkspace.assignments(),
        mesh = buildMesh(m,false,{...state, inspect:0,showModules:true,showRoofDeck:true,liveCraneCycle:true},
          { assignments, view:state, liveMotion:true },assignments);
      prepareCraneExchange(mesh);
      check(mesh.craneExchange.ranges.some(r=>r.part===b),'Massing dropped the cassette geometry');
      const assembly = buildAssemblyMesh(m,{...buildViewLayers(),crane:true,modules:true},0,
        { assignments,view:state,craneSettings:state,liveMotion:true,walkthrough:true });
      check(assembly.groups.some(g=>g.cyclePart===a),'Assembly dropped the traveling installed module');
      const design = siteWorkspace.exportDesign();
      siteWorkspace.restoreDesign({...design,season:'winter'},true);
      check(!craneExchangePlan(m,'idle'),'The barge dispatched across winter ice');
      return exchange.candidates.length;
    }''')
    print(f'Gantry laps, shuffled selection, hoist clearance and suspended cassette handoffs passed for {result} bays.')
