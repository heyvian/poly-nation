"""Check the published starting project, reset, and its three-piece CLT courses."""
import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1], published_defaults=True) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--disable-webgl'],
    )
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)

    def check_defaults():
        page.wait_for_function('model?.seed === 609 && !pending && $("appWorking").hidden', timeout=60000)
        expect(page.locator('#openExplore')).to_have_attribute('aria-current', 'page')
        assert page.evaluate('''() => {
          const baseline = POLY_NATION_DEFAULT_PROJECT,
            site = siteWorkspace.exportDesign(), drawing = openDrawingWorkspace.exportDesign(),
            build = openBuildWorkspace.exportDesign(), explore = exploreWorkspace.exportDesign(),
            same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
          return state.floors === baseline.state.floors && state.inspect === baseline.state.inspect &&
            same(state.relations, baseline.state.relations) && same(state.cluster, baseline.state.cluster) &&
            siteWorkspace.hasTerrain && siteWorkspace.linked && same(site.pin, baseline.site.pin) &&
            same(site.attractions, baseline.site.attractions) && site.terrain.count === baseline.site.terrain.count &&
            build.layers.dockStructure === baseline.workspaces.build.layers.dockStructure &&
            drawing.settings.document === baseline.workspaces.drawings.settings.document &&
            same(explore.feet, baseline.workspaces.explore.feet) &&
            same(materialWorkspace.assignments(), baseline.workspaces.materials.assignments);
        }''')

    check_defaults()
    atrium = page.evaluate('''() => {
      const {model:placed,plan,bearing} = siteWorkspace.phase3Plan(model),
        windows = climateRoomWindows(placed).flat(), outline = coreOutline(placed),
        plants = placed.layers.map((_,f)=>atriumIrrigatedPlanter(placed,f)).filter(Boolean),
        floor = buildStorey(placed,0), wall = {...meshBuilder(),extent:placed.R,H:floor.soffit},
        top = dockWalkLevel(floor), {cells} = atriumFilterLayout(placed,atriumFilterMode()),
        pipes = atriumPoolCircuit(placed,cells,top), axis = placed.greenhouse.axis,
        across = ([x,z])=>z*Math.cos(axis)-x*Math.sin(axis),
        wildlife = {m:placed,people:[],animals:Array.from({length:3},(_,i)=>({i,kind:'squirrel'}))};
      seedAtriumWildlife(wildlife);
      const climber = wildlife.animals.find(a=>a.atriumWildlife?.route.kind==='mast'),
        trail = climber?.atriumWildlife.route.points ?? [],
        turns = trail.slice(1).map(([x,,z],i)=>trail[i][0]*z-trail[i][2]*x);
      if (climber) {
        const motion = climber.atriumWildlife;
        motion.at = .16;
        climber.p = wildlifeTrailPoint(trail,motion.at);
        wildlife.wildlifeObserver = [climber.p[0],climber.p[1]-1.05,climber.p[2]];
        advanceAtriumWildlife(climber,wildlife,.10);
      }
      wall.mark('Assembly_Room_Partitions_1');
      wall.sector(placed.r,placed.r+.12,0,TAU,floor.base,floor.soffit-floor.base,rgb('#c4b7a1'));
      const options = {position:plan.position,bearing,water:plan.water,
          model:placed,supportPlan:plan,includeTerrain:false,includeFoundations:false,includeDistrictPaths:false,
          includeContextBuildings:false,showWater:false},
        placedMesh = siteAssemblyMesh(wall,plan.terrain,{...options,buildingCoordinates:true}),
        walk = {...meshBuilder(),extent:placed.R,H:floor.soffit};
      drawGreenhouseGround(walk,placed,floor.base);
      const landing = siteAssemblyMesh(walk,plan.terrain,options), canal = plan.canalAtrium,
        {point,stair,approach,dry} = canal.portal,
        {half,railInner,railOuter} = CANAL_DOCK_LANDING;
      drawCanalAtriumEnclosure(landing,placed,plan);
      const guard = exploreGround(landing),
        blocks = (along,across) => {
          const [x,y,z] = point(along,across);
          return guard.blocked(x,z,y);
        },
        atCorner = point(stair.side*(half-.14),-.72);
      const solidCorner = guard.surface(atCorner[0],atCorner[2],atCorner[1]);
      const returnDeck = canal.portal.returnDeck,
        insert = landing.groups.findIndex(g=>g.name==='Fitted floor return to the curved atrium slab'),
        floorReturn = insert<0 ? [] : landing.solid.slice(landing.groups[insert].solid,landing.groups[insert+1].solid),
        railMid = returnDeck && drawingMix(point(-stair.side*half,railOuter),returnDeck.guardEnd,.5),
        wet = [point(0,1)[0]-point(0,0)[0],point(0,1)[2]-point(0,0)[2]];
      const bays = windows.filter(w=>w.projection), connectorIndex = landing.groups.findIndex(g=>
        g.layer==='Site_Canal_Atrium_Walk_Connector'),
        connector = landing.solid.slice(landing.groups[connectorIndex].solid,landing.groups[connectorIndex+1].solid);
      return {
        intactWalls: wall.solid.length>0 && placedMesh.solid.length===wall.solid.length,
        openCanal: canal.residualOpenArea>10 && canal.banks.length>0,
        flush: connector.every((v,i)=>i%10!==1 || v===plan.floor) &&
          [[approach[0],plan.floor,approach[1]],[dry[0],plan.floor,dry[1]],point(0,-.72)].every(([x,y,z])=>{
            const surface = guard.surface(x,z,y);
            return surface!==null && Math.abs(surface-y)<1e-6;
          }),
        solidCorner: solidCorner!==null && Math.abs(solidCorner-plan.floor)<.02,
        poolPipes: pipes.length===2 && pipes[0].index!==pipes[1].index &&
          across(pipes[0].tip)*across(pipes[1].tip)<0 &&
          pipes.every(({index,tip:[x,z],drop})=>drop[1]-top>.20+2.82 &&
            siteDistrictRegion(atriumPoolRimInset(cells[index].outline,.70)).planes.every(plane=>
              plane.x*x+plane.z*z<=plane.level)),
        mastClimb: turns.some(turn=>turn>.01) && turns.some(turn=>turn<-.01) &&
          turns.some(turn=>Math.abs(turn)<1e-7) && trail.every(([x,,z])=>
            Math.abs(Math.hypot(x,z)-atriumMastWrapRadius(placed)-.028)<1e-7) &&
          climber.atriumWildlife.mode==='retreat' && climber.atriumWildlife.at>.9 &&
          Math.abs(Math.hypot(climber.p[0],climber.p[2])-atriumMastWrapRadius(placed)-.028)<.003,
        closedLandingReturn: floorReturn.length>0 && railMid &&
          [0.05,0.45,0.95].every(offset=>{
            const x = railMid[0]-wet[0]*offset, z = railMid[2]-wet[1]*offset;
            return Math.abs(guard.surface(x,z,plan.floor)-plan.floor)<1e-6;
          }) && guard.blocked(railMid[0],railMid[2],plan.floor) &&
          guard.surface(railMid[0]+wet[0]*.35,railMid[2]+wet[1]*.35,plan.floor)!==plan.floor,
        guards: ['Bank','Landing','Stair'].every(kind=>landing.groups.some(g=>g.layer==='Site_Canal_Atrium_'+kind+'_Guards')) &&
          blocks(stair.side*half,railInner) && blocks(stair.side*half,railOuter) &&
          !blocks(stair.side*(half-.16),(railInner+railOuter)/2),
        windows: windows.length>=35 && new Set(windows.map(w=>w.style)).size===6 &&
          bays.length>=5 && new Set(bays.map(w=>w.shape)).size===2 &&
          bays.every(w=>coreRoomBayFaces(w.radius,w,outline?.point ?? wall.ringPoint).length===4),
        plants: plants.filter(p=>p.cascade).length>=2 && plants.some(p=>p.drop>3) && plants.some(p=>p.drop<2)
      };
    }''')
    assert all(atrium.values()), atrium

    assert page.evaluate('''() => {
      const site = siteWorkspace.phase3Plan(model), parks = site.fitted.rinseParks,
        [main, smaller] = parks;
      if (parks.length !== 2 || main.kind !== 'splash' || smaller.kind !== 'play' ||
          parks.some(park => !park.link.joined || site.plan.water.overlapsFootprint(park.bounds))) return false;
      const {towers,feed} = site.plan.rinseMonuments, plan = phase3SitePlan(site.model,site),
        points = towers.map(tower=>westVillageToPage(tower.point,site.registration)),
        shore = westVillageNorthBank().map(point=>westVillageToGround(point,site.registration));
      if (towers.length < 80 || points.at(-1)[0]-points[0][0]<840 ||
          new Set(towers.map(tower=>tower.height)).size<12 ||
          Math.max(...towers.map(tower=>tower.height))<16 ||
          towers.length<new Set(towers.map(tower=>tower.group)).size*1.7 ||
          new Set(towers.map(tower=>tower.color)).size!==4 ||
          towers.some(tower=>site.plan.water.overlapsFootprint(tower.bounds) ||
            shore.slice(1).every((edge,i)=>canalWalkDistance(tower.point,[shore[i],edge]).distance>15)) ||
          feed.length!==3 || Math.hypot(...sub([feed[2][0],feed[2][2]],site.position))>site.model.R ||
          plan.querySelectorAll('[data-rinse-tower]').length!==towers.length ||
          plan.querySelectorAll('[data-rinse-park]').length!==2) return false;
      const occupied = site.fitted.coasters.filter(Boolean).map(siteCoasterOccupied);
      if (!occupied.length || siteRinseVolumes(site.plan).some(volume => occupied.some(query =>
        query(volume).some(part => part.low < volume.high && part.high > volume.low &&
          trimDrawingFace(volume.points.map(([x,z])=>[x,0,z]),part.planes).length >= 3)))) return false;
      const layers = winter => {
        const mesh = meshBuilder();
        drawSiteRinseParks(mesh, site.plan, parks, winter);
        return new Set(mesh.groups.map(group => group.layer));
      };
      const summer = layers(false), winter = layers(true), spray = 'Site_Infinite_Rinse_Clean_Water_Spray';
      return summer.has(spray) && !winter.has(spray) && winter.has('Site_Infinite_Rinse_Winter_Practice_Ice') &&
        winter.has('Site_Infinite_Rinse_Winter_Snow_Play') && winter.has('Site_Infinite_Rinse_Buried_Heat_Loop');
    }'''), 'The north-bank in-pipes span West Village and avoid the rides. Both courts switch by season.'
    assert page.evaluate('''() => {
      const {plan,fitted} = siteWorkspace.phase3Plan(model),
        piers = siteRunwayPierFootprints(plan), docks = fitted.docks.filter(Boolean);
      if (!piers.length || !docks.length) return false;
      const clear = points => !piers.some(({planes}) =>
        trimDrawingFace(points.map(([x,z]) => [x,0,z]),planes).length >= 3);
      return docks.every(({approach:{at,levels,width,path}}) =>
        clear(siteWaterRideAccessFootprint(at(0),at(levels.at(-1)[0]),width)) &&
        (!path || clear(siteWaterRideAccessFootprint(...path,width))));
    }'''), 'Boat dock stairs, guards and their path connections clear the gantry footings'
    assert page.evaluate('''() => {
      const {plan,fitted} = siteWorkspace.phase3Plan(model), wheel = fitted.wheel;
      if (!wheel) return false;
      const {at,levels,width} = wheel.approach,
        stair = siteWaterRideAccessFootprint(at(0),at(levels.at(-1)[0]),width),
        landing = siteFootprintAt(wheel.at(0,wheel.center-STUDIO_WHEEL_LANDING),
          2.70,2*SITE_WHEEL_LANDING_HALF_DEPTH,wheel.normal),
        access = siteWaterRideAccessRegions(fitted),
        terraces = [...plan.publicZones,...fitted.plazas,...fitted.rinseParks].filter(Boolean);
      return siteWheelAccessClear(wheel,plan.originalTerrain,stair) &&
        siteWheelAccessClear(wheel,plan.originalTerrain,landing) &&
        STUDIO_WHEEL_LANDING-SITE_WHEEL_LANDING_HALF_DEPTH > 2.49+.65 &&
        terraces.every(zone => [zone.bounds,zone.link?.outline].filter(Boolean).every(outline =>
          !access.some(({planes}) => trimDrawingFace(outline.map(([x,z]) => [x,0,z]),planes).length >= 3)));
    }'''), 'The wheel landing clears the rims and terraces stay clear of complete waterfront stair approaches'
    assert page.evaluate('''() => {
      const terrain = {size:100,count:2,datum:0,elevations:[2,2,2,2]},
        originalLine = [[0,0,0],[13,0,0]], bed = ([x,,z]) => [x,-8,z],
        panels = siteCanalPanels(terrain, [
          {line:originalLine}, {line:[[0,0,4],[4,0,4]]}, {line:[[0,0,8],[2,0,8]]}
        ], bed),
        cropped = siteCanalPanels(terrain,[{line:[[2,0,0],[11,0,0]],originalLine}],bed);
      const closed = coreRoomWallJoints([{start:0,end:1},{start:1.012,end:2},{start:2.08,end:3}],18);
      return panels.map(panel => panel.width).join() === '4,4,4,,4,' &&
        cropped.map(({from,to,width})=>[from,to,width ?? 0].join('/')).join() === '2/4/0,4/8/4,8/11/0' &&
        panels.filter(panel => panel.width).every(panel => {
          const courses = siteCanalPanelCourses(panel,.13);
          return courses.length === 2 && courses[0].bottom === courses[1].top &&
            courses.at(-1).bottom <= -8 && courses.every(c => SITE_CANAL_PANEL_HEIGHTS.includes(c.height));
        }) && closed.length === 1 && closed[0][0] === 1;
    }'''), 'Canal stems use one 4 m stock width and keep their joints aligned through crops and access cuts'
    assert page.evaluate('''() => {
      const line = [[0,0,0],[12,0,0]], bank = {line},
        cropped = {line:[[1,0,0],[10,0,0]],originalLine:line,wallLine:line},
        water = siteFoundationWater({proposed:[[[8,-3],[15,-3],[15,3]],[[8,-3],[15,3],[8,3]]]},[0,0],20),
        adjacent = {line:[[8,0,0],[8,0,4]]},
        joints = siteCanalBankJoints([...siteDryBankParts(bank,water),adjacent]),
        terrain = {size:100,count:2,datum:0,elevations:[2,2,2,2]}, bed = ([x,,z]) => [x,-2,z],
        panel = siteCanalPanels(terrain,siteDryBankParts(cropped,water),bed,joints).at(-1),
        neighbour = siteCanalPanels(terrain,[adjacent],bed,joints)[0];
      return panel.to === 8 && !panel.capEnd && !neighbour.capStart &&
        Math.hypot(...sub(panel.profile(panel.to,0,-.7),neighbour.profile(neighbour.from,0,-.7))) < 1e-8;
    }'''), 'Cropped retaining walls keep a shared corner profile at a connected moat'
    assert page.evaluate('''() => {
      const { fitted, plan } = siteWorkspace.phase3Plan(model), mesh = meshBuilder();
      if (!fitted?.wheel) return false;
      drawSiteAttractions(mesh, fitted, plan.terrain, 0, false, null, false, true);
      const axle = mesh.groups.findIndex(({ layer }) => layer === 'Site_Attraction_River_Wheel_Structure');
      if (axle < 0) return false;
      const start = mesh.groups[axle].solid, end = mesh.groups[axle + 1]?.solid ?? mesh.solid.length;
      return end > start && mesh.solid.slice(start, end).every(Number.isFinite);
    }'''), 'Studio axle housings and bolts must have finite geometry'
    assert page.evaluate('''() => {
      const placed = siteWorkspace.designModel(model), seed = placed.seed, meshes = meshBuilder(),
        assignments = materialWorkspace.assignments(), old = moduleExteriorDetails(placed, seed),
        cassettes = new Map(placed.slots.filter(slot => !slot.blocked && !slot.siteCanalLookout &&
          (slot.p !== EMPTY || slot.use === 'retail')).map(slot => [slot.i, { slot, storey: buildStorey(placed, slot.f),
            plan: furnishedModulePlan(placed, slot, assignments, seed, old.balconies.has(slot.i)) }])),
        structure = buildViewLayers().dockStructure,
        spans = studioCassetteHangingSpans(placed, cassettes, structure, seed),
        exchange = new Set((placed.sitePlan.craneExchange?.candidates ?? []).map(({ slot }) => slot.i));
      drawStudioCassetteHangings(meshes, placed, cassettes, structure, seed);
      return spans.length > old.laundry.length * 2 && spans.some(span => span.kind === 'birthday' && span.postHeight) &&
        spans.some(span => span.kind === 'artwork') && spans.every(({ slot, neighbor }) =>
          slot.f === neighbor.f && mod(slot.j + 1, placed.slotN) === neighbor.j &&
          !exchange.has(slot.i) && !exchange.has(neighbor.i)) &&
        meshes.solid.length > 0 && meshes.solid.every(Number.isFinite) &&
        meshes.groups.some(group => group.name.startsWith('Party bunting'));
    }'''), 'Studio fits extra laundry and daycare decorations clear of the exchange cassettes'
    assert page.evaluate('''() => {
      const mesh = meshBuilder(), positions = new Set(), tint = rgb('#b6b8ac'),
        patch = [[0, 0, 0], [0, 0, 6], [6, 0, 0]], raised = patch.map(([x, , z]) => [x, 1, z]);
      drawSitePavingGrain(mesh, patch, tint, positions);
      const count = mesh.solid.length;
      drawSitePavingGrain(mesh, patch, tint, positions);
      if (!count || mesh.solid.length !== count) return false;
      drawSitePavingGrain(mesh, raised, tint, positions);
      return mesh.solid.length === 2 * count;
    }'''), 'Coincident paving patches share their flecks while separate levels retain theirs'
    assert page.evaluate('''() => {
      const placed = siteWorkspace.designModel(model), mesh = meshBuilder();
      mesh.guardDetail = true;
      drawCanalLookouts(mesh, placed.siteCanalLookouts, buildStorey(placed, 1).base);
      const guards = mesh.groups.flatMap(({ layer, solid }, i) => layer === 'Site_Canal_Lookout_Guards'
        ? mesh.solid.slice(solid, mesh.groups[i+1]?.solid) : []), faces = new Set();
      for (let i = 0; i < guards.length; i += 30) {
        const vertices = [i, i + 10, i + 20].map(j => guards.slice(j, j + 3)
          .map(value => Math.round(value * 1e6)).join('/'));
        const first = vertices.indexOf([...vertices].sort()[0]),
          face = [0, 1, 2].map(offset => vertices[(first + offset) % 3]).join('|');
        if (faces.has(face)) return false;
        faces.add(face);
      }
      return faces.size > 0;
    }'''), 'Detailed canal lookout guards share posts at their panel and corner joints'
    assert page.evaluate('''() => {
      const placed = siteWorkspace.designModel(model), palette = atriumMaterialSettings(materialWorkspace.assignments()),
        sample = (cut, style) => {
          const panels = [], backing = [];
          let layer;
          drawAtriumMastTimber({mark(name) { layer = name; }, sector(...args) {
            (layer.endsWith('_Backing') ? backing : panels).push(args);
          }}, placed, cut, style);
          return { panels,backing };
        },
        {panels:rings,backing:[liner]} = sample(Infinity,palette), cut = rings[0][4]+1,
        {panels:clipped,backing:[clippedLiner]} = sample(cut,palette), [first, , , second, , , third] = rings,
        steel = sample(Infinity,{mast:'steel'}),
        tolerance = 1e-6;
      return rings.length > 9 && rings.length % 3 === 0 &&
        Math.abs(second[2] - first[2] - Math.PI / 3) < tolerance &&
        Math.abs(third[2] - first[2]) < tolerance &&
        rings.every(([inner, outer, start, end]) => inner > placed.feature.ride.towerRadius &&
          outer < placed.greenhouse.ringRadius - placed.greenhouse.width / 2 &&
          end - start < TAU / 3 && outer > inner) &&
        placed.circulation.bridges.every(b => first[1] < Math.abs(b.offset) - b.width/2) &&
        clipped.length === 3 && clipped.every(panel => Math.abs(panel[4] + panel[5] - cut) < tolerance) &&
        liner[1] < first[1] && liner[1] > placed.feature.ride.towerRadius+0.19 &&
        liner[2] === 0 && liner[3] === TAU && clippedLiner[4]+clippedLiner[5] < cut &&
        !steel.panels.length && !steel.backing.length &&
        atriumMaterialSettings({atrium:{mast:"dowels"}}).mast === "clt";
    }''')

    page.evaluate('''() => {
      state.seed = 613;
      siteWorkspace.restoreDesign({...siteWorkspace.exportDesign(), terrain:null, season:'winter'}, true);
      materialWorkspace.restoreDesign({...materialWorkspace.exportDesign(), assignments:{atrium:{mast:'steel'}}});
      saveNow();
    }''')
    page.reload()
    page.wait_for_function('model?.seed === 613 && $("appWorking").hidden', timeout=60000)
    assert page.evaluate("!siteWorkspace.hasTerrain && atriumMaterialSettings(materialWorkspace.assignments()).mast === 'steel'")

    reset = page.get_by_role('button', name='Reset to defaults')
    page.locator('.file-menu summary').click()
    page.once('dialog', lambda dialog: dialog.dismiss())
    reset.click()
    assert page.evaluate('state.seed') == 613
    page.locator('.file-menu summary').click()
    page.once('dialog', lambda dialog: dialog.accept())
    reset.click()
    check_defaults()
    page.reload()
    check_defaults()
    assert not errors, errors
    print('Published 609 setup, reset confirmation, returning work, site restoration and CLT courses passed.')
