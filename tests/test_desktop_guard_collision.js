'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../desktop/baker/scene.js'), 'utf8');
const groundSource = fs.readFileSync(path.join(__dirname, '../src/explore-ground.js'), 'utf8');
const context = vm.createContext({
  Blob, TextEncoder, RENDER_SURFACE: {}, CORE_ROOM_DOOR: 'Assembly_Core_Room_Door', RIDE_LENS: 2,
  clamp: (x, a, b) => Math.min(b, Math.max(a, x)), moduleLightOpacity: alpha => alpha
});
vm.runInContext(groundSource, context);
vm.runInContext(source.replace(/\nbakeDesktopProject\(\);\s*$/, ''), context);

test('the native geometry transfer sends bounded pieces in file order', async () => {
  const limit = 8 << 20;
  const header = Uint8Array.of(1, 2, 3), vertices = new Uint8Array(limit + 1);
  vertices[limit] = 7;
  const pieces = [];
  await context.writeDesktopGeometry([header, vertices], (chunk, offset, total) => {
    assert.equal(total, limit + 4);
    pieces.push([offset, chunk.byteLength, chunk[0]]);
  });
  assert.deepEqual(pieces, [[0, 3, 1], [3, limit, 0], [limit + 3, 1, 7]]);
});

function verticalPane(left, right) {
  return [[left, .1, 0], [right, .1, 0], [right, 1.1, 0], [left, .1, 0], [right, 1.1, 0], [left, 1.1, 0]];
}

async function bakeSurfaces(...panes) {
  const mesh = { solid: [], glass: [], renderSurfaces: { solid: [], glass: [] }, groups: [] };
  for (const [layer, points, normal = [0, 0, 1], { kind = 'glass', ...group } = {}] of panes) {
    mesh.groups.push({ layer, name: 'Fixture', solid: mesh.solid.length, glass: mesh.glass.length, ...group });
    mesh[kind].push(...points.flatMap(point => [...point, ...normal, .7, .7, .7, kind === 'glass' ? .4 : 1]));
  }
  const { geometry, twoSidedGuardNodes } = context.desktopScene([mesh], [0, 0, 0], () => style => [style, 0, false]);
  const bytes = await new Blob(geometry).arrayBuffer(), buffer = new DataView(bytes);
  const size = buffer.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(bytes.slice(20, 20 + size)));
  return { mesh, gltf, buffer, binStart: 28 + size, twoSidedGuardNodes: Array.from(twoSidedGuardNodes) };
}

test('vertical guard glass is physically collidable and remains translucent in Studio', async () => {
  const layers = ['Assembly_Atrium_Edge_Railings_L2', 'Assembly_Atrium_Bridges',
    'Assembly_Atrium_Stair_L3', 'Assembly_Atrium_Canal_Stair_L2', 'Assembly_Lobby_Galleries',
    'Swing_Boarding_Platform_Railing', 'Site_Canal_Atrium_Landing_Guards', 'Assembly_Module_Dock_Threshold_Guards_L2'];
  for (const layer of layers) {
    const { gltf, twoSidedGuardNodes } = await bakeSurfaces([layer, verticalPane(0, 1)]);
    assert.match(gltf.nodes[0].name, /^PN_Solid_/, layer);
    assert.equal(gltf.materials[0].alphaMode, 'BLEND', layer);
    assert.deepEqual(twoSidedGuardNodes, [gltf.nodes[0].name], layer);
  }
});

test('an intentional opening in a guard remains empty in the physical mesh', async () => {
  const points = [...verticalPane(0, 1), ...verticalPane(2.5, 3.5)];
  const { gltf, buffer, binStart } = await bakeSurfaces(['Assembly_Atrium_Edge_Railings_L2', points]);
  const position = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
  const view = gltf.bufferViews[position.bufferView];
  assert.match(gltf.nodes[0].name, /^PN_Solid_/);
  assert.equal(position.count, points.length);
  const x = points.map((_, i) =>
    buffer.getFloat32(binStart + view.byteOffset + position.byteOffset + i * view.byteStride, true));
  assert.deepEqual(x, points.map(point => point[0]));
});

test('unrelated, horizontal and animated glass keep their prior collision rules', async () => {
  const floor = [[0, 0, 0], [0, 0, 1], [1, 0, 0]];
  const fixtures = [
    ['Assembly_Atrium_Bridges', floor, [0, 1, 0], {}, 'Visual'],
    ['Assembly_Atrium_Walkway_Glass', floor, [0, 1, 0], {}, 'Solid'],
    ['Assembly_Atrium_Walkway_Glass_Soffit', floor, [0, -1, 0], {}, 'Visual'],
    ['Assembly_Atrium_Art', verticalPane(0, 1), [0, 0, 1], {}, 'Visual'],
    ['Assembly_Atrium_Edge_Railings_L2', verticalPane(0, 1), [0, 0, 1], { nativeMotion: 'moving' }, 'Visual']
  ];
  for (const [layer, points, normal, group, kind] of fixtures) {
    const { gltf, twoSidedGuardNodes } = await bakeSurfaces([layer, points, normal, group]);
    assert.match(gltf.nodes[0].name, new RegExp(`^PN_${kind}_`), layer);
    assert.deepEqual(twoSidedGuardNodes, [], layer);
  }
});

test('two-sided guard nodes contain only guard glass', async () => {
  const { gltf, twoSidedGuardNodes } = await bakeSurfaces(
    ['Assembly_Atrium_Bridges', verticalPane(0, 1)],
    ['Assembly_Core_Glazing', verticalPane(2.5, 3.5)]
  );
  assert.equal(gltf.nodes.length, 2);
  assert.equal(gltf.nodes.filter(node => node.name.startsWith('PN_Solid_')).length, 2);
  const [guard] = twoSidedGuardNodes;
  assert.equal(twoSidedGuardNodes.length, 1);
  const node = gltf.nodes.find(node => node.name === guard);
  const position = gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION];
  assert.equal(position.min[0], 0);
  assert.equal(position.max[0], 1);
});

test('solid moat, lookout and module approach guards enter the native collision mesh', async () => {
  const fixtures = [['Site_Moat_Guards', 'Solid'], ['Site_Canal_Lookout_Guards', 'Solid'],
    ['Assembly_Module_Dock_Threshold_Guards_L2', 'Solid'], ['Site_Canal_Lookout_Frame', 'Visual']];
  for (const [layer, kind] of fixtures) {
    const { gltf, twoSidedGuardNodes } = await bakeSurfaces([layer, verticalPane(0, 1), [0, 0, 1], { kind: 'solid' }]);
    assert.match(gltf.nodes[0].name, new RegExp(`^PN_${kind}_`), layer);
    assert.deepEqual(twoSidedGuardNodes, [], layer);
  }
});

test('public approaches and open balcony floors support walking in both viewers', async () => {
  const floor = [[0, 0, 0], [0, 0, 1], [1, 0, 0]];
  const fixtures = [
    ['Site_Access_Mapped_Path_Tie', 'solid'], ['Site_Public_Realm_Parcel_Path_Rooms', 'solid'],
    ['Site_District_Paths', 'solid'], ['Site_District_Pedestrian_Bridge_Approaches', 'solid'],
    ['Site_Attraction_Fitted_Gangway', 'solid'], ['Site_Attraction_Bank_Path', 'solid'],
    ['Site_Infinite_Rinse_Court', 'solid'], ['Site_Infinite_Rinse_Pad', 'solid'],
    ['Site_Infinite_Rinse_Winter_Practice_Ice', 'solid'],
    ['Roof_Retail_Floor', 'solid'], ['Roof_Retail_Threshold', 'solid'], ['Module_Balconies_L2_love', 'solid'],
    ['Site_Canal_Lookout_Glazing', 'glass'], ['Site_Canal_Lookout_Glazing', 'solid'],
    ['Site_Canal_Atrium_Walk_On_Glass', 'glass']
  ];
  for (const [layer, kind] of fixtures) {
    const { mesh, gltf, twoSidedGuardNodes } = await bakeSurfaces([layer, floor, [0, 1, 0], { kind }]);
    assert.equal(context.exploreGround(mesh).surface(.25, .25, 0), 0, layer);
    assert.match(gltf.nodes[0].name, /^PN_Solid_/, layer);
    assert.deepEqual(twoSidedGuardNodes, [], layer);
  }
});

test('fixed glass stops visitors at the vestibule sides and leaves the doorway clear', async () => {
  const { mesh, gltf, twoSidedGuardNodes } = await bakeSurfaces(
    ['Site_Canal_Atrium_Dock_Vestibule', [...verticalPane(0, 1), ...verticalPane(2.5, 3.5)]],
    ['Site_Canal_Atrium_Public_Door', verticalPane(1, 2.5)]
  );
  const ground = context.exploreGround(mesh);
  assert.equal(ground.blocked(.5, 0, 0), true);
  assert.equal(ground.blocked(1.75, 0, 0), false);
  assert.equal(gltf.nodes.filter(node => node.name.startsWith('PN_Visual_')).length, 1);
  assert.equal(twoSidedGuardNodes.length, 1);
  assert.match(twoSidedGuardNodes[0], /^PN_Solid_/);
});

test('a rising beam blocks its low end and leaves the route underneath its high end clear', async () => {
  const triangle = [[476.66058,1.84965,-188.64475], [476.96543,2.14940,-188.69072], [472.12021,7.18921,-187.96006]];
  const { mesh } = await bakeSurfaces(['Site_Attraction_Canal_Swing_Structure', triangle, [0, 0, 1], { kind: 'solid' }]);
  const ground = context.exploreGround(mesh);
  assert.equal(ground.blocked(476.67, -188.64, .9322), true);
  assert.equal(ground.blocked(473.635993, -188.292341, .9322), false);
});
