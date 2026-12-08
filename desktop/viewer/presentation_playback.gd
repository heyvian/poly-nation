extends RefCounted

# These scenes are played through the same fitted native meshes and clocks.
const EXCHANGE_SECONDS := 150.0 * 60.0
const TIMELAPSE_SECONDS := 24.0
const TIMELAPSE_HZ := 8.0
const TIMELAPSE_SWING_CYCLE := 240.0
const DUSK_SECONDS := 19.0
const EXCHANGE_CAMERA_DISTANCE := 150.0

var deck: CanvasLayer
var primary: Dictionary = {}
var alternate: Dictionary = {}
var exchange_preview: Dictionary = {}
var visible_scene: Dictionary = {}
var saved: Dictionary = {}
var look: Dictionary = {}
var alternate_failed := false
var exchange_preview_failed := false
var elapsed := 0.0
var sample_index := -1
var cycle: Dictionary = {}
var view_bounds := []
var load_ids := PackedStringArray()
var swing_start := 0.0

func open(presentation: CanvasLayer, context: Dictionary) -> void:
	deck = presentation
	primary = context
	visible_scene = context
	saved = _snapshot(context)

func close() -> void:
	if primary.is_empty():
		return
	visible_scene.modules.stop()
	if visible_scene != primary:
		visible_scene.model.hide()
	_restore_primary()
	primary = {}
	visible_scene = {}
	look = {}

func set_alternate(context: Dictionary, failed := false) -> void:
	alternate = context
	alternate_failed = failed

func needs_exchange_preview() -> bool:
	return look.get("kind") == "gantry" and primary.get("prepare_exchange",false) \
		and exchange_preview.is_empty() and not exchange_preview_failed

func select(conditions: Dictionary) -> bool:
	if primary.is_empty():
		return false
	look = conditions.duplicate()
	var previous: Dictionary = visible_scene
	previous.modules.stop()
	var requested := str(look.get("season",primary.season))
	var available: bool = requested == primary.season or not alternate.is_empty() and requested == alternate.season
	visible_scene = alternate if available and requested != primary.season else primary
	var use_preview: bool = look.get("kind") == "gantry" and primary.get("prepare_exchange",false)
	if use_preview and not exchange_preview.is_empty():
		visible_scene = exchange_preview
		available = true
	previous.model.visible = false
	visible_scene.model.visible = true
	if previous == primary:
		_restore_primary()
	elapsed = 0.0
	sample_index = -1
	cycle = {}
	swing_start = 0.0
	deck.reset_playback_camera()
	# Both architectural diagrams can use the fitted project in either season.
	if look.get("module_colours",false):
		visible_scene.modules.start(false,visible_scene.motion.parts)
		deck.set_programme_legend(visible_scene.modules.legend)
	elif look.get("kind") == "framework":
		visible_scene.modules.start(true,visible_scene.motion.parts)
		deck.set_playback_status("Schematic module removal · 60 m travel",not visible_scene.modules.moving.is_empty())
		return previous != visible_scene
	if use_preview and exchange_preview.is_empty():
		deck.set_playback_status("Module exchange unavailable in this project" if exchange_preview_failed else "Preparing the module timelapse…")
		return previous != visible_scene
	if not available:
		deck.set_playback_status("%s site unavailable" % requested.capitalize() if alternate_failed else "Preparing the %s site…" % requested)
		return previous != visible_scene
	var ride = visible_scene.swing
	match str(look.get("kind","")):
		"swing":
			if not ride.data.is_empty():
				# Start within the sustained top-speed portion of the fitted cycle.
				swing_start = float(ride.data.duration)*0.42
				deck.seated = true
				deck.dynamic_camera = true
				deck.head = Vector2(deg_to_rad(-83.0),0.0)
				deck.set_playback_status("Drag to look around · A / D to turn",true)
		"gantry":
			var exchange = visible_scene.motion.exchange
			cycle = exchange_window(exchange.data)
			if cycle.is_empty():
				deck.set_playback_status("Module exchange unavailable in this project")
			else:
				view_bounds = _axonometric_bounds(exchange,cycle)
				deck.dynamic_camera = true
				deck.viewport.use_taa = true
				deck.viewport.msaa_3d = Viewport.MSAA_DISABLED
				deck.viewport.scaling_3d_scale = 1.0
				deck.set_playback_status("09:00 · 0 / 150 min · Module exchange",true)
		"dusk":
			deck.set_playback_status("Day into night",true)
		_:
			deck.set_playback_status(_condition_label())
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
	return look.get("season",visible_scene.get("season")) == visible_scene.get("season")

func sunlight() -> Dictionary:
	if not _conditions_ready() or not look.has("minute"):
		return {}
	var winter: bool = visible_scene.season == "winter"
	var minute := float(look.minute)
	if not cycle.is_empty():
		minute += EXCHANGE_SECONDS/60.0*clampf(float(sample_index)/(TIMELAPSE_SECONDS*TIMELAPSE_HZ),0,1)
	elif look.get("kind") == "dusk":
		minute = lerpf(minute,float(look.end),minf(elapsed/DUSK_SECONDS,1.0))
	return {"date":"2026-12-21" if winter else "2026-07-21", "minute":minute,"weather":look.weather}

func step(delta: float, rides: bool, people: bool, wildlife: bool, base_time: float) -> Dictionary:
	if visible_scene.is_empty():
		return {"time":base_time}
	if not deck.flying or look.get("kind") not in ["swing","gantry"]:
		elapsed += delta
	var scene := visible_scene
	var ride = scene.swing
	var motion = scene.motion
	var refresh_sun := false
	var shader_time := base_time+elapsed
	if not cycle.is_empty():
		if not deck.editing_view and not deck.flying and not look.get("saved_camera",false):
			_frame_exchange()
		var sample := mini(floori(elapsed*TIMELAPSE_HZ),roundi(TIMELAPSE_SECONDS*TIMELAPSE_HZ))
		shader_time = base_time+float(sample)/(TIMELAPSE_SECONDS*TIMELAPSE_HZ)*EXCHANGE_SECONDS
		if sample != sample_index:
			sample_index = sample
			var progress := float(sample)/(TIMELAPSE_SECONDS*TIMELAPSE_HZ)
			motion.exchange.clock = lerpf(cycle.start,cycle.end,progress)
			if rides:
				motion.clock = shader_time
				if not ride.data.is_empty():
					_sample_swing(ride,_timelapse_swing_clock(shader_time,float(ride.data.duration)),false)
			motion.advance(0.0)
			_mark_loads(motion)
			scene.population.advance(0.0,deck.camera.position,people,wildlife,shader_time)
			var minutes := progress*EXCHANGE_SECONDS/60.0
			deck.set_playback_status("%s · %d / 150 min · %s" % [format_minutes(float(look.minute)+minutes),roundi(minutes),_exchange_stage(progress)],true)
			refresh_sun = true
	else:
		if deck.seated:
			_sample_swing(ride,swing_start+elapsed,true)
			if not deck.editing_view and not deck.flying:
				_frame_swing(ride)
		elif rides:
			ride.advance(delta,Vector3.INF,true)
		if rides:
			motion.advance(delta,Vector3.INF,not scene.modules.active)
		scene.modules.step(elapsed)
		scene.population.advance(delta,deck.camera.position,people,wildlife,-1.0,deck.seated)
		if look.get("kind") == "dusk":
			var sample := mini(floori(elapsed*8),roundi(DUSK_SECONDS*8))
			if sample != sample_index:
				sample_index = sample
				deck.set_playback_status("%s · Day into night" % format_minutes(sunlight().minute),true)
				refresh_sun = true
	return {"time":shader_time,"sun":refresh_sun}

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

func _frame_swing(ride) -> void:
	var eye: Vector3 = ride.eye()
	var up: Vector3 = ride.view_up()
	var heading: float = ride.view_heading()
	var along := Vector3(cos(heading),0,sin(heading))
	var right := along.cross(up).normalized()
	var companion := _swing_companion_look(ride,eye,along,up)
	var site_turn := deg_to_rad(51.0)
	if not deck.manual_look:
		var time := fposmod(elapsed,16.3)
		# Hold the outward view through a revolution so the skyline also passes through the shot.
		var outward := smoothstep(1.4,4.6,time)*(1.0-smoothstep(13.3,16.3,time))
		deck.head = Vector2(lerpf(companion.x,site_turn,outward),0.0)
	var yaw: float = deck.head.x
	var site_weight := clampf(inverse_lerp(companion.x,site_turn,yaw),0.0,1.0)
	# The bank lifts the outward edge of the chair. Aim below the world
	# horizon on this side so the site stays in view through that tilt.
	var ahead := along.rotated(up,-maxf(yaw,site_turn))
	var bearing := Vector3(ahead.x,0.0,ahead.z).normalized()
	var descent := deg_to_rad(23.0)
	var site_view := bearing*cos(descent)+Vector3.DOWN*sin(descent)
	var site := Vector2(atan2(site_view.dot(right),site_view.dot(along)),asin(clampf(site_view.dot(up),-1.0,1.0)))
	# Pan and dip together in the chair's frame, using the same easing in both axes.
	var swivel := Vector2(minf(yaw,companion.x),companion.y).lerp(site,site_weight)
	var aim := along.rotated(up,-swivel.x)
	aim = aim.rotated(aim.cross(up).normalized(),swivel.y)
	var view := Basis.looking_at(aim,up.slerp(Vector3.UP,site_weight*.58))
	# Lean forward and outward to look over the chair's front corner.
	eye += (along*.27+right*.13+up*.09)*site_weight
	deck.camera.fov = clampf(72.0*maxf(1.0,.75/maxf(.25,float(deck.viewport.size.x)/deck.viewport.size.y)),72,105)
	deck.camera.global_transform = Transform3D(view.rotated(view.x,deck.head.y),eye)

func _swing_companion_look(ride, eye: Vector3, along: Vector3, up: Vector3) -> Vector2:
	var companions: Array = visible_scene.population.companions
	if companions.is_empty() or ride.companion_frames.is_empty():
		return Vector2(deg_to_rad(-83.0),-.19)
	var frame: Transform3D = ride.companion_frames[0]*companions[0].rest
	var face := (frame*Vector3(.045,.775,0.0)-eye).normalized()
	var right := along.cross(up).normalized()
	return Vector2(atan2(face.dot(right),face.dot(along)),asin(clampf(face.dot(up),-1.0,1.0)))

func exchange_window(data: Dictionary) -> Dictionary:
	var phases: Array = data.get("phases",[])
	var windows: Array[Dictionary] = []
	var bays := {}
	for i in phases.size()-1:
		if not phases[i].get("unload",false):
			continue
		var bay := str(int(phases[i].bay))
		if bays.has(bay) or not data.docks.has(bay):
			continue
		var last := i+1
		while last+1 < phases.size() and not phases[last+1].get("boarding",false):
			last += 1
		var start := float(phases[i+1].start)
		var end := float(phases[last].end)-.015
		if end > start:
			bays[bay] = true
			windows.append({"first":i+1,"last":last,"start":start,"end":end,"bay":bay})
	if windows.is_empty():
		return {}
	var exchange = visible_scene.motion.exchange
	var points := _exchange_points(exchange,windows[0])
	var centre := Vector3.ZERO
	for p in points:
		centre += p-exchange.pivot
	var original := atan2(centre.z,centre.x)+.36
	var selected: Dictionary = windows[0]
	var close_to_broadside := INF
	for window in windows:
		var dock_yaw: float = data.docks[window.bay].angle+data.bearing
		var near_side := 1.0 if wrapf(original-dock_yaw,-PI,PI) >= 0.0 else -1.0
		# Show the side of the transfer while keeping a small view into the
		# dock face. Limit the adjustment to preserve the original axonometric.
		var preferred := dock_yaw+near_side*deg_to_rad(72.0)
		var shift := clampf(wrapf(preferred-original,-PI,PI),-.58,.58)
		var facing := cos(dock_yaw-original-shift)
		var score := absf(facing-.31)*2.0+absf(shift)*.28
		if facing < .13:
			score += 4.0
		if score < close_to_broadside:
			close_to_broadside = score
			selected = window
			selected.azimuth = original+shift
	return selected

func _exchange_points(exchange, window: Dictionary) -> Array[Vector3]:
	var phases: Array = exchange.data.phases.slice(window.first,window.last+1)
	var points: Array[Vector3] = []
	load_ids.clear()
	for phase in phases:
		for part in phase.changed:
			var module := str(part).begins_with("Crane_Cycle_Module_")
			if part != "barge" and not module:
				continue
			if module and not part in load_ids:
				load_ids.append(part)
			for key in ["from","to"]:
				var p: Array = phase[key][part]
				points.append(exchange.pivot+exchange.orientation*Vector3(p[0],p[1]+1.7,p[2]))
				if part != "barge":
					points.append(points.back()+Vector3.UP*5.0)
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
	var camera_position := centre+eye*EXCHANGE_CAMERA_DISTANCE
	var orientation := Basis.looking_at(-eye)
	var dock_height: float = visible_scene.motion.exchange.pivot.y
	# Orthographic shadows use the whole camera depth. End the frustum below
	# the terrain at the top of the view, with room for the lower canal bed.
	var depth := (camera_position.y-dock_height+orientation.y.y*height*.5+25.0)/eye.y
	deck.camera.set_orthogonal(height,.10,minf(depth,deck.main_view.far))
	deck.camera.global_transform = Transform3D(orientation,camera_position)

func _mark_loads(motion) -> void:
	var exchange = motion.exchange
	var anchors: Array[Vector3] = []
	for id in load_ids:
		var rest: Array = exchange.data.refs[id]
		var local := Vector3(rest[0],float(rest[1])+3.6,rest[2])
		anchors.append(motion.transform_for(id)*(exchange.pivot+exchange.orientation*local))
	deck.mark_exchange(anchors)

func _exchange_stage(progress: float) -> String:
	var phase: Dictionary = visible_scene.motion.exchange.phase
	if phase.has("action"):
		return str(phase.action)
	if progress < 0.19:
		return "Incoming module to crib"
	if progress < 0.43:
		return "Remove outgoing module"
	if progress < 0.69:
		return "Install replacement"
	if progress < 1.0:
		return "Return outgoing module to barge"
	return "Exchange complete"

static func format_minutes(minute: float) -> String:
	var clock := posmod(floori(minute),1440)
	return "%02d:%02d" % [floori(float(clock)/60.0),clock%60]

func _snapshot(context: Dictionary) -> Dictionary:
	var ride = context.swing
	var motion = context.motion
	var crowd = context.population
	return {"clock":motion.clock,"exchange":motion.exchange.clock,"departures":motion.departures.duplicate(),
		"swing":{"clock":ride.clock,"seat":ride.seat,"queued":ride.queued,"exiting":ride.exiting,
			"active":ride.active,"landed":ride.landed,"completed_cycles":ride.completed_cycles},
		"people_time":crowd.time,"actors":crowd.actors.duplicate(true),"passengers":crowd.passengers.duplicate(true),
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
	population.actors.assign(saved.actors.duplicate(true))
	population.passengers.assign(saved.passengers.duplicate(true))
	population.companions.assign(saved.companions.duplicate(true))
