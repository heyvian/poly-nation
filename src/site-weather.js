'use strict';

const SITE_WEATHER = {
  clear: { label:'Bright blue sky', clouds:0, wind:0.24, sun:1, diffuse:1, haze:0 },
  partly: { label:'Partially overcast', clouds:0.43, wind:0.42, sun:0.80, diffuse:1.01, haze:0.08 },
  overcast: { label:'Overcast', clouds:0.94, wind:0.52, sun:0.23, diffuse:0.96, haze:0.29 },
  windy: { label:'Windy', clouds:0.54, wind:2.8, sun:0.76, diffuse:1, haze:0.11 },
  precipitation: { label:'Precipitation', clouds:0.98, wind:1.05, sun:0.12, diffuse:0.84, haze:0.61 }
};

function siteWeatherKey(key) {
  return Object.hasOwn(SITE_WEATHER,key) ? key : 'clear';
}

function siteWeatherLabel(key, winter) {
  return key === 'precipitation' ? `Precipitation · ${winter ? 'Snow' : 'Rain'}` : SITE_WEATHER[key].label;
}

function siteWeatherLight(sun, key, winter) {
  const preset = SITE_WEATHER[siteWeatherKey(key)], { clouds, haze } = preset,
    daylight = 1 - sun.darkness, grey = clouds ** 2,
    mix = (a,b,t) => a.map((value,i) => value+(b[i]-value)*t);
  return { ...sun, direct:sun.direct*preset.sun, ambient:sun.ambient*preset.diffuse,
    color:mix(sun.color,[0.92,0.97,1.03],grey*0.7),
    sky:mix(sun.sky,[0.11+0.58*daylight,0.13+0.58*daylight,0.17+0.59*daylight],grey),
    weather: { ...preset, haze:haze*(0.37+0.63*daylight),
      precipitation:key === 'precipitation' ? (winter ? 'snow' : 'rain') : '',
      daylight }
  };
}

// Depth from above, with the atrium glazing and light canopies included as cover.
function siteWeatherCover(mesh) {
  if (mesh.weatherCover) return mesh.weatherCover;
  const size = 384, origin = modelViewPivot(mesh),
    span = Math.max(150,2*((mesh.renderLighting?.outer ?? 38)+45)),
    scale = size/span, depth = new Float32Array(size*size).fill(-Infinity),
    roofs = /^(?:Assembly_(?:Roof_Deck|Greenhouse|Module_Roof|Module_Skylight|Lobby_Entry|Public_Lobby)|Atrium_Insulated_Roof|Roof_(?:Gazebos|Retail)|Swing_Boarding_(?:Deck|Platform)|Site_(?:Canal_Atrium_Dock_Vestibule|Winter_Module_Patio|Firehall_Roof_(?:Deck|Lantern_Glazing|Module_Assembly_Module_Roof)|District_Pumphouse|Attraction_.*(?:Shelter|Station)))/;
  for (const [index,group] of mesh.groups.entries()) {
    if (!roofs.test(group.layer) || group.cyclePart) continue;
    for (const kind of ['solid','glass']) {
      const vertices = mesh[kind], end = mesh.groups[index+1]?.[kind] ?? vertices.length;
      for (let i = group[kind]; i < end; i += 30) {
        if (Math.abs(vertices[i+4]) < 0.21 || !Number.isFinite(vertices[i+9])) continue;
        const point = offset => [size/2+(vertices[offset]-origin[0])*scale,
          size/2+(vertices[offset+2]-origin[2])*scale,vertices[offset+1]-origin[1]];
        rasterDrawingFace(depth,size,size,point(i),point(i+10),point(i+20));
      }
    }
  }
  return mesh.weatherCover = { size,span,origin,depth };
}

// Store the same roof elevations for Studio without including weather geometry in the export.
function exportSiteWeather(mesh) {
  const { size,span,origin,depth } = siteWeatherCover(mesh), canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(size,size);
  for (let i=0; i<depth.length; i++) {
    const code = Number.isFinite(depth[i]) ? 1+Math.round(clamp((depth[i]+128)*192,0,65534)) : 0, at = i*4;
    image.data[at] = code >> 8;
    image.data[at+1] = code & 255;
    image.data[at+3] = 255;
  }
  ctx.putImageData(image,0,0);
  return { presets:SITE_WEATHER, cover:canvas.toDataURL().split(',')[1], span, origin };
}

const weatherSeeds = (() => {
  const sample = random(190405);
  return Array.from({length:1800},() => [sample(),sample(),sample(),sample()]);
})();

// Repeat the falling particles in a world-aligned volume around the view. Roofs stop the fall.
function siteWeatherDrops(mesh, target, half, aspect, perspective, seconds, emit) {
  const weather = mesh.siteLighting.weather, snow = weather.precipitation === 'snow',
    range = perspective ? 24 : clamp(half*1.35*Math.max(1,aspect*0.70),21,165),
    height = range*1.58, span = range*2, tile = range/3,
    centre = target.map(value => Math.round(value/tile)*tile),
    cover = siteWeatherCover(mesh), count = perspective ? weatherSeeds.length : 1050;
  for (let i=0; i<count; i++) {
    const [a,b,c,d] = weatherSeeds[i], speed = snow ? 0.9+d*1.1 : 9+d*6, drift = weather.wind*(snow ? 1.8 : 2.8),
      x = centre[0]+mod(a*span+seconds*drift,span)-range,
      z = centre[2]+mod(b*span+seconds*drift*0.44,span)-range,
      y = centre[1]+mod(c*height-seconds*speed,height)-height*0.48,
      u = Math.floor(((x-cover.origin[0])/cover.span+0.5)*cover.size),
      v = Math.floor(((z-cover.origin[2])/cover.span+0.5)*cover.size);
    if (u>=0 && v>=0 && u<cover.size && v<cover.size && y<cover.origin[1]+cover.depth[v*cover.size+u]+0.04) continue;
    const tail = snow ? null : [x-drift*0.049,y+speed*0.049,z-drift*0.44*0.049];
    emit([x,y,z],tail,d);
  }
}

function webWeatherProgram(gl, vertexSource, fragmentSource, names) {
  const program = gl.createProgram(), shaders = [];
  try {
    for (const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
      const shader = gl.createShader(type);
      shaders.push(shader);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    return { program, buffer:gl.createBuffer(), position:gl.getAttribLocation(program,'aPosition'),
      uniforms:Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(program,name)])) };
  } catch (error) {
    gl.deleteProgram(program);
    console.warn('Weather shader unavailable',error.message);
    return null;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

// The one-dimensional skyline encodes three angular ridge lines over true north.
const siteRockiesProfile = typeof Image === 'undefined' ? null : new Image();
if (siteRockiesProfile) siteRockiesProfile.src = 'assets/site/rockies-horizon.png';

function drawWebWeatherSky(gl,gpu,{back,right,up,half,perspective,aspect,target},seconds) {
  const { weather,sky,direction } = gpu.mesh.siteLighting;
  if (!perspective && back[1]>.98) return;
  if (gpu.weatherSky === undefined) {
    gpu.weatherSky = webWeatherProgram(gl,`
      attribute vec2 aPosition;
      varying vec2 screen;
      void main() { screen = aPosition; gl_Position = vec4(aPosition,0.,1.); }`,`
      precision mediump float;
      varying vec2 screen;
      uniform vec3 sky,cameraForward,cameraRight,cameraUp,sun;
      uniform vec2 spread;
      uniform vec4 climate;
      uniform sampler2D rockies;
      uniform vec4 ridgeWeather;
      float hash(vec2 p) {
        vec3 q = fract(p.xyx*.1031);
        q += dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 cell = floor(p), t = smoothstep(0.,1.,fract(p));
        return mix(mix(hash(cell),hash(cell+vec2(1.,0.)),t.x),
                   mix(hash(cell+vec2(0.,1.)),hash(cell+1.),t.x),t.y);
      }
      void main() {
        vec3 ray = normalize(cameraForward+screen.x*cameraRight*spread.x+screen.y*cameraUp*spread.y);
        float height = max(0.,ray.y);
        vec3 zenith = mix(vec3(.044,.074,.14),vec3(.24,.52,.85),climate.y);
        vec3 ink = mix(sky,zenith,smoothstep(-.08,.65,height)*(1.-climate.x*.83));
        if (climate.x>.01) {
          vec2 p = ray.xz*1.78/(height+.24)+vec2(climate.z,climate.z*.44);
          float field = .57*noise(p)+.28*noise(p*2.06+7.3)+.15*noise(p*4.24-5.);
          float edge = mix(.78,.23,climate.x);
          float cloud = smoothstep(edge-.12,edge+.10,field)*smoothstep(-.12,.13,ray.y);
          vec3 tone = mix(vec3(.06,.08,.12),mix(vec3(.44,.50,.60),vec3(.92,.94,.96),field),climate.y);
          ink = mix(ink,tone,cloud);
        }
        ink += vec3(.21,.15,.08)*pow(max(0.,dot(ray,sun)),48.)*climate.y*climate.w;
        if (ridgeWeather.x > 0.0) {
          float bearing = fract(atan(-ray.x,ray.z)/6.2831853+1.0);
          float sector = smoothstep(.6194,.645,bearing)*(1.-smoothstep(.848,.8778,bearing));
          vec3 line = texture2D(rockies,vec2(bearing,.5)).rgb*.15-.08-
            ridgeWeather.y/vec3(86.,112.,165.);
          float altitude = asin(clamp(ray.y,-1.,1.));
          for (int band=2; band>=0; band--) {
            float head = line[band]-altitude;
            float mask = smoothstep(-.00065,.0008,head)*sector*ridgeWeather.x;
            float cap = (1.-smoothstep(0.0,.0065,head))*ridgeWeather.z;
            vec3 stone = mix(vec3(.27,.39,.49),vec3(.47,.57,.65),float(band)*.30);
            vec3 tone = mix(stone,vec3(.81,.86,.88),cap*.56);
            ink = mix(ink,mix(ink,tone,ridgeWeather.w),mask);
          }
        }
        gl_FragColor = vec4(ink,1.);
      }`,['sky','cameraForward','cameraRight','cameraUp','sun','spread','climate','rockies','ridgeWeather']);
    if (gpu.weatherSky) {
      gl.bindBuffer(gl.ARRAY_BUFFER,gpu.weatherSky.buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    }
  }
  const pass = gpu.weatherSky;
  if (!pass) return;
  const u = pass.uniforms, forward = perspective ? back.map(value=>-value) : [-back[0],.29,-back[2]];
  gl.useProgram(pass.program);
  gl.uniform3fv(u.sky,sky);
  gl.uniform3fv(u.cameraForward,forward);
  gl.uniform3fv(u.cameraRight,right);
  gl.uniform3fv(u.cameraUp,perspective ? up : [0,1,0]);
  gl.uniform3fv(u.sun,direction);
  gl.uniform2f(u.spread,(perspective ? half : .67)*aspect,perspective ? half : .48);
  gl.uniform4f(u.climate,weather.clouds,weather.daylight,seconds*weather.wind*.022,weather.sun);
  const terrain = gpu.mesh.siteDatum, distant = Number.isFinite(terrain) && siteRockiesProfile?.naturalWidth;
  gl.activeTexture(gl.TEXTURE4);
  if (distant && !pass.ridge) {
    pass.ridge = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,pass.ridge);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,siteRockiesProfile);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  }
  gl.bindTexture(gl.TEXTURE_2D,pass.ridge ?? null);
  gl.uniform1i(u.rockies,4);
  gl.uniform4f(u.ridgeWeather,distant ? weather.daylight**1.35*Math.exp(-weather.haze*5.2) : 0,
    distant ? (terrain+target[1]-1055)*.001 : 0,gpu.mesh.siteSnow ? .76 : .54,.69);
  gl.activeTexture(gl.TEXTURE0);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.bindBuffer(gl.ARRAY_BUFFER,pass.buffer);
  gl.enableVertexAttribArray(pass.position);
  gl.vertexAttribPointer(pass.position,2,gl.FLOAT,false,0,0);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.disableVertexAttribArray(pass.position);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
}

function drawWebPrecipitation(gl,gpu,{back,right,up,target,half,aspect,perspective,far,near,depth},seconds,pixels) {
  const snow = gpu.mesh.siteLighting.weather.precipitation === 'snow';
  if (gpu.weatherDrops === undefined)
    gpu.weatherDrops = webWeatherProgram(gl,`
      attribute vec4 aPosition;
      uniform vec3 right,up,back,projection;
      uniform vec4 scale;
      varying float opacity;
      void main() {
        float d = -dot(aPosition.xyz,back);
        vec2 screen = vec2(dot(aPosition.xyz,right),dot(aPosition.xyz,up))*scale.xy;
        gl_Position = projection.x>.5 ? vec4(screen,d*projection.y-projection.z,d) : vec4(screen,d/scale.z,1.);
        opacity = aPosition.w;
        gl_PointSize = scale.w*(projection.x>.5 ? clamp(11./max(.6,d),.85,2.8) : 1.6);
      }`,`
      precision mediump float;
      uniform vec4 tint;
      varying float opacity;
      void main() {
        float edge = tint.a>.5 ? 1.-smoothstep(.15,.5,length(gl_PointCoord-.5)) : 1.;
        gl_FragColor = vec4(tint.rgb,opacity*edge);
      }`,['right','up','back','projection','scale','tint']);
  const pass = gpu.weatherDrops;
  if (!pass) return;
  const u = pass.uniforms, day = gpu.mesh.siteLighting.weather.daylight, data = [];
  const push = (p,a) => data.push(p[0]-target[0],p[1]-target[1],p[2]-target[2],a);
  siteWeatherDrops(gpu.mesh,target,half,aspect,perspective,seconds,(head,tail,weight)=>{
    const opacity = (snow ? .65 : .52)*(.38+day*.62)*(.56+.44*weight);
    push(head,opacity);
    if (tail) push(tail,opacity*.17);
  });
  gl.useProgram(pass.program);
  gl.uniform3fv(u.right,right);
  gl.uniform3fv(u.up,up);
  gl.uniform3fv(u.back,back);
  gl.uniform3f(u.projection,Number(Boolean(perspective)),(far+near)/(far-near),2*far*near/(far-near));
  gl.uniform4f(u.scale,1/(half*aspect),1/half,depth,pixels);
  gl.uniform4f(u.tint,.66+day*.27,.75+day*.19,.90+day*.08,Number(snow));
  gl.bindBuffer(gl.ARRAY_BUFFER,pass.buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STREAM_DRAW);
  gl.enableVertexAttribArray(pass.position);
  gl.vertexAttribPointer(pass.position,4,gl.FLOAT,false,0,0);
  gl.drawArrays(snow ? gl.POINTS : gl.LINES,0,data.length/4);
  gl.disableVertexAttribArray(pass.position);
}
