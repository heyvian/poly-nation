extends CanvasLayer

signal exited
signal fullscreen_requested
signal shot_selected(look: Dictionary)
signal replay_requested

const Graphics = preload("res://presentation_graphics.gd")
const Drone = preload("res://drone_camera.gd")
const VIEW_FILE := "user://presentation-views.cfg"

const INK := Color("#26322f")
const MUTED := Color("#53685f")

var active := false
var camera: Camera3D
var viewport: SubViewport
var stage: SubViewportContainer
var slides: Array = []
var main_view: Camera3D
var main_screen: CanvasLayer
var deck := Graphics.new()
var fullscreen_button: Button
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
var project_key := ""
var saved_views := ConfigFile.new()
var editing_view := false
var flight := Drone.new()
var view_controls: HBoxContainer
var drone_controls: HBoxContainer
var reset_view: Button
var view_help: Label
var view_hint: PanelContainer
var playback_row: HBoxContainer
var playback_label: Label
var replay: Button
var exchange_tags: Array[Label] = []
var dynamic_camera := false
var seated := false
var seat_drag := false
var manual_look := false
var head := Vector2.ZERO
var season_preparing := false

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
	sheet.add_theme_stylebox_override("panel",Graphics.panel(Graphics.PAPER,17.0))
	screen.add_child(sheet)
	var left := VBoxContainer.new()
	left.add_theme_constant_override("separation",10)
	sheet.add_child(left)
	var header := HBoxContainer.new()
	left.add_child(header)
	var brand := _label("Poly Nation",14,Graphics.MOSS)
	brand.autowrap_mode = TextServer.AUTOWRAP_OFF
	brand.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	header.add_child(brand)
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
	scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_RESERVE
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	left.add_child(scroll)
	var reading_margin := MarginContainer.new()
	reading_margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	reading_margin.add_theme_constant_override("margin_right",10)
	reading_margin.add_theme_constant_override("margin_bottom",5)
	scroll.add_child(reading_margin)
	deck.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	reading_margin.add_child(deck)
	deck.resized.connect(func(): deck.set_width(deck.size.x))
	deck.topic_requested.connect(func(id):
		for index in slides.size():
			if slides[index].id == id:
				_navigate(index)
				return)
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
	var tools := HBoxContainer.new()
	tools.add_theme_constant_override("separation",7)
	left.add_child(tools)
	prep.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tools.add_child(prep)
	fullscreen_button = ui.button("Full screen",func(): fullscreen_requested.emit())
	fullscreen_button.tooltip_text = "Toggle full-screen presentation · F11"
	_style_control(fullscreen_button)
	tools.add_child(fullscreen_button)

	var right := VBoxContainer.new()
	right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right.add_theme_constant_override("separation",0)
	screen.add_child(right)
	stage = SubViewportContainer.new()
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
	var lower_rows := VBoxContainer.new()
	lower.add_child(lower_rows)
	view_controls = HBoxContainer.new()
	lower_rows.add_child(view_controls)
	var live := _label("Live view",15,INK)
	live.autowrap_mode = TextServer.AUTOWRAP_OFF
	live.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	view_controls.add_child(live)
	viewpoint = OptionButton.new()
	_style_control(viewpoint)
	viewpoint.custom_minimum_size.y = 39
	viewpoint.clip_text = true
	viewpoint.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	viewpoint.custom_minimum_size.x = 70
	viewpoint.item_selected.connect(func(index):
		_stop_rehearsal()
		_frame(index))
	view_controls.add_child(viewpoint)
	var drone_button: Button = ui.button("Drone",_begin_drone)
	drone_button.tooltip_text = "Fly the live camera to compose a view for this slide."
	_style_control(drone_button)
	view_controls.add_child(drone_button)
	reset_view = ui.button("Reset",_reset_saved_view)
	reset_view.tooltip_text = "Remove this slide’s saved view and return to its fitted view."
	_style_control(reset_view)
	view_controls.add_child(reset_view)
	playback_row = HBoxContainer.new()
	lower_rows.add_child(playback_row)
	playback_label = _label("",13,MUTED)
	playback_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	playback_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	playback_row.add_child(playback_label)
	replay = ui.button("Replay",func(): replay_requested.emit())
	replay.tooltip_text = "Restart the current live sequence."
	_style_control(replay)
	playback_row.add_child(replay)
	playback_row.hide()
	drone_controls = HBoxContainer.new()
	lower_rows.add_child(drone_controls)
	var editing := _label("Frame this slide",15,INK)
	editing.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	editing.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	drone_controls.add_child(editing)
	var set_view: Button = ui.button("Set view",_save_drone_view)
	_style_control(set_view)
	drone_controls.add_child(set_view)
	var cancel: Button = ui.button("Cancel",_cancel_drone)
	_style_control(cancel)
	drone_controls.add_child(cancel)
	drone_controls.hide()
	view_hint = PanelContainer.new()
	view_hint.mouse_filter = Control.MOUSE_FILTER_IGNORE
	view_hint.add_theme_stylebox_override("panel",Graphics.panel(Color("#f5f5edeb"),9.0))
	stage.add_child(view_hint)
	view_hint.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	view_hint.offset_top = -63
	view_hint.offset_bottom = -12
	view_hint.offset_left = 12
	view_hint.offset_right = -12
	view_help = _label("",13,MUTED)
	view_help.mouse_filter = Control.MOUSE_FILTER_IGNORE
	view_help.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	view_hint.add_child(view_help)
	view_hint.hide()
	get_window().focus_exited.connect(func():
		seat_drag = false
		if editing_view:
			_release_drone_mouse())
	saved_views.load(VIEW_FILE)
	hide()

func configure(content: Array, initial: String, key: String, has_swing := false, district := false, has_exchange := false) -> void:
	_stop_rehearsal()
	project_key = key
	slides = content.duplicate(true)
	warmed = false
	topic.clear()
	current = 0
	for index in slides.size():
		_add_live_views(slides[index],has_swing,district,has_exchange)
		topic.add_item(str(slides[index].topic))
		if slides[index].id == initial:
			current = index

func _add_live_views(slide: Dictionary, has_swing: bool, district: bool, has_exchange: bool) -> void:
	var views: Array = slide.views
	if views.is_empty():
		return
	var base: Dictionary = views[0]
	match str(slide.id):
		"drTitle":
			_add_look(views,base,"Day into night",{"kind":"dusk","weather":"partly","minute":1215,"end":1380})
		"drSite":
			_add_look(views,base,"River edge · windy",{"weather":"windy","minute":960},true)
		"dr05":
			if district:
				_add_look(views,base,"Public realm · summer rain",{"season":"summer","weather":"precipitation","minute":795},true)
		"dr06":
			if has_swing:
				_add_look(views,base,"Tower swings · seated at night",{"kind":"swing","weather":"clear","minute":1425},true)
		"drParcel4":
			if district:
				_add_look(views,base,"Summer splash courts",{"season":"summer","weather":"clear","minute":835},true)
				_add_look(views,base,"Winter play · snowfall",{"season":"winter","weather":"precipitation","minute":740},true)
		"dr07":
			_add_look(views,base,"Arrival at night",{"weather":"clear","minute":1395},true)
		"drStructure":
			if has_exchange:
				_add_look(views,base,"Cassette exchange · axonometric timelapse",{"kind":"gantry","season":"summer","weather":"clear","minute":540},true)
				slide.blocks.push_front({"kind":"body","text":"Indicative exchange window of about 2–3 hours with the barge in place and the bay prepared. The live sequence compresses 2½ hours into 24 seconds."})

func _add_look(views: Array, base: Dictionary, label: String, conditions: Dictionary, primary := false) -> void:
	var shot := base.duplicate()
	shot.label = label
	shot.mark = false
	shot.erase("pins")
	shot.look = conditions
	views.insert(0 if primary else views.size(),shot)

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
	_end_drone()
	reset_playback_camera()
	set_playback_status("")
	active = false
	viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	hide()
	main_view.get_viewport().disable_3d = false
	main_screen.show()
	exited.emit()

func handle(event: InputEvent) -> void:
	if editing_view:
		if _handle_drone(event):
			get_viewport().set_input_as_handled()
			return
		if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
			return
	elif seated and _handle_seated(event):
		get_viewport().set_input_as_handled()
		return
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

func update(delta := 0.0) -> void:
	if editing_view and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and get_window().has_focus():
		flight.fly(camera,delta,Drone.controls(),Input.is_physical_key_pressed(KEY_SHIFT))
	if seated and not editing_view and get_window().has_focus():
		var turn := int(Input.is_physical_key_pressed(KEY_D))-int(Input.is_physical_key_pressed(KEY_A))
		if turn != 0:
			_look_seated(Vector2(turn*delta*1.22,0))
	if marker.visible:
		var target: Vector3 = pose.target
		marker.position = camera.unproject_position(target) - marker.size*.5
	for pin in pins.get_children():
		var target: Vector3 = pin.get_meta("target")
		var where := camera.unproject_position(target)
		pin.visible = not camera.is_position_behind(target) and Rect2(Vector2.ZERO,Vector2(viewport.size)).has_point(where)
		pin.position = where - pin.size*.5
	for tag in exchange_tags:
		if editing_view or not tag.has_meta("target"):
			tag.hide()
			continue
		var target: Vector3 = tag.get_meta("target")
		var point := camera.unproject_position(target)
		tag.position = point-Vector2(tag.size.x*.5,tag.size.y+6)
		tag.visible = not camera.is_position_behind(target) and Rect2(Vector2.ZERO,Vector2(viewport.size)).encloses(Rect2(tag.position,tag.size))

func _handle_seated(event: InputEvent) -> bool:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed and stage.get_global_rect().has_point(event.position):
			seat_drag = true
			return true
		if not event.pressed and seat_drag:
			seat_drag = false
			return true
	if event is InputEventMouseMotion and seat_drag:
		_look_seated(Vector2(event.relative.x,-event.relative.y)*0.004)
		return true
	return false

func _look_seated(change: Vector2) -> void:
	manual_look = true
	head = (head+change).clamp(Vector2(-1.7,-.90),Vector2(1.7,.75))

func reset_playback_camera() -> void:
	seated = false
	seat_drag = false
	manual_look = false
	dynamic_camera = false
	camera.projection = Camera3D.PROJECTION_PERSPECTIVE
	viewport.use_taa = main_view.get_viewport().use_taa
	viewport.msaa_3d = main_view.get_viewport().msaa_3d
	for tag in exchange_tags:
		tag.hide()
		tag.remove_meta("target")

func mark_exchange(loads: Array[Vector3]) -> void:
	for i in loads.size():
		if i == exchange_tags.size():
			var tag := _label("Incoming cassette" if i == 0 else "Outgoing cassette",13,Color.WHITE)
			tag.autowrap_mode = TextServer.AUTOWRAP_OFF
			tag.mouse_filter = Control.MOUSE_FILTER_IGNORE
			tag.add_theme_stylebox_override("normal",Graphics.panel(Color("#254035e8") if i==0 else Color("#763d21eb"),5.0))
			stage.add_child(tag)
			stage.move_child(tag,cover.get_index())
			exchange_tags.append(tag)
		exchange_tags[i].set_meta("target",loads[i])

func set_playback_status(text: String, can_replay := false) -> void:
	playback_label.text = text
	replay.visible = can_replay
	playback_row.visible = not text.is_empty() and not editing_view

func _style_control(control: Control) -> void:
	control.add_theme_color_override("font_focus_color",INK)
	control.add_theme_color_override("font_hover_color",INK)
	control.add_theme_color_override("font_hover_pressed_color",Color("#fcfcf9"))

func set_fullscreen(fullscreen: bool) -> void:
	fullscreen_button.text = "Exit full screen" if fullscreen else "Full screen"

func _navigate(index: int) -> void:
	_stop_rehearsal()
	_show_slide(index,true)

func _show_slide(index: int, animate: bool) -> void:
	_end_drone()
	current = clampi(index,0,slides.size()-1)
	var slide: Dictionary = slides[current]
	topic.select(current)
	previous.disabled = current == 0
	next.disabled = current == slides.size()-1
	position_label.text = "%d / %d" % [current+1,slides.size()]
	deck.show_slide(slide,deck.size.x)
	scroll.set_deferred("scroll_vertical",0)
	_refresh_views()
	_frame(0,animate)

func _views() -> Array:
	var slide: Dictionary = slides[current]
	var saved := _saved_view()
	return slide.views if saved.is_empty() else [saved]+slide.views

func _refresh_views() -> void:
	var views := _views()
	viewpoint.clear()
	for shot in views:
		viewpoint.add_item(shot.label)
	viewpoint.disabled = views.size() <= 1
	reset_view.visible = not _saved_view().is_empty()

func copy_project_views(key: String) -> Error:
	var previous := project_key
	project_key = key
	if key == previous or not saved_views.has_section(previous):
		return OK
	for id in saved_views.get_section_keys(previous):
		saved_views.set_value(key,id,saved_views.get_value(previous,id))
	var status := _save_views()
	if status != OK:
		saved_views = ConfigFile.new()
		saved_views.load(VIEW_FILE)
	return status

func _saved_view() -> Dictionary:
	var view: Variant = saved_views.get_value(project_key,str(slides[current].id),{})
	if not view is Dictionary or not view.get("transform") is Transform3D:
		return {}
	var lens: Variant = view.get("fov")
	if not (lens is float or lens is int):
		return {}
	var fov := float(lens)
	if not view.transform.is_finite() or not is_finite(fov) or fov < 1.0 or fov >= 179.0:
		return {}
	return {"transform":view.transform,"fov":fov,"label":"Saved view"}

func _save_views() -> Error:
	var pending := VIEW_FILE + ".%d.pending" % OS.get_process_id()
	var status := saved_views.save(pending)
	if status == OK:
		status = DirAccess.rename_absolute(pending,VIEW_FILE)
	if status != OK and FileAccess.file_exists(pending):
		DirAccess.remove_absolute(pending)
	return status

func _store_view(value: Variant) -> bool:
	var id := str(slides[current].id)
	var previous: Variant = saved_views.get_value(project_key,id,{})
	saved_views.set_value(project_key,id,value)
	if _save_views() != OK:
		saved_views.set_value(project_key,id,null if previous == {} else previous)
		_release_drone_mouse()
		view_help.text = "Studio couldn’t save this change. Try again."
		view_hint.show()
		return false
	warmed = false
	_sync_prep()
	return true

func _begin_drone() -> void:
	_stop_rehearsal()
	_stop_motion()
	editing_view = true
	seat_drag = false
	camera.projection = Camera3D.PROJECTION_PERSPECTIVE
	playback_row.hide()
	flight.start(camera)
	marker.hide()
	_clear_pins()
	view_controls.hide()
	drone_controls.show()
	_release_drone_mouse()

func _release_drone_mouse() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	flight.stop()
	if editing_view:
		view_help.text = "Click the live view to fly. Use WASD to move and Q/E to change height."
		view_hint.show()

func _end_drone() -> void:
	if editing_view:
		editing_view = false
		_release_drone_mouse()
		drone_controls.hide()
		view_controls.show()
	view_hint.hide()

func _cancel_drone() -> void:
	_end_drone()
	_frame(shot_index,false)

func _save_drone_view() -> void:
	if not _store_view({"transform":camera.global_transform,"fov":camera.fov}):
		return
	_end_drone()
	_refresh_views()
	_frame(0,false)

func _reset_saved_view() -> void:
	_stop_rehearsal()
	if not _store_view(null):
		return
	view_hint.hide()
	_refresh_views()
	_frame(0)

func _handle_drone(event: InputEvent) -> bool:
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		flight.look(camera,event.relative)
		return true
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and \
			stage.get_global_rect().has_point(event.position):
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		view_help.text = "WASD to move · Q/E for height · Shift to speed up · Enter to set · Esc to release"
		return true
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ESCAPE:
			if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
				_release_drone_mouse()
			else:
				_cancel_drone()
			return true
		if event.keycode in [KEY_ENTER,KEY_KP_ENTER] and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
			_save_drone_view()
			return true
	return false

func _label(text: String, size: int, color: Color) -> Label:
	var item := Label.new()
	item.text = text
	item.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	item.add_theme_font_size_override("font_size",size)
	item.add_theme_color_override("font_color",color)
	return item

func _frame(index: int, animate := true) -> void:
	var views := _views()
	if index < 0 or index >= views.size():
		return
	shot_index = index
	viewpoint.select(index)
	var shot: Dictionary = views[index]
	var destination := shot
	if not shot.has("transform"):
		var target := Vector3(shot.target[0],shot.target[1],shot.target[2])
		destination = {"target":target,"heading":Vector2(shot.az,shot.el),"half":float(shot.half),
			"fov":float(shot.get("fov",52)),"mark":shot.mark,"interior":shot.get("interior",false),
			"label":shot.label,"pins":shot.get("pins",[]),"look":shot.get("look",{})}
	_stop_motion()
	if not animate or pose.is_empty() or pose == destination:
		_commit_pose(destination)
		return
	marker.hide()
	_clear_pins()
	motion = create_tween()
	if not _can_fly(pose,destination):
		cover.modulate.a = 0
		cover.show()
		motion.tween_property(cover,"modulate:a",1.0,.15).set_trans(Tween.TRANS_SINE)
		motion.tween_callback(_commit_pose.bind(destination))
		motion.tween_property(cover,"modulate:a",0.0,.24).set_trans(Tween.TRANS_SINE)
		motion.tween_callback(cover.hide)
	else:
		var start := pose
		motion.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		motion.tween_method(func(weight: float): _set_pose(_between(start,destination,weight)),0.0,1.0,1.1)
		motion.tween_callback(_commit_pose.bind(destination))

func _commit_pose(destination: Dictionary) -> void:
	reset_playback_camera()
	_set_pose(destination)
	shot_selected.emit(destination.get("look",{}))

func _between(start: Dictionary, end: Dictionary, weight: float) -> Dictionary:
	return {"target":start.target.lerp(end.target,weight),
		"heading":Vector2(lerp_angle(start.heading.x,end.heading.x,weight),lerpf(start.heading.y,end.heading.y,weight)),
		"half":exp(lerpf(log(start.half),log(end.half),weight)),
		"fov":lerpf(start.fov,end.fov,weight),"mark":false,"interior":false,"label":""}

func _can_fly(start: Dictionary, end: Dictionary) -> bool:
	if not start.get("look",{}).is_empty() or not end.get("look",{}).is_empty():
		return false
	if start.has("transform") or end.has("transform") or start.interior or end.interior or \
			not start.get("pins",[]).is_empty() or not end.get("pins",[]).is_empty():
		return false
	if _eye(start).distance_to(_eye(end))>165.0:
		return false
	var space := camera.get_world_3d().direct_space_state
	var prior := _eye(start)
	for sample in range(1,13):
		var eye := _eye(_between(start,end,sample/12.0))
		if not space.intersect_ray(PhysicsRayQueryParameters3D.create(prior,eye)).is_empty():
			return false
		# Keep the flythrough outside canopy, guard and bank surfaces.
		var clearance := PhysicsRayQueryParameters3D.create(eye+Vector3.UP*.35,eye-Vector3.UP*.65)
		if not space.intersect_ray(clearance).is_empty():
			return false
		prior = eye
	return true

func _eye(frame: Dictionary) -> Vector3:
	var heading: Vector2 = frame.heading
	var direction := Vector3(cos(heading.x)*cos(heading.y),sin(heading.y),sin(heading.x)*cos(heading.y))
	var aspect := float(viewport.size.x)/maxf(1.0,viewport.size.y)
	var half := float(frame.half)
	if not frame.get("pins",[]).is_empty():
		half *= 1.57
	if not frame.interior:
		half *= maxf(1.0,.83/maxf(.1,aspect))
	return frame.target + direction*(half/tan(deg_to_rad(float(frame.fov))*.5))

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
	if pose.is_empty() or not active or editing_view or dynamic_camera:
		return
	camera.fov = pose.fov
	if pose.has("transform"):
		camera.global_transform = pose.transform
		marker.hide()
		return
	var aspect := float(viewport.size.x)/maxf(1.0,viewport.size.y)
	if pose.interior:
		camera.fov = clampf(rad_to_deg(2.0*atan(tan(deg_to_rad(camera.fov)*.5)*maxf(1.0,.83/maxf(.1,aspect)))),45.0,112.0)
	camera.position = _eye(pose)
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
	while season_preparing:
		await get_tree().create_timer(.16).timeout
		if ticket != run or not active:
			return
	for index in slides.size():
		_show_slide(index,false)
		for view in _views().size():
			_frame(view,false)
			await get_tree().create_timer(.16).timeout
			if ticket != run or not active:
				return
	_show_slide(resume_slide,false)
	_frame(resume_view,false)
	warmed = true
	_stop_rehearsal()
	prep.tooltip_text = "Every slide and camera has been visited during this Studio session."
