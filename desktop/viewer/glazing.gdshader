shader_type spatial;
render_mode cull_disabled, depth_prepass_alpha, diffuse_burley, specular_schlick_ggx;

uniform float frosted = 0.0;

void fragment() {
	// Railings, roof glazing and cassette windows retain their tint and authored
	// opacity. Looking along a pane brings up the reflected highlights; looking
	// through it gives a clearer view into the fitted rooms.
	float edge = pow(1.0 - clamp(abs(dot(NORMAL, VIEW)), 0.0, 1.0), 4.0);
	vec3 tint = mix(vec3(0.48, 0.65, 0.68), COLOR.rgb, 0.58);
	ALBEDO = mix(tint, tint * vec3(0.80, 0.91, 0.97), edge);
	ROUGHNESS = mix(0.095, 0.33, frosted);
	SPECULAR = 0.58;
	ALPHA = clamp(COLOR.a * mix(0.42, 0.77, frosted) + edge * 0.23, 0.055, 0.91);
}
