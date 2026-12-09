shader_type spatial;
render_mode cull_disabled, shadows_disabled, unshaded;

global uniform float studio_seconds;
global uniform float studio_wind;
varying vec3 mist_point;

float grain(vec3 p) {
	vec3 cell = floor(p);
	vec3 f = fract(p);
	f = f*f*(3.0-2.0*f);
	float n = dot(cell,vec3(1.0,57.0,113.0));
	vec4 a = fract(sin(n+vec4(0.0,57.0,113.0,170.0))*43758.55);
	vec4 b = fract(sin(n+vec4(1.0,58.0,114.0,171.0))*43758.55);
	vec4 row = mix(a,b,f.x);
	return mix(mix(row.x,row.y,f.y),mix(row.z,row.w,f.y),f.z);
}

void vertex() {
	mist_point = (MODEL_MATRIX * vec4(VERTEX,1.0)).xyz;
}

void fragment() {
	vec3 flow = mist_point * 4.9 - studio_seconds * vec3(0.48 + studio_wind,0.26,0.38);
	float cloud = grain(flow) * 0.65 + grain(flow * 2.3) * 0.35;
	ALBEDO = vec3(0.81,0.91,0.92);
	ALPHA = COLOR.a * smoothstep(0.15,0.83,cloud) * 0.62;
}
