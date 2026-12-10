"""Exercise real looping audio, walking cues, and altitude attenuation in the web mixer."""

import os
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright
from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--disable-webgl'],
    )
    page = browser.new_page()
    errors = []
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.add_init_script("""(() => {
        sessionStorage.setItem('poly-nation-active-view','print');
        window.playedAudio = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
            playedAudio.push({loop:this.loop,duration:this.buffer.duration});
            return start.apply(this,args);
        };
    })()""")
    page.goto(url)
    page.wait_for_function('typeof webSound !== "undefined"')
    page.evaluate("""() => {
        const canvas = document.createElement('canvas');
        document.body.append(canvas);
        const mesh = {};
        const layout = {origin:[0,0,0],radius:30,roof:20,daycare:[],river:[],canal:[],
          sources:[{id:'fixture',kind:'fountain',point:[0,.4,0]}]};
        sceneAudioLayouts.set(mesh,layout);
        webSound.listen({mesh,placed:{},conditions:{}},{eye:[0,1.64,1],az:0,el:0},canvas);
        // Use the production toggle while the fixture stands in for a heavy 3D render.
        window.testSoundToggle = document.querySelector('#explorePhase [data-scene-sound]');
        document.body.append(testSoundToggle);
    }""")
    sound = page.locator('body > [data-scene-sound]')
    sound.click()
    expect(sound).to_have_attribute('aria-pressed','true')
    page.wait_for_function('playedAudio.some(entry => entry.loop && entry.duration>10)')
    page.evaluate("""async () => {
        await new Promise(resolve => setTimeout(resolve,1200));
        for (let i=0;i<8;i++)
            webSound.footsteps([0,0,i/10],[0,0,(i+1)/10],()=> 'step-wood');
    }""")
    page.wait_for_function('playedAudio.some(entry => !entry.loop && entry.duration<.7)')
    sound.click()
    expect(sound).to_have_attribute('aria-pressed','false')
    assert page.evaluate("""() => {
        const layout={origin:[0,0,0],radius:20,roof:20}, flags={people:true};
        const near = sceneAudioMix({kind:'district',point:[22,0,0]},layout,[22,2,0],flags);
        const high = sceneAudioMix({kind:'district',point:[22,0,0]},layout,[22,80,0],flags);
        return near.gain>high.gain && near.cutoff>high.cutoff && !near.diffuse && high.diffuse &&
            sceneAudioMix({kind:'spray',point:[22,0,0]},layout,[22,2,0],{winter:true})===null &&
            sceneAudioMix({kind:'fountain',point:[0,0,0]},layout,[0,70,0],{})===null;
    }""")
    assert not errors, errors
    browser.close()

print('Web decodes and plays the spatial loop and footsteps, and attenuates the high view.')
