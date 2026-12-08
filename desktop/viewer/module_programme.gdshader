shader_type spatial;
render_mode unshaded, fog_disabled, cull_disabled;

uniform vec4 programme_colour : source_color = vec4(1.0);

void fragment() {
	vec3 normal = normalize(NORMAL);
	vec3 world_normal = normalize(mat3(INV_VIEW_MATRIX) * normal);
	float form = 0.68 + 0.24 * max(world_normal.y, 0.0)
		+ 0.12 * max(dot(world_normal, normalize(vec3(-0.8, 0.1, 0.6))), 0.0);
	float detail = dot(COLOR.rgb, vec3(0.2126, 0.7152, 0.0722));
	float rim = pow(1.0 - abs(dot(normal, normalize(VIEW))), 3.0);
	vec3 ink = programme_colour.rgb;
	vec3 hue = ink / max(max(ink.r, max(ink.g, ink.b)), 0.001);
	ALBEDO = ink * (form + 0.11 * detail);
	EMISSION = ink * 0.16 + hue * (0.68 * rim);
}
