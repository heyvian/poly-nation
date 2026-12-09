shader_type canvas_item;
render_mode unshaded;

uniform vec2 slice_x;
uniform vec2 cut_x;
uniform bool summer;

void fragment() {
	float x = mix(slice_x.x, slice_x.y, UV.x);
	float edge = mix(cut_x.x, cut_x.y, UV.y);
	if ((x < edge) != summer) {
		discard;
	}
	COLOR = texture(TEXTURE, UV);
}
