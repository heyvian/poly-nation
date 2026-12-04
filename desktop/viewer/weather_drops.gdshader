shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, world_vertex_coords;

uniform vec3 centre;
uniform vec3 cover_origin;
uniform float cover_span = 1.;
uniform sampler2D roof_height : filter_nearest, repeat_disable;
uniform float wind = 1.05;
uniform float daylight = 1.;
uniform bool snow = false;
uniform bool has_cover = false;
global uniform float studio_seconds;
varying float opacity;

void vertex() {
	vec3 seed = INSTANCE_CUSTOM.xyz;
	float weight = INSTANCE_CUSTOM.w;
	float fall = snow ? .85+weight*1.3 : 9.+weight*6.;
	float drift = wind*(snow ? 1.8 : 2.8);
	vec3 p = centre+mod(seed*vec3(64.,52.,64.) + studio_seconds*vec3(drift,-fall,drift*.44),
		vec3(64.,52.,64.))-vec3(32.,20.,32.);
	float distance_to_camera = length(CAMERA_POSITION_WORLD-p);
	opacity = smoothstep(.40,2.5,distance_to_camera)*(1.-smoothstep(24.,45.,distance_to_camera));
	if (has_cover) {
		vec2 uv = (p.xz-cover_origin.xz)/cover_span+.5;
		if (all(greaterThanEqual(uv,vec2(0.))) && all(lessThan(uv,vec2(1.)))) {
			vec2 encoded = floor(texture(roof_height,uv).rg*255.+.5);
			float code = dot(encoded,vec2(256.,1.));
			float top = cover_origin.y+(code-1.)/192.-128.;
			if (code>0. && p.y<top+.04) { opacity = 0.; }
		}
	}
	vec3 camera_up = INV_VIEW_MATRIX[1].xyz;
	vec3 camera_right = INV_VIEW_MATRIX[0].xyz;
	vec3 travel = normalize(vec3(-drift,fall,-drift*.44));
	vec3 resolved = snow ? camera_up : travel;
	float thickness = snow ? .063+.044*weight : .023+.002*distance_to_camera;
	float length = snow ? thickness : .30+.33*weight;
	VERTEX = p + camera_right*VERTEX.x*thickness + resolved*VERTEX.y*length;
	opacity *= (.43+.57*daylight)*(.55+.45*weight);
}

void fragment() {
	vec2 uv = UV-.5;
	float feather = snow ? 1.-smoothstep(.16,.5,length(uv)) : 1.-smoothstep(.11,.50,abs(uv.x));
	ALBEDO = mix(vec3(.53,.66,.87),vec3(.93,.97,1.),daylight);
	ALPHA = feather*opacity*(snow ? .82 : .47);
}
