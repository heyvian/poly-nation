extends Node3D

const StudioWindow = preload("res://window.gd")
const Finishes = preload("res://surface.gdshader")
const BAKER_WINDOWS = "poly-nation-baker.exe"
const STUDIO_EXE = "Poly Nation Studio.exe"
const EYE = 1.64

var ui: Node
var view: Camera3D
var walker: CharacterBody3D
var world: Node3D
var sky: Environment
var sun: DirectionalLight3D
var mode := "Model"
var orbit := Vector2(0.7, 0.61)
var radius := 85.0
var focus := Vector3.ZERO
var yaw := 0.0
var pitch := 0.0
var dragged := false
var working := false
var source_file := ""
var cache := ""
var scene_meta: Dictionary = {}
var authored: Dictionary = {}
var thread: Thread
var baked_nodes: Dictionary = {}
var materials: Dictionary = {}
var lamps: Array[SpotLight3D] = []
var lamp_locations: Array = []
var last_light_center := Vector3.INF
var nearest: Dictionary = {}
var trip: Dictionary = {}
var move_doors: Array = []
var swinging: Array = []
var swing_clock := 0.0
var lift_heights: Dictionary = {}
var desktop_version := ""
var smoke := false
var entry := Vector3.ZERO
var spawn_yaw := 0.0
var walking_saved := false
var frame_layer: CanvasLayer
var current_quality := 1

func _ready() -> void:
	desktop_version = FileAccess.get_file_as_string("res://version.txt").strip_edges()
	if desktop_version.is_empty():
		desktop_version = "0.1.0"
	ui = StudioWindow.new()
	add_child(ui)
	ui.open_requested.connect(_open_dialog)
	ui.save_requested.connect(_save_dialog)
	ui.mode_selected.connect(_change_mode)
	ui.quality_selected.connect(_quality)
	ui.capture_requested.connect(_capture_dialog)
	ui.regenerate.connect(_regenerate)
	ui.lift_requested.connect(_take_lift)
	ui.web_requested.connect(func(): OS.shell_open("https://heyvian.github.io/poly-nation/"))
	frame_layer = ui.get_child(0)
	get_window().min_size = Vector2i(670, 420)
	get_window().files_dropped.connect(func(files):
		if not files.is_empty():
			_open_project(files[0]))
	_make_world()
	var args := OS.get_cmdline_user_args()
	if args.size() == 2 and args[0] == "--smoke":
		smoke = true
		working = true
		_start_loading(args[1])
		return
	if _use_staged_update():
		return
	_check_updates()
	for arg in args:
		if arg.to_lower().ends_with(".json"):
			_open_project(arg)
			break

func _make_world() -> void:
	sky = Environment.new()
	var atmosphere := Sky.new()
	var gradient := ProceduralSkyMaterial.new()
	gradient.sky_top_color = Color("#4c7fa9")
	gradient.sky_horizon_color = Color("#d4e4e7")
	gradient.ground_bottom_color = Color("#3a4a42")
	gradient.ground_horizon_color = Color("#bbc7ae")
	atmosphere.sky_material = gradient
	sky.sky = atmosphere
	sky.background_mode = Environment.BG_SKY
	sky.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	sky.ambient_light_sky_contribution = 0.86
	sky.ambient_light_energy = 0.74
	sky.tonemap_mode = Environment.TONE_MAPPER_AGX
	var env := WorldEnvironment.new()
	env.environment = sky
	add_child(env)
	sun = DirectionalLight3D.new()
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 310.0
	sun.light_angular_distance = 0.7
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
	_quality(1)
	_orbit_view()

func _quality(setting: int) -> void:
	current_quality = setting
	sky.ssao_enabled = setting > 0
	sky.ssil_enabled = setting > 0
	sky.ssr_enabled = setting == 2
	sky.sdfgi_enabled = setting == 2
	sky.glow_enabled = setting > 0
	sky.glow_intensity = 0.24
	get_viewport().use_taa = setting > 0
	get_viewport().msaa_3d = Viewport.MSAA_2X if setting == 0 else Viewport.MSAA_DISABLED
	get_viewport().scaling_3d_scale = 1.0 if setting > 0 else 0.82
	sun.directional_shadow_max_distance = 350.0 if setting == 2 else 185.0
	last_light_center = Vector3.INF

func _dialog(title: String, ending: String, select: Callable, saving := false) -> void:
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	var dialog := FileDialog.new()
	dialog.title = title
	dialog.access = FileDialog.ACCESS_FILESYSTEM
	dialog.use_native_dialog = true
	dialog.file_mode = FileDialog.FILE_MODE_SAVE_FILE if saving else FileDialog.FILE_MODE_OPEN_FILE
	dialog.add_filter("*." + ending, ending.to_upper() + " files")
	add_child(dialog)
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
	_dialog("Save Poly Nation project", "json", func(path):
		var file := FileAccess.open(path, FileAccess.WRITE)
		if file == null:
			ui.set_status("The project could not be saved at that location.")
			return
		file.store_string(JSON.stringify(authored, "\t"))
		file.close()
		ui.set_status("Saved " + path.get_file()), true)

func _capture_dialog() -> void:
	if world != null:
		_dialog("Save a studio screenshot", "png", _capture, true)

func _capture(path: String) -> void:
	frame_layer.hide()
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	frame_layer.show()
	if image != null and image.save_png(path) == OK:
		ui.set_status("Saved " + path.get_file())
	else:
		ui.set_status("The screenshot could not be saved.")

func _baker() -> String:
	var override := OS.get_environment("POLY_NATION_BAKER")
	if not override.is_empty():
		return override
	return OS.get_executable_path().get_base_dir().path_join(BAKER_WINDOWS)

func _regenerate(values: Dictionary) -> void:
	if authored.is_empty() or working:
		return
	var draft := authored.duplicate(true)
	var reset_allocation := false
	for key in values:
		if key.begins_with("split"):
			draft.state.split[int(key.substr(5))] = values[key]
			reset_allocation = true
		elif key in ["bearing","sunTime","season"]:
			draft.site[key] = values[key]
		else:
			draft.state[key] = values[key]
			reset_allocation = reset_allocation or key in ["seed","floors","modules","areaCap","ringWidth"]
	if reset_allocation:
		draft.state.allocationMoves = []
	var path := "user://design-draft.json"
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		ui.set_status("The local project draft could not be written.")
		return
	file.store_string(JSON.stringify(draft))
	file.close()
	_open_project(ProjectSettings.globalize_path(path), true)

func _open_project(path: String, draft := false) -> void:
	if working:
		return
	if not FileAccess.file_exists(path) or not path.to_lower().ends_with(".json"):
		ui.set_status("Choose a Poly Nation JSON project file.")
		return
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if not draft:
		source_file = path
	var digest := FileAccess.get_sha256(path)
	if digest.is_empty():
		ui.set_status("The selected project could not be read.")
		return
	cache = ProjectSettings.globalize_path("user://scenes/" + desktop_version + "-" + digest)
	working = true
	if FileAccess.file_exists(cache.path_join("ready")):
		_start_loading(cache)
		return
	var generator := _baker()
	if not FileAccess.file_exists(generator):
		_fail("The project generator is missing. Extract the entire Studio download.")
		return
	DirAccess.make_dir_recursive_absolute(cache)
	DirAccess.remove_absolute(cache.path_join("error.txt"))
	var process := OS.create_process(generator, PackedStringArray([path,cache]), false)
	if process < 0:
		_fail("The local project generator could not start.")
		return
	ui.set_status("Fitting the project and preparing native materials…", true)
	while OS.is_process_running(process) and not FileAccess.file_exists(cache.path_join("ready")):
		await get_tree().create_timer(0.30).timeout
	if FileAccess.file_exists(cache.path_join("ready")):
		_start_loading(cache)
	else:
		var message := FileAccess.get_file_as_string(cache.path_join("error.txt")).strip_edges()
		_fail("Could not open the project. " + message.split("\n")[0])

func _start_loading(path: String) -> void:
	ui.set_status("Loading geometry into the native renderer…", true)
	thread = Thread.new()
	thread.start(_read_scene.bind(path))
	while thread.is_alive():
		await get_tree().create_timer(0.17).timeout
	var result: Dictionary = thread.wait_to_finish()
	thread = null
	if not result.has("model"):
		_fail(str(result.get("error","The native scene could not be loaded.")))
		return
	await _install_scene(result)
	if smoke:
		await _verify_native_scene()

func _verify_native_scene() -> void:
	# Exercise the imported bodies and a complete cab journey before publishing a package.
	await get_tree().physics_frame
	await get_tree().physics_frame
	if ui.toolbar.size.y > 76 or ui.wordmark.get_line_count() != 1:
		_fail("The native toolbar extends beyond the header.")
		return
	var ray := PhysicsRayQueryParameters3D.create(entry+Vector3.UP, entry-Vector3.UP*2.4)
	if get_world_3d().direct_space_state.intersect_ray(ray).is_empty():
		_fail("The native entrance has no walking surface.")
		return
	if materials.is_empty():
		_fail("The native finish profiles were not applied.")
		return
	if not move_doors.is_empty():
		var door: Dictionary = move_doors[0]
		var along := Vector3(cos(door.yaw),0,sin(door.yaw))
		walker.position = vec(door.sill) - along * 1.04 + Vector3.UP * 0.032
		_update_doors(1.0)
		if float(door.amount) < 0.99 or walker.test_move(walker.transform,along*1.8):
			_fail("The native winter module doorway is blocked.")
			return
	var access: Array = scene_meta.lift
	if access.size() > 1:
		var from: Dictionary = access[0]
		var top: Dictionary = from
		for stop in access:
			if stop.bank == from.bank and stop.f > top.f:
				top = stop
		_change_mode("Explore")
		walker.position = vec(from.landing)
		_find_landing()
		_take_lift(-1)
		for step in range(20):
			_advance_trip(0.12)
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
	print("NATIVE_READY seed=%d floors=%d modules=%d meshes=%d lifts=%d" % [
		int(scene_meta.seed), int(scene_meta.floors), int(scene_meta.modules), baked_nodes.size(), access.size()])
	get_tree().quit(0)

func _read_scene(path: String) -> Dictionary:
	var info: Variant = JSON.parse_string(FileAccess.get_file_as_string(path.path_join("scene.json")))
	var config: Variant = JSON.parse_string(FileAccess.get_file_as_string(path.path_join("project.json")))
	if not info is Dictionary or int(info.get("version",0)) != 1 or not config is Dictionary:
		return {"error":"The project scene cache could not be read."}
	var gltf := GLTFDocument.new()
	var parsed := GLTFState.new()
	var err := gltf.append_from_file(path.path_join("scene.glb"), parsed)
	if err != OK:
		return {"error":"The native geometry could not be read (%s)." % error_string(err)}
	var visual := gltf.generate_scene(parsed)
	if visual == null:
		return {"error":"The native geometry contains no scene."}
	return {"model":visual, "metadata":info, "project":config}

func _install_scene(result: Dictionary) -> void:
	if world != null:
		remove_child(world)
		world.queue_free()
	world = result.model
	scene_meta = result.metadata
	authored = result.project
	baked_nodes.clear()
	trip.clear()
	move_doors.clear()
	lift_heights.clear()
	swinging.clear()
	var meshes := world.find_children("*", "MeshInstance3D", true, false)
	for i in range(meshes.size()):
		var mesh: MeshInstance3D = meshes[i]
		baked_nodes[String(mesh.name)] = mesh
		for surface in range(mesh.mesh.get_surface_count()):
			var original: Material = mesh.mesh.surface_get_material(surface)
			if original == null:
				continue
			var tags := original.resource_name.split("_")
			if tags.size() != 3 or tags[2] != "false":
				continue
			var material_id := int(tags[1])
			if not materials.has(material_id):
				var ink := ShaderMaterial.new()
				ink.shader = Finishes
				ink.set_shader_parameter("family",material_id)
				materials[material_id] = ink
			mesh.set_surface_override_material(surface,materials[material_id])
		if String(mesh.name).begins_with("PN_Solid_"):
			mesh.create_trimesh_collision()
		if i % 35 == 34:
			await get_tree().process_frame
	for door in scene_meta.get("move", []):
		door["amount"] = 0.0
		move_doors.append(door)
	for stop in scene_meta.get("lift",[]):
		lift_heights[int(stop.bank)] = float(stop.base)
	for binding in scene_meta.get("moving",{}):
		if binding.begins_with("Swing_Crown_and_Seats/"):
			for mesh_id in scene_meta.moving[binding]:
				if baked_nodes.has(mesh_id):
					swinging.append(baked_nodes[mesh_id])
	lamp_locations = scene_meta.get("fields", [])
	last_light_center = Vector3.INF
	add_child(world)
	entry = vec(scene_meta.start)
	spawn_yaw = atan2(float(scene_meta.forward[2]) - entry.z, float(scene_meta.forward[0]) - entry.x)
	focus = vec(scene_meta.focus)
	radius = maxf(46.0, float(scene_meta.extent)*1.55)
	walking_saved = false
	_apply_sun()
	working = false
	ui.show_project(source_file if not source_file.is_empty() else "Poly Nation",scene_meta,authored)
	_change_mode(mode)
	ui.set_status("Project ready")

func _apply_sun() -> void:
	var direction := vec(scene_meta.get("sunlight", [0.42, 0.8, 0.3])).normalized()
	var night := direction.y < -0.12
	sun.light_color = Color("#d2dfff") if night else Color("#fff0d4")
	sun.light_energy = 0.14 if night else lerpf(0.50, 1.46, clampf(direction.y*1.8,0,1))
	sky.ambient_light_energy = 0.29 if night else 0.77
	var atmosphere: ProceduralSkyMaterial = sky.sky.sky_material
	atmosphere.sky_top_color = Color("#0c172d") if night else Color("#4c7fa9")
	atmosphere.sky_horizon_color = Color("#23364a") if night else Color("#d4e4e7")
	sun.look_at(-direction if absf(direction.y) < 0.999 else -direction + Vector3(0.001,0,0))

func _fail(message: String) -> void:
	working = false
	ui.set_status(message)
	if smoke:
		push_error(message)
		get_tree().quit(1)

func vec(value: Array) -> Vector3:
	return Vector3(float(value[0]),float(value[1]),float(value[2]))

func _change_mode(id: String) -> void:
	if world == null:
		return
	if mode == "Explore" and id != "Explore":
		_end_trip()
		walking_saved = true
	mode = id
	ui.show_mode(id)
	if mode == "Explore":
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
	if mode == "Plan":
		view.projection = Camera3D.PROJECTION_ORTHOGONAL
		view.size = radius * 1.45
		view.position = focus + Vector3(0, maxf(100.0,radius), 0)
		view.look_at(focus, Vector3(0,0,-1))
	else:
		view.projection = Camera3D.PROJECTION_PERSPECTIVE
		var direction := Vector3(cos(orbit.x)*cos(orbit.y), sin(orbit.y), sin(orbit.x)*cos(orbit.y))
		view.position = focus + direction * radius
		view.look_at(focus)

func _walk_view() -> void:
	view.position = walker.position + Vector3(0,EYE,0)
	view.look_at(view.position + Vector3(cos(yaw)*cos(pitch),sin(pitch),sin(yaw)*cos(pitch)))

func _unhandled_input(event: InputEvent) -> void:
	if world == null:
		return
	if event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if event is InputEventMouseButton:
		if mode == "Explore":
			if event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
				Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		elif event.button_index == MOUSE_BUTTON_LEFT or event.button_index == MOUSE_BUTTON_MIDDLE:
			dragged = event.pressed
		elif event.pressed and event.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN]:
			radius = clampf(radius * (0.87 if event.button_index == MOUSE_BUTTON_WHEEL_UP else 1.15),7.0,500.0)
			_orbit_view()
	elif event is InputEventMouseMotion:
		if mode == "Explore" and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
			yaw += event.relative.x * 0.0024
			pitch = clampf(pitch-event.relative.y*0.0024,-1.47,1.47)
		elif mode != "Explore" and dragged:
			if mode == "Plan" or Input.is_mouse_button_pressed(MOUSE_BUTTON_MIDDLE):
				focus -= (view.global_basis.x * event.relative.x - view.global_basis.y * event.relative.y) * radius/790.0
			else:
				orbit.x -= event.relative.x * 0.006
				orbit.y = clampf(orbit.y + event.relative.y * 0.006,0.03,1.53)
			_orbit_view()
	elif event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_E and mode == "Explore":
		_take_lift(ui.selected_lift())

func _physics_process(delta: float) -> void:
	if world == null:
		return
	if not swinging.is_empty():
		swing_clock = fmod(swing_clock+delta*0.29,TAU)
		var spin := Basis(Vector3.UP,swing_clock)
		var pivot := vec(scene_meta.get("swingPivot",[0,0,0]))
		for crown in swinging:
			crown.transform = Transform3D(spin,pivot-spin*pivot)
	if mode != "Explore":
		_update_lights(focus)
		return
	if not trip.is_empty():
		_advance_trip(delta)
	else:
		_walk(delta)
		_find_landing()
	_update_doors(delta)
	_update_lights(walker.position)
	_walk_view()

func _walk(delta: float) -> void:
	var motion := Vector2.ZERO
	if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		motion = Vector2(
			int(Input.is_physical_key_pressed(KEY_D))-int(Input.is_physical_key_pressed(KEY_A)),
			int(Input.is_physical_key_pressed(KEY_W))-int(Input.is_physical_key_pressed(KEY_S))).normalized()
	var speed := 4.5 if Input.is_physical_key_pressed(KEY_SHIFT) else 2.5
	var direction := (Vector3(cos(yaw),0,sin(yaw))*motion.y + Vector3(-sin(yaw),0,cos(yaw))*motion.x)*speed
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
	if mode != "Explore":
		return
	if trip.is_empty():
		if nearest.is_empty():
			return
		trip = {"from":nearest, "to":{}, "seconds":0.0, "start":walker.position,
			"start_y":lift_heights[int(nearest.bank)], "selecting":false,"called":false,"exiting":false}
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		ui.show_lift([], -1)
		ui.set_status("Calling the lift")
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
		_shift("Assembly_Core_Lift_Leaf/%s/%d" % [stop.name,side], Vector3(cos(angle)*offset,0,sin(angle)*offset))

func _cab(stop: Dictionary,height: float) -> void:
	lift_heights[int(stop.bank)] = height
	_shift("Assembly_Core_Lift_Cab/%d" % int(stop.bank), Vector3(0,height-float(stop.base),0))

func _advance_trip(delta: float) -> void:
	var start: Dictionary = trip.from
	var end: Dictionary = trip.to
	var start_y: float = start.seat[1]
	trip.seconds += delta
	var call := absf(float(trip.start_y)-start_y)/3.2
	var t: float = trip.seconds - call
	if t < 0:
		_cab(start,lerpf(trip.start_y,start_y,smoothstep(0.0,call,trip.seconds)))
		return
	elif t < 1.46:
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
		_opening(trip.from,0)
		if not trip.to.is_empty():
			_opening(trip.to,0)
		if return_to_origin:
			walker.position = vec(trip.from.landing)
		trip.clear()
	walker.velocity = Vector3.ZERO

func _shift(binding: String, offset: Vector3) -> void:
	for id in scene_meta.get("moving",{}).get(binding,[]):
		if baked_nodes.has(id):
			baked_nodes[id].position = offset

func _update_doors(delta: float) -> void:
	for door in move_doors:
		var offset := walker.position - vec(door.sill)
		var along := Vector3(cos(door.yaw),0,sin(door.yaw))
		var across := Vector3(-along.z,0,along.x)
		var near := absf(offset.y) < 0.7 and absf(offset.dot(along)) < 1.95 and absf(offset.dot(across)) < 1.1
		var amount := move_toward(float(door.amount),1.0 if near else 0.0,delta*3.5)
		if float(door.amount) == amount:
			continue
		door.amount = amount
		for id in door.nodes:
			if baked_nodes.has(id):
				baked_nodes[id].position = across * 0.744 * float(door.side) * amount

func _update_lights(at: Vector3) -> void:
	if last_light_center.is_finite() and last_light_center.distance_squared_to(at) < 9.0:
		return
	last_light_center = at
	var nearby := []
	for point in lamp_locations:
		var position := vec(point.position)
		var distance := position.distance_squared_to(at)
		if distance < 35.0*35.0:
			nearby.append([distance,position,point])
	nearby.sort_custom(func(a,b): return a[0]<b[0])
	var count := 16 if current_quality == 2 else 9
	while lamps.size() < count:
		var light := SpotLight3D.new()
		light.rotation.x = -PI/2
		light.light_color = Color("#ffe4b7")
		light.spot_angle = 65.0
		add_child(light)
		lamps.append(light)
	for i in range(lamps.size()):
		var light := lamps[i]
		light.visible = i < min(nearby.size(),count)
		if light.visible:
			light.position = nearby[i][1]
			light.light_energy = float(nearby[i][2].intensity) * 1.40
			light.spot_range = float(nearby[i][2].reach) * 1.65
			light.shadow_enabled = i < 3 and current_quality > 0

func _use_staged_update() -> bool:
	if OS.get_name() != "Windows":
		return false
	var next := FileAccess.get_file_as_string("user://next-version.txt").strip_edges()
	var expression := RegEx.create_from_string("^desktop-v[0-9]+\\.[0-9]+\\.[0-9]+$")
	if expression.search(next) == null:
		return false
	var candidate := next.trim_prefix("desktop-v").split(".")
	var installed := desktop_version.split(".")
	var upgrade := false
	for i in range(3):
		if int(candidate[i]) != int(installed[i]):
			upgrade = int(candidate[i]) > int(installed[i])
			break
	if not upgrade:
		return false
	var path := ProjectSettings.globalize_path("user://versions/"+next+"/"+STUDIO_EXE)
	if FileAccess.file_exists(path) and OS.create_process(path,OS.get_cmdline_user_args(),false) >= 0:
		get_tree().quit()
		return true
	return false

func _check_updates() -> void:
	if OS.get_name() == "Windows" and FileAccess.file_exists(_baker()):
		OS.create_process(_baker(),PackedStringArray(["--update",desktop_version,OS.get_user_data_dir()]),false)
