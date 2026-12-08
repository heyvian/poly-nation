shader_type spatial;
render_mode unshaded, cull_back, depth_draw_never;

uniform float opacity : hint_range(0.0, 1.0) = 0.22;

void fragment() {
	ALBEDO = mix(vec3(0.42, 0.49, 0.47), COLOR.rgb, 0.29);
	ALPHA = opacity * COLOR.a;
}
