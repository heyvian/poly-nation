extends RefCounted

const SiteMotion = preload("res://site_motion.gd")

var stops: Array = []
var ride: Dictionary = {}
var near: Dictionary = {}
var waiting: Dictionary = {}
var elapsed := 0.0
var leaving := false
var cabin := 0
var completed := false
var departure_clock := 0.0
var _motion: SiteMotion

func configure(definitions: Array, motion: SiteMotion) -> void:
	_motion = motion
	stops = definitions.filter(func(definition: Dictionary):
		return definition.rule == "slide" or motion.parts.has(definition.part))
	leave()

func leave() -> void:
	ride = {}
	near = {}
	waiting = {}
	leaving = false
	completed = false
	elapsed = 0.0

func nearby(feet: Vector3) -> void:
	near = {}
	var distance := INF
	for stop in stops:
		var offset := feet-SiteMotion.point(stop.anchor)
		var gap := offset.length()
		if absf(offset.y) < 0.95 and gap < minf(distance,float(stop.range)):
			distance = gap
			near = stop
	if not waiting.is_empty() and (near.is_empty() or waiting.id != near.id):
		waiting = {}

func label() -> String:
	if not ride.is_empty():
		if ride.rule == "slide":
			return ""
		if leaving:
			return "Cancel exit"
		if ride.rule == "launch":
			return "Return at the dock" if _motion.dispatched(ride.part) else "Step onto dock"
		return "Leave " + str(ride.name) if docked(ride) and can_leave() else "Leave at next stop"
	if not waiting.is_empty():
		return "Cancel " + str(waiting.name) + " queue"
	return "Board " + str(near.name) if not near.is_empty() else ""

func docked(stop: Dictionary) -> bool:
	match stop.rule:
		"exchange":
			return _motion.exchange.boarding()
		"wheel":
			return fposmod(_motion.clock,31.0) < 5.0
		"stop":
			var phase := fposmod(_motion.clock,float(stop.period))
			return phase < float(stop.end) or phase >= float(stop.get("also",stop.period))
		"bumper":
			var track: Dictionary = _motion.tracks[stop.part]
			var phase := fposmod(_motion.clock,2.0*float(track.duration)+4.0+float(track.stop))
			return phase < float(track.stop)
		"launch":
			return not _motion.dispatched(stop.part)
	return true

func board(stop: Dictionary) -> void:
	ride = stop
	waiting = {}
	elapsed = 0.0
	departure_clock = _motion.clock
	leaving = false
	completed = false
	if stop.rule == "wheel":
		cabin = posmod(-floori(_motion.clock/31.0),int(_motion.wheel.spokes))
	if stop.rule == "launch":
		_motion.launch(stop.part)

func interact() -> String:
	if not ride.is_empty():
		if ride.rule == "slide":
			return ""
		if docked(ride) and can_leave():
			completed = true
			return ""
		leaving = not leaving
		return "Exit queued for the next stop" if leaving else "Exit canceled"
	if not waiting.is_empty():
		waiting = {}
		return "Boarding canceled"
	if near.is_empty():
		return ""
	if docked(near):
		board(near)
		return "Aboard " + str(ride.name)
	waiting = near
	return "Waiting for " + str(waiting.name)

func can_leave() -> bool:
	if ride.rule == "wheel":
		return cabin == posmod(-floori(_motion.clock/31.0),int(_motion.wheel.spokes))
	if ride.rule == "launch":
		return not _motion.dispatched(ride.part)
	return true

func advance(delta: float) -> void:
	if ride.is_empty():
		if not waiting.is_empty() and docked(waiting):
			board(waiting)
		return
	elapsed += delta
	if ride.rule == "slide":
		completed = elapsed >= float(ride.duration)
	elif ride.rule == "launch":
		completed = elapsed >= float(ride.duration) and not _motion.dispatched(ride.part)
	elif ride.rule == "exchange" and _motion.exchange.unloading():
		completed = true
	elif leaving and _motion.clock-departure_clock > 0.15 and docked(ride) and can_leave():
		completed = true

func _slide_eye() -> Array[Vector3]:
	var lengths: Array = ride.lengths
	var path: Array = ride.path
	var distance := clampf(elapsed*6.2,0.0,float(lengths.back())-0.0001)
	var i := 1
	while i < lengths.size()-1 and float(lengths[i]) <= distance:
		i += 1
	var a := SiteMotion.point(path[i-1])
	var b := SiteMotion.point(path[i])
	var along := (distance-float(lengths[i-1]))/maxf(0.0001, float(lengths[i])-float(lengths[i-1]))
	var forward := (SiteMotion.point(path[mini(i+2,path.size()-1)])-a).normalized()
	return [a.lerp(b,along)+Vector3.UP*0.63,forward,Vector3.UP]

func eye() -> Array[Vector3]:
	if ride.rule == "slide":
		return _slide_eye()
	var forward := SiteMotion.point(ride.forward)
	if ride.rule == "wheel":
		var rest := TAU*cabin/int(_motion.wheel.spokes)-PI/2.0
		var base := _motion._wheel_cabin(rest)
		return [base+_motion.transform_for("wheel-cabin-%d" % cabin).origin+Vector3.UP*1.67,forward,Vector3.UP]
	var pose := _motion.transform_for(ride.part)
	return [pose*SiteMotion.point(ride.eye),(pose.basis*forward).normalized(),pose.basis.y.normalized()]

func exit_position() -> Vector3:
	return SiteMotion.point(ride.get("exit",ride.anchor))+Vector3.UP*0.04
