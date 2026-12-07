global uniform float visitor_blur_intensity;
global uniform float visitor_trail_length;
global uniform float visitor_opacity;

// Use the same motion sample and centre for the figure and everything it carries.
vec3 visitor_exposure(vec3 root, vec3 camera_at, float along, vec3 sample_motion, out float coverage, out float softness, out float tail) {
	float speed = length(sample_motion);
	float travel = speed * visitor_trail_length;
	float blur = smoothstep(0.0, 0.40, visitor_blur_intensity);
	softness = blur * smoothstep(0.015, 0.27, travel);
	tail = 1.0 - smoothstep(-0.29, 0.16, along);
	coverage = visitor_opacity * (1.0 - mix(0.98, 0.68, visitor_blur_intensity) * tail * tail * softness);
	float close = 1.0 - smoothstep(2.0, 7.0, distance(root, camera_at));
	return speed > 0.001 ? sample_motion / speed * travel * blur * tail * mix(0.78, 0.23, close) : vec3(0.0);
}

float visitor_silhouette(float coverage, float softness, vec3 normal, vec3 view) {
	float edge = smoothstep(0.0, 0.28, abs(dot(normalize(normal), view)));
	return coverage * mix(1.0, mix(0.65, 1.0, edge), softness * visitor_blur_intensity);
}
