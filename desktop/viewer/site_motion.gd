extends RefCounted

# The fitted meshes start in world coordinates. Apply the change from the bake
# pose to each moving part, leaving supports, paving and retaining walls fixed.
const GantryExchange = preload("res://gantry_exchange.gd")

var exchange := GantryExchange.new()
var clock := 0.0
var parts: Dictionary = {}
var tracks: Dictionary = {}
var wheel: Dictionary = {}
var gantry: Dictionary = {}
var transforms: Dictionary = {}
var departures: Dictionary = {}
var has_firehall_response := false
var blimp_shadow_binding := ""
var blimp_shadow_rest := Transform3D.IDENTITY

static func point(p: Array) -> Vector3:
	return Vector3(float(p[0]),float(p[1]),float(p[2]))

static func route_position(points: PackedVector3Array, lengths: PackedFloat32Array, distance: float) -> Vector3:
	var lo := 0
	var hi := lengths.size()-1
	while hi-lo > 1:
		var middle := (hi+lo)>>1
		if lengths[middle] <= distance:
			lo = middle
		else:
			hi = middle
	return points[lo].lerp(points[hi],(distance-lengths[lo])/(lengths[hi]-lengths[lo]))

static func pose(p: Array) -> Transform3D:
	var x := Vector3(float(p[3]),float(p[4]),float(p[5])).normalized()
	var up := Vector3(float(p[6]),float(p[7]),float(p[8]))
	var z := x.cross(up).normalized()
	return Transform3D(Basis(x,z.cross(x),z),point(p))

func configure(data: Dictionary, bindings: Dictionary, meshes: Dictionary, keep_time: bool,
		exchange_clip: Dictionary = {}, passenger_bindings: Array = []) -> void:
	if not keep_time:
		clock = 0.0
	exchange.configure(exchange_clip,keep_time)
	parts.clear()
	tracks.clear()
	wheel.clear()
	gantry.clear()
	transforms.clear()
	departures.clear()
	has_firehall_response = false
	blimp_shadow_binding = ""
	for key in bindings:
		if not key.begins_with("Desktop_Motion/"):
			continue
		var name: String = key.get_slice("/",1)
		parts[name] = []
		for id in bindings[key]:
			if meshes.has(id):
				parts[name].append(meshes[id])
	for name in data:
		if not parts.has(name) and not passenger_bindings.has(name):
			continue
		var clip: Dictionary = data[name]
		match clip.type:
			"wheel":
				wheel = clip.duplicate()
				wheel.pivot = point(clip.pivot)
				wheel.tangent = point(clip.tangent).normalized()
				wheel.depth = point(clip.depth)
				wheel.axis = wheel.tangent.cross(Vector3.UP)
			"orbit":
				gantry = {"pivot": point(clip.pivot), "period": float(clip.period), "stop": float(clip.get("stop",0))}
			"track":
				var track := _read_track(clip)
				if not track.is_empty():
					track.response = _read_track(clip.response) if clip.has("response") else {}
					tracks[name] = track
					if name.begins_with("fireboat-") and not track.response.is_empty():
						has_firehall_response = true
	advance(0.0)
	_fit_blimp_shadow()

func _fit_blimp_shadow() -> void:
	if tracks.has("blimp"):
		blimp_shadow_binding = "blimp"
		blimp_shadow_rest = tracks.blimp.frames[0]
		blimp_shadow_rest.origin += Vector3.UP*22.8
	elif exchange.data.get("refs",{}).has("blimp-hull") and parts.has("blimp-hull"):
		blimp_shadow_binding = "blimp-hull"
		var rest: Array = exchange.data.refs["blimp-hull"]
		blimp_shadow_rest = Transform3D(Basis(Vector3.UP,-float(exchange.data.bearing)-float(rest[3])),
			exchange.pivot+exchange.orientation*point(rest))
	if blimp_shadow_binding.is_empty() or parts.get(blimp_shadow_binding,[]).is_empty():
		blimp_shadow_binding = ""
		return
	for name: String in parts:
		if name == "blimp" or name.begins_with("blimp-"):
			for mesh: MeshInstance3D in parts[name]:
				mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func update_blimp_shadow(sun: Vector3) -> void:
	var daylight := smoothstep(.14,.39,sun.y)
	if blimp_shadow_binding.is_empty() or daylight <= .01 or not parts[blimp_shadow_binding][0].is_visible_in_tree():
		RenderingServer.global_shader_parameter_set("blimp_shadow_centre",Vector4.ZERO)
		return
	var hull := transform_for(blimp_shadow_binding)*blimp_shadow_rest
	var direction := hull.basis.x.normalized()
	var along := direction-sun*direction.dot(sun)
	var right := along.normalized() if along.length_squared() > .0001 else sun.cross(Vector3.FORWARD).normalized()
	var across := right.cross(sun)
	var half_length := Vector2(34.5*along.length(),9.8*direction.dot(sun)).length()
	RenderingServer.global_shader_parameter_set("blimp_shadow_centre",
		Vector4(hull.origin.x,hull.origin.y,hull.origin.z,.47*daylight))
	RenderingServer.global_shader_parameter_set("blimp_shadow_along",
		Vector4(right.x,right.y,right.z,half_length))
	RenderingServer.global_shader_parameter_set("blimp_shadow_across",across)

func _read_track(clip: Dictionary) -> Dictionary:
	var frames: Array[Transform3D] = []
	for frame in clip.frames:
		frames.append(pose(frame))
	if frames.size() < 2 or float(clip.duration) <= 0.0:
		return {}
	return {"frames":frames,"rest":frames[0].affine_inverse(),"duration":float(clip.duration),
		"return_trip":clip.get("returnTrip",false),"stop":float(clip.get("stop",0)),"dispatch":clip.get("dispatch",false)}

func _set_part(name: String, transform: Transform3D) -> void:
	transforms[name] = transform
	for mesh in parts.get(name,[]):
		mesh.transform = transform

func _wheel_cabin(angle: float) -> Vector3:
	var pivot: Vector3 = wheel.pivot
	var radial: Vector3 = wheel.tangent * (float(wheel.radius)*cos(angle))
	var height := pivot.y+float(wheel.radius)*sin(angle)-float(wheel.get("drop",2.25))
	return pivot+radial+Vector3.UP*(maxf(float(wheel.water)+0.022,height)-pivot.y)

func _run_wheel() -> void:
	var phase := fposmod(clock,31.0)
	var spokes := int(wheel.spokes)
	var t := clampf((phase-5.0)/26.0,0.0,1.0)
	var eased := t*t*t*(10.0-15.0*t+6.0*t*t)
	var angle := (floorf(clock/31.0)+eased)*TAU/spokes
	var pivot: Vector3 = wheel.pivot
	var spin := Basis(wheel.axis,angle)
	_set_part("wheel",Transform3D(spin,pivot-spin*pivot))
	for i in range(spokes):
		var rest := TAU*i/spokes-PI/2.0
		_set_part("wheel-cabin-%d" % i,Transform3D(Basis.IDENTITY,_wheel_cabin(rest+angle)-_wheel_cabin(rest)))
	var travel: Array = wheel.get("stepTravel",[0.94])
	var extension := clampf(minf(phase,5.0-phase)*2.93,0.0,1.0) if not wheel.custom else 0.0
	_set_part("wheel-step",Transform3D(Basis.IDENTITY,wheel.depth*extension*float(travel[0])))
	if travel.size() > 1:
		_set_part("wheel-step-tip",Transform3D(Basis.IDENTITY,wheel.depth*extension*float(travel[1])))

func transform_for(name: String) -> Transform3D:
	return transforms.get(name,Transform3D.IDENTITY)

func launch(name: String) -> void:
	departures[name] = 0.0

func dispatched(name: String) -> bool:
	return departures.has(name)

func _track_pose(name: String, track: Dictionary, response_time: float) -> Transform3D:
	var firehall := name.begins_with("fireboat-") or name.begins_with("firehall-")
	if response_time >= 0.0 and firehall and not track.response.is_empty():
		track = track.response
	var duration: float = track.duration
	var at := fposmod(clock,duration)
	var turn := 0.0
	if response_time >= 0.0 and firehall:
		at = 0.0 if track.has("response") else minf(duration,response_time)
	elif track.dispatch:
		at = minf(duration,float(departures.get(name,0)))
	elif track.return_trip:
		# Hovercraft return along the same open water, turning at either end of
		# the recorded course so the fan never points against their travel.
		var stop: float = track.stop
		var phase := fposmod(clock,2.0*duration+4.0+stop) - stop
		if phase < 0:
			at = 0.0
		elif phase < duration:
			at = phase
		elif phase < duration+2.0:
			at = duration
			turn = PI*smoothstep(duration,duration+2.0,phase)
		elif phase < 2.0*duration+2.0:
			at = 2.0*duration+2.0-phase
			turn = PI
		else:
			at = 0.0
			turn = PI*(1.0+smoothstep(2.0*duration+2.0,2.0*duration+4.0,phase))
	var frames: Array = track.frames
	var sample := at/duration*(frames.size()-1)
	var first := floori(sample)
	var a: Transform3D = frames[first]
	var b: Transform3D = frames[mini(first+1,frames.size()-1)]
	var current := a.interpolate_with(b,sample-first)
	if turn != 0.0:
		current.basis = current.basis.rotated(Vector3.UP,turn)
	return current * track.rest

func advance(delta: float, feet := Vector3.INF, run_exchange := true, response_time := -1.0) -> void:
	clock += delta
	for name in departures.keys():
		departures[name] = float(departures[name])+delta
		if float(departures[name]) >= float(tracks[name].duration):
			departures.erase(name)
	if not wheel.is_empty():
		_run_wheel()
	if not gantry.is_empty():
		var pivot: Vector3 = gantry.pivot
		var phase := maxf(0.0,fposmod(clock,float(gantry.period)+float(gantry.stop))-float(gantry.stop))
		var spin := Basis(Vector3.UP,-phase*TAU/float(gantry.period))
		_set_part("gantry",Transform3D(spin,pivot-spin*pivot))
	for name in tracks:
		_set_part(name,_track_pose(name,tracks[name],response_time))
	if run_exchange:
		sample_exchange(delta,feet)

func sample_exchange(delta: float, feet: Vector3) -> void:
	var exchange_parts := exchange.advance(delta,feet)
	for name in exchange_parts:
		var next: Transform3D = exchange_parts[name]
		if not transforms.has(name) or not next.is_equal_approx(transform_for(name)):
			_set_part(name,next)
