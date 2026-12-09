'use strict';

// The placement preview rotates each floor's inventory through its eligible bays.
function dockStudySlots(placed, point, bearing) {
  const foot = dockFootRadius(placed);
  return placed.slots.filter(slot=>!slot.blocked && !slot.siteCanalLookout)
    .map(slot=>({
      id:slot.i, floor:slot.f, angle:slot.angle+bearing,
      point:point([foot*Math.cos(slot.angle),buildStorey(placed,slot.f).base,foot*Math.sin(slot.angle)]),
      use:slot.p !== EMPTY || slot.use === 'retail' ? 'module' : slot.use,
      color:PROGRAMS[slot.p]?.color ?? '#b19367'
    }));
}

function dockStudyFloors(slots) {
  const floors = new Map();
  for (const slot of slots) {
    if (!floors.has(slot.floor)) floors.set(slot.floor,[]);
    floors.get(slot.floor).push(slot);
  }
  return [...floors.values()];
}

function dockStudyFixture(layer) {
  return /^(?:Studio_Cassette_|Site_Module_Terrace_Lighting$|Site_Winter_Module_Patio_|Assembly_Module_Laundry)/.test(layer);
}

function dockStudyVertices(floors, shapes, option) {
  const batch = meshBuilder();
  for (const floor of floors) {
    for (const [i, slot] of floor.entries()) {
      const source = floor[(i+option)%floor.length], c = Math.cos(slot.angle), s = Math.sin(slot.angle);
      for (const [[x,y,z],[w,h,d],finish] of shapes.forms[source.use] ?? []) {
        const [px,py,pz] = slot.point;
        batch.box(px+c*x-s*z,py+y-h/2,pz+s*x+c*z,d,h,w,slot.angle,
          rgb(finish==='programme' ? source.color : shapes.finishes[finish]));
      }
    }
  }
  return new Float32Array(batch.solid);
}

// Keep the untouched renderer batches in place and draw through the gaps left by the fitted cassettes.
function dockStudyRanges(mesh) {
  return Object.fromEntries(['solid','lines','glass'].map(kind=>{
    const ranges = [];
    let start = 0;
    for (const [index,group] of mesh.groups.entries()) {
      if (group.presentationCassette?.study !== true && !dockStudyFixture(group.layer)) continue;
      const end = mesh.groups[index+1]?.[kind] ?? mesh[kind].length;
      if (end <= group[kind]) continue;
      if (group[kind]>start) ranges.push([start,group[kind]]);
      start = end;
    }
    if (start<mesh[kind].length) ranges.push([start,mesh[kind].length]);
    return [kind,ranges];
  }));
}
