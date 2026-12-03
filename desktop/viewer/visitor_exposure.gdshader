shader_type spatial;
render_mode cull_disabled, shadows_disabled;

// Disjoint sample coverage keeps overlapping parts of the same figure translucent.
instance uniform float shutter_override = -2.0;
varying flat float shutter_sample;

void vertex() {
	shutter_sample = shutter_override < -1.5 ? INSTANCE_CUSTOM.x : shutter_override;
}

void fragment() {
	float noise = 52.9829189 * fract(dot(floor(FRAGCOORD.xy), vec2(0.06711056, 0.00583715)));
	// Temporal AA resolves the coverage into a soft silhouette while the shutter is still open.
	float pixel = fract(noise + floor(TIME * 120.0) * 0.381966);
	float lower = 0.0;
	float upper = 0.65;
	if (shutter_sample >= 3.5) {
		lower = 0.40;
	} else if (shutter_sample >= 2.5) {
		lower = 0.25;
		upper = 0.40;
	} else if (shutter_sample >= 1.5) {
		lower = 0.14;
		upper = 0.25;
	} else if (shutter_sample >= 0.5) {
		lower = 0.06;
		upper = 0.14;
	} else if (shutter_sample >= -0.5) {
		upper = 0.06;
	}
	if (pixel < lower || pixel >= upper) {
		discard;
	}
	ALBEDO = COLOR.rgb;
	ROUGHNESS = 0.79;
}
