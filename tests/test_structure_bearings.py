"""Compare the fitted support centres and elevations in the frame, plan and sections."""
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
      const placed = siteWorkspace.placedModel(model), plan = placed.sitePlan;
      const assert = (ok,message) => { if (!ok) throw Error(message); };
      const checkClose = (a,b) => Math.abs(a-b)<1e-6;
      const frame = (current) => buildAssemblyMesh(current,
        { frame:true, crane:true, docks:true, dockStructure:'cable-stayed', slabThickness:current.slabThickness }, 2,
        { assignments:materialWorkspace.assignments(), view:state, craneSettings:state });
      const boxes = (mesh, layer) => {
        const group = mesh.groups.findIndex(({layer: name})=>name===layer), members = [];
        if (group < 0) return members;
        const end = mesh.groups[group+1]?.solid ?? mesh.solid.length;
        for (let i=mesh.groups[group].solid;i<end;i+=360) {
          const points = Array.from({length:36},(_,j)=>mesh.solid.slice(i+j*10,i+j*10+3)),
            bottom = Math.min(...points.map(p=>p[1]));
          members.push({ bottom, x:points.reduce((sum,p)=>sum+p[0],0)/36,
            z:points.reduce((sum,p)=>sum+p[2],0)/36 });
        }
        return members;
      };
      const has = (members,[x,,z],bottom) => members.some(p=>checkClose(p.x,x) &&
        checkClose(p.z,z) && checkClose(p.bottom,bottom));
      const wet = plan.columns.filter(column=>column.wet), datum = plan.crossingSoffit-plan.foundation,
        next = buildStorey(placed,1).underside;
      assert(wet.length && !plan.canalSpan.raised && wet.every(c=>c.transfer),'Default canal seats were not fitted');
      const levelFrame = frame(placed), ground = boxes(levelFrame,'Assembly_Columns_1');
      const raisedFrame = frame({...placed,sitePlan:{...plan,crossingSoffit:plan.foundation+next}});
      const raisedGround = boxes(raisedFrame,'Assembly_Columns_1'), raisedUpper = boxes(raisedFrame,'Assembly_Columns_2');
      for (const {axis,side} of wet) {
        const centre = coreSupportPoint(plan.grid,axis,side,0);
        assert(has(ground,centre,datum),'A ground-floor stack misses its canal bearing');
        assert(!has(raisedGround,centre,datum) && has(raisedUpper,centre,next),'Raised bearing projects a stack below the transfer');
      }
      const lateral = plan.lateralBays.filter(bay=>bay.wet);
      const posts = boxes(levelFrame,'Assembly_Lift_Core_Posts_L1');
      for (const bay of lateral) for (const angle of [bay.start,bay.end])
        assert(has(posts,[bay.radius*Math.cos(angle),0,bay.radius*Math.sin(angle)],datum),
          'The lift-core bracing missed the ground crossing');

      const placedFrame = siteWorkspace.composeDesign(levelFrame,model,{includeTerrain:false});
      assert(wet.every(({key})=>placedFrame.groups.some(group=>group.layer==='Site_Core_Transfer_Crossheads'&&group.name===key)),
        'The placed frame left a canal-side column without its crosshead');
      const cuts = siteSectionCuts(plan,'cable-stayed'),
        canal = cuts.find(cut=>cut.kind==='structural-transfer'),
        map = structuralFoundationFigure(placed,canal);
      assert(canal && map.querySelectorAll('[data-bearing]').length === plan.columns.length + 2*plan.lateralBays.length,
        'The foundation plan and the section omit fitted bearings');
      assert(map.querySelectorAll('[data-canal-transfer]').length === plan.transfers.length &&
        map.querySelector('[data-structural-section-line]'),'Plan does not locate all transfers and its section');
      assert(plan.runway.longSpans.length > 0 &&
        map.querySelectorAll('[data-runway-span-review]').length === plan.runway.radii.length*plan.runway.longSpans.length,
        'The plan hides spans beyond the runway fit limit');
      return [ground.length,wet.length,plan.runway.poles.length,plan.runway.longSpans.map(span=>span.length.toFixed(1))];
    }''')
    print(f'Level and raised crossings verified for {result[1]} canal-side stacks. '
          f'{result[2]} runway pier pairs, with spans of {", ".join(result[3])} m still marked for study.')
