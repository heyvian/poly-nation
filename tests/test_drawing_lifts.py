"""Check continuous shafts and cabins at and between landings in building sections."""

import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


def serialize(svg):
    return svg.evaluate('(svg) => new XMLSerializer().serializeToString(svg)')


def export_svg(page):
    with page.expect_download() as download:
        page.locator('#exportDrawing').click()
    return Path(download.value.path()).read_text()


def lift_geometry(page, source):
    expect(page.locator('#exportDrawing')).to_be_enabled(timeout=70_000)
    geometry = page.evaluate('''() => {
      const {cabins,shafts,frameNames,leafNames,landings,stopLevels,projection} = liftTest;
      return {cabins:cabins.map(({name,bottom,top})=>({name,bottom,top})),
        shafts,frameNames,leafNames,landings,stopLevels,projection};
    }''')
    assert sorted(cab['name'] for cab in geometry['cabins']) == ['0','1'], (source, geometry['cabins'])
    cabins = {cab['name']: cab for cab in geometry['cabins']}
    lower_stops = sorted(stop['base'] for stop in geometry['stopLevels'] if stop['bank'] == '0')
    upper_stops = sorted(stop['base'] for stop in geometry['stopLevels'] if stop['bank'] == '1')
    lower_landing = lower_stops[len(lower_stops)//4]
    next_stop = len(upper_stops)*3//4
    before, after = upper_stops[next_stop-1:next_stop+1]
    lower, upper = cabins['0'], cabins['1']
    assert abs(lower['bottom'] + .13 - lower_landing) < 1e-6, (source, lower, lower_landing)
    assert before < upper['bottom'] < upper['top'] < after, (source, upper, before, after)
    assert abs((upper['bottom'] + upper['top'])/2 - (before + after)/2) < 1e-6, (source, upper, before, after)
    return geometry


def cabin_pixels(page, with_cabins, without_cabins, projection):
    return page.evaluate('''async ([before,after,projection]) => {
      async function pixels(markup) {
        const svg = new DOMParser().parseFromString(markup,'image/svg+xml').documentElement,
          {width,height} = svg.viewBox.baseVal;
        svg.removeAttribute('style');
        svg.setAttribute('width',width);
        svg.setAttribute('height',height);
        const image = new Image(), canvas = Object.assign(document.createElement('canvas'),{width,height}),
          ctx = canvas.getContext('2d'), data = new XMLSerializer().serializeToString(svg),
          url = URL.createObjectURL(new Blob([data],{type:'image/svg+xml'}));
        try {
          image.src = url;
          await image.decode();
          ctx.drawImage(image,0,0);
          return ctx.getImageData(0,0,width,height);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      const [a,b] = await Promise.all([pixels(before),pixels(after)]),
        {originX,originY,scale,basis:{right,up}} = projection;
      return window.liftTest.cabins.map(({name,vertices})=>{
        const x = vertices.map(p=>originX+dot(p,right)*scale), y = vertices.map(p=>originY-dot(p,up)*scale),
          left = Math.max(0,Math.floor(Math.min(...x))), rightEdge = Math.min(a.width,Math.ceil(Math.max(...x))),
          top = Math.max(0,Math.floor(Math.min(...y))), bottom = Math.min(a.height,Math.ceil(Math.max(...y)));
        let changed = 0;
        for(let row=top;row<bottom;row++) for(let col=left;col<rightEdge;col++) {
          const j = (row*a.width+col)*4;
          if ([0,1,2].reduce((sum,i)=>sum+Math.abs(a.data[j+i]-b.data[j+i]),0)>18) changed++;
        }
        return {name,changed};
      });
    }''', [with_cabins, without_cabins, projection])


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page(viewport={'width':1440,'height':960})
    page.add_init_script('window.polyNationSceneBake = true; window.print = () => {}')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url, wait_until='domcontentloaded')
    page.evaluate('''() => {
      restoreProjectInputs({schemaVersion:18,state:{floors:4,modules:12,simRunning:false,animateSwing:false}});
      $('buildWalls').checked = $('buildFacade').checked = true;
      $('buildSlabs').checked = true;
      const stops = coreLiftFloors(model), landingNames = stops.map(({name})=>name),
        [a,b] = stops.filter(({q})=>q.f===0).map(({seat})=>seat),
        angle = mod(Math.atan2(b[2]-a[2],b[0]-a[0])+Math.PI/2,TAU),
        offset = Math.cos(angle)*a[0]+Math.sin(angle)*a[2],
        levels = stops.filter(({q})=>q.f>0 && q.f<model.layers.length).map(({underside})=>underside),
        lift = /^Assembly_Core_Lift_/, cab = /^Assembly_Core_Lift_Cab(?:_|$)/,
        include = ({layer}) => lift.test(layer) || /^Assembly_Floor_|^Assembly_Roof_Deck$/.test(layer),
        original = drawingGeometry, render = renderDrawing;
      function solidPoints(mesh,i) {
        const end = mesh.groups[i+1]?.solid ?? mesh.solid.length, points = [];
        for (let at=mesh.groups[i].solid;at<end;at+=10) points.push(mesh.solid.slice(at,at+3));
        return points;
      }
      window.liftTest = { showCabins:true, landings:landingNames };
      drawingGeometry = (mesh, model, options={}) => {
        if (liftTest.showCabins) {
          liftTest.cabins = mesh.groups.flatMap(({layer,name},i)=>{
            if (layer !== 'Assembly_Core_Lift_Cab') return [];
            const vertices = solidPoints(mesh,i), elevations = vertices.map(point=>point[1]);
            return [{name,vertices,bottom:Math.min(...elevations),top:Math.max(...elevations)}];
          });
          liftTest.shafts = mesh.groups.flatMap(({layer,name},i)=>{
            if (layer !== 'Assembly_Core_Lift_Shaft') return [];
            const vertices = solidPoints(mesh,i), junctionFaces = [];
            for (let j=0;j<vertices.length;j+=3) {
              const heights = vertices.slice(j,j+3).map(point=>point[1]);
              if (levels.some(level=>heights.every(y=>Math.abs(y-level)<1e-5))) junctionFaces.push(heights[0]);
            }
            return [{name,junctionFaces}];
          });
          liftTest.frameNames = mesh.groups.filter(group=>group.layer==='Assembly_Core_Lift_Frame').map(({name})=>name);
          liftTest.leafNames = mesh.groups.filter(group=>group.layer==='Assembly_Core_Lift_Leaf').map(({name})=>name);
          liftTest.stopLevels = stops.filter(({q})=>q.f<model.layers.length).map(({q,base})=>({bank:String(q.block),base}));
        }
        return original(mesh,model,{...options,include:group=>include(group) && (liftTest.showCabins || !cab.test(group.layer))});
      };
      renderDrawing = (...args) => {
        const frame = render(...args);
        if (args[9]?.retainDepth) {
          const {originX,originY,scale,basis} = frame;
          liftTest.projection = {originX,originY,scale,basis};
        }
        return frame;
      };
      const saved = openDrawingWorkspace.exportDesign();
      openDrawingWorkspace.restoreDesign({...saved,settings:{...saved.settings,document:'',detail:'',source:'build',
        mode:'material',materialIntensity:100,view:'aligned',sectionProjection:'orthographic',siteTerrain:false,selected:1,
        paper:'tabloid',orientation:'landscape',scale:'auto',glazing:true,tilePrint:{enabled:false},
        placement:{x:0,y:0,ground:false,modelUnits:true},planes:[{id:1,axis:'vertical',angle:angle*180/Math.PI,offset,flip:false}]}});
      $('openDrawings').click();
    }''')
    export = page.locator('#exportDrawing')
    geometry = lift_geometry(page, 'Build')
    assert sorted(shaft['name'] for shaft in geometry['shafts']) == ['0','1'], geometry['shafts']
    assert all(not shaft['junctionFaces'] for shaft in geometry['shafts']), geometry['shafts']
    assert set(geometry['landings']) <= set(geometry['frameNames']), geometry['frameNames']
    assert {name + suffix for name in geometry['landings'] for suffix in ('/-1','/1')} <= set(geometry['leafNames'])

    preview = serialize(page.locator('#drawingSheet'))
    vector = export_svg(page)
    page.locator('#printDrawing').click()
    printed = serialize(page.locator('#floorPrintPages > svg'))
    page.evaluate('''() => {
      window.dispatchEvent(new Event('afterprint'));
      liftTest.showCabins = false;
      openDrawingWorkspace.restoreDesign(openDrawingWorkspace.exportDesign());
      openDrawingWorkspace(model,materialWorkspace.assignments());
    }''')
    expect(export).to_be_enabled(timeout=70_000)
    assert page.evaluate('liftTest.projection') == geometry['projection'], 'Comparison moved the drawing'
    empty_preview = serialize(page.locator('#drawingSheet'))
    empty_vector = export_svg(page)
    for label, with_cabs, without_cabs in [('preview',preview,empty_preview),('SVG',vector,empty_vector),
                                           ('print',printed,empty_vector)]:
        differences = cabin_pixels(page, with_cabs, without_cabs, geometry['projection'])
        assert len(differences) == 2 and all(bank['changed'] >= 12 for bank in differences), (label,differences)
    page.evaluate('liftTest.showCabins = true')
    page.locator('#drawingViewTab').click()
    page.locator('#drawingSource').select_option('massing')
    lift_geometry(page, 'Massing')
    assert not errors, errors
    browser.close()
    print('Verified lift shafts and landing doors, one cabin between floors in both drawing sources, and SVG/print parity.')
