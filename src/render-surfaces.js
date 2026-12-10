'use strict';

// The renderer adds world-scale finishes without tessellating the terrain or replacing the selected material colours.
const RENDER_SURFACE = {
  grass: 1, paving: 2, concrete: 3, timber: 4, steel: 5, roof: 6, snow: 7,
  water: 8, foliage: 9, glass: 10, masonry: 11, sheet: 12, verticalTimber: 13, horizontalTimber: 14
};
const RENDER_SURFACE_SIZE = 128;
const RENDER_SURFACE_ROWS = 16;
let renderSurfaceAtlas;

// Each repeatable tile stores larger colour variation and fine grain in separate channels.
function getRenderSurfaceAtlas() {
  if (renderSurfaceAtlas) return renderSurfaceAtlas;
  const size = RENDER_SURFACE_SIZE, data = new Uint8Array(size ** 2 * RENDER_SURFACE_ROWS * 4),
    hash = (x, y, seed) => {
      const n = Math.imul(x + 67 * seed, 374761393) ^ Math.imul(y + 79 * seed, 668265263);
      return ((Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) / 4294967295) - 0.5;
    },
    noise = (u, v, columns, rows, seed) => {
      const x = u * columns, y = v * rows, i = Math.floor(x), j = Math.floor(y),
        a = x - i, b = y - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b),
        h = (dx, dy) => hash((i + dx) % columns, (j + dy) % rows, seed),
        low = h(0,0) * (1-s) + h(1,0) * s, high = h(0,1) * (1-s) + h(1,1) * s;
      return low * (1-t) + high * t;
    };
  for (let id = 0; id < RENDER_SURFACE_ROWS; id++) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, n = (a,b,seed = 0) => noise(u,v,a,b,id * 3 + seed),
        spots = hash(x,y,id), clouds = 0.7*n(5,5) + 0.4*n(12,12,1);
      let patch = clouds, grain = 0.55*spots;
      switch (id) {
        case RENDER_SURFACE.grass:
          patch = clouds * 1.55 + n(22,19,2) * 0.48;
          grain = 0.47*n(52,76,1) + 0.40*n(78,23,2) + 0.34*spots;
          break;
        case RENDER_SURFACE.paving:
          patch = clouds * 0.82 + n(7,30,2)*0.12;
          grain = 0.68*n(77,75,1) + (spots > 0.44 ? 0.39 : spots < -0.40 ? -0.39 : 0.15*spots);
          break;
        case RENDER_SURFACE.concrete:
        case RENDER_SURFACE.masonry:
          patch = clouds + 0.33*n(15,26,1);
          grain = 0.58*n(67,63,1) + (spots < -0.41 ? -0.30 : 0.20*spots);
          break;
        case RENDER_SURFACE.timber: {
          const w = v*TAU*19 + n(4,7)*3.4 + n(12,13,1)*0.55;
          patch = 0.29*Math.sin(w) + n(5,18,2)*0.48;
          grain = 0.17*Math.sin(3*w) + 0.48*n(9,76,2) + 0.15*spots;
          break;
        }
        case RENDER_SURFACE.verticalTimber:
        case RENDER_SURFACE.horizontalTimber: {
          const vertical = id === RENDER_SURFACE.verticalTimber,
            plank = (vertical ? u : v) * 12, seam = Math.min(plank % 1, 1 - plank % 1),
            wood = (across,along,seed) => vertical ? n(across,along,seed) : n(along,across,seed),
            growth = wood(44,3,1) + .38*wood(25,6,2), tone = hash(Math.floor(plank),0,1);
          patch = .39*growth + .36*tone - .44*Math.max(0,1-seam*13);
          grain = .26*wood(76,8,2) + .15*spots;
          break;
        }
        case RENDER_SURFACE.steel:
          patch = clouds*0.47;
          grain = 0.40*n(15,78,2) + 0.27*spots;
          break;
        case RENDER_SURFACE.sheet:
          patch = n(6,14)*0.30 + Math.cos(TAU*v*13)*0.19;
          grain = 0.31*n(9,75,2) + 0.16*spots;
          break;
        case RENDER_SURFACE.roof:
          patch = clouds*0.91;
          grain = 0.78*n(49,65,1) + 0.48*spots;
          break;
        case RENDER_SURFACE.snow:
          patch = clouds*0.89 + n(19,23,2)*0.18;
          grain = n(63,65,2)*0.36 + (spots > 0.46 ? 0.38 : 0.18*spots);
          break;
        case RENDER_SURFACE.water:
          patch = 0.16*Math.sin(TAU*(u*2+v*8) + n(5,5)*4.9) + n(6,20,2)*0.57;
          grain = 0.14*Math.sin(TAU*(u*3-v*15) + 3.8*n(9,8,2));
          break;
        case RENDER_SURFACE.foliage:
          patch = clouds * 1.05;
          grain = 0.62*n(51,69,1) + 0.23*spots;
          break;
        case RENDER_SURFACE.glass:
          patch = clouds*0.40;
          grain = 0;
          break;
      }
      const k = ((id*size + y)*size + x)*4;
      data[k] = Math.round(128 + 245*clamp(patch,-0.50,0.50));
      data[k+1] = Math.round(128 + 245*clamp(grain,-0.50,0.50));
      data[k+3] = 255;
    }
  }
  renderSurfaceAtlas = data;
  return data;
}

function renderFacadeSurface(finish) {
  const family = EXTERIOR_FINISHES[finish]?.group;
  if (/wood|timber/i.test(family)) return RENDER_SURFACE.timber;
  if (/corrugated|standing|panel|sheet/.test(finish)) return RENDER_SURFACE.sheet;
  if (family === 'Metal') return RENDER_SURFACE.steel;
  if (/brick|stone|terracotta|earth/.test(finish)) return RENDER_SURFACE.masonry;
  return RENDER_SURFACE.concrete;
}

// Named assembly and district layers identify receiving surfaces, including the user-assigned cladding of each cassette.
function prepareRenderSurfaces(mesh, model, assignments, winter) {
  const F = RENDER_SURFACE, core = materialValues(assignments,'core'), atrium = atriumMaterialSettings(assignments),
    coreFrame = /wood|timber/i.test(STRUCTURAL_SYSTEMS[core.structure]?.group) ? F.timber :
      /metal/i.test(STRUCTURAL_SYSTEMS[core.structure]?.group) ? F.steel : F.concrete,
    moduleFinish = new Map(model.slots.map(slot => [
      `${slot.f + 1}/Slot_${slot.j}`, renderFacadeSurface(materialValues(assignments,'module',slot.p,materialSlotKey(model,slot)).facade)
    ]));
  function material(layer, name) {
    if (layer === 'Reference' || /Graffiti|Lights|Lighting|Joints|Cracks|Ripples|Visitors|Downlights|Foundation_Grid/i.test(layer)) return 0;
    if (layer === 'Site_Cargo_Blimp_Envelope') return 0;
    if (layer.endsWith('_Bridge_Gathering_Tray')) return F.timber;
    if (/_Bridge_Gathering_(?:Table|Hood)$/.test(layer)) return F.steel;
    if (layer === 'Site terrain') return winter ? F.snow : F.grass;
    if (/^Assembly_(?:Core|Module)_Interior_Process_/.test(layer))
      return layer.endsWith('_Floor') ? F.concrete : F.steel;
    if (/Snow|\bice\b|Broken_Ice/i.test(layer)) return F.snow;
    if (/^Atrium_(?:Filter|Bathing)_Water$/.test(layer)) return F.water;
    if (layer === 'Assembly_Core_Lift_Shaft') return F.verticalTimber;
    if (coreTimberFinish(layer)) return F.horizontalTimber;
    if (/^Assembly_Core_Lift_(?:Frame|Leaf|Cab|Cab_Door)$/.test(layer)) return F.steel;
    if (/^(Atrium_Mast_Timber|Assembly_Atrium_(?:Timber_Soffit|Edge_Railings)|Roof_Atrium_Railings|Site_Canal_Atrium_(?:Bank|Landing|Stair)_Guards|Assembly_.*Interior_(?:rinse_)?sauna)/.test(layer)) return F.timber;
    if (/_Trailing_Plants$/.test(layer)) return F.foliage;
    if (/_Planter_Flowers$/.test(layer)) return 0;
    if (/^(Infinite_Rinse_(?:Atrium_Crossing|Perimeter_Walk)|Assembly_Atrium_(?:Bridges|Bearings|(?:Canal_)?Stair)|Site_Canal_Atrium_Ground_Bridge|Atrium_Bathing_Pool_Approach)/.test(layer))
      return atrium.walks==='concrete' ? F.concrete : F.timber;
    if (/^Atrium_.*(?:Gravel|Ceramic|Bed_Media)|^Assembly_.*Interior_(?:rinse_)?steam/.test(layer)) return F.masonry;
    if (/^Site (Bow River|canal|moat).*water|Wheel_Opening|Moat_Water|Open_Water|Fountain_Water|Bow River wheel opening/i.test(layer)) return F.water;
    if (/Site water banks/i.test(layer)) return mesh.groups.some(({ layer }) => layer === 'Site_Canal_Concrete_Walls') ? F.concrete : F.masonry;
    if (/Juniper|Medians|Planting|Roof_Gardens|Grove/.test(layer) && !/Depot/.test(layer)) return F.foliage;
    if (/Path_Grain|Paving_Grain/.test(layer)) return 0;
    if (/^Climbing_.*_(Holds|Deck_Surface)$/.test(layer)) return 0;
    if (/^Site_Firehall_(?:Garage_Door|Roof_Lantern_Frame|Boat_Floor_Plate)/.test(layer)) return F.steel;
    if (/Path|Ring_Walk|Promenade|Climbing_Wall_Public_Plaza|Public_Realm_Terrace|Lobby_Walk|Bridge_Approach/.test(layer)) return F.paving;
    if (/Bank_Retaining|Concrete|Footings|Abutments|Foundation|Shear_Wall/.test(layer)) return F.concrete;
    if (/Bridge_Deck|Deck_Chair|Canal_Dock|Gantry_Ride_Boarding|Module_Terrace|_Open_|_Gazebo/.test(layer)) return F.timber;
    if (layer.startsWith('Assembly_Exterior_Walls')) return renderFacadeSurface(core.facade);
    if (layer === 'Assembly_Module_Skin') return moduleFinish.get(name) ?? F.sheet;
    if (/^Site_Firehall_Roof_Module_Assembly_Module_Skin$/.test(layer)) return name === 'Crew ready room' ? F.timber : F.sheet;
    if (/Module_Roof|Solar_Panel/.test(layer)) return F.roof;
    if (/^Assembly_(Ring_Beams|Columns|Roof_Framing)/.test(layer)) return coreFrame;
    if (/^Assembly_Dock_Stay(?:s|_(?:Anchors|Fittings|Collectors))_L/.test(layer)) return F.steel;
    if (/^Infinite_Rinse_Atrium_Heat_L\d+_(Yarn|Fibre)$/.test(layer)) return 0;
    if (/^Crane_|^Swing_|^Site_Attraction_|^Infinite_Rinse_Atrium_Heat_|Slide|Rail|_Frame|_Beams|_Columns|_Chassis|_Fittings|_Receivers/.test(layer)) return F.steel;
    if (/Deck|Floor|Circulation|Terrace/.test(layer)) return F.paving;
    return F.concrete;
  }
  const styles = { solid: new Uint8Array(mesh.solid.length / 10), glass: new Uint8Array(mesh.glass.length / 10) };
  for (const [i, { layer, name, solid, glass }] of mesh.groups.entries()) {
    const next = mesh.groups[i+1], id = material(layer,name),
      end = next?.solid ?? mesh.solid.length, glassEnd = next?.glass ?? mesh.glass.length;
    styles.solid.fill(id,solid / 10,end / 10);
    for (let p = glass; p < glassEnd; p += 30) {
      // Recessed luminous panels and pools keep their own colour and transparency.
      if (mesh.glass[p+6] <= 1.1) styles.glass.fill(F.glass,p / 10,p / 10 + 3);
    }
  }
  mesh.renderSurfaces = styles;
}

function coreTimberFinish(layer) {
  return /^(?:Assembly_(?:Room_Partitions_|Core_Lift_Shaft$|Core_Facade_Lining$)|Atrium_Room_Timber$|Circulation_L\d+_Shared_Lobby_(?:Divider|Screen)$)/.test(layer);
}

// Use the principal plane of the face, so grain runs along walls as well as horizontal surfaces.
function renderSurfaceUV(x,y,z, nx,ny,nz) {
  if (Math.abs(ny) > 0.59) return [x * 0.86 + z * 0.51, z * 0.86 - x * 0.51];
  return [Math.abs(nx) > Math.abs(nz) ? z : x, y];
}

const RENDER_SURFACE_TILES = [1, 5.4, 2.6, 3.8, 3.6, 2.3, 2.9, 5.1, 6.7, 3.1, 5.6, 3.5, 2.8, 2.4, 2.4];

// Sample the same material atlas for the canvas fallback and the hardware renderer.
function renderSurfaceDetail(style, vertices, offset, normal, scale) {
  const tile = RENDER_SURFACE_TILES[style], nearby = clamp((scale*tile-14)/46,0,1);
  if (!nearby) return null;
  const points = [0,10,20].map(d => renderSurfaceUV(
    vertices[offset+d],vertices[offset+d+1],vertices[offset+d+2],...normal)),
    [[x,y], [bx,by], [cx,cy]] = points,
    plank = style === RENDER_SURFACE.verticalTimber || style === RENDER_SURFACE.horizontalTimber,
    pattern = plank || style === RENDER_SURFACE.timber || style === RENDER_SURFACE.water || style === RENDER_SURFACE.sheet;
  return { data: getRenderSurfaceAtlas(), row: style * RENDER_SURFACE_SIZE, x, y,
    bx: bx-x, by: by-y, cx: cx-x, cy: cy-y, tile, detail: nearby*nearby*(3-2*nearby), pattern, plank };
}

function renderSurfaceTone({ data, row, x, y, bx, by, cx, cy, tile, detail, pattern, plank }, u, v) {
  const a = (x + bx*u + cx*v) / tile, b = (y + by*u + cy*v) / tile,
    first = renderSurfaceTexel(row,a,b), second = renderSurfaceTexel(row,a*1.37+.59,b*1.19+.23),
    grain = .48*data[first+1]+.52*data[second+1]-128,
    material = plank ? data[first]-128 : pattern ? .48*data[first]+.52*data[second]-128 : 0;
  return 1+.20*detail*(grain+material)/255;
}

function renderSurfaceTexel(row,x,y) {
  const size = RENDER_SURFACE_SIZE;
  return ((row + Math.floor((y-Math.floor(y))*size))*size + Math.floor((x-Math.floor(x))*size))*4;
}
