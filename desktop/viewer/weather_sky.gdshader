shader_type sky;

uniform vec4 zenith : source_color = vec4(.32,.52,.72,1.);
uniform vec4 horizon : source_color = vec4(.83,.88,.91,1.);
uniform vec4 cloud_light : source_color = vec4(.94,.95,.96,1.);
uniform vec4 cloud_dark : source_color = vec4(.48,.53,.58,1.);
uniform vec3 sun_direction = vec3(.35,.85,.25);
uniform float sunlight = 1.;
uniform float cover = 0.;
uniform float wind = .24;
global uniform float studio_seconds;

float hash(vec2 p) {
	vec3 q = fract(p.xyx*.1031);
	q += dot(q,q.yzx+19.19);
	return fract((q.x+q.y)*q.z);
}

float noise(vec2 p) {
	vec2 cell = floor(p);
	vec2 t = smoothstep(0.,1.,fract(p));
	return mix(mix(hash(cell),hash(cell+vec2(1.,0.)),t.x),
		mix(hash(cell+vec2(0.,1.)),hash(cell+1.),t.x),t.y);
}

void sky() {
	float height = max(0.,EYEDIR.y);
	vec3 ink = mix(horizon.rgb,zenith.rgb,smoothstep(-.05,.69,EYEDIR.y));
	if (cover>.01) {
		// Keep the radiance probe on the same sky palette while clouds drift in the view.
		float cloud = cover;
		float field = .65;
		if (!AT_CUBEMAP_PASS) {
			float drift = studio_seconds*wind*.022;
			vec2 p = EYEDIR.xz*1.78/(height+.24)+vec2(drift,drift*.44);
			field = .57*noise(p)+.28*noise(p*2.06+7.3)+.15*noise(p*4.24-5.);
			float edge = mix(.78,.23,cover);
			cloud = smoothstep(edge-.12,edge+.10,field)*smoothstep(-.14,.16,EYEDIR.y);
		}
		ink = mix(ink,mix(cloud_dark.rgb,cloud_light.rgb,field),cloud);
	}
	float glow = pow(max(0.,dot(EYEDIR,sun_direction)),48.)*sunlight;
	COLOR = ink+vec3(.32,.18,.068)*glow;
}
