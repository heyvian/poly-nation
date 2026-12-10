"""Round-trip the editable project and embedded assets between fresh browser profiles."""

import json
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from browser_fixture import serve_lab

ROOT = Path(__file__).resolve().parents[1]


def save(page):
    with page.expect_download() as dl:
        page.locator('.file-menu summary').click()
        page.get_by_role('button', name='Save JSON').click()
    path = dl.value.path()
    return dl.value.suggested_filename, path.read_bytes()

def load(page, data):
    page.locator('#importFile').set_input_files({'name': 'project.json', 'mimeType': 'application/json', 'buffer': data})
    expect(page.locator('#importFile')).to_have_value('', timeout=90000)
    expect(page.locator('#appWorking')).to_be_hidden(timeout=90000)

def tab(page, name):
    if name == 'Render':
        page.locator('#openExplore').click()
        expect(page.locator('#appWorking')).to_be_hidden(timeout=90000)
    page.locator('#open'+name).click()
    expect(page.locator('#appWorking')).to_be_hidden(timeout=90000)

def checked(page, element, value):
    control=page.locator('#'+element)
    control.set_checked(value, force=True)

errors=[]
with serve_lab(ROOT) as url, sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--no-sandbox','--disable-webgl'])
    a=b.new_page(viewport={'width':1460,'height':950});a.on('pageerror',lambda e:errors.append(str(e)))
    a.set_default_timeout(90000)
    a.on('dialog',lambda d:(errors.append(d.message),d.dismiss()))
    a.goto(url)
    a.evaluate("""() => {
      Object.assign(state,{seed:623,floors:3,modules:24,simRunning:false,solarMast:true});
      camera={az:-.24,el:.6,zoom:.45,pan:7,panX:3};
      update();
    }""")
    tab(a,'Materials')
    a.locator('#materialStructure [data-material="clt"]').click()
    a.get_by_text('Material design rationale', exact=True).click()
    a.locator('#materialNotes').fill('Imported material rationale')
    a.get_by_role('button',name='Estimate assumptions').click()
    a.locator('#materialStructureRate').fill('734')
    a.locator('#materialCladdingRate').fill('255')
    a.locator('#materialRatesForm button[type=submit]').click()
    a.locator('#design-panel-1-tab').click()
    checked(a,'uniqueModules',True)
    checked(a,'moduleSkylights',False)
    a.get_by_role('slider',name='Daycare similarity').press('Home')
    a.locator('#materialScope').select_option('moduleProgram')
    a.locator('#materialTarget').select_option('3')
    a.locator('#materialPaint').select_option('pastels')
    checked(a,'materialStructureView',True)
    tab(a,'Build')
    a.locator('#buildDockStructure').select_option('box-floor')
    a.locator('#buildLevel').select_option('2')
    checked(a,'buildModuleRoofs',False)
    a.locator('details', has=a.locator('#buildWaterDepth')).locator('summary').click()
    a.locator('#buildWaterDepth').fill('2.35')
    tab(a,'Render')
    a.locator('#renderLevel').select_option('1')
    a.locator('#renderDaylight').evaluate("el => { el.value = 52; el.dispatchEvent(new Event('input')); }")
    a.locator('#renderInterior').evaluate("el => { el.value = 21; el.dispatchEvent(new Event('input')); }")
    checked(a,'renderModules',False)
    tab(a,'Climate')
    a.locator('#climateDay').select_option('hot')
    a.locator('#climateGlass').select_option('double')
    a.locator('#climateFloor').select_option('1')
    a.locator('#climateHour').evaluate("el => { el.value = 17; el.dispatchEvent(new Event('input')); }")
    tab(a,'Print')
    a.locator('#printScale').select_option('400')
    a.locator('#printDetail').select_option('assembly')
    tab(a,'Drawings')
    a.locator('#drawingSheetTab').click()
    a.locator('#drawingPaper').select_option('tabloid')
    a.locator('#drawingOrientation').select_option('portrait')
    a.locator('#drawingViewTab').click()
    a.locator('#drawingSource').select_option('build')
    a.evaluate("""() => {
      const d = openDrawingWorkspace.exportDesign().settings;
      d.planes = [{id:3, axis:'horizontal', offset:0.9, angle:0, floor:1}];
      d.selected = 3;
      d.siteContextStrength = 29;
    }""")
    a.evaluate("$('phase3EvidenceCategory').value='materials'")
    a.locator('#phase3EvidenceFiles').set_input_files({
        'name': 'study.png', 'mimeType': 'image/png', 'buffer': (ROOT / 'favicon.png').read_bytes()
    })
    a.wait_for_function("openDrawingWorkspace.exportDesign().photos.materials?.length===1")
    a.evaluate("""() => {
      siteWorkspace.restoreDesign({
        ...siteWorkspace.exportDesign(), pin:[346,448], mode:'plan', linkDesign:false,
        season:'winter', sunDate:'2026-01-15', sunTime:455, visitors:81, freightPin:[355,440],
        attractions:{wheel:[350,321],coasters:[[[326,370],[344,343],[370,347],[363,375]]],
          plazas:[{point:[358,430],type:'auto'}], forests:[[[349,447],[353,452],[347,458]]]},
        wheelModel:{points:[[0,0,0],[1,0,0],[0,1,0]],faces:[[0,1,2]]},
        terrain:{count:17,datum:1050,elevations:Array(289).fill(1050),provider:'Portable test surface'}
      });
      update();
    }""")
    tab(a,'Site')
    a.locator('#sitePlanExtent').select_option('district')
    a.locator('#siteMapZoomIn').click()
    a.locator('#siteAttractionTool').select_option('coaster-line')
    a.locator('#sitePlacementPlan').evaluate("""svg => {
      const p = new DOMPoint(345,380).matrixTransform(svg.getScreenCTM());
      svg.dispatchEvent(new MouseEvent('click',{clientX:p.x,clientY:p.y,bubbles:true}));
    }""")
    name,data=save(a)
    print('Saved the customized desktop project.', flush=True)
    first=json.loads(data)
    assert name=='poly-nation-project-623.json'
    assert first['schemaVersion']==20 and first['workspaces']['materials']['assignments']['building']['structure']=='clt'
    assert first['workspaces']['materials']['assignments']['moduleDesign']['similarity']['day']==0
    assert first['workspaces']['materials']['notes']=='Imported material rationale'
    assert first['workspaces']['materials']['rates']=={'structure':734,'facade':255}
    assert sum(slot['moduleDesign']['unique'] for slot in first['slots'] if 'moduleDesign' in slot)>5
    assert len({slot['moduleDesign']['values']['facade'] for slot in first['slots'] if 'moduleDesign' in slot})>3
    assert first['site']['view']['draft'], first['site']['view']
    phone=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    phone.set_default_timeout(90000)
    phone.on('pageerror',lambda e:errors.append(str(e)))
    phone.on('dialog',lambda d:(errors.append(d.message),d.dismiss()))
    phone.goto(url)
    assert phone.evaluate('!siteWorkspace.hasTerrain && !materialWorkspace.assignments().moduleDesign')
    load(phone,data)
    assert not errors, errors
    expect(phone.locator('#openSite')).to_have_attribute('aria-current','page')
    expect(phone.locator('#sitePlanExtent')).to_have_value('district')
    expect(phone.locator('#siteVisitors')).to_have_value('81')
    expect(phone.locator('#siteAttractionTool')).to_have_value('coaster-line')
    _, reexport=save(phone)
    second=json.loads(reexport)
    assert first['state']==second['state'], {k:(v,second['state'][k]) for k,v in first['state'].items() if v!=second['state'][k]}
    assert first['site']==second['site'], {k:(v,second['site'][k]) for k,v in first['site'].items() if v!=second['site'][k]}
    for key in ('materials','render','build','drawings','print','climate','navigation'):
        assert first['workspaces'][key] == second['workspaces'][key], (
            key, {field: (value, second['workspaces'][key].get(field))
                  for field, value in first['workspaces'][key].items() if value != second['workspaces'][key].get(field)}
        )
    assert first['camera'] == second['camera']
    assert first['slots'] == second['slots']
    tab(phone,'Build')
    expect(phone.locator('#buildLevel')).to_have_value('2')
    expect(phone.locator('#buildDockStructure')).to_have_value('box-floor')
    expect(phone.locator('#buildWaterDepth')).to_have_value('2.35')
    expect(phone.locator('#buildModuleRoofs')).not_to_be_checked()
    tab(phone,'Render')
    expect(phone.locator('#renderLevel')).to_have_value('1')
    expect(phone.locator('#renderInterior')).to_have_value('21')
    expect(phone.locator('#renderModules')).not_to_be_checked()
    tab(phone,'Materials')
    expect(phone.locator('#materialNotes')).to_have_value('Imported material rationale')
    expect(phone.get_by_role('slider',name='Daycare similarity')).to_have_value('0')
    # A full standalone project intentionally clears a previous instance's cached site and assets.
    standalone={**first,'site':{**first['site'],'terrain':None}}
    del standalone['site']['wheelModel']
    load(phone,json.dumps(standalone).encode())
    assert not phone.evaluate('siteWorkspace.hasTerrain')
    assert not phone.evaluate("'wheelModel' in siteWorkspace.exportDesign()")
    # Legacy files leave settings they never recorded in the receiving workspace.
    legacy={**first,'schemaVersion':19}
    del legacy['workspaces']
    load(phone,json.dumps(legacy).encode())
    assert phone.evaluate("materialWorkspace.assignments().building.structure")=='clt'
    # A live request started before the import must never replace the restored surface.
    phone.evaluate("""() => {
      const slowTerrain = new Promise(resolve => window.finishTerrain = resolve);
      loadWestVillageTerrain = signal => {
        window.terrainSignal = signal;
        return slowTerrain;
      };
      window.pendingTerrain = $('loadSite').onclick();
    }""")
    phone.wait_for_function('window.terrainSignal')
    phone.locator('#importFile').set_input_files({
        'name': 'project-without-terrain.json', 'mimeType': 'application/json',
        'buffer': json.dumps(standalone).encode()
    })
    expect(phone.locator('#importFile')).to_have_value('', timeout=90000)
    assert phone.evaluate("""async () => {
      finishTerrain({
        count:17, datum:1050, elevations:Array(289).fill(1050),
        provider:'Superseded terrain', location:WEST_VILLAGE_PLAN.terrainCentre,
        size:WEST_VILLAGE_PLAN.terrainSize
      });
      await pendingTerrain;
      return terrainSignal.aborted && !siteWorkspace.hasTerrain && !$('loadSite').disabled;
    }""")
    expect(phone.locator('#appWorking')).to_be_hidden(timeout=90000)
    # A reload should resume at the saved phase even if no portable JSON was downloaded.
    phone.evaluate("""() => {
      Object.assign(craneAnimation, { angle:.8, exchangeTime:18, elapsed:7, dwell:3, boarding:.45, paused:true });
      saveNow();
    }""")
    phone.reload()
    phone.wait_for_function('model?.seed === 623')
    assert phone.evaluate("""craneAnimation.paused && Math.abs(craneAnimation.angle-.8)<1e-9 &&
      craneAnimation.exchangeTime === 18 && craneAnimation.elapsed === 7 &&
      craneAnimation.dwell === 3 && craneAnimation.boarding === .45""")
    assert not errors,errors
    print('Fresh mobile round trip, evidence, site draft and wheel, legacy migration, superseded terrain, and crane reload passed.')
    b.close()
