extends RefCounted

# The baker samples the shared web ride cycle. These transforms articulate its
# fitted steel crown, chains and gondolas at the same pose the passenger sees.
var data: Dictionary = {}
var pieces: Dictionary = {}
var gondolas := 18
var suspension: Dictionary = {}
var rider: Dictionary = {}
var clock := 0.0
var seat := -1
var queued := false
var exiting := false
var active := false
var landed := false
var completed_cycles := 0
var pivot := Vector3.ZERO
var anchor := Vector3.ZERO

func configure(source: Variant, bindings: Dictionary, meshes: Dictionary, keep_cycle := false) -> void:
	if not keep_cycle or data.is_empty():
		clock = 0.0
		completed_cycles = 0
		active = false
	data = source if source is Dictionary else {}
	pieces.clear()
	leave()
	if data.is_empty():
		return
	gondolas = int(data.get("gondolas",18))
	suspension = data.get("suspension",{})
	rider = data.get("rider",{})
	pivot = point(data.pivot)
	if data.anchor != null:
		anchor = point(data.anchor)
	for key in bindings:
		if key.begins_with("Desktop_Swing_"):
			var group: Array = []
			for id in bindings[key]:
				if meshes.has(id):
					group.append(meshes[id])
			pieces[key] = group
	_animate()

func point(p: Array) -> Vector3:
	return Vector3(float(p[0]),float(p[1]),float(p[2]))

func nearby(feet: Vector3) -> bool:
	return not data.is_empty() and data.anchor != null and absf(feet.y-anchor.y) < 0.9 and feet.distance_to(anchor) <= 2.6

func docked() -> bool:
	return clock < float(data.boarding) or clock >= float(data.duration)-float(data.unload)

func label(feet: Vector3) -> String:
	if seat >= 0:
		return "Leave swings" if docked() else ("Cancel exit request" if exiting else "Exit at the next stop")
	if queued:
		return "Cancel boarding"
	if nearby(feet):
		return "Board Tower swings" if docked() else "Queue for Tower swings"
	return ""

func interact(feet: Vector3) -> void:
	if seat >= 0:
		if docked():
			leave()
		else:
			exiting = not exiting
	elif queued:
		queued = false
	elif nearby(feet):
		if docked():
			_board()
		else:
			queued = true

func _board() -> void:
	var relative := anchor - pivot
	var azimuth := atan2(relative.z,relative.x) - float(data.angle) - _rotation(pose())
	seat = posmod(roundi(azimuth*gondolas/TAU),gondolas)
	queued = false
	exiting = false
	landed = false
	if not active:
		# A visitor at the stationary roof platform can board immediately.
		clock = maxf(0.0,float(data.boarding)-4.0)
		active = true

func leave() -> void:
	seat = -1
	exiting = false
	queued = false

func advance(delta: float, feet: Vector3, continuous := false) -> void:
	landed = false
	if data.is_empty():
		return
	if continuous:
		active = true
	if active:
		clock = minf(clock+delta,float(data.duration))
		if seat >= 0 and (clock >= float(data.duration) or exiting and docked()):
			leave()
			landed = true
		if clock >= float(data.duration):
			clock = 0.0
			completed_cycles += 1
			active = false
		_animate()
	if queued:
		if not nearby(feet):
			queued = false
		elif docked():
			_board()

func pose() -> Vector4:
	var frames: Array = data.frames
	var index := clampf(clock/float(data.interval),0.0,frames.size()-1)
	var lo := floori(index)
	var frame: Array = frames[lo]
	var next: Array = frames[mini(lo+1,frames.size()-1)]
	return Vector4(
		lerpf(frame[0],next[0],index-lo),lerpf(frame[1],next[1],index-lo),
		lerpf(frame[2],next[2],index-lo),lerpf(frame[3],next[3],index-lo))

func view_heading() -> float:
	return float(data.angle)+_rotation(pose())+TAU*seat/gondolas+PI/2

func _rotation(at: Vector4) -> float:
	return at.w + completed_cycles * float(data.frames.back()[3])

func eye() -> Vector3:
	var at := pose()
	var angle := view_heading()-PI/2
	var radius := at.y + float(rider.get("across",0.0))
	var along := float(rider.get("along",0.0))
	return pivot + Vector3(cos(angle)*radius-sin(angle)*along,
		at.z+float(rider.get("height",1.18)),sin(angle)*radius+cos(angle)*along)

func _animate() -> void:
	var at := pose()
	var rest: Array = data.frames[0]
	var angle := _rotation(at)
	var spin := Basis(Vector3.UP,-angle)
	var rise := Vector3(0,at.x-float(rest[0]),0)
	_set_pose("Desktop_Swing_Crown/crown", Transform3D(spin,pivot+rise-spin*pivot))
	var eyes: Array = suspension.get("eyes",[[-0.22,0.0],[0.22,0.0]])
	var crown_drop := float(suspension.get("crownDrop",0.074))
	var seat_anchor := float(suspension.get("seatAnchor",0.31))
	for i in range(gondolas):
		var rest_angle := float(data.angle)+TAU*i/gondolas
		var heading := rest_angle+angle
		var radial := Vector3(cos(heading),0,sin(heading))
		var seat_offset := radial*(at.y-float(rest[1]))+Vector3(0,at.z-float(rest[2]),0)
		_set_pose("Desktop_Swing_Seat/%d" % i,Transform3D(spin,pivot+seat_offset-spin*pivot))
		for link in range(eyes.size()):
			var r := float(data.attach)+float(eyes[link][0])
			var along := float(eyes[link][1])
			var rest_eye := pivot+Vector3(cos(rest_angle)*r-sin(rest_angle)*along,
				float(rest[0])-crown_drop,sin(rest_angle)*r+cos(rest_angle)*along)
			var eye_now := pivot+radial*r+Vector3(-radial.z*along,at.x-crown_drop,radial.x*along)
			var chain := radial*(at.y-float(data.attach))+Vector3(0,at.z+seat_anchor+crown_drop-at.x,0)
			var align := Basis(Quaternion(Vector3.DOWN,chain.normalized()))
			var extend := Basis.from_scale(Vector3(1,chain.length()/absf(float(rest[2])+seat_anchor+crown_drop-float(rest[0])),1))
			var frame := align*extend*spin
			var key: String = ["-0.22","0.22"][link] if suspension.is_empty() else str(link)
			_set_pose("Desktop_Swing_Chain/%d/%s" % [i,key],Transform3D(frame,eye_now-frame*rest_eye))

func _set_pose(name: String, transform: Transform3D) -> void:
	for mesh in pieces.get(name,[]):
		mesh.transform = transform
