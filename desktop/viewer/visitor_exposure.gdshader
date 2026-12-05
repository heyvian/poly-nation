shader_type spatial;
render_mode blend_mix, depth_draw_always, cull_back, shadows_disabled, world_vertex_coords;

uniform bool depth_only = false;
uniform bool generated_appearance = false;
uniform float rest_top = 1.7;
uniform sampler2D positions : filter_nearest, repeat_disable;
uniform sampler2D normals : filter_nearest, repeat_disable;
uniform sampler2D atlas : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform int row_width = 1024;
uniform int rows_per_pose = 1;
uniform int pose_count = 1;
global uniform float visitor_blur_intensity;
global uniform float visitor_trail_length;
global uniform float visitor_opacity;

varying float shutter_coverage;
varying float blur_softness;
varying float texture_blur;
varying float material_region;
varying float rest_height;
varying vec3 clothing_tint;
varying flat int palette_code;

const vec3 HAIR_PIGMENT[6] = vec3[6](
	vec3(0.017, 0.013, 0.012), vec3(0.046, 0.027, 0.019), vec3(0.112, 0.055, 0.031),
	vec3(0.180, 0.078, 0.040), vec3(0.316, 0.219, 0.117), vec3(0.253, 0.237, 0.218));
const vec3 TROUSER_DYE[4] = vec3[4](
	vec3(0.092, 0.125, 0.177), vec3(0.085, 0.085, 0.083),
	vec3(0.203, 0.169, 0.116), vec3(0.125, 0.143, 0.151));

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
	float speed_sample = length(motion);
	float travel = speed_sample * visitor_trail_length;
	// Fade the deformation in smoothly at the bottom of the intensity range.
	float blur = smoothstep(0.0, 0.40, visitor_blur_intensity);
	float tail = 0.0;
	if (travel > 0.001 && blur > 0.0) {
		vec3 direction = motion / speed_sample;
		float middle = phase < 34.0 || phase >= 46.0 && phase < 50.0 ? 0.85 : 0.42;
		vec3 centre = MODEL_MATRIX[1].xyz * middle;
		tail = 1.0 - smoothstep(-0.29, 0.16, dot(offset - centre, direction));
		offset -= direction * travel * blur * tail * mix(0.78, 0.23, close);
	}
	VERTEX = root + offset;
	NORMAL = normalize(MODEL_NORMAL_MATRIX * normal);
	// The leading edge holds the selected opacity. A stronger exposure makes
	// the elongation more visible while the far end of the trail stays soft.
	float fade = blur * smoothstep(0.015, 0.27, travel);
	shutter_coverage = visitor_opacity * (1.0 - mix(0.98, 0.68, visitor_blur_intensity) * tail * tail * fade);
	blur_softness = fade * visitor_blur_intensity;
	texture_blur = 2.5 * tail * fade;
	material_region = UV2.x;
	rest_height = UV2.y;
	clothing_tint = COLOR.rgb;
	palette_code = int(round(COLOR.a * 255.0));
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
	vec4 swatch = texture(atlas, UV, texture_blur);
	float edge = smoothstep(0.0, 0.28, abs(dot(normalize(NORMAL), VIEW)));
	float coverage = shutter_coverage * smoothstep(0.08, 0.76, swatch.a) * mix(1.0, mix(0.65, 1.0, edge), blur_softness);
	if (coverage < 0.002) {
		discard;
	}
	ALPHA = depth_only ? 0.0 : coverage;
	ALBEDO = swatch.rgb;
	if (generated_appearance) {
		float value = dot(swatch.rgb, vec3(0.2126, 0.7152, 0.0722));
		int tile = int(UV.x * 3.0) + 3 * int((1.0 - UV.y) * 3.0);
		if (tile == 0) {
			float skin = float(palette_code & 7) / 7.0;
			ALBEDO *= mix(vec3(0.72, 0.63, 0.60), vec3(1.17, 1.14, 1.10), skin);
		} else if (tile == 4 || tile == 5) {
			int hair = min((palette_code >> 3) & 7, 5);
			ALBEDO = mix(swatch.rgb, HAIR_PIGMENT[hair] * (0.68 + 1.9 * sqrt(value)), 0.88);
		} else if (tile == 1) {
			int trousers = (palette_code >> 6) & 3;
			float top = smoothstep(0.48, 0.60, rest_height / rest_top);
			vec3 shirt = mix(swatch.rgb, clothing_tint * (0.23 + 0.63 * value), 0.76);
			vec3 pants = mix(swatch.rgb, TROUSER_DYE[trousers] * (0.42 + 1.46 * value), 0.62);
			ALBEDO = mix(pants, shirt, top);
		}
	} else if (material_region > 1.5 && material_region < 2.5) {
		ALBEDO = knit_stripe(rest_height) * mix(0.64, 1.0, swatch.r);
	}
	ROUGHNESS = 0.85;
	SPECULAR = 0.28;
}
