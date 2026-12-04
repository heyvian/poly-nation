shader_type spatial;
render_mode cull_disabled, shadows_disabled, world_vertex_coords;

instance uniform vec4 passenger_motion = vec4(0.0);
varying float coverage;

void vertex() {
	vec4 motion = length(passenger_motion.xyz) > 0.001 ? passenger_motion : INSTANCE_CUSTOM;
	float trail = length(motion.xyz);
	float rear = 0.0;
	if (trail > 0.001) {
		vec3 direction = motion.xyz / trail;
		float along = dot(VERTEX - MODEL_MATRIX[3].xyz, direction) - motion.w;
		rear = 1.0 - smoothstep(-0.24, 0.10, along);
		VERTEX -= motion.xyz * rear;
	}
	coverage = 0.65 * (1.0 - 0.83 * smoothstep(0.30, 1.0, rear) * smoothstep(0.025, 0.20, trail));
}

void fragment() {
	// Shared screen coverage keeps the overlapping pieces of a body translucent.
	float noise = 52.9829189 * fract(dot(floor(FRAGCOORD.xy), vec2(0.06711056, 0.00583715)));
	float pixel = fract(noise + floor(TIME * 120.0) * 0.381966);
	if (pixel >= coverage) {
		discard;
	}
	ALBEDO = COLOR.rgb;
	ROUGHNESS = 0.79;
}
