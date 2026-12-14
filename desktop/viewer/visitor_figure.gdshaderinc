#ifdef SOLID_RIDER
render_mode cull_back, shadows_disabled, world_vertex_coords;
#else
render_mode blend_mix, depth_draw_always, cull_back, shadows_disabled, world_vertex_coords;
#endif

uniform bool depth_only = false;
uniform bool authored_companion = false;
uniform bool dark_swing_hair = false;
uniform vec3 seatmate_pose = vec3(8.0, 8.0, 0.0);
global uniform float studio_seconds;
global uniform float studio_winter_clothing;
uniform float rest_top = 1.7;
uniform sampler2D positions : filter_nearest, repeat_disable;
uniform sampler2D normals : filter_nearest, repeat_disable;
uniform sampler2D capture_positions : filter_nearest, repeat_disable;
uniform sampler2D capture_normals : filter_nearest, repeat_disable;
uniform int capture_frames = 0;
uniform sampler2D atlas : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform int row_width = 1024;
uniform int rows_per_pose = 1;
uniform int pose_count = 1;
#include "res://visitor_trail.gdshaderinc"

#ifndef SOLID_RIDER
varying float shutter_coverage;
varying float blur_softness;
varying float texture_blur;
#endif
varying float material_region;
// The baked hair region stores freedom to move here, from roots (0) to tips (1).
varying float rest_height;
varying vec3 clothing_tint;
varying flat int palette_code;
varying flat int street_clothes;
varying flat int winter_outfit;
varying flat int comparison_outfit;
#ifndef SOLID_RIDER
varying flat float companion_detail;
#endif
varying vec3 neutral_position;

const vec3 HAIR_PIGMENT[8] = vec3[8](
	vec3(0.017, 0.013, 0.012), vec3(0.046, 0.027, 0.019), vec3(0.112, 0.055, 0.031),
	vec3(0.180, 0.078, 0.040), vec3(0.316, 0.219, 0.117), vec3(0.253, 0.237, 0.218),
	vec3(0.53, 0.51, 0.48), vec3(0.39, 0.41, 0.43));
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

ivec2 visit_texel(int vertex, int frame) {
	return ivec2(vertex % row_width, vertex / row_width + frame * rows_per_pose);
}

void vertex() {
	float phase = INSTANCE_CUSTOM.w;
	uint season = CAMERA_VISIBLE_LAYERS & 786432u;
	bool court_play = !authored_companion && phase >= 131072.0;
	if (court_play) {
		phase = 256.0 + (season == 524288u ? 36.0 : phase - 131072.0);
	}
	// The seated knit rider blends two samples while the instance retains its motion trail.
	bool seatmate_take = authored_companion && dark_swing_hair && phase >= 192.0 && phase <= 193.25;
	float seatmate_wind = seatmate_take ? phase - 192.0 : 0.0;
	if (seatmate_take) { phase = 50.0; }
	bool captured = phase <= -512.0 && capture_frames > 1;
	// Keep in sync with the capture pose encoding in captured_walk.gd.
	float capture_sample = captured ? -512.0 - phase : 0.0;
	float capture_style = floor(capture_sample / 49152.0);
	float capture_hand = mod(floor(capture_sample / 16384.0),3.0);
	capture_sample = mod(capture_sample,16384.0);
	float captured_frame = min(mod(capture_sample,256.0),float(capture_frames - 1));
	float capture_blend = floor(capture_sample / 256.0) / 32.0;
	if (captured) { phase = 0.0; }
	float pace = 1.0;
	float torso_turn = 0.0;
	if (phase >= 4096.0) {
		float sample_phase = phase - 4096.0;
		torso_turn = (floor(sample_phase / 2048.0) - 16.0) / 64.0;
		sample_phase = mod(sample_phase, 2048.0);
		pace = 0.82 + 0.01 * floor(sample_phase / 32.0);
		phase = mod(sample_phase, 32.0);
	}
	bool cane = phase >= 2048.0;
	if (cane) { phase -= 2048.0; }
	if (phase >= 1024.0) {
		pace = 1.14;
		phase -= 1024.0;
	} else if (phase >= 512.0) {
		pace = 0.87;
		phase -= 512.0;
	}
	bool presentation_actor = !authored_companion && phase >= 256.0;
	if (presentation_actor) { phase -= 256.0; }
	street_clothes = !authored_companion && (phase >= 80.0 || capture_style > 0.0) ? 1 : 0;
	if (!captured && street_clothes == 1) { phase -= 128.0; }
	float holding = phase < -22.0 ? 1.0 : (phase < 0.0 ? -1.0 : 0.0);
	if (captured && capture_hand > 0.0) {
		holding = capture_hand == 1.0 ? -1.0 : 1.0;
	} else if (holding != 0.0) {
		phase = -phase - (holding < 0.0 ? 1.0 : 24.0);
	}
	bool on_swing = authored_companion && phase >= 50.0;
	bool walking = phase <= 20.0 && pose_count > 21;
	float seat_sample = max(0.0, phase - 50.0);
	float swing_sample = seatmate_take ? seatmate_pose.x / 8.0 : floor(seat_sample) / 120.0;
	float frame = on_swing ? mix(22.0, float(pose_count - 1), swing_sample)
		: clamp(phase, 0.0, float(pose_count - 1));
	if (cane) { frame = float(pose_count - 22) + phase; }
	float active_frame = captured ? captured_frame : frame;
	int frames = captured ? capture_frames : pose_count;
	ivec2 current = visit_texel(VERTEX_ID, int(active_frame));
	ivec2 next = current + ivec2(0, active_frame < float(frames - 1) ? rows_per_pose : 0);
	vec4 from_position = captured ? texelFetch(capture_positions, current, 0) : texelFetch(positions, current, 0);
	vec4 to_position = captured ? texelFetch(capture_positions, next, 0) : texelFetch(positions, next, 0);
	vec4 animated_vertex = mix(from_position,to_position,fract(active_frame));
	vec3 point = animated_vertex.xyz;
	vec2 from_normal = captured ? texelFetch(capture_normals, current, 0).rg : texelFetch(normals, current, 0).rg;
	vec2 to_normal = captured ? texelFetch(capture_normals, next, 0).rg : texelFetch(normals, next, 0).rg;
	vec3 normal = mix(decode_normal(from_normal),decode_normal(to_normal),fract(active_frame));
	if (seatmate_take && seatmate_pose.z > 0.0) {
		float next_frame = mix(22.0, float(frames - 1), seatmate_pose.y / 8.0);
		ivec2 blend_from = visit_texel(VERTEX_ID, int(next_frame));
		ivec2 blend_to = visit_texel(VERTEX_ID, min(int(next_frame) + 1, frames - 1));
		vec3 pose_point = mix(texelFetch(positions, blend_from, 0).xyz,
			texelFetch(positions, blend_to, 0).xyz, fract(next_frame));
		vec3 pose_normal = mix(decode_normal(texelFetch(normals, blend_from, 0).rg),
			decode_normal(texelFetch(normals, blend_to, 0).rg), fract(next_frame));
		point = mix(point, pose_point, seatmate_pose.z);
		normal = mix(normal, pose_normal, seatmate_pose.z);
	}
	if (on_swing && UV2.x > 2.5) {
		float lock = UV2.y;
		float wind = (seatmate_take ? seatmate_wind : fract(seat_sample) / 0.48) * lock * lock;
		float ripple = sin(UV2.y * 30.0 + studio_seconds * 9.0 + point.z * 10.0);
		float side = sign(point.z + 0.00001);
		point.y += wind * (0.16 + 0.047 * ripple);
		point.z += wind * (side * 0.104 + 0.054 * ripple);
		point.x -= wind * (dark_swing_hair ? 0.25 : 0.32);
		// Seat top is about 0.48 m above the cushion. Keep hair in
		// front of the shell until a strand clears the top or a side.
		float beside = smoothstep(0.19, 0.31, abs(point.z));
		float above = smoothstep(0.47, 0.57, point.y);
		float apron = 1.0 - max(beside, above);
		point.x = mix(point.x, max(-0.145, point.x), apron);
	}

	vec3 root = MODEL_MATRIX[3].xyz;
#ifndef SOLID_RIDER
	float near_companion = authored_companion ? 1.0 - smoothstep(5.0, 12.0, distance(root, CAMERA_POSITION_WORLD)) : 0.0;
	companion_detail = near_companion;
	vec3 motion = INSTANCE_CUSTOM.xyz * mix(1.0, 0.30, near_companion);
	float speed = length(motion);
#endif
	if (walking) {
		// Blend the walk toward the planted idle pose as the visitor slows.
		float stride = captured ? capture_blend : smoothstep(0.013, 0.068, length(INSTANCE_CUSTOM.xyz));
		if (court_play) {
			stride = 1.0;
			pace = 1.16;
		}
		ivec2 rest = visit_texel(VERTEX_ID, cane ? pose_count - 1 : (authored_companion ? 21 : 37));
		vec3 neutral = texelFetch(positions, rest, 0).xyz;
		point.x = neutral.x + (point.x - neutral.x) * pace;
		point = mix(neutral, point, stride);
		normal = mix(decode_normal(texelFetch(normals, rest, 0).rg), normal, stride);
		if (torso_turn != 0.0) {
			float spine = stride * torso_turn * smoothstep(0.86, 1.43, neutral.y);
			mat2 turn = mat2(vec2(cos(spine), sin(spine)), vec2(-sin(spine), cos(spine)));
			point.xz = turn * point.xz;
			normal.xz = turn * normal.xz;
		}
	}
	if (holding != 0.0 && pose_count > 43) {
		ivec2 joined = visit_texel(VERTEX_ID, holding < 0.0 ? 42 : 43);
		float hand = clamp(texelFetch(positions, visit_texel(VERTEX_ID, 0), 0).w * holding, 0.0, 1.0);
		point = mix(point, texelFetch(positions, joined, 0).xyz, hand);
		point.x += hand * 0.033 * sin(studio_seconds * 2.2);
		point.y += hand * 0.012 * sin(studio_seconds * 2.2 + 0.5);
		normal = mix(normal, decode_normal(texelFetch(normals, joined, 0).rg), hand);
	}
	// The two season cameras choose different clothes on the same instance.
	bool winter_clothes = !authored_companion && (season == 524288u || (season != 262144u && studio_winter_clothing > 0.5));
	winter_outfit = int(winter_clothes);
	comparison_outfit = int(season == 262144u || season == 524288u);
	neutral_position = (street_clothes == 1 || winter_clothes || comparison_outfit == 1) ? texelFetch(positions, visit_texel(VERTEX_ID, 37), 0).xyz : vec3(0.0);
	if (winter_clothes && UV2.x > 0.5 && UV2.x < 1.5) {
		float height = neutral_position.y / rest_top;
		float bulk = smoothstep(0.48,0.60,height) * (1.0-smoothstep(0.79,0.86,height));
		point += normal * bulk * (comparison_outfit == 1 ? 0.046 : 0.021);
	}
	if (court_play && winter_clothes) { point.y += 0.027 / length(MODEL_MATRIX[1].xyz); }
	vec3 offset = (MODEL_MATRIX * vec4(point, 0.0)).xyz;
#ifndef SOLID_RIDER
	bool standing = walking || phase >= 36.0 && phase < 38.0 || phase >= 40.0 && phase < 44.0 || phase >= 45.0 && !on_swing;
	float middle = standing ? 0.85 : 0.42;
	float along = dot(offset - MODEL_MATRIX[1].xyz * middle, motion / max(speed, 0.001));
	float tail;
	float amount;
	float softness;
	vec3 trail = visitor_exposure(root, CAMERA_POSITION_WORLD, along, motion, amount, softness, tail);
	offset -= trail * (walking ? smoothstep(0.055, 0.46, point.y) : 1.0);
	// Keep the close ride companions readable at the default fade, with the
	// same full range on the opacity slider and the shared exposure at a distance.
	float companion_opacity = 1.0 - pow(1.0 - visitor_opacity, 4.3);
	float detail_opacity = presentation_actor ? 1.0 : near_companion;
	shutter_coverage = mix(amount, amount * companion_opacity / max(0.001, visitor_opacity), detail_opacity);
	blur_softness = softness;
	texture_blur = 2.5 * tail * blur_softness;
#endif
	VERTEX = root + offset;
	NORMAL = normalize(MODEL_NORMAL_MATRIX * normal);
	material_region = UV2.x;
	rest_height = UV2.y;
	clothing_tint = COLOR.rgb;
	palette_code = int(round(COLOR.a * 255.0));
}

vec3 knit_stripe(float height) {
	// Use the authored rider height to size each colour band in metres.
	float stripe = mod(floor((height / rest_top * 1.753) / 0.0508), 6.0);
	if (stripe < 1.0) { return vec3(0.032, 0.105, 0.166); }
	if (stripe < 2.0) { return vec3(0.46, 0.084, 0.135); }
	if (stripe < 3.0) { return vec3(0.745, 0.415, 0.094); }
	if (stripe < 4.0) { return vec3(0.063, 0.158, 0.118); }
	if (stripe < 5.0) { return vec3(0.357, 0.182, 0.358); }
	return vec3(0.745, 0.565, 0.337);
}

void fragment() {
	#ifdef SOLID_RIDER
	vec4 swatch = texture(atlas, UV);
#else
	vec4 swatch = texture(atlas, UV, texture_blur);
#endif
	if (material_region > 2.5) {
		float scalp_coverage = 1.0 - smoothstep(0.0, 0.20, rest_height);
		swatch.a = max(swatch.a, scalp_coverage);
	}
	int tile = int(UV.x * 3.0) + 3 * int((1.0 - UV.y) * 3.0);
	bool face_detail = authored_companion && (tile == 4 || tile == 6);
	bool dark_face_hair = dark_swing_hair && face_detail;
#ifdef SOLID_RIDER
	// Alpha cutouts preserve the hair cards and lashes in the opaque depth buffer.
	if (swatch.a < (face_detail ? 0.29 : 0.47)) {
		discard;
	}
#else
	if (depth_only && face_detail) {
		// Fine lashes and brows blend onto the skin already drawn beneath them.
		discard;
	}
	float silhouette = smoothstep(0.08, 0.76, swatch.a);
	float coverage = visitor_silhouette(shutter_coverage, blur_softness, NORMAL, VIEW) * silhouette;
	if (dark_face_hair) {
		// Resolve close facial detail at the companion's opacity before motion softening.
		coverage = mix(coverage, silhouette * (1.0 - pow(1.0 - visitor_opacity, 4.3)), companion_detail);
	}
	if (coverage < 0.002) {
		discard;
	}
	ALPHA = depth_only ? 0.0 : coverage;
#endif
	ALBEDO = swatch.rgb;
	if (dark_face_hair) {
		// Keep the brows and fine lashes dark under the cyan sky reflections.
		ALBEDO = vec3(0.0);
		RADIANCE = vec4(0.0, 0.0, 0.0, 1.0);
		IRRADIANCE = vec4(0.0, 0.0, 0.0, 1.0);
		EMISSION = vec3(0.0);
	} else if (!authored_companion) {
		bool winter_clothes = winter_outfit == 1;
		float value = dot(swatch.rgb, vec3(0.2126, 0.7152, 0.0722));
		float height = neutral_position.y / rest_top;
		vec3 coat = mix(vec3(0.035,0.051,0.070),clothing_tint * 0.70,0.46);
		if (comparison_outfit == 1) {
			coat = mix(vec3(0.036,0.083,0.16),vec3(0.32,0.060,0.035),float((palette_code >> 3) & 1));
		}
		float seam = smoothstep(0.040,0.083,abs(fract(neutral_position.y * 18.0) - 0.5));
		coat *= 0.77 + 0.30 * seam;
		if (tile == 0) {
			float skin = float(palette_code & 7) / 7.0;
			ALBEDO *= mix(vec3(0.72, 0.63, 0.60), vec3(1.17, 1.14, 1.10), skin);
			if (street_clothes == 1 && (palette_code & 1) == 0) {
				float collar = (1.0 - smoothstep(0.011, 0.017, abs(neutral_position.y - 1.46)))
					* (1.0 - smoothstep(0.075, 0.095, abs(neutral_position.z)));
				float stud = (1.0 - smoothstep(0.008, 0.015, abs(neutral_position.z))) * smoothstep(0.045, 0.08, neutral_position.x);
				ALBEDO = mix(ALBEDO, mix(vec3(0.024, 0.020, 0.022), vec3(0.29, 0.29, 0.27), stud), collar);
			}
			if (winter_clothes) {
				float sleeve = smoothstep(0.16,0.22,abs(neutral_position.z))
					* smoothstep(0.51,0.55,height) * (1.0-smoothstep(0.84,0.88,height));
				float scarf = (1.0-smoothstep(0.011,0.024,abs(neutral_position.y-rest_top*0.855)))
					* (1.0-smoothstep(0.056,0.084,abs(neutral_position.z)));
				ALBEDO = mix(ALBEDO,coat,sleeve);
				ALBEDO = mix(ALBEDO,comparison_outfit == 1 ? vec3(.66,.43,.18) : .42*clothing_tint,
					scarf*float((palette_code & 3) != 0));
			}
		} else if (tile == 4 || tile == 5) {
			int hair = (palette_code >> 3) & 7;
			ALBEDO = mix(swatch.rgb, HAIR_PIGMENT[hair] * (0.68 + 1.9 * sqrt(value)), 0.88);
		} else if (tile == 1) {
			int trousers = (palette_code >> 6) & 3;
			float top = smoothstep(0.48, 0.60, rest_height / rest_top);
			vec3 shirt = mix(swatch.rgb, clothing_tint * (0.23 + 0.63 * value), 0.76);
			vec3 pants = mix(swatch.rgb, TROUSER_DYE[trousers] * (0.42 + 1.46 * value), 0.62);
			if (street_clothes == 1) {
				vec2 plaid = abs(fract(neutral_position.yz * vec2(19.0, 18.0)) - 0.5);
				shirt *= 0.66 + 0.38 * smoothstep(0.15, 0.20, plaid.x) * smoothstep(0.16, 0.22, plaid.y);
				float belt = 1.0 - smoothstep(0.016, 0.024, abs(neutral_position.y - rest_top * 0.55));
				float buckle = belt * (1.0 - smoothstep(0.025, 0.039, abs(neutral_position.z))) * smoothstep(0.04, 0.10, neutral_position.x);
				pants = mix(mix(pants, vec3(0.024, 0.018, 0.019), belt), vec3(0.35, 0.33, 0.30), buckle);
			}
			if (winter_clothes) {
				float zip = (1.0-smoothstep(0.004,0.010,abs(neutral_position.z))) * smoothstep(0.04,0.11,neutral_position.x);
				shirt = mix(coat,vec3(0.015,0.021,0.026),zip * 0.68);
				top = smoothstep(0.49,0.53,height);
			} else if (comparison_outfit == 1) {
				shirt = mix(shirt,clothing_tint,.36);
				if ((palette_code & 3) != 0) {
					float calf = smoothstep(.075,.12,height)*(1.0-smoothstep(.265,.30,height));
					pants = mix(pants,mix(vec3(.24,.122,.085),vec3(.61,.40,.27),float(palette_code & 7)/7.0),calf);
				}
			}
			ALBEDO = mix(pants, shirt, top);
		}
		if (winter_clothes && comparison_outfit == 1 && (tile == 0 || tile == 4 || tile == 5)) {
			float hat = smoothstep(.934,.961,height);
			float band = smoothstep(.927,.939,height)*(1.0-smoothstep(.955,.969,height));
			vec3 wool = mix(coat*1.7,vec3(.66,.43,.18),float((palette_code & 4) != 0));
			ALBEDO = mix(ALBEDO,wool*(.81+.19*seam),max(hat,band));
		}
	} else if (material_region > 1.5 && material_region < 2.5) {
		ALBEDO = knit_stripe(rest_height) * mix(0.64, 1.0, swatch.r);
	} else if (dark_swing_hair && tile == 0) {
		ALBEDO = mix(ALBEDO, vec3(0.012, 0.007, 0.007), clamp(-material_region, 0.0, 1.0));
	}
	bool knit_hair = dark_swing_hair && material_region > 2.5;
	ROUGHNESS = knit_hair ? 0.93 : 0.85;
	SPECULAR = dark_face_hair ? 0.0 : (knit_hair ? 0.17 : 0.28);
}
