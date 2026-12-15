extends Node3D

const StudioWindow = preload("res://window.gd")
const Finishes = preload("res://finishes.gd")
const Daylight = preload("res://daylight.gd")
const Swing = preload("res://tower_swing.gd")
const SiteMotion = preload("res://site_motion.gd")
const Population = preload("res://site_population.gd")
const LocomotionDiagnostics = preload("res://locomotion_diagnostics.gd")
const ModulePresentation = preload("res://module_presentation.gd")
const Presentation = preload("res://presentation.gd")
const CritDeskLink = preload("res://crit_desk_link.gd")
const PresentationSync = preload("res://presentation_sync.gd")
const PresentationPlayback = preload("res://presentation_playback.gd")
const Photos = preload("res://photo_mode.gd")
const Drone = preload("res://drone_camera.gd")
const ExploreVideo = preload("res://explore_video.gd")
const RideAccess = preload("res://ride_access.gd")
const ModuleLighting = preload("res://module_lighting.gd")
const AtriumFins = preload("res://atrium_fins.gd")
const Weather = preload("res://weather.gd")
const FloorStudy = preload("res://floor_study.gd")
const GrassCover = preload("res://grass_cover.gd")
const SceneAudio = preload("res://scene_audio.gd")
const BAKER_WINDOWS = "poly-nation-baker.exe"
const STUDIO_EXE = "Poly Nation Studio.exe"
const PROJECT_SESSION = "user://project-session.cfg"
# Change this key when the geometry generator or baked scene data changes.
const SCENE_CACHE_EPOCH = "2026-12-14-dock-and-deck"
const PHOTO_PREFERENCES = "user://photo-preferences.cfg"
const VISITOR_PREFERENCES = "user://visitor-preferences.cfg"
const DISPLAY_PREFERENCES = "user://display-preferences.cfg"
const BACKGROUND_FPS := 12
const SMOOTH_PIXELS := 1100000.0
const ULTRA_PIXELS := 2350000.0
const SMOOTH_CROWD_STEP := 1.0/30.0
const PRESENTATION_PREP_SLICE_USEC := 4000
const EYE = 1.64
const WALK_SPEEDS := [1,2,3,5]

var ui: StudioWindow
var view: Camera3D
var walker: CharacterBody3D
var walk_from := Vector3.INF
var walk_to := Vector3.INF
var walk_eye_height := INF
var world: Node3D
var floor_study := FloorStudy.new()
var sky: Environment
var weather := Weather.new()
var scene_audio := SceneAudio.new()
var sun: DirectionalLight3D
var mode := "Model"
var orbit := Vector2(0.7, 0.61)
var radius := 85.0
var focus := Vector3.ZERO
var yaw := 0.0
var pitch := 0.0
var dragged := false
var working := false
var editor_process := -1
var editor_session := ""
var editor_rebuild := false
var source_file := ""
var pending_source_file := ""
var scene_baker := -1
var scene_draft := ""
var cache := ""
var active_cache := ""
var recent: Array[String] = []
var source_digest := ""
var session := ConfigFile.new()
var restoring: Dictionary = {}
var scene_meta: Dictionary = {}
var authored: Dictionary = {}
var thread: Thread
var preparing_models: Array[Node3D] = []
var baked_nodes: Dictionary = {}
var finishes := Finishes.new()
var lamps: Array[SpotLight3D] = []
var lamp_locations: Array = []
var module_lighting := ModuleLighting.new()
var atrium_fins := AtriumFins.new()
var atrium_bounce: Array[OmniLight3D] = []
var light_exchange_phase := -1.0
var last_light_center := Vector3.INF
var darkness := 0.0
var nearest: Dictionary = {}
var trip: Dictionary = {}
var move_doors: Array = []
var swing := Swing.new()
var site_motion := SiteMotion.new()
var ride_access := RideAccess.new()
var presentation := Presentation.new()
var crit_desk := CritDeskLink.new()
var browser_notice := CanvasLayer.new()
var presentation_sync := PresentationSync.new()
var presentation_playback := PresentationPlayback.new()
var presentation_loading := false
var presentation_loading_status := ""
var presentation_site_loading := ""
var presentation_baker := -1
var presentation_draft := ""
var presentation_thread: Thread
var presentation_preview: Dictionary = {}
var exchange_shadows := false
var last_window_mode := Window.MODE_WINDOWED
var photo := Photos.new()
var print_photo_pending := false
var print_photo_worker: Thread
var print_photo_path := ""
var video := ExploreVideo.new()
var video_title := ""
var daylight_duration := 0
var daylight_preview := -1.0
var daylight_tick := 0.0
var sprint := 0
var water_seconds := 0.0
var door_target: Dictionary = {}
var population := Population.new()
var crowd_elapsed := 0.0
var locomotion_debug := LocomotionDiagnostics.new()
var module_presentation := ModulePresentation.new()
var visitor_preferences := ConfigFile.new()
var visitor_save_timer := Timer.new()
var visitor_preferences_dirty := false
var rides_running := true
var show_people := true
var visitor_count := 0
var population_save_timer := Timer.new()
var show_wildlife := true
var show_city_context := true
var requested_season := ""
var seasonal_scenes: Dictionary = {}
var design_hash := ""
var pending_design_hash := ""
var lift_heights: Dictionary = {}
var desktop_version := ""
var checking_updates := false
var restarting_update := false
var resume_snapshot := ""
var smoke := false
var smoke_winter := ""
var entry := Vector3.ZERO
var spawn_yaw := 0.0
var walking_saved := false
var frame_layer: CanvasLayer
var current_quality := 0
var frame_limit := StudioWindow.DEFAULT_FRAME_LIMIT
var frame_status_elapsed := 0.0
var display_preferences := ConfigFile.new()
var background_idle := false
var render_suspended := false
var screenshot_capturing := false

func _ready() -> void:
	desktop_version = FileAccess.get_file_as_string("res://version.txt").strip_edges()
	if desktop_version.is_empty():
		desktop_version = "0.1.0"
	ui = StudioWindow.new()
	add_child(ui)
	add_child(scene_audio)
	ui.sound_requested.connect(_toggle_sound)
	ui.show_update(desktop_version,"")
	ui.open_requested.connect(_open_dialog)
	ui.recent_requested.connect(_open_project)
	ui.save_requested.connect(_save_dialog)
	ui.mode_selected.connect(_change_mode)
	ui.section_selected.connect(_select_floor)
	ui.section_fit_requested.connect(func():
		if mode == "Floor cuts":
			floor_study.reset_frame()
			_orbit_view())
	ui.quality_selected.connect(func(setting: int):
		_quality(setting)
		_save_display_preferences())
	ui.frame_limit_selected.connect(func(limit: int):
		frame_limit = limit
		display_preferences.set_value("rendering","frame_limit_selected",true)
		_refresh_window_budget()
		_save_display_preferences())
	_load_display_preferences()
	ui.capture_requested.connect(_capture_dialog)
	ui.photo_requested.connect(_toggle_photo)
	ui.presentation_requested.connect(_open_presentation)
	crit_desk.open_presentation = _open_crit_presentation
	crit_desk.close_presentation = presentation.close
	crit_desk.frame_requested.connect(presentation.request_stream_frame)
	add_child(crit_desk)
	ui.crit_desk_toggled.connect(_toggle_crit_desk)
	ui.fullscreen_requested.connect(_toggle_fullscreen)
	ui.video_requested.connect(_video_dialog)
	ui.daylight_cycle_changed.connect(_set_daylight_duration)
	ui.edit_requested.connect(_edit_project)
	ui.lift_requested.connect(_take_lift)
	ui.action_requested.connect(_action)
	ui.daylight_changed.connect(_daylight_changed)
	ui.season_changed.connect(_season_changed)
	ui.weather_changed.connect(_weather_changed)
	ui.life_changed.connect(_life_changed)
	ui.people_count_changed.connect(_people_count_changed)
	population_save_timer.one_shot = true
	population_save_timer.wait_time = .4
	population_save_timer.timeout.connect(_remember_project_session)
	add_child(population_save_timer)
	ui.visitor_appearance_changed.connect(_visitor_appearance_changed)
	visitor_save_timer.one_shot = true
	visitor_save_timer.wait_time = 0.4
	visitor_save_timer.timeout.connect(_save_visitor_preferences)
	add_child(visitor_save_timer)
	_load_visitor_preferences()
	ui.city_context_changed.connect(_show_city)
	ui.update_requested.connect(_update_action)
	frame_layer = ui.get_child(0)
	get_window().min_size = Vector2i(670, 420)
	get_window().files_dropped.connect(func(files):
		if not files.is_empty():
			_open_project(files[0]))
	_make_world()
	add_child(locomotion_debug)
	locomotion_debug.configure(population)
	add_child(presentation)
	presentation.build(ui,view)
	presentation.viewport.size_changed.connect(_update_browser_render_scale)
	_build_browser_notice()
	ui.set_sound(scene_audio.enabled)
	presentation.fullscreen_requested.connect(_toggle_fullscreen)
	presentation.shot_selected.connect(_presentation_shot)
	presentation.replay_requested.connect(func(): _presentation_shot(presentation_playback.look))
	presentation.shared_save_requested.connect(presentation_sync.save)
	presentation.shared_retry_requested.connect(presentation_sync.retry)
	presentation_sync.received.connect(presentation.apply_shared)
	presentation_sync.status_changed.connect(presentation.set_sync_status)
	add_child(presentation_sync)
	presentation.apply_shared(presentation_sync.current)
	presentation.exited.connect(_close_presentation)
	_load_project_session()
	add_child(floor_study)
	floor_study.hide()
	get_viewport().size_changed.connect(func():
		_update_render_scale()
		if mode == "Floor cuts" and not photo.active:
			_orbit_view())
	add_child(photo)
	photo.build(ui,view)
	photo.close_requested.connect(_toggle_photo)
	photo.capture_requested.connect(_take_photo)
	photo.save_requested.connect(_save_photo)
	photo.print_requested.connect(_choose_print_photo)
	_refresh_window_budget()
	var args := OS.get_cmdline_user_args()
	if args.size() >= 2 and args[0] == "--smoke":
		smoke = true
		if args.size() > 2:
			smoke_winter = args[2]
		working = true
		_start_loading(args[1])
		return
	if _launch_update(_staged_update(),args):
		return
	if OS.get_name() == "Windows":
		var schedule := Timer.new()
		schedule.wait_time = 3600
		add_child(schedule)
		schedule.timeout.connect(_check_updates)
		schedule.start()
		_check_updates()
	if args.size() == 3 and args[0] == "--resume-update" and args[1].get_base_dir() == OS.get_user_data_dir():
		resume_snapshot = args[1]
		source_file = args[2]
		source_digest = FileAccess.get_sha256(source_file)
		_open_project(resume_snapshot,true)
		return
	for arg in args:
		if arg.to_lower().ends_with(".json"):
			_open_project(arg)
			return
	_restore_project_session()

func _exit_tree() -> void:
	if print_photo_worker != null:
		print_photo_worker.wait_to_finish()
	if render_suspended:
		RenderingServer.render_loop_enabled = true
	if not restarting_update:
		_remember_project_session()
	if visitor_preferences_dirty:
		_save_visitor_preferences()
	if editor_process >= 0:
		OS.kill(editor_process)
	_clear_editor_files()
	if video.active():
		video.finish()
	if scene_baker > 0 and OS.is_process_running(scene_baker):
		OS.kill(scene_baker)
	_remove_scene_draft()
	if presentation_baker > 0 and OS.is_process_running(presentation_baker):
		OS.kill(presentation_baker)
	if not presentation_draft.is_empty():
		DirAccess.remove_absolute(presentation_draft)
	for worker in [thread, presentation_thread]:
		if worker != null and worker.is_started():
			var result: Dictionary = worker.wait_to_finish()
			if result.has("model"):
				result.model.free()
	for replacement in preparing_models:
		replacement.free()
	preparing_models.clear()
	# Cached seasonal scenes are detached from the tree, so normal scene teardown
	# does not own their collision bodies or GPU resources.
	for inactive in seasonal_scenes.values():
		inactive.model.free()
	seasonal_scenes.clear()

func _make_world() -> void:
	sky = Environment.new()
	add_child(weather)
	sky.sky = weather.build()
	sky.background_mode = Environment.BG_SKY
	sky.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	sky.ambient_light_sky_contribution = 0.86
	sky.ambient_light_energy = 0.74
	sky.tonemap_mode = Environment.TONE_MAPPER_AGX
	sky.ssao_radius = 0.65
	sky.ssao_intensity = 1.5
	sky.ssil_radius = 1.85
	sky.ssil_intensity = 0.74
	sky.ssr_max_steps = 44
	sky.ssr_depth_tolerance = 0.26
	# A subtle depth haze ties the river terrain and distant skyline together.
	sky.fog_density = 0.00068
	sky.fog_sky_affect = 0.08
	sky.fog_light_energy = 0.58
	var env := WorldEnvironment.new()
	env.environment = sky
	add_child(env)
	sun = DirectionalLight3D.new()
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_blend_splits = true
	add_child(sun)
	sun.look_at(Vector3(-0.5, -0.8, -0.3))
	walker = CharacterBody3D.new()
	walker.floor_snap_length = 0.34
	walker.floor_max_angle = deg_to_rad(46)
	var shape := CollisionShape3D.new()
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.20
	capsule.height = 1.68
	shape.shape = capsule
	shape.position.y = 0.84
	walker.add_child(shape)
	add_child(walker)
	view = Camera3D.new()
	view.fov = 66
	view.far = 2300
	view.near = 0.048
	add_child(view)
	view.current = true
	_quality(current_quality)
	_orbit_view()

func _quality(setting: int) -> void:
	current_quality = setting
	sky.ssao_enabled = setting > 0
	sky.ssil_enabled = setting > 0
	sky.ssr_enabled = setting == 2
	sky.sdfgi_enabled = setting == 2
	sky.glow_enabled = setting > 0
	sky.glow_intensity = 0.19
	sky.fog_enabled = setting > 0 or float(weather.preset.get("haze",0)) > .20
	_update_render_scale()
	_apply_shadow_profile()
	_apply_city_ranges()
	last_light_center = Vector3.INF

func _load_display_preferences() -> void:
	display_preferences.load(DISPLAY_PREFERENCES)
	var quality: Variant = display_preferences.get_value("rendering","quality",0)
	var limit: Variant = display_preferences.get_value("rendering","frame_limit",StudioWindow.DEFAULT_FRAME_LIMIT)
	current_quality = clampi(quality,0,2) if quality is int else 0
	# Previous Studio builds stored 30 when another display setting was saved.
	var legacy_default: bool = limit == 30 and not display_preferences.get_value("rendering","frame_limit_selected",false)
	frame_limit = limit if limit is int and limit in StudioWindow.FRAME_LIMITS and not legacy_default else StudioWindow.DEFAULT_FRAME_LIMIT
	scene_audio.enabled = display_preferences.get_value("audio","enabled",true) == true
	ui.set_render_preferences(current_quality,frame_limit)

func _save_display_preferences() -> void:
	display_preferences.set_value("rendering","quality",current_quality)
	display_preferences.set_value("rendering","frame_limit",frame_limit)
	display_preferences.set_value("audio","enabled",scene_audio.enabled)
	if display_preferences.save(DISPLAY_PREFERENCES) != OK:
		push_warning("Studio could not save the rendering preferences.")

func _toggle_sound() -> void:
	scene_audio.enabled = not scene_audio.enabled
	if not scene_audio.enabled:
		scene_audio.silence()
	ui.set_sound(scene_audio.enabled)
	_save_display_preferences()

func _update_render_scale() -> void:
	var smooth := current_quality == 0
	var upscale := current_quality == 2 and not photo.active and RenderingServer.get_rendering_device() != null
	var scale := _render_scale(get_window().size,smooth,upscale)
	var viewport := get_viewport()
	viewport.use_taa = not smooth
	viewport.scaling_3d_mode = Viewport.SCALING_3D_MODE_FSR if upscale else Viewport.SCALING_3D_MODE_BILINEAR
	viewport.scaling_3d_scale = scale
	# Strong sharpening amplifies small changes in the temporal samples along thin steelwork.
	viewport.fsr_sharpness = 1.6
	viewport.msaa_3d = Viewport.MSAA_DISABLED
	viewport.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if smooth else Viewport.SCREEN_SPACE_AA_DISABLED
	if presentation.active:
		presentation.viewport.scaling_3d_mode = viewport.scaling_3d_mode
		presentation.viewport.scaling_3d_scale = scale
		presentation.viewport.fsr_sharpness = viewport.fsr_sharpness
		presentation.viewport.use_taa = viewport.use_taa
		presentation.viewport.screen_space_aa = viewport.screen_space_aa
		_update_browser_render_scale()

func _render_scale(size: Vector2i, smooth: bool, upscale: bool) -> float:
	var pixels := maxf(float(size.x)*float(size.y),1.0)
	if smooth:
		return clampf(sqrt(SMOOTH_PIXELS/pixels),.25,.82)
	if upscale:
		return clampf(sqrt(ULTRA_PIXELS/pixels),.35,.85)
	return 1.0

func _update_browser_render_scale() -> void:
	if presentation.active and presentation.browser_playback:
		var pane := presentation.viewport
		var upscale := pane.scaling_3d_mode == Viewport.SCALING_3D_MODE_FSR
		pane.scaling_3d_scale = _render_scale(pane.size,current_quality == 0,upscale)

func _refresh_window_budget() -> void:
	var window := get_window()
	var minimized := window.mode == Window.MODE_MINIMIZED
	var printing_frame := print_photo_pending and print_photo_worker == null
	var capturing := video.active() or photo.capturing or screenshot_capturing or printing_frame or crit_desk.is_streaming()
	var idle := DisplayServer.get_name() != "headless" and not capturing and minimized
	if dragged and not window.has_focus():
		dragged = false
	background_idle = idle
	var ceiling := mini(frame_limit,BACKGROUND_FPS) if idle else frame_limit
	if Engine.max_fps != ceiling:
		Engine.max_fps = ceiling
	var suspend := idle
	if render_suspended != suspend:
		render_suspended = suspend
		RenderingServer.render_loop_enabled = not suspend

func _dialog(title: String, ending: String, select: Callable, saving := false, directory := "") -> void:
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	var dialog := FileDialog.new()
	dialog.title = title
	dialog.access = FileDialog.ACCESS_FILESYSTEM
	dialog.use_native_dialog = true
	dialog.file_mode = FileDialog.FILE_MODE_SAVE_FILE if saving else FileDialog.FILE_MODE_OPEN_FILE
	dialog.add_filter("*." + ending, ending.to_upper() + " files")
	add_child(dialog)
	if not directory.is_empty() and DirAccess.dir_exists_absolute(directory):
		dialog.current_dir = directory
	dialog.file_selected.connect(select)
	dialog.visibility_changed.connect(func():
		if not dialog.visible:
			dialog.queue_free.call_deferred())
	dialog.popup_centered_ratio(0.72)

func _open_dialog() -> void:
	if not working:
		_dialog("Open a Poly Nation project", "json", _open_project)

func _save_dialog() -> void:
	if authored.is_empty() or working:
		return
	_dialog("Save Poly Nation project", "json", func(path: String):
		var file := FileAccess.open(path, FileAccess.WRITE)
		if file == null:
			ui.set_status("The project could not be saved at that location.")
			return
		file.store_string(JSON.stringify(authored, "\t"))
		file.close()
		source_file = path
		source_digest = FileAccess.get_sha256(path)
		_remember_project_session()
		ui.set_status("Saved " + path.get_file()), true)

func _video_dialog(speed: int) -> void:
	if world == null or mode != "Explore" or photo.active or working or video.active():
		return
	_dialog("Save a Poly Nation walk" if speed == 1 else "Save a Poly Nation hyperlapse","avi",
		func(path: String): _start_video(path,speed),true)

func _start_video(path: String, speed: int) -> void:
	if not path.to_lower().ends_with(".avi"):
		path += ".avi"
	if not video.begin(path,speed):
		ui.set_status("The video could not be created at that location.")
		return
	video_title = get_window().title
	get_window().title = ("Recording live walk" if speed == 1 else "Recording live %d× hyperlapse" % speed) + "  ·  F9 to stop"
	frame_layer.hide()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	RenderingServer.frame_post_draw.connect(_record_video_frame)

func _record_video_frame() -> void:
	var slot := video.next_frame(Time.get_ticks_usec()/1000000.0)
	if not video.needs_frame(slot):
		return
	var error := video.sample(get_viewport().get_texture().get_image(),slot)
	if error != OK:
		_finish_video("Recording size limit reached. " if error == ERR_OUT_OF_MEMORY else "Capture stopped. ")

func _finish_video(notice := "") -> void:
	if not video.active():
		return
	RenderingServer.frame_post_draw.disconnect(_record_video_frame)
	var saved := video.finish()
	get_window().title = video_title
	frame_layer.show()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if saved == OK:
		ui.set_status(notice + "Saved " + video.path.get_file())
	elif saved == ERR_UNAVAILABLE:
		ui.set_status(notice + "No video frames were captured.")
	elif FileAccess.file_exists(video.temporary):
		ui.set_status(notice + "The video could not be moved. File: " + video.temporary)
	else:
		ui.set_status(notice + "The video could not be saved.")

func _capture_dialog() -> void:
	if world != null:
		_dialog("Save a studio screenshot", "png", _capture, true)

func _capture(path: String) -> void:
	screenshot_capturing = true
	_refresh_window_budget()
	frame_layer.hide()
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	frame_layer.show()
	screenshot_capturing = false
	if image != null and image.save_png(path) == OK:
		ui.set_status("Saved " + path.get_file())
	else:
		ui.set_status("The screenshot could not be saved.")

func _toggle_photo() -> void:
	if world == null or working or photo.capturing or video.active():
		return
	dragged = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if photo.active:
		photo.finish()
		frame_layer.show()
		_update_render_scale()
		_apply_shadow_profile()
		_apply_city_ranges()
		return
	if mode == "Explore":
		_walk_view()
	frame_layer.hide()
	photo.start()
	_update_render_scale()
	_apply_shadow_profile()
	_apply_city_ranges()

func _take_photo() -> void:
	if not photo.active or photo.capturing or photo.review_image != null:
		return
	dragged = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	var title := get_window().title
	var duration := photo.exposure_duration()
	if duration >= 1.0:
		get_window().title = "Poly Nation Studio · Exposing for %.0f s" % duration
	var image: Image = await photo.expose()
	get_window().title = title
	if image == null or image.is_empty():
		photo._notice.text = "The camera could not capture a frame."
		return
	photo.show_review(image)

func _save_photo() -> void:
	var image := photo.review_image
	if image == null:
		return
	var preferences := ConfigFile.new()
	preferences.load(PHOTO_PREFERENCES)
	var directory := str(preferences.get_value("save","directory",OS.get_system_dir(OS.SYSTEM_DIR_PICTURES)))
	if not DirAccess.dir_exists_absolute(directory):
		directory = OS.get_system_dir(OS.SYSTEM_DIR_PICTURES)
	_dialog("Save a Poly Nation photograph","png",func(path: String):
		if not path.to_lower().ends_with(".png"):
			path += ".png"
		if image.save_png(path) != OK:
			photo.review_status("The photograph could not be saved at that location.")
			return
		preferences.set_value("save","directory",path.get_base_dir())
		var message := "Saved " + path.get_file()
		if preferences.save(PHOTO_PREFERENCES) != OK:
			message += ". The save folder preference could not be stored."
		photo.review_status(message),true,directory)

func _choose_print_photo(dimensions: Vector2i, dpi: int) -> void:
	if not photo.active or world == null or working or print_photo_pending or photo.capturing:
		return
	if not photo.print_size_supported(dimensions):
		photo.set_print_status(false,"Choose a smaller print size or DPI.")
		return
	var framing := photo.print_camera_settings()
	var preferences := ConfigFile.new()
	preferences.load(PHOTO_PREFERENCES)
	var directory := str(preferences.get_value("save","directory",OS.get_system_dir(OS.SYSTEM_DIR_PICTURES)))
	_dialog("Save a high-resolution photograph","png",func(path: String):
		_render_print_photo(path,dimensions,dpi,framing),true,directory)

func _render_print_photo(path: String, dimensions: Vector2i, dpi: int, framing: Dictionary) -> void:
	if print_photo_pending or working or world == null:
		return
	print_photo_pending = true
	print_photo_path = path if path.to_lower().ends_with(".png") else path + ".png"
	photo.set_print_status(true,"Rendering %d × %d…" % [dimensions.x,dimensions.y])
	_refresh_window_budget()
	var image := await photo.render_print_frame(dimensions,framing)
	if image == null or image.is_empty() or image.get_size() != dimensions:
		_finish_print_photo(ERR_CANT_CREATE)
		return
	photo.set_print_status(true,"Saving the print PNG…")
	print_photo_worker = Thread.new()
	var error := print_photo_worker.start(Photos.write_print_png.bind(image,print_photo_path,dpi))
	if error != OK:
		print_photo_worker = null
		_finish_print_photo(error)

func _poll_print_photo() -> void:
	if print_photo_worker == null or print_photo_worker.is_alive():
		return
	var error: int = print_photo_worker.wait_to_finish()
	print_photo_worker = null
	_finish_print_photo(error)

func _finish_print_photo(error: int) -> void:
	print_photo_pending = false
	var message := "The print photograph could not be saved."
	if error == OK:
		message = "Saved " + print_photo_path.get_file()
		var preferences := ConfigFile.new()
		preferences.load(PHOTO_PREFERENCES)
		preferences.set_value("save","directory",print_photo_path.get_base_dir())
		preferences.save(PHOTO_PREFERENCES)
	photo.set_print_status(false,message)
	ui.set_status(message)
	print_photo_path = ""

func _baker() -> String:
	var override := OS.get_environment("POLY_NATION_BAKER")
	if not override.is_empty():
		return override
	return OS.get_executable_path().get_base_dir().path_join(BAKER_WINDOWS)

func _edit_project() -> void:
	if authored.is_empty() or working or photo.active:
		return
	_finish_video()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	editor_session = ProjectSettings.globalize_path("user://project-editor/%d-%d" % [OS.get_process_id(), Time.get_ticks_usec()])
	DirAccess.make_dir_recursive_absolute(editor_session)
	var file := FileAccess.open(editor_session.path_join("incoming.json"), FileAccess.WRITE)
	if file == null:
		_clear_editor_files()
		ui.set_status("The project editor could not write a local draft.")
		return
	file.store_string(JSON.stringify(authored))
	file.close()
	var parent := str(DisplayServer.window_get_native_handle(DisplayServer.WINDOW_HANDLE))
	editor_process = OS.create_process(_baker(), PackedStringArray(["--edit-project", editor_session, parent]), false)
	if editor_process < 0:
		_clear_editor_files()
		ui.set_status("The local project editor could not start.")
		return
	working = true
	ui.set_status("Project settings open. Apply and rebuild to test your changes.", true)
	while OS.is_process_running(editor_process):
		await get_tree().create_timer(0.22).timeout
	editor_process = -1
	var request := editor_session.path_join("scene-request.json")
	var message := FileAccess.get_file_as_string(editor_session.path_join("host-error.txt")).strip_edges()
	var draft: Variant = JSON.parse_string(FileAccess.get_file_as_string(request)) if FileAccess.file_exists(request) else null
	_clear_editor_files()
	working = false
	if draft is Dictionary and draft.get("state") is Dictionary:
		editor_rebuild = true
		_open_draft(draft)
	elif not message.is_empty():
		ui.set_status(message)
	else:
		ui.set_status("Project ready")

func _clear_editor_files() -> void:
	if editor_session.is_empty():
		return
	for name in DirAccess.get_files_at(editor_session):
		DirAccess.remove_absolute(editor_session.path_join(name))
	DirAccess.remove_absolute(editor_session)
	editor_session = ""

func _open_draft(draft: Dictionary) -> void:
	var path := ProjectSettings.globalize_path("user://design-draft-%d.json" % OS.get_process_id())
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		_fail("The local project draft could not be written.")
		return
	file.store_string(JSON.stringify(draft))
	file.close()
	scene_draft = path
	_open_project(path, true)

func _remove_scene_draft() -> void:
	if not scene_draft.is_empty():
		DirAccess.remove_absolute(scene_draft)
		scene_draft = ""

func _daylight_changed(date: String, minutes: float) -> void:
	if authored.is_empty() or editor_process >= 0:
		return
	if not Daylight.valid_date(date):
		ui.set_daylight(str(authored.site.sunDate),float(authored.site.sunTime))
		if not working:
			ui.set_status("Use a date in YYYY-MM-DD format.")
		return
	daylight_preview = -1.0
	authored.site.sunDate = date
	authored.site.sunTime = roundi(minutes)
	ui.set_daylight(date,minutes)
	_apply_sun()

func _season_changed(season: String) -> void:
	if authored.is_empty() or season == str(authored.site.season):
		return
	if working or not trip.is_empty() or swing.seat >= 0 or not ride_access.ride.is_empty():
		ui.set_season(str(authored.site.season))
		if not working:
			ui.set_status("Leave the lift or ride before changing season.")
		return
	requested_season = season
	if seasonal_scenes.has(season):
		await _install_scene(seasonal_scenes[season])
		return
	var draft := authored.duplicate(true)
	draft.site.season = season
	_open_draft(draft)

func _weather_changed(id: String) -> void:
	if authored.is_empty() or working:
		return
	authored.site.weather = id if id in Weather.ORDER else "clear"
	_apply_sun()

func _load_project_session() -> void:
	if session.load(PROJECT_SESSION) != OK:
		return
	for path in session.get_value("session","recent",[]):
		if path is String and FileAccess.file_exists(path):
			recent.append(path)
	ui.set_recent_projects(recent)

func _restore_project_session() -> void:
	var snapshot: Variant = session.get_value("session","project",{})
	if not snapshot is Dictionary or not snapshot.get("state") is Dictionary:
		return
	source_file = str(session.get_value("session","source",""))
	source_digest = str(session.get_value("session","source_digest",""))
	# An externally updated JSON takes priority over the locally remembered copy.
	if FileAccess.file_exists(source_file) and FileAccess.get_sha256(source_file) != source_digest:
		_open_project(source_file)
		return
	var key := str(session.get_value("session","scene",""))
	var safe_key := RegEx.create_from_string("^[0-9a-f]{64}(-summer|-winter)?$")
	var same_epoch: bool = session.get_value("session","epoch","") == SCENE_CACHE_EPOCH
	if same_epoch and safe_key.search(key) != null:
		cache = ProjectSettings.globalize_path("user://scenes/"+SCENE_CACHE_EPOCH+"-"+key)
		if FileAccess.file_exists(cache.path_join("ready")):
			pending_design_hash = key.left(64)
			restoring = snapshot
			working = true
			_start_loading(cache)
			return
	_open_draft(snapshot)

func _remember_project_session() -> Error:
	if smoke or authored.is_empty():
		return OK
	if FileAccess.file_exists(source_file):
		recent.erase(source_file)
		recent.push_front(source_file)
		if recent.size() > 8:
			recent.resize(8)
	var key := active_cache.get_file().trim_prefix(SCENE_CACHE_EPOCH+"-")
	session.set_value("session","epoch",SCENE_CACHE_EPOCH)
	session.set_value("session","scene",key)
	session.set_value("session","project",authored)
	session.set_value("session","source",source_file)
	session.set_value("session","source_digest",source_digest)
	session.set_value("session","recent",recent)
	var draft := PROJECT_SESSION + ".pending"
	var error := session.save(draft)
	if error == OK:
		error = DirAccess.rename_absolute(draft,PROJECT_SESSION)
	if is_instance_valid(ui) and ui.is_inside_tree():
		ui.set_recent_projects(recent)
	return error

func _open_project(path: String, draft := false) -> void:
	if working:
		return
	if not FileAccess.file_exists(path) or not path.to_lower().ends_with(".json"):
		ui.set_status("Choose a Poly Nation JSON project file.")
		return
	if requested_season.is_empty():
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	presentation.close()
	_finish_video()
	var digest := FileAccess.get_sha256(path)
	if digest.is_empty():
		_fail("The selected project could not be read.")
		return
	pending_source_file = "" if draft else path
	if requested_season.is_empty():
		pending_design_hash = digest
	var cache_key := pending_design_hash if requested_season.is_empty() else design_hash+"-"+requested_season
	cache = ProjectSettings.globalize_path("user://scenes/" + SCENE_CACHE_EPOCH + "-" + cache_key)
	working = true
	if FileAccess.file_exists(cache.path_join("ready")):
		_start_loading(cache,path)
		return
	_bake_scene(path,cache)

func _bake_scene(source: String, target: String) -> void:
	var generator := _baker()
	if not FileAccess.file_exists(generator):
		_fail("The project generator is missing. Extract the entire Studio download.")
		return
	if DirAccess.make_dir_recursive_absolute(target) != OK:
		_fail("The scene cache could not be created.")
		return
	DirAccess.remove_absolute(target.path_join("error.txt"))
	var progress := target.path_join("progress.txt")
	DirAccess.remove_absolute(progress)
	scene_baker = OS.create_process(generator, PackedStringArray([source,target,"--live"]), false)
	if scene_baker < 0:
		_fail("The local project generator could not start.")
		return
	var notice := "Fitting the project and preparing native materials…" if requested_season.is_empty() else "Preparing the " + requested_season + " site…"
	ui.set_status(notice, true)
	while OS.is_process_running(scene_baker):
		if FileAccess.file_exists(progress):
			var stage := FileAccess.get_file_as_string(progress).strip_edges()
			var update := stage.capitalize() + "…"
			if not stage.is_empty() and notice != update:
				notice = update
				ui.set_status(notice,true)
		await get_tree().create_timer(0.30).timeout
	scene_baker = -1
	if FileAccess.file_exists(target.path_join("ready")):
		_start_loading(target)
	else:
		var message := FileAccess.get_file_as_string(target.path_join("error.txt")).strip_edges()
		_fail("Could not open the project. " + (message.split("\n")[0] if not message.is_empty()
			else "The local project generator closed before saving the scene."))

func _start_loading(path: String, rebuild_source := "") -> void:
	ui.set_status("Loading geometry into the native renderer…", true)
	thread = Thread.new()
	if thread.start(_read_scene.bind(path)) != OK:
		thread = null
		restoring = {}
		_fail("The native scene loader could not start.")
		return
	while thread.is_alive():
		await get_tree().create_timer(0.17).timeout
	var result: Dictionary = thread.wait_to_finish()
	thread = null
	if not result.has("model"):
		if not smoke:
			DirAccess.remove_absolute(path.path_join("ready"))
		if not restoring.is_empty():
			var snapshot := restoring
			restoring = {}
			working = false
			_open_draft(snapshot)
			return
		if not rebuild_source.is_empty():
			await _bake_scene(rebuild_source,path)
			return
		_fail(str(result.get("error","The native scene could not be loaded.")))
		return
	_remove_scene_draft()
	if not restoring.is_empty():
		result.project = restoring
		restoring = {}
	await _install_scene(result)
	if smoke:
		await _verify_native_scene()

func _verify_native_scene() -> void:
	# Exercise the imported bodies and a complete cab journey before publishing a package.
	await get_tree().physics_frame
	await get_tree().physics_frame
	if ui.toolbar.size.y > 76 or ui.wordmark.get_line_count() != 1 or ui.date_label.get_line_count() != 1:
		_fail("A native header or date label wraps outside its control.")
		return
	var ray := PhysicsRayQueryParameters3D.create(entry+Vector3.UP, entry-Vector3.UP*2.4)
	if get_world_3d().direct_space_state.intersect_ray(ray).is_empty():
		_fail("The native entrance has no walking surface.")
		return
	if not finishes.has_profiles():
		_fail("The native finish profiles were not applied.")
		return
	if not _verify_floor_study():
		return
	if scene_meta.has("life") and not _verify_site_life():
		return
	var date := str(authored.site.sunDate)
	var expected := vec(scene_meta.sunlight).rotated(Vector3.UP,float(scene_meta.get("sunBearing",0)))
	if Daylight.direction(date,float(authored.site.sunTime),float(scene_meta.get("sunBearing",0))).distance_to(expected) > 0.002:
		_fail("Native daylight differs from the project time and location.")
		return
	_daylight_changed(date,1410)
	var fins := atrium_fins.instances
	var night_blade := fins.get_instance_transform(0) if fins != null else Transform3D.IDENTITY
	if sun.light_energy > 0.01 or atrium_bounce.any(func(light): return light.visible):
		_fail("The night control did not lower the sun.")
		return
	_daylight_changed(date,720)
	if sun.light_energy < 0.2:
		_fail("The day control did not restore sunlight.")
		return
	if scene_meta.has("atriumDaylight") and (atrium_bounce.size() != 9 or atrium_bounce.any(func(light): return not light.visible)):
		_fail("The atrium did not receive its daytime diffuse fill.")
		return
	if fins != null and DisplayServer.get_name() != "headless":
		var day_blade := fins.get_instance_transform(0)
		var moved := not night_blade.basis.is_equal_approx(day_blade.basis)
		if moved != (atrium_fins.mode != "open") or not day_blade.origin.is_equal_approx(night_blade.origin):
			_fail("The daylight control did not pose the atrium fins at their fixed hinges.")
			return
	# Test the door leaves with the avatar alone. Visitors can open doors from either side.
	set_physics_process(false)
	population.advance(0.0,focus,false,false)
	if not _verify_swing_stair():
		return
	var module_doors := move_doors.filter(func(door): return not door.get("lobby",false) and not door.has("room"))
	if not module_doors.is_empty():
		var door: Dictionary = module_doors[0]
		var along := Vector3(cos(door.yaw),0,sin(door.yaw))
		walker.position = vec(door.sill) - along * 1.04 + Vector3.UP * 0.032
		_update_doors(1.0)
		if door.get("private", false):
			if door_target != door or float(door.amount) > 0.01 or not walker.test_move(walker.transform,along*1.8):
				_fail("The private module door did not start closed and collidable.")
				return
			_change_mode("Explore")
			walker.position = vec(door.sill) - along * 1.04 + Vector3.UP * 0.032
			_update_doors(0.0)
			_action()
			_update_doors(1.0)
			await get_tree().physics_frame
		if float(door.amount) < 0.99 or walker.test_move(walker.transform,along*1.8):
			_fail("The native module doorway is blocked after opening.")
			return
	for door in move_doors.filter(func(leaf): return leaf.get("lobby",false) and leaf.side > 0):
		var along := Vector3(cos(door.yaw),0,sin(door.yaw))
		walker.position = vec(door.sill) + along * 0.56 + Vector3.UP * 0.042
		_update_doors(1.0)
		if float(door.amount) < 0.99 or baked_nodes[door.nodes[0]].position.length() < float(door.travel)-0.05 or walker.test_move(walker.transform,-along*1.13):
			_fail("The glazed lobby doorway did not open across the public approach.")
			return
	var checked_rooms := 0
	for door in move_doors.filter(func(leaf): return leaf.has("room")):
		var along := Vector3(cos(door.yaw),0,sin(door.yaw))
		walker.position = vec(door.sill) - along * 0.60 + Vector3.UP * 0.04
		_update_doors(0.0)
		if door_target != door:
			_fail("A core programme door could not be selected at its threshold: " + str(door.room))
			return
		if not walker.test_move(walker.transform,along*1.32):
			_fail("A core programme door did not block its threshold: %s (opening %.2f)." % [door.room,float(door.amount)])
			return
		_action()
		_update_doors(1.0)
		await get_tree().physics_frame
		if not door.open or walker.test_move(walker.transform,along*1.32):
			_fail("An open core programme door blocked its threshold: " + str(door.room))
			return
		door.open = false
		_update_doors(1.0)
		checked_rooms += 1
	set_physics_process(true)
	if checked_rooms > 0:
		print("NATIVE_CORE_ROOMS %d closable door thresholds verified" % checked_rooms)
	var access: Array = scene_meta.lift
	if access.size() > 1:
		var from: Dictionary = access[0]
		var top: Dictionary = from
		for stop in access:
			if stop.bank == from.bank and stop.f > top.f:
				top = stop
		_change_mode("Explore")
		var cab_leaves: Array = scene_meta.moving.get("Assembly_Core_Lift_Cab_Door/%d/1" % int(from.bank),[])
		if cab_leaves.is_empty():
			_fail("The imported cab is missing its separate sliding door.")
			return
		var leaf: MeshInstance3D = baked_nodes[cab_leaves[0]]
		_opening(from,1.0)
		if leaf.position.length() < 0.4:
			_fail("The cabin door did not open at the landing.")
			return
		_opening(from,0.0)
		walker.position = vec(from.landing)
		_find_landing()
		_take_lift(-1)
		if not ui.lift_wait.visible or ui.lift_wait_title.text != "Waiting for lift":
			_fail("A native lift call did not show its waiting status.")
			return
		for step in range(20):
			_advance_trip(0.12)
		if ui.lift_wait.visible or not trip.get("selecting",false):
			_fail("The native lift did not replace waiting status with floor selection.")
			return
		_take_lift(int(top.id))
		if trip.is_empty():
			_fail("The native lift entrance is unavailable.")
			return
		for step in range(160):
			if trip.is_empty():
				break
			_advance_trip(0.18)
		if not trip.is_empty() or walker.position.distance_to(vec(top.landing)) > 0.10:
			_fail("The native lift did not reach the requested landing.")
			return
		if absf(leaf.position.y-(float(top.seat[1])-float(top.base))) > 0.03:
			_fail("The cabin door did not travel with its car.")
			return
	if not _verify_lift_cab_lights():
		return
	if not swing.data.is_empty() and swing.data.anchor != null:
		_change_mode("Explore")
		walker.position = swing.anchor
		var platform := PhysicsRayQueryParameters3D.create(swing.anchor+Vector3.UP*0.16,swing.anchor-Vector3.UP*0.42)
		var chains_per_chair: int = swing.suspension.get("eyes",[[-0.22,0.0],[0.22,0.0]]).size()
		var articulated := 0
		for key: String in swing.pieces:
			articulated += int(key.begins_with("Desktop_Swing_Crown/") or key.begins_with("Desktop_Swing_Seat/")
				or key.begins_with("Desktop_Swing_Chain/"))
		if get_world_3d().direct_space_state.intersect_ray(platform).is_empty() or articulated != 1+swing.gondolas*(1+chains_per_chair):
			_fail("The tower swing is missing its platform or articulated seat assemblies.")
			return
		_swing_action()
		if swing.seat < 0:
			_fail("The native swing platform did not allow boarding.")
			return
		var boarding_height := swing.eye().y
		swing.advance(29.0,walker.position)
		if swing.eye().y < boarding_height+5.0:
			_fail("The passenger viewpoint did not ascend with the swings.")
			return
		var from_seat := swing.eye()
		var heading := swing.view_heading()
		swing.advance(0.08,walker.position)
		if (swing.eye()-from_seat).dot(Vector3(cos(heading),0,sin(heading))) <= 0.0:
			_fail("The passenger camera faced against the swings' direction of travel.")
			return
		if swing.data.has("direction") and (swing.direction != -1 or swing.view_up().y >= 0.90
			or not _verify_swing_companions()):
			_fail("The reverse swing cycle did not bank the seats or place the two companions.")
			return
		_swing_action()
		swing.advance(float(swing.data.duration)-swing.clock-0.2,walker.position)
		if not swing.landed or swing.seat >= 0:
			_fail("The swing did not unload after returning to the platform.")
			return
		_leave_swing()
	if not smoke_winter.is_empty():
		var summer_world := world
		var view_feet := walker.position
		var summer_weather := str(authored.site.get("weather","clear"))
		var verify_precipitation := scene_meta.has("weather")
		if verify_precipitation:
			_weather_changed("precipitation")
		var winter_scene := _read_scene(smoke_winter)
		requested_season = "winter"
		await _install_scene(winter_scene)
		if not scene_meta.winter or float(authored.site.sunTime) != 720 or walker.position.distance_to(view_feet) > 0.5:
			_fail("Changing season did not retain the visitor position and daylight.")
			return
		for passenger in population.passengers:
			if str(passenger.binding).begins_with("canal-") and not site_motion.tracks.has(passenger.binding):
				_fail("A winter canal visitor lost its fitted motion route.")
				return
		if verify_precipitation and (authored.site.weather != "precipitation" or weather.kind != "snow"):
			_fail("Changing season did not turn the current rainfall into snowfall.")
			return
		var before := [rides_running, show_people, show_wildlife]
		var settings := ["motion", "people", "wildlife"]
		for i in settings.size():
			_life_changed(settings[i], not before[i])
		await _season_changed("summer")
		if world != summer_world or scene_meta.winter:
			_fail("The cached summer scene did not restore.")
			return
		if [rides_running, show_people, show_wildlife] != [not before[0], not before[1], not before[2]]:
			_fail("Changing season reverted the current site life settings.")
			return
		for i in settings.size():
			_life_changed(settings[i], before[i])
		if verify_precipitation:
			if weather.kind != "rain":
				_fail("Restoring the summer scene did not turn snowfall back into rain.")
				return
			_weather_changed(summer_weather)
	if (not _verify_explore_daylight() or not _verify_photo() or not _verify_module_lights()
		or not _verify_site_light_pools() or not _verify_weather() or not _verify_city_context() or not _verify_ultra_profile()):
		return
	print("NATIVE_READY seed=%d floors=%d modules=%d meshes=%d lifts=%d" % [
		int(scene_meta.seed), int(scene_meta.floors), int(scene_meta.modules), baked_nodes.size(), access.size()])
	get_tree().quit(0)

func _verify_lift_cab_lights() -> bool:
	var fixtures: Array = scene_meta.get("liftLights", [])
	var moving: Dictionary = scene_meta.moving
	var cab_bindings := moving.keys().filter(func(key): return str(key).begins_with("Assembly_Core_Lift_Cab/"))
	if fixtures.size() != cab_bindings.size():
		_fail("A native lift cab is missing its ceiling light.")
		return false
	for fixture: Dictionary in fixtures:
		var body: MeshInstance3D = baked_nodes[moving[fixture.binding].front()]
		var light := body.get_node_or_null("LiftCabDownlight") as SpotLight3D
		if light == null or not light.is_visible_in_tree() or not light.shadow_enabled \
			or light.spot_range < 2.4 or not (-light.basis.z).is_equal_approx(Vector3.DOWN):
			_fail("A native lift ceiling light could not light the cabin below it.")
			return false
		if light.global_position.distance_to(vec(fixture.position)+body.position) > .001:
			_fail("A native ceiling light did not follow its lift cab.")
			return false
	if not fixtures.is_empty():
		print("NATIVE_LIFT_LIGHTS %d fitted ceiling lights verified" % fixtures.size())
	return true

func _verify_swing_stair() -> bool:
	var stations: Array = scene_meta.get("swingStair", [])
	if stations.is_empty():
		return true
	var bottom := vec(stations[0][0]).lerp(vec(stations[0][1]),.5)
	var top := vec(stations[-1][0]).lerp(vec(stations[-1][1]),.5)
	var along := Vector3(top.x-bottom.x,0,top.z-bottom.z).normalized()
	var across := Vector3.UP.cross(along)
	var run := Vector2(top.x-bottom.x,top.z-bottom.z).length()
	for offset in [0.0,-.44,.44]:
		for uphill in [true,false]:
			var direction := along if uphill else -along
			var start := (bottom if uphill else top)-direction*.55+across*float(offset)
			var end := top if uphill else bottom
			walker.position = start+Vector3.UP*.06
			walker.velocity = Vector3.ZERO
			yaw = atan2(direction.z,direction.x)
			var ticks := 0
			while ticks < ceili((run+2.0)/2.5*60.0) and (walker.position-end).dot(direction) < .11:
				_move_walker(1.0/60.0,Vector2(0,1))
				ticks += 1
			if (walker.position-end).dot(direction) < .11 or absf(walker.position.y-end.y) > .13:
				_fail("The swing stair blocked %s travel at lateral offset %.2f m (%s)." % [
					"uphill" if uphill else "downhill",float(offset),str(walker.position)])
				return false
	print("NATIVE_SWING_STAIR %.2f m climb and descent across three lanes" % (top.y-bottom.y))
	return true

func _verify_floor_study() -> bool:
	if floor_study.levels.is_empty():
		return true
	var original := mode
	var selected := floor_study.selected
	_change_mode("Floor cuts")
	if world.visible or not floor_study.visible or view.projection != Camera3D.PROJECTION_ORTHOGONAL:
		_fail("The floor study did not isolate the building in an orthographic view.")
		return false
	for i in floor_study.levels.size():
		_select_floor(i)
		var level: Dictionary = floor_study.levels[i]
		var slice := floor_study.bounds
		if ui.cut_select.selected != i or slice.size.y < .25 or slice.position.y < float(level.bottom)-.003 \
				or slice.end.y > float(level.top)+.003 or floor_study.get_child_count() != level.nodes.size():
			_fail("The floor study contains geometry outside " + str(level.label) + ".")
			return false
	_select_floor(selected)
	_change_mode(original)
	if not world.visible or floor_study.visible:
		_fail("Leaving the floor study did not restore the full model.")
		return false
	print("NATIVE_FLOOR_CUTS %d isolated levels verified" % floor_study.levels.size())
	return true

func _verify_site_light_pools() -> bool:
	var receivers: Array[MeshInstance3D] = []
	for id in scene_meta.get("finishes",{}):
		if int(scene_meta.finishes[id][0]) == 32:
			receivers.append(baked_nodes[id])
	# Older scene caches predate the fitted receiver geometry.
	if receivers.is_empty():
		return true
	var pool := finishes.site_light_pool
	for mesh in receivers:
		if (pool == null or mesh.get_active_material(0) != pool
			or mesh.cast_shadow != GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			or mesh.gi_mode != GeometryInstance3D.GI_MODE_DISABLED):
			_fail("Distant site lighting was not limited to its fitted receiver geometry.")
			return false
	var date := str(authored.site.sunDate)
	var minute := float(authored.site.sunTime)
	_daylight_changed(date,720.0)
	var daytime := float(pool.get_shader_parameter("night_strength"))
	_daylight_changed(date,0.0)
	var nighttime := float(pool.get_shader_parameter("night_strength"))
	_daylight_changed(date,minute)
	if daytime > 0.001 or nighttime < 0.95:
		_fail("The distant site light pools did not follow the day and night cycle.")
		return false
	print("NATIVE_NIGHT_LIGHTS fitted receivers, daytime fade and local shadow budget verified")
	return true

func _verify_city_context() -> bool:
	var context: Dictionary = scene_meta.get("cityContext",{})
	if context.is_empty():
		return true
	var ranges: Dictionary = context.get("ranges", {})
	var previous_mode := mode
	_change_mode("Explore")
	_show_city(false)
	for id in context.nodes:
		var mesh: MeshInstance3D = baked_nodes[id]
		if mesh.visible or mesh.get_child_count() > 0:
			_fail("Calgary context could not be hidden or added a collision body.")
			return false
		var full_range := float(ranges.get(id,0.0))
		var walk_range: float = [2700.0,full_range,3400.0][current_quality] if full_range in [5700.0,7100.0] else full_range
		if (walk_range > 0.0 and mesh.visibility_range_end != walk_range
			or mesh.cast_shadow != GeometryInstance3D.SHADOW_CASTING_SETTING_OFF):
			_fail("Calgary context did not receive its distance limit and shadow settings.")
			return false
	_show_city(true)
	_change_mode("Model")
	for id in ranges:
		if baked_nodes[id].visibility_range_end != float(ranges[id]):
			_fail("Calgary context did not restore its full viewing distance in Model.")
			return false
	_change_mode(previous_mode)
	if not baked_nodes[context.nodes[0]].visible or view.far <= 4000.0:
		_fail("Calgary context did not restore as visible distant massing.")
		return false
	print("NATIVE_CALGARY_CONTEXT %d buildings in %d spatial batches" % [int(context.count),context.nodes.size()])
	return true

func _verify_ultra_profile() -> bool:
	var previous_quality := current_quality
	var previous_mode := mode
	_change_mode("Explore")
	_quality(2)
	var viewport := get_viewport()
	var live_ok := RenderingServer.get_rendering_device() == null or (
		viewport.scaling_3d_mode == Viewport.SCALING_3D_MODE_FSR and viewport.scaling_3d_scale <= .851
		and is_equal_approx(viewport.fsr_sharpness,1.6) and viewport.use_taa)
	var effects_ok := sky.sdfgi_enabled and sky.ssr_enabled and sun.directional_shadow_max_distance == 175.0
	_toggle_photo()
	var photo_ok := photo.active and viewport.scaling_3d_scale == 1.0 and viewport.use_taa \
		and sun.directional_shadow_max_distance == 350.0
	_toggle_photo()
	_quality(previous_quality)
	_change_mode(previous_mode)
	if not live_ok or not effects_ok or not photo_ok:
		_fail("Ultra did not preserve lighting, reflections and native-resolution photography.")
		return false
	print("NATIVE_ULTRA indirect light, reflections, live budgets and full resolution photo verified")
	return true

func _verify_weather() -> bool:
	if not scene_meta.has("weather"):
		return true
	var original := str(authored.site.get("weather","clear"))
	var before := world
	_daylight_changed(str(authored.site.sunDate),720.0)
	_weather_changed("clear")
	var bright := sun.light_energy
	_weather_changed("precipitation")
	if world != before or weather.cover == null or weather.drops == null or not weather.drops.visible or \
			weather.kind != ("snow" if scene_meta.winter else "rain") or sun.light_energy >= bright*.25:
		_fail("The weather preset did not create seasonal precipitation with overcast light.")
		return false
	_weather_changed("windy")
	if weather.drops.visible or float(weather.preset.get("wind",0)) < 2.0:
		_fail("Windy should move clouds faster without precipitation.")
		return false
	_weather_changed(original)
	print("NATIVE_WEATHER sky presets, seasonal precipitation and roof cover verified")
	return true

func _verify_site_life() -> bool:
	var initial: Dictionary = {}
	var first := site_motion.clock
	var longest := 38.0
	var passenger_routes: Array = scene_meta.get("people",[]).map(func(person): return person.binding)
	site_motion.clock = 0.0
	site_motion.advance(0.0)
	for name in scene_meta.life.tracks:
		var nodes: Array = site_motion.parts.get(name,[])
		if nodes.is_empty() and name not in passenger_routes:
			_fail("A moving site feature has no bound geometry: " + name)
			return false
		initial[name] = site_motion.transform_for(name) if nodes.is_empty() else nodes[0].transform
		var track: Dictionary = scene_meta.life.tracks[name]
		longest = maxf(longest,float(track.get("duration",0.0)))
		if track.get("dispatch",false):
			site_motion.launch(name)
	var stationary := initial.duplicate()
	var samples := [9.0,15.0,24.0,38.0]
	for second in range(40,ceili(longest),3):
		samples.append(float(second))
	for sample in samples:
		if stationary.is_empty():
			break
		site_motion.clock = sample
		site_motion.advance(1.0)
		for name in stationary.keys():
			var nodes: Array = site_motion.parts.get(name,[])
			var current: Transform3D = site_motion.transform_for(name) if nodes.is_empty() else nodes[0].transform
			if not current.is_equal_approx(initial[name]):
				stationary.erase(name)
	if not stationary.is_empty():
		_fail("A bound site feature still has its starting pose: " + str(stationary.keys()))
		return false
	site_motion.clock = first
	site_motion.departures.clear()
	site_motion.advance(0.0)
	if not population.actors.is_empty():
		population.advance(0.1,focus,true,true)
		if population.figures.visible_count() == 0:
			_fail("The fitted site activity did not produce any visible figures.")
			return false
		var actor: Dictionary = population.actors[0]
		var start := population._place(actor,0.0,focus).origin
		population.advance(0.7,focus,true,true)
		if start.is_equal_approx(population._place(actor,0.0,focus).origin):
			_fail("Native figures did not progress along their routes.")
			return false
		population.advance(0.08,focus,true,true)
		if not population.actors.any(func(person): return person.get("trail",Vector3.ZERO).length() > 0.01):
			_fail("The visitor material did not receive motion from the moving figures.")
			return false
		var capacity := population.actors.size()+population.passengers.size()+population.companions.size()+population.public_activities.person_count
		if population.figures.visible_count() > capacity:
			_fail("Visitor exposure duplicated the people on the site.")
			return false
		if not population.passengers.is_empty():
			var passenger_trails := false
			for phase in [0.0,9.0,18.0,29.0]:
				site_motion.clock = first+phase
				site_motion.advance(0.0)
				population.advance(0.0,focus,true,true)
				site_motion.advance(0.16)
				population.advance(0.16,focus,true,true)
				passenger_trails = population.passengers.any(func(passenger): return passenger.trail.length() > 0.01)
				if passenger_trails:
					break
			site_motion.clock = first
			site_motion.advance(0.0)
			if not passenger_trails:
				_fail("Motion trails were missing from the ride or canal passengers.")
				return false
		population.advance(0.0,focus,false,false)
		if population.figures.visible_count() != 0:
			_fail("The population visibility controls did not hide its geometry.")
			return false
	print("NATIVE_LIFE tracks=%d figures=%d" % [scene_meta.life.tracks.size(),population.actors.size()])
	return _verify_gantry_exchange() and _verify_boarding()

func _verify_gantry_exchange() -> bool:
	var exchange = site_motion.exchange
	if exchange.data.is_empty():
		return true
	var time: float = exchange.clock
	var first: Dictionary = exchange.data.phases[0]
	var original := "Crane_Cycle_Module_%s_0" % int(first.bay)
	var replacement := "Crane_Cycle_Module_%s_1" % int(first.bay)
	var gate := "Crane_Cycle_Gate_%s" % int(first.bay)
	var parts := [original,replacement,gate,"barge","trolley","spreader","cable0"]
	var fitted: bool = exchange.data.has("rig")
	if fitted:
		parts.append_array(["shoe0","pin0","shoe1","pin1","shoe2","pin2","shoe3","pin3"])
	for part in parts:
		if site_motion.parts.get(part,[]).is_empty():
			_fail("Missing gantry geometry for " + part)
			return false
	exchange.clock = 0.0
	site_motion.advance(0.0)
	if not site_motion.transform_for(original).is_equal_approx(Transform3D.IDENTITY):
		_fail("The original module did not start in its dock.")
		return false
	var installed := false
	var transfer_clear := not fitted
	for frame in exchange.data.phases:
		if int(frame.bay) != int(first.bay) or frame.unload or frame.boarding:
			continue
		if fitted and frame.docking and frame.attached and original in frame.arc:
			exchange.clock = (float(frame.start)+float(frame.end))*0.5
			site_motion.advance(0.0)
			transfer_clear = not site_motion.transform_for(original).is_equal_approx(Transform3D.IDENTITY)
			for i in 4:
				var pin: Transform3D = site_motion.transform_for("pin"+str(i))
				transfer_clear = transfer_clear and is_equal_approx(pin.basis.determinant(),1.0)
		exchange.clock = float(frame.end)-0.001
		site_motion.advance(0.0)
		if site_motion.transform_for(replacement).is_equal_approx(Transform3D.IDENTITY) and 			not site_motion.transform_for(original).is_equal_approx(Transform3D.IDENTITY):
			installed = true
			break
	exchange.clock = time
	site_motion.advance(0.0)
	if not installed:
		_fail("The gantry did not install the replacement module.")
		return false
	if not transfer_clear:
		_fail("The loaded module did not leave its dock with all four hoist pins engaged.")
		return false
	print("NATIVE_GANTRY automatic module exchange verified")
	return true

func _verify_boarding() -> bool:
	var names: Array[String] = []
	var first := site_motion.clock
	var exchange_start := site_motion.exchange.clock
	for stop in ride_access.stops:
		site_motion.exchange.clock = 0.0
		site_motion.clock = 0.0
		site_motion.advance(0.0)
		ride_access.nearby(vec(stop.anchor))
		if ride_access.near.get("id","") != stop.id or not ride_access.docked(stop):
			_fail("A fitted ride could not board at its landing: " + str(stop.name))
			return false
		ride_access.interact()
		var boarding := ride_access.eye()[0]
		var sample := 12.0
		if stop.rule == "launch" or stop.rule == "slide":
			sample = float(stop.duration)*0.42
		site_motion.advance(sample)
		ride_access.advance(sample)
		if boarding.distance_to(ride_access.eye()[0]) < 0.35:
			_fail("A passenger camera did not follow the ride: " + str(stop.name))
			return false
		if stop.rule == "wheel":
			site_motion.clock = 31.0
			site_motion.advance(0.0)
			if ride_access.can_leave():
				_fail("The Ferris wheel offered to unload the wrong cabin.")
				return false
			site_motion.clock = 31.0*float(site_motion.wheel.spokes)
		elif stop.rule == "exchange":
			site_motion.exchange.clock = _exchange_unload_time()
		elif stop.rule == "bumper":
			site_motion.clock = 2.0*float(site_motion.tracks[stop.part].duration)+4.0+float(site_motion.tracks[stop.part].stop)
		else:
			site_motion.clock = float(stop.get("period",stop.get("duration",0)))
		site_motion.advance(0.0 if stop.rule != "launch" else float(stop.duration))
		ride_access.advance(float(stop.get("duration",0))+0.1)
		if stop.rule in ["slide","launch","exchange"]:
			if not ride_access.completed:
				_fail("A complete trip did not reach its exit for " + str(stop.name))
				return false
		elif not ride_access.docked(stop) or not ride_access.can_leave():
			_fail("A ride could not unload at its return stop: " + str(stop.name))
			return false
		names.append(str(stop.name))
		ride_access.leave()
	site_motion.clock = first
	site_motion.exchange.clock = exchange_start
	site_motion.advance(0.0)
	print("NATIVE_BOARDING ",names)
	return true

func _exchange_unload_time() -> float:
	for frame in site_motion.exchange.data.get("phases",[]):
		if frame.unload:
			return float(frame.start)+0.1
	return 0.0

func _verify_explore_daylight() -> bool:
	var time := float(authored.site.sunTime)
	_set_daylight_duration(60)
	daylight_preview = 1430.0
	_advance_daylight(1.0)
	if not is_equal_approx(daylight_preview,14.0):
		_fail("The Explore clock did not cross midnight at the selected speed.")
		return false
	_set_daylight_duration(0)
	_advance_daylight(1.0)
	if not is_equal_approx(daylight_preview,14.0) or float(authored.site.sunTime) != time:
		_fail("Pausing Explore did not hold the preview clock.")
		return false
	daylight_preview = -1.0
	ui.display_clock(time)
	_apply_sun()
	print("NATIVE_EXPLORE_DAYLIGHT wrap and pause verified")
	return true

func _verify_swing_companions() -> bool:
	if swing.companion_frames.size() != 2 or population.companions.size() != 2:
		return false
	population.advance(0.0,view.position,true,false)
	for cast in ["knit","halter"]:
		if not population.figures.batches.has(cast) or population.figures.batches[cast].visible_instance_count != 1:
			return false
	var wind := swing.companion_wind
	swing.advance(0.06,walker.position)
	population.advance(0.06,view.position,true,false)
	return not is_equal_approx(wind,swing.companion_wind)

func _verify_photo() -> bool:
	var original := view.fov
	_toggle_photo()
	var ride_view := view.global_transform
	var player_position := walker.global_position
	photo.look(Vector2(18,-12))
	photo.adjust(1.0,Vector3(1,1,0),false)
	_physics_process(0.25)
	if view.global_position.distance_to(ride_view.origin) < 0.25 or not walker.global_position.is_equal_approx(player_position):
		_fail("Close-range Photo adjustments did not preserve the player's position.")
		return false
	photo.reset_pov()
	if not view.global_transform.is_equal_approx(ride_view):
		_fail("Reset to POV did not restore the camera position and angle.")
		return false
	var banked := Transform3D(Basis.from_euler(Vector3(-0.62,0.35,0.28)),ride_view.origin)
	photo.follow_pov(banked)
	photo.look(Vector2(280,0))
	var turned := view.global_basis.get_euler()
	if not is_equal_approx(turned.x,-0.62) or not is_equal_approx(turned.z,0.28) or is_equal_approx(turned.y,0.35):
		_fail("Panning the Photo camera changed the viewpoint's pitch or bank.")
		return false
	photo.follow_pov(ride_view)
	photo.reset_pov()
	photo.set_drone(true)
	photo.look_from_drone(Vector2(32,-24))
	for i in 20:
		photo.fly(0.05,Vector3(0,1,-1),false)
	if view.global_position.y < ride_view.origin.y + 3.0 or view.global_transform.basis.is_equal_approx(ride_view.basis):
		_fail("The Photo mode drone could not fly and turn while time was paused.")
		return false
	photo.set_drone(false)
	if not view.global_transform.is_equal_approx(ride_view):
		_fail("Returning from the drone camera did not restore the previous view.")
		return false
	var seconds := water_seconds
	var time := site_motion.clock
	_process(0.25)
	_physics_process(0.25)
	if not photo.active or photo.playing or seconds != water_seconds or time != site_motion.clock:
		_fail("Photo mode did not freeze the scene and water.")
		return false
	photo._lens.select(8)
	photo._apply()
	if view.fov >= 30.0 or view.attributes == null:
		_fail("The 105 mm photo lens did not configure the camera.")
		return false
	photo.set_playing(true)
	_process(0.25)
	_physics_process(0.25)
	if water_seconds <= seconds or site_motion.clock <= time:
		_fail("Play time did not resume scene motion.")
		return false
	var test_image := Image.create_empty(48,32,false,Image.FORMAT_RGBA8)
	photo.show_review(test_image)
	time = site_motion.clock
	_process(0.25)
	_physics_process(0.25)
	if photo.review_image != test_image or site_motion.clock != time or not photo._review.visible or photo._panel.visible or photo._bar.visible:
		_fail("Photo review did not display the capture and hold the scene.")
		return false
	var save := photo._review_save
	var fill := (save.get_theme_stylebox("normal") as StyleBoxFlat).bg_color.srgb_to_linear().get_luminance()
	var ink := save.get_theme_color("font_focus_color").srgb_to_linear().get_luminance()
	if (fill+0.05)/(ink+0.05) < 4.5:
		_fail("The focused Save photo label has insufficient contrast.")
		return false
	photo.close_review()
	if photo.review_image != null or not photo.playing or not photo._panel.visible or not photo._bar.visible or photo._lens.selected != 8:
		_fail("Returning from the preview did not restore the photo controls and clock.")
		return false
	photo.adjust(1.0,Vector3(0,0,-1),false)
	_toggle_photo()
	if photo.active or not is_equal_approx(original,view.fov) or not view.global_transform.is_equal_approx(ride_view):
		_fail("Exiting Photo mode did not restore the Explore camera.")
		return false
	print("NATIVE_PHOTO clocks, optics, stable horizon, framing, drone flight and photo review verified")
	return true

func _verify_module_lights() -> bool:
	var study: Dictionary = scene_meta.get("moduleLighting",{})
	if study.get("circuits",[]).is_empty():
		return true
	for circuit in study.circuits:
		var ids: Array = study.nodes.get(str(int(circuit.id)),[])
		if ids.is_empty():
			continue
		var node: MeshInstance3D = baked_nodes[ids[0]]
		var samples: Array = circuit.samples
		var peak_index := samples.find(samples.max())
		if float(samples[peak_index]) < 26.0:
			continue
		module_lighting.set_clock(peak_index*15.0,1.0)
		var glow: Color = node.get_instance_shader_parameter("room_light")
		module_lighting.set_clock(peak_index*15.0,1.0,0.0)
		var dimmed: Color = node.get_instance_shader_parameter("room_light")
		_apply_sun()
		if glow.a <= 0.08 or dimmed.a > 0.001:
			_fail("A fitted module lost its scheduled window or fixture output.")
			return false
		print("NATIVE_MODULE_LIGHTS %d scheduled room circuits verified" % study.circuits.size())
		return true
	_fail("The fitted module lights did not attach to the baked meshes.")
	return false

func _read_scene(path: String) -> Dictionary:
	var info: Variant = JSON.parse_string(FileAccess.get_file_as_string(path.path_join("scene.json")))
	var config: Variant = JSON.parse_string(FileAccess.get_file_as_string(path.path_join("project.json")))
	var invalid := {"error":"The project scene cache could not be read."}
	if not info is Dictionary or info.get("version") != 1 or not config is Dictionary:
		return invalid
	if (not config.get("state") is Dictionary or not config.get("site") is Dictionary
		or not info.get("district") is bool or not info.get("winter") is bool):
		return invalid
	for name in ["start","forward","focus","sunlight"]:
		var coordinates: Variant = info.get(name)
		if not coordinates is Array or coordinates.size() != 3:
			return invalid
	var gltf := GLTFDocument.new()
	var parsed := GLTFState.new()
	var err := gltf.append_from_file(path.path_join("scene.glb"), parsed)
	if err != OK:
		return {"error":"The native geometry could not be read (%s)." % error_string(err)}
	var visual := gltf.generate_scene(parsed)
	if visual == null:
		return {"error":"The native geometry contains no scene."}
	return {"model":visual, "metadata":info, "project":config, "cache":path}

func _prepare_scene(result: Dictionary, collision: bool) -> Dictionary:
	var replacement: Node3D = result.model
	var prepared: bool = replacement.has_meta("studio_prepared")
	var nodes := {}
	var finish_data: Dictionary = result.metadata.get("finishes", {})
	var city_ranges: Dictionary = result.metadata.get("cityContext",{}).get("ranges",{})
	var two_sided_guards: Array = result.metadata.get("twoSidedGuardNodes", [])
	var meshes := replacement.find_children("*", "MeshInstance3D", true, false)
	if not prepared:
		preparing_models.append(replacement)
	var deadline := Time.get_ticks_usec() + PRESENTATION_PREP_SLICE_USEC
	for i in range(meshes.size()):
		var mesh: MeshInstance3D = meshes[i]
		nodes[String(mesh.name)] = mesh
		if not prepared:
			if String(mesh.name).begins_with("PN_Cut_"):
				mesh.hide()
			if city_ranges.has(String(mesh.name)):
				mesh.visibility_range_end = float(city_ranges[String(mesh.name)])
				if mesh.visibility_range_end < 10000.0:
					mesh.visibility_range_end_margin = 430.0
					mesh.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
				mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				mesh.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
			for surface in range(mesh.mesh.get_surface_count()):
				var original: Material = mesh.mesh.surface_get_material(surface)
				var detail: Array = finish_data.get(String(mesh.name), [])
				if not replacement.has_meta("bow_water_level") and not detail.is_empty() and int(detail[0]) == 29:
					replacement.set_meta("bow_water_level",mesh.get_aabb().position.y)
				var material := finishes.for_surface(original, detail)
				if material != original:
					mesh.set_surface_override_material(surface,material)
				if material != null and (material == finishes.site_light_pool or material == finishes.interior_light_pool):
					mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
					mesh.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
				if not detail.is_empty() and int(detail[0]) in [35,37]:
					mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if collision and not prepared and String(mesh.name).begins_with("PN_Solid_"):
			if two_sided_guards.has(String(mesh.name)):
				var guard_shape := mesh.mesh.create_trimesh_shape()
				if guard_shape != null:
					guard_shape.backface_collision = true
					var collider := CollisionShape3D.new()
					collider.shape = guard_shape
					var body := StaticBody3D.new()
					body.add_child(collider)
					mesh.add_child(body)
			else:
				mesh.create_trimesh_collision()
		if not prepared and (i % 35 == 34 if collision else Time.get_ticks_usec() >= deadline):
			await get_tree().process_frame
			deadline = Time.get_ticks_usec() + PRESENTATION_PREP_SLICE_USEC
	if not prepared:
		if collision:
			_add_swing_stair_floor(replacement, result.metadata.get("swingStair", []))
		GrassCover.install(replacement,result.metadata.get("grassRoots",[]))
		# Animated cabs, rides and module exchanges receive ambient light without
		# contributing transient geometry to the indirect lighting volume.
		for binding: Array in result.metadata.get("moving",{}).values():
			for id in binding:
				var mesh: MeshInstance3D = nodes.get(id)
				if mesh != null and mesh.gi_mode == GeometryInstance3D.GI_MODE_STATIC:
					mesh.gi_mode = GeometryInstance3D.GI_MODE_DYNAMIC
		_add_lift_cab_lights(nodes,result.metadata)
		preparing_models.erase(replacement)
		replacement.set_meta("studio_prepared",true)
	return nodes

func _add_lift_cab_lights(nodes: Dictionary, metadata: Dictionary) -> void:
	for fixture: Dictionary in metadata.get("liftLights", []):
		var cab_nodes: Array = metadata.moving.get(fixture.binding, [])
		if cab_nodes.is_empty() or not nodes.has(cab_nodes.front()):
			continue
		var light := SpotLight3D.new()
		light.name = "LiftCabDownlight"
		light.position = vec(fixture.position)
		light.rotation_degrees.x = -90.0
		light.light_color = Color("#fff0d8")
		light.light_energy = 2.3
		light.light_specular = .23
		light.spot_range = 2.95
		light.spot_angle = 64.0
		light.shadow_enabled = true
		light.shadow_bias = .07
		light.shadow_normal_bias = .35
		light.distance_fade_enabled = true
		light.distance_fade_begin = 6.0
		light.distance_fade_shadow = 5.0
		light.distance_fade_length = 2.0
		nodes[cab_nodes.front()].add_child(light)

func _add_swing_stair_floor(root: Node3D, stations: Array) -> void:
	if stations.size() < 2:
		return
	var faces := PackedVector3Array()
	for i in range(stations.size()-1):
		var a := vec(stations[i][0])
		var b := vec(stations[i][1])
		var c := vec(stations[i+1][1])
		var d := vec(stations[i+1][0])
		faces.append_array(PackedVector3Array([a,b,c,a,c,d]))
	var floor_shape := ConcavePolygonShape3D.new()
	floor_shape.set_faces(faces)
	var collision := CollisionShape3D.new()
	collision.shape = floor_shape
	var body := StaticBody3D.new()
	body.name = "SwingStairFloor"
	body.add_child(collision)
	root.add_child(body)

func _install_scene(result: Dictionary) -> void:
	# Prepare collision on the replacement scene while the current view remains usable.
	var replacement: Node3D = result.model
	var nodes := await _prepare_scene(result,true)
	presentation.close()
	_release_presentation_preview()
	_release_exchange_previews()
	presentation_playback.exchange_failures.clear()
	var keep_view := not requested_season.is_empty()
	var edited := editor_rebuild
	var saved_people_count: bool = authored.get("workspaces",{}).get("studio",{}).has("people")
	var previous_focus := vec(scene_meta.focus) if edited else Vector3.ZERO
	editor_rebuild = false
	var old_site: Dictionary = authored.get("site",{})
	if world != null:
		remove_child(world)
		if keep_view:
			seasonal_scenes[str(old_site.season)] = {"model":world,"metadata":scene_meta,"project":authored,"cache":active_cache}
		else:
			world.queue_free()
	if keep_view:
		seasonal_scenes.erase(requested_season)
	else:
		_release_cached_seasons()
		design_hash = pending_design_hash
	requested_season = ""
	world = replacement
	crowd_elapsed = 0.0
	active_cache = str(result.get("cache",""))
	scene_meta = result.metadata
	authored = result.project
	finishes.set_water_registration(authored.get("site",{}).get("landmarks",[]),
		float(world.get_meta("bow_water_level",-9999.0)))
	if not pending_source_file.is_empty():
		source_file = pending_source_file
		source_digest = pending_design_hash
		pending_source_file = ""
	var fitting: Dictionary = scene_meta.get("life",{})
	var can_exchange: bool = not fitting.get("exchange",{}).is_empty() or _can_preview_exchange()
	presentation.configure(scene_meta.get("presentation",[]),
		str(authored.get("workspaces",{}).get("rationale",{}).get("slide","drTitle")),
		scene_meta.get("swing") is Dictionary,bool(scene_meta.get("district",false)),can_exchange,bool(scene_meta.winter),
		authored.get("site",{}).get("landmarks"))
	if keep_view:
		authored.site.sunDate = old_site.sunDate
		authored.site.sunTime = old_site.sunTime
		authored.site.weather = old_site.get("weather","clear")
		authored.site.motion = rides_running
		authored.state.showPeople = show_people
		authored.state.showAnimals = show_wildlife
	if (keep_view or edited) and saved_people_count:
		_store_people_count()
	weather.configure(scene_meta.get("weather",{}))
	baked_nodes = nodes
	floor_study.configure(scene_meta.get("floorSections",[]),baked_nodes)
	_show_city(show_city_context)
	for group in scene_meta.get("moving",{}).values():
		for id in group:
			if baked_nodes.has(id):
				baked_nodes[id].transform = Transform3D.IDENTITY
	trip.clear()
	move_doors.clear()
	door_target.clear()
	lift_heights.clear()
	swing.configure(world,scene_meta.get("swing"),scene_meta.get("moving",{}),baked_nodes,keep_view)
	rides_running = authored.site.get("motion",true)
	show_people = authored.state.get("showPeople",true)
	show_wildlife = authored.state.get("showAnimals",true)
	var legacy_count := int(authored.state.get("visitorCount",36))
	if scene_meta.district:
		legacy_count += int(authored.site.get("visitors",45))
	visitor_count = clampi(int(authored.get("workspaces",{}).get("studio",{}).get("people",legacy_count)),0,Population.MAX_HUMANS)
	_show_seasonal_visitors()
	if rides_running and not keep_view and not smoke and not swing.data.is_empty():
		swing.clock = maxf(0.0,float(swing.data.boarding)-2.0)
	var life: Dictionary = scene_meta.get("life",{})
	var people: Array = scene_meta.get("people",[])
	var routes := people.map(func(person): return person.binding)
	site_motion.configure(life.get("tracks",{}),scene_meta.get("moving",{}),baked_nodes,keep_view,life.get("exchange",{}),routes)
	ride_access.configure(life.get("rides",[]),site_motion)
	population.configure(world,life.get("actors",[]),people,site_motion,swing,bool(scene_meta.winter),keep_view,scene_meta)
	population.set_human_count(visitor_count)
	locomotion_debug.configure(population)
	module_presentation.configure(world,scene_meta.get("cassettes",{}),baked_nodes,scene_meta.get("frameworkContext",[]),
		scene_meta.get("floorSections",[]))
	for door in scene_meta.get("move", []):
		door["amount"] = 0.0
		door["open"] = false
		move_doors.append(door)
	for stop in scene_meta.get("lift",[]):
		lift_heights[int(stop.bank)] = float(stop.base)
	lamp_locations = scene_meta.get("fields", [])
	module_lighting.configure(scene_meta.get("moduleLighting",{}),baked_nodes)
	atrium_fins.configure(world, scene_meta.get("atriumFins", {}))
	_fit_atrium_bounce(scene_meta.get("atriumDaylight", {}))
	light_exchange_phase = -1.0
	last_light_center = Vector3.INF
	add_child(world)
	entry = vec(scene_meta.start)
	spawn_yaw = atan2(float(scene_meta.forward[2]) - entry.z, float(scene_meta.forward[0]) - entry.x)
	if not keep_view:
		daylight_preview = -1.0
		if edited:
			focus += vec(scene_meta.focus) - previous_focus
		else:
			focus = vec(scene_meta.focus)
			radius = maxf(46.0, float(scene_meta.extent)*1.55)
	walking_saved = keep_view and (mode == "Explore" or walking_saved)
	_apply_sun()
	working = false
	ui.show_project(source_file if not source_file.is_empty() else "Poly Nation",scene_meta,authored)
	ui.set_people_count(visitor_count)
	if not resume_snapshot.is_empty():
		DirAccess.remove_absolute(resume_snapshot)
		resume_snapshot = ""
	_change_mode(mode)
	ui.set_status("Project ready")
	_remember_project_session()

func _set_daylight_duration(duration: int) -> void:
	daylight_duration = duration
	daylight_tick = 0.0
	if duration == 0 and daylight_preview >= 0.0:
		ui.display_clock(daylight_preview)
		_apply_sun()

func _advance_daylight(delta: float) -> void:
	if mode != "Explore" or daylight_duration == 0:
		return
	if daylight_preview < 0.0:
		daylight_preview = float(authored.site.sunTime)
	daylight_preview = fposmod(daylight_preview + delta*1440.0/daylight_duration,1440.0)
	daylight_tick += delta
	if daylight_tick >= 0.10:
		daylight_tick = 0.0
		ui.display_clock(daylight_preview)
		_apply_sun()

func _fit_atrium_bounce(atrium: Dictionary) -> void:
	for light in atrium_bounce:
		light.queue_free()
	atrium_bounce.clear()
	if atrium.is_empty():
		return
	var base := vec(atrium.center)
	var r := float(atrium.radius)
	var height := float(atrium.height)
	# Approximate diffuse return from the lit floor and upper walls in the
	# shaded atrium. The actual sun and SDFGI still supply the directional light.
	for tier in 3:
		for i in 3:
			var angle := TAU*(float(i)/3.0+float(tier)/6.0)
			var light := OmniLight3D.new()
			light.position = base + Vector3(cos(angle)*r*.44,height*(.14+float(tier)*.28),sin(angle)*r*.44)
			light.omni_range = r*.90
			light.omni_attenuation = .78
			light.light_color = Color("#eee4d3")
			light.light_specular = 0.0
			light.light_indirect_energy = 0.0
			light.light_energy = 0.0
			add_child(light)
			atrium_bounce.append(light)

func _light_atrium_bounce(direction: Vector3, cloud: float) -> void:
	if atrium_bounce.is_empty():
		return
	var aperture: Dictionary = scene_meta.atriumDaylight
	var glass := 1.0-float(aperture.get("opaqueFraction",0.0))
	var fins := str(aperture.get("finMode","none"))
	var transmission := 1.0 if fins == "none" else (0.55 if fins == "shade" or fins == "tracking" else 0.75)
	var day := smoothstep(-.065,.43,direction.y)
	var sky_light := day*glass*transmission*lerpf(1.0,.72,cloud)
	for i in atrium_bounce.size():
		var light := atrium_bounce[i]
		light.light_energy = sky_light*(1.48+floorf(float(i)/3.0)*.22)
		light.visible = light.light_energy > .002

func _apply_sun() -> void:
	var live := presentation_playback.visible_scene if presentation.active else {}
	var conditions := presentation_playback.sunlight() if not live.is_empty() else {}
	var metadata: Dictionary = live.get("metadata",scene_meta)
	RenderingServer.global_shader_parameter_set("studio_winter_clothing",1.0 if metadata.winter else 0.0)
	var date := str(conditions.get("date",authored.site.sunDate))
	var project_minute := daylight_preview if mode == "Explore" and daylight_preview >= 0.0 else float(authored.site.sunTime)
	var minute := float(conditions.get("minute",project_minute))
	var direction := Daylight.direction(date,minute,float(metadata.get("sunBearing",0)))
	live.get("fins",atrium_fins).follow(direction)
	var twilight := clampf((direction.y+0.13)/0.37,0,1)
	var warm := clampf(1.0-absf(direction.y-0.095)*6.5,0,1)
	darkness = 1.0 - smoothstep(-0.14,0.10,direction.y)
	weather.apply(str(conditions.get("weather",authored.site.get("weather","clear"))),bool(metadata.winter),direction,twilight,warm,1.0-darkness)
	var cloud := float(weather.preset.get("clouds",0.0))
	var haze := float(weather.preset.get("haze",0.0))
	sun.light_color = Color("#fff3e3").lerp(Color("#ffc28a"),warm)
	sun.light_energy = 1.74*pow(maxf(direction.y,0),0.47)*float(weather.preset.get("sun",1.0))
	_update_sun_shadow_softness()
	sky.ambient_light_energy = lerpf(0.16,0.72,twilight)*float(weather.preset.get("diffuse",1.0))
	_light_atrium_bounce(direction,cloud)
	sky.fog_enabled = current_quality>0 or haze>.20
	sky.fog_density = .00068+haze*.0044
	sky.fog_light_color = weather.sky_material.get_shader_parameter("horizon")
	var cut := mode == "Floor cuts" and not presentation.active
	var framework: bool = not live.is_empty() and presentation_playback.look.get("kind") == "framework"
	sky.background_mode = Environment.BG_COLOR if cut or framework else Environment.BG_SKY
	sky.background_color = Color("#e9eee6")
	if weather.drops != null:
		weather.drops.transparency = .78 if framework else 0.0
	# Lift the ambient shadows in the seated night scene while keeping fixture output the same.
	var seated_night := presentation.active and presentation.seated and darkness > .95
	sky.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR if cut or seated_night else Environment.AMBIENT_SOURCE_SKY
	sky.ambient_light_color = Color("#63758d") if seated_night else Color("#f4f1e8")
	if seated_night:
		sky.ambient_light_energy *= 1.86
	weather.visible = not cut
	finishes.daylight(1.0-darkness)
	live.get("swing",swing).lighting.set_darkness(0.0 if cut else darkness)
	live.get("lighting",module_lighting).set_clock(minute,darkness,float(authored.get("workspaces",{}).get("render",{}).get("interior",65))/100.0)
	sun.look_at(-direction if absf(direction.y) < 0.999 else -direction + Vector3(0.001,0,0))
	live.get("motion",site_motion).update_blimp_shadow(direction)
	if cut:
		sky.ambient_light_energy = .83
		sky.fog_enabled = false
		sun.light_energy = 1.12
		sun.light_color = Color("#fff4e5")
		sun.look_at(Vector3(.46,-1,.25))
		for light in atrium_bounce:
			light.hide()
	last_light_center = Vector3.INF

func _fail(message: String) -> void:
	_remove_scene_draft()
	working = false
	editor_rebuild = false
	pending_source_file = ""
	requested_season = ""
	if not authored.is_empty():
		ui.set_season(str(authored.site.season))
	ui.set_status(message)
	if smoke:
		push_error(message)
		get_tree().quit(1)

func vec(value: Array) -> Vector3:
	return Vector3(float(value[0]),float(value[1]),float(value[2]))

func _change_mode(id: String) -> void:
	if world == null:
		return
	if id == "Floor cuts" and floor_study.levels.is_empty():
		id = "Model"
	if mode == "Explore" and id != "Explore":
		_finish_video()
		_end_trip()
		if swing.seat >= 0:
			_leave_swing()
		if not ride_access.ride.is_empty():
			_leave_ride()
		ride_access.leave()
		walking_saved = true
	mode = id
	var cut := mode == "Floor cuts"
	world.visible = not cut
	floor_study.visible = cut
	if cut:
		_select_floor(floor_study.selected)
	_apply_shadow_profile()
	_apply_city_ranges()
	ui.show_mode(id)
	ui.display_clock(daylight_preview if mode == "Explore" and daylight_preview >= 0.0 else float(authored.site.sunTime))
	_apply_sun()
	if mode == "Explore":
		ui.show_speed(WALK_SPEEDS[sprint])
		if not walking_saved:
			walker.position = entry + Vector3(0,0.18,0)
			yaw = spawn_yaw
			pitch = 0.0
		view.projection = Camera3D.PROJECTION_PERSPECTIVE
		_walk_view()
	else:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		_orbit_view()

func _orbit_view() -> void:
	if mode == "Floor cuts" and not photo.active:
		floor_study.frame(view,get_viewport().get_visible_rect().size,float(scene_meta.get("sunBearing",0)))
	elif mode == "Plan" and not photo.active:
		view.projection = Camera3D.PROJECTION_ORTHOGONAL
		view.size = radius * 1.45
		view.position = focus + Vector3(0, maxf(100.0,radius), 0)
		view.look_at(focus, Vector3(0,0,-1))
	else:
		view.projection = Camera3D.PROJECTION_PERSPECTIVE
		var direction := Vector3(cos(orbit.x)*cos(orbit.y), sin(orbit.y), sin(orbit.x)*cos(orbit.y))
		view.position = focus + direction * radius
		view.look_at(focus)

func _select_floor(index: int) -> void:
	if mode != "Floor cuts" or working:
		return
	floor_study.select(index)
	ui.cut_select.select(floor_study.selected)
	_orbit_view()

func _walk_view(feet := Vector3.INF) -> void:
	if not feet.is_finite():
		walk_from = Vector3.INF
		walk_to = Vector3.INF
		walk_eye_height = INF
		feet = walker.position
	if not ride_access.ride.is_empty():
		var seat := ride_access.eye()
		var along := seat[1].rotated(seat[2],-yaw)
		var right := along.cross(seat[2]).normalized()
		if right.length_squared() < 0.001:
			right = Vector3.RIGHT
		_set_walking_pov(seat[0],along.rotated(right,pitch),seat[2])
		return
	if swing.seat >= 0:
		var up := swing.view_up()
		var heading := swing.view_heading()
		var forward := Vector3(cos(heading),0,sin(heading)).rotated(up,-yaw)
		_set_walking_pov(swing.eye(),forward.rotated(forward.cross(up).normalized(),pitch),up)
		return
	_set_walking_pov(feet + Vector3(0,EYE,0),Vector3(cos(yaw)*cos(pitch),sin(pitch),sin(yaw)*cos(pitch)))

func _render_walk(delta: float) -> void:
	if not walk_to.is_finite():
		return
	var feet := walk_from.lerp(walk_to,Engine.get_physics_interpolation_fraction())
	if not is_finite(walk_eye_height) or absf(feet.y-walk_eye_height)>.48 or not walker.is_on_floor():
		walk_eye_height = feet.y
	else:
		walk_eye_height = lerpf(walk_eye_height,feet.y,1.0-exp(-delta*23.0))
	feet.y = walk_eye_height
	_walk_view(feet)

func _set_walking_pov(eye: Vector3, forward: Vector3, up := Vector3.UP) -> void:
	var pov := Transform3D(Basis.looking_at(forward,up),eye)
	if photo.active:
		photo.follow_pov(pov)
	else:
		view.global_transform = pov

func _can_preview_exchange() -> bool:
	return scene_meta.district and authored.state.get("craneRunway") == "elevated"

func _release_cached_seasons() -> void:
	for inactive in seasonal_scenes.values():
		inactive.model.queue_free()
	seasonal_scenes.clear()

func _release_presentation_preview() -> void:
	if not presentation_preview.is_empty():
		presentation_preview.model.queue_free()
		presentation_preview = {}
		presentation_playback.set_alternate({})

func _release_exchange_previews() -> void:
	for preview in presentation_playback.exchange_previews.values():
		preview.model.queue_free()
	presentation_playback.exchange_previews.clear()

func _toggle_crit_desk(enabled: bool) -> void:
	var result := crit_desk.enable(enabled)
	ui.set_crit_desk_ready(enabled and result == OK, result != OK)
	if enabled and result == OK:
		_enter_crit_standby.call_deferred()

func _enter_crit_standby() -> void:
	if not crit_desk.is_waiting() or presentation.active:
		return
	get_window().mode = Window.MODE_MINIMIZED
	_refresh_window_budget()

func _build_browser_notice() -> void:
	add_child(browser_notice)
	var center := CenterContainer.new()
	browser_notice.add_child(center)
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.theme = ui.make_theme()
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel",ui.box_style(StudioWindow.PAPER,20))
	center.add_child(panel)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation",12)
	panel.add_child(column)
	column.add_child(ui.label("Presenting in Crit Desk",18,StudioWindow.INK))
	column.add_child(ui.button("End browser presentation",presentation.close))
	browser_notice.hide()

func _open_crit_presentation(stream: bool) -> bool:
	if not stream:
		_restore_presentation_target()
	if presentation.active:
		presentation.set_crit_handoff(true)
	elif not _open_presentation(true):
		return false
	if stream:
		if presentation.get_parent() != crit_desk.output:
			presentation.reparent(crit_desk.output,false)
		browser_notice.show()
		presentation.set_crit_stream(true)
		_update_browser_render_scale()
	else:
		presentation.set_crit_stream(false)
		if get_window().mode == Window.MODE_MINIMIZED:
			get_window().mode = Window.MODE_WINDOWED
		get_window().grab_focus.call_deferred()
	return true

func _open_presentation(from_crit := false) -> bool:
	if working or world == null or presentation.slides.is_empty() or presentation.active or photo.active or video.active():
		return false
	_restore_presentation_target()
	locomotion_debug.set_enabled(false)
	# Explore and Present can load the same district in separate scene graphs.
	_release_cached_seasons()
	if presentation_playback.alternate_failed:
		presentation_playback.set_alternate({})
	presentation_playback.exchange_failures.clear()
	presentation_playback.open(presentation,{"model":world,"metadata":scene_meta,
		"season":"winter" if scene_meta.winter else "summer","swing":swing,
		"motion":site_motion,"population":population,"fins":atrium_fins,"lighting":module_lighting,
		"modules":module_presentation,"doors":move_doors,"meshes":baked_nodes})
	world.show()
	floor_study.hide()
	presentation_sync.refresh()
	presentation.closing_subject = vec(scene_meta.focus)
	presentation.closing_extent = float(scene_meta.extent)
	presentation.open(from_crit)
	_apply_shadow_profile()
	_apply_city_ranges()
	return true

func _close_presentation() -> void:
	crit_desk.complete()
	_enter_crit_standby.call_deferred()
	browser_notice.hide()
	_restore_presentation_target.call_deferred()
	presentation_playback.close()
	_release_presentation_preview()
	_release_exchange_previews()
	_set_exchange_shadows(false)
	if world == null:
		return
	_apply_shadow_profile()
	_apply_city_ranges()
	world.visible = mode != "Floor cuts"
	floor_study.visible = mode == "Floor cuts"
	weather.configure(scene_meta.get("weather",{}))
	RenderingServer.global_shader_parameter_set("studio_seconds",water_seconds)
	_apply_sun()
	_advance_live_population(0.0)

func _restore_presentation_target() -> void:
	if not presentation.active and presentation.get_parent() == crit_desk.output:
		presentation.reparent(self,false)

func _presentation_shot(look: Dictionary, resume_time := 0.0) -> void:
	if presentation_playback.primary.is_empty():
		return
	if presentation_playback.select(look):
		weather.configure(presentation_playback.visible_scene.metadata.get("weather",{}))
	if look.get("kind") == "gantry":
		# The first freight scene may be loading while an alternate-season view is still visible.
		if presentation_playback.visible_scene != presentation_preview:
			_release_presentation_preview()
	else:
		_release_exchange_previews()
	presentation_playback.elapsed = resume_time
	_set_exchange_shadows(not presentation_playback.cycle.is_empty())
	var sample := presentation_playback.step(0.0,rides_running,show_people,show_wildlife,water_seconds)
	presentation.update()
	RenderingServer.global_shader_parameter_set("studio_seconds",sample.time)
	_apply_sun()
	if not presentation_playback.exchange_season_to_prepare().is_empty() or (presentation_playback.needs_alternate()
		and presentation_preview.is_empty() and not presentation_playback.alternate_failed):
		_prepare_presentation_scene.call_deferred()

func _set_exchange_shadows(enabled: bool) -> void:
	if exchange_shadows == enabled:
		return
	exchange_shadows = enabled
	_apply_shadow_profile()

func _apply_shadow_profile() -> void:
	const settings := "rendering/lights_and_shadows/directional_shadow/"
	var size := int(ProjectSettings.get_setting(settings+"size"))
	var filter := int(ProjectSettings.get_setting(settings+"soft_shadow_filter_quality"))
	var renderer := RenderingServer.get_rendering_device()
	if current_quality == 0:
		size = mini(size,2048)
		filter = RenderingServer.SHADOW_QUALITY_SOFT_LOW
	if exchange_shadows and renderer != null:
		var resolution := 4096 if current_quality == 0 else 8192
		size = mini(resolution,renderer.limit_get(RenderingDevice.LIMIT_MAX_TEXTURE_SIZE_2D))
		filter = RenderingServer.SHADOW_QUALITY_SOFT_MEDIUM if current_quality == 0 else RenderingServer.SHADOW_QUALITY_SOFT_ULTRA
	RenderingServer.directional_shadow_atlas_set_size(size,bool(ProjectSettings.get_setting(settings+"16_bits")))
	RenderingServer.directional_soft_shadow_filter_set_quality(filter)
	# The camera holds one orthographic work area, so the full atlas can cover it.
	var cascades := DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS if current_quality == 0 else DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL if exchange_shadows else cascades
	sun.directional_shadow_max_distance = 175.0 if current_quality == 2 and _live_walk_view() \
		else [95.0,185.0,350.0][current_quality]
	sun.shadow_normal_bias = .75 if exchange_shadows else 2.0
	sun.shadow_blur = 5.0 if exchange_shadows else 1.35
	_update_sun_shadow_softness()

func _update_sun_shadow_softness() -> void:
	# The live fixed-width filter keeps shadow edges stable as thin steelwork moves.
	var cloud := float(weather.preset.get("clouds",0.0))
	sun.light_angular_distance = lerpf(.70,3.60,cloud) if photo.active and not exchange_shadows else 0.0

func _presentation_scene_requested(source_world: int, exchange_season: String) -> bool:
	if not presentation.active or not is_instance_valid(world) or source_world != world.get_instance_id():
		return false
	var look := presentation_playback.look
	var gantry: bool = look.get("kind") == "gantry"
	if exchange_season.is_empty():
		return presentation_playback.needs_alternate()
	return gantry and look.get("slide_overrides",{}).get("season",exchange_season) == exchange_season

func _prepare_presentation_scene() -> void:
	if not presentation.active or presentation_loading or design_hash.is_empty():
		return
	var exchange_season := presentation_playback.exchange_season_to_prepare()
	var exchange := not exchange_season.is_empty()
	var primary_season: String = presentation_playback.primary.season
	if not exchange and (not presentation_playback.needs_alternate() or not presentation_preview.is_empty()
		or presentation_playback.alternate_failed):
		return
	presentation_loading = true
	presentation.season_preparing = true
	var source_world := world.get_instance_id()
	var season := exchange_season if exchange else ("summer" if primary_season == "winter" else "winter")
	presentation_site_loading = "" if exchange else season
	var view_name := season + (" module exchange" if exchange else " site")
	var base := ProjectSettings.globalize_path("user://scenes/"+SCENE_CACHE_EPOCH+"-"+design_hash)
	var saved_scene := base+"-"+season
	var preview_path := base+"-presentation-"+("freight-rig-" if exchange else "")+season
	if not exchange and FileAccess.file_exists(saved_scene.path_join("ready")):
		preview_path = saved_scene
	elif not FileAccess.file_exists(preview_path.path_join("ready")):
		presentation_loading_status = "Building the %s for the first time…" % view_name
		var generator := _baker()
		var path := ProjectSettings.globalize_path("user://presentation-season-%d.json" % OS.get_process_id())
		var draft := authored.duplicate(true)
		draft.site.season = season
		if exchange:
			draft.state.craneStage = "idle"
		var file := FileAccess.open(path,FileAccess.WRITE) if FileAccess.file_exists(generator) else null
		if file != null:
			presentation_draft = path
			file.store_string(JSON.stringify(draft))
			file.close()
			DirAccess.make_dir_recursive_absolute(preview_path)
			presentation_baker = OS.create_process(generator,PackedStringArray([path,preview_path,"--exchange" if exchange else "--live"]),false)
			while presentation_baker > 0 and OS.is_process_running(presentation_baker):
				await get_tree().create_timer(.30).timeout
			presentation_baker = -1
			DirAccess.remove_absolute(path)
			presentation_draft = ""
	var result := {}
	if _presentation_scene_requested(source_world,exchange_season) and FileAccess.file_exists(preview_path.path_join("ready")):
		presentation_loading_status = "Loading the saved %s geometry…" % view_name
		presentation_thread = Thread.new()
		if presentation_thread.start(_read_scene.bind(preview_path)) == OK:
			while presentation_thread.is_alive():
				await get_tree().create_timer(.16).timeout
			result = presentation_thread.wait_to_finish()
			if not result.has("model"):
				DirAccess.remove_absolute(preview_path.path_join("ready"))
		presentation_thread = null
	if result.has("model") and (not _presentation_scene_requested(source_world,exchange_season)
		or exchange and result.metadata.get("life",{}).get("exchange",{}).is_empty()):
		result.model.queue_free()
		result = {}
	if result.has("model"):
		presentation_loading_status = "Preparing materials for the %s…" % view_name
		var nodes := await _prepare_scene(result,false)
		if _presentation_scene_requested(source_world,exchange_season):
			_install_presentation_scene(result,nodes,exchange)
		else:
			result.model.queue_free()
	elif _presentation_scene_requested(source_world,exchange_season):
		if exchange:
			presentation_playback.exchange_failures[season] = true
		else:
			presentation_playback.set_alternate({},true)
	presentation_loading = false
	presentation_loading_status = ""
	presentation_site_loading = ""
	presentation.season_preparing = false
	if presentation.active:
		if source_world != world.get_instance_id():
			_prepare_presentation_scene.call_deferred()
		elif presentation_playback.look.get("kind") == "gantry":
			if presentation_playback.cycle.is_empty():
				_presentation_shot(presentation_playback.look)
			if not presentation_playback.exchange_season_to_prepare().is_empty():
				_prepare_presentation_scene.call_deferred()
		elif not exchange and presentation_playback.needs_alternate():
			var resume_time := presentation_playback.elapsed if presentation_playback.look.get("kind") == "framework" else 0.0
			_presentation_shot(presentation_playback.look,resume_time)
		elif exchange:
			_prepare_presentation_scene.call_deferred()

func _install_presentation_scene(result: Dictionary, nodes: Dictionary, exchange := false) -> void:
	var model: Node3D = result.model
	var meta: Dictionary = result.metadata
	var bindings: Dictionary = meta.get("moving",{})
	var life: Dictionary = meta.get("life",{})
	var people: Array = meta.get("people",[])
	var alternate_swing := Swing.new()
	alternate_swing.configure(model,meta.get("swing"),bindings,nodes)
	var alternate_motion := SiteMotion.new()
	alternate_motion.configure(life.get("tracks",{}),bindings,nodes,false,life.get("exchange",{}),
		people.map(func(person): return person.binding))
	var alternate_population := Population.new()
	alternate_population.figures.assets = population.figures.assets
	alternate_population.configure(model,life.get("actors",[]),people,alternate_motion,alternate_swing,bool(meta.winter),false,meta)
	alternate_population.set_human_count(visitor_count)
	var alternate_fins := AtriumFins.new()
	alternate_fins.configure(model,meta.get("atriumFins",{}))
	var alternate_lighting := ModuleLighting.new()
	alternate_lighting.configure(meta.get("moduleLighting",{}),nodes)
	var alternate_modules := ModulePresentation.new()
	alternate_modules.configure(model,meta.get("cassettes",{}),nodes,meta.get("frameworkContext",[]),meta.get("floorSections",[]))
	for id in meta.get("cityContext",{}).get("nodes",[]):
		nodes[id].visible = show_city_context
	for id in meta.get("occupied",[]):
		nodes[id].visible = show_people and visitor_count > 0
	model.hide()
	add_child(model)
	var preview := {"model":model,"metadata":meta,"season":"winter" if meta.winter else "summer",
		"swing":alternate_swing,"motion":alternate_motion,"population":alternate_population,
		"fins":alternate_fins,"lighting":alternate_lighting,"modules":alternate_modules,
		"doors":meta.get("move",[]).duplicate(true),"meshes":nodes}
	if exchange:
		if not presentation_playback.add_exchange_preview(preview):
			presentation_playback.exchange_failures[preview.season] = true
			model.queue_free()
	else:
		presentation_preview = preview
		presentation_playback.set_alternate(preview)

func _toggle_fullscreen() -> void:
	var window := get_window()
	var full := window.mode in [Window.MODE_FULLSCREEN,Window.MODE_EXCLUSIVE_FULLSCREEN]
	if full:
		window.mode = last_window_mode
	else:
		last_window_mode = Window.MODE_MAXIMIZED if window.mode==Window.MODE_MAXIMIZED else Window.MODE_WINDOWED
		window.mode = Window.MODE_FULLSCREEN
	ui.set_fullscreen(not full)
	presentation.set_fullscreen(not full)

func _input(event: InputEvent) -> void:
	if event is InputEventKey and event.keycode==KEY_M and event.pressed and not event.echo \
			and not get_viewport().gui_get_focus_owner() is LineEdit:
		_toggle_sound()
		get_viewport().set_input_as_handled()
		return
	if event is InputEventKey and event.keycode==KEY_F11 and event.pressed and not event.echo:
		_toggle_fullscreen()
		get_viewport().set_input_as_handled()
		return
	if event is InputEventKey and event.keycode==KEY_F8 and event.pressed and not event.echo \
		and world != null and not presentation.active:
		locomotion_debug.toggle(view)
		get_viewport().set_input_as_handled()
		return
	if presentation.active and not presentation.browser_playback:
		presentation.handle(event)

func _unhandled_input(event: InputEvent) -> void:
	if world == null or presentation.active or photo.capturing or editor_process >= 0:
		return
	if photo.review_image != null:
		if event.is_action_pressed("ui_cancel"):
			photo.close_review()
			get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("ui_cancel"):
		if photo.picking_focus:
			photo.set_focus_pick(false)
		elif photo.active and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
			_toggle_photo()
		else:
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		return
	if event is InputEventKey and event.pressed and not event.echo:
		match event.keycode:
			KEY_F9:
				_finish_video()
				get_viewport().set_input_as_handled()
				return
			KEY_P:
				_toggle_photo()
				get_viewport().set_input_as_handled()
				return
			KEY_SPACE:
				if photo.active:
					photo.set_playing(not photo.playing)
					get_viewport().set_input_as_handled()
					return
			KEY_SHIFT:
				if mode == "Explore" and not photo.active:
					sprint = (sprint+1)%WALK_SPEEDS.size()
					ui.show_speed(WALK_SPEEDS[sprint])
			KEY_E:
				if not photo.active:
					_action()
					return
	if photo.active:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
			if photo.picking_focus:
				photo.pick_focus_point(event.position)
			else:
				Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		elif event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
			photo.look(event.relative)
		return
	if event is InputEventMouseButton:
		if mode == "Explore":
			if event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
				Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		elif event.button_index == MOUSE_BUTTON_LEFT or event.button_index == MOUSE_BUTTON_MIDDLE:
			dragged = event.pressed
		elif event.pressed and event.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN]:
			var step := 0.87 if event.button_index == MOUSE_BUTTON_WHEEL_UP else 1.15
			if mode == "Floor cuts":
				floor_study.zoom = clampf(floor_study.zoom*step,0.075,6.0)
			else:
				var limit := 2100.0 if scene_meta.has("cityContext") else 500.0
				radius = clampf(radius*step,7.0,limit)
			_orbit_view()
	elif event is InputEventMouseMotion:
		if mode == "Explore" and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
			yaw += event.relative.x * 0.0024
			pitch = clampf(pitch-event.relative.y*0.0024,-1.47,1.47)
		elif mode != "Explore" and dragged:
			if mode == "Floor cuts":
				floor_study.drag(event.relative,get_viewport().get_visible_rect().size.y,view.size)
			elif mode == "Plan" and not photo.active or Input.is_mouse_button_pressed(MOUSE_BUTTON_MIDDLE):
				focus -= (view.global_basis.x * event.relative.x - view.global_basis.y * event.relative.y) * radius/790.0
			else:
				orbit.x -= event.relative.x * 0.006
				orbit.y = clampf(orbit.y + event.relative.y * 0.006,0.03,1.53)
			_orbit_view()

func _action() -> void:
	if world == null or working or photo.active or mode != "Explore":
		return
	if not trip.is_empty():
		_take_lift(ui.selected_lift())
	elif not door_target.is_empty() and ride_access.ride.is_empty() and swing.seat < 0:
		door_target.open = not door_target.open
	elif not ride_access.ride.is_empty() or not ride_access.label().is_empty():
		var on_ride := not ride_access.ride.is_empty()
		var message := ride_access.interact()
		if not message.is_empty():
			ui.set_status(message)
		if not on_ride and not ride_access.ride.is_empty():
			_board_ride()
	elif not swing.label(walker.position).is_empty():
		_swing_action()
	else:
		_take_lift(ui.selected_lift())

func _life_changed(setting: String, enabled: bool) -> void:
	if authored.is_empty():
		return
	match setting:
		"motion":
			rides_running = enabled
			authored.site.motion = enabled
		"people":
			show_people = enabled
			authored.state.showPeople = enabled
			_show_seasonal_visitors()
		"wildlife":
			show_wildlife = enabled
			authored.state.showAnimals = enabled

func _show_seasonal_visitors() -> void:
	for id in scene_meta.get("occupied",[]):
		if baked_nodes.has(id):
			baked_nodes[id].visible = show_people and visitor_count > 0

func _store_people_count() -> void:
	if not authored.has("workspaces"):
		authored.workspaces = {}
	if not authored.workspaces.has("studio"):
		authored.workspaces.studio = {}
	authored.workspaces.studio.people = visitor_count

func _people_count_changed(count: int) -> void:
	if authored.is_empty() or working:
		return
	visitor_count = clampi(count,0,Population.MAX_HUMANS)
	_store_people_count()
	population.set_human_count(visitor_count)
	if not presentation_preview.is_empty():
		presentation_preview.population.set_human_count(visitor_count)
	_show_seasonal_visitors()
	population_save_timer.start()

func _load_visitor_preferences() -> void:
	visitor_preferences.load(VISITOR_PREFERENCES)
	for setting: String in StudioWindow.VISITOR_CONTROLS:
		var spec: Dictionary = StudioWindow.VISITOR_CONTROLS[setting]
		var stored = visitor_preferences.get_value("appearance",setting,spec.initial)
		var percent := clampi(stored,0,spec.maximum) if stored is int else int(spec.initial)
		if not locomotion_debug.set_visitor_appearance(setting,percent/100.0):
			RenderingServer.global_shader_parameter_set(setting,percent/100.0)
		ui.set_visitor_appearance(setting,percent)

func _visitor_appearance_changed(setting: String, percent: int) -> void:
	if not locomotion_debug.set_visitor_appearance(setting,percent/100.0):
		RenderingServer.global_shader_parameter_set(setting,percent/100.0)
	visitor_preferences.set_value("appearance",setting,percent)
	visitor_preferences_dirty = true
	visitor_save_timer.start()

func _save_visitor_preferences() -> void:
	visitor_preferences_dirty = visitor_preferences.save(VISITOR_PREFERENCES) != OK
	if visitor_preferences_dirty:
		push_warning("Studio could not save the character appearance settings.")

func _show_city(enabled: bool) -> void:
	show_city_context = enabled
	var context: Array = scene_meta.get("cityContext",{}).get("nodes",[])
	for id in context:
		baked_nodes[id].visible = enabled
	view.far = 12100.0 if enabled and not context.is_empty() else 2300.0
	ui.show_city_context(not context.is_empty(),enabled)
	_apply_city_ranges()

func _apply_city_ranges() -> void:
	# Keep the tall skyline and terrain. At walking height, distant low-rise blocks
	# contribute little on screen and don't need the large aerial viewing range.
	var reduced := current_quality != 1 and _live_walk_view()
	var walk_limit := 2700.0 if current_quality == 0 else 3400.0
	var ranges: Dictionary = scene_meta.get("cityContext",{}).get("ranges",{})
	for id in ranges:
		var mesh: MeshInstance3D = baked_nodes.get(id)
		if mesh == null:
			continue
		var distance := float(ranges[id])
		mesh.visibility_range_end = walk_limit if reduced and distance in [5700.0,7100.0] else distance

func _live_walk_view() -> bool:
	return mode == "Explore" and not photo.active and not presentation.active

func _process(delta: float) -> void:
	_poll_print_photo()
	_refresh_window_budget()
	if ui.frame_status.is_visible_in_tree() and not background_idle:
		frame_status_elapsed += delta
		if frame_status_elapsed >= 0.5:
			frame_status_elapsed = 0.0
			ui.frame_status.text = "%d fps · %.1f ms physics" % [Engine.get_frames_per_second(),
				1000.0*Performance.get_monitor(Performance.TIME_PHYSICS_PROCESS)]
	if background_idle or photo.review_image != null:
		if not scene_audio.voices.is_empty():
			scene_audio.silence()
		return
	if photo.active and not photo.capturing:
		var flight := Vector3.ZERO
		if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and get_window().has_focus():
			flight = Drone.controls()
		photo.adjust(delta,flight,Input.is_physical_key_pressed(KEY_SHIFT))
		_update_lights(view.position)
	if presentation.active:
		var waiting_for_exchange := _waiting_for_presentation_exchange()
		var waiting_for_site := not presentation_site_loading.is_empty() and presentation_playback.needs_alternate()
		presentation.hold_view_while_loading(waiting_for_exchange)
		if (waiting_for_exchange or waiting_for_site) and not presentation_loading_status.is_empty():
			presentation.set_playback_status(presentation_loading_status)
		if presentation.holding_view:
			if not scene_audio.voices.is_empty():
				scene_audio.silence()
			return
		presentation.update(delta)
		presentation_playback.render_population(Engine.get_physics_interpolation_fraction())
		weather.follow(presentation.camera.position)
		var pane := presentation_playback.visible_scene
		if not pane.is_empty():
			var look := presentation_playback.look
			var season_mix := (1.0-clampf(presentation.season_split.visible_position,0.0,1.0)
				if not presentation_playback.comparison_winter.is_empty() else -1.0)
			scene_audio.update(delta,presentation.camera.global_transform,pane.metadata,pane.motion,pane.population,pane.swing,
				{"people":show_people,"wildlife":show_wildlife,"ride":rides_running or presentation.seated or look.get("firehall_response",false),
					"riding":presentation.seated,"slide":presentation.slides[presentation.current].id,
					"response_time":presentation_playback.elapsed if look.get("firehall_response",false) else -1.0,"season_mix":season_mix,
					"weather":presentation_playback.sunlight().get("weather","clear")})
		return
	if mode == "Explore" and not photo.active:
		_render_walk(delta)
	weather.follow(view.position)
	if world != null:
		scene_audio.update(delta,view.global_transform,scene_meta,site_motion,population,swing,
			{"people":show_people,"wildlife":show_wildlife,"ride":rides_running or swing.seat>=0 or not ride_access.ride.is_empty(),
				"riding":swing.seat>=0,"weather":authored.site.get("weather","clear")})
	if world == null or photo.active and not photo.playing:
		return
	var alpha := Engine.get_physics_interpolation_fraction()
	if current_quality == 0:
		alpha = (crowd_elapsed + alpha/Engine.physics_ticks_per_second)/SMOOTH_CROWD_STEP
	population.render_interpolated(alpha,view.position)

func _waiting_for_presentation_exchange() -> bool:
	return presentation_loading and presentation_playback.look.get("kind") == "gantry" \
		and presentation_playback.cycle.is_empty()

func _advance_presentation_physics(delta: float) -> void:
	var sample := presentation_playback.step(delta,rides_running,show_people,show_wildlife,water_seconds)
	if sample.get("scene_changed",false):
		weather.configure(presentation_playback.visible_scene.metadata.get("weather",{}))
	RenderingServer.global_shader_parameter_set("studio_seconds",sample.time)
	if sample.get("sun",false):
		_apply_sun()
	var scene := presentation_playback.visible_scene
	if not scene.is_empty():
		scene.motion.update_blimp_shadow(sun.global_basis.z)
		_animate_doors(delta,scene.get("doors",[]),scene.get("meshes",{}),scene.motion,scene.population,Vector3.INF)
		scene.population.lifts.apply(scene.get("meshes",{}),scene.metadata.get("moving",{}))
	_update_lights(presentation.camera.position)

func _advance_live_site(delta: float) -> void:
	_advance_daylight(delta)
	water_seconds += delta
	RenderingServer.global_shader_parameter_set("studio_seconds",water_seconds)
	if rides_running or photo.active or not ride_access.ride.is_empty() or not ride_access.waiting.is_empty():
		var walker_feet := walker.position if mode == "Explore" and ride_access.ride.is_empty() and swing.seat < 0 else Vector3.INF
		site_motion.advance(delta,walker_feet)
		site_motion.update_blimp_shadow(sun.global_basis.z)

func _advance_live_population(delta: float) -> void:
	crowd_elapsed += delta
	if delta > 0.0 and current_quality == 0 and crowd_elapsed < SMOOTH_CROWD_STEP - 0.000001:
		return
	population.player_position = walker.position if mode == "Explore" and not photo.active and swing.seat < 0 \
		and ride_access.ride.is_empty() else Vector3.INF
	population.advance(crowd_elapsed,view.position,show_people,show_wildlife)
	crowd_elapsed = 0.0
	var cab_in_use := int(trip.from.bank) if not trip.is_empty() and not trip.get("waiting",false) else -1
	population.lifts.apply(baked_nodes,scene_meta.get("moving",{}),cab_in_use)

func _step_material() -> String:
	var materials: Dictionary = scene_meta.get("finishes",{})
	for i in walker.get_slide_collision_count():
		var collision := walker.get_slide_collision(i)
		var body := collision.get_collider() as Node
		if body==null or collision.get_normal().y<.64:
			continue
		var detail: Array = materials.get(String(body.get_parent().name),[])
		if detail.is_empty():
			continue
		var finish := int(detail[0])
		if finish in [4,15,40,42]:
			return "step-wood"
		return "step-snow" if finish==7 else "step-stone"
	return ""

func _physics_process(delta: float) -> void:
	if background_idle or world == null or photo.review_image != null:
		return
	if photo.active and not photo.playing:
		if mode == "Explore":
			_walk_view()
		return
	if presentation.active:
		if not presentation.holding_view and not _waiting_for_presentation_exchange():
			_advance_presentation_physics(delta)
		return
	_advance_live_site(delta)
	var on_swing := swing.seat >= 0
	if rides_running or photo.active or on_swing or swing.queued or swing.active and smoke:
		swing.advance(delta,walker.position,(rides_running or photo.active) and not smoke)
	if mode != "Explore":
		_animate_doors(delta,move_doors,baked_nodes,site_motion,population,Vector3.INF)
		_advance_live_population(delta)
		_update_lights(view.position if photo.active else focus)
		return
	if swing.landed:
		_leave_swing()
	elif not on_swing and swing.seat >= 0:
		_board_swing()
	var on_ride := not ride_access.ride.is_empty()
	if not trip.is_empty() or swing.seat >= 0:
		ride_access.near = {}
		ride_access.waiting = {}
	elif not on_ride:
		ride_access.nearby(walker.position)
	ride_access.advance(delta)
	if ride_access.completed:
		_leave_ride()
	elif not on_ride and not ride_access.ride.is_empty():
		_board_ride()
	if not trip.is_empty():
		_advance_trip(delta)
	elif not photo.active and swing.seat < 0 and ride_access.ride.is_empty():
		walk_from = walker.position
		_walk(delta)
		walk_to = walker.position
		scene_audio.step(walk_from,walk_to,walker.is_on_floor(),scene_meta.get("winter",false),_step_material)
		if walk_from.distance_squared_to(walk_to) > 1.0:
			walk_from = walk_to
			walk_eye_height = walk_to.y
		_find_landing()
	_update_doors(delta)
	_advance_live_population(delta)
	var action := ""
	if trip.is_empty() and not working:
		if not door_target.is_empty() and ride_access.ride.is_empty() and swing.seat < 0:
			var label := "door · " + str(door_target.room) if door_target.has("room") else "module door"
			action = ("Close " if door_target.open else "Open ") + label
		else:
			action = ride_access.label()
			if action.is_empty():
				action = swing.label(walker.position)
	ui.show_action(action)
	if not action.is_empty() or not ride_access.ride.is_empty():
		ui.show_lift([], -1)
	if photo.active or not trip.is_empty() or swing.seat >= 0 or not ride_access.ride.is_empty() or not walk_to.is_finite():
		_walk_view()
	_update_lights(view.position)

func _board_ride() -> void:
	door_target = {}
	yaw = 0.0
	pitch = 0.0
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	ui.set_status("Aboard " + str(ride_access.ride.name))

func _leave_ride() -> void:
	walker.position = ride_access.exit_position()
	var along := vec(ride_access.ride.forward)
	yaw = atan2(along.z,along.x)
	pitch = 0.0
	walker.velocity = Vector3.ZERO
	ride_access.leave()
	ui.set_status("Back on foot")

func _swing_action() -> void:
	if working or mode != "Explore" or not trip.is_empty():
		return
	var was_riding := swing.seat >= 0
	swing.interact(walker.position)
	if was_riding and swing.seat < 0:
		_leave_swing()
	elif not was_riding and swing.seat >= 0:
		_board_swing()
	elif swing.queued:
		ui.set_status("Waiting for the next swing loading stop")
	elif swing.exiting:
		ui.set_status("The swings will unload at the roof platform")

func _board_swing() -> void:
	yaw = 0.0
	pitch = 0.0
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	ui.set_status("On Tower swings")

func _leave_swing() -> void:
	walker.position = swing.anchor
	walker.velocity = Vector3.ZERO
	yaw = atan2(swing.anchor.z-swing.pivot.z,swing.anchor.x-swing.pivot.x)
	pitch = 0.0
	swing.leave()
	ui.set_status("Back on the swing platform")

func _walk(delta: float) -> void:
	var motion := Vector2.ZERO
	if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		motion = Vector2(
			int(Input.is_physical_key_pressed(KEY_D))-int(Input.is_physical_key_pressed(KEY_A)),
			int(Input.is_physical_key_pressed(KEY_W))-int(Input.is_physical_key_pressed(KEY_S))).normalized()
	_move_walker(delta,motion)

func _move_walker(delta: float, motion: Vector2) -> void:
	var speed := 2.5*float(WALK_SPEEDS[sprint])
	var desired := (Vector3(cos(yaw),0,sin(yaw))*motion.y + Vector3(-sin(yaw),0,cos(yaw))*motion.x)*speed
	var horizontal := Vector3(walker.velocity.x,0,walker.velocity.z)
	var direction := horizontal.move_toward(desired,delta*(29.0 if motion == Vector2.ZERO else 23.0))
	walker.velocity.x = direction.x
	walker.velocity.z = direction.z
	walker.velocity.y = maxf(-24.0,walker.velocity.y - delta*14.0)
	var step := direction*delta
	if walker.is_on_floor() and step.length_squared() > 0.00001 and walker.test_move(walker.transform,step):
		var raised := walker.transform.translated(Vector3(0,0.23,0))
		var hit := KinematicCollision3D.new()
		if not walker.test_move(walker.transform, Vector3(0,0.23,0)) and not walker.test_move(raised,step):
			if walker.test_move(raised.translated(step),Vector3(0,-0.26,0),hit) and hit.get_normal().y > 0.72:
				walker.position = raised.origin + step + hit.get_travel()
				walker.apply_floor_snap()
				return
	walker.move_and_slide()
	if walker.position.y < entry.y - 28:
		walker.position = entry + Vector3(0,0.22,0)
		walker.velocity = Vector3.ZERO

func _find_landing() -> void:
	var best := 1.80
	nearest = {}
	for stop in scene_meta.get("lift",[]):
		var door := vec(stop.landing)
		var offset := walker.position-door
		var forward := Vector3(cos(stop.yaw),0,sin(stop.yaw))
		if absf(offset.y) > 0.7 or offset.dot(forward) < -0.5 or offset.length() > best:
			continue
		best = offset.length()
		nearest = stop
	ui.show_lift([],int(nearest.get("id",-1)))

func _take_lift(id: int) -> void:
	if mode != "Explore" or working or swing.seat >= 0:
		return
	if trip.is_empty():
		if nearest.is_empty():
			return
		trip = {"from":nearest, "to":{}, "seconds":0.0, "start":walker.position,
			"start_y":lift_heights[int(nearest.bank)], "selecting":false,"called":false,"exiting":false,"waiting":true}
		population.lifts.reserved = int(nearest.bank)
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		ui.show_lift([], -1)
		ui.set_status("Calling the lift")
		ui.show_lift_wait("Waiting for lift","Cab called to %s." % nearest.label)
		yaw = nearest.yaw + PI
		pitch = 0.0
		return
	if not trip.selecting or not trip.to.is_empty():
		return
	for stop in scene_meta.lift:
		if int(stop.id) == id and stop.bank == trip.from.bank:
			trip.to = stop
			ui.show_lift([], -1)
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
			return

func _opening(stop: Dictionary, ratio: float) -> void:
	var angle: float = stop.yaw - PI/2
	for side in [-1,1]:
		var offset: float = ratio * float(stop.open) * side
		var slide := Vector3(cos(angle)*offset,0,sin(angle)*offset)
		_shift("Assembly_Core_Lift_Leaf/%s/%d" % [stop.name,side],slide)
		slide.y = float(lift_heights[int(stop.bank)])-float(stop.base)
		_shift("Assembly_Core_Lift_Cab_Door/%d/%d" % [int(stop.bank),side],slide)

func _cab(stop: Dictionary,height: float) -> void:
	lift_heights[int(stop.bank)] = height
	var offset := Vector3(0,height-float(stop.base),0)
	_shift("Assembly_Core_Lift_Cab/%d" % int(stop.bank),offset)
	for side in [-1,1]:
		_shift("Assembly_Core_Lift_Cab_Door/%d/%d" % [int(stop.bank),side],offset)

func _advance_trip(delta: float) -> void:
	var start: Dictionary = trip.from
	if trip.get("waiting",false):
		var id := int(start.bank)
		if population.lifts.busy(id):
			ui.show_lift_wait("Waiting for lift","The cab is finishing another trip.")
			return
		trip.start_y = population.lifts.height_at(id,float(lift_heights[id]))
		trip.waiting = false
	var end: Dictionary = trip.to
	var start_y: float = start.seat[1]
	trip.seconds += delta
	var call := absf(float(trip.start_y)-start_y)/3.2
	var t: float = trip.seconds - call
	if t < 0:
		ui.show_lift_wait("Waiting for lift","Cab called to %s." % start.label)
		_cab(start,lerpf(trip.start_y,start_y,smoothstep(0.0,call,trip.seconds)))
		return
	elif t < 1.46:
		ui.show_lift_wait("Lift arrived","Doors opening. Boarding automatically.")
		_cab(start,start_y)
		_opening(start,minf(smoothstep(0.0,0.34,t),1.0-smoothstep(1.10,1.46,t)))
		walker.position = trip.start.lerp(vec(start.seat),smoothstep(0.34,1.10,t))
		return
	elif end.is_empty():
		_opening(start,0)
		walker.position = vec(start.seat)
		trip.seconds = call+1.46
		if not trip.selecting:
			trip.selecting = true
			ui.show_lift_wait()
			var stops: Array = scene_meta.lift.filter(func(stop): return stop.bank == start.bank)
			ui.show_lift(stops,int(start.id),true)
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
			ui.set_status("Choose a floor inside the lift")
		return
	var end_y: float = end.seat[1]
	var ride := maxf(0.88,absf(start_y-end_y)/3.1)
	if t < ride + 1.46:
		_opening(start,0)
		var height := lerpf(start_y,end_y,smoothstep(1.46,ride+1.46,t))
		_cab(start,height)
		walker.position = vec(start.seat)
		walker.position.y = height
		if not trip.called:
			ui.set_status("Riding to " + end.label)
			trip.called = true
	else:
		var u := t - ride - 1.46
		_cab(end,end_y)
		_opening(end,minf(smoothstep(0.0,0.34,u),1.0-smoothstep(1.10,1.46,u)))
		if not trip.exiting:
			yaw = end.yaw
			pitch = 0.0
			trip.exiting = true
		walker.position = vec(end.seat).lerp(vec(end.landing),smoothstep(0.34,1.10,u))
		if u >= 1.46:
			_end_trip(false)
			ui.set_status("Arrived at " + end.label)

func _end_trip(return_to_origin := true) -> void:
	if not trip.is_empty():
		var id := int(trip.from.bank)
		if not trip.get("waiting",false):
			_opening(trip.from,0)
			if not trip.to.is_empty():
				_opening(trip.to,0)
		population.lifts.release(id,population.lifts.height_at(id,float(lift_heights[id])) if trip.get("waiting",false) else float(lift_heights[id]))
		if return_to_origin:
			walker.position = vec(trip.from.landing)
		trip.clear()
	ui.show_lift_wait()
	walker.velocity = Vector3.ZERO

func _shift(binding: String, offset: Vector3) -> void:
	for id in scene_meta.get("moving",{}).get(binding,[]):
		if baked_nodes.has(id):
			baked_nodes[id].position = offset

func _update_doors(delta: float) -> void:
	door_target = {}
	_animate_doors(delta,move_doors,baked_nodes,site_motion,population,walker.position)

func _animate_doors(delta: float, doors: Array, meshes: Dictionary, motion, occupants, player: Vector3) -> void:
	var closest := 1.85
	for door in doors:
		var part := str(door.get("cyclePart",""))
		if not part.is_empty() and not motion.transform_for(part).is_equal_approx(Transform3D.IDENTITY):
			door.open = false
			door.amount = 0.0
			continue
		var sill := vec(door.sill)
		var offset := player - sill
		var along := Vector3(cos(door.yaw),0,sin(door.yaw))
		var across := Vector3(-along.z,0,along.x)
		var reach := float(door.get("reach",1.1))
		var near := player.is_finite() and absf(offset.y) < 0.7 and absf(offset.dot(along)) < 1.95 and absf(offset.dot(across)) < reach
		var visitor: bool = occupants.visitors_near(sill,along,reach)
		var opening := near or visitor
		var private_entry := bool(door.get("private",false))
		if private_entry:
			var gap := offset.length() if player.is_finite() else INF
			if player.is_finite() and gap > 2.50:
				door.open = false
			if near and gap < closest and swing.seat < 0 and ride_access.ride.is_empty():
				closest = gap
				door_target = door
			opening = bool(door.get("open",false)) or visitor
		var previous := float(door.get("amount",0.0))
		var amount := move_toward(previous,1.0 if opening else 0.0,delta*(1.65 if private_entry else 3.5))
		if previous == amount:
			continue
		door.amount = amount
		for id in door.nodes:
			if meshes.has(id):
				if private_entry:
					var hinge := vec(door.hinge)
					var rotation := Basis(Vector3.UP,amount*1.56)
					meshes[id].transform = Transform3D(rotation,hinge-rotation*hinge)
				else:
					meshes[id].position = across * float(door.get("travel",0.744)) * float(door.side) * amount

func _update_lights(at: Vector3) -> void:
	if mode == "Floor cuts" and not presentation.active:
		for lamp in lamps:
			lamp.hide()
		return
	var live := presentation_playback.visible_scene if presentation.active else {}
	var motion = live.get("motion",site_motion)
	var lighting = live.get("lighting",module_lighting)
	live.get("swing",swing).lighting.illuminate(at if presentation.active else view.position)
	var phase := float(motion.exchange.phase.get("start",-1.0))
	if phase == light_exchange_phase and last_light_center.is_finite() and last_light_center.distance_squared_to(at) < 9.0:
		return
	light_exchange_phase = phase
	last_light_center = at
	var near_inside := []
	var near_outside := []
	var just_walk := mode == "Explore"
	var light_outside := darkness > 0.035
	for point in live.get("metadata",{}).get("fields",lamp_locations):
		var outside := bool(point.get("outside",false))
		if outside and not light_outside:
			continue
		var position := vec(point.position)
		if point.has("circuit"):
			if float(lighting.levels.get(int(point.circuit),0.0)) < .025:
				continue
			if point.has("part") and position.distance_squared_to(motion.transform_for(point.part)*position) > .0025:
				continue
		var delta := position - at
		var limit := (48.0 if outside else 27.0) if just_walk else (125.0 if outside else 55.0)
		if delta.length_squared() >= limit*limit:
			continue
		var bucket := near_outside if outside else near_inside
		var distance := delta.length_squared() + delta.y*delta.y*(3.0 if just_walk and not outside else 0.0)
		if point.get("pendant",false):
			distance *= .54
		bucket.append([distance,position,point])
	near_inside.sort_custom(func(a,b): return a[0]<b[0])
	near_outside.sort_custom(func(a,b): return a[0]<b[0])
	var high := current_quality == 2
	var outside_budget := (16 if high else 9) if mode != "Explore" else (11 if high else 6)
	var inside_budget := 13 if high else 7
	var nearby := near_inside.slice(0,inside_budget)
	if light_outside:
		nearby.append_array(near_outside.slice(0,outside_budget))
	nearby.sort_custom(func(a,b): return a[0]<b[0])
	var count := nearby.size()
	while lamps.size() < count:
		var light := SpotLight3D.new()
		light.light_specular = 0.54
		add_child(light)
		lamps.append(light)
	for i in range(lamps.size()):
		var light := lamps[i]
		light.visible = i < count
		if light.visible:
			light.position = nearby[i][1]
			var fixture: Dictionary = nearby[i][2]
			var outside := bool(fixture.get("outside",false))
			var corridor := bool(fixture.get("corridor",false))
			var target := vec(fixture.target) if fixture.has("target") else light.position + Vector3.DOWN
			light.look_at(target,Vector3.FORWARD)
			light.light_color = Color(str(fixture.get("colour","#ffd49a"))) if outside else Color("#ffead1")
			light.light_energy = float(fixture.intensity) * (5.5*darkness if outside else 2.20)
			light.spot_range = float(fixture.reach) * (1.11 if outside else 1.47)
			light.spot_angle = float(fixture.get("spotAngle",32.0 if outside else 51.0))
			light.spot_attenuation = 1.15 if outside else 0.87
			light.light_specular = 0.54
			light.shadow_enabled = i < (6 if high else 3) and current_quality > 0 and not fixture.get("accent",false)
			if corridor:
				light.light_color = Color("#fff1dc")
				light.light_energy = float(fixture.intensity) * 2.55
				light.spot_attenuation = 1.08
				light.light_specular = 0.26
			if fixture.get("pendant",false):
				light.light_color = Color("#ffd197")
				light.light_energy = 2.62 * float(fixture.intensity)
				light.spot_angle = 58.0
				light.spot_attenuation = .94
			if fixture.has("circuit"):
				var circuit := int(fixture.circuit)
				light.light_color = lighting.colors[circuit]
				light.light_energy = float(lighting.levels[circuit])*float(fixture.intensity)*2.5
				light.spot_range = float(fixture.reach)
				light.spot_angle = 34.0

func _update_storage() -> String:
	var installed := OS.get_executable_path().get_base_dir().get_base_dir().get_base_dir()
	if FileAccess.file_exists(installed.path_join("Poly-Nation-Studio-Setup.exe")):
		return installed
	return OS.get_user_data_dir()

func _staged_update() -> String:
	if OS.get_name() != "Windows":
		return ""
	var next := FileAccess.get_file_as_string(_update_storage().path_join("next-version.txt")).strip_edges()
	var expression := RegEx.create_from_string("^desktop-v[0-9]+\\.[0-9]+\\.[0-9]+$")
	if expression.search(next) == null:
		return ""
	var candidate := next.trim_prefix("desktop-v").split(".")
	var installed := desktop_version.split(".")
	for i in range(3):
		if int(candidate[i]) == int(installed[i]):
			continue
		if int(candidate[i]) > int(installed[i]):
			var folder := _update_storage().path_join("versions").path_join(next)
			for file in [STUDIO_EXE,"Poly Nation Studio.pck",BAKER_WINDOWS,"generator/index.html"]:
				if not FileAccess.file_exists(folder.path_join(file)):
					return ""
			return folder.path_join(STUDIO_EXE)
		break
	return ""

func _launch_update(path: String, args: PackedStringArray) -> bool:
	if path.is_empty():
		return false
	var launch_args := PackedStringArray()
	if not args.is_empty():
		launch_args.append("--")
		launch_args.append_array(args)
	if OS.create_process(path,launch_args,false) < 0:
		return false
	restarting_update = true
	get_tree().quit()
	return true

func _update_action() -> void:
	if restarting_update:
		return
	var next := _staged_update()
	if next.is_empty():
		_check_updates()
		return
	if editor_process >= 0:
		ui.show_update(desktop_version,"Apply or cancel the open project edits first.",false,true)
		return
	if working or photo.capturing or video.active():
		ui.show_update(desktop_version,"Finish the current build or capture first.",false,true)
		return
	if _remember_project_session() != OK:
		ui.show_update(desktop_version,"Studio couldn’t save this session. Try again.",false,true)
		return
	ui.show_update(desktop_version,"Opening the new version…",true,true)
	if not _launch_update(next,PackedStringArray()):
		ui.show_update(desktop_version,"The update could not start. Try again.",false,true)

func _check_updates() -> void:
	if checking_updates or OS.get_name() != "Windows":
		return
	if not _staged_update().is_empty():
		ui.show_update(desktop_version,"Update ready.",false,true)
		return
	if not FileAccess.file_exists(_baker()):
		ui.show_update(desktop_version,"Extract the full Studio package to check for updates.")
		return
	checking_updates = true
	var progress := OS.get_user_data_dir().path_join("update-status-%d.txt" % OS.get_process_id())
	DirAccess.remove_absolute(progress)
	ui.show_update(desktop_version,"Checking for updates…",true)
	var job := OS.create_process(_baker(),PackedStringArray(["--update",desktop_version,_update_storage(),progress]),false)
	while job >= 0 and OS.is_process_running(job):
		var message := FileAccess.get_file_as_string(progress).strip_edges() if FileAccess.file_exists(progress) else ""
		if not message.is_empty():
			ui.show_update(desktop_version,message,true)
		await get_tree().create_timer(0.6).timeout
	DirAccess.remove_absolute(progress)
	checking_updates = false
	if not _staged_update().is_empty():
		ui.show_update(desktop_version,"Update ready.",false,true)
	elif job < 0 or OS.get_process_exit_code(job) != 0:
		ui.show_update(desktop_version,"Could not check for updates. Try again.")
	else:
		ui.show_update(desktop_version,"You’re up to date.")
