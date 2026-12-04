shader_type spatial;
render_mode cull_disabled, depth_prepass_alpha, diffuse_burley, specular_schlick_ggx;

uniform float frosted = 0.0;
uniform bool private_window = false;
uniform bool luminaire = false;
instance uniform vec4 room_light : source_color = vec4(0.0);

void fragment() {
	// Railings, roof glazing and cassette windows retain their tint and authored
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
}
