shader_type spatial;
render_mode blend_mix, depth_draw_always, cull_back, shadows_disabled, world_vertex_coords;

#include "res://visitor_trail.gdshaderinc"

uniform bool depth_only = false;
varying float coverage;
varying float softness;

void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	vec3 motion = INSTANCE_CUSTOM.xyz;
	vec3 offset = VERTEX - root;
	float along = dot(offset, motion / max(length(motion), 0.001)) + INSTANCE_CUSTOM.w;
	float tail;
	float amount;
	float edge_softness;
	VERTEX -= visitor_exposure(root, CAMERA_POSITION_WORLD, along, motion, amount, edge_softness, tail);
	coverage = amount;
	softness = edge_softness;
}

void fragment() {
	float silhouette = visitor_silhouette(coverage, softness, NORMAL, VIEW);
	if (silhouette < 0.002) {
		discard;
	}
	ALBEDO = COLOR.rgb;
	ALPHA = depth_only ? 0.0 : silhouette;
	ROUGHNESS = 0.79;
	SPECULAR = 0.25;
}
