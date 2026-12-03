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
      check(mainBridge && Math.hypot(...sub(mainBridge.midpoint,plan.position))>m.crane.tower+10,
        'The realigned main crossing did not clear the gantry ring');
      check(!obstacles(shaft,plan.moduleBerth.deck,plan.foundation+m.crane.head,false),
        'An overhead obstruction returned to the barge pickup');
      for (const [index,phase] of cycle.phases.entries()) {
        const f = craneCycleFrame(cycle,phase.start), mid = craneCycleFrame(cycle,(phase.start+phase.end)/2);
        check(Object.values(mid.poses).every(p=>p.every(Number.isFinite)),'Non-finite part pose');
        if (!phase.travel) continue;
        const end = craneCycleFrame(cycle,phase.end-1e-5);
        check(Math.abs(end.poses.gantry[3]-f.poses.gantry[3]-TAU)<1e-5,'Ride lap was not a complete forward turn');
        check(Math.abs(Math.hypot(mid.poses.trolley[0],mid.poses.trolley[2])-m.crane.liftCenter)<1e-6,
          'Trolley left the radial rail on a circuit');
        check(index > 0 && cycle.phases[index-1].boarding,'Missing boarding stop');
      }
      check(cycle.phases.filter(p=>p.travel).length===4*exchange.candidates.length,'Lap count');
      check(cycle.phases.filter(p=>p.unload).length===2*exchange.candidates.length,'Unload count');
      const staged = at('Set the incoming module on the ground');
      check(point(staged.poses[a],dock) && staged.poses[b][1]<2 && staged.locked===first.slot.i,
        'Incoming module did not reach its crib while the original stayed docked');
      const both = at('Set the outgoing module on the ground');
      check(both.poses[a][1]<2 && !point(both.poses[a],both.poses[b]),'The modules share a staging crib');
      check(both.poses[gate][1] > -10,'Dock shutter is missing');
      const installed = at('Roll the incoming module into the vacated dock');
      check(point(installed.poses[b],dock) && point(installed.poses[a],both.poses[a]),'Wrong module installed');
      const returned = at('Set the outgoing module on the barge');
      check(point(returned.poses[b],dock) && point(returned.poses[a],
        [exchange.berth.localPoint[0],returned.poses[a][1],exchange.berth.localPoint[1]]),'Wrong module returned to barge');
      const next = cycle.phases.filter(p=>p.unload)[exchange.candidates.length];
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
    print(f'All gantry rotations, shutters, cassette handoffs and winter fallback passed for {result} candidate bays.')
