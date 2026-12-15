extends Node

# The studio tools sit around the native viewport. Authoring updates regenerate
# a fitted scene from the same portable project file used on the web.
signal open_requested
signal recent_requested(path: String)
signal save_requested
signal mode_selected(mode: String)
signal section_selected(index: int)
signal section_fit_requested
signal quality_selected(quality: int)
signal frame_limit_selected(limit: int)
signal sound_requested
signal capture_requested
signal video_requested(speed: int)
signal daylight_cycle_changed(duration: int)
signal presentation_requested
signal crit_desk_toggled(enabled: bool)
signal fullscreen_requested
signal photo_requested
signal edit_requested
signal lift_requested(stop: int)
signal action_requested
signal daylight_changed(date: String, minutes: float)
signal season_changed(season: String)
signal weather_changed(weather: String)
signal life_changed(setting: String, enabled: bool)
signal people_count_changed(count: int)
signal visitor_appearance_changed(setting: String, percent: int)
signal city_context_changed(enabled: bool)
signal update_requested

const PAPER := "#fcfcf9"
const Weather = preload("res://weather.gd")
const MAX_HUMANS: int = preload("res://site_population.gd").MAX_HUMANS
const DEFAULT_FRAME_LIMIT := 60
const FRAME_LIMITS := [30, 45, 60, 90, 120]
const LINE := "#d9ddd6"
const INK := Color("#26322f")
const GREEN := Color("#294e3e")
enum { OPEN_PROJECT, RECENT_PROJECTS, SAVE_PROJECT, PROJECT_CREDITS }
const VISITOR_CONTROLS := {
	"visitor_blur_intensity": {"title":"Blur intensity", "initial":65, "maximum":100,
		"tip":"How visible the motion trails are. At 0%, people stay sharp."},
	"visitor_trail_length": {"title":"Trail length", "initial":100, "maximum":200,
		"tip":"How far the trail extends behind a moving person. 100% is the standard length."},
	"visitor_opacity": {"title":"Character opacity", "initial":65, "maximum":100,
		"tip":"Transparency of the people, including ride passengers."}
}

var status: Label
var project_name: Label
var project_menu: MenuButton
var recent_menu := PopupMenu.new()
var details: Label
var hint: Label
var floor_select: OptionButton
var cut_controls: VBoxContainer
var cut_select: OptionButton
var lift_button: Button
var lift_box: HBoxContainer
var lift_wait: PanelContainer
var lift_wait_title: Label
var lift_wait_detail: Label
var project_settings: Button
var view_buttons: Dictionary = {}
var fade: ColorRect
var progress: ProgressBar
var sidebar_tabs: TabContainer
var empty_sidebar: Control
var open_button: Button
var has_project := false
var toolbar: PanelContainer
var wordmark: Label
var explore_box: VBoxContainer
var explore_daylight: VBoxContainer
var recording_button: Button
var date_label: Label
var date_field: LineEdit
var time_slider: HSlider
var time_label: Label
var season_picker: OptionButton
var weather_picker: OptionButton
var people_slider: HSlider
var people_count_label: Label
var life_options: Dictionary = {}
var visitor_sliders: Dictionary = {}
var visitor_values: Dictionary = {}
var city_context: CheckBox
var action_button: Button
var capture_button: Button
var photo_button: Button
var presentation_button: Button
var crit_desk_checkbox: CheckButton
var fullscreen_button: Button
var update_box: VBoxContainer
var update_button: Button
var update_status: Label
var update_version: Label
var appearance_box: VBoxContainer
var quality_picker: OptionButton
var frame_limit_picker: OptionButton
var frame_status: Label
var sound_buttons: Array[CheckButton] = []
var mode: String = "Model"

func set_crit_desk_ready(enabled: bool, failed: bool) -> void:
	crit_desk_checkbox.set_pressed_no_signal(enabled)
	crit_desk_checkbox.tooltip_text = "Minimize Studio and pause the live scene while waiting for Parcel 4 in the ARCH 606 Crit Desk."
	if failed:
		crit_desk_checkbox.tooltip_text = "Crit Desk is already in use by another Studio window."

func button(text: String, action: Callable) -> Button:
	var item := Button.new()
	item.text = text
	item.custom_minimum_size.y = 39
	item.pressed.connect(action)
	return item

func sound_button() -> CheckButton:
	var item := CheckButton.new()
	item.text = "Sound"
	item.accessibility_name = "Sound"
	item.custom_minimum_size.y = 39
	item.toggled.connect(func(_enabled: bool): sound_requested.emit())
	item.tooltip_text = "Turn spatial audio on or off (M)."
	sound_buttons.append(item)
	return item

func set_sound(enabled: bool) -> void:
	for item in sound_buttons:
		item.set_pressed_no_signal(enabled)

func label(text: String, font: int = 14, color: Color = Color("#596a61")) -> Label:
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
	skin.default_font_size = 14
	for type in ["Button", "OptionButton", "LineEdit"]:
		for state in ["normal", "hover", "pressed", "disabled", "focus"]:
			var colors := {"normal":PAPER,"hover":"#e7ebe4","pressed":"#294e3e","disabled":"#f2f3ef","focus":"#00000000"}
			var style := box_style(colors[state], 8)
			style.set_corner_radius_all(5)
			style.set_border_width_all(2 if state == "focus" else 1)
			style.border_color = Color("#447763" if state == "focus" else LINE)
			skin.set_stylebox(state, type, style)
		skin.set_color("font_color", type, INK)
		skin.set_color("font_disabled_color", type, Color("#77847d"))
		skin.set_color("font_pressed_color", type, Color(PAPER))
	skin.set_color("font_color", "Label", INK)
	skin.set_color("font_color", "CheckBox", INK)
	skin.set_color("font_hover_color", "CheckBox", GREEN)
	skin.set_color("font_pressed_color","CheckBox",INK)
	skin.set_color("font_hover_pressed_color","CheckBox",GREEN)
	skin.set_color("font_disabled_color","CheckBox",Color("#77847d"))
	for state in ["normal","pressed","disabled","hover","hover_pressed"]:
		var option := box_style("#e9efe7" if state.begins_with("hover") else "#00000000",5)
		option.set_corner_radius_all(4)
		skin.set_stylebox(state,"CheckBox",option)
	for state in ["slider","grabber_area","grabber_area_highlight"]:
		var track := box_style("#dae2da" if state == "slider" else "#598273",0)
		track.set_content_margin(SIDE_TOP,3)
		track.set_content_margin(SIDE_BOTTOM,3)
		track.set_corner_radius_all(3)
		skin.set_stylebox(state,"HSlider",track)
	var separator := box_style(LINE, 0)
	separator.content_margin_top = 1
	skin.set_stylebox("separator","HSeparator",separator)
	return skin

func panel_style(edge: Side) -> StyleBoxFlat:
	var panel := box_style(PAPER,15)
	panel.set_border_width(edge,1)
	panel.border_color = Color(LINE)
	return panel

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
	toolbar.add_theme_stylebox_override("panel", panel_style(SIDE_BOTTOM))
	base.add_child(toolbar)
	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 10)
	toolbar.add_child(top)
	# The wordmark sets its full minimum width before the spacer takes the remaining room.
	var mark := TextureRect.new()
	mark.texture = preload("res://studio-icon.png")
	mark.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	mark.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	mark.custom_minimum_size = Vector2(37,37)
	mark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.add_child(mark)
	wordmark = label("Poly Nation Studio", 23, GREEN)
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
	quality_picker = OptionButton.new()
	quality_picker.accessibility_name = "Graphics quality"
	quality_picker.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	for choice in ["Smooth", "High", "Ultra"]:
		quality_picker.add_item(choice)
	quality_picker.item_selected.connect(func(index): quality_selected.emit(index))
	top.add_child(quality_picker)
	photo_button = button("Photo", func(): photo_requested.emit())
	photo_button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	photo_button.tooltip_text = "Photo mode  ·  P"
	photo_button.disabled = true
	top.add_child(photo_button)
	_build_sidebar(base)
	var foot := PanelContainer.new()
	foot.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	foot.offset_top = -43
	foot.add_theme_stylebox_override("panel", panel_style(SIDE_TOP))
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
	lift_wait = PanelContainer.new()
	lift_wait.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	lift_wait.offset_left = -142
	lift_wait.offset_right = 142
	lift_wait.offset_bottom = -64
	lift_wait.offset_top = -137
	lift_wait.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var wait_style := box_style(PAPER,11)
	wait_style.set_corner_radius_all(6)
	wait_style.set_border_width_all(1)
	wait_style.border_color = Color("#b6c7bd")
	lift_wait.add_theme_stylebox_override("panel",wait_style)
	base.add_child(lift_wait)
	var wait_labels := VBoxContainer.new()
	wait_labels.mouse_filter = Control.MOUSE_FILTER_IGNORE
	lift_wait.add_child(wait_labels)
	lift_wait_title = label("",17,GREEN)
	lift_wait_detail = label("",13,INK)
	for item in [lift_wait_title,lift_wait_detail]:
		item.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		wait_labels.add_child(item)
	lift_wait.hide()
	action_button = button("Board Tower swings",func(): action_requested.emit())
	action_button.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	action_button.offset_top = -111
	action_button.offset_bottom = -64
	action_button.offset_left = -5
	action_button.offset_right = 205
	base.add_child(action_button)
	action_button.hide()
	_set_view_buttons(false)

func _build_sidebar(base: Control) -> void:
	var side := PanelContainer.new()
	side.set_anchors_and_offsets_preset(Control.PRESET_LEFT_WIDE)
	side.offset_top = 69
	side.offset_right = 286
	side.offset_bottom = -44
	var shell := panel_style(SIDE_RIGHT)
	shell.bg_color = Color("#f3f5ef")
	shell.set_content_margin_all(10)
	side.add_theme_stylebox_override("panel",shell)
	base.add_child(side)

	var rail := VBoxContainer.new()
	rail.add_theme_constant_override("separation",7)
	side.add_child(rail)
	_build_project_header(rail)

	empty_sidebar = Control.new()
	empty_sidebar.size_flags_vertical = Control.SIZE_EXPAND_FILL
	rail.add_child(empty_sidebar)
	sidebar_tabs = TabContainer.new()
	sidebar_tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	sidebar_tabs.add_theme_font_size_override("font_size",13)
	sidebar_tabs.add_theme_color_override("font_selected_color",GREEN)
	sidebar_tabs.add_theme_color_override("font_unselected_color",Color("#576b60"))
	sidebar_tabs.add_theme_stylebox_override("panel",box_style("#f3f5ef",0))
	for state in ["selected","unselected","hovered"]:
		var tab := box_style("#dce9df" if state == "selected" else "#edf1ea" if state == "hovered" else "#f3f5ef",7)
		tab.set_corner_radius_all(4)
		tab.set_content_margin(SIDE_LEFT,13)
		tab.set_content_margin(SIDE_RIGHT,13)
		sidebar_tabs.add_theme_stylebox_override("tab_"+state,tab)
	rail.add_child(sidebar_tabs)
	_build_view_page(_sidebar_page("View"))
	_build_environment_page(_sidebar_page("Environment"))
	_build_people_page(_sidebar_page("People"))
	sidebar_tabs.hide()
	_build_update_footer(rail)

func _build_project_header(rail: VBoxContainer) -> void:
	var row := HBoxContainer.new()
	rail.add_child(row)
	project_name = label("Open a project",19,GREEN)
	project_name.autowrap_mode = TextServer.AUTOWRAP_OFF
	project_name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	project_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	project_name.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(project_name)

	project_menu = MenuButton.new()
	project_menu.text = "File ▾"
	project_menu.flat = false
	project_menu.tooltip_text = "Open, reopen or save a project"
	project_menu.custom_minimum_size.y = 34
	row.add_child(project_menu)
	var files := project_menu.get_popup()
	files.add_item("Open project…",OPEN_PROJECT)
	recent_menu.name = "RecentProjects"
	files.add_submenu_node_item("Recent projects",recent_menu,RECENT_PROJECTS)
	files.add_separator()
	files.add_item("Save project as…",SAVE_PROJECT)
	files.add_separator()
	files.add_item("Credits",PROJECT_CREDITS)
	files.set_item_disabled(files.get_item_index(SAVE_PROJECT),true)
	files.set_item_disabled(files.get_item_index(RECENT_PROJECTS),true)
	files.id_pressed.connect(_project_action)
	recent_menu.index_pressed.connect(_open_recent)

	details = label("Choose a project JSON or drop it into this window.",13)
	rail.add_child(details)
	open_button = button("Open project…",func(): open_requested.emit())
	rail.add_child(open_button)
	var actions := HBoxContainer.new()
	rail.add_child(actions)
	project_settings = button("Edit project…",func(): edit_requested.emit())
	project_settings.tooltip_text = "Open the design editor for the building, materials and site."
	project_settings.custom_minimum_size.y = 34
	project_settings.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	project_settings.hide()
	actions.add_child(project_settings)
	presentation_button = button("Present",func(): presentation_requested.emit())
	presentation_button.tooltip_text = "Open the project’s live presentation."
	presentation_button.custom_minimum_size.y = 34
	presentation_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var primary := box_style("#2c5544",8)
	primary.set_corner_radius_all(5)
	presentation_button.add_theme_stylebox_override("normal",primary)
	var hover := primary.duplicate() as StyleBoxFlat
	hover.bg_color = Color("#396752")
	presentation_button.add_theme_stylebox_override("hover",hover)
	presentation_button.add_theme_color_override("font_color",Color(PAPER))
	presentation_button.add_theme_color_override("font_hover_color",Color(PAPER))
	presentation_button.hide()
	actions.add_child(presentation_button)
	crit_desk_checkbox = CheckButton.new()
	crit_desk_checkbox.text = "Link ARCH 606 Crit Desk"
	crit_desk_checkbox.toggled.connect(func(enabled): crit_desk_toggled.emit(enabled))
	rail.add_child(crit_desk_checkbox)
	set_crit_desk_ready(false,false)

func _project_action(id: int) -> void:
	match id:
		OPEN_PROJECT: open_requested.emit()
		SAVE_PROJECT: save_requested.emit()
		PROJECT_CREDITS: _show_project_credits()

func _show_project_credits() -> void:
	var path := "res://project-credits.json"
	if not FileAccess.file_exists(path):
		path = ProjectSettings.globalize_path("res://").path_join("../../assets/project-credits.json")
	var credits: Variant = JSON.parse_string(FileAccess.get_file_as_string(path)) if FileAccess.file_exists(path) else null
	var dialog := AcceptDialog.new()
	dialog.title = "Poly Nation credits"
	var text := RichTextLabel.new()
	text.bbcode_enabled = true
	text.meta_clicked.connect(func(url: Variant): OS.shell_open(str(url)))
	text.custom_minimum_size = Vector2(450,330)
	dialog.add_child(text)
	add_child(dialog)
	if credits is Array:
		for group: Dictionary in credits:
			text.append_text("[b]%s[/b]\n" % group.title)
			for entry: Dictionary in group.entries:
				text.append_text("%s [url=%s]%s[/url]\n\n" % [entry.note,entry.url,entry.name])
	else:
		text.add_text("Credits could not be loaded.")
	dialog.confirmed.connect(dialog.queue_free)
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered(Vector2i(660,530))

func _sidebar_page(title: String) -> VBoxContainer:
	var scroll := ScrollContainer.new()
	scroll.name = title
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.follow_focus = true
	sidebar_tabs.add_child(scroll)
	var margin := MarginContainer.new()
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	margin.add_theme_constant_override("margin_top",10)
	margin.add_theme_constant_override("margin_bottom",3)
	scroll.add_child(margin)
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation",9)
	margin.add_child(page)
	return page

func _tool_group(page: VBoxContainer, heading: String) -> VBoxContainer:
	var card := PanelContainer.new()
	var style := box_style("#fbfcf8",9)
	style.set_border_width_all(1)
	style.set_corner_radius_all(6)
	style.border_color = Color("#dce3da")
	card.add_theme_stylebox_override("panel",style)
	page.add_child(card)
	var items := VBoxContainer.new()
	items.add_theme_constant_override("separation",6)
	card.add_child(items)
	items.add_child(label(heading,15,GREEN))
	return items

func _build_view_page(page: VBoxContainer) -> void:
	var controls := _tool_group(page,"Navigation")
	var view_row := HBoxContainer.new()
	controls.add_child(view_row)
	var cuts := button("NE floor cuts",func(): mode_selected.emit("Model" if mode=="Floor cuts" else "Floor cuts"))
	cuts.toggle_mode = true
	cuts.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cuts.tooltip_text = "Isolate a furnished floor in an axonometric view from the northeast."
	view_row.add_child(cuts)
	view_buttons["Floor cuts"] = cuts
	fullscreen_button = button("Full screen",func(): fullscreen_requested.emit())
	fullscreen_button.tooltip_text = "Toggle full-screen Studio · F11"
	fullscreen_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	view_row.add_child(fullscreen_button)
	cut_controls = VBoxContainer.new()
	controls.add_child(cut_controls)
	cut_controls.add_child(label("Floor"))
	var cut_row := HBoxContainer.new()
	cut_controls.add_child(cut_row)
	cut_select = OptionButton.new()
	cut_select.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cut_select.accessibility_name = "Floor"
	cut_select.item_selected.connect(func(index): section_selected.emit(index))
	cut_row.add_child(cut_select)
	cut_row.add_child(button("Fit",func(): section_fit_requested.emit()))
	cut_controls.hide()
	city_context = CheckBox.new()
	city_context.text = "Show Calgary context"
	city_context.tooltip_text = "Show mapped city blocks and the skyline around the site."
	city_context.toggled.connect(func(enabled): city_context_changed.emit(enabled))
	controls.add_child(city_context)
	city_context.hide()

	var rendering := _tool_group(page,"Rendering")
	rendering.add_child(label("Frame rate limit"))
	frame_limit_picker = OptionButton.new()
	frame_limit_picker.accessibility_name = "Frame rate limit"
	frame_limit_picker.tooltip_text = "Lower frame rates reduce the work done by the graphics card."
	for limit: int in FRAME_LIMITS:
		frame_limit_picker.add_item("%d fps" % limit,limit)
	frame_limit_picker.item_selected.connect(func(index): frame_limit_selected.emit(frame_limit_picker.get_item_id(index)))
	rendering.add_child(frame_limit_picker)
	frame_status = label("",12)
	frame_status.tooltip_text = "Actual frame rate and time spent processing the latest physics step."
	rendering.add_child(frame_status)
	rendering.add_child(sound_button())

	var capture := _tool_group(page,"Capture")
	capture_button = button("Save screenshot…",func(): capture_requested.emit())
	capture_button.disabled = true
	capture.add_child(capture_button)
	explore_box = VBoxContainer.new()
	capture.add_child(explore_box)
	explore_box.add_child(label("Recording speed"))
	var recording_speed := OptionButton.new()
	recording_speed.accessibility_name = "Recording speed"
	recording_speed.add_item("Normal",1)
	for rate in [2,4,8,16]:
		recording_speed.add_item("%d× hyperlapse" % rate,rate)
	explore_box.add_child(recording_speed)
	recording_button = button("Record video…",func(): video_requested.emit(recording_speed.get_selected_id()))
	recording_button.tooltip_text = "Record a walk or ride. Press F9 to finish recording."
	explore_box.add_child(recording_button)
	explore_box.hide()

func set_render_preferences(quality: int, limit: int) -> void:
	quality_picker.select(quality)
	frame_limit_picker.select(frame_limit_picker.get_item_index(limit))

func _build_environment_page(page: VBoxContainer) -> void:
	var conditions := _tool_group(page,"Conditions")
	conditions.add_child(label("Season"))
	season_picker = OptionButton.new()
	season_picker.accessibility_name = "Season"
	season_picker.add_item("Summer")
	season_picker.add_item("Winter · snow and ice")
	season_picker.item_selected.connect(func(index): season_changed.emit("winter" if index == 1 else "summer"))
	conditions.add_child(season_picker)
	conditions.add_child(label("Weather"))
	weather_picker = OptionButton.new()
	weather_picker.accessibility_name = "Weather"
	weather_picker.item_selected.connect(func(index): weather_changed.emit(Weather.ORDER[index]))
	conditions.add_child(weather_picker)

	var daylight_box := _tool_group(page,"Daylight")
	var date_row := HBoxContainer.new()
	date_row.add_theme_constant_override("separation",10)
	date_label = label("Date")
	date_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	date_label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	date_row.add_child(date_label)
	date_field = LineEdit.new()
	date_field.accessibility_name = "Date"
	date_field.placeholder_text = "YYYY-MM-DD"
	date_field.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	date_field.text_submitted.connect(func(_value): _emit_daylight())
	date_field.focus_exited.connect(_emit_daylight)
	date_row.add_child(date_field)
	daylight_box.add_child(date_row)

	time_label = label("Calgary time")
	daylight_box.add_child(time_label)
	time_slider = HSlider.new()
	time_slider.accessibility_name = "Calgary time"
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

	explore_daylight = VBoxContainer.new()
	daylight_box.add_child(explore_daylight)
	explore_daylight.add_child(label("Daylight cycle"))
	var cycle := OptionButton.new()
	cycle.accessibility_name = "Daylight cycle"
	for choice in [["Paused",0],["24 hours in 5 min",300],["24 hours in 2 min",120],["24 hours in 1 min",60],["24 hours in 30 sec",30]]:
		cycle.add_item(choice[0],choice[1])
	cycle.item_selected.connect(func(index): daylight_cycle_changed.emit(cycle.get_item_id(index)))
	explore_daylight.add_child(cycle)
	explore_daylight.hide()

func _build_people_page(page: VBoxContainer) -> void:
	var people := _tool_group(page,"Visitors")
	var row := HBoxContainer.new()
	people.add_child(row)
	var title := label("People on site")
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(title)
	people_count_label = label("0",14,GREEN)
	people_count_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	people_count_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	people_count_label.custom_minimum_size.x = 36
	row.add_child(people_count_label)
	people_slider = HSlider.new()
	people_slider.accessibility_name = "People on site"
	people_slider.max_value = MAX_HUMANS
	people_slider.step = 1
	people_slider.tooltip_text = "Total visitors across the building, grounds and rides."
	people_slider.value_changed.connect(func(value: float):
		people_count_label.text = str(int(value))
		people_count_changed.emit(int(value)))
	people.add_child(people_slider)
	_add_life_toggle(people,"people","Show people and cyclists")

	var activity := _tool_group(page,"Site activity")
	_add_life_toggle(activity,"motion","Animate rides and blimp")
	_add_life_toggle(activity,"wildlife","Show wildlife")

	var appearance := Button.new()
	appearance.custom_minimum_size.y = 39
	appearance.toggle_mode = true
	appearance.alignment = HORIZONTAL_ALIGNMENT_LEFT
	page.add_child(appearance)
	appearance_box = VBoxContainer.new()
	appearance_box.add_theme_constant_override("separation",5)
	page.add_child(appearance_box)
	for setting: String in VISITOR_CONTROLS:
		_add_visitor_slider(setting)
	appearance_box.hide()
	appearance.toggled.connect(func(expanded: bool):
		appearance_box.visible = expanded
		appearance.text = ("▾  " if expanded else "▸  ") + "Character appearance")
	appearance.text = "▸  Character appearance"

func _add_life_toggle(parent: VBoxContainer, key: String, title: String) -> void:
	var option := CheckBox.new()
	option.text = title
	option.toggled.connect(func(enabled): life_changed.emit(key,enabled))
	life_options[key] = option
	parent.add_child(option)

func _build_update_footer(rail: VBoxContainer) -> void:
	update_box = VBoxContainer.new()
	update_box.visible = OS.get_name() == "Windows"
	rail.add_child(update_box)
	update_box.add_child(HSeparator.new())
	var row := HBoxContainer.new()
	update_box.add_child(row)
	update_version = label("",12)
	update_version.autowrap_mode = TextServer.AUTOWRAP_OFF
	update_version.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	update_version.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(update_version)
	update_button = button("Check for updates",func(): update_requested.emit())
	update_button.custom_minimum_size.y = 34
	row.add_child(update_button)
	update_status = label("",12)
	update_box.add_child(update_status)
	update_status.hide()

func _add_visitor_slider(setting: String) -> void:
	var spec: Dictionary = VISITOR_CONTROLS[setting]
	var row := HBoxContainer.new()
	var title := label(spec.title)
	title.autowrap_mode = TextServer.AUTOWRAP_OFF
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(title)
	var value := label("%d%%" % spec.initial)
	value.autowrap_mode = TextServer.AUTOWRAP_OFF
	value.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	value.custom_minimum_size.x = 42
	row.add_child(value)
	appearance_box.add_child(row)
	var slider := HSlider.new()
	slider.accessibility_name = spec.title
	slider.tooltip_text = spec.tip
	slider.max_value = spec.maximum
	slider.step = 1.0
	slider.value = spec.initial
	slider.value_changed.connect(func(amount: float):
		value.text = "%d%%" % int(amount)
		visitor_appearance_changed.emit(setting,int(amount)))
	appearance_box.add_child(slider)
	visitor_sliders[setting] = slider
	visitor_values[setting] = value

func set_visitor_appearance(setting: String, percent: int) -> void:
	visitor_sliders[setting].set_value_no_signal(percent)
	visitor_values[setting].text = "%d%%" % percent

func show_update(version: String, message: String, waiting: bool = false, ready: bool = false) -> void:
	update_version.text = "Studio " + version
	update_status.text = message
	update_status.visible = not message.is_empty()
	update_button.disabled = waiting
	if waiting:
		update_button.text = "Restarting…" if ready else "Checking…"
	else:
		update_button.text = "Restart to update" if ready else "Check for updates"

func set_status(message: String, working := false) -> void:
	status.text = message
	status.tooltip_text = message
	progress.visible = working
	open_button.disabled = working
	project_menu.disabled = working
	project_settings.disabled = working
	season_picker.disabled = working
	weather_picker.disabled = working
	date_field.editable = not working
	time_slider.editable = not working
	photo_button.disabled = working or not has_project
	capture_button.disabled = working or not has_project
	recording_button.disabled = working
	presentation_button.disabled = working
	cut_select.disabled = working
	_set_view_buttons(has_project and not working)
	view_buttons["Floor cuts"].disabled = working or cut_select.item_count == 0
	for option in life_options.values():
		option.disabled = working
	for slider in visitor_sliders.values():
		slider.editable = not working
	people_slider.editable = not working
	city_context.disabled = working

func show_city_context(available: bool, enabled: bool) -> void:
	city_context.visible = available
	city_context.set_pressed_no_signal(enabled)

func set_recent_projects(paths: Array[String]) -> void:
	recent_menu.clear()
	for path in paths:
		recent_menu.add_item(path.get_file().get_basename())
		recent_menu.set_item_metadata(recent_menu.item_count-1,path)
		recent_menu.set_item_tooltip(recent_menu.item_count-1,path)
	var files := project_menu.get_popup()
	files.set_item_disabled(files.get_item_index(RECENT_PROJECTS),paths.is_empty())

func _open_recent(index: int) -> void:
	recent_requested.emit(str(recent_menu.get_item_metadata(index)))

func set_fullscreen(fullscreen: bool) -> void:
	fullscreen_button.text = "Exit full screen" if fullscreen else "Full screen"

func set_people_count(count: int) -> void:
	people_slider.set_value_no_signal(count)
	people_count_label.text = str(count)

func show_project(filename: String, info: Dictionary, authored: Dictionary) -> void:
	has_project = true
	project_name.text = filename.get_file().get_basename()
	project_name.tooltip_text = filename
	details.text = "%d storeys · %d modules" % [int(info.get("floors",0)),int(info.get("modules",0))]
	if info.get("district"):
		details.text += " · Parcel 4"
	project_settings.show()
	open_button.hide()
	empty_sidebar.hide()
	sidebar_tabs.show()
	life_options.motion.set_pressed_no_signal(authored.site.get("motion",true))
	life_options.people.set_pressed_no_signal(authored.state.get("showPeople",true))
	life_options.wildlife.set_pressed_no_signal(authored.state.get("showAnimals",true))
	set_daylight(str(authored.site.sunDate),float(authored.site.sunTime))
	set_season(str(authored.site.season))
	set_weather(str(authored.site.get("weather","clear")),bool(info.get("winter",false)))
	var files := project_menu.get_popup()
	files.set_item_disabled(files.get_item_index(SAVE_PROJECT),false)
	capture_button.disabled = false
	photo_button.disabled = false
	presentation_button.visible = not info.get("presentation",[]).is_empty()
	cut_select.clear()
	for level in info.get("floorSections",[]):
		cut_select.add_item(level.label)
	view_buttons["Floor cuts"].visible = cut_select.item_count > 0
	_set_view_buttons(true)

func show_mode(id: String) -> void:
	mode = id
	cut_controls.visible = id == "Floor cuts"
	view_buttons["Floor cuts"].text = "Exit floor cuts" if cut_controls.visible else "NE floor cuts"
	explore_box.visible = id == "Explore"
	explore_daylight.visible = id == "Explore"
	for view in view_buttons:
		view_buttons[view].set_pressed_no_signal(view == mode)
	lift_box.hide()
	lift_wait.hide()
	action_button.hide()
	if id == "Explore":
		show_speed(1)
	elif id == "Floor cuts":
		hint.text = "Drag to pan   ·   Scroll to zoom"
	else:
		hint.text = "Drag to orbit   ·   Scroll to zoom   ·   Middle drag to pan"

func show_speed(speed: int) -> void:
	hint.text = "WASD walk   ·   Shift %d×   ·   Esc releases mouse" % speed

func show_lift(stops: Array, origin: int, onboard := false) -> void:
	if origin < 0:
		lift_box.hide()
		return
	lift_button.text = "Travel  ·  E" if onboard else "Call lift  ·  E"
	floor_select.visible = onboard
	if onboard and lift_box.get_meta("stop", -1) != origin:
		floor_select.clear()
		for station in stops:
			floor_select.add_item(station.label, int(station.id))
		floor_select.select(floor_select.item_count - 1)
		lift_box.set_meta("stop", origin)
	lift_box.show()

func show_lift_wait(title := "", detail := "") -> void:
	if lift_wait_title.text != title:
		lift_wait_title.text = title
	if lift_wait_detail.text != detail:
		lift_wait_detail.text = detail
	lift_wait.visible = not title.is_empty()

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

func set_weather(weather: String, winter: bool) -> void:
	weather_picker.clear()
	for option in Weather.LABELS:
		weather_picker.add_item(option if option != "Precipitation" else "Precipitation · " + ("Snow" if winter else "Rain"))
	weather_picker.select(maxi(0,Weather.ORDER.find(weather)))

func show_action(text: String) -> void:
	action_button.visible = not text.is_empty()
	if action_button.visible:
		action_button.text = text + "  ·  E"

func _set_view_buttons(enabled: bool) -> void:
	for item in view_buttons.values():
		item.disabled = not enabled
