'use strict';

// Schematic occupancy, sampled every fifteen minutes in the project's local
// clock. Individual room circuits vary with the project seed.
const MODULE_LIGHT_SAMPLES = 96;
const MODULE_LIGHT_TEXTURE_WIDTH = 256;
const MODULE_LIGHT_KIND = { window:0, lens:1, pool:2 };
const MODULE_LIGHT_HOURS = {
  love: [[8,11,0.44],[16,20,0.70],[20,26,0.92],[26,30,0.28]],
  senior: [[6,10,0.80],[10,17,0.49],[17,22,0.89],[22,24,0.27]],
  day: [[7,17.5,0.92],[17.5,19,0.25]],
  fire: [[0,6,0.30],[6,20,0.83],[20,24,0.44]],
  rinse: [[6.5,9,0.45],[9,18,0.91],[18,21,0.49]],
  retail: [[9,19,0.88],[19,21,0.43]]
};

function moduleLightCircuit(slot, plan, zone, index, seed) {
  const rng = random((dockDesignSeed(seed,slot) ^ Math.imul(index+1,0x8f1bbcdc)) >>> 0),
    { use } = zone, { program } = plan, warm = program === 'love' || program === 'senior' || use === 'sauna',
    color = rgb(warm ? ['#ffcd94','#ffdeb2','#ffd6a1'][Math.floor(rng()*3)] :
      ['#fff0cf','#fff6e8','#ffe9be'][Math.floor(rng()*3)]);
  let hours = MODULE_LIGHT_HOURS[program] ?? MODULE_LIGHT_HOURS.retail;
  if (use === 'bed' || use === 'bunk')
    hours = program === 'love' ? [[8,11,.52],[19,25,.82],[25,28,.27]] :
      [[6,8.7,.72],[19,23,.66]];
  if (use === 'nap') hours = [[7,11,.55],[11,15,.18],[15,17.5,.53]];
  if (['bath','locker','storage','cubbies'].includes(use))
    hours = hours.map(([a,b,level])=>[a,b,level*(use === 'storage' ? .38 : .64)]);
  if (['pumps','filters','pilot-plant','gear'].includes(use)) hours = [[0,6,.44],[6,20,.75],[20,24,.54]];
  if (use === 'sauna' || use === 'steam') hours = [[10,16,.49],[16,22.5,.86]];
  const offset = (rng()-.5)*(program === 'day' ? .45 : 1.65),
    preference = rng()*.47-.24, phase = rng()*TAU, strength = .77+.23*rng(),
    samples = Array.from({ length:MODULE_LIGHT_SAMPLES }, (_,i) => {
      const h = i/4-offset;
      const load = Math.max(...hours.map(([a,b,peak])=>{
        const t = mod(h-a,24), duration = b-a;
        // A full-day pair of adjoining periods must not drop to zero at midnight.
        return peak*clamp(Math.min(t+.20,duration-t+.20)*3.4,0,1);
      }));
      const variation = Math.sin(i*TAU/19+phase)*.12 + Math.sin(i*TAU/11+phase*2)*.075;
      const setting = clamp((load+preference+variation-.28)*2.2,0,1)*clamp(load*4,0,1);
      return Math.round(255*strength*setting);
    });
  return { id:slot.i*8+index, programme:program, use, color, samples };
}

function moduleLightValue(circuit, minute) {
  const at = mod(minute,1440)*MODULE_LIGHT_SAMPLES/1440, i = Math.floor(at), blend = at-i;
  return ((1-blend)*circuit.samples[i]+blend*circuit.samples[(i+1)%MODULE_LIGHT_SAMPLES])/255;
}

// Keep the existing ten-float scene layout. Negative alpha holds a circuit and
// surface type plus the pane's original opacity. GLB writes the decoded opacity.
const moduleLightAlpha = (id, kind, opacity) => -1 - (4*id+kind) - opacity/2;
const moduleLightCode = value => Math.floor(-1-value);
const moduleLightOpacity = value => value < 0 ? 2*(-1-value-moduleLightCode(value)) : value;

function prepareModuleLights(mesh) {
  const circuits = new Map();
  let end = -1;
  for (const {pick} of mesh.groups) if (pick?.moduleCircuit) {
    const circuit = pick.moduleCircuit;
    circuits.set(circuit.id,circuit);
    end = Math.max(end,circuit.id);
  }
  if (!circuits.size) return;
  const width = MODULE_LIGHT_TEXTURE_WIDTH, rows = Math.ceil((end+1)/width);
  mesh.moduleLights = { circuits, width, rows, output:new Uint8Array(width*rows*4), revision:0 };
}

function updateModuleLights(mesh, minute, dimmer = 1) {
  const light = mesh.moduleLights;
  if (!light) return;
  const clock = Math.floor(minute);
  if (light.minute === clock && light.dimmer === dimmer) return;
  light.minute = clock;
  light.dimmer = dimmer;
  for (const {id,color,samples} of light.circuits.values()) {
    for (let i=0;i<3;i++) light.output[id*4+i] = Math.round(color[i]*255);
    light.output[id*4+3] = Math.round(moduleLightValue({samples},clock)*dimmer*255);
  }
  light.revision++;
}

function drawModuleLightFittings(mesh, local, plan, circuits, reference, cutPlan) {
  const { box, point } = local, apron = DOCK_ENTRY.finish, neutral = rgb('#d7cdc0'),
    lens = rgb('#d9cfc0'), floor = rgb('#f7d8ac'), across = (plan.inside + plan.aisleEdge)/2;
  for (const [i,zone] of plan.zones.entries()) {
    const circuit = circuits[i], span = zone.end-zone.start;
    if (span < .40) continue;
    const count = Math.max(1, Math.round(span/4.4));
    for (let n=0;n<count;n++) {
      const along = zone.start + span*(n+.5)/count,
        y = Math.min(plan.ceiling,moduleRoofAt(plan.form,plan.ceiling,along))-.12;
      if (!cutPlan) {
        mesh.mark('Module_Lighting_Housing',reference);
        box(across,along,y,.22,.36,.095,neutral);
        mesh.mark('Module_Lighting_Lens',reference,{ moduleCircuit:circuit });
        mesh.quad(point(across-.086,along-.147,y-.003),point(across+.086,along-.147,y-.003),
          point(across+.086,along+.147,y-.003),point(across-.086,along+.147,y-.003),lens,mesh.glass,
          moduleLightAlpha(circuit.id,MODULE_LIGHT_KIND.lens,.95));
      }
      const side = Math.min(1.04,(plan.inside-plan.aisleEdge)*.47), run = Math.min(1.68,span*.44/count);
      const center = point(across,along,apron+.012),
        at = a => point(across+side*Math.cos(a),along+run*Math.sin(a),apron+.012);
      mesh.mark('Module_Lighting_Pool',reference,{ moduleCircuit:circuit });
      const opacity = [.32,0,0].map(a=>moduleLightAlpha(circuit.id,MODULE_LIGHT_KIND.pool,a));
      for (let k=0;k<10;k++)
        mesh.tri(center,at(k*TAU/10),at((k+1)*TAU/10),floor,mesh.glass,opacity);
    }
  }
}
