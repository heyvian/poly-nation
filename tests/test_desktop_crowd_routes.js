'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.join(__dirname, '..');
const context = vm.createContext({
  TAU: 2 * Math.PI,
  sub: (a,b) => a.map((x,i)=>x-b[i]),
  drawingMix: (a,b,t) => a.map((x,i)=>x+(b[i]-x)*t),
  clamp: (x,a,b) => Math.min(b,Math.max(a,x))
});
for (const name of ['src/atrium-envelope.js','desktop/baker/life.js']) {
  const source = fs.readFileSync(path.join(root,name),'utf8');
  vm.runInContext(source,context,{filename:name});
}
const { desktopCrowdNavigation, desktopVisitorFloor } = context;

function bake(nodes, edges, ground) {
  const graph = { nodes:nodes.map(([p,kind='corridor'],id)=>({p,id,kind,width:2.3})), edges:nodes.map(()=>[]) };
  for (const [a,b,route,kind='walk'] of edges) graph.edges[a].push({to:b,kind,path:route});
  graph.reachable = new Set(graph.nodes.map(node=>node.id));
  return desktopCrowdNavigation({mesh:{}},graph,p=>p,ground);
}

const flat = {surface:()=>0, blocked:()=>false};
const xyz = (array,i) => Array.from(array.slice(i*3,i*3+3));
const unpack = array => Array.from({length:array.length/3},(_,i)=>xyz(array,i));

test('retains the verified arc rather than shortcutting through the obstacle', () => {
  const path = Array.from({length:33},(_,i)=>[1.55*Math.cos(Math.PI*i/32),0,1.55*Math.sin(Math.PI*i/32)]);
  const ground = {surface:()=>0, blocked:(x,z,y,radius)=>Math.hypot(x,z)<.72+radius};
  const result = bake([[path[0]],[path.at(-1)]],[[0,1,path]],ground);
  assert.equal(result.links.length,1);
  const points = unpack(result.links[0][4]);
  assert.equal(points.length,path.length);
  assert.ok(points.every((p,i)=>Math.hypot(...context.sub(p,path[i]))<.0001));
  assert.equal(desktopVisitorFloor(ground,'walk')([points[0],points.at(-1)]),null);
  assert.ok(desktopVisitorFloor(ground,'walk')(points));
});

test('shares fitted junctions and refuses an unchecked tie across a wall', () => {
  const origin = [0,0,0], junction = [3,0,0], left = [2.4,0,2.2], right = [5,0,1];
  const ground = {...flat,blocked:(x,z,y,radius)=>Math.abs(x-3.45)<radius+.025 && z<1.3};
  const result = bake([[origin],[junction],[left],[right]],[
    [0,1,[origin,junction]], [1,2,[[3,0,.3],left]], [1,3,[[3.9,0,.5],right]]
  ],ground);
  assert.deepEqual(Array.from(result.links,([a,b])=>[a,b]),[[0,1],[1,2]]);
  assert.deepEqual(Array.from(result.links[0][4].slice(-3)),xyz(result.links[1][4],0));
  assert.deepEqual(xyz(result.nodes[1],0),xyz(result.links[1][4],0));
});

test('checks support along the link and wheelchair fit on the exported height', () => {
  const a = [0,0,0], b = [2,0,0], route = [[0,1,[a,b]]];
  const gap = {...flat,surface:x=> x> .75 && x < 1.10 ? null : 0};
  assert.equal(bake([[a],[b]],route,gap).links.length,0);
  const raised = {...flat,surface:(x,z,y,up,down,wheels)=>wheels ? .055 : 0};
  assert.equal(bake([[a],[b]],route,raised).links[0][2],0);
  assert.equal(bake([[a],[b]],route,flat).links[0][2],1);
  assert.equal(bake([[a],[b]],[[0,1,[a,b],'stairs']],flat).links[0][2],0);
});

test('tests bicycle wheel supports and the elongated bike clearance', () => {
  const short = [[0,0,0],[.25,0,0]], method = kind=>desktopVisitorFloor({
    ...flat,blocked:(x,z,y,radius)=>Math.abs(x-.97)<radius
  },kind)(short);
  assert.ok(method('walk'));
  assert.equal(method('cycle'),null);
  const narrow = {...flat,surface:x=>x < -.48 ? null : 0};
  assert.ok(desktopVisitorFloor(narrow,'chair')(short));
  assert.equal(desktopVisitorFloor(narrow,'cycle')(short),null);
});

test('finds distinct off-lane slots for an activity and leaves transit open', () => {
  const start = [0,0,0], finish = [3,0,0];
  const result = bake([[start],[finish,'room']],[[0,1,[start,finish]]],flat);
  const slots = Array.from(result.activitySlots[1]);
  assert.ok(slots.length>=2);
  assert.equal(result.activitySlots[0],undefined);
  const positions = slots.map(slot=>Array.from(slot.path.slice(-3)));
  for (const [i,slot] of slots.entries()) {
    assert.deepEqual(xyz(slot.path,0),finish);
    assert.ok(slot.rolling);
    assert.ok(desktopVisitorFloor(flat,'chair')(unpack(slot.path),true));
    assert.ok(positions.slice(0,i).every(p=>Math.hypot(...context.sub(p,positions[i]))>.90));
  }
});

test('uses the connected swing approach to fit the tower queue', () => {
  const start = [0,0,0], finish = [3,0,0], anchor = [3.62,0,0];
  const result = bake([[start],[finish],[anchor,'swing']],[[0,1,[start,finish]],[1,2,[finish,anchor],'swing']],flat);
  assert.equal(result.rideNodes['tower-swings'],1);
  const slots = result.activitySlots[1];
  assert.ok(slots.length>=1);
  assert.ok(slots.every(slot=>Math.hypot(...context.sub(slot.path.slice(-3),anchor))<=1.77));
});
