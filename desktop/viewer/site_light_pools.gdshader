shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, shadows_disabled, cull_disabled;

uniform float night_strength = 0.0;
uniform bool interior = false;

void fragment() {
	// Leave the real spotlights to provide the strongest light close to the fixture.
	float distance_fade = mix(0.35, 1.0, smoothstep(22.0, 80.0, length(VERTEX)));
	ALBEDO = COLOR.rgb * 0.95;
	ALPHA = COLOR.a * (interior ? 1.0 : night_strength * distance_fade);
}
