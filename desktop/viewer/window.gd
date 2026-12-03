extends Node

# The studio tools sit around the native viewport. Authoring updates regenerate
# a fitted scene from the same portable project file used on the web.
signal open_requested
signal save_requested
signal mode_selected(mode: String)
signal quality_selected(quality: int)
signal capture_requested
signal video_requested(speed: int)
signal daylight_cycle_changed(duration: int)
signal photo_requested
signal regenerate(values: Dictionary)
signal lift_requested(stop: int)
signal action_requested
signal daylight_changed(date: String, minutes: float)
signal season_changed(season: String)
signal life_changed(setting: String, enabled: bool)
signal web_requested

var status: Label
var project_name: Label
var details: Label
var hint: Label
var floor_select: OptionButton
var lift_button: Button
var lift_box: HBoxContainer
var edit_box: VBoxContainer
var fields: Dictionary = {}
var initial_fields: Dictionary = {}
var view_buttons: Dictionary = {}
var fade: ColorRect
var progress: ProgressBar
var action_column: VBoxContainer
var toolbar: PanelContainer
var wordmark: Label
var daylight_box: VBoxContainer
var explore_box: VBoxContainer
var date_label: Label
var date_field: LineEdit
var time_slider: HSlider
var time_label: Label
var season_picker: OptionButton
var life_box: VBoxContainer
var life_options: Dictionary = {}
var action_button: Button
var save_button: Button
var capture_button: Button
var photo_button: Button
var mode: String = "Model"
var busy := false

func button(text: String, action: Callable) -> Button:
	var item := Button.new()
	item.text = text
	item.custom_minimum_size.y = 39
	item.pressed.connect(action)
	return item

func label(text: String, font: int = 14, color: Color = Color("#b8c8c3")) -> Label:
	var item := Label.new()
	item.text = text
	item.add_theme_font_size_override("font_size", font)
	item.add_theme_color_override("font_color", color)
	item.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return item

func box_style(color: String, margin: float) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = Color(color)
	style.set_content_margin_all(margin)
	return style

func make_theme() -> Theme:
	var skin := Theme.new()
	skin.default_font_size = 15
	for type in ["Button", "OptionButton", "LineEdit"]:
		for state in ["normal", "hover", "pressed", "disabled", "focus"]:
			var colors := {"normal":"#253833","hover":"#35534a","pressed":"#426e5f","disabled":"#293431","focus":"#507969"}
			var style := box_style(colors[state], 9)
			style.set_corner_radius_all(5)
			skin.set_stylebox(state, type, style)
		skin.set_color("font_color", type, Color("#e5ede7"))
		skin.set_color("font_disabled_color", type, Color("#82918b"))
	skin.set_color("font_color", "Label", Color("#dce7e1"))
	return skin

func _ready() -> void:
	var screen := CanvasLayer.new()
	add_child(screen)
	var base := Control.new()
	base.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	base.mouse_filter = Control.MOUSE_FILTER_IGNORE
	base.theme = make_theme()
	screen.add_child(base)
	fade = ColorRect.new()
	fade.color = Color("#111c18")
	fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	fade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	fade.modulate.a = 0
	base.add_child(fade)
	toolbar = PanelContainer.new()
	toolbar.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	toolbar.offset_bottom = 69
	toolbar.add_theme_stylebox_override("panel", box_style("#17251f", 15))
	base.add_child(toolbar)
	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 13)
	toolbar.add_child(top)
	# The wordmark sets its full minimum width before the spacer takes the remaining room.
	wordmark = label("Poly Nation Studio", 23, Color("#eff3df"))
	wordmark.autowrap_mode = TextServer.AUTOWRAP_OFF
	wordmark.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	top.add_child(wordmark)
	var stretch := Control.new()
	stretch.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(stretch)
	for view in ["Model", "Plan", "Explore"]:
		var item := button(view, func(): mode_selected.emit(view))
		item.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		item.toggle_mode = true
		item.button_pressed = view == mode
		view_buttons[view] = item
		top.add_child(item)
	var quality := OptionButton.new()
	quality.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	for choice in ["Smooth", "High", "Ultra"]:
		quality.add_item(choice)
	quality.select(1)
	quality.item_selected.connect(func(index): quality_selected.emit(index))
	top.add_child(quality)
	photo_button = button("Photo", func(): photo_requested.emit())
	photo_button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	photo_button.tooltip_text = "Photo mode  ·  P"
	photo_button.disabled = true
	top.add_child(photo_button)
	var side := PanelContainer.new()
	side.set_anchors_and_offsets_preset(Control.PRESET_LEFT_WIDE)
	side.offset_top = 69
	side.offset_right = 286
	side.offset_bottom = -44
	side.add_theme_stylebox_override("panel", box_style("#192720f5", 15))
	base.add_child(side)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.follow_focus = true
	side.add_child(scroll)
	action_column = VBoxContainer.new()
	action_column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	action_column.add_theme_constant_override("separation", 10)
	scroll.add_child(action_column)
	project_name = label("Open a project", 20, Color("#eff3df"))
	action_column.add_child(project_name)
	details = label("Choose a Poly Nation project JSON or drop it into this window.")
	action_column.add_child(details)
	action_column.add_child(button("Open project…", func(): open_requested.emit()))
	save_button = button("Save project as…", func(): save_requested.emit())
	save_button.disabled = true
	action_column.add_child(save_button)
	capture_button = button("Save screenshot…", func(): capture_requested.emit())
	capture_button.disabled = true
	action_column.add_child(capture_button)
	daylight_box = VBoxContainer.new()
	daylight_box.add_theme_constant_override("separation", 7)
	action_column.add_child(daylight_box)
	daylight_box.add_child(HSeparator.new())
	daylight_box.add_child(label("Daylight and season", 18, Color("#eff3df")))
	var date_row := HBoxContainer.new()
	date_row.add_theme_constant_override("separation", 10)
	# The compact sidebar uses wrapping for paragraphs, while inline field labels
	# retain their full word width next to expanding inputs.
	date_label = label("Date")
	date_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	date_label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	date_row.add_child(date_label)
	date_field = LineEdit.new()
	date_field.placeholder_text = "YYYY-MM-DD"
	date_field.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	date_field.text_submitted.connect(func(_value): _emit_daylight())
	date_field.focus_exited.connect(_emit_daylight)
	date_row.add_child(date_field)
	daylight_box.add_child(date_row)
	time_label = label("Calgary time")
	daylight_box.add_child(time_label)
	time_slider = HSlider.new()
	time_slider.max_value = 1439
	time_slider.step = 1
	time_slider.value_changed.connect(func(_value): _emit_daylight())
	daylight_box.add_child(time_slider)
	var presets := HBoxContainer.new()
	for preset in [["Day",720],["Night",1410]]:
		var item := button(preset[0],func(): time_slider.value = preset[1])
		item.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		presets.add_child(item)
	daylight_box.add_child(presets)
	season_picker = OptionButton.new()
	season_picker.add_item("Summer")
	season_picker.add_item("Winter · snow and ice")
	season_picker.item_selected.connect(func(index): season_changed.emit("winter" if index == 1 else "summer"))
	daylight_box.add_child(season_picker)
	daylight_box.hide()
	explore_box = VBoxContainer.new()
	explore_box.add_theme_constant_override("separation",7)
	action_column.add_child(explore_box)
	action_column.move_child(explore_box,daylight_box.get_index())
	explore_box.add_child(HSeparator.new())
	explore_box.add_child(label("Explore camera",18,Color("#eff3df")))
	explore_box.add_child(label("Daylight cycle"))
	var cycle := OptionButton.new()
	for choice in [["Paused",0],["24 hours in 5 min",300],["24 hours in 2 min",120],["24 hours in 1 min",60],["24 hours in 30 sec",30]]:
		cycle.add_item(choice[0],choice[1])
	cycle.item_selected.connect(func(index): daylight_cycle_changed.emit(cycle.get_item_id(index)))
	explore_box.add_child(cycle)
	explore_box.add_child(label("Recording speed"))
	var speed := OptionButton.new()
	speed.add_item("Normal",1)
	for rate in [2,4,8,16]:
		speed.add_item("%d× hyperlapse" % rate,rate)
	explore_box.add_child(speed)
	explore_box.add_child(button("Record video…",func(): video_requested.emit(speed.get_selected_id())))
	explore_box.add_child(label("Press F9 to finish recording."))
	explore_box.hide()
	life_box = VBoxContainer.new()
	action_column.add_child(life_box)
	life_box.add_child(HSeparator.new())
	life_box.add_child(label("Site life", 18, Color("#eff3df")))
	for entry in [["motion","Animate rides and blimp"],["people","Show people and cyclists"],["wildlife","Show wildlife"]]:
		var key: String = entry[0]
		var option := CheckBox.new()
		option.text = entry[1]
		option.toggled.connect(func(enabled): life_changed.emit(key,enabled))
		life_options[key] = option
		life_box.add_child(option)
	life_box.hide()
	edit_box = VBoxContainer.new()
	edit_box.add_theme_constant_override("separation", 8)
	action_column.add_child(edit_box)
	edit_box.add_child(HSeparator.new())
	edit_box.add_child(label("Building", 19, Color("#eff3df")))
	for entry in [
		["floors","Storeys",1,16], ["modules","Modules requested",0,200], ["seed","Variation",0,100000],
		["areaCap","Area cap (m²)",500,100000], ["ringWidth","Ring width (m)",5,23], ["lobby","Lobby area (m²)",45,1000],
		["section","Programme in core (%)"], ["split0","Infinite Rinse",0,100], ["split1","Love hotel",0,100],
		["split2","Marine firehall",0,100], ["split3","Daycare",0,100], ["split4","Senior care",0,100],
		["section","Site placement"], ["bearing","Bearing from north",0,359],
	]:
		if entry[0] == "section":
			edit_box.add_child(HSeparator.new())
			edit_box.add_child(label(entry[1],17,Color("#eff3df")))
			continue
		var row := HBoxContainer.new()
		var wording := label(entry[1])
		wording.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		wording.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		wording.autowrap_mode = TextServer.AUTOWRAP_WORD
		row.add_child(wording)
		var number := SpinBox.new()
		number.min_value = entry[2]
		number.max_value = entry[3]
		if entry[0] == "ringWidth":
			number.step = 0.1
		number.update_on_text_changed = true
		number.custom_minimum_size.x = 87
		row.add_child(number)
		fields[entry[0]] = number
		edit_box.add_child(row)
	for definition in [["dockSeal",["summer","winter","secured"]],
		["atriumBridges",["off","radial","aligned"]]]:
		var row := HBoxContainer.new()
		var wording := label({"dockSeal":"Dock setting","atriumBridges":"Atrium bridges"}[definition[0]])
		wording.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		wording.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		wording.autowrap_mode = TextServer.AUTOWRAP_WORD
		row.add_child(wording)
		var picker := OptionButton.new()
		for choice in definition[1]:
			picker.add_item(choice.capitalize())
		picker.set_meta("values",definition[1])
		row.add_child(picker)
		fields[definition[0]] = picker
		edit_box.add_child(row)
	edit_box.add_child(button("Apply and rebuild", _rebuild))
	edit_box.add_child(button("Open full authoring tools", func(): web_requested.emit()))
	edit_box.hide()
	var foot := PanelContainer.new()
	foot.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	foot.offset_top = -43
	foot.add_theme_stylebox_override("panel", box_style("#17251f", 10))
	base.add_child(foot)
	var foot_row := HBoxContainer.new()
	foot.add_child(foot_row)
	status = label("Ready", 13)
	status.autowrap_mode = TextServer.AUTOWRAP_OFF
	status.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	status.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	foot_row.add_child(status)
	progress = ProgressBar.new()
	progress.custom_minimum_size.x = 170
	progress.show_percentage = false
	progress.indeterminate = true
	progress.hide()
	foot_row.add_child(progress)
	hint = label("", 13)
	hint.autowrap_mode = TextServer.AUTOWRAP_OFF
	foot_row.add_child(hint)
	lift_box = HBoxContainer.new()
	lift_box.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	lift_box.offset_bottom = -64
	lift_box.offset_top = -106
	lift_box.offset_left = -10
	lift_box.offset_right = 240
	base.add_child(lift_box)
	floor_select = OptionButton.new()
	floor_select.custom_minimum_size = Vector2(135, 40)
	lift_box.add_child(floor_select)
	lift_button = button("Take lift  ·  E", func(): lift_requested.emit(floor_select.get_selected_id()))
	lift_box.add_child(lift_button)
	lift_box.hide()
	action_button = button("Board Tower swings",func(): action_requested.emit())
	action_button.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	action_button.offset_top = -111
	action_button.offset_bottom = -64
	action_button.offset_left = -5
	action_button.offset_right = 205
	base.add_child(action_button)
	action_button.hide()
	_set_view_buttons(false)

func set_status(message: String, working := false) -> void:
	status.text = message
	status.tooltip_text = message
	progress.visible = working
	busy = working
	season_picker.disabled = working
	photo_button.disabled = working or save_button.disabled
	for option in life_options.values():
		option.disabled = working

func show_project(filename: String, info: Dictionary, authored: Dictionary) -> void:
	project_name.text = filename.get_file().get_basename()
	details.text = "%d storeys  ·  %d installed modules\n%s" % [
		int(info.get("floors", 0)),int(info.get("modules", 0)),
		"Parcel 4" if info.get("district") else "Standalone building"]
	for key in fields:
		var value: Variant = authored.get("state", {}).get(key)
		if key.begins_with("split"):
			var shares: Array = authored.get("state", {}).get("split",[])
			value = shares[int(key.substr(5))] if shares.size() == 5 else 0
		elif key == "bearing":
			value = authored.get("site",{}).get(key)
		if value != null and fields[key] is OptionButton:
			fields[key].select(maxi(0,fields[key].get_meta("values").find(value)))
		elif value != null:
			fields[key].set_value_no_signal(float(value))
		initial_fields[key] = field_value(fields[key])
	edit_box.show()
	daylight_box.show()
	life_box.show()
	life_options.motion.set_pressed_no_signal(authored.site.get("motion",true))
	life_options.people.set_pressed_no_signal(authored.state.get("showPeople",true))
	life_options.wildlife.set_pressed_no_signal(authored.state.get("showAnimals",true))
	set_daylight(str(authored.site.sunDate),float(authored.site.sunTime))
	set_season(str(authored.site.season))
	save_button.disabled = false
	capture_button.disabled = false
	photo_button.disabled = false
	_set_view_buttons(true)

func show_mode(id: String) -> void:
	mode = id
	explore_box.visible = id == "Explore"
	for view in view_buttons:
		view_buttons[view].set_pressed_no_signal(view == mode)
	lift_box.hide()
	action_button.hide()
	if id == "Explore":
		show_speed(1)
	else:
		hint.text = "Drag to orbit   ·   Scroll to zoom   ·   Middle drag to pan"

func show_speed(speed: int) -> void:
	hint.text = "WASD walk   ·   Shift %d×   ·   Esc releases mouse" % speed

func show_lift(stops: Array, origin: int, onboard := false) -> void:
	if origin < 0:
		lift_box.hide()
		return
	lift_button.text = "Travel  ·  E" if onboard else "Enter lift  ·  E"
	floor_select.visible = onboard
	if onboard and lift_box.get_meta("stop", -1) != origin:
		floor_select.clear()
		for station in stops:
			floor_select.add_item(station.label, int(station.id))
		floor_select.select(floor_select.item_count - 1)
		lift_box.set_meta("stop", origin)
	lift_box.show()

func selected_lift() -> int:
	return floor_select.get_selected_id() if lift_box.visible and floor_select.visible else -1

func set_daylight(date: String, minutes: float) -> void:
	if date_field.text != date:
		date_field.text = date
	display_clock(minutes)

func display_clock(minutes: float) -> void:
	time_slider.set_value_no_signal(minutes)
	time_label.text = "Calgary time  %02d:%02d" % [floori(minutes/60.0),int(minutes)%60]

func _emit_daylight() -> void:
	daylight_changed.emit(date_field.text,time_slider.value)

func set_season(season: String) -> void:
	season_picker.select(1 if season == "winter" else 0)

func show_action(text: String) -> void:
	action_button.visible = not text.is_empty()
	if action_button.visible:
		action_button.text = text + "  ·  E"

func _set_view_buttons(enabled: bool) -> void:
	for item in view_buttons.values():
		item.disabled = not enabled

func _rebuild() -> void:
	if busy:
		return
	var values := {}
	for key in fields:
		var value: Variant = field_value(fields[key])
		if value != initial_fields.get(key):
			values[key] = value
	if not values.is_empty():
		regenerate.emit(values)

func field_value(field: Control) -> Variant:
	return field.get_meta("values")[field.selected] if field is OptionButton else field.value
