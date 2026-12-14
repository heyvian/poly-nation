"""Test the project-aligned sheet tools and the fitted firehall in the published project."""
import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1], published_defaults=True) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--disable-webgl'],
    )
    page = browser.new_page(viewport={'width':1440,'height':960})
    page.add_init_script('window.polyNationSceneBake = true')
    page.goto(url)
    page.evaluate('restoreProjectInputs(structuredClone(POLY_NATION_DEFAULT_PROJECT))')
    page.evaluate('''() => {
      const check = (condition,message) => { if (!condition) throw Error(message); };
      const m = siteWorkspace.designModel(model), plan = m.sitePlan, bay = plan.boatBay;
      check(bay.southBank && bay.capacity===6 && bay.roofModules.length===2,'The south-bank hall lost a berth or roof module');
      check(bay.roofModuleArea===bay.roofModules.reduce((area,module)=>area+module.length*MODULE.width,0),
        'Roof modules were not measured as firehall space');
      const firehall = drawFittedFirehall(meshBuilder(),m,plan,{local:true}),
        boats = firehall.groups.filter(group=>group.layer==='Site_Firehall_Rescue_Boat');
      check(boats.length===6 && firehall.groups.some(group=>group.layer==='Site_Firehall_Roof_Stair'),
        'Fireboat or workshop-stair geometry is missing');
      check(new Set(firehall.groups.filter(group=>/_Assembly_Module_Interior_(?:crew|meeting)$/.test(group.layer)).map(g=>g.name)).size===2,
        'The firehall roof modules were not furnished');
      const assignments=materialWorkspace.assignments(), rinse=m.slots.filter(slot=>slot.p===0&&!slot.blocked&&!slot.siteCanalLookout),
        plants = rinse.map(slot=>({slot,plan:furnishedModulePlan(m,slot,assignments,m.seed)}))
          .filter(({plan})=>plan.zones.some(zone=>['pilot-plant','filters','pumps'].includes(zone.use)));
      check(plants.length>=3,'The default project lost its pilot plant, filtration or heat-recovery modules');
      for (const {slot,plan} of plants) {
        const mesh=meshBuilder();
        drawFurnishedModuleInterior(mesh,{...slot,angle:0},0,0,0,plan,'Industrial module');
        const services=mesh.groups.findIndex(g=>g.layer==='Assembly_Module_Interior_Process_Services'),
          start=mesh.groups[services]?.solid, end=mesh.groups[services+1]?.solid??mesh.solid.length;
        check(mesh.groups.some(g=>g.layer==='Assembly_Module_Interior_Process_Equipment') && end-start>6000,
          'Plant equipment or connected service pipes are missing');
        for(let i=start;i<end;i+=10) check(
          mesh.solid[i]>=plan.entry && mesh.solid[i]<=plan.length &&
          mesh.solid[i+2]>=plan.aisleEdge && mesh.solid[i+2]<=plan.inside+.06 &&
          mesh.solid[i+1]>=0 && mesh.solid[i+1]<=plan.ceiling,
          'Process services obstruct the cassette aisle or leave the shell');
      }
      const coreDraws=meshBuilder();
      for (const [room,detail] of coreProgrammePlans(m)) {
        const {base,soffit}=buildStorey(m,room.f);
        drawFurnishedCoreRoom(coreDraws,m,room,detail,base,soffit);
      }
      check(coreDraws.groups.some(g=>g.layer==='Assembly_Core_Interior_Process_Services') &&
        coreDraws.groups.some(g=>g.name.includes('Communal kitchen and dining')) &&
        coreDraws.solid.every(Number.isFinite),'Core room furnishings did not include the detailed plant and communal spaces');
      const programme = studyFloor(m,1,'program');
      check(programme.filter(shape=>shape.role==='firehall-roof-module' && Math.abs(shape.height-1.5)<1e-8).length===2 &&
        programme.filter(shape=>shape.role==='module').every(shape=>shape.height===1.5 || shape.height===PROGRAMME_OPEN_DECK),
        'The site annex and modules did not use a 1.5 m programme cut');
      const cut = siteStructuralCut(plan,'cable-stayed');
      check(plan.runway.poles.some(a=>Math.cos(a-cut.angle)>.9 &&
        Math.sin(cut.angle-a)*m.crane.tower>=-.27 && Math.sin(cut.angle-a)*m.crane.tower<cut.recede),
        'The structural section crop did not reach a runway pier');
      const alignedRunway = { ...plan.runway, poles: [cut.angle] },
        aligned = siteStructuralCut({ ...plan, runway: alignedRunway,
          moat: plan.moat && { ...plan.moat, runway: alignedRunway } }, 'cable-stayed');
      check(aligned.angle === cut.angle && alignedRunway.radii.every(radius => aligned.arrows.some(([head, foot, kind]) =>
        kind === 'gravity' && head[0] === radius + 0.52 && head[0] === foot[0] && head[1] > foot[1])),
        'A section through an outboard pier lost its gravity arrows');
      let area=0, perimeter=0;
      const patch = (a,b,c,d)=>[[a,0,b],[c,0,b],[c,0,d],[a,0,d]];
      siteJoinedPaving([patch(-2,-1,2,1),patch(-1,-2,1,2)], face=>{
        area+=Math.abs(face.reduce((sum,[x,,z],i)=>{
          const [u,,v]=face[(i+1)%face.length];
          return sum+x*v-z*u;
        },0))/2;
      },(a,b)=>perimeter+=Math.hypot(...sub(a,b)));
      check(Math.abs(area-12)<.02 && Math.abs(perimeter-16)<.03,'The path intersection kept overlap or internal edges');
      const sample = meshBuilder();
      sample.mark('Site terrain');
      sample.quad([5,3,-1],[5,3,1],[7,3,1],[7,3,-1],rgb('#aec7a7'));
      sample.mark('Site_Firehall_Rescue_Boat','Fully below');
      sample.box(-3,-2,0,1,1,1,0,rgb('#b44d41'),true);
      sample.mark('Site_Firehall_Rescue_Boat','In the cut');
      sample.box(0,-1,0,1,3,1,0,rgb('#b44d41'),true);
      sample.mark('Site_Attraction_Coaster_Rail','Ride in the cut');
      sample.box(3,-1,0,1,3,1,0,rgb('#b44d41'),true);
      const geometry = drawingGeometry(sample),
        sheet = renderDrawing(geometry,{az:Math.PI/2,el:Math.PI/2},[{normal:[0,1,0],offset:1.5}],
          {width:8.5,height:11},50,false,{x:0,y:0,ground:false},false,drawingPens(),{groundFill:'hatch',cutFill:true});
      const depth = x => sheet.depth[Math.floor(sheet.originY)*sheet.width+Math.floor(sheet.originX+x*sheet.scale)];
      check(Number.isFinite(depth(-3)) && depth(0)===-Infinity && Number.isFinite(depth(3)) && sheet.groundFills.length>0,
        'The plan cut did not keep only the boats below it, or lost the ride or soil fill');
      const slide = {points:[[0,0,0],[8,0,0]],tubeRadius:1.15}, shell = meshBuilder();
      drawWaterSlide(shell,slide,null,Infinity,0,slideTubeRings(slide,BUILD_SLIDE_SIDES,true));
      const tube = drawingGeometry(shell), context = document.createElement('canvas').getContext('2d'),
        section = (az, normal, offset, scale) => renderDrawing(tube,{az,el:0},[{normal,offset}],
          {width:11,height:8.5},scale,false,{x:0,y:0},false,drawingPens(),{cutFill:true}),
        filled = ({cutFills,originX,originY,scale}, x,y) =>
          cutFills.some(d=>context.isPointInPath(new Path2D(d),originX+x*scale,originY-y*scale));
      const across = section(0,[1,0,0],1.7,15),
        atJoint = section(0,[1,0,0],2.77,15),
        along = section(Math.PI/2,[0,0,1],0,50);
      check([across,atJoint,along].every(frame=>!filled(frame,0,0) && filled(frame,0,1.144)) &&
        !filled(across,0,1.135) && !filled(across,0,1.154) && filled(atJoint,0,1.22),
        'The slide cuts must leave the bore clear and retain the tube wall and thicker joint flange');
      pageAppOpening();
      function pageAppOpening() {
        openDrawingWorkspace.restoreDesign({settings:{...openDrawingWorkspace.exportDesign().settings,
          document:'',mode:'linework',view:'aligned',scale:500,siteTerrain:false,selected:1,
          planes:[{id:1,axis:'horizontal',angle:0,floor:3,offset:1.5,flip:false}]}});
        document.getElementById('openDrawings').click();
      }
    }''')
    page.locator('#drawingSheetTab').click()
    expect(page.locator('#drawingPlanCoordinates')).to_be_visible()
    page.locator('#drawingPlanX').fill('12.34')
    page.locator('#drawingPlanY').fill('-6.78')
    page.locator('#applyDrawingPlanCentre').click()
    page.locator('#drawingCutsTab').click()
    page.locator('#drawingFloor').select_option('')
    expect(page.locator('#drawingCutElevation')).to_contain_text('0.00 m from project datum')
    page.locator('#drawingPlaneOffset').fill('-1.4')
    page.locator('#drawingPlaneOffset').press('Tab')
    expect(page.locator('#drawingCutElevation')).to_contain_text('-1.40 m')
    expect(page.locator('#drawingPlanX')).to_have_value('12.34')
    expect(page.locator('#drawingPlanY')).to_have_value('-6.78')
    page.evaluate('''() => {
      const draw = renderDrawing;
      window.floorCentres = {tiles:[],print:[]};
      renderDrawing = (...args) => {
        const frame = draw(...args), opts = args[9];
        if (opts?.floorSet) {
          const {basis,scale,originX,originY,width,margin,drawingHeight} = frame,
            x = (width/2-originX)/scale, y = (originY-margin-drawingHeight/2)/scale;
          floorCentres[opts.region?'tiles':'print'].push([
            basis.right[0]*x+basis.up[0]*y,basis.right[2]*x+basis.up[2]*y
          ]);
        }
        return frame;
      };
      window.print = () => { window.floorPrintRequested = true; };
    }''')
    page.locator('#drawingViewTab').click()
    page.locator('#drawingView').select_option('plan')
    page.locator('#drawingSheetTab').click()
    page.locator('#drawingPlanSheet').select_option('floors')
    page.wait_for_function('floorCentres.tiles.length===model.layers.length',timeout=60_000)
    page.locator('#printFloorSet').click()
    page.wait_for_function('window.floorPrintRequested===true',timeout=75_000)
    assert page.evaluate('''() => Object.values(floorCentres).every(samples=>samples.length>=model.layers.length &&
      samples.every(([x,y])=>Math.abs(x-12.34)<1e-6 && Math.abs(y+6.78)<1e-6))''')
    page.evaluate('window.dispatchEvent(new Event("afterprint"))')
    page.evaluate('''() => {
      const fit = extent => {
        const assembly = {...meshBuilder(),H:10,extent:10};
        const site = siteWorkspace.composeDrawing(assembly,model,true,extent);
        let min = Infinity, max = -Infinity;
        for (let i=0;i<site.solid.length;i+=10) {
          min = Math.min(min,site.solid[i]);
          max = Math.max(max,site.solid[i]);
        }
        return { span:max-min, rides:site.groups.some(({layer})=>layer.startsWith('Site_Attraction_')) };
      };
      const close = fit('building'), parcel = fit('parcel'), district = fit('district');
      if (!(parcel.span>=close.span-.01 && district.span>2*parcel.span && parcel.rides && district.rides))
        throw Error('Site extents failed to include the mapped district and rides: '+JSON.stringify({close,parcel,district}));
      const saved = openDrawingWorkspace.exportDesign();
      openDrawingWorkspace.restoreDesign({...saved,settings:{...saved.settings,siteTerrain:true,siteExtent:'parcel',
        view:'plan',planSheet:'single',selected:null,planes:[]}});
      openDrawingWorkspace(model,materialWorkspace.assignments());
      $('drawingSiteExtent').value = 'district';
      $('drawingSiteExtent').dispatchEvent(new Event('change'));
    }''')
    expect(page.locator('#drawingSiteExtent')).to_have_value('district')
    expect(page.locator('#drawingScale')).to_have_value('auto')
    expect(page.locator('#exportDrawing')).to_be_enabled(timeout=45_000)
    companion = page.evaluate('''() => {
      const design=siteWorkspace.designModel(model), assignments=materialWorkspace.assignments(),
        homes=design.slots.filter(s=>s.p===SENIOR_CARE && !s.blocked && !s.siteCanalLookout);
      for (const s of homes) {
        const plan=furnishedModulePlan(design,s,assignments,design.seed), uses=plan.zones.map(z=>z.use);
        if (plan.use==='companion-home' && uses.includes('wc') && uses.filter(use=>use==='bed').length===2)
          return [String(s.f),String(s.j)];
      }
      throw Error('No full companion home with two bedrooms and paired wet rooms.');
    }''')
    page.locator('#drawingDocument').select_option('module-plans')
    page.locator('#drawingDocumentTab').click()
    page.locator('#drawingModulePlanFloor').select_option(companion[0])
    page.locator('#drawingModulePlanBay').select_option(companion[1])
    module_sheet = page.locator('#drawingDocumentStage svg[aria-label]')
    expect(module_sheet.locator('[data-layer="Module dimensions and room key"]')).to_contain_text('Kitchen / dining')
    page.locator('#drawingModulePlanFloor').select_option('-1')
    expect(module_sheet.locator('[data-layer="Module dimensions and room key"]')).to_contain_text('Briefing room')
    page.locator('#drawingStyleTab').click()
    page.locator('#drawingColourStyle > summary').click()
    page.locator('#drawingRendering').select_option('combined')
    wash = module_sheet.locator('[data-layer="Colour wash"]')
    expect(wash.locator('image')).to_be_attached()
    expect(page.locator('#drawingMaterialIntensity')).to_have_value('100')
    page.evaluate('''() => {
      const sheet = $('documentPages').querySelector('svg');
      window.materialTestWash = sheet.querySelector('[data-layer="Colour wash"] image');
      window.materialTestPens = [...sheet.querySelectorAll('[data-weight-mm], [data-layer="Cut fill"]')]
        .map(node => node.outerHTML).join('');
    }''')
    page.locator('#drawingMaterialIntensity').fill('20')
    expect(page.locator('#drawingMaterialIntensityValue')).to_have_text('20%')
    expect(wash).to_have_attribute('opacity', '0.2')
    expect(module_sheet.locator('[data-layer="Surface texture"]')).to_have_attribute('opacity', '0.2')
    assert page.evaluate('''() => {
      const sheet = $('documentPages').querySelector('svg');
      return window.materialTestWash === sheet.querySelector('[data-layer="Colour wash"] image') &&
        window.materialTestPens === [...sheet.querySelectorAll('[data-weight-mm], [data-layer="Cut fill"]')]
          .map(node => node.outerHTML).join('') &&
        openDrawingWorkspace.exportDesign().settings.materialIntensity === 20;
    }''')
    with page.expect_download() as exported:
        page.locator('#drawingDocumentStage').get_by_role('button', name='Export SVG').click()
    svg = Path(exported.value.path()).read_text()
    assert 'Module dimensions and room key' in svg and 'Briefing room' in svg and 'Marine firehall' in svg
    assert 'data-drawing-material="" opacity="0.2"' in svg and 'data-layer="Colour fills"' in svg
    page.locator('#drawingRendering').select_option('linework')
    page.locator('#drawingDocumentTab').click()
    inventory = page.evaluate('''() => {
      const design=siteWorkspace.designModel(model), counts={};
      for(const s of design.slots) {
        if (!s.blocked && !s.siteCanalLookout && (s.p!==EMPTY || s.use==='retail'))
          counts[s.f]=(counts[s.f]??0)+1;
      }
      counts[-1]=design.marineHall.roofModules.length;
      const draw=renderDrawing;
      window.moduleTileFrames=[];
      renderDrawing=(...args)=>{
        const frame=draw(...args);
        if (args[9]?.region && args[3].width===17 && args[2][0]?.offset===modulePlanCutHeight())
          moduleTileFrames.push({scale:frame.denominator,cropped:frame.cropped,populated:frame.populated});
        return frame;
      };
      window.print=()=>{ window.modulePrintReady=true; };
      return counts;
    }''')
    page.locator('#drawingModulePlanLayout').select_option('floor')
    expect(module_sheet).to_have_attribute('width', '17in')
    expect(module_sheet).to_have_attribute('height', '11in')
    expect(module_sheet.locator('[data-module-bay]')).to_have_count(inventory['-1'])
    expect(module_sheet.locator('[data-layer="Title and scale"]')).to_contain_text('Firehall roof · Module cut plans')
    common_scale = module_sheet.locator('[data-scale-ratio]').get_attribute('data-scale-ratio')
    expect(page.locator('#drawingModulePlanBay')).to_be_hidden()
    busiest = max((level for level in inventory if level!='-1'),key=inventory.get)
    page.evaluate('moduleTileFrames.length=0')
    page.locator('#drawingModulePlanFloor').select_option(busiest)
    expect(module_sheet.locator('[data-module-bay]')).to_have_count(inventory[busiest])
    assert page.evaluate('''([count,scale]) => moduleTileFrames.length===count &&
      moduleTileFrames.every(frame=>frame.populated && !frame.cropped && frame.scale===scale)''', [inventory[busiest], int(common_scale)])
    with page.expect_download() as exported:
        page.locator('#drawingDocumentStage').get_by_role('button', name='Export SVG').click()
    svg = Path(exported.value.path()).read_text()
    assert svg.count('data-module-bay')==inventory[busiest] and 'width="17in" height="11in"' in svg
    assert f'data-scale-ratio="{common_scale}"' in svg
    page.locator('#printDocument').click()
    expect(page.locator('#floorPrintPages > svg')).to_have_count(1)
    page.evaluate('window.dispatchEvent(new Event("afterprint"))')
    page.locator('#printModuleSet').click()
    expect(page.locator('#floorPrintPages > svg')).to_have_count(len(inventory), timeout=90_000)
    assert page.locator('#floorPrintPages [data-module-bay]').count()==sum(inventory.values())
    assert page.locator('#floorPrintPages [data-scale-ratio]').evaluate_all(
        '(bars,scale)=>bars.every(bar=>bar.dataset.scaleRatio===scale)', common_scale)
    assert page.evaluate('''([count,scale])=>moduleTileFrames.slice(-count).every(
      frame=>frame.populated && !frame.cropped && frame.scale===scale)''', [sum(inventory.values()), int(common_scale)])
    page.evaluate('window.dispatchEvent(new Event("afterprint"))')
    page.locator('#drawingStyleTab').click()
    page.get_by_text('Project line weights and colours', exact=True).click()
    page.get_by_text('Pen assignment and appearance', exact=True).click()
    page.locator('#drawingAdaptWeights').uncheck()
    page.get_by_role('spinbutton', name='Pen 1 width in millimetres').fill('0.63')
    page.get_by_role('spinbutton', name='Pen 1 width in millimetres').press('Tab')
    expect(module_sheet.locator('[data-weight-mm="0.63"]').first).to_be_attached(timeout=60_000)
    page.locator('#drawingDocument').select_option('site-sections')
    expect(page.locator('#drawingStyleTab')).to_have_attribute('aria-selected','true')
    expect(page.get_by_role('spinbutton', name='Pen 1 width in millimetres')).to_have_value('0.63')
    site_section = page.locator('#documentPages svg[data-site-section="foundation"]')
    expect(site_section.locator('[data-weight-mm="0.63"]').first).to_be_attached(timeout=90_000)
    expect(page.locator('#documentPages svg[data-site-section="axo"] [data-layer="Colour fills"]')).to_have_attribute('opacity', '0.2')
    page.locator('#printDocument').click()
    expect(page.locator('#floorPrintPages svg[data-site-section="foundation"] [data-weight-mm="0.63"]').first).to_be_attached()
    expect(page.locator('#floorPrintPages svg[data-site-section="axo"] [data-layer="Colour fills"]')).to_have_attribute('opacity', '0.2')
    print("Verified fitted interiors, registered module sheets, material intensity and printed line weights.")
