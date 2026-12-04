extends CanvasLayer

signal close_requested
signal capture_requested

const StackShader = preload("res://photo_stack.gdshader")
const SHUTTERS := [0.001, 0.002, 0.004, 0.008, 0.0166667, 0.0333333, 0.0666667, 0.125, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0, 15.0]
const LENSES := [14.0, 20.0, 24.0, 28.0, 35.0, 50.0, 70.0, 85.0, 105.0, 135.0, 200.0]
const APERTURES := [1.4, 2.0, 2.8, 4.0, 5.6, 8.0, 11.0, 16.0, 22.0]
const ISO := [50, 100, 200, 400, 800, 1600, 3200, 6400]
const ND_STOPS := [0, 3, 6, 10]

var active := false
var playing := false
var capturing := false
var drone := false
var _camera: Camera3D
var _before_flight: Transform3D
var _flight_angles := Vector2.ZERO
var _flight_velocity := Vector3.ZERO
var _original_attributes: CameraAttributes
var _original_fov: float
var _exposure := CameraAttributesPractical.new()
var _lens: OptionButton
var _aperture: OptionButton
var _shutter: OptionButton
var _iso: OptionButton
var _filter: OptionButton
var _focus: SpinBox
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
	_flight_help = ui.label("Click the view to fly. WASD moves, Q/E changes altitude, Shift flies faster and Esc releases the mouse.",12)
	_flight_help.hide()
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
	_focus.max_value = 250.0
	_focus.step = 0.5
	_focus.value = 6.0
	_focus.suffix = "m"
	_focus.editable = false
	_focus.value_changed.connect(func(_value): _apply())
	rows.add_child(_row(ui, "Focus distance", _focus))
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
	active = true
	_camera.attributes = _exposure
	set_playing(false)
	_apply()
	show()

func finish() -> void:
	set_drone(false)
	_camera.attributes = _original_attributes
	_camera.fov = _original_fov
	active = false
	hide()

func set_drone(enabled: bool) -> void:
	if not active or drone == enabled or capturing:
		return
	drone = enabled
	_flight_velocity = Vector3.ZERO
	if drone:
		_before_flight = _camera.global_transform
		var forward := -_camera.global_basis.z
		_flight_angles = Vector2(atan2(-forward.x,-forward.z),asin(clampf(forward.y,-1.0,1.0)))
	else:
		_camera.global_transform = _before_flight
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	_drone_button.text = "Return to previous view" if drone else "Drone camera"
	_flight_help.visible = drone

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
