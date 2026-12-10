extends SceneTree

const Navigation := preload("res://visitor_navigation.gd")
const Motor := preload("res://visitor_motor.gd")
const Population := preload("res://site_population.gd")
const SiteMotion := preload("res://site_motion.gd")
const TowerSwing := preload("res://tower_swing.gd")

var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_run")

func _check(value: bool, description: String) -> void:
	if not value:
		failures.append(description)

func _actor(style: int, node := 0, kind := "walk", position := Vector3.ZERO) -> Dictionary:
	return {"style":style,"kind":kind,"active":true,"look":{"cast":"short"},"aid":null,
		"companion":false,"nav_node":node,"nav_serial":0,"nav_progress":0.0,"nav_wait":0.0,
		"nav_goal":-1,"last_position":position,"heading":.42}

func _data() -> Dictionary:
	return {
		"nodes":[[0.,0.,0.,1,0],[5.,0.,0.,2,0],[10.,0.,0.,2,0],[10.,0.,5.,1,0],[15.,0.,0.,0,0]],
		"links":[[0,1,1,240,[0.,0.,0.,5.,0.,0.]],[1,2,1,240,[5.,0.,0.,10.,0.,0.]],
			[2,3,1,240,[10.,0.,0.,10.,0.,5.]],[2,4,1,240,[10.,0.,0.,15.,0.,0.]]],
		"activitySlots":{
			"1":[{"path":[5.,0.,0.,5.,0.,1.20],"rolling":true},
				{"path":[5.,0.,0.,5.,0.,-1.20],"rolling":false}],
			"2":[{"path":[10.,0.,0.,10.,0.,-1.20],"rolling":true}],
			"4":[{"path":[15.,0.,0.,15.,0.,1.20],"rolling":false},
				{"path":[15.,0.,0.,15.,0.,-1.20],"rolling":false}]
		},
		"rideNodes":{"tower-swings":4},
	}

func _at_endpoint(actor: Dictionary) -> void:
	actor.nav_progress = float(actor.nav_lengths[-1])
	actor.last_position = actor.nav_points[-1]

func _narrow_pass() -> void:
	var motor := Motor.new()
	var actor := _actor(12)
	var path := {
		"points": PackedVector3Array([Vector3.ZERO, Vector3(9, 0, 0)]),
		"lengths": PackedFloat32Array([0.0, 9.0]),
		"progress": 3.0,
	}
	var request := {"position": Vector3(3, 0, 0), "heading": 0.0, "width": 1.05,
		"shape": Vector2(.25, 0), "near": [0], "held": false, "seating": false, "path": path}
	var peer := {"position": Vector3(5, 0, 0), "heading": PI, "width": 1.05, "shape": Vector2(.25, 0)}
	var requests := {0: peer, 1: request}
	motor._yield_in_single_file(1, actor, request, requests)
	_check(actor.get("narrow_yield", -1) == 0 and request.turn, "narrow route picks one actor to turn back")
	request.heading = PI
	request.recovery = false
	motor._yield_in_single_file(1, actor, request, requests)
	_check(actor.get("narrow_yield", -1) == 0 and request.recovery and request.desired.x < 0.0,
		"turning back keeps yielding to the oncoming actor")
	peer.position = Vector3(1.7, 0, 0)
	motor._yield_in_single_file(1, actor, request, requests)
	_check(not actor.has("narrow_yield"), "the yield ends after the oncoming actor passes")

func _sampled_ride() -> void:
	var crowd := Population.new()
	var stage := Node3D.new()
	root.add_child(stage)
	crowd.public_activities.configure(stage, [], {}, 609)
	crowd.motion = SiteMotion.new()
	crowd.swing = TowerSwing.new()
	crowd.swing.data = {"boarding": 10.0, "duration": 45.0, "unload": 5.0}
	crowd.swing.clock = 12.0
	crowd.swing.public_seat_frames.assign([Transform3D.IDENTITY, Transform3D.IDENTITY])
	crowd.navigation.ride_stops[0] = "tower-swings"
	crowd.human_limit = 2
	crowd.swing_roster = [0]
	var visitor := {"boarded": "tower-swings", "swing_slot": 0, "swing_cycle": 0,
		"look": {"cast": "short", "size": Vector3.ONE, "colour": Color.WHITE},
		"human": true, "active": true, "companion": false, "heading": 0.0, "stride_distance": 0.0,
		"points": PackedVector3Array([Vector3.ZERO, Vector3.RIGHT]),
		"lengths": PackedFloat32Array([0.0, 1.0]), "total": 1.0, "origin": 0.0, "speed": 1.0, "loop": false}
	crowd.actors = [visitor]
	crowd.advance(0.0, Vector3.ZERO, true, false, 2.0)
	_check(visitor.get("swing_slot", -1) == 0, "sampled riders do not reassign a live ride seat")
	crowd.swing.public_seat_frames.clear()
	crowd.advance(0.0, Vector3(1000, 0, 0), true, false, 4.0)
	_check(visitor.get("swing_slot", -1) == 0, "sampled walking does not clear a live ride seat")
	crowd.swing.public_seat_frames.assign([Transform3D.IDENTITY, Transform3D.IDENTITY])
	var riding := crowd._advance_swing_visitors(1.0 / 60.0, Vector3.ZERO, true, false)
	_check(riding.get(0, -1) == 0, "live playback resumes with the original ride seat")
	stage.free()

func _ride_return(rng: RandomNumberGenerator) -> void:
	var crowd := Population.new()
	crowd.navigation.configure(_data())
	var visitor := _actor(0)
	visitor.look.size = Vector3.ONE
	visitor.points = PackedVector3Array([Vector3.ZERO, Vector3.RIGHT])
	visitor.lengths = PackedFloat32Array([0.0, 1.0])
	visitor.total = 1.0
	visitor.origin = 0.0
	visitor.speed = 1.0
	visitor.stride_distance = 0.0
	if not crowd.navigation._try_route(visitor,crowd.navigation.walking,0,4,rng):
		_check(false, "ride return fixture reserves a ride approach")
		return
	_at_endpoint(visitor)
	crowd.navigation.prepare(visitor, 1.0 / 60.0, visitor.last_position)
	var landing: Vector3 = visitor.last_position
	visitor.boarded = "tower-swings"
	visitor.erase("last_position")
	crowd.actors = [visitor]
	crowd._disembark(visitor)
	crowd.motor.simulate(crowd.actors, [0], crowd.navigation, 1.0 / 60.0, null, landing)
	var root_position: Vector3 = visitor.get("last_position", Vector3.INF)
	_check(root_position.distance_to(landing) < 1.4 and root_position.distance_to(landing) > .58,
		"disembarking respawns beside the occupied ride landing")

func _stall(navigation: RefCounted, actor: Dictionary, count: int) -> void:
	actor.locomotion = "yield"
	actor.velocity = Vector3.ZERO
	actor.yield_age = 0.0
	for tick in count:
		actor.yield_age += .10
		navigation.prepare(actor,.10,actor.last_position)

func _recovery(rng: RandomNumberGenerator) -> void:
	var data := _data()
	data.nodes.append([2.5,0.,2.5,2,0])
	data.links.append([0,5,1,240,[0.,0.,0.,2.5,0.,2.5]])
	data.activitySlots["5"] = [{"path":[2.5,0.,2.5,2.5,0.,3.7],"rolling":true}]
	var navigation := Navigation.new()
	var detour_data := data.duplicate(true)
	detour_data.links.append([5,1,1,240,[2.5,0.,2.5,5.,0.,0.]])
	navigation.configure(detour_data)
	var walker := _actor(12)
	_check(navigation._try_route(walker,navigation.walking,0,1,rng),"obstruction fixture starts on direct route")
	var reserved: Vector3 = walker.nav_slot.point
	walker.nav_progress = 2.0
	walker.last_position = Vector3(2.0,0.0,0.0)
	_stall(navigation,walker,15)
	_check(walker.nav_goal == 1 and walker.nav_points[0] == Vector3.ZERO,"brief avoidance retains original intent and path")
	_stall(navigation,walker,20)
	_check(walker.nav_goal == 1 and walker.nav_slot.point == reserved,"detour keeps original destination reservation")
	_check(walker.nav_state == "Recover" and walker.nav_points[0] == walker.last_position and
		walker.nav_points[1] == Vector3.ZERO and walker.nav_points[2] == Vector3(2.5,0.,2.5),
		"detour starts by reversing the fitted route to its last junction")
	_check(walker.last_position == Vector3(2.0,0.0,0.0) and navigation.walking.are_points_connected(0,1),
		"reroute keeps root and shared graph unchanged")

	navigation.configure(data)
	walker = _actor(7)
	_check(navigation._try_route(walker,navigation.walking,0,1,rng),"no-detour fixture starts on direct route")
	walker.nav_progress = 2.0
	walker.last_position = Vector3(2.0,0.0,0.0)
	_stall(navigation,walker,35)
	_check(walker.nav_goal == 1 and walker.nav_recovery_attempts == 1,"first failed detour leaves original goal")
	_stall(navigation,walker,32)
	_check(walker.nav_goal == 5 and walker.nav_points[0] == walker.last_position and not walker.has("nav_previous_goal"),
		"prolonged obstruction chooses reachable activity without recording an unvisited goal")

func _run() -> void:
	var navigation := Navigation.new()
	navigation.configure(_data())
	var rng := RandomNumberGenerator.new()
	rng.seed = 609
	var first := _actor(12)
	var second := _actor(28)
	var third := _actor(19)
	navigation.begin_frame([first,second,third],{},.016)
	_check(navigation._try_route(first,navigation.walking,0,1,rng),"first activity reservation")
	_check(navigation._try_route(second,navigation.walking,0,1,rng),"second activity reservation")
	_check(not navigation._try_route(third,navigation.walking,0,1,rng),"full activity refuses another reservation")
	if first.has("nav_slot") and second.has("nav_slot"):
		_check(first.nav_slot.point.distance_to(second.nav_slot.point)>2.0,"distinct activity footprints")
		var endpoint: Vector3 = first.nav_points[-1]
		_check(navigation._slot_clear(endpoint+Vector3.UP*3.4,.36,91),"stacked floor holds an independent reservation")
		first.nav_progress = first.nav_lengths[-1]
		navigation.prepare(first,.016,Vector3.ZERO)
		_check(first.nav_wait == 0.0 and first.nav_goal == 1,"projected route progress cannot arrive without accepted travel")
		_check(first.last_position == Vector3.ZERO and absf(first.heading-.42)<.00001,"behavior leaves root and heading to movement")
		_at_endpoint(first)
		navigation.prepare(first,.016,Vector3.ZERO)
		_check(first.nav_state == "Activity" and first.nav_wait > 0.0,"arrived visitor starts activity")
		first.nav_wait = .01
		navigation.prepare(first,.016,endpoint)
		_check(first.nav_previous_goal == 1 and first.nav_recent == [1],"real departure recorded once")
		_check(first.nav_points[0] == endpoint and first.nav_goal != 1,"departure rejoins the checked approach")
		_check(first.nav_departing_slot.point == endpoint,"slot remains protected during departure")

	navigation.configure(_data())
	var wheel := _actor(8,0,"chair")
	_check(navigation._try_route(wheel,navigation.rolling,0,1,rng),"wheelchair accepts suitable approach")
	if wheel.has("nav_slot"):
		_check(wheel.nav_points[-1] == Vector3(5.0,0,1.20),"wheelchair only receives the rolling-checked slot")
	_check(not navigation._try_route(_actor(9,0,"chair"),navigation.rolling,0,1,rng),
		"wheelchair does not take unsuitable slot when compatible one is occupied")
	var passing := _actor(32,2,"walk",Vector3(10.,0.,0.))
	_check(navigation._try_route(passing,navigation.walking,2,3,rng),"through connection has a route")
	_at_endpoint(passing)
	navigation.prepare(passing,.016,passing.last_position)
	_check(passing.nav_wait == 0.0 and not passing.has("nav_activity"),"no timed pause at transit node")

	navigation.configure(_data())
	var queue_first := _actor(24,2,"walk",Vector3(10.,0.,0.))
	var queue_second := _actor(32,2,"walk",Vector3(10.,0.,0.))
	_check(navigation._try_route(queue_first,navigation.walking,2,4,rng),"first ride queue reservation")
	_check(navigation._try_route(queue_second,navigation.walking,2,4,rng),"second ride queue reservation")
	_check(not queue_first.has("nav_queue_at"),"ride queue only accepts arrived actors")
	_at_endpoint(queue_first)
	navigation.begin_frame([queue_first,queue_second],{},.1)
	navigation.prepare(queue_first,.1,queue_first.last_position)
	_at_endpoint(queue_second)
	navigation.begin_frame([queue_first,queue_second],{},.1)
	navigation.prepare(queue_second,.1,queue_second.last_position)
	_check(queue_first.nav_state == "Queue" and queue_second.nav_state == "Queue" and
		queue_first.nav_queue_at < queue_second.nav_queue_at,"ride queue timestamps reflect arrival order")
	var boarding_time: float = queue_first.nav_queue_at
	_stall(navigation,queue_first,42)
	_check(queue_first.nav_state == "Queue" and queue_first.nav_queue_at == boarding_time,
		"legs waiting in a legitimate queue keep their arrival order")
	_recovery(rng)
	_narrow_pass()
	_sampled_ride()
	_ride_return(rng)

	if failures.is_empty():
		print("Studio navigation, narrow passing, sampled ride isolation and return from rides passed.")
		quit()
	else:
		for failure in failures:
			push_error(failure)
		quit(1)
