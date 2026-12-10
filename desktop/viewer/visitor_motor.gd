extends RefCounted

const SiteMotion = preload("res://site_motion.gd")
const CELL := 2.0
const HORIZON := 1.15
const STOP_SPEED := .08
const MOVEMENT_EPSILON := .0001
const WALK_ACCELERATION := 1.35
const WALK_BRAKING := 1.85
const CANDIDATES := [0.0,.34,.67,1.0,-.34,-.67,-1.0]
const SPAWN_OFFSETS := [0.0,.58,-.58,1.17,-1.17,1.90,2.65]
const RIDE_EXIT_OFFSETS := [0.0,-.58,-1.17,-1.90,-2.65]
var shape_cache: Dictionary = {}
var floor_query := PhysicsRayQueryParameters3D.new()
var body_query := PhysicsShapeQueryParameters3D.new()
var rejected_static := 0
var rejected_neighbours := 0


static func _flat(v: Vector3) -> Vector3:
	return Vector3(v.x,0,v.z)


static func _forward(heading: float) -> Vector3:
	return Vector3(cos(heading),0,sin(heading))


static func _bearing(v: Vector3) -> float:
	return atan2(v.z,v.x)


static func _cell(p: Vector3) -> Vector2i:
	return Vector2i(floori(p.x/CELL),floori(p.z/CELL))


static func footprint(actor: Dictionary) -> Vector2:
	if actor.kind == "dog":
		return Vector2(.22,.52)
	if actor.kind == "cycle":
		return Vector2(.30,.61)
	if actor.kind == "chair":
		return Vector2(.37,.17)
	match actor.get("aid"):
		"cane": return Vector2(.32,.025)
		"crutch": return Vector2(.37,.035)
	var width: float = actor.look.size.z
	return Vector2(.25*clampf(width,.78,1.12),0)


static func _reverse_route(actor: Dictionary) -> void:
	if actor.has("return_points"):
		return
	var points: PackedVector3Array = actor.points.duplicate()
	var lengths: PackedFloat32Array = actor.lengths.duplicate()
	points.reverse()
	lengths.reverse()
	for i in lengths.size():
		lengths[i] = float(actor.total)-lengths[i]
	actor.return_points = points
	actor.return_lengths = lengths


static func _path(actor: Dictionary) -> Dictionary:
	if actor.has("nav_points") and not actor.get("nav_unavailable",false):
		return {"points":actor.nav_points,"lengths":actor.nav_lengths,"progress":float(actor.nav_progress),
			"widths":actor.nav_widths,"graph":true}
	var returning: bool = actor.get("returning",false)
	return {"points":actor.get("arc_points",actor.return_points if returning else actor.points),
		"lengths":actor.get("arc_lengths",actor.return_lengths if returning else actor.lengths),
		"progress":float(actor.get("route_progress",0.0)),"widths":PackedFloat32Array(),"graph":false}


static func _near_span(lengths: PackedFloat32Array, distance: float) -> int:
	var first := 0
	var last := lengths.size()-1
	while last-first > 1:
		var middle := (first+last)>>1
		if lengths[middle] <= distance:
			first = middle
		else:
			last = middle
	return first


static func _width(path: Dictionary) -> float:
	var widths: PackedFloat32Array = path.widths
	if widths.size() < 2:
		return INF
	var i := _near_span(path.lengths,path.progress)
	return minf(widths[i],widths[i+1])


static func _project(path: Dictionary, p: Vector3, rewind := 0.5, lookahead := 1.6) -> Vector3:
	var points: PackedVector3Array = path.points
	var lengths: PackedFloat32Array = path.lengths
	var progress: float = path.progress
	var best := Vector3(progress,INF,0)
	var first := _near_span(lengths,maxf(0.0,progress-rewind))
	var last := _near_span(lengths,minf(lengths[-1],progress+lookahead))
	for i in range(first,last+1):
		var span := _flat(points[i+1]-points[i])
		if span.length_squared() < 1e-8:
			continue
		var amount := clampf(_flat(p-points[i]).dot(span)/span.length_squared(),0,1)
		var on_path := points[i].lerp(points[i+1],amount)
		var height := absf(p.y-on_path.y)
		if height > .44:
			continue
		var gap := _flat(p-on_path).length_squared()
		if gap+height*height < best.y+best.z*best.z:
			best = Vector3(lerpf(lengths[i],lengths[i+1],amount),gap,height)
	return best


func _round_return(actor: Dictionary,path: Dictionary,space: PhysicsDirectSpaceState3D) -> bool:
	if not space or actor.kind!="walk" or actor.get("aid")!=null or actor.loop or actor.get("tight_return",false):
		return false
	var points: PackedVector3Array = path.points
	var distances: PackedFloat32Array = path.lengths
	var length: float = distances[-1]
	var radius := .72
	var turn := length-radius
	var merge := radius*3.0
	var remaining := length-float(path.progress)
	if remaining>1.80 or remaining<radius+.07 or turn<merge+.22 or actor.get("arc_checked",false):
		return false
	actor.arc_checked = true
	var start := SiteMotion.route_position(points,distances,turn)
	var before := SiteMotion.route_position(points,distances,turn-merge)
	var beyond: Vector3 = points[-1]
	var forward := _flat(beyond-start).normalized()
	var side := Vector3(-forward.z,0,forward.x)
	if (forward.length_squared()<.8 or _flat(start-before-forward*merge).length()>.16
			or absf(beyond.y-before.y)>.11):
		return false
	_reverse_route(actor)
	var returning: bool = not actor.get("returning",false)
	var following: PackedVector3Array = actor.return_points if returning else actor.points
	var following_distances: PackedFloat32Array = actor.return_lengths if returning else actor.lengths
	var continuation := radius+merge
	var join := SiteMotion.route_position(following,following_distances,continuation)
	if _flat(join-before).length()>.18 or absf(join.y-before.y)>.12:
		return false
	for sign_of_turn in [1.0,-1.0] if int(actor.style)%2==0 else [-1.0,1.0]:
		var curve := PackedVector3Array([start])
		var clear := true
		for i in range(1,33):
			var t := i*PI/16.0
			var sample := start+forward*radius*sin(t)+side*float(sign_of_turn)*radius*(1.0-cos(t))
			if i>16:
				var fraction := (i-16)/16.0
				sample = start.lerp(join,fraction)+side*float(sign_of_turn)*2.0*radius*(1.0-smoothstep(0,1,fraction))
			var heading := _bearing(_flat(sample-curve[-1]))
			var y := _ground_step(space,curve[-1],sample,heading,footprint(actor),"walk",false)
			if not is_finite(y) or absf(y-sample.y)>.12:
				clear = false
				break
			sample.y = y
			curve.append(sample)
		if not clear:
			continue
		var kept_from := maxf(0.0,float(path.progress)-.24)
		var route := PackedVector3Array([SiteMotion.route_position(points,distances,kept_from)])
		for i in range(_near_span(distances,kept_from)+1,_near_span(distances,turn)+1):
			if distances[i]>kept_from+.002 and distances[i]<turn-.002:
				route.append(points[i])
		route.append_array(curve)
		for i in range(_near_span(following_distances,continuation)+1,following.size()):
			if following_distances[i]>continuation+.002:
				route.append(following[i])
		var bounds := PackedFloat32Array([0])
		for i in range(1,route.size()):
			bounds.append(bounds[-1]+route[i-1].distance_to(route[i]))
		actor.arc_points = route
		actor.arc_lengths = bounds
		actor.route_progress = float(path.progress)-kept_from
		actor.returning = returning
		actor.arc_checked = false
		actor.rounded_returns = int(actor.get("rounded_returns",0))+1
		return true
	return false


func simulate(actors: Array[Dictionary], live: Array[int], navigation, delta: float,
		space: PhysicsDirectSpaceState3D, player: Vector3) -> void:
	var requests := {}
	var cells := {}
	var spawn_cells := {}
	var spawn_cells_ready := false
	for id in live:
		var actor: Dictionary = actors[id]
		var previous: Vector3 = actor.get("last_position",Vector3.INF)
		var returning_from_ride: bool = actor.get("returning_from_ride",false)
		if not returning_from_ride and actor.kind in ["walk","chair"] and not actor.get("force_fallback_route",false):
			var initial := previous if previous.is_finite() else SiteMotion.route_position(actor.points,actor.lengths,float(actor.origin))
			navigation.prepare(actor,delta,initial)
		if not previous.is_finite():
			actor.route_progress = minf(float(actor.origin),float(actor.total)*.95)
		var path := _path(actor)
		var points: PackedVector3Array = path.points
		var lengths: PackedFloat32Array = path.lengths
		if points.size()<2:
			continue
		var profile := footprint(actor)
		var p := previous
		if not p.is_finite():
			if not spawn_cells_ready:
				for existing_id in live:
					var existing := actors[existing_id]
					var root: Vector3 = existing.get("last_position",Vector3.INF)
					if root.is_finite():
						_reserve_spawn(spawn_cells,root,footprint(existing),float(existing.heading))
				if player.is_finite():
					_reserve_spawn(spawn_cells,player,Vector2(.35,0),0.0)
				spawn_cells_ready = true
			var spawn := _spawn(actor,path,profile,space,spawn_cells)
			if spawn.is_empty():
				actor.spawn_wait = float(actor.get("spawn_wait",0.0))+delta
				continue
			p = spawn.position
			path.progress = spawn.progress
			_set_progress(actor,path,spawn.progress)
			_reserve_spawn(spawn_cells,p,profile,spawn.heading)
			actor.erase("spawn_wait")
			actor.erase("returning_from_ride")
		var current_vel: Vector3 = actor.get("velocity",Vector3.ZERO) if previous.is_finite() else Vector3.ZERO
		if not path.graph and previous.is_finite() and _round_return(actor,path,space):
			path = _path(actor)
		elif not path.graph and path.progress >= float(lengths[-1])-.085 and current_vel.length() < .14:
			var closed: bool = actor.loop and points[0].distance_to(points[-1]) < .12
			if not closed:
				_reverse_route(actor)
				actor.returning = not actor.get("returning",false)
				actor.erase("arc_points")
				actor.erase("arc_lengths")
				actor.arc_checked = false
			actor.route_progress = 0.0
			path = _path(actor)
		actor.diagnostic_footprint = profile
		var request := _prefer(actor,path,p,current_vel,profile,delta)
		requests[id] = request
		var cell := _cell(p)
		if not cells.has(cell):
			cells[cell] = []
		cells[cell].append(id)
	var player_id := actors.size()
	if player.is_finite():
		requests[player_id] = {"position":player,"desired":Vector3.ZERO,"heading":0.0,"shape":Vector2(.35,0),
			"target":Vector3.ZERO,"width":INF,"speed":0.0,"side":1.0}
		var cell := _cell(player)
		if not cells.has(cell):
			cells[cell] = []
		cells[cell].append(player_id)
	# All preferences and neighbour positions come from the same snapshot.
	# Narrow head-on meetings keep one decision until the other actor has passed.
	for id in live:
		if not requests.has(id):
			continue
		var request: Dictionary = requests[id]
		request.near = _nearby(id,request.position,cells,requests)
		_yield_in_single_file(id,actors[id],request,requests)
	var accepted := {player_id:Vector3.ZERO}
	var ordered := live.duplicate()
	ordered.sort_custom(func(a: int,b: int) -> bool:
		var left := floori(float(actors[a].get("yield_age",0.0))/.12)
		var right := floori(float(actors[b].get("yield_age",0.0))/.12)
		return a < b if left == right else left > right)
	for id in ordered:
		if not requests.has(id):
			continue
		var actor: Dictionary = actors[id]
		var request: Dictionary = requests[id]
		var start: Vector3 = request.position
		var velocity := _resolve(id,actor,request,requests,accepted,space,delta)
		accepted[id] = velocity
		var next := start+velocity*delta
		if velocity.length_squared() > 1e-9 and space:
			next.y = request.ground
		var movement := _flat(next-start)
		var heading: float = request.heading
		var aim := _bearing(movement) if movement.length_squared()>.000004 else float(request.aim)
		var speed := movement.length()/maxf(delta,.001)
		var yaw := 2.05 if actor.kind=="cycle" else 2.40
		if speed > .09 or request.turn:
			var angle := angle_difference(heading,aim)
			if absf(angle)>PI-.035:
				angle = (1.0 if id%2==0 else -1.0)*absf(angle)
			heading += clampf(angle,-yaw*delta,yaw*delta)
		actor.heading = wrapf(heading,-PI,PI)
		actor.nav_look_heading = request.aim
		actor.last_position = next
		actor.velocity = movement/maxf(delta,.001)
		actor.avoidance_velocity = velocity
		actor.preferred_velocity = request.desired
		var waiting: bool = speed < STOP_SPEED and request.speed > .15 and not request.turn
		actor.yield_age = minf(12.0,float(actor.get("yield_age",0.0))+delta) if waiting else 0.0
		actor.locomotion = _state(actor,request,speed)
		if request.recovery:
			var projected := _project(request.path,next,1.25,.65)
			actor.yield_progress = minf(float(request.travel),projected.x)
			_set_progress(actor,request.path,actor.yield_progress)
		elif not request.seating and not request.held:
			var measured := _project(request.path,next)
			var progress := maxf(float(request.travel),measured.x)
			var lengths: PackedFloat32Array = request.path.lengths
			var points: PackedVector3Array = request.path.points
			if _flat(next-points[-1]).length() < .105 and absf(next.y-points[-1].y)<.29 					and progress>=lengths[-1]-.27:
				progress = lengths[-1]
			_set_progress(actor,request.path,progress)
		elif request.seating:
			actor.nav_seat_blend = float(actor.get("nav_seat_requested_blend",0.0)) 				* (1.0-smoothstep(.05,.26,next.distance_to(request.target)))
		if not request.seating:
			actor.stride_distance = float(actor.stride_distance)+movement.length()


static func _reserve_spawn(cells: Dictionary,position: Vector3,shape: Vector2,heading: float) -> void:
	var cell := _cell(position)
	if not cells.has(cell):
		cells[cell] = []
	cells[cell].append({"position":position,"shape":shape,"heading":heading})


func _spawn(actor: Dictionary,path: Dictionary,profile: Vector2,space: PhysicsDirectSpaceState3D,cells: Dictionary) -> Dictionary:
	var points: PackedVector3Array = path.points
	var lengths: PackedFloat32Array = path.lengths
	var start: float = path.progress
	var shifts := SPAWN_OFFSETS
	if path.graph:
		if actor.get("returning_from_ride",false):
			start = lengths[-1]
			shifts = RIDE_EXIT_OFFSETS
		else:
			start = minf(lengths[-1]*.30,float(posmod(int(actor.style)*61,257))*.010)
	for shift in shifts:
		var distance := clampf(start+float(shift),0,maxf(0.0,lengths[-1]-.03))
		var p := SiteMotion.route_position(points,lengths,distance)
		var direction := SiteMotion.route_position(points,lengths,minf(lengths[-1],distance+.24))-p
		var heading := _bearing(direction)
		var floor := _ground_step(space,p,p,heading,profile,actor.kind,false)
		if not is_finite(floor):
			continue
		p.y = floor
		var current := {"shape":profile,"heading":heading}
		var free := true
		var cell := _cell(p)
		for x in range(-1,2):
			for z in range(-1,2):
				for peer: Dictionary in cells.get(cell+Vector2i(x,z),[]):
					var gap: Vector3 = peer.position-p
					if absf(gap.y)<.49 and not _clear(gap,Vector3.ZERO,current,peer,0):
						free = false
		if free:
			return {"position":p,"progress":distance,"heading":heading}
	return {}


static func _set_progress(actor: Dictionary,path: Dictionary,progress: float) -> void:
	if path.graph:
		actor.nav_progress = progress
	else:
		actor.route_progress = progress


static func _state(actor: Dictionary,request: Dictionary,speed: float) -> String:
	var old: String = actor.get("locomotion","idle")
	if request.seating:
		return "activity"
	if request.turn and speed<.14:
		return "turn"
	if speed<STOP_SPEED:
		return "yield" if request.speed>.15 and not request.held else "idle"
	if request.recovery:
		return "recover"
	if request.desired.length()+.12 < speed or speed<.29 and old in ["walk","stop"]:
		return "stop"
	if speed<.32 and old!="walk":
		return "start"
	return "walk"


func _prefer(actor: Dictionary,path: Dictionary,p: Vector3,velocity: Vector3,profile: Vector2,delta: float) -> Dictionary:
	var points: PackedVector3Array = path.points
	var lengths: PackedFloat32Array = path.lengths
	var travel: float = path.progress
	var remaining := maxf(0.0,lengths[-1]-travel)
	var speed: float = actor.speed
	var ride: bool = actor.kind=="cycle"
	var full_stop := sqrt(2.0*WALK_BRAKING*_flat(p-points[-1]).length())
	var maximum := minf(speed,full_stop) if remaining<1.7 else speed
	var ahead := clampf(.46+velocity.length()*.38,.46,1.30)
	var reference := SiteMotion.route_position(points,lengths,minf(lengths[-1],travel+ahead))
	var first := _flat(SiteMotion.route_position(points,lengths,minf(lengths[-1],travel+ahead*.55)) 		-SiteMotion.route_position(points,lengths,travel))
	var later := _flat(SiteMotion.route_position(points,lengths,minf(lengths[-1],travel+ahead*1.65))-reference)
	if first.length_squared()>.005 and later.length_squared()>.005:
		var turn := absf(first.signed_angle_to(later,Vector3.UP))
		var curvature := turn/maxf(ahead,.01)
		if curvature>.0001:
			maximum = minf(maximum,minf(1.9/curvature,sqrt(1.35/curvature)))
	var heading: float = actor.heading
	var toward := _flat(reference-p)
	var waiting: bool = path.graph and float(actor.get("nav_wait",0.0))>0.0
	var seating: bool = path.graph and actor.has("nav_seat_target")
	if seating:
		reference = actor.nav_seat_target
		toward = _flat(reference-p)
		maximum = minf(.39,toward.length()*2.5)
	elif waiting:
		maximum = 0.0
	if remaining<.10 and toward.length()<.09 and not seating:
		maximum = 0.0
	var aim := _bearing(toward) if toward.length_squared()>.00003 else heading
	if is_nan(aim):
		aim = 0.0
	if is_nan(heading):
		heading = aim
	if seating and toward.length()<.10:
		aim = float(actor.get("nav_seat_heading",aim))
	var mismatch := absf(angle_difference(heading,aim))
	var turning := mismatch>(.48 if ride else .87) and maximum>.04
	if turning:
		maximum *= 1.0-smoothstep(.45,1.20,mismatch)
	var desired := toward.normalized()*maximum
	var braking := WALK_BRAKING if desired.length()<velocity.length() else WALK_ACCELERATION
	var accelerated := velocity.move_toward(desired,braking*delta)
	if maximum<=.001 and velocity.length()<STOP_SPEED:
		accelerated = Vector3.ZERO
	return {"position":p,"desired":accelerated,"preferred":desired,"heading":heading,"shape":profile,
		"speed":maximum,"target":reference,"aim":aim,"path":path,"travel":travel,"width":_width(path),
		"turn":turning,"held":waiting and not seating,"seating":seating,"recovery":false,"ground":p.y}


static func _nearby(id: int,p: Vector3,cells: Dictionary,requests: Dictionary) -> Array[int]:
	var result: Array[int] = []
	var cell := _cell(p)
	for x in range(-3,4):
		for z in range(-3,4):
			for other: int in cells.get(cell+Vector2i(x,z),[]):
				if id==other:
					continue
				var separation: Vector3 = requests[other].position-p
				if absf(separation.y)<.49 and separation.length_squared()<39.0:
					result.append(other)
	return result


func _yield_in_single_file(id: int,actor: Dictionary,request: Dictionary,requests: Dictionary) -> void:
	var yielding: int = actor.get("narrow_yield",-1)
	if request.held or request.seating:
		return
	var p: Vector3 = request.position
	var direction := _forward(request.heading)
	if yielding>=0:
		# The visitor turns around during recovery. Measure passing along the
		# direction in which the visitors originally met.
		var approach: Vector3 = actor.narrow_approach
		var gap: Vector3 = requests[yielding].position-p if requests.has(yielding) else Vector3.INF
		if absf(gap.y)>=.49 or _flat(gap).dot(approach)<-1.15:
			actor.erase("narrow_yield")
			actor.erase("narrow_approach")
			yielding = -1
	if yielding < 0:
		for other: int in request.near:
			var peer: Dictionary = requests[other]
			if other>=id or not is_finite(minf(request.width,peer.width)):
				continue
			if minf(request.width,peer.width) > (request.shape.x+peer.shape.x)*2.0+.24:
				continue
			var gap := _flat(peer.position-p)
			if gap.length()>4.0 or gap.dot(direction)<.0 or direction.dot(_forward(peer.heading))>-.6:
				continue
			var across := absf(gap.dot(Vector3(-direction.z,0,direction.x)))
			if across < request.shape.x+peer.shape.x+.28:
				yielding = other
				actor.narrow_yield = other
				actor.narrow_approach = direction
				break
	if yielding<0:
		return
	var path: Dictionary = request.path
	var behind := maxf(0.0,float(path.progress)-.95)
	var reverse := SiteMotion.route_position(path.points,path.lengths,behind)
	var offset := _flat(reverse-p)
	var peer: Dictionary = requests[yielding]
	if minf(request.width,peer.width) <= (request.shape.x+peer.shape.x)*2.0+.24 and offset.length() > .12 and actor.kind!="cycle":
		request.recovery = true
		request.aim = _bearing(offset)
		request.speed = minf(.62,sqrt(2.0*WALK_BRAKING*offset.length()))
		request.turn = absf(angle_difference(request.heading,request.aim))>.52
		request.desired = Vector3.ZERO if request.turn else offset.normalized()*request.speed
	else:
		request.desired = Vector3.ZERO
		request.held = true


static func _clear(gap: Vector3,relative: Vector3,one: Dictionary,two: Dictionary,horizon: float) -> bool:
	var initial := _flat(gap)
	var velocity := _flat(relative)
	var t := clampf(-initial.dot(velocity)/maxf(velocity.length_squared(),.000001),0.0,horizon)
	var closest := initial+velocity*t
	var normal := closest.normalized()
	var extent: float = one.shape.x+two.shape.x
	extent += float(one.shape.y)*absf(normal.dot(_forward(one.heading))) 		+ float(two.shape.y)*absf(normal.dot(_forward(two.heading)))
	# A bicycle's wheelbase swings sideways while its heading changes. Reserve
	# that swept reach and space for the handlebars during the maneuver.
	if one.shape.y>.30 or two.shape.y>.30:
		extent += .067
	if closest.length_squared()>=(extent-.005)*(extent-.005):
		return true
	# An overlapping spawn may separate, but it may never deepen the contact.
	return t <= .0001 and initial.dot(velocity)>.002


func _resolve(id: int,actor: Dictionary,r: Dictionary,requests: Dictionary,accepted: Dictionary,
		space: PhysicsDirectSpaceState3D,delta: float) -> Vector3:
	var base: Vector3 = r.desired
	if base.length_squared()<.000001:
		return Vector3.ZERO
	var p: Vector3 = r.position
	var speed := base.length()
	var desired_heading := _bearing(base)
	var best := Vector3.ZERO
	var best_score := 0.0
	var rewind := 1.28 if r.recovery else .58
	var edge: float = maxf(.04,r.width*.5-r.shape.x-.045) if is_finite(r.width) else .83
	var old_path_offset := -1.0
	for scale in [1.0,.62,.26]:
		for offset: float in CANDIDATES:
			if actor.kind=="cycle" and absf(offset)>.35 or r.recovery and absf(offset)>.67:
				continue
			var velocity := _forward(desired_heading+offset)*speed*float(scale)
			if absf(angle_difference(r.heading,_bearing(velocity))) > (1.03 if actor.kind=="cycle" else 1.31):
				continue
			var score := float(scale)*(1.0-.36*absf(offset)) + (.024 if offset>.01 else 0.0)
			if score <= best_score:
				continue
			var valid := true
			for other: int in r.near:
				var peer: Dictionary = requests[other]
				var gap: Vector3 = peer.position-p
				var moving_peer: Vector3 = accepted.get(other,Vector3.ZERO)
				if not _clear(gap,moving_peer-velocity,r,peer,delta):
					valid = false
					break
				var prediction: Vector3 = peer.desired
				if other > id or peer.get("held",false):
					prediction *= .42
				if not _clear(gap,prediction-velocity,r,peer,HORIZON):
					# Shorten the prediction horizon for a walker already going around the conflict.
					if absf(offset)<.27 or not _clear(gap,prediction-velocity,r,peer,.62):
						valid = false
						break
			if not valid:
				rejected_neighbours += 1
				continue
			var target := p+velocity*delta
			if not r.seating:
				var on_path := _project(r.path,target,rewind,1.30)
				if on_path.y > edge*edge:
					if old_path_offset < 0.0:
						old_path_offset = _project(r.path,p,rewind,1.30).y
					if on_path.y > old_path_offset+.000001:
						continue
			var height := _ground_step(space,p,target,r.heading,r.shape,actor.kind,r.seating)
			if not is_finite(height):
				rejected_static += 1
				continue
			r.ground = height
			best = velocity
			best_score = score
			if score >= 1.0:
				return best
	return best


func _capsule(radius: float,height: float) -> CapsuleShape3D:
	var key := Vector2i(ceili(radius*100),ceili(height*100))
	if not shape_cache.has(key):
		var shape := CapsuleShape3D.new()
		shape.radius = key.x*.01
		shape.height = maxf(2.0*shape.radius,key.y*.01)
		shape_cache[key] = shape
	return shape_cache[key]


func _ground_step(space: PhysicsDirectSpaceState3D,origin: Vector3,to: Vector3,heading: float,
		profile: Vector2,kind: String,sitting: bool) -> float:
	if not space:
		return to.y
	var height := to.y
	if not sitting:
		var limit := .29 if kind=="walk" else .19
		floor_query.from = to+Vector3.UP*limit
		floor_query.to = to-Vector3.UP*(limit+.06)
		var floor := space.intersect_ray(floor_query)
		if floor.is_empty() or float(floor.normal.y)<(.61 if kind in ["walk","dog"] else .87):
			return INF
		height = floor.position.y
	var step := Vector3(to.x,height,to.z)-origin
	var query := body_query
	var basis := Basis.IDENTITY
	var lift := .93
	if profile.y>.1:
		query.shape = _capsule(profile.x,2.0*(profile.x+profile.y))
		basis = Basis(Vector3.UP,-heading)*Basis(Vector3.BACK,PI/2)
		lift = .34 if kind=="dog" else .45 if kind=="cycle" else .52
	else:
		query.shape = _capsule(profile.x,1.04)
	query.transform = Transform3D(basis,origin+Vector3.UP*lift)
	query.motion = step
	query.margin = .012
	var sweep := space.cast_motion(query)
	if sweep.size()==2 and sweep[0]<.997:
		return INF
	# When a body started with a tiny contact, cast_motion alone ignores it.
	query.motion = Vector3.ZERO
	query.transform.origin += step
	if not space.intersect_shape(query,1).is_empty():
		return INF
	return height
