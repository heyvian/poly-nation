shader_type spatial;
render_mode cull_disabled, depth_prepass_alpha, diffuse_burley, specular_schlick_ggx;

uniform float frosted = 0.0;
uniform bool private_window = false;
uniform bool luminaire = false;
uniform bool filter_water = false;
global uniform float studio_seconds;
instance uniform vec4 room_light : source_color = vec4(0.0);
varying vec2 pool_point;

void vertex() {
	pool_point = (MODEL_MATRIX*vec4(VERTEX,1.0)).xz;
}

void fragment() {
	// Railings, roof glazing and module windows retain their tint and authored
	// opacity. Looking along a pane brings up the reflected highlights; looking
	// through it gives a clearer view into the fitted rooms.
	float edge = pow(1.0 - clamp(abs(dot(NORMAL, VIEW)), 0.0, 1.0), 4.0);
	vec3 tint = mix(vec3(0.79, 0.88, 0.90), COLOR.rgb, mix(0.17, 0.58, frosted));
	ALBEDO = mix(tint, tint * vec3(0.80, 0.91, 0.97), edge);
	ROUGHNESS = mix(0.048, 0.33, frosted);
	SPECULAR = 0.52;
	ALPHA = mix(0.014 + COLOR.a * 0.038 + edge * 0.27, clamp(COLOR.a * 0.77 + edge * 0.23, 0.05, 0.91), frosted);
	if (private_window) {
		ALPHA = 1.0;
	}
	if (luminaire) {
		ALBEDO = mix(COLOR.rgb * 0.75, room_light.rgb, room_light.a * 0.8);
		ALPHA = 0.98;
		ROUGHNESS = 0.57;
		EMISSION = room_light.rgb * room_light.a * 0.75;
	} else {
		ALPHA = max(ALPHA, room_light.a * (0.46 - 0.20 * edge));
		EMISSION = room_light.rgb * room_light.a * (1.15 - 0.48 * edge);
	}
	if (filter_water) {
		float crossing = pool_point.x*5.1 + pool_point.y*8.3 - studio_seconds*3.1;
		float cross_wave = pool_point.y*11.7 - pool_point.x*4.7 - studio_seconds*2.3;
		vec3 wave = vec3(cos(crossing)*.044,0.,cos(cross_wave)*.036);
		NORMAL = normalize(NORMAL + (VIEW_MATRIX*vec4(wave,0.)).xyz);
		ALBEDO = COLOR.rgb * (.94+.044*sin(crossing)+.027*sin(cross_wave));
		ROUGHNESS = .18;
		SPECULAR = .50;
		ALPHA = mix(COLOR.a,.88,edge);
	}
}
