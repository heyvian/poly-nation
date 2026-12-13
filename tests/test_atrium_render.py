"""Check public stair links, lobby fit-out and the independent lighting workspace."""
# These checks protect the legibility of the atrium as a place to walk, meet, and pause.

from pathlib import Path
import os
import shutil

from playwright.sync_api import expect, sync_playwright

from browser_fixture import serve_lab


root = Path(__file__).resolve().parents[1]
with serve_lab(root) as url, sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    )
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    result = page.evaluate('''() => {
      state = defaults();
      state.atriumBridges = 'aligned';
      state.relations['0-1'] = 'attract';
      state.simRunning = state.animateSwing = false;
      update();
      const { stairs, bridges, hubs } = model.circulation;
      const graph = buildNavigation(model), { edges, nodes, reachable } = graph;
      const roomPaths = nodes.filter(n => ['room', 'slideStart', 'slideEnd'].includes(n.kind))
        .map(n => {
          const { r, angle } = coreRoomCorridorDoor(n.cell);
          const links = edges[n.id].filter(edge => nodes[edge.to].kind !== 'hub');
          return shortestPath(graph, graph.entry, n.id, 'human')?.length > 0 &&
            (n.cell.sharedLobby ? links.length <= 1 : links.length === 1) &&
            links.every(edge => nodes[edge.to].kind === 'corridor' && edge.path.some(([x, , z]) =>
              Math.abs(Math.hypot(x, z) - r) < 1e-6 && angDist(Math.atan2(z, x), angle) < 1e-6));
        });
      const lifts = new Set(nodes.filter(n => n.kind === 'lift').map(n => n.f));
      const stairRoutes = edges.flatMap((choices, from) =>
        choices.filter(e => e.kind === 'stairs' && nodes[from].f - nodes[e.to].f === 1)
          .map(e => reachable.has(from) && reachable.has(e.to)));
      const assembly = buildAssemblyMesh(model, {slabs: true}, 0, {assignments: {}, view: state});
      const hasLayer = suffix => assembly.groups.some((group, index) =>
        group.layer.includes(suffix) && (assembly.groups[index + 1]?.solid ?? assembly.solid.length) > group.solid);
      const junctionTypes = new Set(),
        separates = flights => flights.some((s,i)=>i>0 && angDist(s.top,flights[i-1].top)>Math.PI/2);
      // The fitted slide can change the room and column grid. Test separated stairs on a layout with room for them.
      let separated = separates(stairs);
      const originalSlide = state.slideLength;
      for (const [mode, seed, slideLength] of [['off',606,originalSlide], ['aligned',607,originalSlide], ['aligned',610,0]]) {
        Object.assign(state, { atriumBridges: mode, seed, slideLength });
        const alternative = derive();
        separated ||= separates(alternative.circulation.stairs);
        if (alternative.circulation.hubs.length >= 2)
          alternative.circulation.hubs.forEach(h => {
            if (h.access?.connected) junctionTypes.add(h.access.type);
          });
      }
      Object.assign(state, { atriumBridges: 'aligned', seed: 606, slideLength: originalSlide });
      const paperLamps = makeRenderLighting(model, state.seed).lamps.flat()
        .filter(lamp => lamp.fixture === 'paper');
      const benchFitsWalls = hubs.every(hub => {
        const mesh = meshBuilder();
        drawSharedLobby(mesh, hub, 0, state.seed, true);
        const benches = mesh.groups.flatMap((group, i) => group.name.startsWith('Wall-scribed bench') ?
          [mesh.solid.slice(group.solid, mesh.groups[i + 1].solid)] : []);
        return benches.length >= 1 && benches.every(vertices =>
          hub.layout.roomWalls.some(({ angle, r, R }) =>
            vertices.some((x, i) => {
              if (i % 10 !== 0) return false;
              const z = vertices[i + 2], radius = x * Math.cos(angle) + z * Math.sin(angle);
              return Math.abs(vertices[i + 1] - 0.4) < 1e-6 &&
                Math.abs(z * Math.cos(angle) - x * Math.sin(angle)) < 0.075 &&
                radius >= r && radius <= R;
            })
          )
        );
      });
      const canopyFollowsCabinets = hubs.some(hub => {
        const mesh = meshBuilder();
        drawSharedLobby(mesh, hub, 0, state.seed, true);
        const i = mesh.groups.findIndex(g => g.layer.endsWith('_Shared_Lattice_Canopy'));
        if (i < 0) return false;
        const vertices = mesh.solid.slice(mesh.groups[i].solid, mesh.groups[i + 1].solid);
        const lampIndex = mesh.groups.findIndex(g => g.layer.endsWith('_Shared_Paper_Pendant'));
        const paper = mesh.solid.slice(mesh.groups[lampIndex].solid, mesh.groups[lampIndex + 1].solid);
        const { center: [x, , z] } = lobbyCanopyPattern(hub, state.seed);
        const fixtureFits = paper.length > 360 && paper.every((height, k) => k % 10 !== 1 || height > 2.5) &&
          paperLamps.some(lamp => Math.hypot(lamp.x - x, lamp.z - z) < 1e-6);
        const { axis, origin, passage, couchOuter } = hub.layout;
        const locations = [];
        for (let j = 0; j < vertices.length; j += 10) {
          const x = vertices[j] - origin[0], z = vertices[j+2] - origin[1];
          locations.push({ along: x*axis[0] + z*axis[1], across: x*axis[1] - z*axis[0], y: vertices[j+1] });
        }
        const sign = Math.sign(locations[0].across);
        const support = mesh.groups.findIndex(g => g.layer.endsWith('_Shared_Lattice_Intermediate_Supports'));
        const uprights = mesh.solid.slice(mesh.groups[support].solid, mesh.groups[support + 1].solid);
        // The two added uprights stand on taller cabinet tops, leaving the low reading seats open.
        return fixtureFits && vertices.length > 650 * 360 &&
          uprights.length === 2 * 360 && uprights.every((value, k) => k % 10 !== 1 || value > 0.95) &&
          locations.every(p => sign*p.across >= passage/2 - 0.05 && p.y < 3.72 && p.y > 0.32) &&
          locations.some(p => p.y > 3.3 && Math.abs(p.along) < 0.06) &&
          locations.filter(p => p.y < 1.8).every(p =>
            Math.abs(Math.hypot(p.along, Math.abs(p.across)-passage/2) - couchOuter - 0.123) < 0.04);
      });
      return {
        accounted: model.total <= state.areaCap && model.circulation.stairArea > 0,
        roomDoors: roomPaths.length > 0 && roomPaths.every(Boolean),
        stairs: stairs.length === bridges.length && stairRoutes.length === stairs.length && stairRoutes.every(Boolean),
        separated,
        clear: stairs.every(s => s.going >= 0.28 && s.going < 0.43 && modelFloorPitch(model) / s.risers < 0.18),
        stepFree: bridges.every(bridge => lifts.has(bridge.f)),
        junctionLobbies: junctionTypes.has('core') && junctionTypes.has('bridge') &&
          hubs.length >= 2 && hubs.some(h => h.access?.connected) &&
          nodes.filter(n => n.kind === 'hub' && reachable.has(n.id)).length === hubs.length &&
          assembly.groups.every(group => !group.layer.includes('_Landing_Lounge')),
        canopyFollowsCabinets,
        benchFitsWalls,
        furniture: ['_Shared_Nook_Benches', '_Shared_Lattice_Canopy', 'Assembly_Atrium_Bearings',
          'Infinite_Rinse_Perimeter_Walk'].every(hasLayer)
      };
    }''')
    assert all(result.values()), result

    assert page.evaluate("""() => {
      const top = dockWalkLevel(buildStorey(model,0)), palette = atriumMaterialPalette({}),
        {cells} = atriumFilterLayout(model,palette.pool), graph = buildNavigation(model),
        stops = graph.dest.filter(id=>graph.nodes[id].filterStop),
        poolMesh = meshBuilder();
      drawAtriumFilterLandscape(poolMesh,model,top,palette);
      prepareRenderSurfaces(poolMesh,model,{},false);
      const ground = exploreGround(poolMesh,true), branches = graph.edges.flatMap((edges,id)=>
        edges.filter(edge=>edge.to>id && edge.kind==='filterWalk').map(edge=>edge.path));
      const wet = poolMesh.groups.filter(group=>group.layer==='Atrium_Filter_Water'), floor = meshBuilder();
      floor.mark('Assembly_Greenhouse_Ground');
      floor.quad([-model.r,top,-model.r],[-model.r,top,model.r],[model.r,top,model.r],[model.r,top,-model.r],rgb('#cccccc'));
      cutAtriumSolidRegions(floor,0,atriumFilterExcavations({cells}).map(outline=>siteDistrictRegion(outline).planes));
      const excavation = exploreGround(floor);
      const sample = ([a,b]) => {
        const n = Math.ceil(Math.hypot(...sub(a,b))/.21);
        return Array.from({length:n+1},(_,i)=>drawingMix(a,b,i/n));
      };
      const seatLayers=poolMesh.groups.filter(({layer})=>layer==='Atrium_Filter_Bench_Upholstery');
      const seatClear=seatLayers.length===cells.filter(cell=>cell.seating).length &&
        seatLayers.every((group,i)=>{
          const end=poolMesh.groups[poolMesh.groups.indexOf(group)+1]?.solid ?? poolMesh.solid.length;
          return end>group.solid && poolMesh.renderSurfaces.solid[group.solid/10]===RENDER_SURFACE.textile;
        });
      return cells.length>=2 && cells.every(cell=>cell.outline.length===48) && cells.some(cell=>cell.length>7) &&
        poolMesh.animatedAtriumWater && seatClear &&
        Math.abs((excavation.surface(0,0,top) ?? Infinity)-top)<1e-8 &&
        stops.length>2 && shortestPath(graph,graph.entry,stops[0],'human',false)?.length>0 &&
        cells.every(({frame},i)=>{
          const [x,z] = frame(0,0);
          const bed = wet[i].glass, y = poolMesh.glass[bed+1];
          const bottom = poolMesh.solid.some((v,k)=>k%10===0 && Math.abs(v-x)<1e-6 &&
            Math.abs(poolMesh.solid[k+2]-z)<1e-6 && Math.abs(y-poolMesh.solid[k+1]-1)<1e-6);
          return bottom && excavation.surface(x,z,top)===null && ground.blocked(x,z,top,.40,true);
        }) && branches.length>10 && branches.every(path=>sample(path).every(([x,y,z])=>!ground.blocked(x,z,y,.40,true)));
    }"""), 'Pool edges, fountain surfaces and step-free atrium walking routes must agree'

    wall_joints = page.evaluate("""() => {
      const lift = coreLiftFloors(model).find(stop=>stop.q.f===1), {q,base,underside,radius,opening,window} = lift,
        shell = meshBuilder(), cab = meshBuilder(), {soffit} = buildStorey(model,1);
      drawCoreLiftLanding(shell,lift,soffit-base,false);
      drawCoreLiftCab(cab,lift);
      const geometry = shell.solid.slice(0,shell.groups.find(g=>g.layer==='Assembly_Core_Lift_Leaf').solid),
        assembly = buildAssemblyMesh(model,{slabs:true},2,{assignments:{},view:state}),
        edge = assembly.groups.findIndex(g=>g.layer==='Assembly_Atrium_Slab_Edge'),
        fascia = edge<0 ? [] : assembly.solid.slice(assembly.groups[edge].solid,assembly.groups[edge+1].solid);
      // Cast a horizontal ray through the shaft's static enclosure, omitting the moving doors.
      function hits(a,b,mesh=geometry) {
        const [x,y,z] = a, dx=b[0]-x, dz=b[2]-z;
        for (let i=0;i<mesh.length;i+=30) {
          const tri=[i,i+10,i+20].map(k=>mesh.slice(k,k+3));
          const cross = tri.flatMap((p,j)=>{
            const q=tri[(j+1)%3];
            return (p[1]<y)===(q[1]<y) ? [] : [drawingMix(p,q,(y-p[1])/(q[1]-p[1]))];
          });
          if (cross.length!==2) continue;
          const [p,q]=cross, ex=q[0]-p[0], ez=q[2]-p[2], den=dx*ez-dz*ex;
          if (Math.abs(den)<1e-9) continue;
          const u=((p[0]-x)*ez-(p[2]-z)*ex)/den, v=((p[0]-x)*dz-(p[2]-z)*dx)/den;
          if (u>0 && u<1 && v>=0 && v<=1) return true;
        }
        return false;
      }
      const joint=(base+underside)/2, a=(q.start+q.end)/2, point=craneFrame(null,q.end).point,
        frameRay=(r,y)=>hits(point(r,0.42,y),point(r,-0.42,y)),
        radial=(r,y,angle=a)=>[r*Math.cos(angle),y,r*Math.sin(angle)],
        atEdge=angle=>hits(radial(model.r-0.1,joint,angle),radial(model.r+0.2,joint,angle),fascia),
        room=model.rooms.find(room=>room.f===1 && room.r===model.r),
        lobby=lobbyHoles(model.lobby,1)[0], jamb=(q.start+window.start)/2,
        course = (soffit-underside)/Math.ceil((soffit-underside)/.24),
        lightY = underside + (Math.floor((base+1.48-underside)/course)+.5)*course,
        lightAngle = window.start + (window.end-window.start)*.13,
        throughBlocks = [radial(q.r-.15,lightY,lightAngle),radial(q.r+.20,lightY,lightAngle)],
        aligned = q.r*Math.sin(lightAngle-q.end),
        throughCab = [point(q.r+.05,aligned,lightY),point(radius-.08,aligned,lightY)];
      return {
        curvedSide:hits(radial(q.r-0.15,joint,jamb),radial(q.r+0.23,joint,jamb)),
        glassBlocks:hits(...throughBlocks,shell.glass) && !hits(...throughBlocks),
        glazedCab:hits(...throughCab,cab.glass) && !hits(...throughCab,cab.solid),
        glazingWidth:Math.abs(q.r*(Math.sin(window.end-q.end)-Math.sin(window.start-q.end))-window.width)<1e-6,
        sill:frameRay(radius,joint),
        doorway:!frameRay(radius,base+1.07),
        fixedJamb:frameRay(radius+opening/2+0.20,base+1.07),
        atriumJoint:atEdge((room.start+room.end)/2),
        lobbyVoid:!lobby || !atEdge(lobby[0]),
        shaftOwnsItsJoint:!atEdge(a)
      };
    }""")
    assert all(wall_joints.values()), wall_joints

    daylight_walk = page.evaluate('''() => {
      const mesh = meshBuilder(), top = 6, width = 3.2, bridge = {heading:0,offset:0,width};
      mesh.guardDetail = true;
      mesh.mark('Assembly_Atrium_Bridges');
      const palette = atriumMaterialPalette({});
      drawAtriumBridge(mesh,12,bridge,top,rgb('#c6ab82'),[],palette);
      const group = mesh.groups.find(group => group.layer === 'Assembly_Atrium_Walkway_Glass'),
        soffit = mesh.groups.find(group => group.layer === 'Assembly_Atrium_Walkway_Glass_Soffit'),
        block = mesh.glass.slice(group.glass,group.glass+30),
        point = [0,1,2].map(k=>(block[k]+block[k+10]+block[k+20])/3),
        ground = exploreGround(mesh), height = ground.surface(point[0],point[2],top,.1,.1),
        deckSupportsPane = height != null && Math.abs(height-top) < 1e-7,
        span = Math.sqrt(12**2-(width/2)**2)-.72,
        pattern = atriumBridgeGlazing(bridge,-width/2,width/2,span),
        coverage = row => row.openings.reduce((sum,{from,to})=>sum+to-from,0)/(2*span),
        hasBands = coverage(pattern[1]) > .65 && coverage(pattern.at(-2)) > .65,
        hasScatteredBlocks = pattern.slice(3,-3).some(row=>coverage(row) > 0) &&
          pattern.slice(3,-3).every(row=>coverage(row) < .4),
        stablePattern = JSON.stringify(pattern) === JSON.stringify(atriumBridgeGlazing(bridge,-width/2,width/2,span)),
        soffitY = top-atriumBridgeDepth(12,bridge)+.14,
        opacity = 1-(1-block[9])*(1-mesh.glass[soffit.glass+9]),
        frostedBlocks = opacity >= .85 && opacity < .95,
        panes = (from,to) => Array.from({length:(to-from)/30},(_,j)=>mesh.glass.slice(from+j*30,from+(j+1)*30)),
        upper = panes(group.glass,soffit.glass), lower = panes(soffit.glass,mesh.glass.length),
        key = face => [0,10,20].map(i=>[face[i],face[i+2]].join('/')).sort().join(':');
      // Compare each pane as a quadrilateral because winding reverses the diagonal.
      const footprints = faces => new Set(faces.filter((_,i)=>i%2===0)
        .map((face,i)=>[...new Set((key(face)+':'+key(faces[i*2+1])).split(':'))].sort().join(':')));
      const deckPrints = footprints(upper), soffitPrints = footprints(lower),
        through = lower.every(face=>face[4]<-.99 && face[1]===soffitY) &&
          deckPrints.size===soffitPrints.size && [...soffitPrints].every(key=>deckPrints.has(key));
      const ribs = mesh.groups.findIndex(group => group.layer === 'Assembly_Atrium_Timber_Soffit'),
        ribStart = mesh.groups[ribs].solid, ribEnd = mesh.groups[ribs+1].solid;
      function covers(a,i,x,z) {
        if (Math.abs(a[i+4]) < .9) return false;
        const side = (u,v) => (a[i+v]-a[i+u])*(z-a[i+u+2])-(a[i+v+2]-a[i+u+2])*(x-a[i+u]);
        const signs = [side(0,10),side(10,20),side(20,0)];
        return signs.every(s=>s>1e-9) || signs.every(s=>s<-1e-9);
      }
      const openBelow = lower.every(face=>{
        const [x,,z] = [0,1,2].map(k=>(face[k]+face[k+10]+face[k+20])/3);
        for (let i=ribStart;i<ribEnd;i+=30) if (covers(mesh.solid,i,x,z)) return false;
        return true;
      });
      const darkPosts = mesh.solid.some((_,i,a)=>i%10===6 && ATRIUM_GUARD_WOOD.every((tone,j)=>tone===a[i+j]));
      prepareRenderSurfaces(mesh,model,{},false);
      const uvMatches = (from,to,grainAlongZ) => {
        const close=(a,b)=>Math.abs(a-b)<.00002;
        for (let i=from;i<to;i+=30) {
          if (Math.abs(mesh.solid[i+4])<.9) continue;
          return [0,10,20].every(d=>{
            const offset=i+d, [x,,z]=mesh.solid.slice(offset,offset+3),
              [u,v]=mesh.finishCoordinates.slice(offset/5,offset/5+2);
            return close(u,grainAlongZ ? -x : z) && close(v,grainAlongZ ? z : x);
          });
        }
        return false;
      };
      const mappedGrain = uvMatches(0,ribStart,false) && uvMatches(ribStart,ribEnd,false) &&
        uvMatches(ribEnd,mesh.groups[ribs+2].solid,true);
      return {deckSupportsPane,through,openBelow,darkPosts,hasBands,hasScatteredBlocks,stablePattern,frostedBlocks,mappedGrain};
    }''')
    assert all(daylight_walk.values()), daylight_walk

    stair_guard = page.evaluate('''() => {
      const mesh = meshBuilder(), paint = ATRIUM_GUARD_WOOD;
      drawTimberGuardRun(mesh,[[0,0,0],[1,0,0],[2,.48,0]],1.1,true,
        {stairRise:.18,postBase:([x])=>x>1.5 ? .36 : 0});
      const glass = mesh.glass, low = [];
      for (let i=0;i<glass.length;i+=10)
        if (glass[i]>1.03 && glass[i]<1.97) low.push(glass[i+1]-(glass[i]-1)*.48);
      return {singlePosts:mesh.timberGuardPosts.size===3,
        treadAnchor:mesh.timberGuardPosts.has('2000/360/0'),
        clearLowerGlass:low.length>0 && Math.min(...low)>.155,
        finite:mesh.solid.every(Number.isFinite), timber:mesh.solid.slice(6,9).every((v,i)=>v===paint[i])};
    }''')
    assert all(stair_guard.values()), stair_guard

    guard_connections = page.evaluate('''() => {
      const paint = ATRIUM_GUARD_WOOD, layer = 'Assembly_Atrium_Edge_Railings_L2',
        rail = [[-1,1.1,0],[0,1.1,0]];
      function pair(other, moving = false) {
        const mesh = meshBuilder();
        mesh.mark(layer);
        drawHandrailRun(mesh,rail,paint);
        mesh.mark('Assembly_Atrium_Bridges');
        if (moving) mesh.groups.at(-1).nativeMotion = 'moving-rail';
        drawHandrailRun(mesh,other,paint);
        const before = mesh.solid.length;
        connectGuardEnds(mesh);
        return { mesh, added:mesh.solid.length-before };
      }
      const { mesh,added } = pair([[0.12,1.135,0.015],[1,1.28,0.015]]),
        after = mesh.solid.length, originalLayer = mesh.groups.at(-1).layer === layer;
      connectGuardEnds(mesh);
      return { landing:added>0 && originalLayer, stable:mesh.solid.length===after && mesh.solid.every(Number.isFinite),
        openPortal:pair([[0.90,1.1,0],[1.9,1.1,0]]).added===0,
        parallelEdges:pair([[-1,1.1,0.13],[0,1.1,0.13]]).added===0,
        separateLevels:pair([[0.12,1.23,0],[1,1.23,0]]).added===0,
        movingRail:pair([[0.12,1.1,0],[1,1.1,0]],true).added===0 };
    }''')
    assert all(guard_connections.values()), guard_connections

    timber_walk = page.evaluate('''() => {
      const mesh = buildAssemblyMesh(model,{slabs:true},1,{assignments:{},view:state,renderDetail:true}),
        top = buildStorey(model,0).base, {axis,ringRadius,width}=model.greenhouse,
        perimeter = model.r-ATRIUM_PERIMETER_WALK_WIDTH, hub = ringRadius+width/2,
        along = [Math.cos(axis),Math.sin(axis)], across = [-along[1],along[0]],
        at = (r,offset)=>along.map((value,i)=>value*r+offset*across[i]),
        layers = ['Assembly_Greenhouse_Ground','Infinite_Rinse_Perimeter_Walk','Infinite_Rinse_Atrium_Crossing'];
      const tops = mesh.groups.flatMap((group,i)=>{
        if (!layers.includes(group.layer)) return [];
        const vertices = mesh.solid.slice(group.solid,mesh.groups[i+1]?.solid);
        const result = [];
        for (let j=0;j<vertices.length;j+=30)
          if (vertices[j+4] > .9) result.push([0,10,20].map(k=>vertices.slice(j+k,j+k+3)));
        return result;
      });
      function heights([x,z]) {
        const sign = ([ax,,az],[bx,,bz]) => (bx-ax)*(z-az)-(bz-az)*(x-ax);
        return tops.filter(([a,b,c])=>[sign(a,b),sign(b,c),sign(c,a)].every(n=>n < -1e-9)).map(([a])=>a[1]);
      }
      const spans = [hub-.09,hub+.09,perimeter-.09,perimeter+.09], close = (a,b)=>Math.abs(a-b)<1e-7;
      const joints = mesh.groups.flatMap((group,i)=>group.layer === 'Infinite_Rinse_Atrium_Crossing'
        ? mesh.lines.slice(group.lines,mesh.groups[i+1]?.lines) : []);
      return {
        continuous: [1,-1].every(side=>spans.every(r=>{
          const hits = heights(at(side*r,.31));
          return hits.filter(y=>close(y,top)).length === 1;
        })),
        isolated: heights(at(perimeter+.21,.51)).some(y=>close(y,top-ATRIUM_WALK_FINISH_DEPTH)),
        joints: joints.length > 20 && Array.from({length:joints.length/20},(_,i)=>{
          const mid = drawingMix(joints.slice(i*20,i*20+3),joints.slice(i*20+10,i*20+13),.5);
          return heights([mid[0],mid[2]]).some(y=>close(y,top));
        }).every(Boolean)
      };
    }''')
    assert all(timber_walk.values()), timber_walk

    climbing = page.evaluate('''() => {
      const fitted = planAtriumClimbing(model), options = { assignments: {}, view: state },
        full = buildAssemblyMesh(model, {slabs: true}, 0, options),
        cut = buildAssemblyMesh(model, {slabs: true}, 1, options),
        hidden = buildAssemblyMesh(model, {slabs: true, climbing: false}, 0, options),
        component = 'Climbing_Atrium_Wall', cutGroup = cut.groups.findIndex(g => g.layer === component),
        vertices = cut.solid.slice(cut.groups[cutGroup]?.solid, cut.groups[cutGroup + 1]?.solid),
        overlapWater = { ...model, sitePlan: { position: [0, 0], angle: 0, water: { overlaps: () => true } } };
      const rows = fitted?.rows ?? [], nearWall = q => q.attached && model.r-q.radius <= 0.28,
        direct = rows.slice(1).reduce((sum,q,i) => sum + (q.y-rows[i].y) *
          (Number(nearWall(q))+Number(nearWall(rows[i])))/2,0),
        elbow = atriumPipeElbows([[0,0,0],[1,0,0],[1,0,1]],0.25);
      function faceAt(y) {
        const i = rows.findIndex(q=>q.y>=y), a = rows[i-1], b = rows[i];
        return a ? a.radius+(b.radius-a.radius)*(y-a.y)/(b.y-a.y) : b?.radius;
      }
      const clearsPipe = ({low,high,depth}) => {
        const a = Math.max(low,rows[0].y), b = Math.min(high,rows.at(-1).y),
          stations = [a,b,...rows.filter(q=>q.y>a && q.y<b).map(q=>q.y)];
        return stations.every(y=>model.r-faceAt(y)>depth+ATRIUM_CLIMB_PANEL);
      };
      prepareRenderSurfaces(full,model,{},false);
      const styles = layer => {
        const index = full.groups.findIndex(group=>group.layer === layer), group = full.groups[index];
        return new Set(full.renderSurfaces.solid.slice(group.solid/10,full.groups[index+1].solid/10));
      };
      const finish = (layer,id) => {
        const values = styles(layer);
        return values.size === 1 && values.has(id);
      };
      return {
        paired: fitted?.rows.length > 2 && full.groups.some(g => g.layer === component) &&
          full.groups.some(g => g.layer === 'Climbing_L1_Wall'),
        attached: direct/(fitted?.top-fitted?.base) >= 2/3 && rows.every(q=>angDist(q.angle,fitted.pad.angle)<1e-7),
        overhang: fitted?.bands.length > 0 && fitted.bands.every(clearsPipe),
        elbows: elbow.length > 4 && elbow[1][0] === 0.75 && Math.abs(elbow.at(-2)[2]-0.25)<1e-7,
        cut: cutGroup >= 0 && vertices.length > 0 && vertices.every((v, i) =>
          i % 10 !== 1 || v <= buildStorey(model, 0).soffit + 1e-7),
        hidden: hidden.groups.every(g => !g.layer.startsWith('Climbing_')),
        grit: finish(component,RENDER_SURFACE.climbingGrit) && finish('Climbing_L1_Wall',RENDER_SURFACE.climbingGrit),
        separateFinishes: finish('Climbing_Atrium_Holds',0) &&
          finish('Climbing_Atrium_Belay_Deck_Surface',RENDER_SURFACE.textile),
        dryBelay: !planAtriumClimbing(overlapWater)
      };
    }''')
    assert all(climbing.values()), climbing

    heat_runs = page.evaluate('''() => {
      const rows = atriumHeatLayout(model),
        rooms = rows.flatMap(({f,bays})=>bays.map((bay,i)=>atriumHeatRoomAssembly(model,f,i,bay))
          .filter(bay=>bay.pipes.length)),
        pairedMains = rows.flatMap(row=>row.links).filter(link=>link.pipes.length === 2);
      const meshes = rows.map(({f})=>{
        const mesh = meshBuilder(), storey = buildStorey(model,f);
        drawAtriumHeatServices(mesh,model,f,storey,f+1,false);
        return { mesh,storey };
      });
      return {
        parallel: rooms.length > 0 && rooms.every(({pipes:[supply,ret]})=>
          supply.depth === ret.depth && supply.height-ret.height > (supply.diameter+ret.diameter)/2 &&
          supply.left < ret.left && supply.right > ret.right),
        separateSleeves: rooms.every(({pipes:[supply,ret]})=>supply.exit>supply.height && ret.exit<ret.height),
        mains: pairedMains.length > 0 && pairedMains.every(({pipes:[main,ret]})=>
          ret.diameter < main.diameter && ret.height>main.height && ret.start>=main.start && ret.end<=main.end) &&
          pairedMains.some(({pipes:[main,ret]})=>ret.start>main.start+0.005 && ret.end<main.end-0.005),
        visible: meshes.some(({mesh})=>mesh.groups.some(group=>group.name.startsWith('Parallel return'))),
        cutaway: meshes.every(({mesh,storey})=>mesh.groups.every(g=>!g.layer.endsWith('_Riser')) &&
          mesh.solid.every((value,i)=>Number.isFinite(value) && (i%10 !== 1 || value<=storey.soffit+1e-6)))
      };
    }''')
    assert all(heat_runs.values()), heat_runs

    paired_lobbies = page.evaluate('''() => {
      const previous = state;
      state = { ...defaults(), seed: 609, dockVariant: 14, floors: 6, modules: 53, affinity: 0,
        footprint: 4700, slideLength: 60, split: [80, 25, 89, 50, 26], vacancy: [16, 18, 40, 26], atriumBridges: 'radial',
        relations: {'1-3':'repel', '1-4':'attract', '3-4':'attract', '0-2':'attract'},
        cluster: [false, false, true, false, false], visitorCount: 52,
        points: [[0.2218737284342448, -0.4040688266273306], [0.6245334201388889, 0.37901485667509194],
          [-0.024652608235677085, -0.23005022321428573], [0.09039298163519965, 0.7519118365119485],
          [0.26296140882703994, 0.32929518242844014]] };
      try {
        const plan = derive(), { circulation } = plan, graph = buildNavigation(plan),
          { total, corridorArea, hubArea, elevatorArea, hubs } = circulation,
          lounges = bridgeLounges(plan), baseGraph = buildNavigation(plan, false),
          seatNodes = graph.nodes.filter(node => node.kind === 'bridgeSeat'),
          pathsUnchanged = baseGraph.edges.every((edges, id) =>
            JSON.stringify(edges) === JSON.stringify(graph.edges[id].filter(edge => edge.to < baseGraph.nodes.length))),
          points = (a) => [a[0], a[2]];
        const clearOfWalk = lounges.every(({ f, seats, axis, passage }) => seats.every(({ p, scale }) => {
          const lateral = Math.abs(p[1] * Math.cos(axis) - p[0] * Math.sin(axis)),
            y = f * modelFloorPitch(plan) + 0.54, radius = BRIDGE_SEAT_RADIUS * scale;
          return lateral >= passage / 2 + radius && baseGraph.edges.flat().every(({ path }) =>
            path.slice(1).every((b, i) => {
              const a = path[i];
              return Math.min(a[1], b[1]) > y + 0.21 || Math.max(a[1], b[1]) < y - 0.21 ||
                bridgeSeatDistance(p, points(a), points(b)) >= radius + 0.56;
            }));
        }));
        const roundMatGroups = lounges.every(({ f, court, matRadius, seats, axis, passage }, i) => {
          const [x, z] = court;
          return matRadius > 0 && Math.abs(z * Math.cos(axis) - x * Math.sin(axis)) >= passage / 2 + matRadius &&
            seats.every(({ p, heading, route }) => route.length > 2 &&
              route.slice(1).every((point,j) => bridgeSeatDistance(court,route[j],point) >= bridgeTableRadius(matRadius)+0.24) &&
              angDist(heading, Math.atan2(court[1] - p[1], court[0] - p[0])) < 1e-6 &&
              Math.hypot(p[0] - x, p[1] - z) > matRadius) &&
            lounges.slice(i + 1).every(other => other.f !== f ||
              Math.hypot(other.court[0] - x, other.court[1] - z) >= matRadius + other.matRadius);
        });
        state = { ...state, bridgeSeating: false };
        const open = derive();
        state = { ...state, relations: {} };
        const neutral = derive();
        return {
          sharedOnly: hubs.length === 3 && hubs.every(hub => hub.pair.length === 2) &&
            graph.nodes.filter(node => node.kind === 'hub' && graph.reachable.has(node.id)).length === hubs.length &&
            !graph.nodes.some(node => node.kind === 'publicLobby'),
          neutralOpen: neutral.circulation.hubs.length === 0 && neutral.circulation.bridges.length > 0,
          clusters: [...new Set(lounges.map(lounge => lounge.f + 1))].join() === '2,4,5' &&
            lounges.every(({seats}) => seats.length >= 2 && seats.length <= 5) &&
            [1, 4].every(f => lounges.some(lounge => lounge.f === f && lounge.seats.length >= 3)) && seatNodes.length >= 10,
          usableSeats: seatNodes.length === lounges.reduce((count, lounge) => count + lounge.seats.length, 0) &&
            seatNodes.every(node => graph.reachable.has(node.id) && graph.edges[node.id].length === 1),
          clearOfWalk, pathsUnchanged, roundMatGroups,
          sameProgram: !bridgeLounges(open).length && open.total === plan.total &&
            JSON.stringify(open.rooms) === JSON.stringify(plan.rooms) && JSON.stringify(open.slots) === JSON.stringify(plan.slots),
          furniture: lounges.every(lounge => {
            const mesh = meshBuilder();
            drawBridgeLounge(mesh, lounge, 0);
            const [x, z] = lounge.court, [mat, furniture] = mesh.groups,
              vertices = mesh.solid.slice(mat.solid, furniture.solid),
              radii = vertices.flatMap((u, i) => i % 10 === 0 ? [Math.hypot(u - x, vertices[i + 2] - z)] : []),
              ys = mesh.solid.filter((_, i) => i % 10 === 1);
            const projection = mesh.groups.find(group => group.layer.endsWith('_Bridge_Gathering_Light_Projection'));
            return mat.layer.endsWith('_Bridge_Seating_Rug') && furniture.layer.endsWith('_Bridge_Seating') &&
              projection && mesh.glass.slice(projection.glass).every(Number.isFinite) &&
              mesh.glass.length - projection.glass === 12 * 14 * 3 * 30 &&
              Math.abs(Math.max(...radii) - lounge.matRadius) < 1e-6 && Math.max(...ys) === 2.12 && mesh.solid.every(Number.isFinite);
          }),
          openLandings: [2, 4, 5].every(level => circulation.regions.some(region =>
            region.f === level - 1 && region.kind === 'bridgeAccess' && region.r === plan.r)),
          areaSum: Math.abs(total - corridorArea - hubArea - elevatorArea) < 1e-6
        };
      } finally {
        state = previous;
      }
    }''')
    assert all(paired_lobbies.values()), paired_lobbies

    # Widen both shoulders in a placement fixture and verify two independent
    # circles of five can face inward on the same landing.
    circles = page.evaluate('''() => {
      const f = 1, footprint = {floorHeight: 4.2, circulation: {
        bridgeLoungeSeed: 606, width: 2.4, doors: [], bridges: [{ f, width: 2.2 }], regions: [
          { f, kind: 'bridgeAccess', r: 20, R: 34, start: -0.12, end: 0.12 },
          { f, kind: 'residual', r: 20, R: 34, start: -0.42, end: -0.12 },
          { f, kind: 'residual', r: 20, R: 34, start: 0.12, end: 0.42 }
        ]
      }}, p = [27, 4.74, 0], node = { id: 0, f, kind: 'corridor', cell: {}, p },
        path = [[20, 4.74, 0], p, [34, 4.74, 0]],
        routes = {nodes: [node], edges: [[{ to: 0, path }]], reachable: new Set([0])},
        courts = fitBridgeLounges(footprint, routes).filter(lounge => lounge.seats.length === 5);
      return courts.length === 2 && courts[0].court[1] * courts[1].court[1] < 0 &&
        courts.every(({ court, seats, matRadius }) => seats.every(({ p, heading, route }) =>
          angDist(heading, Math.atan2(court[1] - p[1], court[0] - p[0])) < 1e-6 &&
          route.slice(1).every((point,j) => bridgeSeatDistance(court,route[j],point) >= bridgeTableRadius(matRadius)+0.24)));
    }''')
    assert circles

    # A legacy Materials snapshot has one cut bridge approach. Its three
    # radial pieces should return to the exact corridor stored before the cut.
    saved_approach = page.evaluate('''() => {
      const snapshot = structuredClone(model), { circulation } = snapshot,
        index = circulation.regions.findIndex(region => region.kind === 'bridgeAccess'),
        original = circulation.regions[index],
        { r, R } = original, width = (R - r) / 3;
      const strip = (low, high, kind) => ({ ...original, r: low, R: high, kind,
        area: (high ** 2 - low ** 2) * (original.end - original.start) / 2 });
      const hub = { ...strip(r + width, R - width, 'publicLobby'), layout: { bridgeThrough: true } };
      circulation.regions.splice(index, 1, strip(r, hub.r, 'bridgeAccess'), strip(hub.R, R, 'lobbyLanding'));
      const area = circulation.corridorArea;
      circulation.publicLobbies = [hub];
      circulation.publicLobbyArea = hub.area;
      circulation.area -= hub.area;
      circulation.corridorArea -= hub.area;
      localStorage.setItem('poly-nation-material-study-v1', JSON.stringify({model: snapshot,
        view: {...state}, assignments: {moduleDesign: {enabled: true}}, notes: 'Captured materials'},
        (_, value) => value instanceof Set ? {materialSnapshotSet: [...value]} : value));
      return { original, area, hubs: circulation.hubs.length };
    }''')
    page.reload()
    page.locator('#openMaterials').click()
    expect(page.locator('#materialNotes')).to_have_value('Captured materials')
    expect(page.locator('#uniqueModules')).to_be_checked()
    assert page.evaluate('''({original, area, hubs}) => {
      const stored = JSON.parse(localStorage.getItem('poly-nation-material-study-v1')),
        {circulation} = stored.model,
        joined = circulation.regions.find(region => region.f === original.f &&
          region.start === original.start && region.end === original.end && region.r === original.r);
      return !circulation.publicLobbies && joined?.kind === 'bridgeAccess' && joined.R === original.R &&
        Math.abs(joined.area - original.area) < 1e-6 && Math.abs(area - circulation.corridorArea) < 1e-6 &&
        circulation.hubs.length === hubs;
    }''', saved_approach)
    page.locator('#openMassing').click()
    seating = page.locator('#bridgeSeating')
    expect(seating).to_be_visible()
    expect(seating).to_be_checked()
    seating.uncheck()
    page.wait_for_function('!pending && !model.circulation.bridgeLoungeSeed')
    seating.check()
    page.wait_for_function('!pending && model.circulation.bridgeLoungeSeed === state.seed')

    expect(page.get_by_role('navigation', name='Project views').get_by_role('button', name='Explore')).to_be_visible()
    page.evaluate('window.designBeforeRender = model')
    page.evaluate('''() => {
      window.zoomSamples = {};
      const glDraw = paintWebGL;
      const canvasDraw = paintSoftware;
      paintWebGL = (canvas, gl, renderer, camera, ...args) => {
        window.zoomSamples[canvas.id] = { ...camera };
        return glDraw(canvas, gl, renderer, camera, ...args);
      };
      paintSoftware = (mesh, renderer, camera, ...args) => {
        window.zoomSamples[renderer.canvas.id] = { ...camera };
        return canvasDraw(mesh, renderer, camera, ...args);
      };
    }''')
    for tab, target in [('#openMassing', 'canvas'), ('#openBuild', 'buildCanvas')]:
        page.locator(tab).click()
        subject = page.locator('#' + target)
        bounds = subject.bounding_box()
        subject.dispatch_event('wheel', {
            'deltaY': -6500, 'clientX': bounds['x'] + bounds['width'] * 0.7,
            'clientY': bounds['y'] + bounds['height'] * 0.43,
        })
        page.wait_for_function(
            'id => window.zoomSamples[id]?.zoom < 0.02 && window.zoomSamples[id]?.panX > 0',
            arg=target,
        )
    page.locator('#openExplore').click()
    page.locator('#openRender').click()
    expect(page.locator('#renderPhase')).to_be_visible()
    expect(page.locator('#buildPhase')).to_be_hidden()
    assert page.evaluate('''() => {
      const mesh = {...meshBuilder(), H: 3, extent: 18, foundation: 0},
        p = (x,z) => [x,0,z], light = siteDaylight('2026-07-15',575);
      mesh.mark('Site terrain');
      mesh.quad(p(-7,-7),p(-7,7),p(7,7),p(7,-7),[0.6,0.7,0.5]);
      mesh.mark('Assembly_Exterior_Walls_1');
      mesh.box(1,0,1,2,3,2,0,[0.7,0.7,0.6]);
      mesh.mark('Site_District_Shielded_Path_Lights');
      drawSiteCutoffLight(mesh,[-2,0,1],[-1,1]);
      prepareRenderSurfaces(mesh,model,{},false);
      const summer = mesh.renderSurfaces.solid[0];
      prepareRenderSurfaces(mesh,model,{},true);
      const rays = mesh.solid.filter((_,i) => i%10 === 4 && mesh.solid[i+2] > 1.1),
        pool = mesh.glass.filter((_,i)=>i%10===9), atlas = getRenderSurfaceAtlas(),
        tile = RENDER_SURFACE_SIZE, pitch = RENDER_SURFACE_COLUMNS*tile,
        samples = id => {
          const offset = tile*(id%RENDER_SURFACE_COLUMNS+pitch*Math.floor(id/RENDER_SURFACE_COLUMNS));
          return new Set(Array.from({length:tile},(_,i)=>{
            const sample = (offset+i*(pitch+1))*4;
            return atlas[sample+2]*256+atlas[sample+3];
          }));
        };
      return summer === RENDER_SURFACE.grass && mesh.renderSurfaces.solid[0] === RENDER_SURFACE.snow &&
        atlas === getRenderSurfaceAtlas() && new Set(atlas).size > 100 &&
        samples(RENDER_SURFACE.grass).size === 1 && samples(RENDER_SURFACE.castConcrete).size > 8 &&
        samples(RENDER_SURFACE.horizontalTimber).size > 8 &&
        rays.length === 6 && rays.every(y=>y < -0.99) && pool.includes(0) && Math.max(...pool) > 0.20 &&
        makeRenderSunMap(mesh,light.direction,18).depth.some(Number.isFinite) &&
        makeRenderSunMap(mesh,siteDaylight('2026-07-15',1400).direction,18) === null;
    }'''), 'Render finishes and cutoff lights must preserve season, shade, and zero upward emission'
    page.locator('#renderModules').uncheck()
    page.locator('#renderLevel').select_option('3')
    page.locator('#renderPlan').click()
    canvas = page.locator('#renderCanvas')
    day = canvas.screenshot()
    page.locator('#exploreLighting').get_by_text('Sun date and lighting', exact=True).click()
    page.locator('#renderDaylight').fill('0')
    page.locator('#renderInterior').fill('0')
    lights_off = canvas.screenshot()
    page.locator('#renderInterior').fill('100')
    lights_on = canvas.screenshot()
    assert day != lights_off and lights_on != lights_off
    assert page.evaluate('model === window.designBeforeRender'), 'Render must preserve the working design'
    page.reload()
    expect(page.locator('#openExplore')).to_have_attribute('aria-current', 'page')
    expect(page.locator('#openRender')).to_have_attribute('aria-pressed', 'true')
    expect(canvas).to_be_visible()
    assert not errors, errors
    browser.close()
    print('Atrium stairs, shared lobby placement, quarter domes, detail zoom and lighting passed.')
