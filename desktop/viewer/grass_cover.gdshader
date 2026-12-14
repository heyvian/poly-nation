shader_type spatial;
render_mode cull_disabled, shadows_disabled;

global uniform float studio_seconds;
varying float blade_height;
varying float variation;

void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	blade_height = clamp(VERTEX.y * 10.0, 0.0, 1.0);
	variation = fract(sin(dot(root.xz, vec2(12.43, 27.16))) * 7831.5);
	float breeze = sin(studio_seconds * 1.4 + dot(root.xz, vec2(.52, .38)));
	VERTEX.xz += vec2(.009, .005) * breeze * blade_height * blade_height;
	NORMAL = normalize(mix(NORMAL, vec3(0.0, 1.0, 0.0), .62));
}

void fragment() {
	vec3 base = mix(vec3(.105, .151, .073), vec3(.151, .195, .087), variation);
	vec3 tip = mix(vec3(.183, .233, .101), vec3(.247, .261, .126), variation);
	ALBEDO = mix(base, tip, blade_height);
	ROUGHNESS = .98;
	SPECULAR = .16;
}
