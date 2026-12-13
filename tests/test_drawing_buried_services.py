"""Verify buried service omission on general sections and retention on Infinite Rinse sheets."""

import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    page.add_init_script('window.polyNationSceneBake = true')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url, wait_until='domcontentloaded')
    expected_cuts = page.evaluate('''() => {
      const camera = {az:185*Math.PI/180,el:0}, basis = orbitBasis(camera), mesh = meshBuilder(),
        point = (u,y,d) => [u*basis.right[0]+d*basis.back[0],y,u*basis.right[2]+d*basis.back[2]],
        plane = {normal:basis.back,offset:0,flip:false};
      function solid(layer,u,y,colour) {
        mesh.mark(layer);
        const [x,,z] = point(u,0,0);
        mesh.box(x,y-.2,z,.65,.4,.45,camera.az,rgb(colour),true);
      }
      solid('Site_Infinite_Rinse_Buried_Injection_Feed', -2.5, -1.3, '#5590a0');
      solid('Site_Infinite_Rinse_Bank_Feed_To_Core', -1.2, -.9, '#3c619b');
      solid('Site_Firehall_Mouth_Foundations', 1.6, -1.15, '#b6a687');
      solid('Site_Infinite_Rinse_Monument_Towers', .25, .8, '#47704d');
      solid('Site_Infinite_Rinse_Heat_Loop_Terminations', 1.6, .8, '#aa6157');
      mesh.mark('Site_Infinite_Rinse_Buried_Injection_Header');
      mesh.line(point(-3,-2,-.2),point(-2,-2,-.2),rgb('#314c61'));
      mesh.mark('Site_Infinite_Rinse_Buried_Heat_Loop');
      mesh.quad(point(-.8,-2.4,-.4),point(-.2,-2.4,-.4),point(-.2,-1.8,-.4),point(-.8,-1.8,-.4),rgb('#aa6157'));

      const geometry = drawingGeometry(mesh), paint = document.createElement('canvas').getContext('2d'),
        checks = (frame) => {
          const pixel = (u,y) => [frame.originX+frame.scale*u,frame.originY-frame.scale*y],
            caps = [...frame.cutFills,...Object.values(frame.detailCutFills).flat()].map(d=>new Path2D(d)),
            fill = (u,y) => caps.some(path=>paint.isPointInPath(path,...pixel(u,y),'nonzero')),
            inks = new Path2D([...frame.ink.flat(),...Object.values(frame.details)].join(''));
          paint.lineWidth = 2;
          return { supply:fill(-2.5,-1.3), bank:fill(-1.2,-.9), bearing:fill(1.6,-1.15), tower:fill(.25,.8),
            emitter:fill(1.6,.8),
            line:paint.isPointInStroke(inks,...pixel(-2.5,-2)),
            wash:frame.exportFills().some(({d})=>paint.isPointInPath(new Path2D(d),...pixel(-.5,-2.1),'nonzero')) };
        },
        draw = options => renderDrawing(geometry,camera,[plane],{width:11,height:8.5},50,false,
          {x:0,y:0,ground:false,modelUnits:true},true,drawingPens(),{cutFill:true,...options}),
        all = checks(draw({})), general = checks(draw({buriedServices:false}));
      if (Object.values(all).some(value=>!value) || general.supply || general.bank || general.line || general.wash ||
          !general.bearing || !general.tower) throw Error(JSON.stringify({all,general}));

      const project = structuredClone(POLY_NATION_DEFAULT_PROJECT);
      project.state.simRunning = project.state.animateSwing = false;
      restoreProjectInputs(project);
      const { plan, registration } = siteWorkspace.phase3Plan(model), dockStructure = buildViewLayers().dockStructure;
      const saved = openDrawingWorkspace.exportDesign();
      openDrawingWorkspace.restoreDesign({...saved,settings:{...saved.settings,document:'',detail:'',source:'build',
        mode:'material',view:'aligned',sectionProjection:'orthographic',siteTerrain:false,selected:1,scale:50,
        drawingDetails:drawingDetailSettings(),
        paper:'letter',orientation:'landscape',tilePrint:{enabled:false},
        placement:{x:0,y:0,ground:false,modelUnits:true},planes:[{id:1,axis:'vertical',angle:185,offset:0,flip:false}]}});
      buildAssemblyMesh = () => mesh;
      siteWorkspace.composeDrawing = building => building;
      siteWorkspace.sectionStudy = () => ({plan,mesh,structure:mesh,context:mesh,canalDepth:plan.canalDepth,
        dockStructure,registration,attractionCuts:[],surface:plan.surface});
      window.buriedServiceFrames = {single:null, named:[]};
      const render = renderDrawing;
      renderDrawing = (...args) => {
        const frame = render(...args), options = args[9];
        if (options?.retainDepth) window.buriedServiceFrames.single = checks(frame);
        if (options?.waterline === false && options.groundline === false && args[2].length === 5)
          window.buriedServiceFrames.named.push(options.buriedServices);
        return frame;
      };
      $('openDrawings').click();
      return siteSectionCuts(plan,dockStructure).map(cut=>({kind:cut.kind,include:cut.kind.startsWith('rinse-')}));
    }''')
    expect(page.locator('#exportDrawing')).to_be_enabled(timeout=45_000)
    assert page.evaluate('window.buriedServiceFrames.single') == {
        'supply': False, 'bank': False, 'bearing': True, 'tower': True, 'emitter': True, 'line': False, 'wash': False,
    }

    page.locator('#drawingDocument').select_option('site-sections')
    expect(page.locator('#printDocument')).to_be_enabled(timeout=120_000)
    assert {'rinse-groundwater', 'rinse-bank-collection'} <= {cut['kind'] for cut in expected_cuts}
    assert page.evaluate('window.buriedServiceFrames.named') == [cut['include'] for cut in expected_cuts]
    for cut in expected_cuts:
        if cut['include']:
            expect(page.locator(f'#documentPages svg[data-site-section="{cut["kind"]}"]')).to_be_attached()
    assert not errors, errors
    browser.close()
    print('Verified general section omission and retained Firehall bearings, cattails, and dedicated Infinite Rinse sheets.')
