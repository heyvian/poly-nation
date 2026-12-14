extends RefCounted

const Figures := preload("res://visitor_figures.gd")
const SiteMotion := preload("res://site_motion.gd")

# These scenes are played through the same fitted native meshes and clocks.
const EXCHANGE_SECONDS := 150.0 * 60.0
const TIMELAPSE_SECONDS := 24.0
const GANTRY_RIDE_SECONDS := 10.0
const EXCHANGE_LOOP_SECONDS := 3.0*TIMELAPSE_SECONDS+2.0*GANTRY_RIDE_SECONDS
const TIMELAPSE_HZ := 8.0
const TIMELAPSE_SWING_CYCLE := 240.0
const DUSK_SECONDS := 19.0
const EXCHANGE_CAMERA_DISTANCE := 150.0
const SWING_CAMERA_LOOP := 20.1

var deck: CanvasLayer
var primary: Dictionary = {}
var alternate: Dictionary = {}
var exchange_previews: Dictionary = {}
var visible_scene: Dictionary = {}
var saved: Dictionary = {}
var look: Dictionary = {}
var alternate_failed := false
var comparison_winter: Dictionary = {}
var exchange_failures: Dictionary = {}
var elapsed := 0.0
var exchange_local_time := 0.0
var sample_index := -1
var cycle: Dictionary = {}
var exchange_turn := -1
var exchange_weather := "clear"
var exchange_minute := 540.0
var view_bounds := []
var previous_bounds := []
var dock_focus := []
var dock_passages: Array[Vector2] = []
var load_ids := PackedStringArray()
var swing_start := 0.0
var swing_turn_seconds := 0.0
var swing_head := Vector2.ZERO
var swing_focus_log := NAN
var swing_lens := CameraAttributesPractical.new()

func open(presentation: CanvasLayer, context: Dictionary) -> void:
	deck = presentation
	primary = context
	visible_scene = context
	saved = _snapshot(context)

func close() -> void:
	if primary.is_empty():
		return
	deck.season_split.stop()
	comparison_winter = {}
	visible_scene.population.public_activities.focus_cattail(null)
	visible_scene.population.public_activities.focus_lobby(null)
	primary.population.public_activities.focus_cattail(null)
	visible_scene.population.public_activities.focus_winter_court(null)
	visible_scene.population.public_activities.compare_courts([])
	primary.population.public_activities.focus_winter_court(null)
	visible_scene.modules.stop()
	if visible_scene != primary:
		visible_scene.model.hide()
	_restore_primary()
	saved.clear()
	primary = {}
	visible_scene = {}
	look = {}

func set_alternate(context: Dictionary, failed := false) -> void:
	alternate = context
	alternate_failed = failed

func needs_alternate() -> bool:
	return look.get("kind") != "gantry" and (look.get("season_compare",false)
		or look.get("season",primary.get("season")) != primary.get("season"))

func exchange_season_to_prepare() -> String:
	if look.get("kind") == "gantry":
		var seasons := [look.season]
		if not look.get("slide_overrides",{}).has("season"):
			seasons.append("winter" if look.season == "summer" else "summer")
		for season in seasons:
			if not exchange_previews.has(season) and not exchange_failures.has(season):
				return season
	return ""

func select(conditions: Dictionary) -> bool:
	if primary.is_empty():
		return false
	deck.season_split.stop()
	comparison_winter = {}
	look = conditions.duplicate()
	var previous: Dictionary = visible_scene
	previous.population.public_activities.focus_cattail(null)
	previous.population.public_activities.focus_lobby(null)
	previous.population.public_activities.focus_winter_court(null)
	previous.population.public_activities.compare_courts([])
	previous.modules.stop()
	var requested := str(look.get("season",primary.season))
	var compare: bool = look.get("season_compare",false)
	if compare:
		requested = "summer"
	var available: bool = requested == primary.season or not alternate.is_empty() and requested == alternate.season
	visible_scene = alternate if available and requested != primary.season else primary
	var exchange_view: bool = look.get("kind") == "gantry"
	if exchange_view and not exchange_previews.is_empty():
		visible_scene = exchange_previews.get(requested,exchange_previews.values()[0])
		available = true
	previous.model.visible = false
	visible_scene.model.visible = true
	if previous == primary:
		_restore_primary()
	elapsed = 0.0
	exchange_local_time = 0.0
	sample_index = -1
	cycle = {}
	exchange_turn = -1
	view_bounds = []
	previous_bounds = []
	dock_focus = []
	dock_passages.clear()
	swing_start = 0.0
	swing_turn_seconds = 0.0
	deck.reset_playback_camera()
	# Both architectural diagrams can use the fitted project in either season.
	if look.get("module_colours",false):
		visible_scene.modules.start(false,visible_scene.motion.parts)
		deck.set_programme_legend(visible_scene.modules.legend)
	elif look.get("kind") == "framework":
		visible_scene.modules.start(true,visible_scene.motion.parts)
		deck.set_playback_status("Schematic module removal · 60 m travel",not visible_scene.modules.moving.is_empty())
		return previous != visible_scene
	elif look.get("kind") == "dock_study":
		if visible_scene.modules.start_study():
			deck.set_playback_status("Illustrative dock layouts · Option 01",true)
		else:
			deck.set_playback_status("No eligible docks in this project")
		return previous != visible_scene
	if exchange_view and exchange_previews.is_empty():
		deck.set_playback_status("Module exchange unavailable in this project" if exchange_season_to_prepare().is_empty() else "Preparing the module timelapse…")
		return previous != visible_scene
	if not available:
		deck.set_playback_status("%s site unavailable" % requested.capitalize() if alternate_failed else "Preparing the %s site…" % requested)
		return previous != visible_scene
	if compare:
		if not alternate.is_empty():
			comparison_winter = alternate if visible_scene == primary else primary
			visible_scene.population.public_activities.compare_courts(
				comparison_winter.population.public_activities.winter_courts,comparison_winter.metadata)
			deck.season_split.start(visible_scene.model,comparison_winter.model)
			deck.set_playback_status("Matched time · Shared crowd and camera")
		else:
			deck.set_playback_status("Winter comparison unavailable" if alternate_failed else "Preparing the winter comparison…")
		return previous != visible_scene
	var ride = visible_scene.swing
	match str(look.get("kind","")):
		"swing":
			if not ride.data.is_empty():
				# Start within the sustained top-speed portion of the fitted cycle.
				swing_start = float(ride.data.duration)*0.42
				var interval: float = ride.data.interval
				var index := floori(swing_start/interval)
				if index+1 < ride.data.frames.size():
					var step := absf(float(ride.data.frames[index+1][3])-float(ride.data.frames[index][3]))
					var turn := TAU*interval/maxf(.0001,step)
					if swing_start+turn < ride.brace_start.y:
						swing_turn_seconds = turn
				deck.seated = true
				deck.dynamic_camera = true
				deck.head = Vector2(deg_to_rad(-83.0),0.0)
				# Use the single-sample depth buffer for the native focus pulls.
				deck.viewport.msaa_3d = Viewport.MSAA_DISABLED
				deck.viewport.use_taa = false
				deck.viewport.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA
				swing_lens.exposure_multiplier = 1.23
				swing_lens.dof_blur_near_enabled = true
				swing_lens.dof_blur_far_enabled = true
				swing_focus_log = NAN
				deck.camera.attributes = swing_lens
				deck.set_playback_status("Drag to look around · A / D to turn",true)
		"gantry":
			_start_exchange(0)
			deck.dynamic_camera = true
			deck.viewport.use_taa = true
			deck.viewport.msaa_3d = Viewport.MSAA_DISABLED
		"dusk":
			deck.set_playback_status("Day into night",true)
		_:
			deck.set_playback_status(_condition_label(),look.get("firehall_response",false) and visible_scene.motion.has_firehall_response)
	return previous != visible_scene

func _condition_label() -> String:
	if look.is_empty():
		return ""
	var conditions: Array[String] = []
	if look.has("season"):
		conditions.append(str(visible_scene.season).capitalize())
	if look.has("minute") and _conditions_ready():
		conditions.append(format_minutes(float(look.minute)))
	if look.has("weather") and _conditions_ready():
		conditions.append({"precipitation": "Snow" if visible_scene.season == "winter" else "Rain",
			"clear":"Clear sky", "windy":"Windy", "partly":"Partly cloudy"}.get(look.weather,"Overcast"))
	return " · ".join(conditions)

func _conditions_ready() -> bool:
	return not cycle.is_empty() or not comparison_winter.is_empty() \
		or look.get("season",visible_scene.get("season")) == visible_scene.get("season")

func sunlight() -> Dictionary:
	if not _conditions_ready() or not look.has("minute"):
		return {}
	var winter: bool = visible_scene.season == "winter"
	var minute := float(look.minute)
	var weather: String = look.weather
	if not cycle.is_empty():
		var overrides: Dictionary = look.get("slide_overrides",{})
		minute = float(overrides.get("minute",exchange_minute+EXCHANGE_SECONDS/60.0*_exchange_progress()))
		weather = str(overrides.get("weather",exchange_weather))
	elif look.get("kind") == "dusk":
		minute = lerpf(minute,float(look.end),minf(elapsed/DUSK_SECONDS,1.0))
	return {"date":"2026-12-21" if winter else "2026-07-21", "minute":minute,"weather":weather}

func render_population(fraction: float) -> void:
	if visible_scene.is_empty() or look.get("kind") == "dock_study" or not cycle.is_empty():
		return
	visible_scene.population.render_interpolated(fraction,deck.camera.position)
	if deck.seated:
		var offset := fraction/Engine.physics_ticks_per_second if not deck.flying else 0.0
		visible_scene.population.figures.set_seatmate_pose(_swing_seatmate_pose(elapsed+offset))

func step(delta: float, rides: bool, people: bool, wildlife: bool, base_time: float) -> Dictionary:
	if visible_scene.is_empty():
		return {"time":base_time}
	if not deck.flying or (look.get("kind") not in ["swing","gantry"] and not look.get("firehall_response",false)):
		elapsed += delta
	var previous := visible_scene
	if not cycle.is_empty():
		var long_leg := TIMELAPSE_SECONDS+GANTRY_RIDE_SECONDS
		var local := fposmod(elapsed,EXCHANGE_LOOP_SECONDS)
		var leg := mini(2,int(local/long_leg))
		var turn := floori(elapsed/EXCHANGE_LOOP_SECONDS)*3+leg
		exchange_local_time = local-leg*long_leg
		if exchange_turn != turn:
			_start_exchange(turn)
	var scene := visible_scene
	var ride = scene.swing
	var motion = scene.motion
	scene.population.player_position = Vector3.INF
	var refresh_sun := false
	var shader_time := base_time+elapsed
	if not cycle.is_empty():
		var on_ride := exchange_local_time >= TIMELAPSE_SECONDS and cycle.has("ride_after") and scene.has("gantry_seat")
		var sample := floori(elapsed*TIMELAPSE_HZ)
		shader_time = base_time+float(exchange_turn)*EXCHANGE_SECONDS+_exchange_progress()*EXCHANGE_SECONDS
		if sample != sample_index:
			sample_index = sample
			var progress := _exchange_progress()
			motion.exchange.clock = lerpf(cycle.start,cycle.end,progress)
			if on_ride:
				var ride_progress := (exchange_local_time-TIMELAPSE_SECONDS)/GANTRY_RIDE_SECONDS
				motion.exchange.clock = lerpf(cycle.ride_after.x,cycle.ride_after.y,ride_progress)
			if rides:
				motion.clock = shader_time
				if not ride.data.is_empty():
					_sample_swing(ride,_timelapse_swing_clock(shader_time,float(ride.data.duration)),false)
			motion.advance(0.0)
			if on_ride:
				deck.mark_exchange([])
			else:
				_mark_loads(motion)
			scene.population.advance(0.0,deck.camera.position,people,wildlife,shader_time)
			var status := "Sampled time · %s · %s · %d / 150 min · %s" % [str(scene.season).capitalize(),format_minutes(sunlight().minute),
				roundi(progress*EXCHANGE_SECONDS/60.0),str(motion.exchange.phase.get("action","Module exchange"))]
			deck.set_playback_status("Gantry ride · %s" % str(scene.season).capitalize() if on_ride else status,true)
			refresh_sun = true
		if on_ride:
			var ride_progress := (exchange_local_time-TIMELAPSE_SECONDS)/GANTRY_RIDE_SECONDS
			motion.exchange.clock = lerpf(cycle.ride_after.x,cycle.ride_after.y,ride_progress)
			motion.sample_exchange(0.0,Vector3.INF)
		if not deck.editing_view and not deck.flying and not look.get("saved_camera",false):
			if on_ride:
				_frame_gantry_ride(motion,scene.gantry_seat)
			else:
				_frame_exchange()
	elif look.get("kind") == "dock_study":
		if scene.modules.study.step(elapsed):
			deck.set_playback_status("Illustrative dock layouts · Option %02d" % (scene.modules.study.option+1),true)
	else:
		if deck.seated:
			var ride_time := fposmod(elapsed,swing_turn_seconds) if swing_turn_seconds > 0.0 else elapsed
			_sample_swing(ride,swing_start+ride_time,true)
			if swing_turn_seconds > 0.0:
				ride.companion_wind = .94+.16*sin(elapsed*6.9)+.08*sin(elapsed*11.8)
			if not deck.editing_view and not deck.flying:
				_frame_swing(ride,delta)
		elif rides:
			ride.advance(delta,Vector3.INF,true)
		var response: bool = look.get("firehall_response",false) and motion.has_firehall_response
		if rides or response:
			motion.advance(delta if rides else 0.0,Vector3.INF,not scene.modules.active and comparison_winter.is_empty(),elapsed if response else -1.0)
		if not comparison_winter.is_empty():
			var winter_motion = comparison_winter.motion
			winter_motion.clock = motion.clock
			winter_motion.advance(0.0,Vector3.INF,false)
			if not ride.data.is_empty():
				_sample_swing(comparison_winter.swing,ride.clock+ride.completed_cycles*float(ride.data.duration),false)
		scene.modules.step(elapsed)
		var activities = scene.population.public_activities
		activities.presentation_time = elapsed
		if not deck.flying:
			activities.focus_cattail(deck.camera if look.get("cattail_pair",false) else null)
			if look.get("winter_court",false) or not comparison_winter.is_empty():
				activities.focus_winter_court(deck.camera)
			if look.get("lobby_encounters",false):
				activities.focus_lobby(deck.camera)
		var seatmate := _swing_seatmate_pose(elapsed) if deck.seated else Vector3.INF
		scene.population.advance(delta,deck.camera.position,people,wildlife,-1.0,deck.seated,seatmate)
		if look.get("kind") == "dusk":
			var sample := mini(floori(elapsed*8),roundi(DUSK_SECONDS*8))
			if sample != sample_index:
				sample_index = sample
				deck.set_playback_status("%s · Day into night" % format_minutes(sunlight().minute),true)
				refresh_sun = true
	return {"time":shader_time,"sun":refresh_sun,"scene_changed":scene != previous}

func _sample_swing(ride, seconds: float, occupied: bool) -> void:
	if ride.data.is_empty():
		return
	var duration := float(ride.data.duration)
	ride.clock = fposmod(seconds,duration)
	ride.completed_cycles = floori(seconds/duration)
	ride.seat = 0 if occupied else -1
	ride._animate()

static func _timelapse_swing_clock(seconds: float, ride_duration: float) -> float:
	# A longer public loading turnaround leaves the fitted ascent, spin and
	# descent at their existing rates. Use this clock only for freight playback.
	var cycle_length := maxf(TIMELAPSE_SWING_CYCLE,ride_duration)
	var loading := (cycle_length-ride_duration)*.70
	return floorf(seconds/cycle_length)*ride_duration+clampf(fposmod(seconds,cycle_length)-loading,0.0,ride_duration-.001)

func _frame_swing(ride, delta: float) -> void:
	var eye: Vector3 = ride.eye()
	var up: Vector3 = ride.view_up()
	var heading: float = ride.view_heading()
	var along := Vector3(cos(heading),0,sin(heading))
	var right := along.cross(up).normalized()
	var glance := _swing_glance(elapsed)
	var lean := 0.0 if deck.manual_look else glance.y+glance.w
	eye += along*(.041*lean+.006*sin(elapsed*3.86))+right*(.026*lean+.005*sin(elapsed*5.28))
	eye += up*(.026*lean+.008*sin(elapsed*4.55))
	var companion_face := _swing_face(ride,0,eye-right)
	var friend_face := _swing_face(ride,1,eye+along*10.0)
	var companion := _swing_angles(companion_face-eye,along,up,right)
	var friend := _swing_angles(friend_face-eye,along,up,right)
	var fov := clampf(72.0*maxf(1.0,.75/maxf(.25,float(deck.viewport.size.x)/maxf(1.0,deck.viewport.size.y))),72,105)
	var tangent := tan(deg_to_rad(fov*.5))
	var lens := Vector2(tangent*float(deck.viewport.size.x)/maxf(1.0,deck.viewport.size.y),tangent)
	var site_left := _swing_edge_angle(companion,lens,Vector2(-.86,.64))
	var site_right := _swing_edge_angle(friend,lens,Vector2(.73,.83))
	var rack := _swing_glance(maxf(0.0,elapsed-.26))
	var site_weight := rack.y+rack.w
	if deck.manual_look:
		swing_head = swing_head.lerp(deck.head,1.0-exp(-13.0*delta))
		var near := 1.0-smoothstep(.15,.42,swing_head.distance_to(companion))
		var ahead := 1.0-smoothstep(.12,.32,swing_head.distance_to(friend))
		rack = Vector4(near,0.0,ahead,1.0-maxf(near,ahead))
		site_weight = rack.w
	else:
		var opening := deg_to_rad(13.0)*(1.0-_head_ease(0.0,.90,elapsed))
		swing_head = (companion+Vector2(opening,0.0))*glance.x+site_left*glance.y+friend*glance.z+site_right*glance.w
		deck.head = swing_head
	# A quiet head bob and a little roll during turns, independent of frame rate.
	var stillness := lerpf(1.0,.64,glance.x)
	var yaw_bob := .0027*sin(elapsed*3.7+.6)+.0015*sin(elapsed*7.1)
	var pitch_bob := .0029*sin(elapsed*4.55)+.0013*sin(elapsed*8.3+.21)
	var roll := .0037*sin(elapsed*3.15)+.020*(glance.x*glance.y-glance.y*glance.z+glance.z*glance.w)
	var aim := along.rotated(up,-(swing_head.x+yaw_bob*stillness))
	aim = aim.rotated(aim.cross(up).normalized(),swing_head.y+pitch_bob*stillness)
	var view := Basis.looking_at(aim,up).rotated(aim,roll)
	deck.camera.fov = fov
	deck.camera.global_transform = Transform3D(view,eye)
	var surface_y: float = ride.pivot.y
	var ground_depth := clampf((eye.y-surface_y)/maxf(.13,-aim.y),45.0,560.0)
	var companion_depth := maxf(.35,(companion_face-eye).dot(aim))
	var friend_depth := maxf(2.0,(friend_face-eye).dot(aim))
	# Interpolate the focus in log distance so the rack moves smoothly at both ends.
	var target_focus_log := rack.dot(Vector4(log(companion_depth),log(ground_depth),log(friend_depth),log(ground_depth)))
	if is_nan(swing_focus_log):
		swing_focus_log = target_focus_log
	else:
		swing_focus_log = lerpf(swing_focus_log,target_focus_log,1.0-exp(-4.0*delta))
	var focus := exp(swing_focus_log)
	var near := focus*lerpf(.61,.78,site_weight)
	var far := focus*lerpf(1.32,1.58,site_weight)
	# Move the far blur beyond the scene on wide looks to avoid a visible toggle.
	far = exp(lerpf(log(far),log(maxf(deck.camera.far,far)),smoothstep(.45,1.0,site_weight)))
	var near_falloff := clampf(focus*.44,.15,16.0)
	var far_falloff := lerpf(maxf(1.3,focus*.56),maxf(75.0,focus),site_weight)
	swing_lens.dof_blur_near_distance = near
	swing_lens.dof_blur_near_transition = near_falloff
	swing_lens.dof_blur_far_distance = far
	swing_lens.dof_blur_far_transition = far_falloff
	swing_lens.dof_blur_amount = lerpf(.095,.082,site_weight)


static func _swing_edge_angle(face: Vector2, lens: Vector2, screen: Vector2) -> Vector2:
	# Solve camera yaw and pitch for a rider at a chosen point in view.
	var ray := Vector3(screen.x*lens.x,screen.y*lens.y,1.0).normalized()
	var pitch := asin(clampf(sin(face.y)/Vector2(ray.y,ray.z).length(),-1.0,1.0))-atan2(ray.y,ray.z)
	return Vector2(face.x-atan2(ray.x,ray.z*cos(pitch)-ray.y*sin(pitch)),pitch)

static func _swing_glance(elapsed: float) -> Vector4:
	var phase := fposmod(elapsed,SWING_CAMERA_LOOP)
	var ground_left := _head_ease(3.12,4.84,phase)
	var ahead := _head_ease(6.96,8.84,phase)
	var ground_right := _head_ease(11.28,13.18,phase)
	var back := _head_ease(15.58,18.14,phase)
	return Vector4(1.0-ground_left+back,ground_left-ahead,ahead-ground_right,ground_right-back)

static func _swing_seatmate_pose(elapsed: float) -> Vector3:
	var phase := fposmod(elapsed,SWING_CAMERA_LOOP)
	var down := lerpf(4.58,5.43,_head_ease(4.72,17.16,phase))
	# Play neighboring samples through each head turn so the face keeps its volume.
	if elapsed < 1.42:
		return Vector3(lerpf(.80,1.17,_head_ease(.19,1.42,elapsed)),0.0,0.0)
	if phase < 2.02:
		var smile := 1.0-_head_ease(.42,1.70,phase) if elapsed >= SWING_CAMERA_LOOP else 0.0
		return Vector3(lerpf(1.17,1.34,smile),0.0,0.0)
	if phase < 3.63:
		return Vector3(lerpf(1.17,2.32,_head_ease(2.02,3.63,phase)),0.0,0.0)
	if phase < 4.60:
		return Vector3(lerpf(2.32,2.53,_head_ease(3.63,4.60,phase)),0.0,0.0)
	if phase < 6.29:
		return Vector3(2.53,down,_head_ease(4.60,6.29,phase))
	if phase < 17.08:
		return Vector3(down,.80,_head_ease(16.25,17.08,phase))
	return Vector3(lerpf(.80,1.34,_head_ease(17.08,18.84,phase)),0.0,0.0)


static func _head_ease(start: float, end: float, time: float) -> float:
	var t := clampf(inverse_lerp(start,end,time),0.0,1.0)
	return t*t*t*(t*(t*6.0-15.0)+10.0)

static func _swing_angles(direction: Vector3, along: Vector3, up: Vector3, right: Vector3) -> Vector2:
	var aim := direction.normalized()
	return Vector2(atan2(aim.dot(right),aim.dot(along)),asin(clampf(aim.dot(up),-1.0,1.0)))

func _swing_face(ride, index: int, fallback: Vector3) -> Vector3:
	var companions: Array = visible_scene.population.companions
	if companions.size() <= index or ride.companion_frames.size() <= index:
		return fallback
	var frame: Transform3D = ride.companion_frames[index]*companions[index].rest
	return frame*Vector3(.045,.775,0.0)

func add_exchange_preview(context: Dictionary) -> bool:
	var data: Dictionary = context.motion.exchange.data
	var phases: Array = data.get("phases",[])
	var windows: Array[Dictionary] = []
	for i in phases.size()-1:
		if not phases[i].get("unload",false):
			continue
		var bay := str(int(phases[i].bay))
		if not data.docks.has(bay):
			continue
		var last := i+1
		while last+1 < phases.size() and not phases[last+1].get("boarding",false):
			last += 1
		var start := float(phases[i+1].start)
		var end := float(phases[last].end)-.015
		if end > start:
			var azimuth := float(data.docks[bay].angle)+float(data.bearing)+deg_to_rad(72.0)
			var window := {"first":i+1,"last":last,"start":start,"end":end,"azimuth":azimuth,"bay":bay,
				"carrier":phases[i].get("carrier","barge")}
			for after in range(1,phases.size()):
				var phase: Dictionary = phases[(last+after)%phases.size()]
				if phase.get("ride",false) and phase.get("travel",false) or str(phase.action).begins_with("Ride lap"):
					window.ride_after = Vector2(float(phase.start)+.01,float(phase.end)-.01)
					break
			windows.append(window)
	if windows.is_empty():
		return false
	context.windows = windows
	for stop: Dictionary in context.metadata.get("life",{}).get("rides",[]):
		if stop.id == "gantry-0":
			context.gantry_seat = stop
			break
	exchange_previews[context.season] = context
	return true

func _start_exchange(turn: int) -> void:
	exchange_turn = turn
	# Two summer deliveries and one winter delivery make one seasonal lap.
	var slot := turn + (2 if look.season == "winter" else 0)
	var lap := floori(slot/3.0)
	var leg := slot % 3
	var fixed_season := str(look.get("slide_overrides",{}).get("season",""))
	var season := fixed_season if not fixed_season.is_empty() else ("winter" if leg == 2 else "summer")
	if not exchange_previews.has(season):
		season = visible_scene.season
	var scene: Dictionary = exchange_previews[season]
	if scene != visible_scene:
		visible_scene.model.hide()
		scene.model.show()
		visible_scene = scene
	var windows: Array = scene.windows
	var ordinal := lap if leg == 2 else lap*2+leg
	if not fixed_season.is_empty() or (leg == 2) != (season == "winter"):
		ordinal = turn
	cycle = windows[posmod(ordinal,windows.size())]
	var exchange = scene.motion.exchange
	previous_bounds = view_bounds
	view_bounds = _axonometric_bounds(exchange,cycle)
	if turn == 0:
		var dock: Dictionary = exchange.data.docks[cycle.bay]
		var axis := Vector3(cos(dock.angle),0.0,sin(dock.angle))
		var target: Vector3 = exchange.pivot+exchange.orientation*(axis*(float(dock.foot)+17.0)+Vector3.UP*(float(dock.y)+7.5))
		var azimuth := float(cycle.azimuth)+deg_to_rad(10.0)
		var eye := Vector3(cos(azimuth),.57,sin(azimuth)).normalized()
		dock_focus = [target,eye]
		for phase in exchange.data.phases.slice(cycle.first,cycle.last+1):
			if phase.get("docking",false) and phase.get("attached",false):
				dock_passages.append(Vector2(inverse_lerp(cycle.start,cycle.end,phase.start),
					inverse_lerp(cycle.start,cycle.end,phase.end)))
	exchange_minute = 615.0 if season == "winter" else 540.0+150.0*float(leg % 2)
	if season == "winter":
		exchange_weather = "precipitation" if lap % 2 == 0 else "clear"
	elif leg % 2 == 0:
		exchange_weather = "clear"
	else:
		exchange_weather = "partly" if lap % 2 == 0 else "precipitation"

func _exchange_progress() -> float:
	return minf(1.0,floorf(exchange_local_time*TIMELAPSE_HZ)/(TIMELAPSE_SECONDS*TIMELAPSE_HZ))

func _exchange_points(exchange, window: Dictionary) -> Array[Vector3]:
	var phases: Array = exchange.data.phases.slice(window.first,window.last+1)
	var points: Array[Vector3] = []
	load_ids.clear()
	for phase in phases:
		for part in phase.changed:
			var module := str(part).begins_with("Crane_Cycle_Module_")
			if part not in ["barge","blimp-hull"] and not module:
				continue
			if module and not part in load_ids:
				load_ids.append(part)
			for key in ["from","to"]:
				var p: Array = phase[key][part]
				if p[1] < -100.0:
					continue
				if window.carrier == "blimp" and Vector2(p[0],p[2]).length() > float(exchange.data.rig.tower)+24.0:
					continue
				var point: Vector3 = exchange.pivot+exchange.orientation*Vector3(p[0],p[1]+1.7,p[2])
				if part == "blimp-hull":
					var length: Vector3 = exchange.orientation*Vector3(cos(p[3]),0.0,sin(p[3]))*35.0
					points.append(point+length)
					points.append(point-length)
					points.append(point+Vector3.UP*8.0)
				else:
					points.append(point)
					if module:
						points.append(point+Vector3.UP*5.0)
	return points

func _axonometric_bounds(exchange, window: Dictionary) -> Array:
	var points := _exchange_points(exchange,window)
	var middle: Vector3 = exchange.pivot+Vector3.UP*14.0
	if points.is_empty():
		return [middle,Vector3(1,.82,1).normalized(),85.0,85.0]
	var azimuth: float = window.azimuth
	var eye := Vector3(cos(azimuth),.91,sin(azimuth)).normalized()
	var basis := Basis.looking_at(-eye)
	var low := Vector3(INF,INF,0)
	var high := Vector3(-INF,-INF,0)
	for p in points:
		var local := basis.inverse()*(p-middle)
		low = low.min(local)
		high = high.max(local)
	var centre := middle+basis*Vector3((low.x+high.x)*.5,(low.y+high.y)*.5,0)
	return [centre,eye,maxf(70.0,high.x-low.x+33.0),maxf(64.0,high.y-low.y+28.0)]

func _frame_exchange() -> void:
	var centre: Vector3 = view_bounds[0]
	var eye: Vector3 = view_bounds[1]
	var aspect := float(deck.viewport.size.x)/maxf(float(deck.viewport.size.y),1.0)
	var height := maxf(view_bounds[3],view_bounds[2]/maxf(.25,aspect))
	if not previous_bounds.is_empty():
		var blend := smoothstep(0.0,1.4,exchange_local_time)
		centre = previous_bounds[0].lerp(centre,blend)
		eye = previous_bounds[1].slerp(eye,blend)
		height = lerpf(maxf(previous_bounds[3],previous_bounds[2]/maxf(.25,aspect)),height,blend)
	if exchange_turn == 0 and not dock_passages.is_empty():
		var progress := _exchange_progress()
		var emphasis := 0.0
		for passage in dock_passages:
			emphasis = maxf(emphasis,smoothstep(passage.x-.12,passage.x-.025,progress)*
				(1.0-smoothstep(passage.y+.025,passage.y+.12,progress)))
		centre = centre.lerp(dock_focus[0],emphasis)
		eye = eye.slerp(dock_focus[1],emphasis)
		height = lerpf(height,maxf(32.0,49.0/maxf(.25,aspect)),emphasis)
	var camera_position := centre+eye*EXCHANGE_CAMERA_DISTANCE
	var orientation := Basis.looking_at(-eye)
	var dock_height: float = visible_scene.motion.exchange.pivot.y
	# Orthographic shadows use the whole camera depth. End the frustum below
	# the terrain at the top of the view, with room for the lower canal bed.
	var depth := (camera_position.y-dock_height+orientation.y.y*height*.5+25.0)/eye.y
	deck.camera.set_orthogonal(height,.10,minf(depth,deck.main_view.far))
	deck.camera.global_transform = Transform3D(orientation,camera_position)

func _frame_gantry_ride(motion, seat: Dictionary) -> void:
	var travel: Transform3D = motion.transform_for("gantry")
	var eye := travel*SiteMotion.point(seat.eye)
	var forward := travel.basis*SiteMotion.point(seat.forward)
	var inward: Vector3 = motion.exchange.pivot-eye
	inward.y = 0.0
	var progress := (exchange_local_time-TIMELAPSE_SECONDS)/GANTRY_RIDE_SECONDS
	var angle := .36+.37*sin(PI*progress)
	var aim := forward.normalized().slerp(inward.normalized(),angle)+Vector3.DOWN*.14
	deck.camera.set_perspective(78.0,.07,deck.main_view.far)
	deck.camera.global_transform = Transform3D(Basis.looking_at(aim.normalized()),eye)

func _mark_loads(motion) -> void:
	var exchange = motion.exchange
	var anchors: Array[Vector3] = []
	for id in load_ids:
		var rest: Array = exchange.data.refs[id]
		var local := Vector3(rest[0],float(rest[1])+3.6,rest[2])
		anchors.append(motion.transform_for(id)*(exchange.pivot+exchange.orientation*local))
	deck.mark_exchange(anchors)

static func format_minutes(minute: float) -> String:
	var clock := posmod(floori(minute),1440)
	return "%02d:%02d" % [floori(float(clock)/60.0),clock%60]

func _snapshot(context: Dictionary) -> Dictionary:
	var ride = context.swing
	var motion = context.motion
	var crowd = context.population
	return {"clock":motion.clock,"exchange":motion.exchange.clock,"departures":motion.departures.duplicate(),
		"swing":{"clock":ride.clock,"boarded_at":ride.boarded_at,"seat":ride.seat,"queued":ride.queued,"exiting":ride.exiting,
			"active":ride.active,"landed":ride.landed,"completed_cycles":ride.completed_cycles},
		"people_time":crowd.time,"navigation_time":crowd.navigation.clock,"next_actor_key":crowd.navigation.next_actor_key,
		"actors":crowd.actors.duplicate(true),"passengers":crowd.passengers.duplicate(true),
		"companions":crowd.companions.duplicate(true)}

func _restore_primary() -> void:
	var motion = primary.motion
	var ride = primary.swing
	var population = primary.population
	motion.clock = saved.clock
	motion.exchange.clock = saved.exchange
	motion.departures = saved.departures.duplicate()
	motion.advance(0.0)
	for key in saved.swing:
		ride.set(key,saved.swing[key])
	if not ride.data.is_empty():
		ride._animate()
	population.time = saved.people_time
	population.navigation.clock = saved.navigation_time
	population.navigation.next_actor_key = saved.next_actor_key
	population.actors.assign(saved.actors.duplicate(true))
	population.passengers.assign(saved.passengers.duplicate(true))
	population.companions.assign(saved.companions.duplicate(true))
	population.reset_render_interpolation()
