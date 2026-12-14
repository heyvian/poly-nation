shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

// Each seamless tile carries colour variation, height and roughness. The array
// gives every material a separate mip chain. The base colour comes from the project.
uniform sampler2DArray finish_maps : filter_linear_mipmap_anisotropic, repeat_enable;
uniform int family = 0;
uniform vec4 finish = vec4(2.6, 0.003, 0.85, 0.0); // Repeat in metres, relief, roughness, metalness
uniform float sheen = 0.0;
uniform bool horizontal_grain = false;
uniform bool mapped_finish = false;
uniform float lamp_output = 0.0;
uniform sampler2D water_current : filter_linear, repeat_disable;
uniform vec4 water_frame;
uniform float water_level = -9999.0;
global uniform float studio_seconds;
global uniform float studio_wind;
global uniform vec4 blimp_shadow_centre;
global uniform vec4 blimp_shadow_along;
global uniform vec3 blimp_shadow_across;
varying vec3 blimp_shadow_point;
varying vec3 surface_point;
varying vec3 surface_normal;

void vertex() {
	// The baked positions are already in site metres. Keeping the original
	// coordinates also lets paint and grain move with the lift and swing seats.
	surface_point = VERTEX;
	surface_normal = NORMAL;
	blimp_shadow_point = vec3(0.0);
	if (blimp_shadow_centre.w > 0.0) {
		vec3 offset = blimp_shadow_centre.xyz - (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
		blimp_shadow_point = vec3(dot(offset, blimp_shadow_along.xyz),
			dot(offset, blimp_shadow_across), offset.y);
	}
}

vec2 current_at(vec3 point, bool river) {
	vec2 page = vec2(dot(point.xz,water_frame.xy),dot(point.xz,vec2(-water_frame.y,water_frame.x))) + water_frame.zw;
	vec3 sample_value = texture(water_current,page/vec2(textureSize(water_current,0))).rgb;
	vec2 down = (sample_value.rg*255.0-128.0)/127.0;
	if (!river && (sample_value.b < 0.32 || abs(point.y-water_level) > 0.35)) {
		return vec2(-0.018,-0.01);
	}
	vec2 axis = normalize(water_frame.xy);
	return vec2(axis.x*down.x-axis.y*down.y,axis.y*down.x+axis.x*down.y) * (river ? 1.85 : 0.43);
}

float water_ripple(vec2 point, vec2 wave, float rate) {
	float phase = dot(point,wave);
	// Attenuate a ripple as its wavelength approaches the pixel footprint.
	return sin(phase-studio_seconds*rate) * (1.0-smoothstep(0.55,3.0,fwidth(phase)));
}

vec3 water_pattern(vec2 point, vec2 velocity) {
	// A small continuous drift follows the fitted current without stretching a tiled texture.
	vec2 warp = vec2(sin(dot(point,vec2(0.16,0.097)) + studio_seconds*0.19),
		cos(dot(point,vec2(-0.082,0.176)) - studio_seconds*0.23));
	warp += 0.48*vec2(sin(dot(point,vec2(-0.25,0.21))),cos(dot(point,vec2(0.197,0.26))));
	vec2 ripple_point = point + 1.45*warp + velocity*0.24*sin(dot(point,vec2(0.052,-0.038)) + studio_seconds*0.81);
	float wind = clamp(studio_wind,0.0,1.0);
	float swell = water_ripple(ripple_point,vec2(1.34,1.12),1.25);
	float crossing = water_ripple(ripple_point,vec2(-2.76,2.18),1.59);
	float chop = water_ripple(ripple_point,vec2(5.74,2.93),2.04);
	float detail = water_ripple(ripple_point,vec2(-9.8,7.11),2.83);
	float crossing_weight = 0.69 + 0.31*warp.x;
	float height = 0.5 + 0.18*swell + 0.13*crossing_weight*crossing + mix(0.055,0.12,wind)*chop + 0.034*detail;
	float tone = 0.5 + 0.058*swell + 0.045*crossing_weight*crossing + 0.039*chop + 0.017*detail;
	return vec3(tone,height,0.5 + 0.085*crossing + 0.06*chop);
}

vec3 joinery_pattern(vec2 uv, vec3 point) {
	// Same model-space variation as the Web finish. Grain still follows the fitted UVs.
	float a = sin(dot(point,vec3(.73,1.67,.93)));
	float b = sin(dot(point,vec3(-1.83,2.83,.87))+1.2);
	float c = sin(dot(point,vec3(2.17,.74,-1.57))+.51);
	vec2 shift = vec2(.050*a+.034*b,.27*a+.15*c);
	vec3 first = texture(finish_maps,vec3(uv+shift,46.0)).rgb;
	vec3 second = texture(finish_maps,vec3(vec2(uv.x,-uv.y)+vec2(.37-.79*shift.x,.58+.65*shift.y+.12*b),46.0)).rgb;
	return mix(first,second,.44);
}

void fragment() {
	vec3 tint = COLOR.rgb;
	float roughness = finish.z;
	float metallic = finish.w;
	if (family == 28 || family == 33) {
		EMISSION = tint * lamp_output;
		tint *= 0.26;
	} else if (family == 26) {
		EMISSION = tint * lamp_output;
	} else if (family == 34) {
		// A warm, diffuse paper shade with a little transmitted light in daytime.
		EMISSION = tint * vec3(0.74, 0.42, 0.20);
		roughness = 0.92;
	} else if (family != 0) {
		vec3 n = normalize(surface_normal);
		bool horizontal = abs(n.y) > 0.68;
		vec2 uv = mapped_finish ? UV : (horizontal ? surface_point.xz :
			vec2(abs(n.x) > abs(n.z) ? surface_point.z : surface_point.x, surface_point.y));
		if (horizontal_grain) { uv = uv.yx; }
		vec2 material_uv = (uv + vec2(0.31, 0.13)) / finish.x;
		bool water = family == 8 || family == 29;
		vec3 grain;
		if (water) {
			grain = water_pattern(surface_point.xz,current_at(surface_point,family == 29));
		} else if (family == 46) {
			grain = joinery_pattern(material_uv,surface_point);
		} else {
			grain = texture(finish_maps,vec3(material_uv,float(family))).rgb;
		}
		bool timber = family == 4 || family == 15 || family == 19;
		bool coated = family == 5 || family == 24;
		bool varied = timber || coated || family == 1 || family == 2 || family == 3 || family == 6 || family == 7 ||
			family == 9 || family == 11 || family == 16 || family == 17 || family == 20;
		if (varied) {
			// Offset a second grain sample with a broad, incommensurate pattern.
			// Reverse the timber sample end to end to keep its grain aligned.
			vec2 control = material_uv * 0.13;
			float blend = smoothstep(-0.38,0.38,sin(dot(control,vec2(1.27,0.63))) * sin(dot(control,vec2(-0.82,1.13))));
			vec2 decorrelated = timber ? -material_uv : mat2(vec2(0.82,0.57),vec2(-0.57,0.82))*material_uv;
			vec3 alternate = texture(finish_maps,vec3(decorrelated * 1.17 + vec2(0.37,0.69),float(family))).rgb;
			grain = mix(grain,alternate,blend);
		}
		float highlight = grain.r - 0.5;
		float height = grain.g;
		if (coated) {
			highlight *= 0.33;
			height = mix(0.5,height,0.27);
			grain.b = mix(0.5,grain.b,0.52);
		}
		float range = length(VERTEX);
		float close = 1.0 - smoothstep(16.0, 110.0, range);
		if (family == 1 || family == 9 || family == 20) {
			// Broad growth variation stays visible from the roof; fine blades and gravel
			// fade with pixel size on the ground. Hardscape has a quieter contrast.
			vec2 terrain_uv = mat2(vec2(0.91, 0.41), vec2(-0.41, 0.91)) * surface_point.xz;
			float growth = texture(finish_maps,vec3(terrain_uv/49.0,1.0)).r;
			float drainage = texture(finish_maps,vec3(surface_point.zx/76.0+vec2(0.31,0.73),1.0)).r;
			float patch = mix(growth,drainage,0.48);
			float dry = smoothstep(0.43, 0.66, patch);
			if (family == 1) {
				tint *= mix(vec3(0.41, 0.62, 0.38), vec3(0.81, 0.84, 0.55), dry);
			} else {
				tint *= mix(vec3(0.89, 0.99, 0.89), vec3(1.19, 1.08, 0.83), dry);
			}
			highlight = highlight * (1.0-smoothstep(28.0,140.0,range)*0.78) + (patch-0.5)*0.62;
		} else if (water) {
			highlight = (grain.r - 0.5) * 0.70;
			tint *= vec3(0.92, 1.04, 1.06);
			close = max(0.64, close);
		} else if (family == 7 || family == 22) {
			float drift = texture(finish_maps, vec3(surface_point.xz / 9.8, 7.0)).r;
			highlight = highlight * 0.33 + (drift - 0.5) * 0.24;
		} else if (family == 3 || family == 11 || family == 16) {
			float haze = texture(finish_maps, vec3(uv / vec2(3.3, 7.7), 3.0)).r;
			highlight = highlight * 0.66 + (haze - 0.5) * 0.61;
		}
		float colour_step = family == 2 ? 0.52 : 0.84;
		tint *= 1.0 + colour_step * highlight;
		roughness = mix(roughness + (grain.b - 0.5) * 0.25, 0.24, sheen);
		metallic *= 1.0 - sheen * 0.76;
		// Height derivatives tilt the normal locally without adding collision geometry.
		vec3 across = cross(dFdy(VERTEX), NORMAL);
		vec3 up = cross(NORMAL, dFdx(VERTEX));
		float det = dot(dFdx(VERTEX), across);
		vec3 bump = (dFdx(height) * across + dFdy(height) * up) * sign(det);
		if (abs(det) > 1e-10) {
			NORMAL = normalize(abs(det) * NORMAL - finish.y * close * bump);
		}
	}
	if (blimp_shadow_centre.w > 0.0) {
		// Measure in the plane perpendicular to sunlight. Higher receivers get a tighter edge.
		float drop = blimp_shadow_point.z;
		float penumbra = 2.0 + max(drop, 0.0) * .045;
		vec2 radius = vec2(blimp_shadow_along.w, 9.8) + penumbra;
		float radial = length(blimp_shadow_point.xy / radius);
		float shade = (1.0 - smoothstep(.32, 1.0, radial)) * smoothstep(12.0, 24.0, drop);
		tint *= 1.0 - blimp_shadow_centre.w * shade;
	}
	ALBEDO = max(tint, vec3(0.001));
	ROUGHNESS = clamp(roughness, 0.05, 0.99);
	METALLIC = metallic;
	SPECULAR = family == 45 ? 0.20 : (family == 8 || family == 29 ? 0.48 : 0.35);
}
