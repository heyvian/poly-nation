'use strict';

// Cache one sun-facing depth raster for the fixed architecture and trees. Orbiting the view
// and animating the rides reuse it. A parked train does not leave a shadow on the track.
function makeRenderSunMap(mesh, sun, radius, size = 768) {
  if (sun[1] < 0.075) return null;
  const scale = size/(2*radius), range = Math.max(300,radius*2+mesh.H),
    origin = modelViewPivot(mesh), right = sun[1] < 0.9999 ? unit(cross(sun,[0,1,0])) : [1,0,0], up = cross(sun,right),
    depth = new Float32Array(size*size).fill(-Infinity),
    casters = /^(Assembly_(Floor|Exterior|Module|Dock|Roof|Greenhouse|Open|Ring|Columns|Atrium_Bridge)|Crane_|Swing_(Tower|Boarding)|Roof_(Retail|Gazebos)|Site_(District_Pumphouse|Juniper|Attraction_(Coaster_(Track|Bents|Transfer|Station)|River_Wheel_Structure|Canal_Swing_Structure)|Gantry_Ride))/,
    map = { size, scale, depth, range, origin, right, up, sun };
  for (const [index,group] of mesh.groups.entries()) {
    if (!casters.test(group.layer) || /^(Crane_Caterpillar|Crane_Hoist|Crane_Gantry)/.test(group.layer)) continue;
    const end = mesh.groups[index+1]?.solid ?? mesh.solid.length;
    for (let i=group.solid;i<end;i+=30) {
      const v=mesh.solid;
      if (v[i+9] < 1 || v[i+6] > 1.1 || (v[i+3]*sun[0]+v[i+4]*sun[1]+v[i+5]*sun[2]) < 0.03) continue;
      const a = renderSunPoint(map,v,i), b = renderSunPoint(map,v,i+10), c = renderSunPoint(map,v,i+20);
      if (Math.max(a[0],b[0],c[0]) < 0 || Math.min(a[0],b[0],c[0]) >= size ||
          Math.max(a[1],b[1],c[1]) < 0 || Math.min(a[1],b[1],c[1]) >= size) continue;
      rasterDrawingFace(depth,size,size,a,b,c);
    }
  }
  const packed = new Uint8Array(depth.length*2);
  for (let i=0;i<depth.length;i++) {
    if (!Number.isFinite(depth[i])) continue;
    const value = 1 + Math.round(65534*clamp(0.5+depth[i]/(2*range),0,1));
    packed[i*2] = value >> 8;
    packed[i*2+1] = value & 255;
  }
  map.packed=packed;
  return map;
}

function renderSunPoint({ origin, size, scale, right, up, sun }, vertices, offset) {
  const x=vertices[offset]-origin[0], y=vertices[offset+1]-origin[1], z=vertices[offset+2]-origin[2];
  return [size/2+(x*right[0]+y*right[1]+z*right[2])*scale,
    size/2+(x*up[0]+y*up[1]+z*up[2])*scale,x*sun[0]+y*sun[1]+z*sun[2]];
}

function renderShadowTriangle(map, vertices, offset, facing, light) {
  const a=renderSunPoint(map,vertices,offset), b=renderSunPoint(map,vertices,offset+10), c=renderSunPoint(map,vertices,offset+20),
    limit=map.size;
  if (Math.max(a[0],b[0],c[0]) < 1 || Math.min(a[0],b[0],c[0]) >= limit-1 ||
      Math.max(a[1],b[1],c[1]) < 1 || Math.min(a[1],b[1],c[1]) >= limit-1) return null;
  return { map,a,b:sub(b,a),c:sub(c,a), cutoff:0.22+0.66*(1-facing), light };
}

function renderShadowTone({ map, a, b, c, cutoff, light }, u, v) {
  const x=a[0]+b[0]*u+c[0]*v, y=a[1]+b[1]*u+c[1]*v, test=a[2]+b[2]*u+c[2]*v+cutoff,
    size=map.size, { depth }=map;
  if (x<1 || y<1 || x>=size-1 || y>=size-1) return 1;
  const i=Math.floor(x), j=Math.floor(y)*size, step=0.80,
    blocked = Number(depth[j+i]>test) +
      Number(depth[j+Math.floor(x-step)]>test) + Number(depth[j+Math.floor(x+step)]>test) +
      Number(depth[Math.floor(y-step)*size+i]>test) + Number(depth[Math.floor(y+step)*size+i]>test);
  return 1-0.17*light*blocked;
}
