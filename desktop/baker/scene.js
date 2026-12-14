'use strict';

const DESKTOP_FINISH = {
  brushed:13, patina:14, weatheredWood:15, stucco:16, aggregate:17, textile:18, floor:19,
  soil:20, solar:21, ice:22, ribs:23, enamel:24, ceramic:25, light:26, opal:27, rideLens:28, river:29,
  privateWindow:30, moduleLens:31, siteLightPool:32, carriageLens:33, warmPaper:34, waterSpray:35, interiorLightPool:36, coolingMist:37,
  castConcrete:38, rammedEarth:39, dlt:40, brick:41, deckTimber:42, frostedBlock:43, filterWater:44,
  climbingGrit:45, joinery:46
};

// Use the actually fitted finish of each cassette, including generated reuse
// shells and individual overrides. The base colour and modeled joints still
// come from the design, while Godot receives a profile for grain and reflections.
function desktopFinishResolver(placed, assignments) {
  const F = DESKTOP_FINISH, S = RENDER_SURFACE,
    cassettes = new Map(placed.slots.filter(slot => !slot.blocked && (slot.p !== EMPTY || slot.use === 'retail'))
      .map(slot => [`${slot.f + 1}/Slot_${slot.j}`, {
        facade:moduleMaterialSelection(placed,slot,assignments,placed.seed).values.facade,
        upholstery:rgb(PROGRAMS[slot.p]?.color ?? '#819d97')
      }])),
    core = materialValues(assignments,'core').facade,
    slide = materialValues(assignments,'slide').facade,
    furniture = [['#bb9d76', S.timber],['#bca88a', S.timber],['#819a8b', F.textile],['#e8ded1', F.textile],
      ['#d8c491', F.textile],['#657a79', S.steel],['#576e66', S.steel],['#e4eae5', F.ceramic],['#dedfd6', F.ceramic],
      ['#b99a72',S.timber],['#735b46',S.timber],['#ece1cf',F.textile],['#f3eadd',F.textile],
      ['#f3f1e7',F.ceramic],['#c4d8d8',F.enamel],['#5a6c64',S.steel],['#aac1b8',F.ceramic],['#c6b9a2',F.floor]]
      .map(([color,material]) => [rgb(color),material]),
    nativeSurface = {
      [S.horizontalTimber]:F.dlt,[S.verticalTimber]:F.dlt,[S.castConcrete]:F.castConcrete,[S.exposedSteel]:F.brushed,
      [S.enamel]:F.enamel,[S.textile]:F.textile,[S.ceramic]:F.ceramic,[S.rammedEarth]:F.rammedEarth,
      [S.ribbedMetal]:F.ribs,[S.frostedGlass]:F.frostedBlock,[S.deckTimber]:F.deckTimber,[S.roofing]:S.roof,
      [S.brick]:F.brick,[S.lining]:F.stucco,[S.climbingGrit]:F.climbingGrit,[S.joinery]:F.joinery
    },
    finish = id => {
      if (['trailer-aluminum','aluminum','zinc','perforated-aluminum','slide-stainless'].includes(id)) return F.brushed;
      if (id === 'weathering-steel') return F.patina;
      if (['charred-wood','reclaimed-boards'].includes(id)) return F.weatheredWood;
      if (id === 'stucco') return F.stucco;
      if (['fiber-cement','cork-panel','recycled-composite','slide-composite'].includes(id)) return F.aggregate;
      if (['corrugated','painted-tin','vinyl'].includes(id)) return F.ribs;
      if (id === 'slide-enamel') return F.enamel;
      if (id === 'polycarbonate') return F.opal;
      const surface = renderFacadeSurface(id);
      return nativeSurface[surface] ?? surface;
    };
  return (layer, name, pick) => {
    const cassette = cassettes.get(name), shell = layer === 'Assembly_Module_Skin',
      facade = pick?.surfaceFacade ?? (shell ? cassette?.facade : layer.startsWith('Assembly_Exterior_Walls') ? core :
        layer.startsWith('Slide_') && !/Support|Frame|Bracket|Platform|Guard/i.test(layer) ? slide : null),
      profile = facade ? finish(facade) : null;
    const fabric = /Awnings?|Fabric|Curtains?|Umbrellas?|^Studio_Cassette_(?:Cloth|Banner)$|_(?:Rugs?|Yarn|Fibre)$/.test(layer),
      pools = /Grass|Water|Graffiti|Snow|Ice|Plaza/.test(layer),
      glass = !fabric && !pools && /Glaz|Glass|Guard|Windows?|Skylight|Gondola|Caterpillar_Cars|Moored_Boats|Canal_Public_Travel|Assembly_Module_(?:Skin|Entry|Auto_Door|Roof)|Lobby_(?:Auto_)?Door|Patio_Enclosure|Lift_Cab/i.test(layer);
    const layerProfile = /Graffiti/.test(layer) ? 0 : /(?:^|[^a-z])ice(?:$|[^a-z])|frozen/i.test(layer) && !/Deflector/.test(layer) ? F.ice :
      /^Site Bow River (?:water|wheel opening)$/i.test(layer) ? F.river :
      /^Assembly_Dock_Stay_Fittings_L/.test(layer) ? F.brushed :
      /^Site_Infinite_Rinse_(?:Monument_Towers|Heat_Cattail)$/.test(layer) ? F.enamel :
      layer === 'Site_Infinite_Rinse_Solar_Thermal' ? F.solar :
      layer === 'Site_Infinite_Rinse_Mist_Tower' ? F.enamel :
      /^Site_Infinite_Rinse_(?:Hydronic_Supply_and_Return|Buried_Heat_Loop)$/.test(layer) ? F.brushed :
      /^(Assembly_Module_Private_Door|Assembly_Core_Room_Door)$/.test(layer) ? S.timber :
      coreTimberFinish(layer) ? F.dlt :
      /^Atrium_(?:Bathing_Pool_Ceramic|Filter_Bed_Ceramic)$/.test(layer) ? F.ceramic :
      /^Atrium_Filter_Bed_(?:Media|Gravel)$/.test(layer) ? F.soil :
      /Solar_Panel/.test(layer) ? F.solar : fabric ? F.textile : /Gravel|Soil|Mulch/.test(layer) ? F.soil :
      layer === 'Site_Verge_Grass' ? S.foliage :
      /^Site_Firehall_Roof_Module_Assembly_Module_Skin$/.test(layer) ? (name === 'Crew ready room' ? S.timber : S.sheet) :
      /Shared_(?:Shelving|Lattice)|Lobby.*Furniture|Module.*Terrace|Boat.*Deck/.test(layer) ? S.timber :
      /^Assembly_(?:Core|Module)_Interior_Process_/.test(layer) ? (layer.endsWith('_Floor') ? S.concrete : F.brushed) :
      /Floor|Public_Walking/.test(layer) && !/Canal|Site|Grass|Walkway/.test(layer) ? F.floor : null;
    const crossGrain = coreTimberFinish(layer) && layer !== 'Assembly_Core_Lift_Shaft' || ['log-siding','larch-lap','vinyl'].includes(facade),
      lamp = /Render_Downlights|Lights|Lighting|Downlights|Heaters/.test(layer),
      carriage = /^(Site_Attraction_Coaster_Cars|Site_Attraction_River_Wheel_Gondola)$/.test(layer),
      coreInterior = /^Assembly_Core_Interior_([^_]+)_/.exec(layer),
      coreProgram = coreInterior && PROGRAMS.find(program => program.id === coreInterior[1]),
      accent = coreProgram ? rgb(coreProgram.color) : cassette?.upholstery,
      room = /Assembly_(Core|Module)_Interior_/.test(layer) ? (accent ? [[accent,F.textile],...furniture] : furniture) : null;
    return (style, blended, rideLens, red, green, blue, gloss) => {
      if (layer === 'Desktop_Site_Light_Pools') return [F.siteLightPool,0,false];
      if (layer.endsWith('_Bridge_Gathering_Light_Projection')) return [F.interiorLightPool,0,false];
      if (layer.endsWith('_Bridge_Gathering_Lights')) return [F.warmPaper,0,false];
      if (layer==='Assembly_Lobby_Chandelier_Lights') return [F.warmPaper,0,false];
      if (layer==='Assembly_Atrium_Accent_Wash') return [F.interiorLightPool,0,false];
      if (layer==='Assembly_Atrium_Accent_Lenses') return [F.warmPaper,0,false];
      if (layer==='Assembly_Core_Lift_Cab_Light') return [F.warmPaper,0,false];
      if (layer==='Assembly_Atrium_Accent_Housings') return [F.brushed,0,false];
      if (layer==='Climbing_Atrium_Belay_Deck_Surface') return [F.textile,0,false];
      if (/_Bridge_Gathering_(?:Table|Hood)$/.test(layer)) return [F.brushed,0,false];
      if (layer === 'Atrium_Filter_Fountain_Spray' ||
          window.polyNationNativeLife && layer === 'Site_Infinite_Rinse_Clean_Water_Spray') return [F.waterSpray,0,false];
      if (layer === 'Atrium_Filter_Water' && blended) return [F.filterWater,0,false];
      if (layer === 'Site_Infinite_Rinse_Cooling_Mist') return [F.coolingMist,0,false];
      if (rideLens) return [carriage ? F.carriageLens : F.rideLens,0,false];
      if (layer.endsWith('_Shared_Paper_Pendant') && red > 0.89) return [F.warmPaper,0,false];
      if (blended) return [style === S.frostedGlass ? F.frostedBlock : glass ? (profile === F.opal ? F.opal : S.glass) : 0,0,false];
      const modeled = room?.find(([[r,g,b]]) => Math.abs(red-r)+Math.abs(green-g)+Math.abs(blue-b) < 0.012)?.[1];
      const authoredFinish = pick?.finishMaterial ? nativeSurface[style] ?? style : null,
        surface = lamp && red > 0.80 ? F.light : authoredFinish ?? modeled ?? profile ??
        (style >= S.verticalTimber ? nativeSurface[style] : layerProfile) ?? layerProfile ?? style;
      // The native deck and DLT tiles run along V. Their web equivalents run along U.
      const rotateGrain = crossGrain || style === S.horizontalTimber ||
        [S.deckTimber,S.timber].includes(style) && pick?.finishMap;
      return [surface, surface === F.light ? 0 : Math.round(clamp(gloss,0,0.8)*8)/8,Boolean(rotateGrain) && style !== S.joinery];
    };
  };
}

function desktopFloorSections(model, point) {
  return model.layers.map((_, f) => {
    const { base, underside } = buildStorey(model,f);
    return { label:f ? 'Level '+(f+1) : 'Ground floor', base:point([0,base,0])[1],
      bottom:point([0,underside,0])[1] - 0.0001, top:point([0,modulePlanCutHeight(base),0])[1], nodes:[] };
  });
}

// Fill the closed contours between successive X stations. Paired crossings
// keep the holes in ring walls, columns and recessed frames clear.
function desktopSectionCaps(segments, height, target) {
  const loops = drawingCutContours(segments);
  const edges = loops.flatMap(loop => loop.map((a,i) => [a,loop[(i+1)%loop.length]]))
    .filter(([a,b])=>Math.abs(a[0]-b[0]) > 1e-7);
  const stations = [...new Set(edges.flatMap(([a,b])=>[a[0],b[0]]))].sort((a,b)=>a-b),
    colour = rgb('#485c52'),
    at = ([a,b],x) => a[2] + (b[2]-a[2])*(x-a[0])/(b[0]-a[0]);
  for (let i=1; i<stations.length; i++) {
    const l = stations[i-1], r = stations[i], m = (l+r)/2;
    if (r-l < 1e-6) continue;
    const hits = edges.filter(([a,b])=>Math.min(a[0],b[0]) < m && m < Math.max(a[0],b[0]))
      .sort((a,b)=>at(a,m)-at(b,m));
    for (let j=1; j<hits.length; j+=2) {
      const a = [l,height,at(hits[j-1],l)], b = [l,height,at(hits[j],l)],
        c = [r,height,at(hits[j],r)], d = [r,height,at(hits[j-1],r)];
      for (const p of [a,b,c,a,c,d]) target.push(...p,0,1,0,...colour,1);
    }
  }
}

// Package the solved architectural mesh as GLB. Vertex colors are retained as
// the basis of the native renderer's physical materials.
function desktopCalgaryMeshes(terrain, registration, winter, stock) {
  const mesh = meshBuilder(), meshes = [];
  // Keep each tile in a typed buffer so the city cannot outgrow the renderer's JS heap.
  const count = drawCalgaryContext(mesh,terrain,registration,winter,stock,() => {
    const groups = mesh.groups.splice(0);
    if (mesh.solid.length) meshes.push({ solid:Float32Array.from(mesh.solid), glass:[], groups,
      renderSurfaces:{solid:[],glass:[]} });
    mesh.solid.length = 0;
  });
  return { meshes, count };
}

function desktopFrameworkBuilding(group) {
  if (group.studioSection || group.presentationCassette || group.presentationShutter !== undefined) return true;
  const { layer } = group;
  if (/^Site_Firehall_/.test(layer)) return !/^Site_Firehall_(?:Rescue_Boat|Winter_)/.test(layer);
  return /^(?:Roof_|Dock_Closure_|Desktop_Swing_|Crane_(?:Roof_|Dock_Guides_|Core_Piers$|Cantilever_Core_Frames$|Lobby_Transfer_Jambs$)|Site_(?:Core_|Atrium_|Lower_Programme|Mast_|Transfer_Girders$|Canal_Atrium_|Canal_Lookout_|Roof_Promenade_Snow$|Snow_On_Top_Modules$|Foundation_(?!Access_|Runway_)))/.test(layer);
}

function desktopAllocationPart({ layer, presentationProgramme, presentationCassette }) {
  if (presentationCassette) return '';
  if (layer === 'Desktop_Allocation_Room') return `room/${presentationProgramme}`;
  const walls = /^(?:Assembly_(?:Exterior_Walls(?:_|$)|Room_Partitions_|Core_(?:Facade_Lining$|Room_Door|Atrium_Window_|Lift_)|Lift_Core_Shear_Walls_|Lobby_(?:Envelope|Glazing|Auto_Door|Door)$)|Infinite_Rinse_Public_Pathroom_(?:Partitions|Portal)$)/,
    floors = /^(?:Assembly_(?:Floor_\d+|(?:Exterior|Atrium)_Slab_Edge|Lobby_Galleries|Roof_Deck|Greenhouse_Ground)|Core_L\d+_Room_Floor_Pattern|Circulation_L\d+_(?:Floor_Pattern|Shared_Lobby_Approach)|Roof_(?:Public_Deck|Public_Walking_Loop|Pedestrian_Links|Retail_Floor)|Infinite_Rinse_Public_Pathroom_(?:Floor|Inlay))$/,
    roof = /^(?:Assembly_Greenhouse_Glazing|Atrium_(?:Insulated_Roof_Panels|Solar_Fins)|Site_Roof_Promenade_Snow)$/,
    waterfront = /^Site_(?:Canal_Atrium_(?:Floor_Edge|Walk_On_Glass)$|Firehall_(?:(?:Boat_Garage|Workshop|Crew)_Deck_Surface$|Boat_Floor_Plate$|Mouth_Enclosure$|Garage_Doors_|Workshop_Enclosure$))/;
  return walls.test(layer) || floors.test(layer) || roof.test(layer) || waterfront.test(layer) ? 'envelope' : '';
}

function desktopScene(meshes, center, finishResolver, live = false, floorSections = []) {
  const bins = new Map(), indexedBins = [null], bounds = (x,y,z) => {
    const u = x-center[0], v = z-center[2], distance = Math.max(Math.abs(u),Math.abs(v)),
      size = distance < 140 ? 30 : distance < 400 ? 105 : 230;
    return [size,Math.floor(u/size),Math.floor(y/35),Math.floor(v/size)].join('_');
  };
  const solidBlock = /^(Assembly_|Module_Balconies_L\d+_|Crane_Cycle_Dock_Shutter|Crane_Cycle_Ground_Cribs|Climbing_(?:L\d+_Wall|Atrium_(?:Wall|Back_Frame))|Dock_Closure_Sealed|Infinite_Rinse_|Swing_|Roof_|Site_(?:District_Pump|District_Pedestrian_Bridge|(?:Moat|Canal_Lookout)_Guards$|Canal_Concrete|Canal_Atrium_(?:Water_Stair|Dock(?:_Vestibule)?$|Public_Landing|Walk_Connector|Ground_Bridge|(?:Bank|Landing|Stair)_Guards)|Foundation|Gantry_Ride|Access_|Public_Realm|Attraction_(?:Canal_Swing_Structure|Swing_Boat_Control|Fitted_Gangway$|Ride_Approach_Guards$|.*(?:Dock|Stair))|Firehall_(?:Boat_(?:Core_Joint|Structure)|Crew_Deck_Surface|Mouth_Enclosure|Garage_Doors_Closed|Workshop_Enclosure|Quay_Stair|Roof_)))/;
  const walk = /^(Reference|Site terrain|Atrium_(?:Bridge|Stair)|Circulation_|Site_(?:District_Path|Canal_Lookout_Deck|Gantry_Ride_Boarding|Attraction_Bank_Path$)|.*(?:Promenade|Plaza|Walkable|Bridge_Deck|_Deck_Surface))/;
  const ornament = /Graffiti|Grain|Joints|Lights|Planting|Snow|Ice|Roof_Solar|_(?:Rooftop_Panels|Water)$/i;
  // Fitted decks and vestibules can share a layer with vertical panes.
  const fittedGlassGuard = /^(?:Assembly_Atrium_(?:Edge_Railings_L\d+|Bridges|(?:Canal_)?Stair(?:_L\d+)?)|Assembly_Lobby_Galleries|Swing_Boarding_Platform_Railing|Site_Canal_Atrium_Dock_Vestibule|Site_Public_Realm_Parcel_Windbreak_Glazing|Roof_Commercial_Retail(?:_Upper)?)$/;
  const under = (layer, kind, vertices, i, guardGlass) => {
    if (layer === 'Swing_Boarding_Stairs') return false;
    if (layer === 'Climbing_Atrium_Belay_Deck_Surface') return kind === 'solid';
    if (walkOnGlassLayer(layer))
      return vertices[i+4] > .55;
    if (kind === 'solid' && /_Bridge_Gathering_(?:Table|Tray)$/.test(layer)) return true;
    if (/^(?:Site canal ice|Site_Public_Canal_Ice_Access|Site_Infinite_Rinse_Winter_Practice_Ice)$/.test(layer))
      return vertices[i+4] > 0.55;
    if (ornament.test(layer)) return false;
    if (kind === 'glass') return Math.abs(vertices[i+4]) < 0.8 &&
      (guardGlass || /Glazing|Module_(?:Skin|Windows)|Patio_Enclosure/.test(layer));
    return solidBlock.test(layer) || /^Atrium_(?:Filter_(?:Bed_(?:Media|Ceramic)|Bench_(?:Timber|Upholstery))|Bathing_Pool_Ceramic|Mast_Timber)/.test(layer) ||
      /^Site_Infinite_Rinse_(?:Court|Pad|Monument_Towers|Warming_Shelter|Splash_Fixtures)/.test(layer) ||
      walk.test(layer) && vertices[i+4] > 0.55;
  };
  const hasFace = (vertices, i) => {
    if (vertices[i+3] === 0 && vertices[i+4] === 0 && vertices[i+5] === 0) return false;
    // Quantizing to desktop GLB positions can also collapse a clipped sliver.
    const x = Math.fround(vertices[i]), y = Math.fround(vertices[i+1]), z = Math.fround(vertices[i+2]),
      ux = Math.fround(vertices[i+10])-x, uy = Math.fround(vertices[i+11])-y, uz = Math.fround(vertices[i+12])-z,
      vx = Math.fround(vertices[i+20])-x, vy = Math.fround(vertices[i+21])-y, vz = Math.fround(vertices[i+22])-z;
    return uy*vz !== uz*vy || uz*vx !== ux*vz || ux*vy !== uy*vx;
  };
  const sources = [], fixtureLights = [], cutSources = new Map(),
    planes = floorSections.map(({bottom,top})=>[
      {x:0,y:-1,z:0,level:-bottom},{x:0,y:1,z:0,level:top}
    ]),
    pitch = floorSections.length > 1 ? floorSections[1].bottom - floorSections[0].bottom : 4;
  const cutSource = (key, kind, floor, finishMap) => {
    if (!cutSources.has(key)) cutSources.set(key,{a:[],kind,floor,finishMap});
    return cutSources.get(key).a;
  };
  for (const [mesh,kind] of meshes.flatMap(mesh=>[[mesh,'solid'],[mesh,'glass']])) {
    const a = mesh[kind], finishes = mesh.renderSurfaces[kind];
    for (const [index, group] of mesh.groups.entries()) {
      const { layer, name } = group, from = group[kind], end = mesh.groups[index+1]?.[kind] ?? a.length,
        localLayer = layer.replace(/^Site_Firehall_Roof_Module_/,''),
        guardGlass = kind === 'glass' && (fittedGlassGuard.test(layer) || /Guard|Atrium_Railings/.test(layer));
      if (end <= from || layer === 'Swing_Crown_and_Seats' || localLayer === 'Module_Lighting_Pool' ||
          (live && layer === 'Atrium_Solar_Fins') ||
          (layer === 'Reference' && kind !== 'solid')) continue;
      const movement = /^(Assembly_(?:Core_Lift_(?:Leaf|Cab|Cab_Door)|Core_Room_Door|Module_Private_Door|(?:Module|Lobby)_Auto_Door)|Desktop_Swing_(?:Crown|Chain|Seat))$/.exec(layer),
        part = group.cyclePart ?? group.nativeMotion,
        binding = part ? 'Desktop_Motion' : layer === 'Assembly_Core_Lift_Cab_Light'
          ? 'Assembly_Core_Lift_Cab' : movement?.[1] ?? '',
        label = part ?? name, cycleDoor = group.cyclePart && layer === 'Assembly_Module_Private_Door'
          ? `${layer}/${name}/${part}` : '',
        physical = !binding || binding === 'Assembly_Module_Private_Door' || binding === CORE_ROOM_DOOR ||
          group.cyclePart?.startsWith(GANTRY_CYCLE_MODULE) || group.cyclePart?.startsWith(GANTRY_CYCLE_GATE),
        occupied = /^(?:Site_Attraction|Site_Canal)_Passengers$/.test(layer) ? 'passenger' :
          layer === 'Site_Canal_Public_Travel' ? 'travel' : '';
      const finishFor = finishResolver(layer,name,group.pick), city = layer === 'Desktop_Calgary_Context',
        finishMap = kind === 'solid' ? group.pick?.finishMap : null, sourceIndex = sources.length;
      const cassette = group.presentationCassette,
        shell = cassette && kind === 'solid' && /^(?:Assembly_Module_(?:Roof|Skin|Chassis|Frame|Terrace)|Site_Snow_On_Top_Modules)$/.test(localLayer),
        presentationPart = live && dockStudyFixture(layer) ? 'study' : cassette ? `${cassette.id}/${shell ? 'shell' : 'fittings'}` :
          group.presentationShutter !== undefined ? `${group.presentationShutter}/shutter` : '';
      const frameworkContext = live && !desktopFrameworkBuilding(group),
        allocationPart = live ? desktopAllocationPart(group) : '';
      const inspect = floorSections.length && group.studioSection && !/^Render_Downlights$/.test(layer),
        spans = i => [Math.min(a[i+1],a[i+11],a[i+21]),Math.max(a[i+1],a[i+11],a[i+21])],
        whollyInside = (low,high) => {
          const f = Math.floor((low-floorSections[0].bottom)/pitch);
          return f >= 0 && f < floorSections.length && high <= floorSections[f].top ? f : -1;
        };
      const capCuts = new Map(), capGroup = kind === 'solid' &&
        /Wall|Column|Partition|_Skin$|Core_Lift_Shaft|Dock_Closure|_Slab/i.test(layer);
      const circuit = group.pick?.moduleCircuit?.id, lens = localLayer === 'Module_Lighting_Lens';
      if (lens) {
        const position = [0,0,0];
        for (let i=from;i<end;i+=10) for (let j=0;j<3;j++) position[j]+=a[i+j]/((end-from)/10);
        position[1]-=.035;
        fixtureLights.push({position,circuit,part,reach:4,intensity:.61});
      }
      const keyFor = (i, isolated = -1) => {
        const style = group.cityFinish ?? (finishes[i/10] || (layer === 'Desktop_Swing_Chain' ? RENDER_SURFACE.steel : 0));
        const blend = kind === 'glass' && (circuit !== undefined || a[i+9] < 0.99);
        const tile = city ? `city/${group.cityCell ?? Math.floor(a[i]/480) + '/' + Math.floor(a[i+2]/480)}` :
          layer === 'Desktop_Site_Light_Pools' ? layer : binding ? label : presentationPart || bounds(a[i],a[i+1],a[i+2]);
        const rideLens = kind === 'solid' && a[i+9] === RIDE_LENS,
          collides = physical && !rideLens && under(layer, kind, a, i, guardGlass);
        const finish = circuit === undefined ? finishFor(style,blend,rideLens,a[i+6],a[i+7],a[i+8],kind === 'solid' ? a[i+9]-1 : 0) :
          [lens ? DESKTOP_FINISH.moduleLens : moduleLightOpacity(a[i+9]) >= .99 ? DESKTOP_FINISH.privateWindow : RENDER_SURFACE.glass,0,false];
        if (isolated >= 0) return ['cut',style,blend,false,'',...finish,'','','',isolated,'','','',
          finishMap ? sourceIndex : ''].join('|');
        const section = inspect ? whollyInside(...spans(i)) : -1;
        return [tile, style, blend, collides, binding, ...finish, occupied, cycleDoor, circuit, section, presentationPart,
          frameworkContext ? 'context' : '',allocationPart,finishMap ? 'uv' : '',collides && guardGlass ? 'guard' : ''].join('|');
      };
      // Keep the bin index from the counting pass. Packing no longer has to
      // repeat finish classification, section tests and key allocation.
      const ids = new Uint32Array((end-from)/30);
      sources.push({ a, kind, from, end, ids, layer, name, finishMap });
      for (let i = from; i+29 < end; i += 30) {
        if (!hasFace(a, i)) continue;
        const key = keyFor(i);
        let bin = bins.get(key);
        if (!bin) {
          bin = { key, id:indexedBins.length, name:label, occupied, cycleDoor, city, cityRange:group.cityRange,
            programme:cassette?.programme,count:0,stride:finishMap ? 36 : 28,min:[Infinity,Infinity,Infinity],
            max:[-Infinity,-Infinity,-Infinity] };
          bins.set(key,bin);
          indexedBins.push(bin);
        }
        bin.count += 3;
        ids[(i-from)/30]=bin.id;
        if (!inspect) continue;
        const [low,high] = spans(i);
        if (whollyInside(low,high) >= 0) continue;
        const first = Math.max(0,Math.ceil((low-floorSections[0].top)/pitch-1e-7)),
          last = Math.min(floorSections.length-1,Math.floor((high-floorSections[0].bottom)/pitch+1e-7));
        if (first > last) continue;
        const triangle = [i,i+10,i+20].map(offset=>a.slice(offset,offset+10));
        for (let f=first; f<=last; f++) {
          const [bottom,top] = planes[f];
          const polygon = clipDrawingPolygon(clipDrawingPolygon(triangle,bottom),top);
          if (polygon.length < 3) continue;
          const cut = cutSource(keyFor(i,f),kind,f,finishMap);
          for (let j=1; j+1<polygon.length; j++) cut.push(...polygon[0],...polygon[j],...polygon[j+1]);
          if (capGroup && low < top.level - 1e-6 && high > top.level + 1e-6)
            collectDrawingCut(triangle.map(vertex=>vertex.slice(0,3)),top,capCuts,f);
        }
      }
      for (const [f,segments] of capCuts) {
        const key = ['cut',0,false,false,'',0,0,false,'','','',f].join('|');
        desktopSectionCaps(segments,floorSections[f].top+0.0005,cutSource(key,'solid',f));
      }
    }
  }
  for (const [key,{a,kind,floor,finishMap}] of cutSources) {
    // Clipping can leave degenerate slivers. Compact before reserving GLB bytes.
    let count = 0;
    for (let i=0; i+29<a.length; i+=30) if (hasFace(a,i)) {
      if (count !== i) for (let k=0; k<30; k++) a[count+k] = a[i+k];
      count += 30;
    }
    a.length = count;
    if (!count) continue;
    const bin={key,name:floorSections[floor].label,onlyFloor:true,count:count/10,stride:finishMap ? 36 : 28,
      min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
    bins.set(key,bin);
    sources.push({a,kind,from:0,end:count,bin,layer:'Floor section',name:floorSections[floor].label,finishMap});
  }
  const doc = { asset: { version:'2.0', generator:'Poly Nation' }, scene:0,
    scenes:[{nodes:[]}], nodes:[], meshes:[], materials:[], buffers:[{byteLength:0}], bufferViews:[], accessors:[] };
  const materialIds = new Map();
  let size = 0;
  for (const bin of bins.values()) {
    bin.offset = size;
    bin.write = size;
    size += bin.count * bin.stride;
  }
  const bytes = new ArrayBuffer(size), payload = new DataView(bytes),
    linear = Array.from({length:256}, (_, i) => Math.round((i/255 <= .04045 ?
      (i/255)/12.92 : ((i/255 + .055)/1.055)**2.4) * 255));
  const byte = x => Math.round(clamp(x,0,1)*255);
  const colorEncoder = x => linear[byte(x)];
  for (const { a, from, end, ids, bin:cutBin, kind, layer, name, finishMap } of sources) for (let i = from; i+29 < end; i += 30) {
    const bin = cutBin ?? indexedBins[ids[(i-from)/30]];
    if (!bin) continue;
    const uv = finishMap ? mappedFinishUV(finishMap,a,i) : null;
    for (const j of [i, i+10, i+20]) {
      const pos = bin.write;
      for (let axis=0; axis<3; axis++) {
        const coordinate = Math.fround(a[j+axis]);
        if (!Number.isFinite(coordinate) || !Number.isFinite(a[j+3+axis]))
          throw new Error(`Invalid native geometry in ${layer} (${name}).`);
        bin.min[axis] = Math.min(bin.min[axis], coordinate);
        bin.max[axis] = Math.max(bin.max[axis], coordinate);
        payload.setFloat32(pos+axis*4,coordinate,true);
        payload.setFloat32(pos+12+axis*4,a[j+3+axis],true);
      }
      for (let c=0; c<3; c++) payload.setUint8(pos+24+c,colorEncoder(a[j+6+c]));
      payload.setUint8(pos+27,kind === 'glass' ? byte(moduleLightOpacity(a[j+9])) : 255);
      if (uv) {
        const k = (j-i)/5;
        payload.setFloat32(pos+28,uv[k],true);
        payload.setFloat32(pos+32,uv[k+1],true);
      }
      bin.write += bin.stride;
    }
  }
  const moving = {}, finishes = {}, occupied = [], litNodes = {}, cityNodes = [], cityRanges = {}, twoSidedGuardNodes = [],
    cassetteNodes = {}, frameworkContext = [], allocationNodes = {}, studyFixtures = [];
  for (const bin of bins.values()) {
    const [, profile, alpha, solid, binding, detailed, sheen, crossGrain,,,circuit,section,presentationPart,context,allocation,,guard] = bin.key.split('|'),
      material = profile + '/' + alpha;
    if (!materialIds.has(material)) {
      materialIds.set(material,doc.materials.length);
      doc.materials.push({name:'Family_' + profile + '_' + alpha, doubleSided:true,
        alphaMode:alpha === 'true' ? 'BLEND':'OPAQUE',
        pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:0.85}});
    }
    const view = doc.bufferViews.push({buffer:0,byteOffset:bin.offset,
      byteLength:bin.count*bin.stride,byteStride:bin.stride,target:34962})-1;
    const accessor = (offset, type, componentType, extra={}) => doc.accessors.push({bufferView:view,
      byteOffset:offset,count:bin.count,type,componentType,...extra})-1;
    const attributes = { POSITION:accessor(0,'VEC3',5126,{min:bin.min,max:bin.max}), NORMAL:accessor(12,'VEC3',5126),
      COLOR_0:accessor(24,'VEC4',5121,{normalized:true}) };
    if (bin.stride > 28) attributes.TEXCOORD_0 = accessor(28,'VEC2',5126);
    const shape = doc.meshes.push({primitives:[{attributes,material:materialIds.get(material)}]})-1,
      name = 'PN_' + (bin.onlyFloor ? 'Cut_' : solid === 'true' ? 'Solid_' : 'Visual_') + doc.nodes.length,
      node = doc.nodes.push({mesh:shape,name})-1;
    doc.scenes[0].nodes.push(node);
    if (guard === 'guard') twoSidedGuardNodes.push(name);
    if (Number(section) >= 0) floorSections[Number(section)].nodes.push(name);
    if (detailed !== profile || sheen !== '0' || crossGrain === 'true' || attributes.TEXCOORD_0 !== undefined)
      finishes[name] = [Number(detailed),Number(sheen),crossGrain === 'true',attributes.TEXCOORD_0 !== undefined];
    if (binding) (moving[binding + '/' + bin.name] ??= []).push(name);
    if (bin.cycleDoor) (moving[bin.cycleDoor] ??= []).push(name);
    if (presentationPart === 'study') studyFixtures.push(name);
    else if (presentationPart) {
      const [id,role] = presentationPart.split('/');
      const cassette = cassetteNodes[id] ??= { id:Number(id), shell:[], fittings:[], shutter:[] };
      cassette[role].push(name);
      if (bin.programme) cassette.programme = bin.programme;
    }
    if (bin.occupied) occupied.push(name);
    if (context === 'context') frameworkContext.push(name);
    if (allocation) (allocationNodes[allocation] ??= []).push(name);
    if (bin.city) {
      cityNodes.push(name);
      cityRanges[name] = bin.cityRange;
    }
    if (circuit !== '') (litNodes[circuit] ??= []).push(name);
  }
  doc.buffers[0].byteLength = size;
  const json = new TextEncoder().encode(JSON.stringify(doc)), padding = (4-json.length%4)%4,
    words = values => new Uint8Array(new Uint32Array(values).buffer),
    total = 12+8+json.length+padding+8+size;
  return { moving, finishes, occupied, litNodes, fixtureLights, cityNodes, cityRanges, cassetteNodes, frameworkContext, allocationNodes, studyFixtures, twoSidedGuardNodes,
    geometry:[words([0x46546c67,2,total]),words([json.length+padding,0x4e4f534a]),
      json,new Uint8Array(padding).fill(32),words([size,0x004e4942]),new Uint8Array(bytes)] };
}

function desktopCassettePresentation(cassetteNodes, model, point, angle, allocation, studyFixtures) {
  const slots = new Map(model.slots.map(slot => [slot.i,slot])),
    palette = [...P,VACANCY.find(entry => entry.id === 'retail')].map(({id,name,color}) => ({id,name,color}));
  const fitted = Object.values(cassetteNodes).filter(cassette => cassette.shell.length).map(cassette => {
    const slot = slots.get(cassette.id);
    if (!slot) return cassette;
    const yaw = slot.angle + angle, axis = [Math.cos(yaw),0,Math.sin(yaw)];
    if (!cassette.shutter.length) return {...cassette,axis,bay:slot.j,floor:slot.f};
    const storey = buildStorey(model,slot.f), bay = dockBayOpening(model,slot),
      top = dockBayHead(storey)-DOCK_ENTRY.shutterPocket, leaf = (top-dockWalkLevel(storey))/2, hinge = bay.plane-.05;
    return {...cassette, axis, bay:slot.j,floor:slot.f,
      closure:{ point:point([hinge*Math.cos(slot.angle),top,hinge*Math.sin(slot.angle)]),width:bay.width,leaf } };
  });
  const study = dockStudySlots(model,point,angle).map(slot=>{
    const parts = cassetteNodes[slot.id];
    return {...slot,nodes:parts ? [...parts.shell,...parts.fittings] : []};
  });
  return { palette, slots:fitted, allocation, study, studyFixtures };
}

async function desktopPresentationFigure(figure) {
  const { width, height } = figure.viewBox.baseVal,
    image = new Image(), canvas = document.createElement('canvas');
  figure.setAttribute('width', width);
  figure.setAttribute('height', height);
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(figure));
  await image.decode();
  canvas.width = 1500;
  canvas.height = Math.round(canvas.width * height / width);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

function desktopLightFields(mesh, live) {
  const lights = mesh.nativeLights ?? [];
  if (live && lights.some(light => light.footprint)) {
    // Batch the fitted receivers in one visual mesh, outside the budget for shadowed lights.
    mesh.mark('Desktop_Site_Light_Pools', 'Warm light on paths and decks');
    for (const { footprint, intensity, colour } of lights)
      if (footprint) drawSiteLightFootprint(mesh, footprint, intensity, colour ? rgb(colour) : undefined);
  }
  return lights.map(({ footprint, ...light }) => light);
}

// Ship the shared ride pose and suspension coordinates so the native viewers
// animate the same crown, four chain attachments and side-by-side chairs.
function desktopSwing(scene, graph, point, angle) {
  const { placed, mesh } = scene, ride = placed.feature.ride,
    landing = graph.nodes.find(node => node.kind === 'swing' && graph.reachable.has(node.id)),
    clock = -SWING_CYCLE.boarding - SWING_CYCLE.ascent, rest = swingPose(ride, clock), parts = meshBuilder();
  if (!mesh.groups.some(group => group.layer === 'Swing_Crown_and_Seats')) return null;
  buildSwing(parts, ride, rest, true);
  const companions = window.polyNationNativeLife ? ['knit','halter'].map((cast,index) => {
    const rider = swingRiderFrame(rest,1-index);
    return { cast, frame:desktopPose(point(rider.point(0.279)),
      sub(point(rider.at(1,0,0)),point(rider.at(0,0,0))),
      sub(point(rider.at(0,1,0)),point(rider.at(0,0,0)))) };
  }) : [];
  if (scene.district) placeMotionVertices(parts.solid,0,parts.solid.length,placed.sitePlan);
  const start = mesh.solid.length;
  for (const item of parts.solid) mesh.solid.push(item);
  for (const group of parts.groups) mesh.groups.push({ ...group,
    solid:start+group.solid, glass:mesh.glass.length, lines:mesh.lines.length });
  const interval = 0.125, count = SWING_CYCLE_TOTAL / interval;
  return { anchor:landing ? point(landing.p) : null, pivot:point([0,0,0]), angle, interval, duration:SWING_CYCLE_TOTAL,
    boarding:SWING_CYCLE.boarding, unload:SWING_CYCLE.unload, attach:rest.attach,
    direction:rest.direction, gondolas:rest.gondolas, suspension:SWING_SUSPENSION,
    rider:{ across:-rest.direction*SWING_RIDER_SPACING/2, along:SWING_RIDER_ALONG, height:SWING_RIDER_EYE },
    companions,
    frames:Array.from({length:count+1},(_,i)=>{
      const pose = swingPose(ride,clock+i*interval);
      return [pose.crown,pose.rad,pose.seatY,pose.angle,pose.wind];
    }) };
}

// Send bounded pieces directly from the GLB buffers. Constructing and sending
// one Blob can require a second copy of the entire scene in the browser.
const desktopSceneChunkBytes = 8 << 20;

async function writeDesktopGeometry(geometry, write) {
  const total = geometry.reduce((n, part) => n + part.byteLength,0);
  let offset = 0;
  for (const part of geometry) for (let i=0;i<part.byteLength;i+=desktopSceneChunkBytes) {
    const chunk = part.subarray(i,i+desktopSceneChunkBytes);
    await write(chunk,offset,total);
    offset += chunk.byteLength;
  }
}

async function bakeDesktopProject() {
  class BakeConnectionError extends Error {}
  const api = new URLSearchParams(location.search).get('key');
  const endpoint = name => './' + name + '?key=' + encodeURIComponent(api);
  const stage = phase => fetch(endpoint('__stage'),{method:'POST',body:phase}).catch(()=>{});
  async function request(path, action, options) {
    let response;
    for (let attempt=0;attempt<3;attempt++) {
      try {
        response = await fetch(path, options);
        break;
      } catch (error) {
        if (!(error instanceof TypeError) || attempt === 2)
          throw new BakeConnectionError(`The local importer lost its connection while ${action}.`, {cause:error});
        await new Promise(resolve => setTimeout(resolve,400*(attempt+1)));
      }
    }
    if (!response.ok) {
      const detail = (await response.text()).trim();
      throw new Error(detail || `The local importer could not finish ${action} (HTTP ${response.status}).`);
    }
    return response;
  }
  const send = (name, action, body, query = '') =>
    request(endpoint(name)+query, action, {method:'POST',body});
  try {
    const response = await request(endpoint('__project'),'reading the project JSON');
    const authored = await response.json();
    if (!authored?.state || typeof authored.state !== 'object') throw new Error('Choose a Poly Nation project JSON file.');
    await stage('layout');
    restoreProjectInputs(authored);
    const assignments = materialWorkspace.assignments(), live = window.polyNationNativeLife === true,
      scene = buildRenderScene(model,assignments,{walkthrough:true,moduleInteriors:true,gpu:true,nativeLighting:true,
        nativeMotion:live,presentationExchange:window.polyNationPresentationExchange === true,extent:live ? 'district' : 'parcel'}),
      {placed,district,conditions,mesh} = scene, plan = placed.sitePlan, graph = buildNavigation(placed),
      angle = district ? plan.angle : 0, c = Math.cos(angle), s = Math.sin(angle),
      point = ([x,y,z]) => district ? [plan.position[0]+c*x-s*z,y+plan.foundation,plan.position[1]+s*x+c*z] : [x,y,z],
      next = graph.edges[graph.entry]?.[0]?.path.at(-1),
      entry = graph.nodes[graph.entry]?.p ?? [placed.R+4,0.4,0], toward = next ?? [0,0,0],
      swing = desktopSwing(scene,graph,point,angle),
      ground = exploreGround(mesh,live);
    await stage('routes');
    const life = live ? desktopLife(scene,graph,point,authored,ground) : null,
      soundscape = live ? {...sceneAudioLayout(scene,graph),settings:SCENE_SOUNDS,samples:SCENE_SOUND_SAMPLE} : null,
      floorSections = live ? desktopFloorSections(placed,point) : [];
    await stage('context');
    const city = live && district ? desktopCalgaryMeshes(plan.terrain,siteWorkspace.registration,conditions.winter,
        await loadCalgaryMassing('studio').catch(()=>({buildings:[],rivers:[]}))) : {meshes:[],count:0};
    await stage('geometry');
    const exteriorLights = desktopLightFields(mesh,live),
      {moving,finishes,occupied,litNodes,fixtureLights,cityNodes,cityRanges,cassetteNodes,frameworkContext,allocationNodes,studyFixtures,twoSidedGuardNodes,geometry} =
        desktopScene([mesh,...city.meshes],point([0,0,0]),desktopFinishResolver(placed,assignments),live,floorSections),
      lights = mesh.renderLighting;
    const {stops} = prepareExploreAccess(scene,graph,point,ground);
    const lobbyFronts = lobbyEntranceFronts(placed),
      roomDoors = mesh.groups.flatMap(group => {
        const door = group.pick?.roomDoor, nodes = moving[CORE_ROOM_DOOR+'/'+group.name];
        return door && nodes ? [{ nodes, sill:point(door.sill), hinge:point(door.hinge), yaw:door.yaw+angle,
          reach:door.width/2+.48, private:true, room:door.label || 'Programme room' }] : [];
      }),
      move = Object.entries(moving).filter(([key])=>/^Assembly_(?:(?:Module|Lobby)_Auto_Door|Module_Private_Door)\//.test(key)).map(([key,nodes])=>{
      const [layer,id,side] = key.split('/');
      if (layer === 'Assembly_Lobby_Auto_Door') {
        const door = lobbyFronts[Number(id)];
        return { nodes, sill:point(door.centre), yaw:door.yaw+angle, side:Number(side),
          travel:door.slide, reach:door.opening/2+0.28, lobby:true };
      }
      const slot = placed.slots.find(x=>x.i===Number(id));
      const transform = craneFrame(null,slot.angle);
      const floor = dockWalkLevel(buildStorey(placed,slot.f)), foot = dockFootRadius(placed), yaw = slot.angle+angle;
      if (layer === 'Assembly_Module_Private_Door') {
        const { wall } = furnishedModulePlan(placed, slot, assignments, placed.seed);
        return { nodes, yaw, sill:point(transform.point(foot+wall+0.035,0,floor)),
          hinge:point(transform.point(foot+wall+0.035,-DOCK_ENTRY.width/2+0.009,floor)), private:true,
          ...(side ? { cyclePart:side } : {}) };
      }
      return {nodes,sill:point(transform.point(foot,0,floor)), yaw, side:Number(side)};
    });
    await stage('presentation');
    const siteStudy = live ? siteWorkspace.phase3Plan(model) : null,
      dockPlan = live ? dockComparisonPlan(placed,assignments) : null,
      drawings = live ? await Promise.all([
        desktopPresentationFigure(programmeAreaFigure(placed)),
        desktopPresentationFigure(firehallStudyFigure(placed,siteStudy.plan,fitFirehallResponse(siteStudy.plan,siteStudy.fitted))),
        dockPlan && desktopPresentationFigure(dockPlan.figure).then(image=>({image,alt:dockPlan.alt,note:dockPlan.note}))
      ]) : [];
    const stair = swing && placed.feature.ride.roofPitch?.stairs ? swingBoardingStairLayout(placed) : null,
      swingStair = stair?.walk.map(({r,y}) => [-stair.half,stair.half].map(x => point(stair.point(r,x,y))));
    const metadata = {
      version:1, seed:placed.seed, floors:placed.layers.length, district, modules:placed.count,
      floorSections, ...(live && {presentation:studioRationaleDeck(scene,siteStudy,...drawings)}),
      ...(live && { cassettes:desktopCassettePresentation(cassetteNodes,placed,point,angle,allocationNodes,studyFixtures), frameworkContext }),
      start:point(entry), forward:point(toward), focus:point([0,placed.roofPlan.y*0.48,0]), extent:placed.R+24,
      sunlight:conditions.light.direction, sunBearing:mesh.renderBearing ?? 0,
      winter:conditions.winter, day:conditions.date, time:conditions.clock,
      weather:{...exportSiteWeather(mesh),...(district && {terrainDatum:plan.terrain.datum})},
      ...(soundscape && {soundscape}),
      ...(live && mesh.studioGrass?.length && {grassRoots:mesh.studioGrass}),
      lift:stops.map(stop=>Object.fromEntries(Object.entries(stop).filter(([key])=>key!=='bank').concat([['bank',stop.bank.id],['base',stop.bank.base]]))),
      liftLights:mesh.groups.filter(group=>group.layer==='Assembly_Core_Lift_Cab').map(({name,pick})=>({
        binding:'Assembly_Core_Lift_Cab/'+name, position:point(pick.liftCabLight)
      })),
      move:move.concat(roomDoors), moving, swing, ...(swingStair && {swingStair}), finishes, occupied, twoSidedGuardNodes,
      people:mesh.nativePeople ?? [], ...(life && {life}),
      ...(placed.greenhouse && placed.feature.ride?.roofPitch && { atriumDaylight: {
        center:point([0,buildStorey(placed,0).base,0]), radius:placed.r, height:placed.feature.ride.roofPitch.eaveY-buildStorey(placed,0).base,
        ...atriumEnvelopeOptions(placed)
      } }),
      ...(live && mesh.atriumFins && { atriumFins: {
        mode:mesh.atriumFins.mode, chord:ATRIUM_FIN.chord, blades:mesh.atriumFins.blades
      } }),
      ...(city.count && {cityContext:{ count:city.count,nodes:cityNodes,ranges:cityRanges }}),
      moduleLighting: { circuits:[...(mesh.moduleLights?.circuits.values() ?? [])], nodes:litNodes },
      fields:lights.lamps.flatMap((level,f)=>level.filter(light=>light.intensity>=.36 &&
        !['chandelier','promenade','accent'].includes(light.fixture) && (!live || light.fixture !== 'paper')).map(light=>({
        position:point([light.x,light.height ?? buildStorey(placed,f).soffit-(light.fixture === 'pendant' ? .40 : .13),light.z]),
        reach:light.reach, intensity:light.intensity, ...(light.fixture==='corridor' && {corridor:true,spotAngle:58})
      }))).concat(fixtureLights,exteriorLights,mesh.groups.flatMap(({pick}) => {
        const accents=pick?.atriumLamps ?? (pick?.atriumLamp ? [pick.atriumLamp] : []);
        if (accents.length) return accents.map(lamp=>({...lamp,position:point(lamp.position),target:point(lamp.target),accent:true}));
        if (pick?.bridgePendant) return [{position:point(pick.bridgePendant),reach:3.3,intensity:0.85,pendant:true}];
        if (pick?.lobbyPendant) return [{position:point(pick.lobbyPendant),reach:4.5,intensity:1.26,pendant:true}];
        if (pick?.lobbyChandelier) return [{position:point(pick.lobbyChandelier),reach:8.4,intensity:1.05,pendant:true}];
        return [];
      }))
    };
    await stage('save');
    await send('__metadata','saving the scene description',JSON.stringify(metadata));
    const updated = exportProjectData();
    if (authored.workspaces?.navigation) updated.workspaces.navigation = authored.workspaces.navigation;
    if (authored.workspaces?.studio) updated.workspaces.studio = authored.workspaces.studio;
    await send('__save','saving the project settings',JSON.stringify(updated));
    await writeDesktopGeometry(geometry,(chunk,offset,total) =>
      send('__scene','transferring the native geometry',chunk,`&offset=${offset}&total=${total}`));
    await send('__ready','opening the completed scene');
  } catch (error) {
    const kind = error instanceof BakeConnectionError ? '&kind=connection' : '';
    await fetch(endpoint('__error')+kind,{method:'POST',body:String(error.message || error)});
  } finally {
    // The hidden Windows renderer can close its own window before the helper exits.
    window.chrome?.webview?.postMessage('poly-nation-bake-done');
  }
}
bakeDesktopProject();
