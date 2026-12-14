'use strict';

// The renderer adds world-scale finishes without tessellating the terrain or replacing the selected material colours.
const RENDER_SURFACE = {
  grass: 1, paving: 2, concrete: 3, timber: 4, steel: 5, roof: 6, snow: 7,
  water: 8, foliage: 9, glass: 10, masonry: 11, sheet: 12, verticalTimber: 13, horizontalTimber: 14,
  castConcrete: 15, exposedSteel: 16, enamel: 17, textile: 18, ceramic: 19, rammedEarth: 20,
  ribbedMetal: 21, frostedGlass: 22, deckTimber: 23, roofing: 24, brick: 25, lining: 26,
  fountainSpray: 27, lobbyOpal: 28, atriumAccentWash: 29, climbingGrit: 30, joinery: 31,
  liftCabLit: 32, liftCabLens: 33
};
const RENDER_SURFACE_SIZE = 128;
const RENDER_SURFACE_COLUMNS = 2;
const RENDER_SURFACE_ROWS = 16;
const JOINERY_TILE = .85;
// Use model-space phases so variation continues across both panel boundaries and
// the UV wrap on a curved wall. The offsets are small across the grain.
const JOINERY_PHASES = [
  [.73,1.67,.93,0],
  [-1.83,2.83,.87,1.2],
  [2.17,.74,-1.57,.51]
];
let renderSurfaceAtlas;

// Tile channels carry tint, roughness grain and the two components of a tangent-space normal.
function getRenderSurfaceAtlas() {
  if (renderSurfaceAtlas) return renderSurfaceAtlas;
  const size = RENDER_SURFACE_SIZE, width = size*RENDER_SURFACE_COLUMNS,
    data = new Uint8Array(width*size*RENDER_SURFACE_ROWS*4), heights = new Float32Array(size*size),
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
  for (let id = 0; id <= RENDER_SURFACE.joinery; id++) {
    if (id > RENDER_SURFACE.lining && id < RENDER_SURFACE.climbingGrit) continue;
    const origin = size*(id%RENDER_SURFACE_COLUMNS + width*Math.floor(id/RENDER_SURFACE_COLUMNS)),
      texel = (x,y) => (origin+y*width+x)*4;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, n = (a,b,seed = 0) => noise(u,v,a,b,id * 3 + seed),
        spots = hash(x,y,id), clouds = 0.7*n(5,5) + 0.4*n(12,12,1);
      let patch = clouds, grain = 0.55*spots, relief = 0;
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
        case RENDER_SURFACE.horizontalTimber:
        case RENDER_SURFACE.deckTimber: {
          const vertical = id === RENDER_SURFACE.verticalTimber,
            plank = (vertical ? u : v) * 12, seam = Math.min(plank % 1, 1 - plank % 1),
            wood = (across,along,seed) => vertical ? n(across,along,seed) : n(along,across,seed),
            waviness = wood(8,4,2),
            growth = wood(44,3,1) + .38*wood(25,6,2), tone = hash(Math.floor(plank),0,1),
            joint = Math.max(0,1-seam*(id === RENDER_SURFACE.deckTimber ? 9 : 17)),
            fibers = Math.sin(TAU*((vertical ? u : v)*47+waviness*.42));
          patch = .38*growth + .35*tone + .055*fibers - .39*joint;
          grain = .31*wood(76,8,2) + .11*spots + .16*joint;
          relief = .11*growth + .026*fibers - .22*joint;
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
        case RENDER_SURFACE.castConcrete: {
          const pores = Math.min(0,n(68,68,1)+.28), form = n(6,54,2);
          patch = .18*clouds+.14*form+.34*pores;
          grain = .18*n(31,36,2)-.33*pores;
          relief = .42*pores+.11*form;
          break;
        }
        case RENDER_SURFACE.rammedEarth: {
          const seam = Math.pow(.5+.5*Math.cos(TAU*(v*9+.11*n(7,3,1))),14),
            bands = n(5,30,1), grit = n(48,53,2);
          patch = .56*bands+.16*grit-.24*seam;
          grain = .47*grit+.24*bands;
          relief = .53*grit-.32*seam;
          break;
        }
        case RENDER_SURFACE.exposedSteel:
          grain = .51*n(72,7,2)+.18*spots;
          patch = .11*clouds+.07*n(12,33,1);
          relief = .21*n(72,7,2);
          break;
        case RENDER_SURFACE.ribbedMetal: {
          const ribs = Math.pow(.5+.5*Math.cos(TAU*u*10),5);
          patch = .14*clouds+.18*ribs;
          grain = .21*n(75,7,2)+.12*ribs;
          relief = .34*ribs+.07*grain;
          break;
        }
        case RENDER_SURFACE.enamel:
        case RENDER_SURFACE.ceramic:
        case RENDER_SURFACE.frostedGlass: {
          const matte = id === RENDER_SURFACE.frostedGlass, stipple = n(55,63,2);
          patch = (matte ? .15 : .065)*clouds;
          grain = (matte ? .52 : .23)*stipple;
          relief = (matte ? .23 : .10)*stipple;
          break;
        }
        case RENDER_SURFACE.textile: {
          const weave = Math.sin(TAU*u*30)*Math.sin(TAU*v*34);
          patch = .23*clouds+.09*weave;
          grain = .28*weave+.13*spots;
          relief = .18*weave;
          break;
        }
        case RENDER_SURFACE.brick: {
          const course = Math.floor(v*8), run = (u*4+(course%2)*.5)%1,
            brick = Math.min(v*8-course,course+1-v*8,run,1-run), mortar = Math.max(0,1-brick*18);
          patch = .26*n(21,28)+.26*hash(Math.floor(u*4+(course%2)*.5)%4,course,12)-.25*mortar;
          grain = .38*n(70,76,2)+.19*mortar;
          relief = .25*grain-.36*mortar;
          break;
        }
        case RENDER_SURFACE.roofing:
        case RENDER_SURFACE.lining:
          patch = .18*clouds;
          grain = .49*n(56,63,2)+.17*spots;
          relief = (id === RENDER_SURFACE.roofing ? .45 : .20)*grain;
          break;
        case RENDER_SURFACE.climbingGrit: {
          const grit = .78*n(61,61,1) + .37*n(103,103,2),
            chips = Math.max(0,n(73,73,0)-.18);
          patch = .21*grit + .35*chips;
          grain = .87*grit + .22*spots;
          relief = .23*grit + .09*chips;
          break;
        }
        case RENDER_SURFACE.joinery: {
          const grainAlong = n(33,4,1) + .31*n(61,8,2);
          patch = .38*grainAlong + .12*n(7,5,2);
          grain = .24*grainAlong + .12*spots;
          relief = .064*grainAlong;
          break;
        }
      }
      const k = texel(x,y);
      data[k] = Math.round(128 + 245*clamp(patch,-0.50,0.50));
      data[k+1] = Math.round(128 + 245*clamp(grain,-0.50,0.50));
      heights[y*size+x] = relief;
    }
    const height = (x,y) => heights[((y+size)%size)*size+(x+size)%size];
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      const k = texel(x,y);
      data[k+2] = Math.round(128-126*clamp(3.8*(height(x+1,y)-height(x-1,y)),-1,1));
      data[k+3] = Math.round(128-126*clamp(3.8*(height(x,y+1)-height(x,y-1)),-1,1));
    }
  }
  renderSurfaceAtlas = data;
  return data;
}

function renderFacadeSurface(finish) {
  const family = EXTERIOR_FINISHES[finish]?.group, F = RENDER_SURFACE;
  if (/rammed|earth/.test(finish)) return F.rammedEarth;
  if (/brick/.test(finish)) return F.brick;
  if (/wood|timber/i.test(family)) return /larch-lap|log-siding/.test(finish) ? F.horizontalTimber : F.verticalTimber;
  if (/corrugated|standing|vinyl|painted-tin/.test(finish)) return F.ribbedMetal;
  if (family === 'Metal') return F.exposedSteel;
  if (/enamel|slide-composite/.test(finish)) return F.enamel;
  if (/terracotta/.test(finish)) return F.ceramic;
  if (/stucco|polycarbonate/.test(finish)) return F.lining;
  return F.castConcrete;
}

// Named assembly and district layers identify receiving surfaces, including the user-assigned cladding of each cassette.
// The cabinet faces receive light in the cab's reference pose. Explore moves
// these vertices and the diffuser together so the wash stays put as the cab travels.
function bakeLiftCabLight(vertices, styles, start, end, source, placement) {
  const [x,y,z] = source, light = placement ? [
    placement.origin[0]+x*placement.cos-z*placement.sin, y+placement.origin[1],
    placement.origin[2]+x*placement.sin+z*placement.cos
  ] : source;
  for (let i = start; i < end; i += 30) {
    const toward = light.map((v,axis)=>v-(vertices[i+axis]+vertices[i+10+axis]+vertices[i+20+axis])/3),
      normal = vertices.slice(i+3,i+6);
    if (dot(normal,toward) <= .02) continue;
    styles.fill(RENDER_SURFACE.liftCabLit,i/10,i/10+3);
    for (const j of [i,i+10,i+20]) {
      const ray = light.map((v,axis)=>v-vertices[j+axis]), distance = dot(ray,ray),
        incidence = clamp(dot(normal,ray)/Math.sqrt(Math.max(.01,distance)),0,1),
        wash = .50+(.25+.35*incidence)/(1+.20*distance);
      vertices[j+6] = Math.min(1,1.10*wash*vertices[j+6]);
      vertices[j+7] *= wash;
      vertices[j+8] *= .89*wash;
    }
  }
}

function prepareRenderSurfaces(mesh, model, assignments, winter, webCoordinates = true) {
  const F = RENDER_SURFACE, core = materialValues(assignments,'core'), atrium = atriumMaterialSettings(assignments),
    coreFrame = /wood|timber/i.test(STRUCTURAL_SYSTEMS[core.structure]?.group) ? F.timber :
      /metal/i.test(STRUCTURAL_SYSTEMS[core.structure]?.group) ? F.steel : F.concrete,
    moduleFinish = new Map(model.slots.map(slot => [
      `${slot.f + 1}/Slot_${slot.j}`, renderFacadeSurface(materialValues(assignments,'module',slot.p,materialSlotKey(model,slot)).facade)
    ]));
  function material(layer, name, {finishMap:map,surfaceFacade:facade,finishMaterial} = {}) {
    if (layer === 'Assembly_Lobby_Chandelier_Lights') return F.lobbyOpal;
    if (layer === 'Assembly_Core_Lift_Cab_Light') return F.liftCabLens;
    if (layer === 'Assembly_Atrium_Accent_Lenses') return F.lobbyOpal;
    if (layer === 'Assembly_Atrium_Accent_Wash') return F.atriumAccentWash;
    if (layer === 'Assembly_Atrium_Accent_Housings') return F.enamel;
    if (map?.wood) return F.joinery;
    if (finishMaterial) return F[finishMaterial];
    if (layer === 'Reference' || /Graffiti|Lights|Lighting|Joints|Cracks|Ripples|Visitors|Downlights|Foundation_Grid/i.test(layer)) return 0;
    if (layer === 'Site_Cargo_Blimp_Envelope') return 0;
    if (layer === 'Atrium_Filter_Bench_Timber') return F.deckTimber;
    if (layer === 'Assembly_Lobby_Chandelier_Frame' || layer === 'Assembly_Lobby_Chandelier_Hardware') return F.exposedSteel;
    if (layer === 'Infinite_Rinse_Public_Pathroom_Floor') return F.ceramic;
    if (layer === 'Infinite_Rinse_Public_Pathroom_Partitions') return F.horizontalTimber;
    if (layer === 'Infinite_Rinse_Public_Wayfinding_Sign') return F.enamel;
    if (layer.endsWith('_Bridge_Gathering_Tray')) return F.deckTimber;
    if (/_Bridge_Gathering_(?:Table|Hood)$/.test(layer)) return F.exposedSteel;
    if (layer === 'Site terrain') return winter ? F.snow : F.grass;
    if (/^Assembly_(?:Core|Module)_Interior_Process_/.test(layer))
      return layer.endsWith('_Floor') ? F.castConcrete : F.exposedSteel;
    if (/Snow|\bice\b|Broken_Ice/i.test(layer)) return F.snow;
    if (/^Atrium_(?:Filter|Bathing)_Water$/.test(layer)) return F.water;
    if (layer === 'Assembly_Core_Lift_Shaft') return F.verticalTimber;
    if (coreTimberFinish(layer)) return F.horizontalTimber;
    if (/^Assembly_Core_Lift_(?:Frame|Leaf|Cab|Cab_Door)$/.test(layer)) return F.exposedSteel;
    if (/^(Atrium_Mast_Timber|Assembly_Atrium_(?:Timber_Soffit|Edge_Railings)|Roof_Atrium_Railings|Site_Canal_Atrium_(?:Bank|Landing|Stair)_Guards|Assembly_.*Interior_(?:rinse_)?sauna|Assembly_Core_Atrium_Window_Bays)/.test(layer)) return F.deckTimber;
    if (/^Assembly_Core_Atrium_Window_Frames|^Assembly_Core_Room_Door|Assembly_Module_Private_Door|_Door_Joinery$/.test(layer)) return F.verticalTimber;
    if (/^Assembly_Atrium_Walkway_Glass|^Assembly_Core_Lift_Glass_Block/.test(layer)) return F.ceramic;
    if (/_Trailing_Plants$/.test(layer)) return F.foliage;
    if (/_Planter_Flowers$/.test(layer)) return 0;
    if (/^(Infinite_Rinse_(?:Atrium_Crossing|Perimeter_Walk)|Assembly_Atrium_(?:Bridges|Bearings|(?:Canal_)?Stair)|Site_Canal_Atrium_Ground_Bridge|Atrium_Bathing_Pool_Approach)/.test(layer))
      return atrium.walks==='concrete' ? F.castConcrete : F.deckTimber;
    if (/^Atrium_.*(?:Ceramic)|^Assembly_.*Interior_(?:rinse_)?steam/.test(layer)) return F.ceramic;
    if (/^Atrium_.*(?:Gravel|Bed_Media)/.test(layer)) return F.masonry;
    if (/^Site (Bow River|canal|moat).*water|Wheel_Opening|Moat_Water|Open_Water|Fountain_Water|Bow River wheel opening/i.test(layer)) return F.water;
    if (/Site water banks/i.test(layer)) return mesh.groups.some(({ layer }) => layer === 'Site_Canal_Concrete_Walls') ? F.concrete : F.masonry;
    if (/Juniper|Medians|Planting|Roof_Gardens|Grove/.test(layer) && !/Depot/.test(layer)) return F.foliage;
    if (/Path_Grain|Paving_Grain/.test(layer)) return 0;
    if (layer === 'Climbing_Atrium_Belay_Deck_Surface') return F.textile;
    if (/^Climbing_.*_Holds$/.test(layer)) return 0;
    if (/^Climbing_(?:Atrium|L\d+)_Wall$/.test(layer)) return F.climbingGrit;
    if (/^Climbing_/.test(layer)) return layer === 'Climbing_Ground_Approach' ? F.paving : F.exposedSteel;
    if (/^Site_Firehall_(?:Garage_Door|Roof_Lantern_Frame|Boat_Floor_Plate)/.test(layer)) return F.steel;
    if (/^Assembly_.*(?:Floor|Slab|Shear_Wall)|^Circulation_.*_(?:Approach|Thresholds)/.test(layer)) return F.castConcrete;
    if (/Path|Ring_Walk|Promenade|Climbing_Wall_Public_Plaza|Public_Realm_Terrace|Lobby_Walk|Bridge_Approach/.test(layer)) return F.paving;
    if (/Bank_Retaining|Concrete|Footings|Abutments|Foundation|Shear_Wall/.test(layer)) return F.concrete;
    if (/Bridge_Deck|Deck_Chair|Canal_Dock|Gantry_Ride_Boarding|Module_Terrace|_Open_|_Gazebo/.test(layer)) return F.deckTimber;
    if (layer.startsWith('Assembly_Exterior_Walls')) return renderFacadeSurface(facade ?? core.facade);
    if (layer === 'Assembly_Module_Skin') return facade ? renderFacadeSurface(facade) : moduleFinish.get(name) ?? F.ribbedMetal;
    if (/^Site_Firehall_Roof_Module_Assembly_Module_Skin$/.test(layer)) return name === 'Crew ready room' ? F.verticalTimber : F.ribbedMetal;
    if (facade && /Assembly_Module_Roof$/.test(layer)) return renderFacadeSurface(facade);
    if (/^Assembly_(?:Module_Roof|Roof_Deck)/.test(layer)) return F.roofing;
    if (/Module_Roof|Solar_Panel/.test(layer)) return F.roof;
    if (/^Assembly_(Ring_Beams|Columns|Roof_Framing)/.test(layer)) return coreFrame === F.timber ? F.deckTimber : coreFrame === F.steel ? F.exposedSteel : F.castConcrete;
    if (/^Infinite_Rinse_Atrium_Heat_L\d+_(Yarn|Fibre)$|Awnings?|Rug|Textile|Curtain|Upholstery/.test(layer)) return F.textile;
    if (layer === 'Infinite_Rinse_Water_Slide' || /^Infinite_Rinse_(?:Atrium_Heat_|Pool_(?:Supply|Return)$)/.test(layer)) return F.enamel;
    if (/^Infinite_Rinse_Slide_(?:Brackets|Flanges|Facade_Flange|Flashing|Wall_Sleeve)/.test(layer)) return F.exposedSteel;
    if (/^(Assembly_|Crane_|Swing_).*(?:Slide|Rail|Frame|Beam|Column|Chassis|Dock|Fitting|Receiver|Brace|Purlin|Entry|Carriage)/.test(layer)) return F.exposedSteel;
    if (/^Assembly_.*(?:Interior|Furniture|Lobby)/.test(layer)) return F.lining;
    if (/^Crane_|^Swing_|^Site_Attraction_|Slide|Rail|_Frame|_Beams|_Columns|_Chassis|_Fittings|_Receivers/.test(layer)) return F.steel;
    if (/Deck|Floor|Circulation|Terrace/.test(layer)) return F.paving;
    return F.concrete;
  }
  const styles = { solid: new Uint8Array(mesh.solid.length / 10), glass: new Uint8Array(mesh.glass.length / 10) };
  const mapped = webCoordinates && mesh.groups.some(({pick})=>pick?.finishMap);
  const coordinates = mapped ? new Float32Array(mesh.solid.length / 5) : null;
  // The sentinel lets the GPU keep the usual projection for all other materials.
  coordinates?.fill(-4096);
  mesh.animatedAtriumWater = false;
  for (const [i, { layer, name, solid, glass, pick }] of mesh.groups.entries()) {
    const next = mesh.groups[i+1], map = pick?.finishMap, id = material(layer,name,pick ?? undefined),
      end = next?.solid ?? mesh.solid.length, glassEnd = next?.glass ?? mesh.glass.length;
    styles.solid.fill(id,solid / 10,end / 10);
    if (webCoordinates && pick?.liftCabLight)
      bakeLiftCabLight(mesh.solid,styles.solid,solid,end,pick.liftCabLight,mesh.renderLighting?.placement);
    if (coordinates && map && id) for (let p = solid; p < end; p += 30) {
      const uv = mappedFinishUV(map,mesh.solid,p);
      if (id === F.ribbedMetal && pick.surfaceFacade === 'vinyl')
        for (let axis=0;axis<uv.length;axis+=2) [uv[axis],uv[axis+1]] = [uv[axis+1],uv[axis]];
      coordinates.set(uv,p/5);
    }
    if (id === F.atriumAccentWash) {
      styles.glass.fill(id,glass / 10,glassEnd / 10);
      continue;
    }
    if (layer==='Atrium_Filter_Fountain_Spray') {
      styles.glass.fill(F.fountainSpray,glass/10,glassEnd/10);
      mesh.animatedAtriumWater ||= glassEnd>glass;
      continue;
    }
    if (layer==='Atrium_Filter_Water') {
      styles.glass.fill(F.water,glass/10,glassEnd/10);
      continue;
    }
    for (let p = glass; p < glassEnd; p += 30) {
      // Recessed luminous panels and pools keep their own colour and transparency.
      if (mesh.glass[p+6] <= 1.1) styles.glass.fill(
        /Assembly_Atrium_Walkway_Glass|Assembly_Core_Lift_Glass_Block|Swing_Boarding_Platform_Panes/.test(layer)
          ? F.frostedGlass : F.glass,
        p / 10,p / 10 + 3);
    }
  }
  mesh.renderSurfaces = styles;
  mesh.finishCoordinates = coordinates;
}

function mappedFinishUV({ kind, heading = 0, origin = [0,0,0], radius, wood, form }, vertices, offset) {
  const c = Math.cos(heading), s = Math.sin(heading), nx = vertices[offset+3], ny = vertices[offset+4],
    nz = vertices[offset+5], along = c*nx+s*nz, across = -s*nx+c*nz, floor = Math.abs(ny)>.59,
    local = i => {
      const x = vertices[i]-origin[0], z = vertices[i+2]-origin[2];
      return [x*c+z*s,-x*s+z*c,vertices[i+1]-origin[1]];
    },
    points = [0,10,20].map(d=>local(offset+d));
  if (kind === 'panel') {
    if (floor) {
      const span = Math.hypot(ny,across);
      return points.flatMap(([x,z,y])=>[
        x*span-along*(z*across+y*ny)/span, (z*ny-y*across)*Math.sign(ny)/span
      ]);
    }
    // Rotate the grain onto oblique faces and chamfers in the object's frame.
    const span = Math.hypot(along,across), sign = Math.abs(along)>Math.abs(across) ? Math.sign(along) : -Math.sign(across);
    if (span < 1e-8) return points.flatMap(([x,z])=>[x,z]);
    return points.flatMap(([x,z,y])=>[
      sign*(z*along-x*across)/span, y*span-ny*(x*along+z*across)/span
    ]);
  }
  if (kind === 'linear') return points.flatMap(([x,z,y])=>floor ? [z,x] : [y,Math.abs(along)>.85 ? z : x]);
  if (kind === 'moduleRoof') return points.flatMap(([x,z])=>[x,moduleRoofFinishDistance(form,x,z)]);
  // Close the circumference on a tile boundary. Keep every triangle continuous across the angular seam.
  const arcRadius = wood ? Math.max(1,Math.round(TAU*radius/JOINERY_TILE))*JOINERY_TILE/TAU : radius,
    center = points.reduce(([x,z],[u,v])=>[x+u,z+v],[0,0]), reference = Math.atan2(center[1],center[0]),
    radialNormal = Math.abs(along*Math.cos(reference)+across*Math.sin(reference));
  return points.flatMap(([x,z,y])=>{
    const angle = Math.atan2(z,x), arc = arcRadius*(reference+Math.atan2(Math.sin(angle-reference),Math.cos(angle-reference))),
      distance = Math.hypot(x,z);
    if (kind === 'ringCladding') return floor ? [arc,distance] : [radialNormal>.7 ? arc : distance,y];
    if (kind === 'radialDeck') return floor ? [arc,distance] : [y,arc];
    return floor ? [distance,arc] : [y,radialNormal>.7 ? arc : distance];
  });
}

// Unroll the profile in metres, including curved roofs represented by facets.
// Both sides of each fold use the same coordinate along their shared edge.
function moduleRoofFinishDistance(form, station, across) {
  const half = moduleHalfAt(form,station), u = across/half, profile = form.profile;
  let distance = 0;
  for (let i=1;i<profile.length;i++) {
    const [a,low] = profile[i-1], [b,high] = profile[i], span = b-a,
      rise = moduleRoofAt(form,high,station)-moduleRoofAt(form,low,station);
    distance += Math.hypot(span*half,rise)*clamp((u-a)/span,0,1);
    if (u <= b) break;
  }
  return distance;
}

function coreTimberFinish(layer) {
  return /^(?:Assembly_(?:Room_Partitions_|Core_Lift_Shaft$|Core_Facade_Lining$)|Atrium_Room_Timber$|Circulation_L\d+_Shared_Lobby_(?:Divider|Screen)$)/.test(layer);
}

// Use the principal plane of the face, so grain runs along walls as well as horizontal surfaces.
function renderSurfaceUV(x,y,z, nx,ny,nz) {
  if (Math.abs(ny) > 0.59) return [x * 0.86 + z * 0.51, z * 0.86 - x * 0.51];
  return [Math.abs(nx) > Math.abs(nz) ? z : x, y];
}

const RENDER_SURFACE_TILES = [1,5.4,2.6,3.8,3.6,2.3,2.9,5.1,6.7,3.1,5.6,3.5,2.8,2.4,2.4,
  1.55,.95,.68,.31,.46,1.8,1.32,.23,1.7,.81,1.12,.71,0,0,0,.48,JOINERY_TILE];

// Sample the same material atlas for the canvas fallback and the hardware renderer.
function renderSurfaceDetail(style, vertices, offset, normal, scale, coordinates) {
  const tile = RENDER_SURFACE_TILES[style], grit = style === RENDER_SURFACE.climbingGrit,
    nearby = grit ? clamp((scale*tile-38)/74,0,1) : clamp((scale*tile-14)/46,0,1);
  if (!nearby) return null;
  const points = [0,10,20].map(d => coordinates?.[(offset+d)/5] > -4000
    ? coordinates.subarray((offset+d)/5,(offset+d)/5+2)
    : renderSurfaceUV(vertices[offset+d],vertices[offset+d+1],vertices[offset+d+2],...normal)),
    [[x,y], [bx,by], [cx,cy]] = points,
    plank = [RENDER_SURFACE.verticalTimber,RENDER_SURFACE.horizontalTimber,RENDER_SURFACE.deckTimber,RENDER_SURFACE.joinery].includes(style),
    pattern = style>=RENDER_SURFACE.verticalTimber || style === RENDER_SURFACE.timber || style === RENDER_SURFACE.water || style === RENDER_SURFACE.sheet;
  const phases = style === RENDER_SURFACE.joinery ? JOINERY_PHASES.map(([x,y,z,start])=>{
    const at = d => start+x*vertices[offset+d]+y*vertices[offset+d+1]+z*vertices[offset+d+2],
      a = at(0);
    return [a,at(10)-a,at(20)-a];
  }) : null;
  return { data: getRenderSurfaceAtlas(), style, x, y,
    bx: bx-x, by: by-y, cx: cx-x, cy: cy-y, tile, detail: nearby*nearby*(3-2*nearby), pattern, plank, phases };
}

function renderSurfaceTone({ data, style, x, y, bx, by, cx, cy, tile, detail, pattern, plank, phases }, u, v) {
  const a = (x + bx*u + cx*v) / tile, b = (y + by*u + cy*v) / tile;
  if (phases) {
    const wave = ([start,edge,next]) => Math.sin(start+edge*u+next*v),
      p = wave(phases[0]), q = wave(phases[1]), r = wave(phases[2]),
      across = .050*p+.034*q, along = .27*p+.15*r,
      first = renderSurfaceTexel(style,a+across,b+along),
      second = renderSurfaceTexel(style,a+.37-.79*across,-b+.58+.65*along+.12*q),
      variation = .56*(data[first]+data[first+1])+.44*(data[second]+data[second+1])-256;
    return 1+.20*detail*variation/255;
  }
  const first = renderSurfaceTexel(style,a,b), second = renderSurfaceTexel(style,a*1.37+.59,b*1.19+.23),
    grain = .48*data[first+1]+.52*data[second+1]-128,
    material = plank ? data[first]-128 : pattern ? .48*data[first]+.52*data[second]-128 : 0;
  return 1+.20*detail*(grain+material)/255;
}

function renderSurfaceTexel(style,x,y) {
  const size = RENDER_SURFACE_SIZE, columns = RENDER_SURFACE_COLUMNS,
    row = Math.floor(style/columns)*size + Math.floor((y-Math.floor(y))*size),
    column = style%columns*size + Math.floor((x-Math.floor(x))*size);
  return (row*size*columns+column)*4;
}
