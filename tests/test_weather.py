"""Exercise the shared weather selection and both precipitation paths in the renderer."""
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
    page.wait_for_function('siteRockiesProfile?.naturalWidth > 0')
    page.evaluate('''() => {
      const check = (condition,error) => { if (!condition) throw Error(error); };
      const design=structuredClone(POLY_NATION_DEFAULT_PROJECT);
      design.site.sunTime=780;
      delete design.site.weather;
      restoreProjectInputs(design);
      check(siteWorkspace.exportDesign().weather==='clear','Older projects did not default to clear.');
      const controls=['siteWeather','renderWeather','exploreWeather'];
      const select=(id,key)=>{
        $(id).value=key;
        $(id).dispatchEvent(new Event('change'));
        check(controls.every(name=>$(name).value===key) && exportProjectData().site.weather===key,
          'The weather choice did not follow across modes and into the project.');
        return siteWorkspace.renderConditions(780).light;
      };
      const clear=select('siteWeather','clear'), overcast=select('renderWeather','overcast'),
        partly=select('siteWeather','partly'), windy=select('exploreWeather','windy'),
        rain=select('exploreWeather','precipitation');
      check(overcast.direct<partly.direct && partly.direct<clear.direct &&
        windy.weather.wind>2 && !windy.weather.precipitation && rain.weather.precipitation==='rain',
        'Preset sky, wind or light settings did not differ.');
      const exported=exportProjectData();
      exported.site.season='winter';
      restoreProjectInputs(exported);
      const snow=siteWorkspace.renderConditions(780).light;
      check(snow.weather.precipitation==='snow' && controls.every(id=>$(id).selectedOptions[0].text.includes('Snow')),
        'Changing the season did not carry precipitation from rain to snow.');
      const mesh={...meshBuilder(),H:10,extent:15,orbitPivot:[0,0,0]};
      mesh.mark('Assembly_Greenhouse_Glazing');
      mesh.quad([-6,7,-6],[-6,7,6],[6,7,6],[6,7,-6],rgb('#accbce'),mesh.glass,.3);
      const cover=siteWeatherCover(mesh), mid=cover.size/2;
      check(cover.depth[mid*cover.size+mid]===7 && !Number.isFinite(cover.depth[0]),
        'The weather map did not register the atrium glass roof.');
      const drops = light=>{
        mesh.siteLighting=light;
        let collected=0;
        siteWeatherDrops(mesh,[0,9,0],.6,1,true,13,(point,tail)=>{
          const [x,y,z]=point;
          check(y>=7 || Math.abs(x)>5.6 || Math.abs(z)>5.6,'Precipitation fell below the glass roof.');
          check(Boolean(tail)===(light.weather.precipitation==='rain'),'Particulates need rain streaks or snow points.');
          collected++;
        });
        check(collected>100,'The site has insufficient visible precipitation.');
      };
      drops(rain);
      drops(snow);
      const canvas=document.createElement('canvas');
      canvas.style.cssText='width:300px;height:300px';
      document.body.append(canvas);
      const gl=canvas.getContext('webgl',{preserveDrawingBuffer:true}), renderer=createWebGLRenderer(gl);
      uploadWebGLMesh(gl,renderer,mesh);
      const camera={eye:[0,12,14],az:Math.PI/2,el:0,fov:60};
      const render=light=>{
        mesh.siteLighting=light;
        paintWebGL(canvas,gl,renderer,camera,canvas,1);
        check(gl.getError()===gl.NO_ERROR && renderer.weatherSky,'The WebGL sky pass did not render.');
        const sky=new Uint8Array(4);
        gl.readPixels(100,260,1,1,gl.RGBA,gl.UNSIGNED_BYTE,sky);
        return [...sky];
      };
      const blue=render(clear), grey=render(overcast);
      check(blue.join()!==grey.join(),'Clear and overcast should produce distinct sky pixels.');
      render(rain);
      render(snow);
      check(renderer.weatherDrops,'The WebGL precipitation pass did not render.');
      const horizon = (light, placed) => {
        mesh.siteLighting = light;
        mesh.siteDatum = placed ? 1055 : undefined;
        const view = {back:[-1,0,0],right:[0,0,1],up:[0,1,0],half:.17,perspective:true,aspect:1,target:[0,120,0]};
        drawWebWeatherSky(gl,renderer,view,0);
        const pixels = new Uint8Array(canvas.width*4);
        gl.readPixels(0,Math.floor(canvas.height/2),canvas.width,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        return pixels;
      }, difference = (a,b) => a.reduce((sum,value,i)=>sum+Math.abs(value-b[i]),0);
      const clearRidge = difference(horizon(clear,true),horizon(clear,false)),
        stormRidge = difference(horizon(rain,true),horizon(rain,false));
      check(gl.getError()===gl.NO_ERROR && renderer.weatherSky.ridge && clearRidge>100 && stormRidge<clearRidge*.35,
        'The western ridge should be visible in a clear view and fade in precipitation.');
    }''')
    print('Verified all five presets, shared settings, seasonal rain and snow, shelter, and GPU rendering.')
