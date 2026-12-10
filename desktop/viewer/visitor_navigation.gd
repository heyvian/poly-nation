extends RefCounted

const SiteMotion = preload("res://site_motion.gd")
const Figures = preload("res://visitor_figures.gd")
const RIDE_WAIT_LIMIT := 5
const SLOT_CELL := 1.0
const SLOT_FLOOR_MARGIN := .62
const SLOT_SEPARATION := .12
const BLOCKED_WINDOW := 3.0
const RECOVERY_BACKTRACK_LIMIT := 7.0

var walking := AStar3D.new()
var rolling := AStar3D.new()
var links: Dictionary = {}
var destination_kinds := PackedByteArray()
var worlds := PackedByteArray()
var walking_destinations: Dictionary = {}
var rolling_destinations: Dictionary = {}
var walking_component: Dictionary = {}
var rolling_component: Dictionary = {}
var ride_stops: Dictionary = {}
var ride_waiting: Dictionary = {}
var canal_stops: Dictionary = {}
var canal_occupied: Dictionary = {}
var activity_slots: Dictionary = {}
var has_fitted_slots := false
var slot_cells: Dictionary = {}
var next_actor_key := 0
var clock := 0.0

func begin_frame(actors: Array, riding: Dictionary, delta: float) -> void:
	clock += delta
	ride_waiting.clear()
	canal_occupied.clear()
	slot_cells.clear()
	for id in actors.size():
		var actor: Dictionary = actors[id]
		if not actor.get("active",false) or riding.has(id):
			continue
		var departing: Dictionary = actor.get("nav_departing_slot",{})
		if not departing.is_empty():
			var position: Vector3 = actor.get("last_position",Vector3.INF)
			if position.is_finite() and departing.standing.distance_to(position) < float(departing.radius)*2.0+.30:
				_register_slot(departing,_actor_key(actor))
			else:
				actor.erase("nav_departing_slot")
		var reserved: Dictionary = actor.get("nav_slot",{})
		if not reserved.is_empty():
			_register_slot(reserved,_actor_key(actor),true)

func configure(data: Dictionary) -> void:
	walking.clear()
	rolling.clear()
	links.clear()
	ride_stops.clear()
	ride_waiting.clear()
	canal_stops.clear()
	canal_occupied.clear()
	activity_slots.clear()
	slot_cells.clear()
	next_actor_key = 0
	has_fitted_slots = data.has("activitySlots")
	clock = 0.0
	destination_kinds.clear()
	worlds.clear()
	for item in data.get("nodes",[]):
		destination_kinds.append(int(item[3]))
		worlds.append(int(item[4]))
	for item in data.get("links",[]):
		var a := int(item[0])
		var b := int(item[1])
		var points := PackedVector3Array()
		var positions: Array = item[4]
		for index in range(0,positions.size(),3):
			points.append(Vector3(positions[index],positions[index+1],positions[index+2]))
		if points.size() < 2:
			continue
		_connect(walking,a,b,points[0],points[-1])
		if int(item[2]):
			_connect(rolling,a,b,points[0],points[-1])
		links[Vector2i(a,b)] = {"path":points,"width":float(item[3])*.01,"reversed":false}
		links[Vector2i(b,a)] = {"path":points,"width":float(item[3])*.01,"reversed":true}
	_index_destinations(walking,walking_component,walking_destinations)
	_index_destinations(rolling,rolling_component,rolling_destinations)
	for id: String in data.get("rideNodes",{}):
		var node := int(data.rideNodes[id])
		if walking.has_point(node):
			ride_stops[node] = id
	for id: String in data.get("canalNodes",{}):
		var node := int(id)
		if walking.has_point(node):
			var stop: Dictionary = data.canalNodes[id]
			canal_stops[node] = {"point":SiteMotion.point(stop.point),"bearing":float(stop.bearing)}
	for id in data.get("activitySlots",{}):
		var node := int(id)
		if not walking.has_point(node):
			continue
		var fitted: Array[Dictionary] = []
		for value: Dictionary in data.activitySlots[id]:
			var coordinates: Array = value.get("path",[])
			var path := PackedVector3Array()
			for i in range(0,coordinates.size()-2,3):
				path.append(Vector3(coordinates[i],coordinates[i+1],coordinates[i+2]))
			if path.size() >= 2:
				fitted.append({"path":path,"point":path[-1],"rolling":bool(value.get("rolling",false))})
		activity_slots[node] = fitted

func add_ride(id: String, landing: Vector3, reach: float) -> int:
	if walking.get_point_count() == 0:
		return -1
	var node := walking.get_closest_point(landing)
	if walking.get_point_position(node).distance_to(landing) > reach or ride_stops.has(node):
		return -1
	ride_stops[node] = id
	return node

func _connect(graph: AStar3D, a: int, b: int, start: Vector3, finish: Vector3) -> void:
	if not graph.has_point(a):
		graph.add_point(a,start)
	if not graph.has_point(b):
		graph.add_point(b,finish)
	if not graph.are_points_connected(a,b):
		graph.connect_points(a,b)

func _index_destinations(graph: AStar3D, component: Dictionary, destinations: Dictionary) -> void:
	component.clear()
	destinations.clear()
	for id in graph.get_point_ids():
		if component.has(id):
			continue
		var connected := PackedInt64Array([id])
		var goals := PackedInt64Array()
		var cursor := 0
		component[id] = id
		while cursor < connected.size():
			var here := connected[cursor]
			if destination_kinds[here] == 2:
				goals.append(here)
			for next in graph.get_point_connections(here):
				if not component.has(next):
					component[next] = id
					connected.append(next)
			cursor += 1
		destinations[id] = goals if not goals.is_empty() else connected

func prepare(actor: Dictionary, delta: float, initial: Vector3) -> bool:
	actor.nav_seat_blend = 0.0
	actor.erase("nav_seat_target")
	actor.erase("nav_seat_heading")
	actor.erase("nav_seat_requested_blend")
	var chair: bool = actor.kind == "chair"
	var graph := rolling if chair else walking
	if graph.get_point_count() == 0 or actor.get("nav_unavailable",false):
		return false
	var component := rolling_component if chair else walking_component
	var destinations := rolling_destinations if chair else walking_destinations
	var node := int(actor.get("nav_node",-1))
	if node < 0:
		if not initial.is_finite():
			return false
		node = graph.get_closest_point(initial)
		if graph.get_point_position(node).distance_squared_to(initial) > 49.0:
			actor.nav_unavailable = true
			return false
		actor.nav_node = node
		actor.nav_goal = -1
		actor.nav_serial = 0
		actor.nav_wait = 0.0
		actor.nav_progress = 0.0
		return _next_route(actor,graph,destinations[component[node]])

	var stop := float(actor.nav_wait)
	if stop > 0.0:
		actor.nav_wait = maxf(0.0,stop-delta)
		if actor.nav_wait > 0.0:
			_update_seat_target(actor)
			return actor.has("nav_points")
		actor.erase("nav_queue_at")
		actor.erase("nav_canal")
		_depart(actor)
		return _next_route(actor,graph,destinations[component[node]])

	var points: PackedVector3Array = actor.get("nav_points",PackedVector3Array())
	if points.is_empty():
		return _next_route(actor,graph,destinations[component[node]])
	var lengths: PackedFloat32Array = actor.nav_lengths
	var progress := float(actor.nav_progress)
	var remaining := float(lengths[-1])-progress
	var position: Vector3 = actor.get("last_position",initial)
	var error := position-points[-1]
	if remaining <= .025 and Vector2(error.x,error.z).length_squared() <= .30*.30 and absf(error.y) <= .26:
		actor.nav_previous_node = node
		node = int(actor.nav_goal)
		actor.nav_node = node
		actor.nav_recovery_attempts = 0
		if _arrive(actor):
			return true
		_depart(actor)
		return _next_route(actor,graph,destinations[component[node]])

	if _check_stall(actor,graph,destinations[component[node]],delta):
		return true
	if actor.has("nav_slot") and remaining <= float(actor.get("nav_slot_approach",0.0))+.65:
		actor.nav_state = "ApproachSlot"
	return true

func _next_route(actor: Dictionary, graph: AStar3D, goals: PackedInt64Array) -> bool:
	if _choose_route(actor,graph,goals):
		return true
	actor.nav_state = "Recover"
	actor.nav_route_reason = "No reachable activity or through-route"
	actor.nav_wait = .75
	return actor.has("nav_points")

func _check_stall(actor: Dictionary, graph: AStar3D, goals: PackedInt64Array, delta: float) -> bool:
	var progress := float(actor.nav_progress)
	var previous := float(actor.get("nav_stall_checkpoint",progress))
	var locomotion: String = actor.get("locomotion","")
	var velocity: Vector3 = actor.get("velocity",Vector3.ZERO)
	# A turn or a motor-controlled single-file yield keeps its intent and route.
	if not actor.has("velocity") or actor.has("narrow_yield") or locomotion in ["turn","recover","activity"] \
			or progress >= previous+.18 or progress < previous-.10:
		actor.nav_stall_time = 0.0
		actor.nav_stall_checkpoint = progress
		return false
	var attempts := int(actor.get("nav_recovery_attempts",0))
	if attempts >= 2:
		return false
	var stalled := float(actor.get("nav_stall_time",0.0))
	if velocity.length_squared() <= .12*.12 or float(actor.get("yield_age",0.0))>.25:
		stalled += delta
	actor.nav_stall_time = stalled
	if stalled < BLOCKED_WINDOW:
		return false
	actor.nav_stall_time = 0.0
	actor.nav_recovery_attempts = attempts+1
	return _replan_blocked(actor,graph,goals,progress,attempts > 0)

func _replan_blocked(actor: Dictionary, graph: AStar3D, goals: PackedInt64Array,
		progress: float, allow_new_goal: bool) -> bool:
	var active_leg: Dictionary = {}
	for leg: Dictionary in actor.get("nav_legs",[]):
		active_leg = leg
		if progress < float(leg.end)-.025:
			break
	if active_leg.is_empty() or progress < float(active_leg.start) or progress-float(active_leg.start)>RECOVERY_BACKTRACK_LIMIT:
		actor.nav_route_reason = "Blocked; no nearby fitted junction"
		return false
	var junction := int(active_leg.from)
	var across := int(active_leg.to)
	var goal := int(actor.nav_goal)
	var blocked: Array = actor.get("nav_blocked_links",[])
	var link_id := Vector2i(mini(junction,across),maxi(junction,across))
	if link_id not in blocked:
		blocked.append(link_id)
	actor.nav_blocked_links = blocked
	var points: PackedVector3Array = actor.nav_points
	var lengths: PackedFloat32Array = actor.nav_lengths
	var widths: PackedFloat32Array = actor.nav_widths
	var floor_start := float(active_leg.start)
	var prefix := PackedVector3Array([SiteMotion.route_position(points,lengths,floor_start)])
	var width := float(links[Vector2i(junction,across)].width)
	for i in lengths.size():
		if lengths[i] > floor_start+.003 and lengths[i] < progress-.003:
			prefix.append(points[i])
			width = minf(width,widths[i])
	prefix.append(SiteMotion.route_position(points,lengths,progress))

	# Search from the last reachable junction while excluding the blocked link.
	# The return to that junction follows the already fitted route in reverse.
	var temporarily_closed: Array[Vector2i] = []
	for id: Vector2i in blocked:
		if graph.are_points_connected(id.x,id.y):
			graph.disconnect_points(id.x,id.y)
			temporarily_closed.append(id)
	var alternate := graph.get_id_path(junction,goal)
	var remaining := float(lengths[-1])-progress
	var detour := progress-floor_start
	for i in range(1,alternate.size()):
		var edge: PackedVector3Array = links[Vector2i(alternate[i-1],alternate[i])].path
		for j in range(1,edge.size()):
			detour += edge[j-1].distance_to(edge[j])
	var bounded := alternate.size()>1 and detour <= remaining+maxf(12.0,remaining*.65)
	var old_node := int(actor.nav_node)
	var old_exit: PackedVector3Array = actor.get("nav_exit_path",PackedVector3Array())
	var old_exit_width := float(actor.get("nav_exit_width",1.32))
	var old_slot: Dictionary = actor.get("nav_slot",{})
	var change_goal := false
	var planned := false
	if bounded and progress <= float(active_leg.end)+.025:
		actor.nav_exit_path = prefix
		actor.nav_exit_width = width
		planned = _install_route(actor,graph,junction,goal,old_slot,alternate)
	elif allow_new_goal:
		actor.nav_node = junction
		actor.nav_exit_path = prefix
		actor.nav_exit_width = width
		actor.erase("nav_slot")
		change_goal = _choose_route(actor,graph,goals,goal)
		planned = change_goal
	for id in temporarily_closed:
		graph.connect_points(id.x,id.y)
	if planned:
		actor.nav_node = junction
		actor.nav_state = "Recover"
		actor.nav_route_reason = "New destination after sustained obstruction" \
			if change_goal else "Fitted detour around blocked link"
		return true
	actor.nav_node = old_node
	if old_slot.is_empty():
		actor.erase("nav_slot")
	else:
		actor.nav_slot = old_slot
	if old_exit.is_empty():
		actor.erase("nav_exit_path")
		actor.erase("nav_exit_width")
	else:
		actor.nav_exit_path = old_exit
		actor.nav_exit_width = old_exit_width
	actor.nav_route_reason = "Blocked; yielding on current fitted route"
	return false

func _can_use_canal(actor: Dictionary) -> bool:
	return actor.kind == "walk" and actor.get("aid") == null and not actor.get("companion",false) \
		and actor.look.cast in Figures.ADULT_MESHES

func _can_queue(actor: Dictionary) -> bool:
	return actor.kind == "walk" and actor.get("aid") == null and not actor.get("companion",false) \
		and clock >= float(actor.get("nav_ride_after",0.0))

func _actor_key(actor: Dictionary) -> int:
	if not actor.has("nav_actor_key"):
		actor.nav_actor_key = next_actor_key
		next_actor_key += 1
	return int(actor.nav_actor_key)

func _footprint(actor: Dictionary) -> float:
	match String(actor.kind):
		"chair":
			return .48
		"cycle":
			return .81
	return .36 if actor.get("aid") == null else .42

func _slot_cell(p: Vector3) -> Vector2i:
	return Vector2i(floori(p.x/SLOT_CELL),floori(p.z/SLOT_CELL))

func _mark_slot_footprint(point: Vector3, radius: float, owner: int) -> void:
	var cell := _slot_cell(point)
	if not slot_cells.has(cell):
		slot_cells[cell] = []
	slot_cells[cell].append({"point":point,"radius":radius,"owner":owner})

func _register_slot(slot: Dictionary, owner: int, count_goal := false) -> void:
	_mark_slot_footprint(slot.point,slot.radius,owner)
	if slot.canal:
		_mark_slot_footprint(slot.standing,slot.radius,owner)
	if count_goal:
		var ride_name: String = slot.get("ride","")
		if not ride_name.is_empty():
			ride_waiting[ride_name] = int(ride_waiting.get(ride_name,0))+1
		if slot.get("canal",false):
			canal_occupied[int(slot.node)] = true

func _slot_clear(point: Vector3, radius: float, owner: int) -> bool:
	var cell := _slot_cell(point)
	# The largest envelope is the bicycle. Separation can span two cells.
	var reach := ceili((radius+.81+SLOT_SEPARATION)/SLOT_CELL)
	for z in range(-reach,reach+1):
		for x in range(-reach,reach+1):
			for other: Dictionary in slot_cells.get(cell+Vector2i(x,z),[]):
				if int(other.owner) == owner:
					continue
				var gap: Vector3 = other.point-point
				var minimum := radius+float(other.radius)+SLOT_SEPARATION
				if absf(gap.y) < SLOT_FLOOR_MARGIN and Vector2(gap.x,gap.z).length_squared() < minimum*minimum:
					return false
	return true

func _select_slot(actor: Dictionary, graph: AStar3D, target: int, rng: RandomNumberGenerator) -> Dictionary:
	var ride_name: String = ride_stops.get(target,"")
	var canal := canal_stops.has(target)
	if not ride_name.is_empty() and (not _can_queue(actor) or int(ride_waiting.get(ride_name,0)) >= RIDE_WAIT_LIMIT):
		return {}
	if canal and (not _can_use_canal(actor) or canal_occupied.has(target)):
		return {}
	var fitted: Array = activity_slots.get(target,[])
	var centre := graph.get_point_position(target)
	if canal or (fitted.is_empty() and not has_fitted_slots):
		# Older bakes only provided a checked centre, so admit one visitor there.
		fitted = [{"path":PackedVector3Array(),"point":centre,"rolling":graph == rolling}]
	if fitted.is_empty():
		return {}
	var owner := _actor_key(actor)
	var radius := _footprint(actor)
	var start := rng.randi_range(0,fitted.size()-1)
	for i in fitted.size():
		var slot: Dictionary = fitted[(start+i)%fitted.size()]
		var location: Vector3 = canal_stops[target].point if canal else slot.point
		if graph == rolling and not slot.rolling:
			continue
		if not _slot_clear(location,radius,owner) or (canal and not _slot_clear(centre,radius,owner)):
			continue
		return {"node":target,"point":location,"standing":centre if canal else location,
			"radius":radius,"path":slot.path,"ride":ride_name,"canal":canal}
	return {}

func _arrive(actor: Dictionary) -> bool:
	var slot: Dictionary = actor.get("nav_slot",{})
	if slot.is_empty():
		return false
	actor.nav_activity = int(slot.node)
	if slot.canal:
		actor.nav_canal = int(slot.node)
		actor.nav_wait = 17.0+float(int(actor.style)%13)*1.4
		actor.nav_seat_span = actor.nav_wait
		actor.nav_state = "Activity"
		_update_seat_target(actor)
	elif not String(slot.ride).is_empty():
		actor.nav_wait = 23.0+float(int(actor.style)%11)*3.0
		actor.nav_queue_at = clock
		actor.nav_state = "Queue"
	else:
		actor.nav_wait = .7+float((int(actor.style)+int(actor.nav_serial))%9)*.73
		actor.nav_state = "Activity"
	return true

func _update_seat_target(actor: Dictionary) -> void:
	if not actor.has("nav_canal"):
		return
	var seat: Dictionary = canal_stops[actor.nav_canal]
	var remaining: float = actor.nav_wait
	var elapsed: float = actor.nav_seat_span-remaining
	var approach := minf(smoothstep(0.0,1.35,elapsed),smoothstep(0.0,1.40,remaining))
	var points: PackedVector3Array = actor.nav_points
	actor.nav_seat_target = points[-1].lerp(seat.point,approach)
	actor.nav_seat_heading = seat.bearing
	actor.nav_seat_requested_blend = smoothstep(.32,1.0,approach)

func _depart(actor: Dictionary) -> void:
	if actor.has("nav_activity"):
		var previous := int(actor.nav_activity)
		actor.nav_previous_goal = previous
		var recent: Array = actor.get("nav_recent",[])
		recent.erase(previous)
		recent.push_front(previous)
		recent.resize(mini(recent.size(),3))
		actor.nav_recent = recent
		actor.erase("nav_activity")
	if actor.has("nav_slot"):
		actor.nav_departing_slot = actor.nav_slot
		actor.nav_exit_path = actor.nav_slot.path
		actor.erase("nav_slot")

func _choose_route(actor: Dictionary, graph: AStar3D, goals: PackedInt64Array, exclude := -1) -> bool:
	var here := int(actor.nav_node)
	actor.nav_serial += 1
	var rng := RandomNumberGenerator.new()
	rng.seed = hash([int(actor.style),int(actor.nav_serial),here])
	var start := graph.get_point_position(here)
	var ideal := rng.randf_range(17.0,74.0)
	var recent: Array = actor.get("nav_recent",[])
	var shortlist: Dictionary = {}
	for attempt in mini(24,goals.size()*2):
		var id := goals[rng.randi_range(0,goals.size()-1)]
		if id == here or id == exclude or shortlist.has(id):
			continue
		var distance := graph.get_point_position(id).distance_to(start)
		var score := -absf(distance-ideal)*.022 + float(destination_kinds[id])*.29 + rng.randf_range(-.18,.18)
		if worlds[id] != worlds[here]:
			score += .23
		score -= 1.6 if id in recent or id == int(actor.get("nav_previous_node",-1)) else 0.0
		shortlist[id] = score

	var leisure := rng.randf()
	if graph == walking and _can_use_canal(actor) and worlds[here] == 1 and leisure < .30:
		_prefer_leisure(shortlist,canal_stops,start,here,recent,86.0,rng)
	elif graph == walking and _can_queue(actor) and leisure < .48:
		_prefer_leisure(shortlist,ride_stops,start,here,recent,105.0,rng)
	shortlist.erase(exclude)
	var candidates := shortlist.keys()
	candidates.sort_custom(func(a: int,b: int) -> bool: return shortlist[a] > shortlist[b])

	for id: int in candidates:
		if _try_route(actor,graph,here,id,rng):
			return true
	# A small component or full activity may have only transit available.
	# Pass through an attached node and try again from there.
	var exits := graph.get_point_connections(here)
	var previous_node := int(actor.get("nav_previous_node",-1))
	for id in exits:
		if id != exclude and not ride_stops.has(id) and not canal_stops.has(id) and id not in recent and id != previous_node \
				and graph.get_point_connections(id).size() > 1:
			if _install_route(actor,graph,here,id,{}):
				return true
	for id in exits:
		if id != exclude and not ride_stops.has(id) and not canal_stops.has(id) and _install_route(actor,graph,here,id,{}):
			return true
	return false

func _prefer_leisure(shortlist: Dictionary, stops: Dictionary, start: Vector3,
		here: int, recent: Array, maximum: float, rng: RandomNumberGenerator) -> void:
	for node: int in stops:
		if node == here or node in recent or walking_component[node] != walking_component[here]:
			continue
		var distance := walking.get_point_position(node).distance_to(start)*rng.randf_range(.85,1.14)
		if distance < maximum:
			shortlist[node] = 4.0-distance/maximum

func _try_route(actor: Dictionary, graph: AStar3D, here: int, goal: int, rng: RandomNumberGenerator) -> bool:
	if destination_kinds[goal] != 2 and not ride_stops.has(goal) and not canal_stops.has(goal):
		return _install_route(actor,graph,here,goal,{})
	var slot := _select_slot(actor,graph,goal,rng)
	if slot.is_empty() or not _install_route(actor,graph,here,goal,slot):
		return false
	actor.nav_slot = slot
	_register_slot(slot,_actor_key(actor),true)
	return true

func _append_points(points: Array[Vector3], lengths: Array[float], widths: Array[float],
		section: PackedVector3Array, width: float, reversed: bool, distance: float) -> float:
	for j in section.size():
		var p := section[section.size()-1-j] if reversed else section[j]
		if not points.is_empty():
			var step := points[-1].distance_to(p)
			if step < .003:
				widths[-1] = minf(widths[-1],width)
				continue
			distance += step
		points.append(p)
		widths.append(width)
		lengths.append(distance)
	return distance

func _install_route(actor: Dictionary, graph: AStar3D, here: int, target: int, slot: Dictionary,
		itinerary := PackedInt64Array()) -> bool:
	if itinerary.is_empty():
		itinerary = graph.get_id_path(here,target)
	if itinerary.size() < 2:
		return false
	var points: Array[Vector3] = []
	var lengths: Array[float] = []
	var widths: Array[float] = []
	var legs: Array[Dictionary] = []
	var distance := 0.0
	var exit: PackedVector3Array = actor.get("nav_exit_path",PackedVector3Array())
	if not exit.is_empty():
		distance = _append_points(points,lengths,widths,exit,float(actor.get("nav_exit_width",1.32)),true,distance)
	for i in range(1,itinerary.size()):
		var from := int(itinerary[i-1])
		var to := int(itinerary[i])
		var link: Dictionary = links[Vector2i(from,to)]
		var start := distance
		distance = _append_points(points,lengths,widths,link.path,link.width,link.reversed,distance)
		legs.append({"from":from,"to":to,"start":start,"end":distance})
	var approach_start := distance
	if not slot.is_empty():
		distance = _append_points(points,lengths,widths,slot.path,1.32,false,distance)
	if points.size() < 2:
		return false
	if int(actor.nav_goal) != target:
		actor.nav_recovery_attempts = 0
		actor.erase("nav_blocked_links")
	actor.nav_goal = target
	actor.nav_points = PackedVector3Array(points)
	actor.nav_widths = PackedFloat32Array(widths)
	actor.nav_lengths = PackedFloat32Array(lengths)
	actor.nav_legs = legs
	actor.nav_slot_approach = distance-approach_start
	actor.nav_progress = 0.0
	actor.nav_stall_checkpoint = 0.0
	actor.nav_stall_time = 0.0
	actor.nav_state = "Depart" if not exit.is_empty() else ("Travel" if not slot.is_empty() else "Transit")
	actor.nav_route_reason = "Reserved activity" if not slot.is_empty() else "Through-route"
	actor.erase("nav_exit_path")
	actor.erase("nav_exit_width")
	return true
