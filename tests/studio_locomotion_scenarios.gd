extends SceneTree
## Exercises Studio's live population on measured synthetic floors and openings.
## Use --baseline to measure an older controller without enforcing current targets.

const Population = preload("res://site_population.gd")
const SiteMotion = preload("res://site_motion.gd")
const TowerSwing = preload("res://tower_swing.gd")
const TICK := 1.0 / 60.0
const OBSERVER := Vector3(2.5, 5.8, 7.3)
const SEED := 609
const MARKERS := [Color("#3c7978"), Color("#a35c65")]

var failures: Array[String] = []
var frames_directory := ""
var frame_index := 0
var baseline := false
var results: Array[Dictionary] = []


func _initialize() -> void:
	call_deferred("run")


func run() -> void:
	var args := OS.get_cmdline_user_args()
	baseline = args.has("--baseline")
	frames_directory = _value(args,"--frames")
	if not frames_directory.is_empty():
		DirAccess.make_dir_recursive_absolute(frames_directory)
		_setup_capture()
	var selected := _value(args,"--scenario")
	for scenario: Dictionary in _scenarios():
		if selected.is_empty() or selected == scenario.id:
			await _run_scenario(scenario)
	var output := _value(args,"--output")
	if not output.is_empty():
		var file := FileAccess.open(output,FileAccess.WRITE)
		if file == null:
			push_error("Could not write scenario results to " + output)
			quit(1)
			return
		file.store_string(JSON.stringify({
			"godot":Engine.get_version_info().string,"seed":SEED,"simulation_hz":60,
			"baseline":baseline,"scenarios":results
		},"  "))
	if results.is_empty():
		failures.append("Unknown scenario " + selected)
	if not failures.is_empty() and not baseline:
		for failure in failures:
			push_error(failure)
	quit(1 if not failures.is_empty() and not baseline else 0)


func _value(args: PackedStringArray, flag: String) -> String:
	var index := args.find(flag)
	return args[index+1] if index >= 0 and index+1 < args.size() else ""


func _actor(path: Array, kind := "walk", speed := 1.15, aid := "") -> Dictionary:
	var entry := {"kind":kind,"style":0,"speed":speed,"loop":false,"path":path,"outdoors":true}
	if not aid.is_empty():
		entry.appearance = {"aid":aid}
	return entry


func _scenarios() -> Array[Dictionary]:
	var left := [[-3.55,0,0],[3.55,0,0]]
	var right := [[3.55,0,0],[-3.55,0,0]]
	return [
		{"id":"reversal","title":"Straight walk, stop and 180° reversal","seconds":12.5,
			"people":[_actor([[-3.0,0,0],[2.55,0,0]])]},
		{"id":"wide_return","title":"180° return on an open stage","seconds":15.5,
			"people":[_actor([[-3.0,0,0],[2.55,0,0]])]},
		{"id":"gentle_corner","title":"45° corner","seconds":7.5,
			"people":[_actor([[-3.35,0,0],[0.0,0,0],[2.4,0,2.4]])]},
		{"id":"right_angle","title":"90° corner","seconds":7.5,
			"people":[_actor([[-3.35,0,0],[0.0,0,0],[0.0,0,3.1]])]},
		{"id":"head_on","title":"Exactly opposed centre-lines","seconds":8.5,
			"people":[_actor(left),_actor(right)]},
		{"id":"crossing","title":"Perpendicular pedestrian crossing","seconds":8.5,
			"people":[_actor(left),_actor([[0.0,0,-3.55],[0.0,0,3.55]])]},
		{"id":"same_spawn","title":"Two visitors request the same graph spawn","seconds":6.0,
			"people":[_actor(left),_actor(left)],
			"navigation":{"nodes":[[-3.55,0,0,2,1],[3.55,0,0,2,1]],
				"links":[[0,1,1,400,[-3.55,0,0,3.55,0,0]]]}},
		{"id":"tight_portal","title":"1.16 m two-way opening and narrow approaches","seconds":15.0,
			"people":[_actor(left),_actor(right)],"portal":true,"approach_half_width":1.12},
		{"id":"staging_portal","title":"1.16 m opening with room to yield","seconds":15.0,
			"people":[_actor(left),_actor(right)],"portal":true,"approach_half_width":2.15},
		{"id":"blocked_resume","title":"Stop at a shut barrier, then resume","seconds":8.0,
			"people":[_actor([[-2.1,0,0],[4.7,0,0]])],"barrier":true,"open_time":4.5},
		{"id":"cycle_crossing","title":"Bicycle and pedestrian crossing","seconds":8.5,
			"people":[_actor(left,"cycle",1.72),_actor([[0.0,0,-2.35],[0.0,0,3.55]])]},
		{"id":"mobility","title":"Cane and wheelchair on separate routes","seconds":6.0,
			"people":[_actor([[-3.0,0,-.8],[3.9,0,-.8]],"walk",1.05,"cane"),
				_actor([[-3.2,0,.8],[3.9,0,.8]],"chair",1.17)]},
		{"id":"edge","title":"Unreachable path beyond a drop","seconds":7.0,
			"people":[_actor([[-2.6,0,0],[4.7,0,0]])],"edge":1.35},
		{"id":"stacked","title":"Coincident routes on separate floors","seconds":6.0,
			"people":[_actor(left),_actor([[3.55,3.0,0],[-3.55,3.0,0]])],"upper_floor":3.0}
	]


func _run_scenario(scenario: Dictionary) -> void:
	var stage := Node3D.new()
	root.add_child(stage)
	var barrier := _build_fixture(stage,scenario)
	var crowd := Population.new()
	crowd.human_limit = scenario.people.size()
	crowd.configure(stage,scenario.people,[],SiteMotion.new(),TowerSwing.new(),false,false,
		{"seed":SEED,"life":{"navigation":scenario.get("navigation",{})}})
	for actor: Dictionary in crowd.actors:
		actor.tight_return = scenario.id != "wide_return"
	# Equal desired speeds remove a hidden source of priority in symmetry fixtures.
	if scenario.id in ["head_on","crossing","tight_portal","staging_portal"]:
		for actor: Dictionary in crowd.actors:
			actor.speed = 1.15
	var markers: Array[Node3D] = []
	var caption: Label
	if not frames_directory.is_empty():
		caption = _caption(stage)
		for id in crowd.actors.size():
			markers.append(_new_marker(stage,id,_profile(crowd.actors[id])))
	await physics_frame
	await physics_frame
	var measurements := _new_measurements(crowd.actors.size())
	var previous: Array = []
	var times: Array[float] = []
	var ticks := roundi(scenario.seconds/TICK)
	for i in ticks:
		var seconds := i*TICK
		if is_instance_valid(barrier) and is_equal_approx(seconds,float(scenario.open_time)):
			stage.remove_child(barrier)
			barrier.queue_free()
			await physics_frame
			await physics_frame
		var start := Time.get_ticks_usec()
		crowd.advance(TICK,OBSERVER,true,false)
		if i > 20:
			times.append(float(Time.get_ticks_usec()-start)/1000.0)
		previous = _sample(crowd.actors,previous,measurements,scenario,seconds)
		if not frames_directory.is_empty() and i%5 == 0:
			if crowd.has_method("render_interpolated"):
				crowd.call("render_interpolated",1.0,OBSERVER)
			var names := PackedStringArray()
			for id in markers.size():
				var actor: Dictionary = crowd.actors[id]
				var position: Vector3 = actor.get("last_position",Vector3.INF)
				markers[id].visible = position.is_finite()
				if position.is_finite():
					markers[id].position = position+Vector3.UP*.045
					markers[id].rotation.y = -float(actor.heading)
				names.append("%s   %.2f m/s   %s" % [actor.kind,float(previous[id].speed),actor.get("locomotion","legacy")])
			caption.text = "%s\n%s\n%s  ·  %.2f s" % [
				scenario.title,"     |     ".join(names),"Before" if baseline else "After",seconds]
			await RenderingServer.frame_post_draw
			root.get_texture().get_image().save_jpg(frames_directory.path_join("frame-%05d.jpg" % frame_index),.92)
			frame_index += 1
	measurements.id = scenario.id
	measurements.p50_tick_ms = _percentile(times,.50)
	measurements.p95_tick_ms = _percentile(times,.95)
	measurements.minimum_clearance_m = null if is_inf(measurements.minimum_clearance_m) else snappedf(measurements.minimum_clearance_m,.0001)
	measurements.minimum_footprint_gap_m = null if is_inf(measurements.minimum_footprint_gap_m) \
		else snappedf(measurements.minimum_footprint_gap_m,.0001)
	measurements.checks = _checks(scenario,measurements)
	for check: String in measurements.checks:
		if not measurements.checks[check]:
			failures.append(scenario.id + "  " + check)
	results.append(measurements)
	print(JSON.stringify(measurements))
	stage.queue_free()
	await process_frame


func _new_measurements(count: int) -> Dictionary:
	var people: Array[Dictionary] = []
	for i in count:
		people.append({
			"distance_m":0.0,"stride_m":0.0,"max_speed_mps":0.0,"max_yaw_deg_per_s":0.0,
			"fast_sideways_seconds":0.0,"settled_turn_seconds":0.0,"opposing_travel_m":0.0,
			"max_x":-1000.0,"min_x":1000.0,"max_z":-1000.0,"min_z":1000.0,
			"invalid_vertical_ticks":0,"pre_open_max_x":-1000.0,
			"pre_open_settled_seconds":0.0,"pre_open_idle_weight":1.0,
			"cast":"","uses_captured_walk":false
		})
	return {"people":people,"minimum_clearance_m":INF,"minimum_footprint_gap_m":INF,
		"overlap_seconds_below_0_45m":0.0,"first_shared_tick_footprint_gap_m":null}


func _sample(actors: Array, previous: Array, m: Dictionary, scenario: Dictionary, seconds: float) -> Array:
	var next: Array = []
	for id in actors.size():
		var actor: Dictionary = actors[id]
		var data: Dictionary = m.people[id]
		var position: Vector3 = actor.get("last_position",Vector3.INF)
		var heading := float(actor.get("heading",0.0))
		var stride := float(actor.get("stride_distance",0.0))
		var old: Dictionary = previous[id] if id < previous.size() else {}
		var last: Vector3 = old.get("position",Vector3.INF)
		var delta := position-last if position.is_finite() and last.is_finite() else Vector3.ZERO
		var displacement := Vector2(delta.x,delta.z)
		var speed := displacement.length()/TICK
		next.append({"position":position,"heading":heading,"stride":stride,"speed":speed})
		if not position.is_finite():
			continue
		data.cast = actor.look.cast
		data.uses_captured_walk = actor.has("captured_walk")
		data.distance_m += displacement.length()
		data.stride_m += stride-float(old.get("stride",stride))
		data.max_speed_mps = maxf(data.max_speed_mps,speed)
		data.max_x = maxf(data.max_x,position.x)
		data.min_x = minf(data.min_x,position.x)
		data.max_z = maxf(data.max_z,position.z)
		data.min_z = minf(data.min_z,position.z)
		var floor_y := 3.0 if scenario.id == "stacked" and id == 1 else 0.0
		if absf(position.y-floor_y) > .09:
			data.invalid_vertical_ticks += 1
		if scenario.id == "blocked_resume" and seconds < scenario.open_time:
			data.pre_open_max_x = maxf(data.pre_open_max_x,position.x)
			if seconds > 2.0 and speed < .075:
				data.pre_open_settled_seconds += TICK
				data.pre_open_idle_weight = minf(data.pre_open_idle_weight,float(actor.get("capture_weight",1.0)))
		if old.is_empty() or is_nan(heading) or is_nan(float(old.heading)):
			continue
		var yaw := absf(angle_difference(float(old.heading),heading))
		data.max_yaw_deg_per_s = maxf(data.max_yaw_deg_per_s,rad_to_deg(yaw)/TICK)
		if speed < .10 and rad_to_deg(yaw) > .20:
			data.settled_turn_seconds += TICK
		if speed > .25 and absf(angle_difference(heading,displacement.angle())) > deg_to_rad(40.0):
			data.fast_sideways_seconds += TICK
		if delta.x < 0.0 and scenario.id in ["reversal","wide_return"]:
			data.opposing_travel_m -= delta.x
	if next.size() > 1:
		var a: Vector3 = next[0].position
		var b: Vector3 = next[1].position
		if a.is_finite() and b.is_finite() and absf(a.y-b.y) < .45:
			var clearance := Vector2(a.x-b.x,a.z-b.z).length()
			m.minimum_clearance_m = minf(m.minimum_clearance_m,clearance)
			var gap := _footprint_gap(a,b,actors[0],actors[1])
			m.minimum_footprint_gap_m = minf(m.minimum_footprint_gap_m,gap)
			if m.first_shared_tick_footprint_gap_m == null:
				m.first_shared_tick_footprint_gap_m = snappedf(gap,.0001)
			if clearance < .45:
				m.overlap_seconds_below_0_45m += TICK
	return next


func _profile(actor: Dictionary) -> Vector2:
	if actor.has("diagnostic_footprint"):
		return actor.diagnostic_footprint
	match actor.kind:
		"cycle": return Vector2(.30,.61)
		"chair": return Vector2(.37,.17)
	match actor.aid:
		"cane": return Vector2(.32,.025)
		"crutch": return Vector2(.37,.035)
	return Vector2(.25*clampf(actor.look.size.z,.78,1.12),0)


func _footprint_gap(a: Vector3, b: Vector3, first: Dictionary, second: Dictionary) -> float:
	var p := _profile(first)
	var q := _profile(second)
	var ax := Vector3(cos(first.heading),0,sin(first.heading))*p.y
	var bx := Vector3(cos(second.heading),0,sin(second.heading))*q.y
	a.y = 0.0
	b.y = 0.0
	var distance := a.distance_to(b)
	if p.y > 0 and q.y > 0:
		var closest := Geometry3D.get_closest_points_between_segments(a-ax,a+ax,b-bx,b+bx)
		distance = closest[0].distance_to(closest[1])
	elif p.y > 0:
		distance = b.distance_to(Geometry3D.get_closest_point_to_segment(b,a-ax,a+ax))
	elif q.y > 0:
		distance = a.distance_to(Geometry3D.get_closest_point_to_segment(a,b-bx,b+bx))
	return distance-p.x-q.x


func _checks(scenario: Dictionary, m: Dictionary) -> Dictionary:
	var a: Dictionary = m.people[0]
	var result := {"floor kept":m.people.all(func(p): return p.invalid_vertical_ticks == 0),
		"accepted stride tracking":absf(a.distance_m-a.stride_m) < .32}
	match scenario.id:
		"reversal":
			result["forward and return"] = a.max_x > 1.95 and a.opposing_travel_m > 1.6
			result["turn includes stopped motion"] = a.settled_turn_seconds >= .12
			result["no long sideways swivel"] = a.fast_sideways_seconds <= .20
			result["validated walk loaded"] = a.uses_captured_walk
		"wide_return":
			result["forward and return"] = a.max_x > 1.95 and a.opposing_travel_m > 1.6
			result["used room for a curved return"] = a.max_z-a.min_z >= .45
			result["no long sideways swivel"] = a.fast_sideways_seconds <= .30
		"gentle_corner","right_angle":
			result["travelled through both legs"] = a.max_z > 1.55 and a.max_x > -.70
			result["no long sideways swivel"] = a.fast_sideways_seconds <= .30
		"head_on","tight_portal","staging_portal":
			var b: Dictionary = m.people[1]
			result["both directions progress"] = a.max_x > .98 and b.min_x < -.98
			result["footprints kept separate"] = m.minimum_footprint_gap_m >= -.012
		"crossing","cycle_crossing":
			result["both directions progress"] = a.max_x > 1.1 and m.people[1].max_z > 1.1
			result["footprints kept separate"] = m.minimum_footprint_gap_m >= -.012
		"same_spawn":
			result["overlapping spawn avoided"] = m.first_shared_tick_footprint_gap_m != null and \
				m.first_shared_tick_footprint_gap_m >= -.012 and m.minimum_footprint_gap_m >= -.012
			result["both actors progressed"] = a.distance_m > 2.0 and m.people[1].distance_m > 2.0
		"blocked_resume":
			result["fully yielded before reopening"] = a.pre_open_max_x < -.13 and \
				a.pre_open_settled_seconds > .60 and a.pre_open_idle_weight < .12
			result["resumed after reopening"] = a.max_x > .75
		"mobility":
			result["aid kept separate from ordinary capture"] = m.people.all(func(p):
				return not p.uses_captured_walk and p.distance_m > 3.0)
		"edge":
			result["unsupported floor rejected"] = a.max_x <= scenario.edge+.02 and a.max_x > .75
		"stacked":
			result["different levels do not meet"] = m.minimum_clearance_m == null and \
				a.max_x > .6 and m.people[1].min_x < -.60
	return result


func _percentile(values: Array[float], percentile: float) -> float:
	if values.is_empty():
		return 0.0
	values.sort()
	return snappedf(values[clampi(ceili(values.size()*percentile)-1,0,values.size()-1)],.0001)


func _build_fixture(stage: Node3D, scenario: Dictionary) -> StaticBody3D:
	var edge := float(scenario.get("edge",7.5))
	_box(stage,Vector3((edge-7.5)/2.0,-.10,0),Vector3(edge+7.5,.20,11),Color("#dfdfd1"),true)
	if scenario.has("upper_floor"):
		_box(stage,Vector3(0,float(scenario.upper_floor)-.10,0),Vector3(15,.20,3),Color("#c8d8d5"),true)
	if not frames_directory.is_empty():
		for x in range(-7,ceili(edge)):
			for k in range(-4,5):
				_box(stage,Vector3(x,.004,k),Vector3(.058,.008,.058),Color("#a5ad9d"))
	if scenario.get("portal",false):
		var width := float(scenario.approach_half_width)
		for side in [-1.0,1.0]:
			_box(stage,Vector3(0,.64,side*(width+.58)*.5),
				Vector3(.35,1.28,width-.58),Color("#7e8c7e"),true)
			_box(stage,Vector3(0,.4,side*(width+.10)),
				Vector3(13,.8,.20),Color("#a8b2a2"),true)
	if scenario.get("barrier",false):
		for side in [-1.0,1.0]:
			_box(stage,Vector3(0,.4,side*.88),Vector3(13,.8,.20),Color("#a8b2a2"),true)
		return _box(stage,Vector3(0,.68,0),Vector3(.30,1.36,1.6),Color("#b7705f"),true)
	return null


func _box(stage: Node3D, position: Vector3, size: Vector3, color: Color, collision := false) -> StaticBody3D:
	if collision:
		var body := StaticBody3D.new()
		var collider := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = size
		collider.shape = box
		body.add_child(collider)
		if not frames_directory.is_empty():
			body.add_child(_box_mesh(size,color))
		stage.add_child(body)
		body.position = position
		return body
	if not frames_directory.is_empty():
		var painted := _box_mesh(size,color)
		stage.add_child(painted)
		painted.position = position
	return null


func _box_mesh(size: Vector3, color: Color) -> MeshInstance3D:
	var painted := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	painted.mesh = mesh
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	painted.material_override = material
	return painted


func _setup_capture() -> void:
	root.size = Vector2i(640,400)
	root.use_taa = false
	Engine.max_fps = 0
	var world := WorldEnvironment.new()
	world.environment = Environment.new()
	world.environment.background_mode = Environment.BG_COLOR
	world.environment.background_color = Color("#edf0e5")
	world.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.environment.ambient_light_color = Color("#fff5dd")
	world.environment.ambient_light_energy = .7
	root.add_child(world)
	var light := DirectionalLight3D.new()
	light.rotation_degrees = Vector3(-55,-35,0)
	light.light_energy = .85
	light.shadow_enabled = true
	root.add_child(light)
	var camera := Camera3D.new()
	root.add_child(camera)
	camera.position = OBSERVER
	camera.look_at(Vector3(0,.55,0))
	camera.set_orthogonal(8.65,.05,50.0)
	camera.current = true
	RenderingServer.global_shader_parameter_set("visitor_opacity",1.0)
	RenderingServer.global_shader_parameter_set("visitor_blur_intensity",0.0)


func _caption(stage: Node3D) -> Label:
	var layer := CanvasLayer.new()
	stage.add_child(layer)
	var background := ColorRect.new()
	background.color = Color("#253a38")
	background.size = Vector2(640,81)
	layer.add_child(background)
	var caption := Label.new()
	caption.position = Vector2(15,5)
	caption.add_theme_color_override("font_color",Color("#f4efdc"))
	layer.add_child(caption)
	return caption


func _new_marker(stage: Node3D, id: int, footprint: Vector2) -> Node3D:
	var marker := Node3D.new()
	var outline := MeshInstance3D.new()
	var mesh := ImmediateMesh.new()
	var material := StandardMaterial3D.new()
	material.albedo_color = MARKERS[id%MARKERS.size()]
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mesh.surface_begin(Mesh.PRIMITIVE_LINE_STRIP,material)
	for i in range(33):
		var angle := TAU*float(i%32)/32.0-PI/2.0
		var x := cos(angle)*footprint.x
		var z := sin(angle)*footprint.x
		mesh.surface_add_vertex(Vector3(x+(footprint.y if i<16 else -footprint.y),0,z))
	mesh.surface_add_vertex(Vector3(footprint.y,0,-footprint.x))
	mesh.surface_end()
	outline.mesh = mesh
	marker.add_child(outline)
	var number := Label3D.new()
	number.text = str(id+1)
	number.position.y = 1.98
	number.modulate = MARKERS[id%MARKERS.size()]
	number.outline_modulate = Color.WHITE
	number.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	number.font_size = 48
	number.pixel_size = .0036
	marker.add_child(number)
	stage.add_child(marker)
	return marker
