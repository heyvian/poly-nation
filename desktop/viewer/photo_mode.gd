extends CanvasLayer

signal close_requested
signal capture_requested
signal save_requested
signal print_requested(dimensions: Vector2i, dpi: int)

const StackShader = preload("res://photo_stack.gdshader")
const Glazing = preload("res://glazing.gdshader")
const SiteLightPools = preload("res://site_light_pools.gdshader")
const Drone = preload("res://drone_camera.gd")
const SHUTTERS := [0.001, 0.002, 0.004, 0.008, 0.0166667, 0.0333333, 0.0666667, 0.125, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0, 15.0, 30.0]
const LENSES := [14.0, 20.0, 24.0, 28.0, 35.0, 50.0, 70.0, 85.0, 105.0, 135.0, 200.0]
const APERTURES := [1.4, 2.0, 2.8, 4.0, 5.6, 8.0, 11.0, 16.0, 22.0]
const ISO := [50, 100, 200, 400, 800, 1600, 3200, 6400]
const ND_STOPS := [0, 3, 6, 10]
const ADJUSTMENT_RADIUS := 3.0
const PRINT_PIXEL_LIMIT := 48000000
const PAPER := Color("#edf3e9")
const MUTED := Color("#becfc4")
const ACCENT := Color("#e4edba")

var active := false
var playing := false
var capturing := false
var drone := false
var picking_focus := false
var review_image: Image
var _camera: Camera3D
var _pov: Transform3D
var _offset := Vector3.ZERO
var _look_offset := Vector2.ZERO
var _flight := Drone.new()
var _original_attributes: CameraAttributes
var _original_fov: float
var _original_projection: int
var _exposure := CameraAttributesPractical.new()
var _lens: OptionButton
var _aperture: OptionButton
var _shutter: OptionButton
var _iso: OptionButton
var _filter: OptionButton
var _focus: SpinBox
var _pick_focus: Button
var _depth: CheckButton
var _play: Button
var _drone_button: Button
var _flight_help: Label
var _notice: Label
var _layout: Control
var _panel: PanelContainer
var _bar: PanelContainer
var _take: Button
var _review: PanelContainer
var _preview: TextureRect
var _photo_size: Label
var _review_status: Label
var _review_save: Button
var _print_width: SpinBox
var _print_dpi: SpinBox
var _print_summary: Label
var _print_status: Label
var _print_button: Button
var _print_busy := false

func build(ui: Node, camera: Camera3D) -> void:
	_camera = camera
	layer = 4
	_layout = Control.new()
	_layout.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_layout)
	_panel = PanelContainer.new()
	_panel.theme = _photo_theme(ui)
	_panel.set_anchors_and_offsets_preset(Control.PRESET_LEFT_WIDE)
	_panel.offset_left = 20
	_panel.offset_right = 374
	_panel.offset_top = 20
	_panel.add_theme_stylebox_override("panel",_surface(ui,"#172a22f5","#456155",16))
	_layout.add_child(_panel)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.follow_focus = true
	_panel.add_child(scroll)
	var rows := VBoxContainer.new()
	rows.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	rows.add_theme_constant_override("separation",8)
	scroll.add_child(rows)
	rows.add_child(ui.label("Photo mode",28,PAPER))
	var camera_actions := HBoxContainer.new()
	camera_actions.add_theme_constant_override("separation",8)
	rows.add_child(camera_actions)
	_drone_button = ui.button("Drone camera", func(): set_drone(not drone))
	_drone_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	camera_actions.add_child(_drone_button)
	var reset: Button = ui.button("Reset to POV",reset_pov)
	reset.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	camera_actions.add_child(reset)
	rows.add_child(_section(ui,"Lens and exposure"))
	_lens = _choice(ui, rows, "Lens", LENSES.map(func(mm): return "%d mm" % int(mm)), 3)
	_aperture = _choice(ui, rows, "Aperture", APERTURES.map(func(f): return "f/" + str(f)), 4)
	_shutter = _choice(ui, rows, "Shutter", ["1/1000 s", "1/500 s", "1/250 s", "1/125 s", "1/60 s", "1/30 s",
		"1/15 s", "1/8 s", "1/4 s", "1/2 s", "1 s", "2 s", "4 s", "8 s", "15 s", "30 s"], 3)
	_iso = _choice(ui, rows, "ISO", ISO.map(func(n): return str(n)), 1)
	_filter = _choice(ui, rows, "ND filter", ["Off","3 stops","6 stops","10 stops"], 0)
	rows.add_child(_section(ui,"Focus"))
	_depth = CheckButton.new()
	_depth.text = "Depth of field"
	_depth.custom_minimum_size.y = 38
	_depth.toggled.connect(func(_value): _apply())
	rows.add_child(_depth)
	_focus = SpinBox.new()
	_focus.min_value = 0.5
	_focus.max_value = _camera.far
	_focus.step = 0.1
	_focus.value = 6.0
	_focus.suffix = "m"
	_focus.alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_focus.editable = false
	_focus.value_changed.connect(func(_value): _apply())
	rows.add_child(_row(ui, "Focus distance", _focus))
	_pick_focus = ui.button("Pick focus point", func(): set_focus_pick(not picking_focus))
	rows.add_child(_pick_focus)
	_flight_help = ui.label("",14,MUTED)
	rows.add_child(_flight_help)
	_build_print_controls(ui,rows)
	_build_actions(ui)
	_build_review(ui)
	hide()
	_resize()
	get_viewport().size_changed.connect(_resize)

func _surface(ui: Node, fill: String, edge: String, padding: float) -> StyleBoxFlat:
	var surface: StyleBoxFlat = ui.box_style(fill,padding)
	surface.set_corner_radius_all(8)
	surface.set_border_width_all(1)
	surface.border_color = Color(edge)
	return surface

func _photo_theme(ui: Node) -> Theme:
	var theme: Theme = ui.make_theme()
	theme.default_font_size = 17
	theme.set_type_variation("PhotoPrimary","Button")
	var states := {"normal":"#293e34","hover":"#395446","pressed":"#456656","disabled":"#23342c"}
	var primary := {"normal":"#e4edba","hover":"#f3f7dc","pressed":"#c9d89d","disabled":"#425647"}
	var focus := _surface(ui,"#00000000","#e8c878",8)
	focus.set_border_width_all(2)
	for type in ["Button","OptionButton","CheckButton","LineEdit","PhotoPrimary"]:
		var is_primary: bool = type == "PhotoPrimary"
		var colors := primary if is_primary else states
		for state in colors:
			theme.set_stylebox(state,type,_surface(ui,colors[state],"#4b6457",8))
		theme.set_stylebox("read_only",type,_surface(ui,"#23342c","#4b6457",8))
		theme.set_stylebox("focus",type,focus)
		for key in ["font_color","font_focus_color","font_hover_color","font_hover_pressed_color","font_pressed_color"]:
			theme.set_color(key,type,Color("#1a2a20") if is_primary else PAPER)
		theme.set_color("font_disabled_color",type,Color("#a6b8ac"))
		theme.set_color("font_uneditable_color",type,Color("#a6b8ac"))
	theme.set_color("caret_color","LineEdit",ACCENT)
	theme.set_stylebox("panel","PopupMenu",_surface(ui,"#1a3026","#4b6457",5))
	theme.set_stylebox("hover","PopupMenu",_surface(ui,"#365343","#4b6457",4))
	theme.set_color("font_color","PopupMenu",PAPER)
	theme.set_color("font_hover_color","PopupMenu",PAPER)
	theme.set_color("font_disabled_color","PopupMenu",MUTED)
	return theme

func _section(ui: Node, title: String) -> Label:
	var label: Label = ui.label(title,16,ACCENT)
	label.custom_minimum_size.y = 26
	label.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	return label

func _primary(ui: Node, title: String, action: Callable) -> Button:
	var button: Button = ui.button(title,action)
	button.theme_type_variation = "PhotoPrimary"
	button.custom_minimum_size = Vector2(176,50)
	button.add_theme_font_size_override("font_size",19)
	return button

func _build_actions(ui: Node) -> void:
	_bar = PanelContainer.new()
	_bar.theme = _panel.theme
	_bar.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	_bar.offset_left = 20
	_bar.offset_right = -20
	_bar.offset_top = -92
	_bar.offset_bottom = -20
	_bar.add_theme_stylebox_override("panel",_surface(ui,"#172a22f5","#456155",10))
	_layout.add_child(_bar)
	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation",12)
	_bar.add_child(actions)
	_play = ui.button("Play time",func(): set_playing(not playing))
	_play.custom_minimum_size.x = 133
	actions.add_child(_play)
	_notice = ui.label("",15,MUTED)
	_notice.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_notice.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	actions.add_child(_notice)
	actions.add_child(ui.button("Exit photo mode",func(): close_requested.emit()))
	_take = _primary(ui,"Take photo  [F12]",func(): capture_requested.emit())
	var key := InputEventKey.new()
	key.keycode = KEY_F12
	var shortcut := Shortcut.new()
	shortcut.events = [key]
	_take.shortcut = shortcut
	actions.add_child(_take)

func _build_review(ui: Node) -> void:
	_review = PanelContainer.new()
	_review.theme = _panel.theme
	_review.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_review.add_theme_stylebox_override("panel",ui.box_style("#14231c",20))
	_layout.add_child(_review)
	var rows := VBoxContainer.new()
	rows.add_theme_constant_override("separation",12)
	_review.add_child(rows)
	var heading := HBoxContainer.new()
	rows.add_child(heading)
	var title: Label = ui.label("Photo preview",26,PAPER)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	heading.add_child(title)
	_photo_size = ui.label("",16,MUTED)
	_photo_size.autowrap_mode = TextServer.AUTOWRAP_OFF
	_photo_size.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	heading.add_child(_photo_size)
	_preview = TextureRect.new()
	_preview.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_preview.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_preview.size_flags_vertical = Control.SIZE_EXPAND_FILL
	rows.add_child(_preview)
	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation",8)
	rows.add_child(actions)
	_review_status = ui.label("",16,MUTED)
	_review_status.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_review_status.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	actions.add_child(_review_status)
	actions.add_child(ui.button("Back to camera",close_review))
	_review_save = _primary(ui,"Save photo…",func(): save_requested.emit())
	actions.add_child(_review_save)
	_review.hide()

func show_review(image: Image) -> void:
	review_image = image
	_preview.texture = ImageTexture.create_from_image(image)
	_photo_size.text = "%d × %d · PNG" % [image.get_width(),image.get_height()]
	_review_status.text = ""
	_panel.hide()
	_bar.hide()
	_review.show()
	_review_save.grab_focus()

func close_review() -> void:
	review_image = null
	_preview.texture = null
	_review.hide()
	_panel.show()
	_bar.show()

func review_status(message: String) -> void:
	_review_status.text = message

func _resize() -> void:
	var viewport_size := get_viewport().get_visible_rect().size
	var pixels := Vector2(get_window().size) / viewport_size
	# Keep the text and the pinned actions usable when the game's canvas shrinks.
	var zoom := clampf(.60/maxf(.1,minf(pixels.x,pixels.y)),1.0,1.5)
	scale = Vector2.ONE * zoom
	_layout.size = viewport_size / zoom
	_panel.offset_bottom = minf(-106.0,668.0-_layout.size.y)
	_update_print_controls()

func _build_print_controls(ui: Node, rows: VBoxContainer) -> void:
	rows.add_child(_section(ui,"Print resolution"))
	_print_width = SpinBox.new()
	_print_width.min_value = 1
	_print_width.max_value = 64
	_print_width.step = .1
	_print_width.value = 24.0
	_print_width.suffix = "in"
	rows.add_child(_row(ui,"Print width",_print_width))
	_print_dpi = SpinBox.new()
	_print_dpi.min_value = 72
	_print_dpi.max_value = 600
	_print_dpi.step = 1
	_print_dpi.value = 300
	_print_dpi.suffix = "dpi"
	rows.add_child(_row(ui,"Resolution",_print_dpi))
	_print_summary = ui.label("",14,MUTED)
	rows.add_child(_print_summary)
	_print_button = ui.button("Render still to PNG…",func():
		print_requested.emit(_print_dimensions(),int(_print_dpi.value)))
	rows.add_child(_print_button)
	_print_status = ui.label("",14,MUTED)
	rows.add_child(_print_status)
	_print_width.value_changed.connect(func(_value): _update_print_controls())
	_print_dpi.value_changed.connect(func(_value): _update_print_controls())
	_update_print_controls()

func _print_dimensions() -> Vector2i:
	var preview := get_viewport().get_visible_rect().size
	var width := roundi(_print_width.value * _print_dpi.value)
	return Vector2i(width,roundi(width * preview.y / maxf(1.0,preview.x)))

func print_size_supported(size: Vector2i) -> bool:
	var device := RenderingServer.get_rendering_device()
	var limit := device.limit_get(RenderingDevice.LIMIT_MAX_TEXTURE_SIZE_2D) if device != null else 8192
	return size.x > 0 and size.y > 0 and size.x <= limit and size.y <= limit and size.x * size.y <= PRINT_PIXEL_LIMIT

func _update_print_controls() -> void:
	if _print_button == null:
		return
	var size := _print_dimensions()
	var supported := print_size_supported(size)
	_print_summary.text = "%d × %d px · %.1f × %.1f in" % [size.x,size.y,_print_width.value,size.y / _print_dpi.value]
	if not supported:
		_print_summary.text += "\nChoose a smaller size or DPI. Limit 48 megapixels and the GPU’s texture size."
	_print_button.disabled = _print_busy or not supported

func set_print_status(busy: bool, message: String) -> void:
	_print_busy = busy
	_print_status.text = message
	_update_print_controls()

func print_camera_settings() -> Dictionary:
	return {
		"transform": _camera.global_transform, "projection": _camera.projection, "fov": _camera.fov,
		"size": _camera.size, "keep_aspect": _camera.keep_aspect, "near": _camera.near, "far": _camera.far,
		"frustum_offset": _camera.frustum_offset, "h_offset": _camera.h_offset, "v_offset": _camera.v_offset,
		"cull_mask": _camera.cull_mask, "environment": _camera.environment,
		"attributes": _camera.attributes.duplicate() if _camera.attributes != null else null
	}

func render_print_frame(dimensions: Vector2i, settings: Dictionary) -> Image:
	var source := get_viewport()
	var target := SubViewport.new()
	target.world_3d = source.get_world_3d()
	target.size = dimensions
	target.render_target_update_mode = SubViewport.UPDATE_DISABLED
	target.scaling_3d_scale = 1.0
	# A still does not have motion history. Use the renderer's spatial filter
	# in the full-resolution output and leave the interactive AA mode alone.
	target.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA
	target.mesh_lod_threshold = source.mesh_lod_threshold
	add_child(target)
	var camera := Camera3D.new()
	target.add_child(camera)
	for key in settings:
		camera.set("global_transform" if key == "transform" else key, settings[key])
	camera.make_current()
	target.render_target_update_mode = SubViewport.UPDATE_ONCE
	await RenderingServer.frame_post_draw
	var image := target.get_texture().get_image()
	target.queue_free()
	return image

# PNG stores the intended print resolution as pixels per metre in pHYs.
# The file is encoded on the save worker with its own image and file handle.
static func write_print_png(image: Image, path: String, dpi: int) -> Error:
	var png := image.save_png_to_buffer()
	if png.size() <= 33:
		return ERR_CANT_CREATE
	var metres := roundi(dpi / .0254)
	var physical := PackedByteArray([112,72,89,115])
	for _axis in range(2):
		for shift in [24,16,8,0]:
			physical.append((metres >> shift) & 255)
	physical.append(1)
	var crc := 0xffffffff
	for byte in physical:
		crc ^= byte
		for _bit in range(8):
			crc = (crc >> 1) ^ (0xedb88320 if crc & 1 else 0)
	crc ^= 0xffffffff
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return FileAccess.get_open_error()
	file.store_buffer(png.slice(0,33))
	file.store_buffer(PackedByteArray([0,0,0,9]))
	file.store_buffer(physical)
	file.store_buffer(PackedByteArray([(crc >> 24) & 255,(crc >> 16) & 255,(crc >> 8) & 255,crc & 255]))
	file.store_buffer(png.slice(33))
	file.flush()
	return file.get_error()

func _row(ui: Node, title: String, control: Control) -> HBoxContainer:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation",10)
	var name: Label = ui.label(title,17,PAPER)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(name)
	control.custom_minimum_size = Vector2(128,38)
	row.add_child(control)
	return row

func _choice(ui: Node, rows: VBoxContainer, title: String, labels: Array, initial: int) -> OptionButton:
	var choice := OptionButton.new()
	for label in labels:
		choice.add_item(label)
	choice.select(initial)
	choice.item_selected.connect(func(_value): _apply())
	rows.add_child(_row(ui, title, choice))
	return choice

func start() -> void:
	_original_attributes = _camera.attributes
	_original_fov = _camera.fov
	_original_projection = _camera.projection
	_focus.max_value = _camera.far
	_pov = _camera.global_transform
	active = true
	_camera.projection = Camera3D.PROJECTION_PERSPECTIVE
	_camera.attributes = _exposure
	reset_pov()
	set_playing(false)
	_apply()
	show()

func finish() -> void:
	close_review()
	set_focus_pick(false)
	reset_pov()
	_camera.attributes = _original_attributes
	_camera.fov = _original_fov
	_camera.projection = _original_projection
	active = false
	hide()

func set_drone(enabled: bool) -> void:
	if not active or drone == enabled or capturing:
		return
	if not enabled:
		reset_pov()
		return
	drone = true
	_flight.start(_camera)
	_drone_button.text = "Exit drone camera"
	_flight_help.text = "Click the view to fly. WASD moves, Q/E changes height, Shift speeds up and Esc releases the mouse."

func reset_pov() -> void:
	if capturing:
		return
	drone = false
	_offset = Vector3.ZERO
	_look_offset = Vector2.ZERO
	_flight.stop()
	_camera.global_transform = _pov
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	set_focus_pick(false)
	_drone_button.text = "Drone camera"
	_flight_help.text = "Click the view to reframe. WASD moves, Q/E changes height and Esc releases the mouse."

func follow_pov(pov: Transform3D) -> void:
	_pov = pov
	if not drone and not capturing:
		_place_adjusted_pov()

func adjust(delta: float, controls: Vector3, fast: bool) -> void:
	if drone:
		fly(delta,controls,fast)
		return
	var step := controls.limit_length().rotated(Vector3.UP,_look_offset.x) * delta
	_offset = (_offset + step*(1.6 if fast else 0.65)).limit_length(ADJUSTMENT_RADIUS)
	_place_adjusted_pov()

func look(motion: Vector2) -> void:
	if drone:
		look_from_drone(motion)
		return
	var pitch := _pov.basis.get_euler().x
	_look_offset.x = wrapf(_look_offset.x-motion.x*0.0024,-PI,PI)
	if not is_zero_approx(motion.y):
		_look_offset.y = clampf(pitch+_look_offset.y-motion.y*0.0024,-Drone.PITCH_LIMIT,Drone.PITCH_LIMIT)-pitch
	_place_adjusted_pov()

func _place_adjusted_pov() -> void:
	if _look_offset == Vector2.ZERO and _offset == Vector3.ZERO:
		_camera.global_transform = _pov
		return
	var angle := _pov.basis.get_euler()
	var pitch := clampf(angle.x+_look_offset.y,-Drone.PITCH_LIMIT,Drone.PITCH_LIMIT) if _look_offset.y != 0.0 else angle.x
	var basis := Basis.from_euler(Vector3(pitch,angle.y+_look_offset.x,angle.z))
	_camera.global_transform = Transform3D(basis,_pov.origin+_offset.rotated(Vector3.UP,angle.y))

func set_focus_pick(enabled: bool) -> void:
	picking_focus = enabled
	_pick_focus.text = "Cancel focus picker" if enabled else "Pick focus point"
	Input.set_default_cursor_shape(Input.CURSOR_CROSS if enabled else Input.CURSOR_ARROW)
	if enabled:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		_notice.text = "Click a subject to set focus."
	else:
		_note()

func pick_focus_point(pixel: Vector2) -> void:
	var origin := _camera.project_ray_origin(pixel)
	var direction := _camera.project_ray_normal(pixel)
	var hit_point := Vector3.INF
	var nearest := _camera.far + 0.001
	# Cull with the renderer first so ride vehicles and furniture can be focused
	# even where the walking geometry has no corresponding collision surface.
	for id in RenderingServer.instances_cull_ray(origin,origin+direction*_camera.far,_camera.get_world_3d().scenario):
		var instance := instance_from_id(id) as MeshInstance3D
		if instance == null or instance.mesh == null or not instance.is_visible_in_tree():
			continue
		if instance.mesh.get_surface_count() == 1:
			var material := instance.get_active_material(0) as ShaderMaterial
			if material != null and material.shader == SiteLightPools:
				continue
			if material != null and material.shader == Glazing and float(material.get_shader_parameter("frosted")) < 0.5:
				continue
		var triangles := instance.mesh.generate_triangle_mesh()
		if triangles == null:
			continue
		var local := instance.global_transform.affine_inverse()
		var hit := triangles.intersect_ray(local*origin,(local.basis*direction).normalized())
		if hit.is_empty():
			continue
		var point: Vector3 = instance.global_transform*hit.position
		var distance := origin.distance_to(point)
		if distance < nearest:
			hit_point = point
			nearest = distance
	if not hit_point.is_finite():
		_notice.text = "Click a visible surface to focus."
		return
	focus_on(hit_point)

func focus_on(point: Vector3) -> void:
	var depth := -_camera.to_local(point).z
	_depth.set_pressed_no_signal(true)
	_focus.value = depth
	_apply()
	set_focus_pick(false)
	_notice.text = "Focused at %.1f m." % _focus.value

func fly(delta: float, controls: Vector3, fast: bool) -> void:
	_flight.fly(_camera,delta,controls,fast)

func look_from_drone(motion: Vector2) -> void:
	_flight.look(_camera,motion)

func set_playing(enabled: bool) -> void:
	playing = enabled
	_play.text = "Pause time" if playing else "Play time"
	_note()

func _note() -> void:
	_notice.text = "Time paused · Play time for light trails" if not playing else "Time playing · Camera locks for exposure"

func _apply() -> void:
	if not active:
		return
	var lens: float = LENSES[_lens.selected]
	var aperture: float = APERTURES[_aperture.selected]
	var shutter: float = SHUTTERS[_shutter.selected]
	_camera.fov = rad_to_deg(2.0*atan(24.0/(2.0*lens)))
	_exposure.exposure_multiplier = clampf(shutter/0.008 * pow(5.6/aperture, 2.0) *
		float(ISO[_iso.selected])/100.0 / pow(2.0,ND_STOPS[_filter.selected]),0.015,64.0)
	_focus.editable = _depth.button_pressed
	var subject := float(_focus.value)
	var hyperfocal := lens*lens/(aperture*0.03)/1000.0 + lens/1000.0
	var near := hyperfocal*subject/(hyperfocal+subject)
	_exposure.dof_blur_near_enabled = _depth.button_pressed
	_exposure.dof_blur_far_enabled = _depth.button_pressed and subject < hyperfocal
	_exposure.dof_blur_near_distance = near
	_exposure.dof_blur_near_transition = maxf(0.1, subject-near)
	_exposure.dof_blur_far_distance = hyperfocal*subject/maxf(0.05,hyperfocal-subject)
	_exposure.dof_blur_far_transition = maxf(0.2,_exposure.dof_blur_far_distance-subject)
	_exposure.dof_blur_amount = clampf(0.18 * 5.6/aperture * lens/50.0,0.025,0.42)

func exposure_duration() -> float:
	return SHUTTERS[_shutter.selected] if playing else 0.0

# Reuse two floating-point buffers so long exposures keep faint trails without
# rounding the running exposure to 8-bit colour after every frame.
func expose() -> Image:
	set_focus_pick(false)
	capturing = true
	hide()
	await RenderingServer.frame_post_draw
	var result := get_viewport().get_texture().get_image()
	var duration := exposure_duration()
	if result != null and not result.is_empty() and duration > 1.0/30.0:
		result = await _stack_exposure(result,duration)
	capturing = false
	if active:
		show()
	return result

func _stack_target(dimensions: Vector2i, hdr: bool) -> SubViewport:
	var target := SubViewport.new()
	target.size = dimensions
	target.use_hdr_2d = hdr
	target.disable_3d = true
	target.render_target_update_mode = SubViewport.UPDATE_DISABLED
	add_child(target)
	var rect := ColorRect.new()
	rect.size = Vector2(dimensions)
	var mixer := ShaderMaterial.new()
	mixer.shader = StackShader
	rect.material = mixer
	target.add_child(rect)
	return target

func _stack_exposure(first_frame: Image, duration: float) -> Image:
	var source := get_viewport()
	var dimensions := first_frame.get_size()
	var targets := [_stack_target(dimensions,true),_stack_target(dimensions,true)]
	first_frame.convert(Image.FORMAT_RGBA8)
	var current := ImageTexture.create_from_image(first_frame)
	var started := Time.get_ticks_usec()
	var sampled_at := 0.0
	var sample := 0
	var pending: ShaderMaterial
	while sampled_at < duration:
		await RenderingServer.frame_post_draw
		if pending != null:
			pending.set_shader_parameter("previous_frame",null)
			pending = null
		# One source frame per 1/30 s at most. A slower renderer still uses the
		# chosen shutter duration and weights each sample by elapsed time.
		var elapsed := minf(duration,(Time.get_ticks_usec()-started)*0.000001)
		if elapsed-sampled_at < 1.0/30.0 and elapsed < duration:
			continue
		var frame := source.get_texture().get_image()
		if frame == null or frame.is_empty() or frame.get_size() != dimensions:
			break
		frame.convert(Image.FORMAT_RGBA8)
		current.update(frame)
		var weight := elapsed-sampled_at
		var target: SubViewport = targets[sample%2]
		var mixer: ShaderMaterial = target.get_child(0).material
		mixer.set_shader_parameter("previous_frame",targets[1-sample%2].get_texture() if sample > 0 else null)
		mixer.set_shader_parameter("new_frame", current)
		mixer.set_shader_parameter("include_previous",sample > 0)
		mixer.set_shader_parameter("sample_fraction",weight/duration)
		target.render_target_update_mode = SubViewport.UPDATE_ONCE
		pending = mixer
		sample += 1
		sampled_at = elapsed
	if pending != null:
		await RenderingServer.frame_post_draw
		pending.set_shader_parameter("previous_frame",null)
	var result := first_frame
	if sample > 0:
		var output := _stack_target(dimensions,false)
		var mixer: ShaderMaterial = output.get_child(0).material
		mixer.set_shader_parameter("previous_frame",targets[(sample-1)%2].get_texture())
		mixer.set_shader_parameter("exposure_fraction",sampled_at/duration)
		output.render_target_update_mode = SubViewport.UPDATE_ONCE
		await RenderingServer.frame_post_draw
		result = output.get_texture().get_image()
		output.queue_free()
	for target in targets:
		target.queue_free()
	return result
