shader_type spatial;
render_mode cull_disabled, shadows_disabled;

global uniform float studio_seconds;
varying vec3 jet_point;

void vertex() {
	jet_point = VERTEX;
}

void fragment() {
	// The bake packs distance along each ballistic arc into vertex alpha.
	float flight = clamp((COLOR.a-0.08)/0.84,0.0,1.0);
	float flicker = sin(dot(jet_point.xz,vec2(1.87,0.73)) + 0.9*sin(studio_seconds*2.7));
	float stream = sin(flight*54.0 - studio_seconds*21.0 + flicker);
	float beads = smoothstep(0.1,0.86,stream);
	float wet = 1.0-smoothstep(0.84,1.0,flight);
	ALBEDO = mix(vec3(0.47,0.68,0.72),vec3(0.86,0.94,0.96),beads);
	ROUGHNESS = 0.19;
	SPECULAR = 0.65;
	ALPHA = (0.13+beads*0.61)*wet*(0.7+0.3*sin(flight*3.14159));
}
