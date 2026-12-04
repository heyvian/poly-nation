"""Check fitted window circuits and the project clock through the real renderer."""
import os
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1], published_defaults=True) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    )
    page = browser.new_page()
    page.add_init_script('window.polyNationSceneBake = true')
    page.goto(url)
    result = page.evaluate('''() => {
      restoreProjectInputs(structuredClone(POLY_NATION_DEFAULT_PROJECT));
      const scene = buildRenderScene(model, materialWorkspace.assignments(), {extent:'building'}),
        mesh = scene.mesh, lights = mesh.moduleLights,
        require = (yes, message) => { if (!yes) throw Error(message); };
      const all = [...lights.circuits.values()], rooms = programme => all.filter(c=>c.programme===programme),
        count = (circuits, minute) => circuits.filter(c=>moduleLightValue(c,minute)>.15).length;
      require(all.length>60 && new Set(all.map(c=>c.programme)).size>=5,'Fitted rooms did not get individual circuits');
      require(count(rooms('day'),780)>0 && count(rooms('day'),1410)===0,'Daycare lit up after closing');
      require(count(rooms('love'),1320)>count(rooms('love'),780),'Hotel did not light up in the evening');
      require(count(rooms('fire'),120)>0,'Firehall watch and response rooms went dark');
      const panes = mesh.groups.filter(group=>group.layer==='Assembly_Module_Windows');
      require(panes.some(g=>moduleLightOpacity(mesh.glass[g.glass+9])===1) &&
        panes.some(g=>moduleLightOpacity(mesh.glass[g.glass+9])<.9),'Privacy glazing and clear glazing did not keep their opacity');
      const canvas = document.createElement('canvas');
      canvas.style.width = canvas.style.height = '300px';
      document.body.append(canvas);
      const gl = canvas.getContext('webgl',{preserveDrawingBuffer:true}), renderer = createWebGLRenderer(gl);
      require(renderer,'The WebGL lighting shader did not link');
      const mock = meshBuilder(), circuit = {...all.find(c=>c.programme==='love'),
        samples:Array.from({length:96},(_,i)=>i>=72?255:0)};
      mock.mark('Assembly_Module_Windows','test',{moduleCircuit:circuit});
      mock.quad([0,-4,-4],[0,5,-4],[0,5,5],[0,-4,5],[.1,.1,.1],mock.glass,moduleLightAlpha(circuit.id,0,1));
      prepareModuleLights(mock);
      Object.assign(mock,{extent:8,H:8,siteLighting:{sky:[0,0,0],direction:[0,1,0],ambient:.15,direct:0,darkness:1,color:[1,1,1]}});
      uploadWebGLMesh(gl,renderer,mock);
      function draw(minute, dimmer) {
        updateModuleLights(mock,minute,dimmer);
        paintWebGL(canvas,gl,renderer,{az:0,el:.1,zoom:1,pan:0,panX:0},canvas,1);
        const pixel = new Uint8Array(4);
        gl.readPixels(150,150,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        require(gl.getError()===gl.NO_ERROR,'The renderer rejected the light table');
        return pixel[0];
      }
      const day = draw(720,1), evening = draw(1320,1), dimmed = draw(1320,0);
      require(evening > day + 70 && dimmed===day,'The clock or dimmer did not change the actual pane output');
      return all.length;
    }''')
    print(f"Verified {result} fitted room circuits, privacy glazing, dimming, and WebGL window glow.")
