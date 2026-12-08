shader_type spatial;
render_mode unshaded, cull_back, depth_draw_never;

void fragment() {
	ALBEDO = mix(vec3(0.42, 0.49, 0.47), COLOR.rgb, 0.29);
	ALPHA = 0.22 * COLOR.a;
}
