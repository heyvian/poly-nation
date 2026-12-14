extends Control

# Two off-axis half frames use the same camera origin and one live crowd.
const SUMMER := 1 << 18
const WINTER := 1 << 19
const CUT := preload("res://presentation_season_cut.gdshader")
const SWEEP_SECONDS := 11.0
const END_HOLD := 1.2
const SLICE_WIDTH_STEP := 96.0
var cameras: Array[Camera3D] = []
var panes: Array[SubViewport] = []
var pictures: Array[TextureRect] = []
var tags: Array[Label] = []
var divider := Line2D.new()
var base: SubViewport
var layer_changes := {}
var visibility_changes := {}
var cut_position := .5
var cut_angle := 0.0
var auto_sweep := true
var sweep_time := 0.0
var visible_position := .5
var laid_out := Vector2i.ZERO
var streamed := false


func build(stage: Control, source: SubViewport) -> void:
	base = source
	stage.add_child(self)
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	clip_contents = true
	for name_in_view: String in ["Summer","Winter"]:
		var pane := SubViewport.new()
		pane.world_3d = base.world_3d
		pane.render_target_update_mode = SubViewport.UPDATE_DISABLED
		pane.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA
		add_child(pane)
		panes.append(pane)
		var camera := Camera3D.new()
		camera.keep_aspect = Camera3D.KEEP_HEIGHT
		pane.add_child(camera)
		camera.current = true
		cameras.append(camera)
		var picture := TextureRect.new()
		picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		picture.texture = pane.get_texture()
		picture.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var material := ShaderMaterial.new()
		material.shader = CUT
		material.set_shader_parameter("summer",name_in_view == "Summer")
		picture.material = material
		add_child(picture)
		pictures.append(picture)
		var tag := Label.new()
		tag.text = name_in_view
		tag.add_theme_color_override("font_color",Color("#f8f9ef"))
		tag.add_theme_color_override("font_outline_color",Color("#192824"))
		tag.add_theme_constant_override("outline_size",7)
		tag.mouse_filter = Control.MOUSE_FILTER_IGNORE
		tags.append(tag)
	divider.width = 1.0
	divider.default_color = Color(1.0,1.0,1.0,.57)
	divider.antialiased = true
	add_child(divider)
	for tag in tags:
		add_child(tag)
	hide()


func start(summer: Node3D, winter: Node3D) -> void:
	for model in [summer,winter]:
		var season_layer := SUMMER if model == summer else WINTER
		var crowd: Node = model.get_node_or_null("StudioPopulation")
		visibility_changes[model] = model.visible
		model.show()
		if crowd != null and model == winter:
			visibility_changes[crowd] = crowd.visible
			crowd.hide()
		for child: VisualInstance3D in model.find_children("*","VisualInstance3D",true,false):
			if crowd != null and crowd.is_ancestor_of(child):
				continue
			layer_changes[child] = child.layers
			child.layers = season_layer
	base.render_target_update_mode = SubViewport.UPDATE_DISABLED
	for pane in panes:
		pane.scaling_3d_mode = base.scaling_3d_mode
		pane.scaling_3d_scale = minf(.90,base.scaling_3d_scale)
		pane.fsr_sharpness = base.fsr_sharpness
		pane.render_target_update_mode = SubViewport.UPDATE_DISABLED if streamed else SubViewport.UPDATE_ALWAYS
	laid_out = Vector2i.ZERO
	sweep_time = 0.0
	show()


func stop() -> void:
	if not visible:
		return
	hide()
	for pane in panes:
		pane.render_target_update_mode = SubViewport.UPDATE_DISABLED
	for child: VisualInstance3D in layer_changes:
		if is_instance_valid(child):
			child.layers = layer_changes[child]
	for node: Node3D in visibility_changes:
		if is_instance_valid(node):
			node.visible = visibility_changes[node]
	layer_changes.clear()
	visibility_changes.clear()
	base.render_target_update_mode = SubViewport.UPDATE_DISABLED if streamed else SubViewport.UPDATE_ALWAYS

func set_streamed(enabled: bool) -> void:
	streamed = enabled
	if visible:
		for pane in panes:
			pane.render_target_update_mode = SubViewport.UPDATE_DISABLED if enabled else SubViewport.UPDATE_ALWAYS

func request_stream_frame() -> void:
	for pane in panes:
		pane.render_target_update_mode = SubViewport.UPDATE_ONCE

func set_cut(position_fraction: float, angle: float) -> void:
	cut_position = position_fraction
	cut_angle = angle
	laid_out = Vector2i.ZERO

func set_auto_sweep(enabled: bool) -> void:
	if enabled and not auto_sweep:
		sweep_time = 0.0
	auto_sweep = enabled
	laid_out = Vector2i.ZERO

func _layout_slices() -> void:
	laid_out = base.size
	var width := float(laid_out.x)
	var height := float(laid_out.y)
	var reach := tan(deg_to_rad(cut_angle))*height*.5
	visible_position = cut_position
	if auto_sweep:
		var leg := SWEEP_SECONDS+END_HOLD
		var phase := fposmod(sweep_time,2.0*leg)
		var t := smoothstep(0.0,SWEEP_SECONDS,fposmod(phase,leg))
		var overrun := absf(reach)/width+.012
		visible_position = lerpf(1.0+overrun,-overrun,t if phase < leg else 1.0-t)
	var pivot := width*visible_position
	var cut_x := Vector2(pivot-reach,pivot+reach)
	# Quantize the render targets during the sweep. The divider still moves at full resolution.
	var step := SLICE_WIDTH_STEP if auto_sweep else 1.0
	var summer_end := clampi(int(ceilf(maxf(cut_x.x,cut_x.y)/step)*step),2,laid_out.x)
	var winter_start := clampi(int(floorf(minf(cut_x.x,cut_x.y)/step)*step),0,laid_out.x-2)
	for index in pictures.size():
		var picture := pictures[index]
		var start := 0 if index == 0 else winter_start
		var end := summer_end if index == 0 else laid_out.x
		picture.position = Vector2(start,0)
		picture.size = Vector2(end-start,height)
		var target := Vector2i(end-start,laid_out.y)
		if panes[index].size != target:
			panes[index].size = target
		picture.material.set_shader_parameter("slice_x",Vector2(start,end))
		picture.material.set_shader_parameter("cut_x",cut_x)
		var tag := tags[index]
		var tag_x := 12.0 if index == 0 else width-tag.get_combined_minimum_size().x-12.0
		var bottom_fits := cut_x.y > tag_x+tag.get_combined_minimum_size().x+8.0 if index == 0 else cut_x.y < tag_x-8.0
		var top_fits := cut_x.x > tag_x+tag.get_combined_minimum_size().x+8.0 if index == 0 else cut_x.x < tag_x-8.0
		tag.visible = bottom_fits or top_fits
		tag.position = Vector2(tag_x,height-28.0 if bottom_fits else 12.0)
	divider.points = PackedVector2Array([Vector2(cut_x.x,0),Vector2(cut_x.y,height)])

func frame(source: Camera3D, delta := 0.0) -> void:
	if not visible or base.size.x < 4 or base.size.y < 2:
		return
	sweep_time += delta if auto_sweep else 0.0
	if laid_out != base.size or auto_sweep and delta > 0.0:
		_layout_slices()
	var span := 2.0*source.near*tan(deg_to_rad(source.fov)*.5)
	var height := maxf(1.0,base.size.y)
	for index in cameras.size():
		var camera := cameras[index]
		var width := float(panes[index].size.x)
		var shift := (pictures[index].position.x+width*.5-float(base.size.x)*.5)/height
		camera.cull_mask = (source.cull_mask & ~(SUMMER | WINTER)) | (SUMMER if index == 0 else WINTER)
		camera.global_transform = source.get_camera_transform()
		camera.set_frustum(span,Vector2(span*shift,0.0),source.near,source.far)
