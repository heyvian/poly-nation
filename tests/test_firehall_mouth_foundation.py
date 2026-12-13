"""Check the harbor-side jamb foundations in the published Project 609 section."""

import os
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

from browser_fixture import serve_lab


with serve_lab(Path(__file__).resolve().parents[1]) as url, sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'), args=['--disable-webgl']
    )
    page = browser.new_page()
    page.add_init_script('window.polyNationSceneBake = true')
    page.goto(url, wait_until='domcontentloaded')
    sections = page.evaluate('''() => {
      const project = structuredClone(POLY_NATION_DEFAULT_PROJECT);
      project.state.animateSwing = project.state.simRunning = false;
      restoreProjectInputs(project);
      const { model: placed, plan } = siteWorkspace.phase3Plan(model),
        { boatBay: bay, terrain, position, foundation } = plan, { slips } = siteFirehallSlipGrid(bay),
        jambs = [[-bay.halfWidth, slips[0].left], ...slips.slice(1).map(({left}, i) => [slips[i].right,left]),
          [slips.at(-1).right,bay.halfWidth]],
        seam = bay.level-.26, faceStation = bay.rim-.16, foundationLayer = 'Site_Firehall_Mouth_Foundations',
        enclosureLayer = 'Site_Firehall_Mouth_Enclosure',
        along = [Math.cos(bay.angle),Math.sin(bay.angle)], across = [-along[1],along[0]], hallOrigin = bay.point(0),
        local = ([x,y,z]) => {
          const point = [x-hallOrigin[0],z-hallOrigin[1]];
          return [dot(point,along),y,dot(point,across)];
        },
        camera = {az:185*Math.PI/180,el:0}, basis = orbitBasis(camera), normal = basis.back,
        coordinate = ([x,y,z]) => [x-position[0],y-foundation,z-position[1]],
        closest = (a,b) => Math.abs(a-b)<.001,
        bounds = (points,index) => {
          const values = points.map(point=>point[index]);
          return [Math.min(...values),Math.max(...values)];
        };
      function triangles(mesh, layer) {
        return mesh.groups.flatMap((group,index) => {
          if (group.layer !== layer) return [];
          const end = mesh.groups[index+1]?.solid ?? mesh.solid.length, faces = [];
          for (let i=group.solid;i<end;i+=30)
            faces.push([i,i+10,i+20].map(j=>mesh.solid.slice(j,j+3)));
          return faces;
        });
      }
      function slice(vertices) {
        return vertices.flatMap(face => {
          const coordinates = face.map(coordinate).map(point=>[dot(point,basis.right),point[1],dot(point,normal)]);
          return drawingCutEdge(coordinates,{x:0,y:0,z:1,level:0}) ?? [];
        });
      }
      function verify(canalDepth) {
        const mesh = meshBuilder();
        drawSiteFoundations(mesh,placed,plan,false,canalDepth);
        const footingFaces = triangles(mesh,foundationLayer), pierFaces = triangles(mesh,enclosureLayer),
          localFaces = footingFaces.map(face=>face.map(local)), localPoints = localFaces.flat(),
          blocksSlip = localFaces.some(face=>{
            const [low,high] = bounds(face,2);
            return slips.some(({left,right})=>low<right-.001 && high>left+.001);
          }),
          connected = jambs.every(([left,right])=>{
            const portion = localPoints.filter(([, , cross])=>cross>=left-.001 && cross<=right+.001),
              [bottom,top] = bounds(portion,1), upper = portion.filter(([,y])=>closest(y,seam)),
              soil = siteTerrainHeight(terrain,...bay.point(faceStation,(left+right)/2)),
              bed = Math.min(soil,bay.level-canalDepth), pileHead = bed-.48;
            return closest(top,seam) && closest(bottom,pileHead-SITE_PILE_DISPLAY_LENGTH) &&
              portion.some(([,y])=>closest(y,pileHead)) &&
              bounds(upper,2).every((v,i)=>closest(v,[left,right][i]));
          }),
          footingSeam = bounds(slice(footingFaces).filter(([,y])=>closest(y,seam-foundation)),0),
          pierSeam = bounds(slice(pierFaces).filter(([,y])=>closest(y,seam-foundation)),0),
          [left,right] = footingSeam;
        for (const vertices of [mesh.solid,mesh.glass,mesh.lines])
          for (let i=0;i<vertices.length;i+=10) {
            vertices[i]-=position[0];
            vertices[i+1]-=foundation;
            vertices[i+2]-=position[1];
          }
        const geometry = drawingGeometry(mesh,placed,{include:({layer})=>layer===foundationLayer || layer===enclosureLayer}),
          frame = renderDrawing(geometry,camera,[{normal,offset:0,flip:false}],{width:17,height:11},75,false,
            {x:0,y:0,ground:false,modelUnits:true},false,drawingPens(),{cutFill:true}),
          canvas = document.createElement('canvas').getContext('2d'),
          paths = frame.cutFills.map(d=>new Path2D(d)), u = (left+right)/2,
          water = bay.level-foundation,
          filled = [water,water-.85,water-canalDepth-.22].every(y=>paths.some(path=>
            canvas.isPointInPath(path,frame.originX+u*frame.scale,frame.originY-y*frame.scale,'nonzero')));
        return { canalDepth, blocksSlip, connected, filled,
          sectionMeetsPier: right-left>.05 && footingSeam.every((value,i)=>closest(value,pierSeam[i])) };
      }
      return [verify(plan.canalDepth),verify(8)];
    }''')
    for section in sections:
        assert section['connected'] and section['sectionMeetsPier'] and section['filled'], section
        assert not section['blocksSlip'], section
    browser.close()
    print('Verified Firehall slip clearance and continuous foundation geometry and poché at the 185° cut.')
