shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

uniform int family = 0;
varying vec3 world;

float hash3(vec3 p) {
	return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

float grain(vec3 v) {
	vec3 p = floor(v);
	vec3 u = fract(v);
	u = u * u * (3.0 - 2.0 * u);
	return mix(
		mix(mix(hash3(p),hash3(p+vec3(1,0,0)),u.x),
			mix(hash3(p+vec3(0,1,0)),hash3(p+vec3(1,1,0)),u.x),u.y),
		mix(mix(hash3(p+vec3(0,0,1)),hash3(p+vec3(1,0,1)),u.x),
			mix(hash3(p+vec3(0,1,1)),hash3(p+vec3(1,1,1)),u.x),u.y),u.z);
}

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec3 paint = COLOR.rgb;
	float macro = grain(world * 0.82);
	float stipple = grain(world * 55.0);
	float distance_to_eye = length(VERTEX);
	float detail = 1.0 - smoothstep(7.0, 48.0, distance_to_eye);
	float relief = 0.0025;
	float variation = (macro - 0.45) * 0.17 + (stipple - 0.48) * 0.24 * detail;
	float roughness = 0.83;
	float metallic = 0.0;
	if (family == 0) {
		variation *= 0.34;
		relief = 0.0005;
	} else if (family == 1 || family == 9) {
		float patch = grain(world * 0.29);
		paint *= mix(vec3(.85,.92,.79),vec3(1.16,1.13,.92),patch);
		relief = 0.014;
		variation *= 1.7;
	} else if (family == 4) {
		float wood = grain(world * vec3(12.0, 74.0, 12.0));
		variation += (wood-0.5)*0.29;
		roughness = 0.55;
	} else if (family == 5 || family == 12) {
		roughness = 0.42;
		metallic = 0.36;
		variation *= 0.46;
		relief = 0.0014;
	} else if (family == 6) {
		roughness = 0.62;
	} else if (family == 7) {
		roughness = 0.9;
		variation *= 0.54;
		relief = 0.007;
	} else if (family == 8) {
		stipple = grain(world * vec3(4,1,5) + vec3(TIME*.12,0,TIME*.084));
		roughness = 0.16;
		metallic = 0.32;
		variation *= 0.65;
		relief = 0.029;
	} else if (family == 2 || family == 3 || family == 11) {
		relief = 0.008;
	}
	vec3 grad1 = cross(dFdy(VERTEX), NORMAL);
	vec3 grad2 = cross(NORMAL, dFdx(VERTEX));
	float det = dot(dFdx(VERTEX), grad1);
	vec3 bump = (dFdx(stipple) * grad1 + dFdy(stipple) * grad2) * sign(det);
	NORMAL = normalize(abs(det) * NORMAL - relief * detail * bump);
	ALBEDO = max(paint * (1.0 + variation), vec3(0.001));
	METALLIC = metallic;
	ROUGHNESS = clamp(roughness + (macro - .5) * .13, .06, .99);
	SPECULAR = family == 8 ? 0.66 : 0.31;
}
