extends CanvasLayer

signal close_requested
signal capture_requested

const StackShader = preload("res://photo_stack.gdshader")
const Glazing = preload("res://glazing.gdshader")
const SHUTTERS := [0.001, 0.002, 0.004, 0.008, 0.0166667, 0.0333333, 0.0666667, 0.125, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0, 15.0]
const LENSES := [14.0, 20.0, 24.0, 28.0, 35.0, 50.0, 70.0, 85.0, 105.0, 135.0, 200.0]
const APERTURES := [1.4, 2.0, 2.8, 4.0, 5.6, 8.0, 11.0, 16.0, 22.0]
const ISO := [50, 100, 200, 400, 800, 1600, 3200, 6400]
const ND_STOPS := [0, 3, 6, 10]
const ADJUSTMENT_RADIUS := 3.0

var active := false
var playing := false
var capturing := false
var drone := false
var picking_focus := false
var _camera: Camera3D
var _pov: Transform3D
var _offset := Transform3D.IDENTITY
var _look_offset := Vector2.ZERO
var _flight_angles := Vector2.ZERO
var _flight_velocity := Vector3.ZERO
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

func build(ui: Node, camera: Camera3D) -> void:
	_camera = camera
	layer = 4
	var panel := PanelContainer.new()
	panel.theme = ui.make_theme()
	panel.set_anchors_and_offsets_preset(Control.PRESET_LEFT_WIDE)
	panel.offset_left = 16
	panel.offset_right = 295
	panel.offset_top = 16
	panel.add_theme_stylebox_override("panel", ui.panel_style(SIDE_LEFT))
	add_child(panel)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.follow_focus = true
	panel.add_child(scroll)
	var rows := VBoxContainer.new()
	rows.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	rows.add_theme_constant_override("separation", 7)
	scroll.add_child(rows)
	rows.add_child(ui.label("Photo mode", 23, Color("#294e3e")))
	_play = ui.button("Play time", func(): set_playing(not playing))
	rows.add_child(_play)
	_drone_button = ui.button("Drone camera", func(): set_drone(not drone))
	rows.add_child(_drone_button)
	rows.add_child(ui.button("Reset to POV", reset_pov))
	_flight_help = ui.label("",12)
	rows.add_child(_flight_help)
	_lens = _choice(ui, rows, "Lens", LENSES.map(func(mm): return "%d mm" % int(mm)), 3)
	_aperture = _choice(ui, rows, "Aperture", APERTURES.map(func(f): return "f/" + str(f)), 4)
	_shutter = _choice(ui, rows, "Shutter", ["1/1000 s", "1/500 s", "1/250 s", "1/125 s", "1/60 s", "1/30 s",
		"1/15 s", "1/8 s", "1/4 s", "1/2 s", "1 s", "2 s", "4 s", "8 s", "15 s"], 3)
	_iso = _choice(ui, rows, "ISO", ISO.map(func(n): return str(n)), 1)
	_filter = _choice(ui, rows, "ND filter", ["Off","3 stops","6 stops","10 stops"], 0)
	_depth = CheckButton.new()
	_depth.text = "Depth of field"
	_depth.toggled.connect(func(_value): _apply())
	rows.add_child(_depth)
	_focus = SpinBox.new()
	_focus.min_value = 0.5
	_focus.max_value = _camera.far
	_focus.step = 0.1
	_focus.value = 6.0
	_focus.suffix = "m"
	_focus.editable = false
	_focus.value_changed.connect(func(_value): _apply())
	rows.add_child(_row(ui, "Focus distance", _focus))
	_pick_focus = ui.button("Pick focus point", func(): set_focus_pick(not picking_focus))
	rows.add_child(_pick_focus)
	var actions := HBoxContainer.new()
	var take: Button = ui.button("Take photo", func(): capture_requested.emit())
	take.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	actions.add_child(take)
	actions.add_child(ui.button("Exit", func(): close_requested.emit()))
	rows.add_child(actions)
	_notice = ui.label("", 12)
	rows.add_child(_notice)
	hide()
	_resize(panel)
	get_viewport().size_changed.connect(_resize.bind(panel))

func _resize(panel: PanelContainer) -> void:
	var height := get_viewport().get_visible_rect().size.y
	panel.offset_bottom = minf(614.0,height-16.0)-height

func _row(ui: Node, title: String, control: Control) -> HBoxContainer:
	var row := HBoxContainer.new()
	var name: Label = ui.label(title)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(name)
	control.custom_minimum_size.x = 92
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
	_pov = _camera.global_transform
	active = true
	_camera.projection = Camera3D.PROJECTION_PERSPECTIVE
	_camera.attributes = _exposure
	reset_pov()
	set_playing(false)
	_apply()
	show()

func finish() -> void:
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
	_flight_velocity = Vector3.ZERO
	var forward := -_camera.global_basis.z
	_flight_angles = Vector2(atan2(-forward.x,-forward.z),asin(clampf(forward.y,-1.0,1.0)))
	_drone_button.text = "Exit drone camera"
	_flight_help.text = "Click the view to fly. WASD moves, Q/E changes altitude, Shift flies faster and Esc releases the mouse."

func reset_pov() -> void:
	if capturing:
		return
	drone = false
	_offset = Transform3D.IDENTITY
	_look_offset = Vector2.ZERO
	_flight_velocity = Vector3.ZERO
	_camera.global_transform = _pov
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	set_focus_pick(false)
	_drone_button.text = "Drone camera"
	_flight_help.text = "Click the view to adjust your shot. WASD moves, Q/E nudges the height and Esc releases the mouse."

func follow_pov(pov: Transform3D) -> void:
	_pov = pov
	if not drone:
		_camera.global_transform = _pov * _offset

func adjust(delta: float, controls: Vector3, fast: bool) -> void:
	if drone:
		fly(delta,controls,fast)
		return
	var step := controls.limit_length().rotated(Vector3.UP,_look_offset.x) * delta
	_offset.origin = (_offset.origin + step*(1.6 if fast else 0.65)).limit_length(ADJUSTMENT_RADIUS)
	_camera.global_transform = _pov * _offset

func look(motion: Vector2) -> void:
	if drone:
		look_from_drone(motion)
		return
	_look_offset.x -= motion.x*0.0024
	_look_offset.y = clampf(_look_offset.y-motion.y*0.0024,-1.45,1.45)
	_offset.basis = Basis.from_euler(Vector3(_look_offset.y,_look_offset.x,0.0))
	_camera.global_transform = _pov * _offset

func set_focus_pick(enabled: bool) -> void:
	picking_focus = enabled
	_pick_focus.text = "Cancel focus picker" if enabled else "Pick focus point"
	Input.set_default_cursor_shape(Input.CURSOR_CROSS if enabled else Input.CURSOR_ARROW)
	if enabled:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		_notice.text = "Click a subject in the viewport to set the focus distance."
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
		_notice.text = "No surface at that point. Click a visible subject."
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
	var direction := controls.limit_length().rotated(Vector3.UP,_flight_angles.x)
	_flight_velocity = _flight_velocity.lerp(direction*(28.0 if fast else 8.0),1.0-exp(-8.0*delta))
	_camera.global_position += _flight_velocity*delta

func look_from_drone(motion: Vector2) -> void:
	_flight_angles.x -= motion.x*0.0024
	_flight_angles.y = clampf(_flight_angles.y-motion.y*0.0024,-1.56,1.56)
	_camera.global_rotation = Vector3(_flight_angles.y,_flight_angles.x,0.0)

func set_playing(enabled: bool) -> void:
	playing = enabled
	_play.text = "Pause time" if playing else "Play time"
	_note()

func _note() -> void:
	_notice.text = "Play time for motion trails. Take photo saves a clean PNG." if not playing else "Time is running. Long shutters record moving light and scenery."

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

# Average the exposure in linear light. Each pair of textures is reused so a
# long shutter keeps only the current frame and the running exposure in memory.
func expose() -> Image:
	set_focus_pick(false)
	capturing = true
	hide()
	var source := get_viewport()
	var duration: float = SHUTTERS[_shutter.selected] if playing else 0.0
	var count := 1 if duration <= 1.0/30.0 else mini(32,ceili(duration*30.0)+1)
	var started := Time.get_ticks_usec()
	var target: SubViewport
	var mixer: ShaderMaterial
	var previous: ImageTexture
	var current: ImageTexture
	var result: Image
	for sample in range(count):
		if sample > 0:
			var wait := duration*sample/(count-1) - (Time.get_ticks_usec()-started)/1000000.0
			if wait > 0.0:
				await get_tree().create_timer(wait).timeout
		await RenderingServer.frame_post_draw
		var frame := source.get_texture().get_image()
		if frame == null or frame.is_empty():
			break
		frame.convert(Image.FORMAT_RGBA8)
		if sample == 0:
			result = frame
			if count == 1:
				break
			previous = ImageTexture.create_from_image(frame)
			target = SubViewport.new()
			target.size = frame.get_size()
			target.disable_3d = true
			target.render_target_update_mode = SubViewport.UPDATE_DISABLED
			add_child(target)
			var rect := ColorRect.new()
			rect.size = Vector2(target.size)
			mixer = ShaderMaterial.new()
			mixer.shader = StackShader
			rect.material = mixer
			target.add_child(rect)
			continue
		if frame.get_size() != target.size:
			break
		if current == null:
			current = ImageTexture.create_from_image(frame)
		else:
			current.update(frame)
		mixer.set_shader_parameter("previous_frame", previous)
		mixer.set_shader_parameter("new_frame", current)
		mixer.set_shader_parameter("weight", 1.0/(sample+1))
		target.render_target_update_mode = SubViewport.UPDATE_ONCE
		await RenderingServer.frame_post_draw
		result = target.get_texture().get_image()
		result.convert(Image.FORMAT_RGBA8)
		previous.update(result)
	if target != null:
		target.queue_free()
	capturing = false
	if active:
		show()
	return result
