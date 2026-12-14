'use strict';

const webSound = (() => {
  const controls = [...document.querySelectorAll('[data-scene-sound]')], storage = 'poly-nation-sound-enabled',
    buffers = new Map(), voices = new Map(), calls = new Map();
  let context, master, frame, interval, enabled = false, stride = 0, lastStep = -Infinity,
    lastMove = -Infinity, generation = 0, profiles = {};
  const presentationIntervals = {crowd:[7,18],district:[12,28],daycare:[16,35],line:[10,23],
    ride:[2,6],chain:[4,12],wake:[2.6,6.4]};
  fetch('assets/rationale/presentation-audio.json').then(response=>response.ok ? response.json() : {})
    .then(value=>{ profiles = value; }).catch(()=>{});

  function setLabels(label) {
    for (const control of controls) {
      control.querySelector('.scene-sound-state').textContent = label ?? (enabled ? 'On' : 'Off');
      control.setAttribute('aria-checked',String(enabled));
    }
  }

  function syncMixing() {
    if (enabled && frame) {
      master.gain.value = .76;
      interval ??= setInterval(mix,95);
    } else {
      if (master) master.gain.value = 0;
      clearInterval(interval);
      interval = null;
    }
  }

  async function toggle(value) {
    const turn = ++generation;
    if (!value) {
      enabled = false;
      syncMixing();
      silence();
      setLabels();
      try { localStorage.removeItem(storage); } catch {}
      return;
    }
    try {
      if (!context) {
        const Audio = window.AudioContext ?? window.webkitAudioContext;
        context = new Audio();
        master = context.createGain();
        master.gain.value = 0;
        const peak = context.createDynamicsCompressor();
        peak.threshold.value = -10;
        peak.ratio.value = 5;
        master.connect(peak).connect(context.destination);
      }
      await context.resume();
      if (turn !== generation) return;
      enabled = context.state === 'running';
      setLabels();
      if (!enabled) return;
      try { localStorage.setItem(storage,'1'); } catch {}
      syncMixing();
      mix();
    } catch { setLabels('Unavailable'); }
  }

  for (const control of controls) control.addEventListener('click',()=>toggle(!enabled));
  // A prior opt-in takes effect on the next gesture when the browser allows playback.
  document.addEventListener('pointerdown',event => {
    if (event.target.closest('[data-scene-sound]')) return;
    try { if (!enabled && localStorage.getItem(storage)==='1') toggle(true); } catch {}
  });

  function buffer(asset) {
    if (!buffers.has(asset)) buffers.set(asset,fetch('assets/sounds/'+asset+'.mp3')
      .then(response => {
        if (!response.ok) throw Error('Audio sample unavailable');
        return response.arrayBuffer();
      })
      .then(bytes=>context.decodeAudioData(bytes)).catch(()=>null));
    return buffers.get(asset);
  }

  function cueVoice(key,kind,position,levels,loop) {
    let voice = voices.get(key);
    if (!voice) {
      const f = context.createBiquadFilter(), g = context.createGain(), p = context.createStereoPanner();
      f.type = 'lowpass';
      f.connect(g).connect(p).connect(master);
      voice = { f,g,p,kind,loop,seen:0,source:null };
      g.gain.value = 0;
      voices.set(key,voice);
      buffer(SCENE_SOUND_SAMPLE[kind] ?? kind).then(audio => {
        if (voices.get(key)!==voice) return;
        if (!audio || !enabled) { discard(key,voice); return; }
        const source = voice.source = context.createBufferSource();
        source.buffer = audio;
        source.loop = loop;
        source.playbackRate.value = loop ? .96+Math.random()*.08 : .89+Math.random()*.21;
        source.connect(f);
        source.onended = () => discard(key,voice);
        source.start(0,loop ? Math.random()*audio.duration : 0);
        voice.fadeAt = loop ? Infinity : context.currentTime+Math.max(.1,audio.duration/source.playbackRate.value-.26);
      });
    }
    const time = context.currentTime, {listener,right} = frame,
      pan = levels.diffuse ? 0 : clamp(dot(sub(position,listener),right)/Math.max(3,audioDistance(position,listener)),-1,1)*.88;
    voice.seen = time;
    const phase = (key.charCodeAt(0)+key.length)*.31;
    const volume = loop ? levels.gain*(.87+.08*Math.sin(time*.37+phase)+.045*Math.sin(time*.73-phase)) : levels.gain;
    voice.g.gain.setTargetAtTime(time>=voice.fadeAt ? 0 : volume,time,.12);
    voice.f.frequency.setTargetAtTime(levels.cutoff,time,.16);
    voice.p.pan.setTargetAtTime(pan,time,.13);
  }

  function discard(key,voice) {
    if (voices.get(key)!==voice) return;
    voices.delete(key);
    voice.source?.stop();
    voice.source?.disconnect();
    voice.f.disconnect();
    voice.g.disconnect();
    voice.p.disconnect();
  }

  function silence() {
    for (const [key,voice] of voices) discard(key,voice);
    stride = 0;
    calls.clear();
  }

  function visible() {
    return frame && !document.hidden && frame.canvas.getClientRects().length &&
      (!frame.canvas.closest('#drLiveSite') ? document.getElementById('drLiveSite').hidden : true);
  }

  function mix() {
    if (!enabled || context.state!=='running') return;
    if (!visible()) {
      if (voices.size) silence();
      return;
    }
    frame.layout ??= sceneAudioLayout(frame.scene,frame.options.graph);
    const {layout,listener,scene,options} = frame, {mesh,motion,conditions} = scene,
      winter = conditions?.winter, blend = options.seasonMix ?? Number(Boolean(winter)),
      environment = { winter,seasonMix:blend, people:state.showPeople,wildlife:state.showAnimals,
        ride:options.rides ?? (document.getElementById('siteAnimateAttractions').checked || options.riding) },
      sources = [...layout.sources], time = context.currentTime, profile = profiles[options.slide]?.mix;
    for (const kind of ['river','canal']) {
      const p = audioNearest(listener,layout[kind]);
      if (p) sources.push({id:kind,kind,point:p});
    }
    const height = listener[1]-layout.origin[1], wind = clamp((height-7)/61,.13,.9),
      wet = conditions?.light?.weather?.precipitation==='rain';
    sources.push({id:'wind',kind:'wind',point:listener,level:wind});
    if (wet) sources.push({id:'rain',kind:'rain',point:listener,level:listener[1]<layout.roof &&
      Math.hypot(listener[0]-layout.origin[0],listener[2]-layout.origin[2])<layout.radius ? .18 : 1});
    for (const [i,route] of layout.daycare.entries()) {
      const centre = sampleDaycare(route,mesh.daycareTime ?? occupancy?.clock ?? time,2), p = [...centre.p];
      p[1] += .86;
      sources.push({id:'daycare-line/'+i,kind:'line',point:p,level:centre.travel==null ? .50 : 1});
    }
    if (environment.wildlife) {
      for (const a of occupancy?.animals ?? []) {
        if (a.active && SCENE_SOUNDS[a.kind]?.interval)
          sources.push({id:'animal/'+a.kind+'/'+a.i,kind:a.kind,point:audioWorldPoint(mesh.motionPlacement,a.p)});
      }
      for (const a of mesh.siteVisitorMotion?.walking.wildlife ?? []) {
        if (a.p?.length===3 && SCENE_SOUNDS[a.kind]?.interval)
          sources.push({id:'site-animal/'+a.kind+'/'+a.i,kind:a.kind,point:a.p});
      }
    }
    const dispatch = motion?.firehallCue;
    if (dispatch?.rendered > .2 && dispatch.rendered < dispatch.route.duration)
      addFirehallWake(sources,dispatch);
    if (motion && environment.people && blend<1) for (const route of mesh.canalSoundRoutes ?? [])
      sources.push({id:'wake/'+route.id,kind:'wake',point:siteCanalLifePose(route,motion.phase).p,level:.37*(1-blend)});
    const candidates = [];
    for (const source of sources) {
      let positioned = source;
      if (source.coaster!=null) {
        const coaster = motion.features.coasters.filter(Boolean)[source.coaster], pose = siteCoasterTrainPose(coaster,motion.phase);
        positioned = {...source,point:pose.car(0).p,level:pose.docked ? 0 : 1};
      }
      if (source.swing && mesh.swingRide) {
        const pose = renderedSwingPose(mesh.swingRide);
        positioned = {...source,point:audioWorldPoint(mesh.motionPlacement,swingRiderFrame(pose,0).point(1.3)),
          level:options.riding ? 1 : .73};
      }
      const levels = sceneAudioMix(positioned,layout,listener,environment);
      if (levels && profile) levels.gain *= profile[positioned.kind] ?? 1;
      if (levels?.gain>.003) candidates.push({ source:positioned, levels });
    }
    candidates.sort((a,b)=>b.levels.gain-a.levels.gain);
    const counts = {};
    let wildlifeVoices = [...voices.values()].filter(voice => !voice.loop).length;
    for (const {source,levels} of candidates) {
      const {id,kind,point} = source, interval = SCENE_SOUNDS[kind].interval ?? (profile && presentationIntervals[kind]);
      if (interval) {
        // Long independent intervals keep wildlife audible without turning the atrium into a chorus.
        const next = calls.get(id);
        if (voices.has(id)) cueVoice(id,kind,point,levels,false);
        else if (next != null && time>=next && wildlifeVoices<3) {
          cueVoice(id,kind,point,levels,false);
          wildlifeVoices++;
          calls.set(id,time+interval[0]+Math.random()*(interval[1]-interval[0]));
        } else if (next == null) calls.set(id,time+(kind==='ride' || kind==='wake' ? .15+Math.random()*2.5 : 1+Math.random()*6));
        continue;
      }
      counts[kind] = (counts[kind] ?? 0)+1;
      if (counts[kind] > (kind==='fountain' || kind==='district' ? 3 : 2)) continue;
      if (kind !== 'wind' && kind !== 'rain' && (counts.total = (counts.total ?? 0)+1)>12) continue;
      cueVoice(id,kind,point,levels,true);
    }
    for (const [key,voice] of voices) {
      if (time-voice.seen<.22) continue;
      if (time-voice.seen>1.1) discard(key,voice);
      else voice.g.gain.setTargetAtTime(0,time,.15);
    }
  }

  function addFirehallWake(sources,cue) {
    const shot = cue.route.state(cue.rendered);
    if (shot.wake) sources.push({id:'firehall-wake',kind:'wake',point:[shot.boat.p[0],shot.boat.level,shot.boat.p[1]]});
  }

  function listen(scene,camera,canvas,options = {}) {
    if (!scene?.placed) {
      if (frame?.canvas===canvas) {
        silence();
        frame = null;
        syncMixing();
      }
      return;
    }
    const {mesh} = scene;
    const basis = camera.basis ?? orbitBasis(camera);
    const listener = camera.eye ?? (() => {
      const {target,back,half} = modelProjection(mesh,camera,canvas.clientWidth/Math.max(1,canvas.clientHeight));
      return target.map((p,i)=>p+back[i]*half*1.73);
    })();
    if (!listener.every(Number.isFinite)) return;
    const layout = frame?.scene.mesh===mesh ? frame.layout : null;
    if (frame && frame.canvas!==canvas && voices.size) silence();
    frame = {scene,listener,right:basis.right,canvas,layout,options};
    if (enabled && interval == null) syncMixing();
  }

  function footsteps(before,after,materialAt) {
    if (!enabled || !visible() || !frame.layout) return;
    const distance = audioDistance(before,after), time = context.currentTime;
    if (distance>.9 || time-lastMove>1.1) stride = 0;
    if (distance<=.0001 || distance>.9) return;
    lastMove = time;
    stride += distance;
    if (stride<.67 || time-lastStep<.14) return;
    stride %= .67;
    lastStep = time;
    const {layout,scene} = frame, local = Math.hypot(after[0]-layout.origin[0],after[2]-layout.origin[2]),
      asset = materialAt?.(after) ?? (local<layout.radius*.81 ? 'step-wood' :
        scene.conditions?.winter && local>layout.radius+18 ? 'step-snow' : 'step-stone');
    buffer(asset).then(audio => {
      if (!audio || !enabled || !visible()) return;
      const step = context.createBufferSource(), gain = context.createGain(), pan = context.createStereoPanner();
      step.buffer = audio;
      step.playbackRate.value = .91+Math.random()*.19;
      gain.gain.value = .23+Math.random()*.06;
      pan.pan.value = Math.random()>.5 ? .10 : -.10;
      step.connect(gain).connect(pan).connect(master);
      step.onended = () => { step.disconnect(); gain.disconnect(); pan.disconnect(); };
      step.start();
    });
  }
  window.addEventListener('pagehide',silence);
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) silence(); });
  setLabels();
  return { listen,footsteps };
})();
