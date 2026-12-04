shader_type canvas_item;
render_mode unshaded, blend_disabled;

uniform sampler2D previous_frame : filter_nearest, repeat_disable;
uniform sampler2D new_frame : filter_nearest, repeat_disable;
uniform bool include_previous = false;
uniform float sample_fraction = 0.0;
uniform float exposure_fraction = 0.0;

vec3 linear_light(vec3 srgb) {
	return mix(srgb / 12.92, pow((srgb + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), srgb));
}

void fragment() {
	if (exposure_fraction > 0.0) {
		vec3 value = texture(previous_frame, UV).rgb / exposure_fraction;
		vec3 srgb = mix(value * 12.92, 1.055 * pow(value, vec3(1.0/2.4)) - 0.055, step(vec3(0.0031308), value));
		COLOR = vec4(srgb, 1.0);
	} else {
		vec3 sum = include_previous ? texture(previous_frame, UV).rgb : vec3(0.0);
		COLOR = vec4(sum + linear_light(texture(new_frame, UV).rgb) * sample_fraction, 1.0);
	}
}
