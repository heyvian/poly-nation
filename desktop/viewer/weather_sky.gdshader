shader_type sky;

uniform vec4 zenith : source_color = vec4(.32,.52,.72,1.);
uniform vec4 horizon : source_color = vec4(.83,.88,.91,1.);
uniform vec4 cloud_light : source_color = vec4(.94,.95,.96,1.);
uniform vec4 cloud_dark : source_color = vec4(.48,.53,.58,1.);
uniform vec3 sun_direction = vec3(.35,.85,.25);
uniform float sunlight = 1.;
uniform float cover = 0.;
uniform float wind = .24;
uniform sampler2D rockies_profile : filter_linear, repeat_disable;
uniform bool rockies_enabled = false;
uniform vec3 ridge_conditions;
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

vec3 rockies(vec3 sky_color, vec3 ray, float elevation) {
	float bearing = fract(atan(-ray.x,ray.z)/TAU+1.0);
	float sector = smoothstep(.6194,.645,bearing)*(1.0-smoothstep(.848,.8778,bearing));
	vec3 profile = texture(rockies_profile,vec2(bearing,.5)).rgb*.15-.08;
	vec3 crest = profile-(elevation-1055.0)/vec3(86000.,112000.,165000.);
	float altitude = asin(clamp(ray.y,-1.,1.));
	vec3 color = sky_color;
	for (int band=2; band>=0; band--) {
		float below_crest = crest[band]-altitude;
		float silhouette = smoothstep(-.00065,.0008,below_crest)*sector*ridge_conditions.x;
		float cap = (1.0-smoothstep(0.0,.0065,below_crest))*ridge_conditions.z;
		vec3 stone = mix(vec3(.058,.125,.205),vec3(.18,.277,.355),float(band)*.30);
		vec3 tone = mix(stone,vec3(.60,.71,.76),cap*.56);
		color = mix(color,mix(color,tone,.69),silhouette);
	}
	return color;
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
	ink += vec3(.32,.18,.068)*glow;
	if (!AT_CUBEMAP_PASS && rockies_enabled && ridge_conditions.x > .006) {
		ink = rockies(ink,EYEDIR,POSITION.y+ridge_conditions.y);
	}
	COLOR = ink;
}
