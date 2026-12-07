extends CanvasLayer

signal exited

const INK := Color("#26322f")
const MUTED := Color("#53685f")

var active := false
var camera: Camera3D
var viewport: SubViewport
var slides: Array = []
var texture_cache: Dictionary = {}
var main_view: Camera3D
var main_screen: CanvasLayer
var deck: VBoxContainer
var scroll: ScrollContainer
var topic: OptionButton
var viewpoint: OptionButton
var previous: Button
var next: Button
var position_label: Label
var prep: Button
var cover: ColorRect
var marker: Label
var pins := Control.new()
var current := 0
var shot_index := 0
var pose: Dictionary = {}
var motion: Tween
var ticket := 0
var rehearsing := false
var warmed := false

func build(ui: Node, scene_camera: Camera3D) -> void:
	main_view = scene_camera
	main_screen = ui.get_child(0)
	layer = 12
	var screen := HBoxContainer.new()
	add_child(screen)
	screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	screen.add_theme_constant_override("separation",0)
	screen.theme = ui.make_theme()

	var sheet := PanelContainer.new()
	sheet.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sheet.add_theme_stylebox_override("panel",ui.panel_style(SIDE_RIGHT))
	screen.add_child(sheet)
	var left := VBoxContainer.new()
	left.add_theme_constant_override("separation",10)
	sheet.add_child(left)
	var header := HBoxContainer.new()
	left.add_child(header)
	topic = OptionButton.new()
	_style_control(topic)
	topic.clip_text = true
	topic.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	topic.custom_minimum_size.x = 100
	topic.item_selected.connect(func(index): _navigate(index))
	header.add_child(topic)
	header.add_child(ui.button("Exit",close))
	scroll = ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	left.add_child(scroll)
	deck = VBoxContainer.new()
	deck.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	deck.add_theme_constant_override("separation",12)
	scroll.add_child(deck)
	var controls := HBoxContainer.new()
	left.add_child(controls)
	previous = ui.button("← Previous",func(): _navigate(current-1))
	_style_control(previous)
	controls.add_child(previous)
	position_label = _label("",14,MUTED)
	position_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	position_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	position_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	controls.add_child(position_label)
	next = ui.button("Next →",func(): _navigate(current+1))
	_style_control(next)
	controls.add_child(next)
	prep = ui.button("Rehearse all views",_rehearse)
	prep.tooltip_text = "Visit every camera and load the slide images on this computer before presenting."
	_style_control(prep)
	left.add_child(prep)

	var right := VBoxContainer.new()
	right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right.add_theme_constant_override("separation",0)
	screen.add_child(right)
	var stage := SubViewportContainer.new()
	stage.stretch = true
	stage.clip_contents = true
	stage.size_flags_vertical = Control.SIZE_EXPAND_FILL
	stage.mouse_filter = Control.MOUSE_FILTER_IGNORE
	right.add_child(stage)
	viewport = SubViewport.new()
	viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	viewport.world_3d = main_view.get_world_3d()
	stage.add_child(viewport)
	camera = Camera3D.new()
	camera.current = true
	viewport.add_child(camera)
	viewport.size_changed.connect(_apply_pose)
	marker = _label("○",23,Color("#fff5d9"))
	marker.add_theme_color_override("font_shadow_color",Color("#152921"))
	marker.add_theme_constant_override("shadow_offset_x",1)
	marker.add_theme_constant_override("shadow_offset_y",1)
	marker.mouse_filter = Control.MOUSE_FILTER_IGNORE
	stage.add_child(marker)
	pins.mouse_filter = Control.MOUSE_FILTER_IGNORE
	stage.add_child(pins)
	pins.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	cover = ColorRect.new()
	cover.color = Color("#152921")
	cover.mouse_filter = Control.MOUSE_FILTER_IGNORE
	stage.add_child(cover)
	cover.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var lower := PanelContainer.new()
	lower.add_theme_stylebox_override("panel",ui.panel_style(SIDE_TOP))
	right.add_child(lower)
	var framing := HBoxContainer.new()
	lower.add_child(framing)
	var live := _label("Live view",15,INK)
	live.autowrap_mode = TextServer.AUTOWRAP_OFF
	live.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	framing.add_child(live)
	viewpoint = OptionButton.new()
	_style_control(viewpoint)
	viewpoint.custom_minimum_size.y = 39
	viewpoint.clip_text = true
	viewpoint.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	viewpoint.custom_minimum_size.x = 70
	viewpoint.item_selected.connect(func(index):
		_stop_rehearsal()
		_frame(index))
	framing.add_child(viewpoint)
	hide()

func configure(content: Array, initial: String) -> void:
	_stop_rehearsal()
	slides = content
	warmed = false
	topic.clear()
	current = 0
	for index in slides.size():
		topic.add_item(str(slides[index].topic))
		if slides[index].id == initial:
			current = index

func open() -> void:
	if slides.is_empty() or active:
		return
	active = true
	camera.far = main_view.far
	camera.near = main_view.near
	var main := main_view.get_viewport()
	viewport.use_taa = main.use_taa
	viewport.msaa_3d = main.msaa_3d
	viewport.scaling_3d_scale = main.scaling_3d_scale
	main.disable_3d = true
	main_screen.hide()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	show()
	viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_show_slide(current,false)
	_sync_prep()
	topic.grab_focus()

func close() -> void:
	if not active:
		return
	_stop_rehearsal()
	_stop_motion()
	active = false
	viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	hide()
	main_view.get_viewport().disable_3d = false
	main_screen.show()
	exited.emit()

func handle(event: InputEvent) -> void:
	if not event is InputEventKey or not event.pressed or event.echo:
		return
	match event.keycode:
		KEY_ESCAPE:
			close()
		KEY_LEFT, KEY_PAGEUP:
			_navigate(current-1)
		KEY_RIGHT, KEY_PAGEDOWN:
			_navigate(current+1)
		KEY_HOME:
			_navigate(0)
		KEY_END:
			_navigate(slides.size()-1)
		_:
			return
	get_viewport().set_input_as_handled()

func update() -> void:
	if marker.visible:
		var target: Vector3 = pose.target
		marker.position = camera.unproject_position(target) - marker.size*.5
	for pin in pins.get_children():
		var target: Vector3 = pin.get_meta("target")
		var where := camera.unproject_position(target)
		pin.visible = not camera.is_position_behind(target) and Rect2(Vector2.ZERO,Vector2(viewport.size)).has_point(where)
		pin.position = where - pin.size*.5

func _style_control(control: Control) -> void:
	control.add_theme_color_override("font_focus_color",INK)
	control.add_theme_color_override("font_hover_color",INK)
	control.add_theme_color_override("font_hover_pressed_color",Color("#fcfcf9"))

func _resize_picture(art: TextureRect) -> void:
	if not is_instance_valid(art.texture):
		return
	art.custom_minimum_size.y = minf(350.0,maxf(250.0,scroll.size.x-20.0)*float(art.texture.get_height())/art.texture.get_width())


func _navigate(index: int) -> void:
	_stop_rehearsal()
	_show_slide(index,true)

func _show_slide(index: int, animate: bool) -> void:
	current = clampi(index,0,slides.size()-1)
	var slide: Dictionary = slides[current]
	topic.select(current)
	previous.disabled = current == 0
	next.disabled = current == slides.size()-1
	position_label.text = "%d / %d" % [current+1,slides.size()]
	for child in deck.get_children():
		deck.remove_child(child)
		child.queue_free()
	deck.add_child(_label(slide.title,27,INK))
	for block in slide.blocks:
		match block.kind:
			"figure":
				var texture := _image(block.image)
				if texture:
					var art := TextureRect.new()
					art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
					art.size_flags_horizontal = Control.SIZE_EXPAND_FILL
					art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
					art.texture = texture
					art.tooltip_text = block.description
					deck.add_child(art)
					var resize := _resize_picture.bind(art)
					scroll.resized.connect(resize)
					art.tree_exiting.connect(func():
						if scroll.resized.is_connected(resize):
							scroll.resized.disconnect(resize))
					_resize_picture(art)
				if not str(block.text).is_empty():
					deck.add_child(_label(str(block.text).trim_suffix(" Enlarge drawing"),13,MUTED))
			"table":
				for row in block.rows:
					deck.add_child(_label("  ·  ".join(row),14,MUTED))
			_:
				var heading: bool = block.kind == "heading"
				deck.add_child(_label(block.text,18 if heading else 15,INK if heading else MUTED))
	scroll.set_deferred("scroll_vertical",0)
	viewpoint.clear()
	for shot in slide.views:
		viewpoint.add_item(shot.label)
	viewpoint.disabled = slide.views.size() == 1
	_frame(0,animate)

func _label(text: String, size: int, color: Color) -> Label:
	var item := Label.new()
	item.text = text
	item.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	item.add_theme_font_size_override("font_size",size)
	item.add_theme_color_override("font_color",color)
	return item

func _image(path: String) -> Texture2D:
	if texture_cache.has(path):
		return texture_cache[path]
	var location := OS.get_executable_path().get_base_dir().path_join("generator").path_join(path)
	if not FileAccess.file_exists(location):
		location = ProjectSettings.globalize_path("res://").path_join("../../").path_join(path).simplify_path()
	if not FileAccess.file_exists(location):
		return null
	var image := Image.load_from_file(location)
	if image == null or image.is_empty():
		return null
	if image.get_width() > 1100:
		image.resize(1100,roundi(1100.0*image.get_height()/image.get_width()),Image.INTERPOLATE_LANCZOS)
	var texture := ImageTexture.create_from_image(image)
	texture_cache[path] = texture
	return texture

func _frame(index: int, animate := true) -> void:
	var views: Array = slides[current].views
	if index < 0 or index >= views.size():
		return
	shot_index = index
	viewpoint.select(index)
	var shot: Dictionary = views[index]
	var target := Vector3(shot.target[0],shot.target[1],shot.target[2])
	var fov := float(shot.get("fov",52))
	var destination := {"target":target,"heading":Vector2(shot.az,shot.el),"half":float(shot.half),
		"fov":fov,"mark":shot.mark,"interior":shot.get("interior",false),"label":shot.label,"pins":shot.get("pins",[])}
	_stop_motion()
	if not animate or pose.is_empty() or pose.label == destination.label:
		_set_pose(destination)
		return
	marker.hide()
	_clear_pins()
	motion = create_tween()
	if pose.interior or destination.interior:
		cover.modulate.a = 0
		cover.show()
		motion.tween_property(cover,"modulate:a",1.0,.19)
		motion.tween_callback(_set_pose.bind(destination))
		motion.tween_property(cover,"modulate:a",0.0,.27)
		motion.tween_callback(cover.hide)
	else:
		var start := pose
		motion.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		motion.tween_method(func(weight: float):
			_set_pose({"target":start.target.lerp(destination.target,weight),
				"heading":Vector2(lerp_angle(start.heading.x,destination.heading.x,weight),
					lerpf(start.heading.y,destination.heading.y,weight)),
				"half":exp(lerpf(log(start.half),log(destination.half),weight)),
				"fov":lerpf(start.fov,destination.fov,weight),"mark":false,"interior":false,"label":""}),
			0.0,1.0,1.1)
		motion.tween_callback(_set_pose.bind(destination))

func _stop_motion() -> void:
	if motion and motion.is_valid():
		motion.kill()
	cover.hide()

func _clear_pins() -> void:
	for pin in pins.get_children():
		pins.remove_child(pin)
		pin.queue_free()

func _set_pose(value: Dictionary) -> void:
	pose = value
	_apply_pose()
	var landmarks: Array = value.get("pins",[])
	if landmarks.is_empty() and pins.get_child_count() == 0:
		return
	_clear_pins()
	for pin in landmarks:
		var point: Array = pin.point
		var symbol := _label("●",15,Color(pin.color))
		symbol.add_theme_color_override("font_outline_color",Color("#fcfcf9"))
		symbol.add_theme_constant_override("outline_size",5)
		symbol.mouse_filter = Control.MOUSE_FILTER_IGNORE
		symbol.set_meta("target",Vector3(point[0],point[1],point[2]))
		pins.add_child(symbol)
	update()

func _apply_pose() -> void:
	if pose.is_empty() or not active:
		return
	var heading: Vector2 = pose.heading
	var direction := Vector3(cos(heading.x)*cos(heading.y),sin(heading.y),sin(heading.x)*cos(heading.y))
	var aspect := float(viewport.size.x)/maxf(1.0,viewport.size.y)
	var half := float(pose.half)
	if not pose.get("pins",[]).is_empty():
		half *= 1.57
	camera.fov = pose.fov
	if pose.interior:
		camera.fov = clampf(rad_to_deg(2.0*atan(tan(deg_to_rad(camera.fov)*.5)*maxf(1.0,.83/maxf(.1,aspect)))),45.0,112.0)
	else:
		half *= maxf(1.0,.83/maxf(.1,aspect))
	var distance := half/tan(deg_to_rad(float(pose.fov))*.5)
	camera.position = pose.target + direction*distance
	camera.look_at(pose.target)
	marker.visible = pose.mark

func _sync_prep() -> void:
	if rehearsing:
		prep.text = "Stop rehearsal"
	else:
		prep.text = "Rehearse again" if warmed else "Rehearse all views"

func _stop_rehearsal() -> void:
	ticket += 1
	rehearsing = false
	_sync_prep()

func _rehearse() -> void:
	if rehearsing:
		_stop_rehearsal()
		return
	rehearsing = true
	var run := ticket
	var resume_slide := current
	var resume_view := shot_index
	_sync_prep()
	for index in slides.size():
		_show_slide(index,false)
		for view in slides[index].views.size():
			_frame(view,false)
			await get_tree().create_timer(.16).timeout
			if ticket != run or not active:
				return
	_show_slide(resume_slide,false)
	_frame(resume_view,false)
	warmed = true
	_stop_rehearsal()
	prep.tooltip_text = "Every slide and camera has been visited during this Studio session."
