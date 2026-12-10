extends RefCounted

# Each fitted shaft has one cab. A viewer can reserve it after the current
# passenger finishes, and the next visitor starts from the cab's actual floor.
const SiteMotion = preload("res://site_motion.gd")
const DOOR_TIME := .46
const CAB_SPEED := 2.7
var banks: Dictionary = {}
var stops: Dictionary = {}
var reserved := -1

func configure(landings: Array) -> void:
	banks.clear()
	stops.clear()
	reserved = -1
	for stop: Dictionary in landings:
		stops[stop.name] = stop
		var id := int(stop.bank)
		if not banks.has(id):
			banks[id] = {"height":float(stop.base),"base":float(stop.base),"trip":{},"door":{},"open":0.0,
				"painted_door":{},"wait":1.7+id*2.2}

func busy(id: int) -> bool:
	return not banks.get(id,{}).get("trip",{}).is_empty()

func height_at(id: int, fallback: float) -> float:
	return float(banks.get(id,{}).get("height",fallback))

func release(id: int, height: float) -> void:
	if banks.has(id) and not busy(id):
		banks[id].height = height
	reserved = -1

func _walk(a: Vector3, b: Vector3, speed: float, door := {}) -> Dictionary:
	return {"duration":a.distance_to(b)/speed,"walk":[a,b],"door":door,"ratio":[1.,1.]}

func _travel(a: float, b: float, aboard := false) -> Dictionary:
	var distance := absf(b-a)
	return {"duration":maxf(.82,distance/CAB_SPEED) if distance>.005 else .001,
		"cab":[a,b],"aboard":aboard}

func _gate(stop: Dictionary, opening: bool) -> Dictionary:
	return {"duration":DOOR_TIME,"door":stop,"ratio":[0.,1.] if opening else [1.,0.]}

func _plan(actor: Dictionary, bank: Dictionary, journey: Array) -> Dictionary:
	var reverse: bool = actor.get("lift_return",false)
	var from: Dictionary = journey[1 if reverse else 0]
	var to: Dictionary = journey[0 if reverse else 1]
	var pickup: Dictionary = stops[from.name]
	var drop: Dictionary = stops[to.name]
	var start := SiteMotion.point(pickup.seat)
	var finish := SiteMotion.point(drop.seat)
	var landing := SiteMotion.point(from.landing)
	var arrival := SiteMotion.point(to.landing)
	var speed := float(actor.speed)
	var stages := [_walk(SiteMotion.point(from.approach),landing,speed),
		_travel(float(bank.height),start.y),_gate(pickup,true),_walk(landing,start,speed,pickup),_gate(pickup,false),
		_travel(start.y,finish.y,true),_gate(drop,true),_walk(finish,arrival,speed,drop),_gate(drop,false),
		_walk(arrival,SiteMotion.point(to.approach),speed)]
	return {"stages":stages,"step":0,"time":0.0,"start":start,"actor":actor}

func advance(actors: Array, delta: float, people: bool) -> void:
	for actor: Dictionary in actors:
		var journey: Array = actor.lift_journey
		if journey.size()!=2 or not stops.has(journey[0].name) or not stops.has(journey[1].name):
			continue
		var id := int(stops[journey[0].name].bank)
		var bank: Dictionary = banks[id]
		if bank.trip.is_empty() and people and actor.active and reserved != id:
			bank.wait -= delta
			if bank.wait<=0.0:
				bank.trip = _plan(actor,bank,journey)
		if not bank.trip.is_empty():
			_advance_trip(bank,delta)

func _advance_trip(bank: Dictionary, delta: float) -> void:
	var trip: Dictionary = bank.trip
	var actor: Dictionary = trip.actor
	var remaining := delta
	var previous: Vector3 = actor.get("last_position",Vector3.INF)
	while remaining>0.00001 and int(trip.step)<trip.stages.size():
		var stage: Dictionary = trip.stages[int(trip.step)]
		var duration := float(stage.duration)
		var tick := minf(remaining,maxf(0.0,duration-float(trip.time)))
		remaining -= tick
		trip.time += tick
		var fraction := clampf(float(trip.time)/maxf(.00001,duration),0,1)
		var eased := smoothstep(0,1,fraction)
		bank.door = stage.get("door",{})
		bank.open = lerpf(stage.ratio[0],stage.ratio[1],eased) if not bank.door.is_empty() else 0.0
		if stage.has("cab"):
			bank.height = lerpf(stage.cab[0],stage.cab[1],eased)
			if stage.aboard:
				var seat: Vector3 = trip.start
				seat.y = bank.height
				actor.last_position = seat
		if stage.has("walk"):
			var from: Vector3 = stage.walk[0]
			var to: Vector3 = stage.walk[1]
			actor.last_position = from.lerp(to,fraction)
		if fraction<1.0:
			break
		trip.step += 1
		trip.time = 0.0
	var current: Vector3 = actor.get("last_position",Vector3.INF)
	var step := current-previous if previous.is_finite() and current.is_finite() else Vector3.ZERO
	step.y = 0.0
	actor.velocity = step/maxf(.001,delta)
	actor.stride_distance += step.length()
	actor.locomotion = "walk" if step.length_squared()>.000001 else "idle"
	if step.length_squared()>.000001:
		var facing := atan2(step.z,step.x)
		actor.heading = facing if is_nan(float(actor.heading)) else lerp_angle(actor.heading,facing,minf(1.0,delta*8.0))
	elif is_nan(float(actor.heading)):
		actor.heading = 0.0
	if int(trip.step)>=trip.stages.size():
		actor.lift_return = not actor.get("lift_return",false)
		bank.trip = {}
		bank.wait = 5.2+posmod(int(actor.style),5)

func _move(binding: String, offset: Vector3, meshes: Dictionary, moving: Dictionary) -> void:
	for id in moving.get(binding,[]):
		if meshes.has(id):
			meshes[id].position = offset

func apply(meshes: Dictionary, moving: Dictionary, skip := -1) -> void:
	for id: int in banks:
		if id == skip:
			continue
		var bank: Dictionary = banks[id]
		var door: Dictionary = bank.door
		var previous: Dictionary = bank.painted_door
		var y := float(bank.height)-float(bank.base)
		if not previous.is_empty() and previous != door:
			for side in [-1,1]:
				_move("Assembly_Core_Lift_Leaf/%s/%d" % [previous.name,side],Vector3.ZERO,meshes,moving)
		_move("Assembly_Core_Lift_Cab/%d" % id,Vector3(0,y,0),meshes,moving)
		for side in [-1,1]:
			var slide := Vector3.ZERO
			if not door.is_empty():
				var angle := float(door.yaw)-PI/2
				slide = Vector3(cos(angle),0,sin(angle))*float(bank.open)*float(door.open)*side
				_move("Assembly_Core_Lift_Leaf/%s/%d" % [door.name,side],slide,meshes,moving)
			slide.y = y
			_move("Assembly_Core_Lift_Cab_Door/%d/%d" % [id,side],slide,meshes,moving)
		bank.painted_door = door
