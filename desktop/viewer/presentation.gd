extends CanvasLayer

signal exited
signal fullscreen_requested
signal shot_selected(look: Dictionary)
signal replay_requested
signal shared_save_requested(patch: Dictionary)
signal shared_retry_requested

const Graphics = preload("res://presentation_graphics.gd")
const Drone = preload("res://drone_camera.gd")
const Weather = preload("res://weather.gd")
const Seasons = preload("res://presentation_seasons.gd")
const SharedSettings = preload("res://presentation_sync.gd")

const INK := Color("#26322f")
const MUTED := Color("#53685f")

var active := false
var crit_handoff := false
var browser_playback := false
var exit_button: Button
var camera: Camera3D
var viewport: SubViewport
var stage: SubViewportContainer
var season_split := Seasons.new()
var slides: Array = []
var slide_conditions: Dictionary = {}
var main_view: Camera3D
var main_screen: CanvasLayer
var screen: Control
var sheet: PanelContainer
var live_column: VBoxContainer
var playback_panel: PanelContainer
var closing_menu: MenuButton
var closing_focus_panel: PanelContainer
var closing_focus_amount: HSlider
var closing_lens := CameraAttributesPractical.new()
var closing_subject := Vector3.ZERO
var closing_extent := 48.0
var panel_motion: Tween
var panel_reveal := 0.0
var deck := Graphics.new()
var fullscreen_button: Button
var scroll: ScrollContainer
var topic: OptionButton
var viewpoint: OptionButton
var transition: OptionButton
var departure: OptionButton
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
var flying := false
var ticket := 0
var rehearsing := false
var warmed := false
var fitted_slides: Array = []
var shared_settings := {}
var sync_status: Label
var editing_presentation := false
var editing_view := false
var flight := Drone.new()
var edit_button: Button
var save_settings: Button
var retry_sync: Button
var editor_panel: PanelContainer
var view_controls: HBoxContainer
var transition_controls: HFlowContainer
var drone_controls: VBoxContainer
var edit_lens: SpinBox
var edit_season: OptionButton
var edit_weather: OptionButton
var edit_fixed_time: CheckBox
var edit_time: HSlider
var edit_clock: Label
var season_status: Label
var reset_view: Button
var view_help: Label
var view_hint: PanelContainer
var playback_row: HBoxContainer
var playback_label: Label
var replay: Button
var adjust_split: Button
var split_controls: HFlowContainer
var split_position: HSlider
var split_auto: CheckBox
var split_angle: HSlider
var programme_legend: HFlowContainer
var exchange_tags: Array[Label] = []
var dynamic_camera := false
var seated := false
var seat_drag := false
var manual_look := false
var head := Vector2.ZERO
var season_preparing := false
var holding_view := false

func build(ui: Node, scene_camera: Camera3D) -> void:
	main_view = scene_camera
	main_screen = ui.get_child(0)
	layer = 12
	screen = Control.new()
	add_child(screen)
	screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	screen.theme = ui.make_theme()

	sheet = PanelContainer.new()
	sheet.add_theme_stylebox_override("panel",Graphics.panel(Graphics.PAPER,17.0))
	screen.add_child(sheet)
	sheet.anchor_right = 0.5
	sheet.anchor_bottom = 1.0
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
	header.add_child(ui.sound_button())
	exit_button = ui.button("Exit",close)
	header.add_child(exit_button)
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
	scroll.resized.connect(func(): deck.set_reading_height(scroll.size.y))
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
	edit_button = ui.button("Edit presentation",_toggle_editing)
	_style_control(edit_button)
	tools.add_child(edit_button)
	save_settings = ui.button("Save presentation",_save_options)
	_style_control(save_settings)
	save_settings.tooltip_text = "Save the split and closing focus to the shared presentation."
	tools.add_child(save_settings)
	retry_sync = ui.button("Retry sync",func(): shared_retry_requested.emit())
	_style_control(retry_sync)
	tools.add_child(retry_sync)
	sync_status = _label("",12,MUTED)
	left.add_child(sync_status)
	sync_status.hide()
	fullscreen_button = ui.button("Full screen",func(): fullscreen_requested.emit())
	fullscreen_button.tooltip_text = "Toggle full-screen presentation · F11"
	_style_control(fullscreen_button)
	tools.add_child(fullscreen_button)

	live_column = VBoxContainer.new()
	live_column.add_theme_constant_override("separation",0)
	screen.add_child(live_column)
	live_column.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	live_column.anchor_left = 0.5
	stage = SubViewportContainer.new()
	stage.stretch = true
	stage.clip_contents = true
	stage.size_flags_vertical = Control.SIZE_EXPAND_FILL
	stage.mouse_filter = Control.MOUSE_FILTER_IGNORE
	live_column.add_child(stage)
	viewport = SubViewport.new()
	viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	viewport.world_3d = main_view.get_world_3d()
	stage.add_child(viewport)
	camera = Camera3D.new()
	camera.current = true
	viewport.add_child(camera)
	season_split.build(stage,viewport)
	viewport.size_changed.connect(func():
		_apply_pose()
		season_split.frame(camera)
		if holding_view:
			viewport.render_target_update_mode = SubViewport.UPDATE_ONCE)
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
	editor_panel = PanelContainer.new()
	editor_panel.add_theme_stylebox_override("panel",Graphics.panel(Graphics.PAPER,10.0))
	stage.add_child(editor_panel)
	editor_panel.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	editor_panel.offset_left = 10
	editor_panel.offset_top = 10
	editor_panel.offset_right = -10
	var editor_rows := VBoxContainer.new()
	editor_panel.add_child(editor_rows)
	playback_panel = PanelContainer.new()
	playback_panel.add_theme_stylebox_override("panel",ui.panel_style(SIDE_TOP))
	live_column.add_child(playback_panel)
	var lower_rows := VBoxContainer.new()
	playback_panel.add_child(lower_rows)
	view_controls = HBoxContainer.new()
	editor_rows.add_child(view_controls)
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
	drone_button.tooltip_text = "Set a drone view, lens angle and lighting for this slide."
	_style_control(drone_button)
	view_controls.add_child(drone_button)
	reset_view = ui.button("Reset",_reset_saved_view)
	reset_view.tooltip_text = "Restore this slide’s fitted view and original lighting."
	_style_control(reset_view)
	view_controls.add_child(reset_view)
	transition_controls = HFlowContainer.new()
	transition_controls.add_theme_constant_override("h_separation",12)
	editor_rows.add_child(transition_controls)
	transition = _transition_choice("Arrival",["Fly","Fade"],false)
	transition.tooltip_text = "Used when the slide you’re leaving follows this slide’s arrival setting."
	departure = _transition_choice("Departure",["Use arrival","Fly","Fade"],true)
	departure.tooltip_text = "Fly or fade from this slide, or follow the destination slide’s arrival setting."
	programme_legend = HFlowContainer.new()
	programme_legend.add_theme_constant_override("h_separation",12)
	lower_rows.add_child(programme_legend)
	programme_legend.hide()
	playback_row = HBoxContainer.new()
	lower_rows.add_child(playback_row)
	playback_label = _label("",13,MUTED)
	playback_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	playback_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	playback_row.add_child(playback_label)
	replay = ui.button("Replay",func():
		_stop_motion()
		replay_requested.emit())
	replay.tooltip_text = "Restart the current live sequence."
	_style_control(replay)
	playback_row.add_child(replay)
	adjust_split = ui.button("Adjust split",func(): split_controls.visible = not split_controls.visible)
	_style_control(adjust_split)
	adjust_split.tooltip_text = "Move or rotate the line between summer and winter."
	playback_row.add_child(adjust_split)
	adjust_split.hide()
	split_controls = HFlowContainer.new()
	split_controls.add_theme_constant_override("h_separation",12)
	lower_rows.add_child(split_controls)
	split_auto = CheckBox.new()
	split_auto.text = "Auto sweep"
	split_auto.button_pressed = true
	split_auto.toggled.connect(season_split.set_auto_sweep)
	split_controls.add_child(split_auto)
	split_position = _split_slider("Position",8.0,92.0,50.0)
	split_angle = _split_slider("Angle",-35.0,35.0,0.0)
	var reset_split: Button = ui.button("Reset split",func():
		split_position.set_value_no_signal(50.0)
		split_angle.set_value_no_signal(0.0)
		split_auto.button_pressed = true
		season_split.set_cut(.5,0.0))
	_style_control(reset_split)
	split_controls.add_child(reset_split)
	split_controls.hide()
	playback_row.hide()
	drone_controls = VBoxContainer.new()
	editor_rows.add_child(drone_controls)
	var edit_actions := HBoxContainer.new()
	drone_controls.add_child(edit_actions)
	var editing := _label("Slide view",15,INK)
	editing.autowrap_mode = TextServer.AUTOWRAP_OFF
	editing.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	editing.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	edit_actions.add_child(editing)
	var set_view: Button = ui.button("Save view",_save_drone_view)
	_style_control(set_view)
	edit_actions.add_child(set_view)
	var cancel: Button = ui.button("Cancel",_cancel_drone)
	_style_control(cancel)
	edit_actions.add_child(cancel)
	var settings := HFlowContainer.new()
	drone_controls.add_child(settings)
	var lens_row := HBoxContainer.new()
	settings.add_child(lens_row)
	var lens_label := _label("Lens angle",13,INK)
	lens_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	lens_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	lens_row.add_child(lens_label)
	edit_lens = SpinBox.new()
	edit_lens.min_value = 1.0
	edit_lens.max_value = 178.9
	edit_lens.step = 0.1
	edit_lens.suffix = "°"
	edit_lens.tooltip_text = "Vertical field of view. A higher angle shows more of the scene."
	edit_lens.value_changed.connect(func(angle): camera.fov = angle)
	lens_row.add_child(edit_lens)
	edit_season = _editor_choice(settings,["Slide season","Summer","Winter"])
	edit_weather = _editor_choice(settings,["Slide weather"]+Weather.LABELS)
	var clock_row := HBoxContainer.new()
	drone_controls.add_child(clock_row)
	edit_fixed_time = CheckBox.new()
	edit_fixed_time.text = "Set time"
	edit_fixed_time.toggled.connect(func(_on): _preview_drone_conditions())
	clock_row.add_child(edit_fixed_time)
	edit_time = HSlider.new()
	edit_time.max_value = 1439
	edit_time.tooltip_text = "Local time in Calgary"
	edit_time.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	edit_time.value_changed.connect(func(_minute): _preview_drone_conditions())
	clock_row.add_child(edit_time)
	edit_clock = _label("",13,MUTED)
	edit_clock.custom_minimum_size.x = 43
	edit_clock.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	clock_row.add_child(edit_clock)
	season_status = _label("",13,MUTED)
	drone_controls.add_child(season_status)
	closing_menu = MenuButton.new()
	closing_menu.text = "Presentation"
	closing_menu.focus_mode = Control.FOCUS_ALL
	closing_menu.theme = screen.theme
	_style_control(closing_menu)
	closing_menu.add_theme_stylebox_override("normal",Graphics.panel(Graphics.PAPER,8.0))
	screen.add_child(closing_menu)
	closing_menu.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT,Control.PRESET_MODE_MINSIZE,14)
	closing_menu.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	closing_menu.grow_vertical = Control.GROW_DIRECTION_BEGIN
	closing_menu.offset_right = -12
	closing_menu.offset_bottom = -12
	var closing_actions := closing_menu.get_popup()
	for action in ["Previous slide","Edit presentation","Save presentation","Full screen","Exit presentation","Depth of field"]:
		closing_actions.add_item(action)
	closing_actions.id_pressed.connect(_closing_action)
	closing_menu.hide()
	closing_focus_panel = PanelContainer.new()
	closing_focus_panel.add_theme_stylebox_override("panel",Graphics.panel(Graphics.PAPER,10))
	screen.add_child(closing_focus_panel)
	closing_focus_panel.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT,Control.PRESET_MODE_MINSIZE,14)
	closing_focus_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	closing_focus_panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
	closing_focus_panel.offset_right = -12
	closing_focus_panel.offset_bottom = -65
	var focus_row := HBoxContainer.new()
	focus_row.add_theme_constant_override("separation",12)
	closing_focus_panel.add_child(focus_row)
	var focus_label := _label("Depth of field",14,INK)
	focus_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	focus_row.add_child(focus_label)
	closing_focus_amount = HSlider.new()
	closing_focus_amount.custom_minimum_size = Vector2(140,24)
	closing_focus_amount.max_value = 100.0
	closing_focus_amount.value = 35.0
	closing_focus_amount.accessibility_name = "Closing shot depth of field"
	closing_focus_amount.tooltip_text = "0 keeps the whole frame sharp."
	closing_focus_amount.value_changed.connect(func(_value: float): _focus_closing_shot())
	focus_row.add_child(closing_focus_amount)
	focus_row.add_child(ui.button("Save",_save_options))
	closing_focus_panel.hide()
	screen.resized.connect(func(): _reveal_panel(panel_reveal))
	_sync_edit_controls()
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
	hide()

func _editor_choice(parent: Control, labels: Array) -> OptionButton:
	var choice := OptionButton.new()
	_style_control(choice)
	for label in labels:
		choice.add_item(label)
	choice.item_selected.connect(func(_index): _preview_drone_conditions())
	parent.add_child(choice)
	return choice

func _transition_choice(caption: String, labels: Array, leaving: bool) -> OptionButton:
	var row := HBoxContainer.new()
	transition_controls.add_child(row)
	var label := _label(caption,13,INK)
	label.autowrap_mode = TextServer.AUTOWRAP_OFF
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	row.add_child(label)
	var choice := OptionButton.new()
	_style_control(choice)
	choice.custom_minimum_size.y = 39
	choice.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	for text in labels:
		choice.add_item(text)
	choice.item_selected.connect(func(index): _set_transition(index,leaving))
	row.add_child(choice)
	return choice

func _sync_edit_controls() -> void:
	edit_button.text = "Present" if editing_presentation else "Edit presentation"
	prep.visible = editing_presentation
	save_settings.visible = editing_presentation and not editing_view
	retry_sync.visible = editing_presentation and sync_status.visible and sync_status.text.begins_with("Saved locally")
	editor_panel.visible = editing_presentation
	view_controls.visible = not editing_view
	transition_controls.visible = not editing_view
	drone_controls.visible = editing_view
	var actions := closing_menu.get_popup()
	actions.set_item_text(1,edit_button.text)
	actions.set_item_disabled(2,not editing_presentation or editing_view)
	closing_menu.modulate.a = 1.0 if editing_presentation else 0.0

func _closing_action(action: int) -> void:
	match action:
		0: _navigate(current-1)
		1: _toggle_editing()
		2: _save_options()
		3: fullscreen_requested.emit()
		4: close()
		5: closing_focus_panel.visible = not closing_focus_panel.visible

func _reveal_panel(value: float) -> void:
	panel_reveal = value
	var stacked := browser_playback and screen.size.x < screen.size.y
	sheet.anchor_right = 1.0 if stacked else .5
	sheet.anchor_bottom = .54 if stacked else 1.0
	sheet.offset_left = 0.0 if stacked else -screen.size.x*.5*value
	sheet.offset_right = sheet.offset_left
	sheet.offset_top = -screen.size.y*.54*value if stacked else 0.0
	sheet.offset_bottom = sheet.offset_top
	live_column.anchor_left = 0.0 if stacked else .5*(1.0-value)
	live_column.anchor_top = .54*(1.0-value) if stacked else 0.0
	sheet.visible = value<1.0
	closing_menu.visible = value>=1.0

func _closing_layout(closing: bool, animate: bool) -> void:
	if panel_motion and panel_motion.is_valid():
		panel_motion.kill()
	playback_panel.visible = not closing
	if not closing:
		closing_focus_panel.hide()
	var reveal := 1.0 if closing else 0.0
	if not animate or is_equal_approx(panel_reveal,reveal):
		_reveal_panel(reveal)
		return
	panel_motion = create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	panel_motion.tween_method(_reveal_panel,panel_reveal,reveal,1.15)

func _toggle_editing() -> void:
	if editing_view:
		_cancel_drone()
	if rehearsing:
		_stop_rehearsal()
	editing_presentation = not editing_presentation
	_sync_edit_controls()

func configure(content: Array, initial: String, has_swing := false, district := false, has_exchange := false,
		winter := false, landmarks: Variant = null) -> void:
	_stop_rehearsal()
	var source: Variant = JSON.parse_string(FileAccess.get_file_as_string(Graphics.asset_file("assets/rationale/presentation-looks.json")))
	slide_conditions = source if source is Dictionary else {}
	# Existing projects may still contain the Occupation slide in their baked deck.
	slides = content.filter(func(slide: Dictionary): return slide.id != "dr07").duplicate(true)
	var selected := "dr08" if initial == "dr07" else initial
	_add_water_city_origin()
	_add_closing_slide()
	var review := slides.find_custom(func(slide: Dictionary): return slide.id == "dr12")
	if review >= 0:
		var slide: Dictionary = slides.pop_at(review)
		_refresh_review_slide(slide)
		slides.insert(slides.size()-1,slide)
	warmed = false
	topic.clear()
	current = 0
	for index in slides.size():
		slides[index].topic = _unnumbered_label(str(slides[index].topic))
		slides[index].eyebrow = _unnumbered_label(str(slides[index].get("eyebrow",slides[index].topic)))
		if slides[index].id == "drTitle":
			_refresh_cover_figure(slides[index])
		elif slides[index].id == "drSite":
			# Geographic north is +Z. Project it into the river diagram's PDF page axes.
			var page := preload("res://river_registration.gd").ground_to_page(landmarks)
			slides[index].river_north = rad_to_deg(atan2(page.y,-page.x))
		elif slides[index].id == "drAtrium":
			_refresh_atrium_sections(slides[index])
		elif slides[index].id == "dr05":
			_refresh_public_route(slides[index])
		elif slides[index].id == "dr03":
			_refresh_topology_figure(slides[index])
		elif slides[index].id == "dr06":
			_refresh_play_figure(slides[index])
		elif slides[index].id == "drParcel4":
			_refresh_season_figure(slides[index])
		elif slides[index].id == "dr09":
			_refresh_experiment_figure(slides[index])
		elif slides[index].id == "dr10":
			_refresh_firehall_figure(slides[index])
		elif slides[index].id == "drStructure":
			_pair_dock_drawings(slides[index])
		elif slides[index].id == "dr11":
			_refresh_materials_figure(slides[index])
		elif slides[index].id == "drEvolution":
			_refresh_design_record(slides[index])
		_add_live_views(slides[index],has_swing,district,has_exchange,winter)
		topic.add_item(str(slides[index].topic))
		if slides[index].id == selected:
			current = index
	fitted_slides = slides.duplicate(true)
	_load_shared_slides(selected)

func _add_closing_slide() -> void:
	if slides.is_empty() or slides.any(func(slide: Dictionary): return slide.id == "drClosing"):
		return
	# Reuse the fitted overview in older cached decks.
	var cover_index := slides.find_custom(func(slide: Dictionary): return slide.id == "drTitle")
	var views: Array = slides[maxi(0,cover_index)].views.duplicate(true)
	if views.size()>1 and cover_index>=0:
		views.reverse()
	slides.append({"id":"drClosing","topic":"Closing view","title":"Poly Nation","blocks":[],"views":views})

func _unnumbered_label(value: String) -> String:
	if value.length()>3 and value.left(2).is_valid_int() and value[2] == " ":
		return value.substr(3).trim_prefix("/ ")
	return value

func _refresh_review_slide(slide: Dictionary) -> void:
	if slide.blocks.any(func(block: Dictionary): return block.get("image") == "assets/rationale/review-play-and-change.webp"):
		return
	slide.topic = "Review question"
	slide.eyebrow = "Review question"
	slide.title = "What should I build in, and what should I leave open, so play can keep evolving as others shape Poly Nation?"
	slide.lead = "My favourite part of this project was making play part of how Poly Nation works."
	slide.blocks = [{"kind":"figure","image":"assets/rationale/review-play-and-change.webp",
		"description":"Axonometric of Poly Nation with the gantry ride in amber and replaceable plug-ins in plum. The shared gantry carries passengers and exchanges modules at the ring.",
		"text":"The same gantry carries riders and exchanges the plug-ins that future builders bring to the ring.",
		"credit":"Variation 609 · Fitted Parcel 4 axonometric."}]

func _refresh_experiment_figure(slide: Dictionary) -> void:
	if not slide.blocks.any(func(block: Dictionary): return block.kind == "flow"):
		return
	slide.lead = "I tested whether changing which docks the same modules occupied would change where people crossed paths."
	slide.blocks = [
		{"kind":"figure","image":"assets/rationale/pollination-experiments.webp",
			"description":"Matched five-minute placement trials. The 63-visitor pair scored 232.8 and 216.8. The 36-visitor pair scored 172.7 and 171.1.",
			"text":"Variation 609’s saved trial log. Within each pair, only the dock placement changed."},
		{"kind":"heading","text":"What changed"},
		{"kind":"body","text":"The new placement scored 6.9% lower in the 63-visitor pair and 0.9% lower in the 36-visitor pair. In the first pair, plaza and ride encounters contributed most of the lost points."},
		{"kind":"heading","text":"How I compared layouts"},
		{"kind":"body","text":"The search averages three matched seeds for each candidate. The allocation search instead trades modules against equivalent core area, keeping each programme’s total area fixed. The results drawn here are individual saved placement trials."}
	]

func _refresh_firehall_figure(slide: Dictionary) -> void:
	if not slide.blocks.any(func(block: Dictionary): return block.get("image") == "assets/rationale/firehall-plan.webp"):
		return
	slide.topic = "Marine Firehall"
	slide.eyebrow = "Marine Firehall"
	slide.title = "From the ring to the canal."
	slide.lead = "An enclosed crew link connects the ground-floor ring to a permanent workshop and covered rescue slips."
	slide.blocks = [
		{"kind":"figure","image":"assets/rationale/firehall-access-and-launch.webp",
			"description":"North-up plan showing the Marine Firehall, the enclosed crew link, the maintenance quay, the covered slips and the eastbound departure.",
			"text":"The crew approach meets the boats at the maintenance quay. The rescue craft banks east as it leaves the covered slip.",
			"credit":"Variation 609 · fitted to the supplied project at 104° in Parcel 4."},
		{"kind":"heading","text":"Crew access"},
		{"kind":"body","text":"The enclosed link takes crews directly from the ring to the dry work area. The working quay runs along the slips at water level."},
		{"kind":"heading","text":"Emergency departure"},
		{"kind":"body","text":"An amber bay beacon warns the crew as the door rises. The boat’s light bar flashes as the boat pulls clear, banks into the canal and heads east toward downtown."}
	]

func _pair_dock_drawings(slide: Dictionary) -> void:
	var index: int = slide.blocks.find_custom(func(block: Dictionary): return block.get("image") == "assets/rationale/dock-section.webp")
	if index < 0:
		return
	var section: Dictionary = slide.blocks[index]
	slide.blocks[index] = {"kind":"comparison","items":[section,
		{"kind":"figure","image":"assets/rationale/dock-module-plan.webp",
			"description":"Furnished Daycare module cut in plan, with the permanent ring, dock threshold and removable bay marked.",
			"text":"A different programme uses the same dock opening and collar.",
			"credit":"Variation 609 · Daycare at level 6, bay 11."}]}
	slide.blocks.insert(index+1,{"kind":"body","text":"1 Permanent ring · 2 Dock threshold · 3 Removable bay"})

func _refresh_materials_figure(slide: Dictionary) -> void:
	if not slide.blocks.is_empty() and slide.blocks[0].kind == "comparison":
		slide.blocks[0] = {"kind":"figure","image":"assets/rationale/materials-industrial-edge.webp",
			"description":"Poly Nation among the West Village paths, with a gantry track in the foreground and varied modules above the landscape.",
			"text":"Mixed module skins and exposed steel give the ring its industrial character above the West Village paths.",
			"credit":"Variation 609 · Parcel 4."}

func _refresh_cover_figure(slide: Dictionary) -> void:
	var image := "assets/rationale/cover-sketchbook.webp"
	if not FileAccess.file_exists(Graphics.asset_file(image)):
		return
	var cover := {"kind":"figure","image":image,"height_fraction":.60,"show_tooltip":false,
		"description":"Sex, Support and Safety overlap beside a faceted sketch whose coloured areas represent the five programmes in Variation 609."}
	slide.blocks = [cover] + slide.blocks.filter(func(block: Dictionary): return block.kind != "figure")

func _refresh_topology_figure(slide: Dictionary) -> void:
	var path := Graphics.asset_file("src/rationale-topology.js")
	if not FileAccess.file_exists(path):
		return
	var source := FileAccess.get_file_as_string(path).strip_edges()
	var flow: Variant = JSON.parse_string(source.trim_prefix("const MODULE_PLACEMENT = ").trim_suffix(";"))
	if not flow is Dictionary:
		return
	slide.title = flow.title
	slide.lead = flow.lead
	slide.blocks = [
		{"kind":"placement_flow","flow":flow},
		{"kind":"link","text":"Open the full placement diagram",
			"href":"assets/rationale/module-placement-flow.svg"}]

func _refresh_design_record(slide: Dictionary) -> void:
	if slide.blocks.any(func(block: Dictionary): return block.kind == "link"):
		return
	slide.title = "The design has a history I can return to."
	slide.lead = "I kept a record of Poly Nation’s design decisions as the building, site and landscape changed. I can follow the reasoning back to an early sketch, compare what changed, and pick up an earlier option when a new question comes up."
	slide.blocks = [
		{"kind":"link","text":"Open the illustrated design record","href":"https://heyvian.github.io/poly-nation/Design_Record.html"},
		{"kind":"comparison","items":[
			{"kind":"figure","image":"assets/rationale/phase-two-site.webp","text":"The early canal plan held two linked clusters."},
			{"kind":"figure","image":"assets/rationale/assembly-axo.webp","text":"The studies separated the permanent ring from the modules it could exchange."},
			{"kind":"figure","image":"assets/rationale/current-site.webp","text":"The Parcel 4 model brought the building, gantry and public landscape together."}]}
	]

func _refresh_atrium_sections(slide: Dictionary) -> void:
	# Replace the old illustration and narration in cached decks while keeping their fitted shots.
	if not slide.blocks.any(func(block: Dictionary): return block.get("image") == "assets/rationale/atrium-section.webp"):
		return
	slide.lead = "The glazed atrium is an enclosed, semi-conditioned public room. The exposed galleries around the programme rooms share its air."
	slide.blocks = [
		{"kind":"figure", "image":"assets/rationale/atrium-canal-section.webp",
			"description":"Section A–A along the canal, from the glazed atrium to the mooring dock.",
			"text":"The public walk passes through a glazed threshold and down to the open-air mooring dock."},
		{"kind":"figure", "image":"assets/rationale/atrium-canal-cross-section.webp",
			"description":"Section B–B, perpendicular to A–A, through the dock and canal bank.",
			"text":"The perpendicular cut shows the canal banks and the dock below the exposed galleries.",
			"credit":"Variation 609 · Enclosed atrium study in Parcel 4."},
		{"kind":"heading", "text":"A shared climate"},
		{"kind":"body", "text":"The glazed canopy brings daylight into the full-height atrium. Background heat tempers the walks and exposed galleries, while the rooms off those galleries have their own indoor conditions."},
		{"kind":"heading", "text":"Down to the canal"},
		{"kind":"body", "text":"The dock stair extends the public route from the sheltered atrium to the water’s edge."}
	]

func _refresh_public_route(slide: Dictionary) -> void:
	if not slide.blocks.any(func(block: Dictionary): return block.get("image") == "assets/rationale/walk-plan.webp"):
		return
	slide.title = "A daily route through Poly Nation."
	slide.lead = "One of West Village’s main paths passes through both public lobbies and the atrium. Poly Nation is a destination and part of the daily commute."
	slide.blocks = [
		{"kind":"figure", "image":"assets/rationale/atrium-public-route.webp",
			"description":"Ground-floor plan tracing the district path through both lobbies and past the planned public washrooms.",
			"text":"The highlighted path connects the district on both sides and passes the planted filters and ground-floor Infinite Rinse.",
			"credit":"Variation 609 · Ground-floor route and washroom study."},
		{"kind":"heading", "text":"Part of the commute"},
		{"kind":"body", "text":"The path takes people through the sheltered atrium on their way across the site. The same doors also welcome people coming to spend time in the building."},
		{"kind":"heading", "text":"Reasons to stop"},
		{"kind":"body", "text":"People can pause beside the planted filters. Both lobbies signpost all-gender washrooms off the ground-floor Infinite Rinse corridor."}
	]

func _refresh_play_figure(slide: Dictionary) -> void:
	if slide.blocks.is_empty() or slide.blocks[0].kind != "comparison":
		return
	slide.lead = "At Parcel 4, the structures that carry freight, water and people also make room for play."
	slide.blocks = [
		{"kind":"figure", "image":"assets/rationale/parcel-4-play.webp",
			"description":"Axonometric drawing connecting six rides to the site’s infrastructure.",
			"text":"Six rides fit into the working landscape of Parcel 4.",
			"credit":"Variation 609 · Fitted rides and schematic water power."},
		{"kind":"heading", "text":"Freight rails, river current and canal banks"},
		{"kind":"body", "text":"The gantry carries passengers between module exchanges. The Ferris wheel takes its motion from paddles in the Bow River. Ocean Motion hangs over a canal, with its supports on opposite banks."},
		{"kind":"heading", "text":"Paths, rooms and roof"},
		{"kind":"body", "text":"The roller coaster crosses above the public paths. The waterslide joins two Infinite Rinse rooms, and the tower swings board at the greenhouse ridge."}
	]

func _refresh_season_figure(slide: Dictionary) -> void:
	# Cached project geometry keeps its fitted shot and uses the installed study.
	slide.title = "One route through two seasons."
	slide.lead = "The promenade, shelter and dock keep their place. Water, ice and snow change how people stop and play along the way."
	slide.blocks = [
		{"kind":"figure", "image":"assets/rationale/parcel-4-season-section.webp",
			"description":"Aligned public-edge sections show the summer splash court and open dock above the winter ice court, cleared route, solar-assisted cattail heater and warming bench.",
			"text":"Seasonal sections through the public edge. The court changes use while the same promenade and shelter keep the canal accessible in the design study."},
		{"kind":"heading", "text":"Stay outside longer"},
		{"kind":"body", "text":"A solar thermal collector supplements Infinite Rinse’s hot-water supply to each court’s cattail heater in winter. In summer a separate clean-water circuit feeds cooling mist at the courts and along the public paths."},
		{"kind":"heading", "text":"Keep the route open"},
		{"kind":"body", "text":"Snow collects beside cleared paths and on the shelter roof. Glazed terrace enclosures and shielded lights support sheltered stops after dark."}
	]

func _add_water_city_origin() -> void:
	# Existing projects keep their fitted views and load this new chapter from the installed deck.
	if slides.any(func(slide: Dictionary): return slide.id == "drWaterCity"):
		return
	var site := slides.find_custom(func(slide: Dictionary): return slide.id == "drSite")
	if site < 0:
		return
	var source := FileAccess.get_file_as_string(Graphics.asset_file("src/rationale-origins.js")).strip_edges()
	if source.is_empty():
		return
	var origin: Variant = JSON.parse_string(source.trim_prefix("const WATER_CITY_ORIGIN = ").trim_suffix(";"))
	if not origin is Dictionary:
		return
	var site_views: Array = slides[site].views
	var related := site_views.filter(func(shot: Dictionary): return shot.label in [
		"Paired cattail in-pipes and river edge", "Filtration beds and public walk"])
	origin.views = (site_views if related.is_empty() else related).duplicate(true)
	slides.insert(site,origin)

func _add_live_views(slide: Dictionary, has_swing: bool, district: bool, has_exchange: bool, winter: bool) -> void:
	var views: Array = slide.views
	if views.is_empty():
		return
	var conditions: Dictionary = slide_conditions.get(str(slide.id),{})
	for shot in views:
		if not conditions.is_empty() and not shot.has("look"):
			shot.look = conditions
	var base: Dictionary = views[0]
	match str(slide.id):
		"drTitle":
			_add_look(views,base,"Day into night",{"kind":"dusk","season":"summer","weather":"partly","minute":1215,"end":1380})
		"dr01":
			base.half = float(base.half)*1.45
		"dr02":
			# Lead with the full ring so the core rooms and modules are visible together.
			if views.size() > 1:
				var overview: Dictionary = views[1]
				overview.label = "Programme allocation · ring overview"
				overview.half = float(overview.half)*1.22
				overview.el = .68
				views.push_front(views.pop_at(1))
		"dr06":
			if has_swing:
				_add_look(views,base,"Tower swings · clear summer night",slide_conditions.get("swingRide",{}),true)
		"dr09":
			if base.label == "Galleries, bridges and entrances in plan":
				base.label = "Dock placement study"
				base.half = float(base.half)*1.28
				base.el = .84
		"drParcel4":
			if district:
				base.label = "Summer splash courts"
				_add_look(views,base,"Winter play · snowfall",slide_conditions.get("winterCourt",{}))
				_add_look(views,base,"Summer and winter · split view",
					slide_conditions.get("seasonComparison",{}),true)
				views[0].el = minf(float(base.el),.27)
		"drStructure":
			if has_exchange:
				_add_look(views,base,"Module exchange · seasonal timelapse",
					{"kind":"gantry","season":"winter" if winter else "summer","weather":"clear","minute":540},true)
				slide.blocks.push_front({"kind":"body","text":"Two summer deliveries alternate between barge and blimp, followed by a winter blimp exchange. Each exchange shows 2½ modeled hours in 24 seconds. Between installs, the view takes a lap aboard the gantry."})

func _add_look(views: Array, base: Dictionary, label: String, conditions: Dictionary, primary := false) -> void:
	var shot := base.duplicate()
	shot.label = label
	shot.mark = false
	shot.erase("pins")
	shot.look = conditions
	views.insert(0 if primary else views.size(),shot)

func set_crit_handoff(enabled: bool) -> void:
	crit_handoff = enabled
	exit_button.text = "Return to Crit Desk" if enabled else "Exit"
	closing_menu.get_popup().set_item_text(4,"Return to Crit Desk" if enabled else "Exit presentation")
	_sync_navigation()

func set_crit_stream(enabled: bool) -> void:
	browser_playback = enabled
	season_split.set_streamed(enabled)
	if active and not season_split.visible and not holding_view:
		viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED if enabled else SubViewport.UPDATE_ALWAYS
	fullscreen_button.visible = not enabled
	closing_menu.get_popup().set_item_disabled(3,enabled)
	_reveal_panel(panel_reveal)

func request_stream_frame() -> void:
	if season_split.visible:
		season_split.request_stream_frame()
	elif not holding_view:
		viewport.render_target_update_mode = SubViewport.UPDATE_ONCE

func _sync_navigation() -> void:
	previous.disabled = current == 0
	next.disabled = current == slides.size()-1 and not crit_handoff
	next.text = "Return to Crit Desk" if crit_handoff and current == slides.size()-1 else "Next →"

func open(from_crit := false) -> void:
	if slides.is_empty() or active:
		return
	active = true
	set_crit_handoff(from_crit)
	editing_presentation = false
	_sync_edit_controls()
	camera.far = main_view.far
	camera.near = main_view.near
	var main := main_view.get_viewport()
	viewport.use_taa = main.use_taa
	viewport.msaa_3d = main.msaa_3d
	viewport.screen_space_aa = main.screen_space_aa
	viewport.scaling_3d_mode = main.scaling_3d_mode
	viewport.scaling_3d_scale = main.scaling_3d_scale
	viewport.fsr_sharpness = main.fsr_sharpness
	main.disable_3d = true
	main_screen.hide()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	show()
	viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_show_slide(0 if from_crit else current,false)
	_sync_prep()
	if sheet.visible:
		topic.grab_focus()

func close() -> void:
	if not active:
		return
	_stop_rehearsal()
	_stop_motion()
	_closing_layout(false,false)
	_end_drone()
	reset_playback_camera()
	set_playback_status("")
	active = false
	crit_handoff = false
	set_crit_stream(false)
	holding_view = false
	season_split.stop()
	viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	hide()
	main_view.get_viewport().disable_3d = false
	main_screen.show()
	exited.emit()

func _input(event: InputEvent) -> void:
	if active and browser_playback:
		handle(event)

func handle(event: InputEvent) -> void:
	if editing_view:
		if _handle_drone(event):
			get_viewport().set_input_as_handled()
		return
	elif seated and not flying and _handle_seated(event):
		get_viewport().set_input_as_handled()
		return
	if not event is InputEventKey or not event.pressed or event.echo:
		return
	match event.keycode:
		KEY_ESCAPE:
			if closing_focus_panel.visible:
				closing_focus_panel.hide()
			else:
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
	if closing_menu.visible:
		var show_controls := editing_presentation or closing_focus_panel.visible or closing_menu.has_focus() or closing_menu.get_popup().visible or \
			closing_menu.get_global_rect().grow(13.0).has_point(screen.get_global_mouse_position())
		closing_menu.modulate.a = 1.0 if show_controls else 0.0
	_focus_closing_shot()
	if editing_view and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and get_window().has_focus():
		flight.fly(camera,delta,Drone.controls(),Input.is_physical_key_pressed(KEY_SHIFT))
	if seated and not flying and not editing_view and get_window().has_focus():
		var turn := int(Input.is_physical_key_pressed(KEY_D))-int(Input.is_physical_key_pressed(KEY_A))
		if turn != 0:
			_look_seated(Vector2(turn*delta*1.22,0))
	season_split.frame(camera,delta)
	if marker.visible:
		var target: Vector3 = pose.target
		marker.position = camera.unproject_position(target) - marker.size*.5
	for pin in pins.get_children():
		var target: Vector3 = pin.get_meta("target")
		var where := camera.unproject_position(target)
		pin.visible = not camera.is_position_behind(target) and Rect2(Vector2.ZERO,Vector2(viewport.size)).has_point(where)
		pin.position = where - pin.size*.5
	for tag in exchange_tags:
		if editing_view or flying or not tag.has_meta("target"):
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

func _focus_closing_shot() -> void:
	if not active or slides[current].id != "drClosing":
		return
	var strength := closing_focus_amount.value*.0031
	var depth := (closing_subject-camera.global_position).dot(-camera.global_basis.z)
	if strength <= 0.0 or depth <= 4.0:
		camera.attributes = null
		return
	var sharp := minf(closing_extent*.77,depth*.63)
	closing_lens.dof_blur_near_enabled = true
	closing_lens.dof_blur_far_enabled = true
	closing_lens.dof_blur_near_distance = depth-sharp
	closing_lens.dof_blur_far_distance = depth+sharp
	closing_lens.dof_blur_near_transition = maxf(7.0,sharp*.68)
	closing_lens.dof_blur_far_transition = maxf(22.0,sharp*1.75)
	closing_lens.dof_blur_amount = strength
	if camera.attributes != closing_lens:
		camera.attributes = closing_lens

func reset_playback_camera() -> void:
	seated = false
	seat_drag = false
	manual_look = false
	dynamic_camera = false
	camera.attributes = null
	camera.projection = Camera3D.PROJECTION_PERSPECTIVE
	camera.near = main_view.near
	camera.far = main_view.far
	viewport.use_taa = main_view.get_viewport().use_taa
	viewport.msaa_3d = main_view.get_viewport().msaa_3d
	viewport.screen_space_aa = main_view.get_viewport().screen_space_aa
	viewport.scaling_3d_mode = main_view.get_viewport().scaling_3d_mode
	viewport.fsr_sharpness = main_view.get_viewport().fsr_sharpness
	if not browser_playback:
		viewport.scaling_3d_scale = main_view.get_viewport().scaling_3d_scale
	set_programme_legend([])
	for tag in exchange_tags:
		tag.hide()
		tag.remove_meta("target")

func set_programme_legend(entries: Array) -> void:
	for child in programme_legend.get_children():
		programme_legend.remove_child(child)
		child.queue_free()
	for programme in entries:
		var item := HBoxContainer.new()
		programme_legend.add_child(item)
		var swatch := ColorRect.new()
		swatch.color = Color(programme.color)
		swatch.custom_minimum_size = Vector2(11,11)
		swatch.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		item.add_child(swatch)
		var caption := _label(str(programme.name),12,INK)
		caption.autowrap_mode = TextServer.AUTOWRAP_OFF
		item.add_child(caption)
	programme_legend.visible = not entries.is_empty()

func mark_exchange(loads: Array[Vector3]) -> void:
	for i in loads.size():
		if i == exchange_tags.size():
			var tag := _label("Incoming module" if i == 0 else "Outgoing module",13,Color.WHITE)
			tag.autowrap_mode = TextServer.AUTOWRAP_OFF
			tag.mouse_filter = Control.MOUSE_FILTER_IGNORE
			tag.add_theme_stylebox_override("normal",Graphics.panel(Color("#254035e8") if i==0 else Color("#763d21eb"),5.0))
			stage.add_child(tag)
			stage.move_child(tag,cover.get_index())
			exchange_tags.append(tag)
		exchange_tags[i].set_meta("target",loads[i])

func set_playback_status(text: String, can_replay := false) -> void:
	playback_label.text = text
	replay.visible = can_replay and not editing_view
	playback_row.visible = not text.is_empty()
	adjust_split.visible = season_split.visible
	if not adjust_split.visible:
		split_controls.hide()
	if editing_view:
		season_status.text = text if text.begins_with("Preparing") or text.ends_with("unavailable") else ""
		season_status.visible = not season_status.text.is_empty()

func _split_slider(title: String, minimum: float, maximum: float, initial: float) -> HSlider:
	var row := HBoxContainer.new()
	var label := _label(title,13,INK)
	label.autowrap_mode = TextServer.AUTOWRAP_OFF
	row.add_child(label)
	var slider := HSlider.new()
	slider.accessibility_name = title + " of seasonal split"
	slider.min_value = minimum
	slider.max_value = maximum
	slider.step = 1.0
	slider.value = initial
	slider.custom_minimum_size = Vector2(104,28)
	slider.value_changed.connect(func(_value: float):
		if slider == split_position:
			split_auto.button_pressed = false
		season_split.set_cut(split_position.value/100.0,split_angle.value))
	row.add_child(slider)
	split_controls.add_child(row)
	return slider

func hold_view_while_loading(waiting: bool) -> void:
	var hold := waiting and not editing_view and not flying and (motion == null or not motion.is_running())
	if holding_view == hold:
		return
	holding_view = hold
	if hold:
		viewport.render_target_update_mode = SubViewport.UPDATE_ONCE
	elif not season_split.visible:
		viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED if browser_playback else SubViewport.UPDATE_ALWAYS

func _style_control(control: Control) -> void:
	control.add_theme_color_override("font_focus_color",INK)
	control.add_theme_color_override("font_hover_color",INK)
	control.add_theme_color_override("font_hover_pressed_color",Color("#fcfcf9"))

func set_fullscreen(fullscreen: bool) -> void:
	fullscreen_button.text = "Exit full screen" if fullscreen else "Full screen"
	closing_menu.get_popup().set_item_text(3,fullscreen_button.text)

func _navigate(index: int) -> void:
	if crit_handoff and index == slides.size():
		close()
		return
	_stop_rehearsal()
	_show_slide(index,true)

func _show_slide(index: int, animate: bool) -> void:
	_end_drone()
	var from := current
	current = clampi(index,0,slides.size()-1)
	var slide: Dictionary = slides[current]
	var closing: bool = slide.id == "drClosing"
	topic.select(current)
	_sync_navigation()
	var has_cover: bool = slides.size()>1 and slides[0].id=="drTitle" and slides[1].id=="drWaterCity"
	position_label.text = "Cover" if has_cover and current==0 else "%d / %d" % [
		current+int(not has_cover),slides.size()-int(has_cover)]
	if not closing:
		deck.show_slide(slide,deck.size.x)
	scroll.set_deferred("scroll_vertical",0)
	_refresh_views()
	transition.select(_transition())
	departure.select(_departure(current))
	if not animate:
		_closing_layout(closing,false)
	_frame(0,animate,_move_transition(from,current))
	if animate:
		_closing_layout(closing,true)

func _views() -> Array:
	return slides[current].views

func _refresh_views() -> void:
	var views := _views()
	viewpoint.clear()
	for shot in views:
		viewpoint.add_item(shot.label)
	viewpoint.disabled = views.size() <= 1
	reset_view.visible = views[0].has("transform")

func set_sync_status(message: String) -> void:
	sync_status.text = message
	sync_status.visible = not message.is_empty()
	retry_sync.visible = editing_presentation and message.begins_with("Saved locally")
	if closing_focus_panel.visible:
		closing_focus_panel.tooltip_text = message

func apply_shared(settings: Dictionary) -> void:
	if settings.is_empty() or settings == shared_settings:
		return
	var selected := "" if slides.is_empty() else str(slides[current].id)
	var previous: Dictionary = {} if slides.is_empty() else slides[current]
	shared_settings = settings.duplicate(true)
	_load_shared_slides(selected)
	if active and not editing_view and not flying and not slides.is_empty():
		if previous != slides[current]:
			_show_slide(current,false)
		else:
			_sync_navigation()
			transition.select(_transition())
			departure.select(_departure(current))

func _load_shared_slides(selected: String) -> void:
	if fitted_slides.is_empty() or shared_settings.is_empty():
		return
	var defaults := {}
	for slide: Dictionary in fitted_slides:
		defaults[slide.id] = slide
	slides.clear()
	topic.clear()
	var order: Array = shared_settings.order.duplicate()
	for id in defaults:
		if id not in order:
			order.append(id)
	var included := {}
	for id in order:
		if not defaults.has(id) or included.has(id):
			continue
		included[id] = true
		var slide: Dictionary = defaults[id].duplicate(true)
		var config: Variant = shared_settings.slides.get(id,{})
		if config is Dictionary and config.get("views") is Array:
			var candidates := []
			for raw in config.views:
				var view := _decode_shared_view(raw,slide.views)
				if not view.is_empty():
					candidates.append(view)
			if not candidates.is_empty():
				slide.views = candidates
		topic.add_item(str(slide.topic))
		slides.append(slide)
	current = maxi(0,slides.find_custom(func(slide: Dictionary): return slide.id == selected))
	topic.select(current)
	var split: Variant = shared_settings.get("seasonSplit",{})
	if split is Dictionary:
		var position := clampf(_finite_number(split.get("position"),.5),.08,.92)
		var angle := clampf(_finite_number(split.get("angle"),0),-35,35)
		split_position.set_value_no_signal(position*100.0)
		split_angle.set_value_no_signal(angle)
		split_auto.set_pressed_no_signal(bool(split.get("automatic",true)))
		season_split.set_auto_sweep(split_auto.button_pressed)
		season_split.set_cut(position,angle)
	closing_focus_amount.set_value_no_signal(clampf(_finite_number(shared_settings.get("closingDepthOfField"),35.0),0,100))

static func _finite_number(value: Variant, fallback: float) -> float:
	return float(value) if (value is float or value is int) and is_finite(float(value)) else fallback

static func _shared_vector(value: Variant) -> Vector3:
	if not value is Array or value.size() != 3:
		return Vector3.INF
	return Vector3(_finite_number(value[0],INF),_finite_number(value[1],INF),_finite_number(value[2],INF))

func _decode_shared_view(raw: Variant, fitted: Array) -> Dictionary:
	if not raw is Dictionary or not raw.get("label") is String:
		return {}
	var shot: Dictionary = raw.duplicate(true)
	var matching := fitted.find_custom(func(candidate: Dictionary): return candidate.label == shot.label)
	var base: Dictionary = fitted[matching if matching >= 0 else 0] if not fitted.is_empty() else {}
	var look: Dictionary = shot.get("look",base.get("look",{})).duplicate(true) \
		if shot.get("look",{}) is Dictionary else {}
	for key in ["kind","season","weather"]:
		if look.has(key) and not look[key] is String:
			look.erase(key)
	if look.has("minute"):
		look.minute = clampf(_finite_number(look.minute,720),0,1439)
	if look.has("slide_overrides") and not look.slide_overrides is Dictionary:
		look.erase("slide_overrides")
	shot.look = look
	shot.fov = clampf(_finite_number(shot.get("fov"),52),1,178)
	if shot.get("camera") is Dictionary:
		var eye := _shared_vector(shot.camera.get("eye"))
		var right := _shared_vector(shot.camera.get("right"))
		var up := _shared_vector(shot.camera.get("up"))
		var back := _shared_vector(shot.camera.get("back"))
		if not eye.is_finite() or not right.is_finite() or not up.is_finite() or not back.is_finite():
			return {}
		var basis := Basis(right,up,back)
		if absf(basis.determinant()-1.0) > .15:
			return {}
		shot.transform = Transform3D(basis.orthonormalized(),eye)
		return shot
	if (not _shared_vector(shot.get("target")).is_finite() or _finite_number(shot.get("half"),0.0) <= 0.0
			or not is_finite(_finite_number(shot.get("az"),INF)) or not is_finite(_finite_number(shot.get("el"),INF))):
		return {}
	shot.mark = bool(shot.get("mark",false))
	return shot

func _save_patch(patch: Dictionary) -> void:
	# Keep an editor responsive while the same patch is being published.
	if shared_settings.is_empty():
		return
	apply_shared(SharedSettings.merge(shared_settings,patch))
	shared_save_requested.emit(patch)

func _save_options() -> void:
	_save_patch({"seasonSplit":{"position":season_split.cut_position,"angle":season_split.cut_angle,
		"automatic":season_split.auto_sweep},"closingDepthOfField":closing_focus_amount.value})

func _transition(index := -1) -> int:
	var slide: Dictionary = slides[current if index == -1 else index]
	return int(shared_settings.get("slides",{}).get(slide.id,{}).get("arrival","fly") == "fade")

func _departure(index: int) -> int:
	var choice: Variant = shared_settings.get("slides",{}).get(slides[index].id,{}).get("departure","arrival")
	return maxi(0,["arrival","fly","fade"].find(choice))

func _move_transition(from: int, to: int) -> int:
	var leaving := _departure(from) if from != to else 0
	return leaving-1 if leaving > 0 else _transition(to)

func _set_transition(index: int, leaving: bool) -> void:
	var key := "departure" if leaving else "arrival"
	var options := ["arrival","fly","fade"] if leaving else ["fly","fade"]
	_save_patch({"slides":{str(slides[current].id):{key:options[index]}}})

func _store_view(reset: bool) -> void:
	var id: String = slides[current].id
	var config: Dictionary = shared_settings.get("slides",{}).get(id,{})
	var fallback: Array = fitted_slides.filter(func(slide: Dictionary): return slide.id == id)[0].views
	var views: Array = config.get("views",fallback).filter(func(view: Dictionary): return not view.has("camera"))
	if not reset:
		var view := camera.global_transform
		var conditions: Dictionary = views[0].get("look",{}).duplicate(true) if not views.is_empty() else {}
		var overrides := _edited_conditions()
		conditions.merge(overrides,true)
		conditions["slide_overrides"] = overrides
		var label := "Saved view"
		if conditions.get("kind") == "gantry":
			conditions["saved_camera"] = true
			label = "Saved view · module timelapse"
		elif conditions.get("kind") not in ["framework","dock_study"]:
			conditions.erase("kind")
		views.push_front({"label":label,"fov":camera.fov,"look":conditions,
			"camera":{"eye":_coordinates(view.origin),"right":_coordinates(view.basis.x),
				"up":_coordinates(view.basis.y),"back":_coordinates(view.basis.z)}})
	_save_patch({"slides":{id:{"views":views}},
		"seasonSplit":{"position":season_split.cut_position,"angle":season_split.cut_angle,
			"automatic":season_split.auto_sweep},"closingDepthOfField":closing_focus_amount.value})
	warmed = false
	_sync_prep()

static func _coordinates(point: Vector3) -> Array:
	return [point.x,point.y,point.z]

func _begin_drone() -> void:
	_stop_rehearsal()
	_stop_motion()
	editing_view = true
	seat_drag = false
	var lens := float(_flight_frame().fov)
	camera.projection = Camera3D.PROJECTION_PERSPECTIVE
	camera.near = main_view.near
	camera.far = main_view.far
	camera.fov = lens
	edit_lens.set_value_no_signal(lens)
	var shot: Dictionary = _views()[shot_index]
	var edit_conditions: Dictionary = shot.get("look",{})
	var overrides: Dictionary = edit_conditions.get("slide_overrides",{})
	edit_season.select(["","summer","winter"].find(overrides.get("season","")))
	edit_weather.select(Weather.ORDER.find(overrides.get("weather",""))+1)
	edit_fixed_time.set_pressed_no_signal(overrides.has("minute"))
	edit_time.set_value_no_signal(float(edit_conditions.get("minute",720)))
	_show_edit_clock()
	season_status.hide()
	replay.hide()
	flight.start(camera)
	marker.hide()
	_clear_pins()
	_sync_edit_controls()
	_release_drone_mouse()

func _show_edit_clock() -> void:
	var minute := int(edit_time.value)
	edit_clock.text = "%02d:%02d" % [floori(minute/60.0), minute%60]
	edit_time.editable = edit_fixed_time.button_pressed

func _edited_conditions() -> Dictionary:
	var values := {}
	if edit_season.selected > 0:
		values.season = "summer" if edit_season.selected == 1 else "winter"
	if edit_weather.selected > 0:
		values.weather = Weather.ORDER[edit_weather.selected-1]
	if edit_fixed_time.button_pressed:
		values.minute = int(edit_time.value)
	return values

func _preview_drone_conditions() -> void:
	_show_edit_clock()
	var options: Dictionary = slides[current].views[0].get("look",{}).duplicate()
	options.merge(_edited_conditions(),true)
	options.erase("kind")
	options["drone_preview"] = true
	shot_selected.emit(options)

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
		_sync_edit_controls()
	view_hint.hide()

func _cancel_drone() -> void:
	_end_drone()
	_frame(shot_index,false)

func _save_drone_view() -> void:
	_store_view(false)
	_end_drone()
	_refresh_views()
	_frame(0,false)

func _reset_saved_view() -> void:
	_stop_rehearsal()
	_store_view(true)
	view_hint.hide()
	_refresh_views()
	_frame(0)

func _handle_drone(event: InputEvent) -> bool:
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		flight.look(camera,event.relative)
		return true
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and \
			stage.get_global_rect().has_point(event.position) and not editor_panel.get_global_rect().has_point(event.position):
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		view_help.text = "WASD to move · Q/E for height · Shift to speed up · Enter to save · Esc to release"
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

func _frame(index: int, animate := true, transition_mode := -1) -> void:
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
	hold_view_while_loading(false)
	_stop_motion()
	if not animate or pose.is_empty() or pose == destination:
		_commit_pose(destination)
		return
	marker.hide()
	_clear_pins()
	if (transition_mode if transition_mode >= 0 else _transition()) == 0:
		_fly_to(destination)
	else:
		_fade_to(destination)

func _fade_to(destination: Dictionary) -> void:
	cover.modulate.a = 0
	cover.show()
	motion = create_tween()
	motion.tween_property(cover,"modulate:a",1.0,.19).set_trans(Tween.TRANS_SINE)
	motion.tween_callback(_commit_pose.bind(destination))
	motion.tween_property(cover,"modulate:a",0.0,.26).set_trans(Tween.TRANS_SINE)
	motion.tween_callback(cover.hide)

func _flight_frame() -> Dictionary:
	var frame := camera.global_transform
	var fov := camera.fov
	if camera.projection == Camera3D.PROJECTION_ORTHOGONAL:
		# Match the projected scale at the timelapse's 150 m focal distance.
		fov = rad_to_deg(2.0*atan(camera.size/300.0))
	return {"frame":frame,"fov":fov,"orthogonal":camera.projection == Camera3D.PROJECTION_ORTHOGONAL,
		"size":camera.size,"near":camera.near,"far":camera.far}

func _fly_to(destination: Dictionary) -> void:
	var start := _flight_frame()
	# Establish the destination's live world and its real seat or axonometric camera.
	_commit_pose(destination)
	var finish := _flight_frame()
	flying = true
	marker.hide()
	camera.projection = Camera3D.PROJECTION_PERSPECTIVE
	camera.near = main_view.near
	camera.far = main_view.far
	_sample_flight(0.0,null,start,finish)
	motion = create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	var distance: float = start.frame.origin.distance_to(finish.frame.origin)
	var route := _flight_route(start.frame.origin,finish.frame.origin) if distance > .01 else null
	if route != null or distance <= .01:
		var duration := clampf(1.05+distance/290.0,1.1,2.55)
		motion.tween_method(_sample_flight.bind(route,start,finish),0.0,1.0,duration)
	else:
		_bridge_blocked_route(start,finish)
	motion.tween_callback(_finish_flight.bind(finish))

func _finish_flight(finish: Dictionary) -> void:
	flying = false
	if finish.orthogonal:
		camera.set_orthogonal(finish.size,finish.near,finish.far)
	_apply_pose()

func _bridge_blocked_route(start: Dictionary, finish: Dictionary) -> void:
	# Fly the clear legs on each side of a wall or canopy, then bridge the obstruction under a short fade.
	var takeoff := _clear_flight_leg(start,finish.frame.origin)
	var landing := _clear_flight_leg(finish,start.frame.origin)
	if takeoff.frame.origin.distance_squared_to(start.frame.origin) > .25:
		motion.tween_method(_sample_flight.bind(null,start,takeoff),0.0,1.0,.65)
	motion.tween_callback(func():
		cover.modulate.a = 0.0
		cover.show())
	motion.tween_property(cover,"modulate:a",1.0,.15)
	motion.tween_callback(_sample_flight.bind(0.0,null,landing,finish))
	motion.tween_property(cover,"modulate:a",0.0,.22)
	motion.parallel().tween_method(_sample_flight.bind(null,landing,finish),0.0,1.0,.90)
	motion.tween_callback(cover.hide)

func _clear_flight_leg(endpoint: Dictionary, toward: Vector3) -> Dictionary:
	var frame: Transform3D = endpoint.frame
	var span := toward-frame.origin
	var distance := minf(60.0,span.length()*.36)
	var preferred := span.normalized()
	var space := camera.get_world_3d().direct_space_state
	var clear := 0.0
	var travel := preferred
	for heading: Vector3 in [preferred,(preferred+Vector3.UP*.4).normalized(),frame.basis.z,-frame.basis.z]:
		var candidate := frame.origin+heading*distance
		var hit := space.intersect_ray(PhysicsRayQueryParameters3D.create(frame.origin,candidate))
		var available := distance if hit.is_empty() else maxf(0.0,frame.origin.distance_to(hit.position)-.65)
		if available > clear:
			clear = available
			travel = heading
		if clear >= distance-.05:
			break
	frame.origin += travel*clear
	return {"frame":frame,"fov":endpoint.fov}

func _sample_flight(weight: float, route: Curve3D, start: Dictionary, finish: Dictionary) -> void:
	var frame: Transform3D = start.frame.interpolate_with(finish.frame,weight)
	if route != null:
		frame.origin = route.sample_baked(weight*route.get_baked_length(),true)
	camera.global_transform = frame
	camera.fov = lerpf(start.fov,finish.fov,weight)

func _flight_route(start: Vector3, finish: Vector3) -> Curve3D:
	var span := finish-start
	var side := Vector3(-span.z,0,span.x).normalized()
	var lift := clampf(span.length()*.25,12,100)
	var space := camera.get_world_3d().direct_space_state
	for offset in [Vector3.ZERO,Vector3.UP*lift,(Vector3.UP+side*.88)*lift,
			(Vector3.UP-side*.88)*lift,side*lift,-side*lift]:
		var route := Curve3D.new()
		route.bake_interval = 2.0
		route.add_point(start,Vector3.ZERO,span/3.0+offset)
		route.add_point(finish,-span/3.0+offset)
		var points := route.get_baked_points()
		var clear := true
		for i in range(1,points.size()):
			if not space.intersect_ray(PhysicsRayQueryParameters3D.create(points[i-1],points[i])).is_empty():
				clear = false
				break
		if clear:
			return route
	return null

func _commit_pose(destination: Dictionary) -> void:
	reset_playback_camera()
	_set_pose(destination)
	var look: Dictionary = destination.get("look",{}).duplicate()
	if slides[current].id == "dr02":
		look["module_colours"] = true
	elif slides[current].id == "dr01":
		look["kind"] = "framework"
	elif slides[current].id == "dr08":
		look["lobby_encounters"] = true
	shot_selected.emit(look)
	_focus_closing_shot()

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
	flying = false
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
	if pose.is_empty() or not active or editing_view or dynamic_camera or flying:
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
			while ticket == run and active and season_preparing:
				await get_tree().create_timer(.16).timeout
			if ticket != run or not active:
				return
	_show_slide(resume_slide,false)
	_frame(resume_view,false)
	warmed = true
	_stop_rehearsal()
	prep.tooltip_text = "Every slide and camera has been visited during this Studio session."
