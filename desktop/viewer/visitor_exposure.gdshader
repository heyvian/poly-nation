shader_type spatial;
render_mode blend_mix, depth_draw_always, cull_back, shadows_disabled, world_vertex_coords;

uniform bool depth_only = false;
uniform sampler2D positions : filter_nearest, repeat_disable;
uniform sampler2D normals : filter_nearest, repeat_disable;
uniform sampler2D atlas : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform int row_width = 1024;
uniform int rows_per_pose = 1;
uniform int pose_count = 1;

varying float shutter_coverage;
varying float material_region;
varying float rest_height;
varying vec3 clothing_tint;

vec3 decode_normal(vec2 packed) {
	vec2 yz = packed * 2.0 - 1.0;
	float x = 1.0 - abs(yz.x) - abs(yz.y);
	if (x < 0.0) {
		yz = (1.0 - abs(yz.yx)) * sign(yz + 0.00001);
	}
	return normalize(vec3(x, yz));
}

void vertex() {
	float phase = INSTANCE_CUSTOM.w;
	float frame = clamp(phase, 0.0, float(pose_count - 1));
	int row = (VERTEX_ID / row_width) + int(frame) * rows_per_pose;
	ivec2 current = ivec2(VERTEX_ID % row_width, row);
	ivec2 next = current + ivec2(0, frame < float(pose_count - 1) ? rows_per_pose : 0);
	vec3 point = mix(texelFetch(positions, current, 0).xyz, texelFetch(positions, next, 0).xyz, fract(frame));
	vec3 normal = mix(decode_normal(texelFetch(normals, current, 0).rg),
		decode_normal(texelFetch(normals, next, 0).rg), fract(frame));
	if (phase >= 50.0 && UV2.x > 2.5) {
		// The lower half of the blonde passenger's hair responds to her chair's wind.
		float lock = clamp((1.57 - UV2.y) * 2.6, 0.0, 1.0);
		float wind = phase - 50.0;
		point.x -= wind * lock * lock * 0.29;
		point.y += wind * lock * lock * 0.085;
		point.z += sin(UV2.y * 35.0 + wind * 9.0) * wind * lock * 0.022;
	}
	vec3 offset = (MODEL_MATRIX * vec4(point, 0.0)).xyz;
	vec3 root = MODEL_MATRIX[3].xyz;
	vec3 motion = INSTANCE_CUSTOM.xyz;
	float close = 1.0 - smoothstep(2.0, 7.0, distance(root, CAMERA_POSITION_WORLD));
	float travel = length(motion);
	float tail = 0.0;
	if (travel > 0.001) {
		vec3 direction = motion / travel;
		float middle = phase < 34.0 || phase >= 46.0 && phase < 50.0 ? 0.85 : 0.42;
		vec3 centre = MODEL_MATRIX[1].xyz * middle;
		tail = 1.0 - smoothstep(-0.29, 0.16, dot(offset - centre, direction));
		offset -= motion * tail * mix(0.88, 0.38, close);
	}
	VERTEX = root + offset;
	NORMAL = normalize(MODEL_NORMAL_MATRIX * normal);
	shutter_coverage = mix(0.57, 0.65, close) * (1.0 - 0.79 * tail * tail * smoothstep(0.03, 0.29, travel));
	material_region = UV2.x;
	rest_height = UV2.y;
	clothing_tint = COLOR.rgb;
}

vec3 knit_stripe(float height) {
	float stripe = mod(floor(height * 13.5), 6.0);
	if (stripe < 1.0) { return vec3(0.032, 0.105, 0.166); }
	if (stripe < 2.0) { return vec3(0.46, 0.084, 0.135); }
	if (stripe < 3.0) { return vec3(0.745, 0.415, 0.094); }
	if (stripe < 4.0) { return vec3(0.063, 0.158, 0.118); }
	if (stripe < 5.0) { return vec3(0.357, 0.182, 0.358); }
	return vec3(0.745, 0.565, 0.337);
}

void fragment() {
	vec4 swatch = texture(atlas, UV);
	float edge = smoothstep(0.0, 0.28, abs(dot(normalize(NORMAL), VIEW)));
	float coverage = shutter_coverage * smoothstep(0.08, 0.76, swatch.a) * mix(0.68, 1.0, edge);
	if (coverage < 0.025) {
		discard;
	}
	ALPHA = depth_only ? 0.0 : coverage;
	ALBEDO = swatch.rgb;
	if (material_region > 0.5 && material_region < 1.5) {
		float top = smoothstep(0.85, 1.06, rest_height);
		float value = dot(swatch.rgb, vec3(0.2126, 0.7152, 0.0722));
		vec3 dye = clothing_tint * (0.10 + 0.45 * value);
		ALBEDO = mix(ALBEDO * 0.81, mix(ALBEDO, dye, 0.76), top);
	} else if (material_region > 1.5 && material_region < 2.5) {
		ALBEDO = knit_stripe(rest_height) * mix(0.64, 1.0, swatch.r);
	}
	ROUGHNESS = 0.85;
	SPECULAR = 0.28;
}
