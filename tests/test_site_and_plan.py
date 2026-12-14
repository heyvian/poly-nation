"""Exercise the PDF-led West Village study, terrain providers and overhead cameras."""
# The digitized plan sets the location and width of routes and canals before the terrain fit.

import json
import os
import re
import shutil
import struct
import zlib
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


def terrarium_tile(elevation):
    red, green = divmod(32768 + elevation, 256)
    row = bytes((0,)) + bytes((red, green, 0)) * 256

    def chunk(kind, payload):
        return (struct.pack('!I', len(payload)) + kind + payload
                + struct.pack('!I', zlib.crc32(kind + payload)))

    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 256, 256, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(row * 256)) + chunk(b'IEND', b''))


def verify_plan(page, selector):
    page.evaluate('window.projectedPlan = null')
    page.locator(selector).click()
    page.wait_for_function('window.projectedPlan?.el === Math.PI / 2', timeout=5000)
    result = page.evaluate('''() => {
      const view = window.projectedPlan;
      const {right, up} = orbitBasis(view);
      const below = [10, 0, 20], above = [10, 80, 20];
      return {
        vertical: view.el === Math.PI / 2,
        northUp: up[2] === 1 && right[0] === -1,
        sameScreenPoint: [right, up].every(axis => dot(below, axis) === dot(above, axis))
      };
    }''')
    assert all(result.values()), (selector, result)


root = Path(__file__).resolve().parents[1]
with serve_lab(root) as url, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH')
                               or shutil.which('chromium') or None,
                               args=['--no-sandbox', '--disable-webgl'])
    page = browser.new_page(viewport={'width': 1366, 'height': 768})
    errors, tile_requests, elevation_requests = [], [], []
    tile = terrarium_tile(1040)
    page.on('pageerror', lambda error: errors.append(str(error)))
    tiles = 'https://s3.amazonaws.com/elevation-tiles-prod/**'
    fallback = 'https://api.open-meteo.com/v1/elevation?*'

    def primary_terrain(route):
        tile_requests.append(route.request.url)
        route.fulfill(body=tile, content_type='image/png')

    page.route(tiles, primary_terrain)
    page.goto(url + '/')
    page.evaluate('''() => {
      state.simRunning = state.animateSwing = false;
      state.craneStage = 'parked';
      $('siteVisitors').value = 0;
      window.designScenes = {};
      const paint = paintSoftware;
      paintSoftware = (...args) => {
        window.projectedPlan = {...args[2]};
        window.paintedGroups = args[0].groups.map(group => group.layer);
        window.designScenes[args[1].canvas.id] = { layers: window.paintedGroups,
          foundation: args[0].foundation, north: args[0].northAzimuth, lit: Boolean(args[0].renderLighting),
          siteVisitors: args[0].siteVisitorMotion?.people.length };
        if (args[1].canvas.id === 'siteCanvas') window.siteOrbitScene = args[0];
        return paint(...args);
      };
      const collect = drawingGeometry;
      drawingGeometry = (...args) => ({ ...collect(...args), terrain: args[0].groups.some(group => group.layer === 'Site terrain') });
      const drawModel = renderDrawing;
      renderDrawing = (...args) => {
        window.drawingIncludesTerrain = args[0].terrain;
        return drawModel(...args);
      };
    }''')
    verify_plan(page, '#plan')
    page.locator('#openMaterials').click()
    verify_plan(page, '#materialPlan')
    page.locator('#openBuild').click()
    verify_plan(page, '#buildPlan')
    page.locator('#openDrawings').click()
    expect(page.locator('#drawingSite')).to_be_disabled()
    page.locator('#drawingDocument').select_option('site-sections')
    expect(page.locator('#documentPages')).to_contain_text('Load live terrain')
    expect(page.locator('#printDocument')).to_be_disabled()
    page.locator('#drawingDocument').select_option('')
    page.locator('#openSite').click()
    svg = page.locator('#sitePlacementPlan')
    footprint = page.locator('#siteFootprint')
    expect(svg).to_be_visible()
    expect(page.locator('#siteParcelBoundary')).to_have_attribute('points', re.compile(r'\d'))
    page.locator('#siteAttractionTool').select_option('select')
    svg.locator('[data-site-wheel]').click()
    expect(page.locator('#sitePlacedObjects')).to_have_value('wheel:0')
    page.locator('#siteAttractionTool').select_option('building')
    expect(page.locator('#sitePlanSource')).to_have_value('combined')
    expect(page.locator('#siteRegistration')).to_contain_text('Three GPS landmarks')
    assert page.evaluate('''() => {
      const pairs = WEST_VILLAGE_LANDMARKS.map(({gps}) => gps), fit = westVillageLandmarkRegistration(pairs),
        {project} = siteCoordinates(WEST_VILLAGE_PLAN.terrainCentre);
      return fit.controlCount === 3 && fit.rms < 0.4 && fit.a < 0 &&
        WEST_VILLAGE_LANDMARKS.every(({page, gps: [lat, lon]}) =>
          Math.hypot(...sub(westVillageToGround(page, fit), project({lat, lon}))) < 0.5);
    }''')
    assert page.evaluate('''() => {
      const fit = westVillageLandmarkRegistration(WEST_VILLAGE_LANDMARKS.map(({gps}) => gps)),
        flat = { size: WEST_VILLAGE_PLAN.terrainSize, count: 17, datum: 1040, elevations: Array(289).fill(1040) },
        paths = siteDistrictVectors(fit, WEST_VILLAGE_CIRCULATION),
        bridges = (proposed) => siteDistrictBridgeCandidates(paths, flat,
          westVillageWaterFromPlan(flat, fit, proposed), [], null).bridges;
      // The Parcel 4 freight detour added a short span at the branch canal.
      const proposed = bridges(true);
      return bridges(false).length === 2 && proposed.length === 39 &&
        proposed.filter(bridge => bridge.id.startsWith('route-074-')).length === 3;
    }''')
    junction = page.evaluate('''() => {
      const terrain = {size:100,count:3,datum:1040,elevations:Array(9).fill(1040)},
        water = {overlaps:()=>false,overlapsFootprint:()=>false},
        width = 2.5, paving = SITE_PATH_SURFACE, terraceLevel = paving + .25,
        bend = siteDistrictRoundedPath([[0,0],[20,0],[20,20]],4),
        paths = siteDistrictPathGeometry([{id:'main',points:[[0,0],[20,0]],width:6}]),
        near = paths.nearest([5,13],20),
        fit = (context = null) => sitePublicPathLink([5,13],near.point,width,terrain,water,context,
          paving,paving,{arrival:near,startHeading:-2}),
        link = fit(), shoulder = patch => patch.some(([x,z])=>x>6.55 && z>=2.9999 && z<3.25),
        constrained = fit(shoulder), center = [3,18], boundary = siteFootprintAt(center,8),
        terrace = siteTerracePathEntry(boundary,center,near.point),
        apron = sitePublicPathLink(terrace.point,near.point,width,terrain,water,null,terraceLevel,paving,
          {...terrace,arrival:near}),
        span = row => Math.hypot(...sub(row[0],row[1])),
        flatSeam = (row, level, edge) => row.every(([,y,z])=>Math.abs(y-level)<1e-6 && Math.abs(z-edge)<1e-6),
        visitor = sitePathLinkPoints(apron), mesh = meshBuilder(),
        network = sitePedestrianNetwork({terrain,water,accesses:[],publicZones:[{link:apron}]},
          {vectors:paths,plan:{bridges:[]},cutsAt:()=>[],bridgesAt:()=>[]}),
        joined = network.nodes.find(node=>node.kind==='plaza' && Math.hypot(...sub(node.p,visitor.at(-1)))<1e-6),
        cap = paths.nearest([-8,-0.3],20),
        continuation = sitePublicPathLink([-8,-0.3],cap.point,width,terrain,water,null,
          paving,paving,{arrival:cap,startHeading:0});
      drawSiteLobbyTie(mesh,apron);
      const ground = exploreGround(mesh), first = apron.surface[0], last = apron.surface.at(-1);
      return {
        roundedBend: bend.length > 8 && bend[0].join() === '0,0' && bend.at(-1).join() === '20,20' &&
          bend.every(([x,z])=>x>=0 && x<=20 && z>=0 && z<=20),
        widenedMouth: flatSeam(link.surface.at(-1),paving,3) && span(link.surface.at(-1)) > width + .25,
        flushTerrace: flatSeam(first,terraceLevel,14) && span(first) > width + .25 &&
          first.every(([x])=>x>=-1 && x<=7) && Math.abs(visitor[1][0]-visitor[0][0]) < .15*Math.abs(visitor[1][2]-visitor[0][2]),
        walkingGrade: flatSeam(last,paving,3) && visitor.slice(0,-1).every(([x,y,z],i)=>{
          const floor = ground.surface(x,z,y,.015,.015), previous = visitor[i-1];
          return floor !== null && Math.abs(floor-y)<1e-6 && (!previous ||
            (previous[1]-y >= -1e-6 && previous[1]-y <= .05*Math.hypot(previous[0]-x,previous[2]-z)));
        }),
        throughRoute: Math.hypot(...sub(visitor.at(-1),[near.point[0],paving,near.point[1]]))<1e-6 &&
          Boolean(joined && network.edges[joined.id].some(edge=>network.nodes[edge.to].kind==='path' && edge.kind==='walk')),
        narrowFallback: Boolean(constrained && flatSeam(constrained.surface.at(-1),paving,3) &&
          Math.abs(span(constrained.surface.at(-1))-width)<1e-6 &&
          JSON.stringify(constrained.surface) === JSON.stringify(fit(shoulder).surface)),
        blockedBranch: fit(patch=>patch.some(([,z])=>z>6&&z<8)) === null,
        openCap: continuation?.surface.at(-1).every(([x])=>Math.abs(x)<1e-6)
      };
    }''')
    assert all(junction.values()), junction
    outlines = page.evaluate('''() => {
      const terrain = {size:60,count:3,datum:1040,elevations:Array(9).fill(1040)},
        registration = {a:1,b:0,page:[0,0],ground:[0,0]},
        source = {triangles:[],paths:[{id:'walk',width:4,points:[[-20,0],[20,0]]}]},
        vectors = siteDistrictPathGeometry(source.paths), route = siteDistrictRoute(source.paths[0].points),
        bridge = {id:'walk-1',route,width:4,depth:.47,from:11,to:29,seatFrom:14,seatTo:26,
          landingFrom:14,landingTo:26,waterLevel:0,form:{kind:'beam',color:'#54746a',panels:4,phase:0},
          height:station=>SITE_PATH_SURFACE+Math.max(0,Math.min(1,(station-11)/3,(29-station)/3))};
      bridge.parts = siteDistrictBridgeParts(bridge);
      const context = {vectors,plan:{bridges:[bridge],interruptions:[]},cutsAt:()=>[],bridgesAt:siteDistrictIndex(bridge.parts)},
        mesh = meshBuilder(), layer = name => {
          const i = mesh.groups.findIndex(group=>group.layer==='Site_District_'+name);
          if (i<0) return {solid:0,lines:0};
          const group = mesh.groups[i], next = mesh.groups[i+1];
          return {solid:(next?.solid ?? mesh.solid.length)-group.solid,lines:(next?.lines ?? mesh.lines.length)-group.lines};
        };
      drawSiteDistrictPaths(mesh,terrain,registration,{level:1040},{source,context,showParcel:false});
      const deck = mesh.groups.find(group=>group.layer==='Site_District_Pedestrian_Bridge_Decks'), frame = deck?.pick?.finishMap;
      const vertex = (x,z) => [x,1,z,0,1,0,1,1,1,1];
      const plank = frame && mappedFinishUV(frame,[...vertex(-6,-2),...vertex(-6,2),...vertex(-5,2)],0);
      return {
        unoutlinedPaving: layer('Paths').solid>0 && layer('Path_Perimeter').lines===0,
        unoutlinedAbutments: layer('Pedestrian_Bridge_Abutments').solid>0 && layer('Pedestrian_Bridge_Abutments').lines===0,
        retainedDetail: ['Path_Joints','Path_Grain','Pedestrian_Bridge_Rails','Pedestrian_Bridge_Decks']
          .every(name=>layer(name).solid>0),
        boardsAcross: deck?.pick?.finishMaterial==='deckTimber' && plank[2]-plank[0]===4 &&
          plank[3]===plank[1] && plank[4]===plank[2] && plank[5]-plank[3]===1
      };
    }''')
    assert all(outlines.values()), outlines
    assert page.evaluate('''() => {
      // Seasonal paving keeps its grain and joint positions in model units.
      const terrain = {size:60, count:3, datum:1040, elevations:Array(9).fill(1040)},
        registration = {a:1, b:0, page:[0,0], ground:[0,0]},
        water = {level:1040}, source = {triangles:[], paths:[{id:'walk', width:4, points:[[-20,0],[20,0]]}]},
        scene = winter => {
          const mesh = meshBuilder();
          drawSiteDistrictPaths(mesh, terrain, registration, water, {source, winter, showParcel:false,
            bounds:[{x:1, y:0, z:0, level:16}]});
          return mesh;
        },
        layer = (mesh, name) => {
          const i = mesh.groups.findIndex(group => group.layer === name), a = mesh.groups[i], b = mesh.groups[i+1];
          return {solid:mesh.solid.slice(a.solid, b?.solid ?? mesh.solid.length),
            lines:(b?.lines ?? mesh.lines.length)-a.lines};
        },
        summer = scene(false), winter = scene(true), positions = vertices => vertices.filter((_, i) => i % 10 < 3),
        joints = layer(summer, 'Site_District_Path_Joints').solid, grain = layer(summer, 'Site_District_Path_Grain');
      return joints.length > 0 && grain.solid.length > 0 && grain.lines === 0 &&
        layer(summer, 'Site_District_Path_Joints').lines === 0 &&
        Array.from({length:joints.length/30}, (_, i) => [joints[i*30], joints[i*30+10], joints[i*30+20]])
          .every(xs => Math.max(...xs) - Math.min(...xs) <= 0.03201) &&
        grain.solid.every((value, i) => i % 10 !== 0 || value <= 16.00001) &&
        positions(grain.solid).join() === positions(layer(winter, 'Site_District_Path_Grain').solid).join() &&
        grain.solid[6] !== layer(winter, 'Site_District_Path_Grain').solid[6];
    }''')

    def pick(x, y):
        point = svg.evaluate('(node, [x, y]) => {const p = new DOMPoint(x, y).matrixTransform(node.getScreenCTM()); return [p.x, p.y]}',
                             [x, y])
        page.mouse.click(*point)

    start = footprint.get_attribute('transform')
    pick(257, 410)
    expect(page.locator('#sitePlacementStatus')).to_contain_text('inside Parcel 4')
    expect(footprint).to_have_attribute('transform', start)
    pick(335, 407)
    pin = footprint.get_attribute('transform')
    assert pin != start
    svg.press('ArrowRight')
    pin = footprint.get_attribute('transform')
    for sheet, asset in [('water', 'water'), ('circulation', 'circulation'), ('parcels', 'parcels'),
                         ('combined', 'water-circulation'), ('master', 'master')]:
        page.locator('#sitePlanSource').select_option(sheet)
        expect(page.locator('#sitePlanImage')).to_have_attribute('href', f'assets/site/{asset}.webp')
        expect(footprint).to_have_attribute('transform', pin)
    page.locator('#siteTerrainMode').click()
    expect(page.locator('#siteTerrainEmpty')).to_be_visible()
    assert not tile_requests, 'Terrain was requested before the placement step'

    # No vector map service is required to show the river and excavations in the supplied plans.
    assert page.locator('#loadSite').evaluate('''button => {
      button.click();
      return !document.getElementById('appWorking').hidden;
    }''')
    expect(page.locator('#siteStatus')).to_contain_text('Mapzen Terrain Tiles', timeout=20000)
    expect(page.locator('#appWorking')).to_be_hidden()
    expect(page.locator('#sitePlacementStatus')).to_contain_text('Ground at pin 1040.0 m')
    expect(page.locator('#siteWaterStatus')).to_contain_text('Bow River study level 1040.0 m')
    expect(page.locator('#siteWaterStatus')).to_contain_text('Registered to the three GPS landmarks')
    expect(page.locator('#siteTerrainEmpty')).to_be_hidden()
    page.get_by_text('Files & export', exact=True).click()
    with page.expect_download() as project_file:
        page.get_by_role('button', name='Save JSON').click()
    exported_site = json.loads(project_file.value.path().read_text())['site']
    assert exported_site['pin'] == page.evaluate('siteWorkspace.exportDesign().pin')
    assert exported_site['terrain']['datum'] == 1040 and exported_site['attractions']['wheel']
    page.get_by_text('Files & export', exact=True).click()
    expect(page.locator('#siteCanvas')).to_be_visible()
    page.wait_for_function("window.paintedGroups.includes('Site_District_Paths') && "
                           "window.paintedGroups.includes('Site_District_Pedestrian_Bridge_Decks')")
    verify_plan(page, '#sitePlan')
    compass = page.get_by_role('group', name='Site view compass')
    east = compass.get_by_role('button', name='View from east', exact=True)
    east.click()
    expect(east).to_have_attribute('aria-pressed', 'true')
    page.wait_for_function('window.projectedPlan.az === Math.PI && window.projectedPlan.el === 0.57')
    expect(page.locator('#siteNorthArrow')).to_have_attribute('style', re.compile(r'rotate\(1.57'))
    verify_plan(page, '#sitePlan')
    page.locator('#siteAxo').click()
    page.locator('#siteFit').click()
    orbit_probe = '''() => {
      const mesh = window.siteOrbitScene, view = window.projectedPlan;
      const storage = JSON.parse(localStorage.getItem('poly-nation-west-village-v1'));
      const [x, z] = westVillageToGround(storage.pin, storage.registration);
      const pivot = modelViewPivot(mesh);
      const {right, up, target, half} = modelProjection(mesh, view, 1);
      return {az: view.az, pinned: Math.abs(pivot[0]-x) < 1e-6 && Math.abs(pivot[2]-z) < 1e-6,
        screen: [dot(sub(pivot, target), right)/half, dot(sub(pivot, target), up)/half]};
    }'''
    before_orbit = page.evaluate(orbit_probe)
    bounds = page.locator('#siteCanvas').bounding_box()
    x = bounds['x'] + bounds['width'] / 2
    y = bounds['y'] + bounds['height'] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 120, y + 38, steps=4)
    page.mouse.up()
    after_orbit = page.evaluate(orbit_probe)
    assert before_orbit['pinned'] and after_orbit['pinned']
    assert before_orbit['az'] != after_orbit['az']
    assert all(abs(a - b) < 1e-8 for a, b in zip(before_orbit['screen'], after_orbit['screen']))
    page.locator('#siteFocus').click()
    assert page.evaluate('window.projectedPlan.zoom < 0.15')
    page.locator('#siteCondition').select_option('existing')
    page.wait_for_function("window.paintedGroups.includes('Site Bow River water') && !window.paintedGroups.includes('Site canal bed')")
    page.locator('#siteCondition').select_option('proposed')
    page.wait_for_function("window.paintedGroups.includes('Site canal bed') && window.paintedGroups.includes('Site canal water')")
    page.locator('#siteShowWater').uncheck()
    page.wait_for_function("window.paintedGroups.includes('Site canal bed') && !window.paintedGroups.includes('Site canal water')")
    page.locator('#siteShowWater').check()
    page.locator('#siteContours').uncheck()
    page.locator('#siteCanalDepth').fill('3')
    page.locator('#siteCanalDepth').press('Tab')
    assert page.evaluate('''() => {
      const terrain = {size: 2800, count: 2, datum: 1040, elevations: [1040,1048,1040,1048]};
      const structure = meshBuilder();
      structure.mark('Core_test');
      structure.box(0,0,0,4,10,4,0,rgb('#447763'));
      const building = {...structure, H: 10, extent: 4};
      const water = {level: 1041, existing: [],
        proposed: [[[0,0], [20,0], [0,20]]]};
      const settings = {water, showWater: false, showContours: false, canalDepth: 3, position: [2, 3]};
      const changed = siteAssemblyMesh(building, terrain, settings);
      const outlines = siteAssemblyMesh(building, terrain, {...settings, showContours: true});
      const floor = changed.groups.findIndex(group => group.layer === 'Site canal bed');
      const bay = changed.groups.find(group => group.layer === 'Core_test');
      const span = changed.solid.slice(changed.groups[floor].solid, changed.groups[floor + 1].solid);
      const asDrawing = siteAssemblyMesh(building, terrain, {...settings, relativeToBuilding: true});
      const origin = asDrawing.groups.find(group => group.layer === 'Core_test').solid;
      return span.filter((_, i) => i % 10 === 1).every(y => y === -2) &&
        outlines.lines.length > changed.lines.length && outlines.solid.join() === changed.solid.join() &&
        changed.solid[bay.solid + 1] > asDrawing.solid[origin + 1];
    }''')
    assert page.evaluate('''() => {
      // The engineered lining and its paint stay put across water and seasonal display changes.
      const terrain = { size:100, count:6, datum:1040, elevations:Array(36).fill(1044.8) },
        rectangle = (west,east,south,north) => [
          [[west,south],[east,south],[east,north]], [[west,south],[east,north],[west,north]]
        ],
        water = { level:1040, existing:rectangle(-34,-12,-11,11), proposed:rectangle(-14,25,-3,3) },
        cut = siteDistrictRegion([[4,2.4],[9,2.4],[9,4.8],[4,4.8]]),
        scene = (options = {}) => siteAssemblyMesh({ ...meshBuilder(), H:6, extent:34 }, terrain, {
          water, showContours:false, includeDistrictPaths:false, attractionCuts:[cut], ...options
        }),
        full = scene(), plain = scene({ canalWallDetail:false, canalGraffiti:false }),
        faces = (mesh, keep) => mesh.groups.flatMap(({ layer, solid }, index) =>
          keep(layer) ? mesh.solid.slice(solid, mesh.groups[index + 1]?.solid ?? mesh.solid.length) : []),
        paint = (mesh) => faces(mesh, layer => layer.startsWith('Site_Canal_Graffiti')),
        wall = faces(full, layer => layer === 'Site_Canal_Concrete_Walls'),
        base = faces(full, layer => layer === 'Site_Canal_Concrete_Footings');
      for (let i = 0; i < wall.length; i += 30) {
        if ([wall[i],wall[i+10],wall[i+20]].some(x => x < -12.02)) return false;
        const x = (wall[i]+wall[i+10]+wall[i+20])/3, z = (wall[i+2]+wall[i+12]+wall[i+22])/3;
        if (z > 2.8 && x > 4.02 && x < 8.98) return false;
      }
      const artwork = paint(full).join();
      return wall.length && base.length && artwork.length &&
        full.groups.some(({ layer }) => layer.startsWith('Site_Canal_Graffiti_Buff')) &&
        !paint(plain).length && !plain.groups.some(({ layer }) => layer === 'Site_Canal_Concrete_Footings') &&
        paint(scene({ showWater:false })).join() === artwork && paint(scene({ winter:true })).join() === artwork;
    }''')
    assert page.evaluate('''() => {
      // A wide pedestrian corridor can sit under the coaster without a footing or brace in headroom.
      const terrain = { size:800, count:17, datum:1040, elevations:Array(289).fill(1040) },
        rectangle = (x,z) => [[-x,-z],[x,-z],[x,z],[-x,z]],
        open = siteCoasterFit(rectangle(65,40), terrain, () => true),
        compact = siteCoasterFit(rectangle(38,24), terrain, () => true),
        clear = ([x], pad) => Math.abs(x) >= 7 + pad,
        clearsWalk = (a,b,pad) => {
          const steps = Math.max(1,Math.ceil(Math.hypot(...sub(a,b))/0.5));
          return Array.from({ length:steps+1 }, (_,i) => drawingMix(a,b,i/steps))
            .every(([x,y]) => Math.abs(x) >= 7 + pad || y >= 4.4 + pad);
        },
        crossing = siteCoasterFit(rectangle(70,55), terrain, clear,
          ([x]) => Math.abs(x) <= 8.5 ? 8 : 1.1, clear, clearsWalk);
      if (!open || !crossing || !compact || !crossing.track.some(([x]) => Math.abs(x) < 6)) return false;
      const tight = siteCoasterTiming(compact.track,compact.sections),
        actualCrossings = coasterPlanCrossings(compact.track), [crossover] = actualCrossings,
        tightTurn = compact.track.some((point,i) => {
          const speed = coasterTightTurnSpeed(compact.track[mod(i-2,compact.track.length)],point,
            compact.track[(i+2)%compact.track.length]);
          return ['first-drop','camelback','descent'].includes(compact.sections[i]) &&
            Number.isFinite(speed) && tight.speeds[i] <= speed;
        });
      // Check a crossing between segments with the same plan coordinate, including a failed vertical clearance.
      const flattened = coasterPlanCrossings(compact.track.map(([x,,z]) => [x,0,z]));
      if (!compact.stacked || !compact.corkscrews || !crossover || !tightTurn ||
          actualCrossings.some(({separation}) => separation < COASTER_CROSSING_CLEARANCE) ||
          !flattened.some(({separation}) => separation < COASTER_CROSSING_CLEARANCE) ||
          !compact.pieces.some(({radius}) => radius < 7.5) ||
          !compact.structure.bents.some(({feet}) => feet.length === 1) ||
          !compact.frames.some(({up},i) => compact.sections[i] === 'corkscrew' && up[1] < -0.8) ||
          !compact.frames.every(({side},i) => dot(side,compact.frames[(i+1)%compact.frames.length].side) > .9)) return false;
      const inverted = open.frames.filter(({ up }, i) => up[1] < 0 &&
        open.frames[mod(i-1,open.frames.length)].up[1] >= 0).length;
      const tightestTurn = Math.min(...(open.pieces ?? []).map(({ radius }) => radius));
      const station = open.track[0], normal = open.frames[0].side,
        stationRail = open.track.filter((point, i) => open.sections[i] === 'station' &&
          coasterDistance(point, station) < open.stationLength / 2);
      const { speeds } = siteCoasterTiming(open.track,open.sections);
      return open.infield && open.pieces?.length >= 6 && tightestTurn >= 7.5 &&
        open.pieces.every(({ radius }) => COASTER_TURN_RADII.includes(radius)) &&
        stationRail.length > 8 && stationRail.every(point =>
          Math.abs(dot(sub(point,station),normal)) < 0.018 && Math.abs(point[1]-station[1]) < 0.012) &&
        open.cars === 7 && siteCoasterCarCount(9) < 7 && open.sections.length === open.track.length &&
        ['station','lift','first-drop','brakes'].every(kind => open.sections.includes(kind)) &&
        open.sections.every((kind,i) => kind!=='lift' || speeds[i]<=3.2) &&
        Math.max(...speeds)>9 &&
        inverted > 0 && open.inversions === inverted && Math.abs(open.frames[0].forward[1]) < 0.01 &&
        open.metrics.height < 40 && open.structure.bents.some(({ feet, members }) =>
          feet.length === 4 && members.some(({ role }) => role === 'brace')) &&
        crossing.structure.spans.length > 0 && crossing.structure.bents.every(({ feet, footingWidth }) =>
          feet.every(foot => clear([foot[0],foot[2]],footingWidth/2))) &&
        [...crossing.structure.bents,...crossing.structure.spans].every(({ members }) =>
          members.every(({ a,b,width }) => clearsWalk(a,b,width/2)));
    }''')
    assert page.evaluate('''() => {
      const canal = {overlaps: ([x,z]) => x >= -70 && x <= 70 && z >= 0 && z <= 12},
        dock = {at: (x,z) => [x,z], from:0, to:12, water:0, landing:[0,0.81], tangent:0},
        fleet = siteBumperFit(dock,canal,()=>false,[],null);
      if (!fleet) return false;
      const start = siteBumperFleet(fleet,0).map(({x,z})=>[x,z]), after = siteBumperFleet(fleet,33),
        summer = meshBuilder(), winter = meshBuilder();
      drawSiteBumpers(summer,[fleet],33,true,false);
      drawSiteBumpers(winter,[fleet],33,true,true);
      return after.every(({x,z})=>fleet.open([x,z])) &&
        after.some(({x,z},i)=>Math.hypot(x-start[i][0],z-start[i][1])>12) &&
        summer.solid.length>0 && summer.solid.length===winter.solid.length &&
        winter.solid.every(Number.isFinite);
    }''')
    assert page.evaluate('''() => {
      const water = {overlaps: ([x,z]) => Math.abs(x) <= 20 && z >= 0 && z <= 8},
        terrain = {size: 80, count: 3, datum: 0, elevations: Array(9).fill(0)},
        dock = {at: (along, across) => [along, across], tangent: 0, water: 0, from: 0,
          landing: [0,SITE_DOCK_FLOAT_SETBACK], approach: {water, width:1.62, axis:Math.PI/2,
            at: station => [0,station - 4], levels:[[0,0.35],[4 + SITE_DOCK_FLOAT_SETBACK,0.35]]}},
        fitted = siteDockFloatFit(dock, () => true, terrain),
        blocked = siteDockFloatFit(dock, () => false, terrain),
        dry = siteDockFloatFit({ ...dock, approach:{ ...dock.approach, water:{ overlaps:() => false } } }, () => true, terrain),
        summer = meshBuilder(), winter = meshBuilder();
      if (!fitted || blocked || dry) return false;
      drawSiteDockFleet(summer, fitted.fleet, false, 0.35, 'Dock', rgb('#b89a70'), rgb('#54746a'));
      drawSiteDockFleet(winter, fitted.fleet, true, 0.35, 'Dock', rgb('#b89a70'), rgb('#54746a'));
      return fitted.fleet.summer.map(({kind})=>kind).join(',') === 'electric,rowboat,kayak,canoe' &&
        fitted.fleet.winter.map(({kind})=>kind).join(',') === 'sled,iceBike,snowmobile' &&
        Object.values(fitted.fleet).every(items => items.every(({footprint}, i) =>
          footprint.every(p => water.overlaps(p) && p[1] > 1.65) &&
          (!i || footprint[0][0] > items[i-1].footprint[1][0]))) &&
        summer.groups.length === 4 && summer.groups.every(g => g.layer === 'Dock_Moored_Boats') &&
        winter.groups.length === 3 && winter.groups.every(g => g.layer === 'Dock_Winter_Equipment') &&
        summer.solid.every(Number.isFinite) && winter.solid.every(Number.isFinite);
    }''')
    assert page.evaluate('''() => {
      const terrain = {size: 400, count: 9, datum: 1040, elevations: Array(81).fill(1040)},
        plan = {terrain, position: [0,0], foundation: 0}, attractions = {coasters: []},
        registration = siteWorkspace.registration,
        aircraft = siteCargoFlight(model,plan,attractions,registration),
        repositioned = siteCargoFlight(model,{...plan,position:[16,9]},attractions,registration),
        alternate = siteCargoFlight({...model,seed:model.seed+1},plan,attractions,registration),
        pose = time => siteCargoFlightPose(aircraft,time),
        first = pose(0), later = pose(24), back = pose(aircraft.duration),
        start = meshBuilder(), moving = meshBuilder();
      drawSiteCargoBlimp(start,aircraft,0);
      drawSiteCargoBlimp(moving,aircraft,24);
      const module = start.groups.find(group => group.layer === 'Site_Cargo_Blimp_Module'),
        along = [Math.cos(first.heading), Math.sin(first.heading)], after = start.solid.slice(module?.solid),
        projected = after.filter((_,i) => i % 10 === 0).map((x,i) => x*along[0]+after[i*10+2]*along[1]),
        lap = aircraft.duration/3, samples = Array.from({length:240},(_,i)=>pose(lap*i/80)),
        turn = (a,b) => Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b))),
        cargoHeights = samples.map(p=>p.cargo);
      return first.cargo > model.feature.ride.height && Math.hypot(...sub(first.position,later.position)) > 40 &&
        Math.hypot(...sub(first.position,back.position)) < 1e-7 && module &&
        turn(first.heading,back.heading) < 1e-7 && Math.abs(first.cargo-back.cargo) < 1e-7 &&
        westVillageInside(westVillageToPage(aircraft.center,registration)) &&
        Math.hypot(...sub(aircraft.center,repositioned.center)) < 1e-7 &&
        Math.hypot(...sub(later.position,siteCargoFlightPose(alternate,24).position)) > 1 &&
        samples.slice(0,80).some((p,i)=>Math.hypot(...sub(p.position,samples[i+80].position))>8) &&
        Math.max(...cargoHeights)-Math.min(...cargoHeights) > 2 &&
        Math.min(...cargoHeights) >= model.feature.ride.height+6 &&
        samples.every((p,i)=>turn(p.heading,samples[(i+1)%samples.length].heading)<0.30) &&
        Math.abs(Math.max(...projected)-Math.min(...projected)-MODULE.depth) < 1e-6 &&
        start.solid[0] !== moving.solid[0] && ['solid','lines','glass'].every(kind =>
          start[kind].length === moving[kind].length && moving[kind].every(Number.isFinite));
    }''')
    assert page.evaluate('''() => {
      const terrain = {size: 200, count: 3, datum: 0, elevations: Array(9).fill(0)},
        plan = {terrain, position: [0,0], foundation: 0, angle: 0, accesses: [], ringWalk: [],
          water: {overlaps: () => false, level: -2}},
        paths = [{points: [[0,0],[55,0]], width: 3}, {points: [[22,-32],[22,32]], width: 3}],
        network = sitePedestrianNetwork(plan,{vectors: {paths}, plan: {bridges: []}, cutsAt: () => [], bridgesAt: () => []}),
        gate = {id: 0, p: [0,SITE_PATH_SURFACE+0.01,0], kind: 'entry'}, graph = {nodes: [gate], entry: 0, siteEntries: [0]},
        human = {kind: 'human', i: 0, node: 0, p: [...gate.p], speed: 1.2, active: true},
        sim = {m: model, people: [human], animals: [], graph, rng: random(1), district: () => ({network,plan}),
          exits: 0, entries: 0, score: newCrossScore()};
      leaveBuilding(human,sim);
      scoreSample(sim,1);
      if (human.active || !(human.districtTrip?.points.length >= 4) || sim.score.personSeconds !== 0) return false;
      advanceOccupancy(sim,8);
      if (Math.hypot(...sub(human.p,gate.p)) < 4 || human.active) return false;
      advanceOccupancy(sim,200);
      return sim.people[0] === human && human.active && !human.districtTrip && sim.entries === 1 && sim.exits === 1 &&
        human.p.every((value,i) => value === gate.p[i]) && network.components.length === 1;
    }''')
    assert page.evaluate('''() => {
      const terrain = {size: 480, count: 9, datum: 1040, elevations: Array(81).fill(1040)};
      const mesh = siteAssemblyMesh({...meshBuilder(), H: 10, extent: 65, craneMoat: { inner: 60, outer: 68.5 }},
        terrain, { position: [24, -19], showWater: false, showContours: false });
      const withinTerrain = (x, z) => {
        for (let i = 0; i < mesh.solid.length; i += 30) {
          const sides = [0, 10, 20].map((step, j) => {
            const a = i + step, b = i + ((j + 1) % 3) * 10;
            return (mesh.solid[b] - mesh.solid[a]) * (z - mesh.solid[a + 2]) -
              (mesh.solid[b + 2] - mesh.solid[a + 2]) * (x - mesh.solid[a]);
          });
          if (sides.every(value => value > 1e-6) || sides.every(value => value < -1e-6)) return true;
        }
        return false;
      };
      return Array.from({length: 16}, (_, i) => i * TAU / 16 + 0.12).every(angle => {
        const at = (r) => withinTerrain(24 + r * Math.cos(angle), -19 + r * Math.sin(angle));
        return at(58) && !at(64.25) && at(71);
      });
    }''')
    assert page.evaluate('''() => {
      const terrain = {size: 400, count: 9, datum: 1040,
        elevations: Array.from({length: 81}, (_, i) => 1040 + (i % 9) * 0.9 + Math.floor(i / 9) * 0.6)};
      const water = {level: 1044, existing: [],
        proposed: [[[-6,-100], [6,-100], [6,100]], [[-6,-100], [6,100], [-6,100]]]};
      const plan = siteFoundationPlan(model, terrain, { position: [0,0], bearing: 24, grade: 0, water });
      const spans = plan.rows.flatMap(row => row.transfers);
      const flat = siteFoundationPlan(model, { ...terrain, elevations: Array(81).fill(1040) },
        { position: [0, 0], bearing: 24, grade: 0, water: null });
      const blocked = siteLobbyWalk(flat.terrain, plan.water, [0, 80], 0, 0, 0, flat.floor, 3.8);
      const mesh = meshBuilder();
      drawSiteFoundations(mesh, model, plan, false);
      const landward = mesh.groups.flatMap((group, i) => {
        if (!/^Site_Foundation_(Stem_Walls|Pile_Caps|Piles)$/.test(group.layer)) return [];
        return mesh.solid.slice(group.solid, mesh.groups[i + 1]?.solid ?? mesh.solid.length)
          .flatMap((x, j, points) => j % 10 === 0 ? [[x, points[j + 2]]] : []);
      });
      const cuts = siteSectionCuts(plan);
      const source = meshBuilder(), concrete = rgb('#556f66'), top = plan.crossingSoffit - plan.foundation;
      source.mark('Core_Test_Ground');
      source.box(0, 0, 0, 20, top, 6, 0, concrete);
      source.mark('Core_Test_Upper');
      source.box(0, top, 0, 20, 0.24, 6, 0, concrete);
      const clipped = siteAssemblyMesh({ ...source, H: 10, extent: 15 }, terrain,
        { bearing: 0, supportPlan: plan, model, includeTerrain: false, includeFoundations: false });
      const lower = clipped.solid.slice(0, clipped.groups[1].solid), placed = sitePlacementModel(model, plan);
      const exactModules = placed.slots.every((slot, i) => plan.omitted.has(slot.i)
        ? slot.blocked && slot.p === EMPTY : slot === model.slots[i]);
      const railStacks = model.crane.roofBents.every(bent => plan.grid.axes.some(({ j, angle, active, lintel }) =>
        j === bent.j && angle === bent.angle && (!bent.inner || active.inner || lintel.inner) &&
        (!bent.outer || active.outer || lintel.outer)));
      const bearingGeometry = plan.columns.every(({ at, angle, side }) => {
        const r = plan.grid[side];
        return Math.hypot(at[0] - Math.cos(angle) * r, at[1] - Math.sin(angle) * r) < 1e-6;
      });
      return plan.floor < plan.water.level + 2 && Math.abs(plan.crossingDeck - plan.floor - modelFloorPitch(model)) < 1e-6 &&
        railStacks && bearingGeometry && plan.foundationRings.length === 2 && plan.mastCrossing &&
        mesh.groups.some(({ layer }) => layer === 'Site_Mast_Transfer') &&
        plan.columns.some(({ wet, transfer }) => wet && transfer) &&
        plan.columns.filter(({ wet }) => wet).every(({ key }) => placed.siteTransferredColumns.has(key)) &&
        exactModules && plan.wetBays.size > 0 && spans.length > 0 && lower.length > 0 &&
        plan.runway.lift > 0 && Math.abs(placed.crane.groundRail + plan.foundation - plan.runway.head) < 1e-6 &&
        lower.every((x, i) => i % 10 || Math.abs(x) >= 6 - 1e-6 || lower[i + 1] >= plan.crossingSoffit - 1e-6) &&
        clipped.solid.length - lower.length === source.solid.length - source.groups[1].solid &&
        landward.length > 0 && landward.every(point => !plan.water.overlaps(point, 5)) &&
        plan.rows.some(row => row.supports.some(support => support.bank && plan.water.overlaps(row.at(support.at), 5))) &&
        plan.rows.every(row => row.supports.every(support => !plan.water.overlaps(row.at(support.at), 1.3))) &&
        spans.every(span => plan.crossingSoffit - span.depth > plan.water.level + 2.7) &&
        !blocked && flat.accesses.length === 2 && flat.accesses.every((walk) => walk.arrival &&
          walk.nodes.at(-1)[0] > model.crane.tower && walk.courts.length === 2) && [flat, plan].every((site) =>
          site.accesses.every(({ at, threshold, kind, nodes }) => kind === 'walk' &&
            Math.abs(nodes[0][1] - site.floor) < 1e-6 &&
            Math.abs(siteTerrainHeight(site.terrain, ...at(threshold)) - site.floor) < 0.04 &&
            nodes.slice(1).every(([station, y], i) => Math.abs(y - nodes[i][1]) <= (station - nodes[i][0]) / 20 + 1e-6))) &&
        cuts.some(cut => cut.kind === 'canal-detail') &&
        cuts.some(cut => cut.kind === 'piled-detail');
    }''')
    assert page.evaluate('''() => {
      const terrain = { size: 400, count: 9, datum: 1040, elevations: Array(81).fill(1040) },
        position = [4, -6], bearing = 26, angle = bearing * Math.PI / 180, r = model.r,
        level = 1040, bridge = { f: 1, heading: 0.32, offset: 3.95, width: 2.2 },
        bridgeModel = { ...model, circulation: { ...model.circulation, bridges: [bridge], stairs: [] } },
        area = (direction, from, to, low, high) => {
          const line = (offset) => siteLine(position, angle + direction, offset),
            [a, b, c, d] = [line(low)(from), line(low)(to), line(high)(to), line(high)(from)];
          return [[a, b, c], [a, c, d]];
        },
        canal = { level, existing: [], proposed: area(bridge.heading, -r - 18, r + 18, 6, 14) },
        plan = siteFoundationPlan(bridgeModel, terrain, { position, bearing, grade: 0, water: canal }),
        dry = siteFoundationPlan(model, terrain, { position, bearing, grade: 0, water: null }),
        placed = sitePlacementModel(bridgeModel, plan), base = buildStorey(placed, 1).base,
        mesh = buildAssemblyMesh(placed, { slabs: true }, 2, { assignments: {}, view: state }),
        oneFloor = buildAssemblyMesh(placed, { slabs: true }, 1, { assignments: {}, view: state });
      const panes = (source) => source.groups.flatMap(({ layer, glass }, i) => layer === 'Site_Canal_Lookout_Glazing'
        ? source.glass.slice(glass, source.groups[i + 1]?.glass).filter((_, i) => i % 10 === 1) : []);
      const scene = siteAssemblyMesh(mesh, terrain, { position, bearing, model: bridgeModel, supportPlan: plan, includeTerrain: false });
      const withoutBridge = { ...model, circulation: { ...model.circulation, bridges: [], stairs: [] } },
        link = model.circulation.regions.find((q) => q.f === 1 && q.kind === 'link' && q.r === r),
        ring = siteFoundationPlan(withoutBridge, terrain, { position, bearing, grade: 0,
          water: { level, existing: [], proposed: area((link.start + link.end) / 2, r - 8, r + 12, -4, 4) } }),
        dock = model.slots.find((slot) => slot.f === 1 && !slot.blocked),
        dockModel = { ...bridgeModel, slots: model.slots.map((slot) => slot === dock ? { ...slot, p: EMPTY, use: 'empty' } : slot) },
        exterior = area(dock.angle, model.R + 7, model.R + 22, -3, 3),
        outdoor = siteFoundationPlan(dockModel, terrain, { position, bearing, grade: 0, lookout: 'outdoor',
          water: { ...canal, proposed: exterior } }),
        both = siteFoundationPlan(dockModel, terrain, { position, bearing, grade: 0, lookout: 'both',
          water: { ...canal, proposed: [...canal.proposed, ...exterior] } }),
        withDock = sitePlacementModel(dockModel, outdoor),
        dockMesh = buildAssemblyMesh(withDock, { slabs: true, facade: true }, 2, { assignments: {}, view: state });
      return plan.lookouts.some(({ type }) => type === 'bridge') && !dry.lookouts.length &&
        ring.lookouts.some(({ type }) => type === 'ring') && placed.siteCanalLookouts === plan.lookouts &&
        panes(mesh).length > 0 && panes(mesh).every((y) => Math.abs(y - base) < 1e-6) &&
        !panes(oneFloor).length && panes(scene).length === panes(mesh).length &&
        panes(scene).every((y) => Math.abs(y - plan.crossingDeck) < 1e-6) &&
        siteSectionCuts(plan).some(({ kind }) => kind === 'canal-lookout') &&
        outdoor.lookouts.length === 1 && outdoor.lookouts[0].slot === dock.i &&
        withDock.slots.find((slot) => slot.i === dock.i).siteCanalLookout &&
        panes(dockMesh).length > 0 && panes(dockMesh).every((y) => Math.abs(y - base) < 1e-6) &&
        dockMesh.groups.some(({ layer, name }) => layer === 'Dock_Closure_Folded_L2' && name === `Slot_${dock.j}`) &&
        both.lookouts.some(({ type }) => type === 'bridge') && both.lookouts.some(({ type }) => type === 'dock') &&
        siteSectionCuts(both).some(({ kind }) => kind === 'canal-lookout-open-air');
    }''')
    assert page.evaluate('''() => {
      const terrain = { size: 480, count: 17, datum: 1040,
        elevations: Array.from({length: 289}, (_, i) => 1040 + (i % 17 - 8) * 0.66 + (Math.floor(i / 17) - 8) * 0.15) };
      const position = [0, 0], bearing = 19, angle = model.lobby.angle + bearing * Math.PI / 180 + Math.PI / 2,
        point = (station, offset) => siteLine(position, angle, offset)(station),
        [a, b, c, d] = [point(model.R - 0.8, -6.2), point(151, -6.2), point(151, 6.2), point(model.R - 0.8, 6.2)],
        water = { level: 1040.2, existing: [], proposed: [[a, b, c], [a, c, d]] },
        crane = planModuleCrane(model, 'moat'), building = { ...model, crane }, layers = JSON.stringify(model.layers),
        plan = siteFoundationPlan(building, terrain, { position, bearing, grade: 0, water }),
        dry = siteFoundationPlan(building, terrain, { position, bearing, grade: 5.5, water: null }),
        elevated = siteFoundationPlan({ ...model, crane: planModuleCrane(model, 'elevated') }, terrain,
          { position, bearing, grade: 0, water }),
        mesh = meshBuilder();
      drawCraneInfrastructure(mesh, building, crane, rgb('#5d7971'), true);
      const scene = siteAssemblyMesh({ ...mesh, H: 60, extent: 120, craneMoat: craneMoatBounds(crane) }, terrain,
        { position, bearing, water, model: building, supportPlan: plan, canalDepth: 2 });
      const waterHeights = (layer) => {
        const i = scene.groups.findIndex((group) => group.layer === layer);
        return i < 0 ? [] : scene.solid.slice(scene.groups[i].solid, scene.groups[i + 1]?.solid)
          .filter((_, j) => j % 10 === 1);
      };
      const moatHeights = waterHeights('Site moat water'), canalHeights = waterHeights('Site canal water'),
        cuts = siteSectionCuts(plan).map(({ kind }) => kind);
      return plan.moat.connected && !dry.moat.connected && moatHeights.length && canalHeights.length &&
        [...moatHeights, ...canalHeights].every((y) => Math.abs(y - (water.level - terrain.datum)) < 1e-5) &&
        !plan.boatBay && elevated.runway.spans.length > 0 &&
        elevated.runway.poles.every((azimuth) => elevated.runway.radii.every((radius) =>
          !elevated.water.overlaps(siteLine(position, azimuth)(radius), 1.1))) &&
        !cuts.includes('boat-garage') &&
        dry.lowerRooms.length && dry.lowerRooms.every(({ ceiling, level }) => ceiling - level >= 2.7) &&
        JSON.stringify(model.layers) === layers;
    }''')

    assert page.evaluate('''() => {
      const source = derive(0, null), terrain = { size: 400, count: 17, datum: 1040, elevations: Array(289).fill(1040) },
        water = { level: 1034, existing: [], proposed: [[[-8,-150],[8,-150],[8,150]], [[-8,-150],[8,150],[-8,150]]] },
        options = { position: [0,0], bearing: 0, grade: 0, water },
        sealed = { ...source, atriumEnvelope: { ...source.atriumEnvelope, canalMode: 'floor-glass' } },
        plan = siteFoundationPlan(sealed, terrain, options), canal = plan.canalAtrium,
        mesh = meshBuilder();
      drawSiteFoundations(mesh, sealed, plan, false, 6, siteCanalOpening(plan));
      const count = name => mesh.groups.filter(({ layer }) => layer === name).length,
        index = mesh.groups.findIndex(({ layer }) => layer === 'Site_Canal_Atrium_Walk_On_Glass'),
        y = mesh.glass.slice(mesh.groups[index].glass, mesh.groups[index + 1].glass).filter((_, i) => i % 10 === 1),
        surfaceCut = canalMooringDeckRegion(plan), study = siteWaterStudy(terrain, water, 1);
      if (!surfaceCut) return false;
      const surfaceClearsDeck = [false,true].every(winter => {
        const canalMesh = meshBuilder();
        addSiteWater(canalMesh, terrain, study, { showWater:true, canalDepth:6, winter, surfaceCut });
        const group = canalMesh.groups.findIndex(g => g.layer === (winter ? 'Site canal ice' : 'Site canal water'));
        if (group < 0) return false;
        const vertices = canalMesh.solid.slice(canalMesh.groups[group].solid,canalMesh.groups[group + 1].solid);
        if (!vertices.length) return false;
        for (let i=0; i<vertices.length; i+=30) {
          const triangle = [i,i+10,i+20].map(j => vertices.slice(j,j+3));
          if (triangle.some(([,height]) => height !== plan.water.level)) return false;
          const overlap = trimDrawingFace(triangle,surfaceCut.planes), [origin] = overlap;
          if (overlap.slice(1,-1).some((p,j) => Math.abs(cross(sub(p,origin),sub(overlap[j+2],origin))[1]) > 1e-7)) return false;
        }
        return true;
      });
      return canal.portal.dockLength > 12 && canal.otherPortal && canal.portal.fleet.summer.length >= 2 &&
        canal.portal.fleet.winter.length >= 2 &&
        canal.portal.stair.dockLevel === plan.water.level && canal.otherPortal.stair.dockLevel === plan.water.level &&
        surfaceClearsDeck &&
        canal.portal.stair.side !== canal.otherPortal.stair.side &&
        count('Site_Canal_Atrium_Public_Door') === 2 && count('Site_Canal_Atrium_Walk_Connector') === 2 &&
        count('Site_Transfer_Girders') === plan.transfers.length && y.length && y.every(level => level === y[0]);
    }''')

    page.locator('#siteBearing').fill('22')
    page.locator('#siteBearing').press('Tab')
    for phase, canvas_id in [('Massing', 'canvas'), ('Materials', 'materialsCanvas'),
                             ('Build', 'buildCanvas')]:
        page.locator('#open' + phase).click()
        page.wait_for_function('''id => designScenes[id]?.layers.includes('Site terrain') &&
          designScenes[id].layers.includes('Site_Foundation_Platform') &&
          Math.abs(designScenes[id].north + Math.PI / 2 + 22 * Math.PI / 180) < 1e-6''', arg=canvas_id)
    page.locator('#openSite').click()
    page.locator('#siteSeason').select_option('winter')
    page.locator('#siteVisitors').fill('12')
    expect(page.locator('#siteVisitorValue')).to_have_text('12')
    page.locator('[data-sun="night"]').click()
    page.locator('#openExplore').click()
    page.locator('#openRender').click()
    page.wait_for_function("""designScenes.renderCanvas?.lit &&
      designScenes.renderCanvas.layers.includes('Site_Snow_Bank_Drifts') &&
      designScenes.renderCanvas.layers.includes('Site Bow River ice') && designScenes.renderCanvas.siteVisitors === 12""")
    expect(page.locator('#renderExtent')).to_have_value('parcel')
    expect(page.locator('#renderConditions')).to_contain_text('22:00 MST')
    page.locator('#renderExtent').select_option('district')
    with page.expect_download() as png:
        page.locator('#renderSnapshot').click()
    assert png.value.suggested_filename.endswith('.png') and png.value.path().stat().st_size > 1000
    assert page.evaluate('occupancy.m === siteWorkspace.designModel(model)')
    page.locator('#openSite').click()
    page.locator('#siteLinkDesign').uncheck()
    page.locator('#openMassing').click()
    page.wait_for_function("!designScenes.canvas.layers.includes('Site terrain') && occupancy.m === model")
    page.locator('#openSite').click()
    page.locator('#siteLinkDesign').check()
    page.locator('#openDrawings').click()
    include_site = page.locator('#drawingSite')
    expect(include_site).to_be_enabled()
    expect(include_site).to_be_checked()
    page.wait_for_function('window.drawingIncludesTerrain')
    expect(page.locator('#exportDrawing')).to_be_enabled()
    include_site.uncheck()
    page.wait_for_function('window.drawingIncludesTerrain === false')
    page.locator('#drawingDocument').select_option('site-sections')
    expect(page.locator('#documentPages svg[data-site-section=foundation]')).to_have_count(1, timeout=30000)
    district = page.locator('#documentPages svg[data-site-section=district]')
    expect(district).to_contain_text('North–south section looking west')
    expect(district).to_have_attribute('data-site-parcel', '4')
    expect(district).to_contain_text('Parcel 4')
    expect(district).to_contain_text('Bow River')
    expect(district.locator('[data-site-parcel-locator="4"] polygon')).to_be_attached()
    expect(district.locator('[data-site-context=overlay] path').first).to_be_attached()
    context = district.locator('[data-site-landmarks]')
    expect(context.locator('path').first).to_be_attached()
    expect(context).to_have_attribute('opacity', '1')
    page.locator('#openSettingsSearch').click()
    page.locator('#settingsSearchInput').fill('distant landmark line strength')
    landmark_setting = page.get_by_role('button', name=re.compile('^Distant landmark line strength'))
    expect(landmark_setting).to_contain_text('Drawings › Layers')
    landmark_setting.click()
    landmark_strength = page.locator('#drawingSiteContext')
    expect(landmark_strength).to_be_focused()
    landmark_strength.fill('24')
    expect(context).to_have_attribute('opacity', '0.24')
    with page.expect_download() as section_file:
        district.locator('..').get_by_role('button', name=re.compile('Export .* as SVG')).click()
    assert 'opacity="0.24"' in section_file.value.path().read_text()
    expect(page.locator('#documentPages svg[data-site-section=piled-detail]')).to_contain_text('Pile lengths are shown schematically')
    loadpath = page.locator('#documentPages svg[data-site-section=structural-axis]')
    expect(loadpath).to_contain_text('Lateral load path')
    expect(loadpath.locator('[data-load-path] polygon').first).to_be_attached()
    expect(page.locator('#documentPages svg[data-site-section=mast-foundation]')).to_contain_text('Swing mast and greenhouse foundations')
    axo = page.locator('#documentPages svg[data-site-section=axo]')
    expect(axo).to_have_attribute('width', '17in')
    expect(axo).to_have_attribute('height', '11in')
    expect(axo.locator('[data-layer="Colour fills"] path').first).to_be_attached()
    expect(axo.locator('[data-site-context=inset] path').first).to_be_attached()
    expect(axo.locator('image')).to_have_count(0)
    expect(page.locator('#printDocument')).to_be_enabled()
    page.evaluate('window.print = () => {}')
    page.locator('#printDocument').click()
    pdf = page.pdf(prefer_css_page_size=True, print_background=True)
    assert b'/MediaBox [0 0 1224 792]' in pdf and b'/Subtype /Image' not in pdf
    page.evaluate('window.dispatchEvent(new Event("afterprint"))')
    page.locator('#openSite').click()
    page.reload()
    expect(page.locator('#sitePhase')).to_be_visible()
    expect(page.locator('#siteContours')).not_to_be_checked()
    expect(page.locator('#siteCanalDepth')).to_have_value('3')
    expect(page.locator('#siteStatus')).to_contain_text('cached elevations')
    page.locator('#sitePlaceMode').click()
    expect(footprint).to_have_attribute('transform', pin)

    # Try the independent elevation fallback.
    page.route(tiles, lambda route: route.abort())

    def fallback_terrain(route):
        latitudes = parse_qs(urlsplit(route.request.url).query)['latitude'][0].split(',')
        elevation_requests.append(len(latitudes))
        route.fulfill(json={'elevation': [1042] * len(latitudes)})

    page.route(fallback, fallback_terrain)
    page.locator('#loadSite').click()
    expect(page.locator('#siteStatus')).to_contain_text('Open-Meteo (coarser fallback)', timeout=20000)
    expect(page.locator('#siteWaterStatus')).to_contain_text('Bow River study level 1042.0 m')
    expect(page.locator('#siteWaterStatus')).to_contain_text('Registered to the three GPS landmarks')
    assert elevation_requests == [100, 100, 89], elevation_requests
    page.route(fallback, lambda route: route.abort())
    page.locator('#loadSite').click()
    expect(page.locator('#siteStatus')).to_contain_text('previous elevation surface is still shown')
    expect(page.locator('#appWorking')).to_be_hidden()
    expect(page.locator('#siteCanvas')).to_be_visible()
    page.locator('#sitePlaceMode').click()
    expect(footprint).to_have_attribute('transform', pin)
    svg.scroll_into_view_if_needed()
    page.locator('#siteAttractionTool').select_option('building')
    pick(338, 456)
    page.wait_for_function('''() => model.siteGeometry.canalArea > 0 && model.siteGeometry.wetBays.size > 0 &&
      model.slots.filter(({ siteReserved }) => siteReserved).every(({ f, blocked, p, use }) =>
        blocked && p === EMPTY && use === 'blocked') &&
      model.total <= state.areaCap + 0.001''')
    page.locator('#openMassing').click()
    page.locator('summary').filter(has_text='West Village site').click()
    before_site_change = page.evaluate('model.siteGeometry.position')
    page.locator('#designSiteMoveEast').click()
    page.wait_for_function('before => model.siteGeometry.position.some((value, i) => value !== before[i])', arg=before_site_change)
    page.locator('#openDrawings').click()
    page.locator('#drawingDocument').select_option('programme')
    expect(page.locator('#documentPages')).to_contain_text('of ground plate open at the water')
    expect(page.locator('#documentPages [data-site-water]').first).to_be_attached()
    expect(page.locator('#documentPages [data-site-footprint]').first).to_be_attached()
    page.evaluate('window.print = () => {}')
    page.locator('#printDocument').click()
    pdf = page.pdf(prefer_css_page_size=True, print_background=True)
    assert b'/MediaBox [0 0 1224 792]' in pdf and b'/Subtype /Image' not in pdf
    page.evaluate('window.dispatchEvent(new Event("afterprint"))')
    linked = browser.new_page()
    linked.add_init_script("""localStorage.setItem('poly-nation-west-village-terrain-v1', JSON.stringify({
      count: 17, elevations: Array(289).fill(1040), datum: 1040, provider: 'Fixture'
    }));""")
    linked.goto(url + '/')
    assert linked.evaluate('''() => {
      const placed = siteWorkspace.designModel(model), plan = placed.sitePlan, registration = siteWorkspace.registration,
        position = westVillageToGround([332, 388], registration),
        options = { position, bearing: 0, grade: 0, water: plan.surface, registration },
        { runway } = siteFoundationPlan(model, plan.originalTerrain, options),
        context = siteDistrictObstacles(registration, plan.originalTerrain, plan.surface),
        soffit = runway.head - Math.max(CRANE_ELEVATED_GIRDER_DEPTH, ...runway.spans.map(span => span.depth)),
        nav = buildNavigation(placed), lobbies = nav.nodes.filter(node => node.kind === 'lobby'),
        reachable = new Set(), queue = [lobbies[0].id];
      while (queue.length) {
        const next = queue.pop();
        if (reachable.has(next)) continue;
        reachable.add(next);
        queue.push(...nav.edges[next].map(edge => edge.to));
      }
      return plan.accesses.length === 2 && plan.accesses.every(access => access.districtTie?.joined) &&
        reachable.has(lobbies[1].id) && runway.contextTop >= 9 && soffit - runway.contextTop >= 0.39 &&
        runway.poles.every(axis => runway.radii.every(radius => !context(siteFootprintAt(siteLine(position, axis)(radius), 2.45)))) &&
        plan.publicZones.length > 3 && new Set(plan.publicZones.map(zone => zone.kind)).size > 2 &&
        plan.publicZones.some(zone => zone.r > model.crane.tower) &&
        model.siteGeometry.insertionBays.size > 0 && [...model.siteGeometry.insertionBays].every(id =>
          model.slots[id].blocked && model.slots[id].p === EMPTY) &&
        plan.publicZones.every(zone => zone.bounds.every(point =>
          Math.hypot(...sub(point, plan.position)) <= model.crane.tower + 20 && !plan.water.overlaps(point)));
    }''')
    for capacity in [3, 6]:
        if capacity == 6:
            linked.evaluate("() => { $('siteBoatCapacity').value = '6'; $('siteBoatCapacity').onchange(); }")
        linked.wait_for_function('capacity => model.marineHall?.capacity === capacity', arg=capacity, timeout=25000)
        assert linked.evaluate('''() => {
          const placed = siteWorkspace.designModel(model), plan = placed.sitePlan, bay = plan.boatBay,
            nav = buildNavigation(placed), hall = nav.nodes.find(node => node.kind === 'firehall'),
            modules = nav.nodes.filter(node => node.kind === 'module' && node.program === FIREHALL),
            linked = new Set([hall.id]), queue = [hall.id],
            cuts = siteSectionCuts(plan).map(cut => cut.kind),
            volumes = studyFloor(placed, 0, 'program').filter(shape => shape.siteAnnex),
            mesh = meshBuilder();
          while (queue.length) for (const {to} of nav.edges[queue.pop()]) if (!linked.has(to)) {
            linked.add(to); queue.push(to);
          }
          drawSitePumphouse(mesh, plan.originalTerrain, siteWorkspace.registration);
          drawSiteFirehallJoint(mesh, bay, placed, plan, rgb('#aaaabb'), rgb('#778877'), rgb('#abbaaa'));
          const blocked = model.slots.filter(slot => slot.contextReserved),
            wallAxis = Math.round(mod(model.lobby.angle + Math.PI / 2, TAU) / TAU * model.slotN) % model.slotN,
            reusable = new Set([wallAxis, wallAxis + model.slotN]),
            wall = designClimbing(model.R, model.slotN, model.lobby, model.floorHeight,
              { contextBays: reusable, dryWalk: () => true, clearContext: () => true });
          const {slips} = siteFirehallSlipGrid(bay), door = siteFirehallDoor(bay),
            launchLanes = slips.map(({left,right})=>siteDistrictRegion([
              bay.point(bay.back,left-.37),bay.point(bay.end,left-.37),bay.point(bay.end,right+.37),
              bay.point(bay.back,right+.37)
            ]).planes);
          const apronClear = plan.transfers.every(({row,from,to,depth})=>{
            if (plan.crossingSoffit-depth>=door.head+.15) return true;
            const at = u=>{const [x,z]=row.at(u);return [x,0,z];};
            return launchLanes.every(planes=>!clipDrawingLine(at(from),at(to),planes));
          });
          return bay.boat.length >= 11 && bay.slipCenters.length + bay.tandem === bay.capacity &&
            bay.maintenanceArea >= 120 && plan.water.overlaps(bay.at(bay.back + 0.2)) &&
            model.rooms.every(room => room.id !== FIREHALL) && model.core[FIREHALL] === bay.area &&
            bay.connection.gap <= SITE_FIREHALL_JOINT_MAX && bay.serviceFloor === plan.floor &&
            Math.abs(bay.roofLevel - (plan.floor + model.floorHeight)) < 1e-6 && model.total <= state.areaCap + 1e-6 &&
            bay.blockedDocks.some(id => id >= model.slotN) && bay.blockedDocks.every(id => model.slots[id].blocked) &&
            model.slots[bay.connection.slot].firehallPortal && nav.edges[hall.id].length === 1 &&
            modules.length === model.counts[FIREHALL] && modules.every(node => linked.has(node.id)) &&
            blocked.some(slot => slot.f > 0) && blocked.every(slot => slot.blocked && slot.p === EMPTY) &&
            [...reusable].every(id => wall.blocked.has(id)) &&
            cuts.includes('boat-garage') && cuts.includes('boat-hall-cross') && cuts.includes('boat-core-joint') &&
            apronClear && volumes.length === (bay.workshop ? 3 : 2) && mesh.solid.length > 500 && mesh.solid.every(Number.isFinite) &&
            mesh.groups.some(group => group.layer === 'Site_Firehall_Boat_Core_Joint');
        }''')
    linked.evaluate("() => { $('siteGrade').value = '4.9'; $('siteGrade').onchange(); }")
    linked.wait_for_function('model.marineHall?.serviceFloor - model.marineHall?.deck > 4', timeout=30000)
    assert linked.evaluate('''() => {
      const { boatBay: bay, floor, terrain } = siteWorkspace.designModel(model).sitePlan,
        mesh = meshBuilder(), access = siteFirehallQuayAccess(bay), [upper, lower] = access.flights,
        parapets = siteFirehallCrewGuards(bay, access);
      drawSiteFirehallBoatHall(mesh, bay, terrain, rgb('#aaaabb'), rgb('#778877'), rgb('#abbaaa'));
      return bay.capacity === 6 && upper.upper === floor && upper.lower === lower.upper && lower.lower === bay.deck &&
        bay.back - lower.station - access.width / 2 > 2 &&
        access.flights.every(flight => (flight.upper - flight.lower) / flight.risers <= SITE_FIREHALL_QUAY_RISER) &&
        bay.slipCenters.includes(access.lift.across) && model.total <= state.areaCap + 1e-6 &&
        parapets.every(({edge,start}) => edge <= access.start - access.landing || edge >= access.start ||
          start >= upper.station + access.width / 2) &&
        mesh.groups.some(group => group.layer === 'Site_Firehall_Quay_Stair') &&
        mesh.groups.some(group => group.layer === 'Site_Firehall_Quay_Lift') && mesh.solid.every(Number.isFinite);
    }''')
    linked.evaluate("() => { $('siteCanalDepth').value = '1.5'; $('siteCanalDepth').onchange(); }")
    linked.wait_for_function('model.marineStudy && !model.marineHall && model.core[FIREHALL] > 0')
    assert linked.evaluate('''() => !siteWorkspace.designModel(model).sitePlan.surface.garage &&
        model.rooms.some(room => room.id === FIREHALL) && model.total <= state.areaCap + 1e-6''')
    linked.close()
    mobile = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    mobile.goto(url + '/')
    mobile.locator('#openSite').click()
    expect(mobile.locator('#sitePlacementPlan')).to_be_visible()
    assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    page.goto(url + '/Design_Rationale.html')
    expect(page.locator('.dr-slide:visible')).to_have_count(1)
    expect(page.locator('#drSlideStatus')).to_have_text('Cover')
    page.locator('#drNext').press('ArrowRight')
    expect(page.locator('#drWaterCity')).to_be_visible()
    expect(page.locator('#drSlideStatus')).to_have_text('1 / 18')
    page.locator('#drNext').press('ArrowRight')
    expect(page.locator('#drSite')).to_be_visible()
    expect(page.locator('#drSlideStatus')).to_have_text('2 / 18')
    page.locator('#drNext').press('ArrowRight')
    expect(page.locator('#dr01 .dr-section-heading > span')).to_have_text('ARCHITECTURAL FRAMEWORK')
    expect(page.locator('.dr-nav a[href="#dr01"]')).to_have_text('Framework')
    expect(page.locator('#drSlideStatus')).to_have_text('3 / 18')
    assert not errors, errors
    print('PDF placement, district bounds, terrain providers, canal excavation, drawing toggle and overhead views passed.')
