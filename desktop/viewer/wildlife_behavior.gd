extends RefCounted

const SiteMotion = preload("res://site_motion.gd")
var perches: Array[Dictionary] = []
var claimed: Dictionary = {}
var visitors: Dictionary = {}
var player := Vector3.INF

func configure(definitions: Array) -> void:
	perches.clear()
	claimed.clear()
	for perch in definitions:
		var routes: Array[Dictionary] = []
		for option in perch.options:
			var points := PackedVector3Array()
			for point in option.path:
				points.append(SiteMotion.point(point))
			if points.size() >= 2:
				routes.append({"to":int(option.to),"path":points})
		perches.append({"point":SiteMotion.point(perch.point),"kind":perch.get("kind","lawn"),"routes":routes})

func initialise(actor: Dictionary, entry: Dictionary, index: int, seed: int) -> void:
	var perch := int(entry.get("wildlifePerch",-1))
	if not entry.has("wildlifeTrail") and (perch < 0 or perch >= perches.size()):
		return
	var rng := RandomNumberGenerator.new()
	rng.seed = seed ^ ((index+1)*1690873)
	var at := .13+float(index%4)*.19
	var points: PackedVector3Array = actor.points
	var p: Vector3 = perches[perch].point if perch >= 0 else _point(points,at)
	var direction := points[1]-points[0] if perch >= 0 else _point(points,at+.01)-p
	actor.wild = {"p":p,"at":at,"perch":perch,"previous":-1,"rng":rng,
		"wait":.8+rng.randf()*5,"scan":0.0,"threat":Vector3.INF,"j":0,
		"path":PackedVector3Array(),"direction":direction.normalized(),
		"travel":0.0,"mode":"perch" if perch >= 0 else "watch"}
	if perch >= 0:
		claimed[perch] = int(claimed.get(perch,0))+1

func _threat(point: Vector3, radius: float, cell_width: float) -> Vector3:
	var height := Vector3.UP*1.05
	var result := Vector3.INF
	var best := radius*radius
	if player.is_finite():
		var distance := point.distance_squared_to(player+height)
		if distance < best:
			best = distance
			result = player
	var cell := Vector2i(floori(point.x/cell_width),floori(point.z/cell_width))
	for x in range(-2,3):
		for z in range(-2,3):
			for feet: Vector3 in visitors.get(cell+Vector2i(x,z),[]):
				var distance := point.distance_squared_to(feet+height)
				if distance < best:
					best = distance
					result = feet
	return result

static func _point(points: PackedVector3Array,t: float) -> Vector3:
	var u := t*float(points.size()-1)
	var first := floori(u)
	return points[first].lerp(points[mini(points.size()-1,first+1)],u-first)

func _choose(motion: Dictionary, points: PackedVector3Array, bird: bool, alarm: bool) -> void:
	var rng: RandomNumberGenerator = motion.rng
	if bird:
		var current := int(motion.perch)
		var best := -INF
		var next := -1
		for option in perches[current].routes:
			var to := int(option.to)
			if int(claimed.get(to,0)) > 0:
				continue
			var destination: Vector3 = perches[to].point
			var score := rng.randf()*4
			if alarm:
				score = destination.distance_to(motion.threat)*.64+maxf(0,destination.y-motion.p.y)*.46+score*.5
			elif perches[to].kind != perches[current].kind:
				score += 1.5
			if to == int(motion.previous):
				score -= 5
			if score > best:
				best = score
				next = to
				motion.path = option.path
		if next < 0:
			motion.wait = 2.5
			return
		motion.previous = current
		motion.perch = next
		claimed[current] = int(claimed.get(current,1))-1
		claimed[next] = int(claimed.get(next,0))+1
		motion.mode = "flee" if alarm else "fly"
	else:
		var from := float(motion.at)
		var to := rng.randf_range(.53,.97) if from < .5 else rng.randf_range(.03,.47)
		if alarm:
			to = .03 if points[0].distance_squared_to(motion.threat)>points[-1].distance_squared_to(motion.threat) else .97
		if absf(to-from) < .04:
			motion.wait = 2.4
			motion.mode = "hide"
			return
		var a := from*float(points.size()-1)
		var b := to*float(points.size()-1)
		var path := PackedVector3Array()
		for j in range(floori(minf(a,b))+1,ceili(maxf(a,b))):
			path.append(points[j])
		if b < a:
			path.reverse()
		path.insert(0,motion.p)
		path.append(_point(points,to))
		motion.path = path
		motion.at = to
		motion.mode = "retreat" if alarm else "forage"
	motion.j = 1

func advance(actor: Dictionary, delta: float, cell_width: float) -> void:
	var motion: Dictionary = actor.wild
	var bird := int(motion.perch) >= 0
	var rng: RandomNumberGenerator = motion.rng
	motion.scan = float(motion.scan)-delta
	if motion.scan <= 0:
		motion.scan = rng.randf_range(.31,.54)
		motion.threat = _threat(motion.p,2.6 if bird else 2.15,cell_width)
		if motion.path.is_empty() and motion.threat.is_finite() and motion.mode != "hide":
			motion.wait = 0.0
	if motion.path.is_empty():
		motion.wait = float(motion.wait)-delta
		if motion.wait > 0:
			return
		_choose(motion,actor.points,bird,motion.threat.is_finite())
	var speed := float(actor.speed)
	if motion.mode == "flee" or motion.mode == "retreat":
		speed = 5.2 if bird else 2.8 if actor.kind == "hare" else 2.18
	var budget := delta*speed
	while budget > 0.000001 and not motion.path.is_empty():
		var target: Vector3 = motion.path[motion.j]
		var offset: Vector3 = target-motion.p
		var length := offset.length()
		var step := minf(budget,length)
		if length > .000001:
			motion.direction = offset/length
			motion.p += motion.direction*step
			motion.travel = float(motion.travel)+step
		budget -= step
		if step+0.000001 < length:
			break
		motion.j = int(motion.j)+1
		if int(motion.j) < motion.path.size():
			continue
		var escaped: bool = motion.mode == "retreat"
		motion.path = PackedVector3Array()
		motion.mode = "perch" if bird else "hide" if escaped else "watch"
		motion.wait = rng.randf_range(4,17) if bird else rng.randf_range(2,5) if escaped else rng.randf_range(.75,4.15)
