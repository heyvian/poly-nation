extends Control

# Two off-axis half frames use the same camera origin and one live crowd.
const SUMMER := 1 << 18
const WINTER := 1 << 19
const CUT := preload("res://presentation_season_cut.gdshader")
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
var laid_out := Vector2i.ZERO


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
		pane.screen_space_aa = Viewport.SCREEN_SPACE_AA_DISABLED if base.scaling_3d_mode == Viewport.SCALING_3D_MODE_FSR2 else Viewport.SCREEN_SPACE_AA_FXAA
		pane.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	laid_out = Vector2i.ZERO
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
	base.render_target_update_mode = SubViewport.UPDATE_ALWAYS

func set_cut(position_fraction: float, angle: float) -> void:
	cut_position = position_fraction
	cut_angle = angle
	laid_out = Vector2i.ZERO

func _layout_slices() -> void:
	laid_out = base.size
	var width := float(laid_out.x)
	var height := float(laid_out.y)
	var pivot := width*cut_position
	var reach := tan(deg_to_rad(cut_angle))*height*.5
	var cut_x := Vector2(pivot-reach,pivot+reach)
	# Only the bounding rectangles overlap. A vertical divider uses one frame's pixels.
	var summer_end := clampi(ceili(maxf(cut_x.x,cut_x.y)),2,laid_out.x)
	var winter_start := clampi(floori(minf(cut_x.x,cut_x.y)),0,laid_out.x-2)
	for index in pictures.size():
		var picture := pictures[index]
		var start := 0 if index == 0 else winter_start
		var end := summer_end if index == 0 else laid_out.x
		picture.position = Vector2(start,0)
		picture.size = Vector2(end-start,height)
		panes[index].size = Vector2i(end-start,laid_out.y)
		picture.material.set_shader_parameter("slice_x",Vector2(start,end))
		picture.material.set_shader_parameter("cut_x",cut_x)
		var tag := tags[index]
		var tag_x := 12.0 if index == 0 else width-tag.get_combined_minimum_size().x-12.0
		var bottom_fits := cut_x.y > tag_x+tag.get_combined_minimum_size().x+8.0 if index == 0 else cut_x.y < tag_x-8.0
		tag.position = Vector2(tag_x,height-28.0 if bottom_fits else 12.0)
	divider.points = PackedVector2Array([Vector2(cut_x.x,0),Vector2(cut_x.y,height)])

func frame(source: Camera3D) -> void:
	if not visible or base.size.x < 4 or base.size.y < 2:
		return
	if laid_out != base.size:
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
