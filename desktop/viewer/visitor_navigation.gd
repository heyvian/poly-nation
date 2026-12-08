extends RefCounted

const SiteMotion = preload("res://site_motion.gd")
const RIDE_WAIT_LIMIT := 5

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

func begin_frame(actors: Array, riding: Dictionary) -> void:
	ride_waiting.clear()
	for id in actors.size():
		var actor: Dictionary = actors[id]
		if not actor.get("active",false) or riding.has(id) or actor.get("nav_wait",0.0) <= 2.0:
			continue
		var stop: String = ride_stops.get(actor.get("nav_node",-1),"")
		if not stop.is_empty():
			ride_waiting[stop] = int(ride_waiting.get(stop,0))+1

func configure(data: Dictionary) -> void:
	walking.clear()
	rolling.clear()
	links.clear()
	ride_stops.clear()
	ride_waiting.clear()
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
			if destination_kinds[here] > 0:
				goals.append(here)
			for next in graph.get_point_connections(here):
				if not component.has(next):
					component[next] = id
					connected.append(next)
			cursor += 1
		destinations[id] = goals if goals.size() > 3 else connected

func place(actor: Dictionary, delta: float, initial: Vector3) -> Transform3D:
	var chair: bool = actor.kind == "chair"
	var graph := rolling if chair else walking
	if graph.get_point_count() == 0 or actor.get("nav_unavailable",false):
		return Transform3D(Basis.IDENTITY,Vector3.INF)
	var component := rolling_component if chair else walking_component
	var destinations := rolling_destinations if chair else walking_destinations
	var current := int(actor.get("nav_node",-1))
	if current < 0:
		current = graph.get_closest_point(initial)
		if graph.get_point_position(current).distance_squared_to(initial) > 49.0:
			actor.nav_unavailable = true
			return Transform3D(Basis.IDENTITY,Vector3.INF)
		actor.nav_node = current
		actor.nav_wait = 0.0
		actor.nav_goal = -1
		actor.nav_serial = 0
		_choose_route(actor,graph,destinations[component[current]])
		if actor.has("nav_lengths"):
			# Spread arrivals along the first fitted approach instead of snapping everyone to its node.
			var spread := float(posmod(int(actor.style)*61,257))/256.0
			actor.nav_progress = minf(.30+2.4*spread,float(actor.nav_lengths[-1])*.32)
	var points: PackedVector3Array = actor.get("nav_points",PackedVector3Array())
	if points.is_empty():
		return Transform3D(Basis.IDENTITY,Vector3.INF)
	var lengths: PackedFloat32Array = actor.nav_lengths
	var width: PackedFloat32Array = actor.nav_widths
	var progress: float = actor.nav_progress
	var lead: float = actor.get("nav_speed",1.0)
	var stop: float = actor.nav_wait
	if stop > 0.0:
		actor.nav_wait = maxf(0.0,stop-delta)
		if actor.nav_wait == 0.0:
			_choose_route(actor,graph,destinations[component[int(actor.nav_node)]])
	elif progress < lengths[-1]:
		var remaining: float = lengths[-1]-progress
		var ease := lerpf(.27,1.0,minf(smoothstep(0.0,.9,progress),smoothstep(0.0,1.3,remaining)))
		progress = minf(lengths[-1],progress+float(actor.speed)*ease*lead*delta)
		actor.nav_progress = progress
		if progress >= lengths[-1]:
			actor.nav_node = actor.nav_goal
			var destination: int = actor.nav_goal
			actor.nav_wait = (.7+float((int(actor.style)+int(actor.nav_serial))%9)*.73
				if destination_kinds[destination] == 2 else .22)
			var stop_name: String = ride_stops.get(destination,"")
			if not stop_name.is_empty():
				var waiting := int(ride_waiting.get(stop_name,0))
				actor.nav_wait = .22
				if not chair and actor.aid == null and waiting < RIDE_WAIT_LIMIT:
					ride_waiting[stop_name] = waiting+1
					actor.nav_wait = 23.0+float(int(actor.style)%11)*3.0
	var p := SiteMotion.route_position(points,lengths,progress)
	var before := SiteMotion.route_position(points,lengths,maxf(0.0,progress-.35))
	var after := SiteMotion.route_position(points,lengths,minf(lengths[-1],progress+.75))
	var bearing := after-before
	var heading := float(actor.heading)
	if Vector2(bearing.x,bearing.z).length_squared() > .00001:
		var target := atan2(bearing.z,bearing.x)
		heading = target if is_nan(heading) else lerp_angle(heading,target,1.0-exp(-7.5*delta))
	if is_nan(heading):
		heading = 0.0
	actor.heading = heading
	var span := 1
	while span < lengths.size()-1 and lengths[span] < progress:
		span += 1
	actor.lane_limit = maxf(0.0,minf(width[span-1],width[span])*.44-(.42 if chair else .33))
	return Transform3D(Basis(Vector3.UP,-heading).scaled_local(actor.look.size),p)

func _choose_route(actor: Dictionary, graph: AStar3D, goals: PackedInt64Array) -> void:
	var here: int = actor.nav_node
	var previous: int = actor.nav_goal
	actor.nav_serial += 1
	var rng := RandomNumberGenerator.new()
	rng.seed = hash([int(actor.style),int(actor.nav_serial),here])
	var start := graph.get_point_position(here)
	var target := -1
	var score := -INF
	var ideal := rng.randf_range(17.0,74.0)
	for attempt in mini(22,goals.size()*2):
		var id := goals[rng.randi_range(0,goals.size()-1)]
		if id == here or id == previous:
			continue
		var distance := graph.get_point_position(id).distance_to(start)
		var value := -absf(distance-ideal)*.022 + float(destination_kinds[id])*.29 + rng.randf_range(-.18,.18)
		if worlds[id] != worlds[here]:
			value += .23
		if value > score:
			target = id
			score = value
	if graph == walking and actor.aid == null and not actor.companion and rng.randf() < .18:
		var nearest := 105.0
		for landing: int in ride_stops:
			if landing == here or landing == previous or walking_component[landing] != walking_component[here]:
				continue
			if int(ride_waiting.get(ride_stops[landing],0)) >= RIDE_WAIT_LIMIT:
				continue
			var gap := walking.get_point_position(landing).distance_to(start)*rng.randf_range(.85,1.14)
			if gap < nearest:
				nearest = gap
				target = landing
	if target < 0:
		var exits := graph.get_point_connections(here)
		if exits.is_empty():
			return
		target = exits[rng.randi_range(0,exits.size()-1)]
	var itinerary := graph.get_id_path(here,target)
	var points := PackedVector3Array()
	var lengths := PackedFloat32Array()
	var widths := PackedFloat32Array()
	var distance := 0.0
	for i in range(1,itinerary.size()):
		var link: Dictionary = links[Vector2i(itinerary[i-1],itinerary[i])]
		var section: PackedVector3Array = link.path
		for j in section.size():
			var p := section[section.size()-1-j] if link.reversed else section[j]
			var width: float = link.width
			if not points.is_empty():
				var step := points[-1].distance_to(p)
				if step < .003:
					widths[-1] = minf(widths[-1],width)
					continue
				distance += step
			points.append(p)
			widths.append(width)
			lengths.append(distance)
	if points.size() < 2:
		return
	actor.nav_goal = target
	actor.nav_points = points
	actor.nav_widths = widths
	actor.nav_lengths = lengths
	actor.nav_progress = 0.0
