extends RefCounted

const SwingChain := preload("res://swing_chain.gd")

# The baker samples the shared web ride cycle. These transforms articulate its
# fitted steel crown, chains and gondolas at the same pose the passenger sees.
var data: Dictionary = {}
var pieces: Dictionary = {}
var lighting := preload("res://swing_lighting.gd").new()
var chain_mesh: ArrayMesh
var gondolas := 18
var suspension: Dictionary = {}
var rider: Dictionary = {}
var direction := 1
var crown_drop := 0.074
var seat_anchor := 0.31
var companion_frames: Array[Transform3D] = []
var public_seat_frames: Array[Transform3D] = []
var companion_wind := 0.0
var clock := 0.0
var seat := -1
var boarded_at := 0.0
var brace_start := Vector2.ZERO
var queued := false
var exiting := false
var active := false
var landed := false
var completed_cycles := 0
var pivot := Vector3.ZERO
var anchor := Vector3.ZERO

func configure(parent: Node3D, source: Variant, bindings: Dictionary, meshes: Dictionary, keep_cycle := false) -> void:
	if not keep_cycle or data.is_empty():
		clock = 0.0
		completed_cycles = 0
		active = false
	data = source if source is Dictionary else {}
	pieces.clear()
	chain_mesh = null
	public_seat_frames.clear()
	lighting.configure(parent)
	leave()
	if data.is_empty():
		return
	_fit_brace_timing()
	gondolas = int(data.get("gondolas",18))
	suspension = data.get("suspension",{})
	rider = data.get("rider",{})
	direction = int(data.get("direction",1))
	crown_drop = float(suspension.get("crownDrop",0.074))
	seat_anchor = float(suspension.get("seatAnchor",0.31))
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
	_fit_chains()
	_fit_lighting()
	_animate()

func _fit_brace_timing() -> void:
	var boarding := float(data.boarding)
	# Legacy bakes without wind samples use the shared ride cycle.
	brace_start = Vector2(boarding+4.5,float(data.duration)-float(data.unload)-26.0)
	var frames: Array = data.frames
	if frames.is_empty() or frames[0].size() < 5:
		return
	var interval := float(data.interval)
	var moving := false
	var cruising := false
	for i in frames.size():
		var wind := float(frames[i][4])
		if not moving and wind > .0001:
			moving = true
			# The rider braces just before the chairs start to tilt on ascent.
			brace_start.x = maxf(boarding,float(i)*interval-.875)
		if cruising and wind < .9999:
			brace_start.y = float(i-1)*interval
			break
		cruising = cruising or wind >= .9999

func _fit_chains() -> void:
	var rest: Array = data.frames[0]
	var length := Vector2(float(rest[1])-float(data.attach),float(rest[0])-float(rest[2])-seat_anchor-crown_drop).length()
	if length < .3:
		return
	chain_mesh = SwingChain.build(length)
	for key: String in pieces:
		if not key.begins_with("Desktop_Swing_Chain/") or pieces[key].is_empty():
			continue
		var mesh: MeshInstance3D = pieces[key][0]
		mesh.mesh = chain_mesh
		mesh.set_surface_override_material(0,null)
		for i in range(1,pieces[key].size()):
			pieces[key][i].hide()

func _fit_lighting() -> void:
	var zero: Array = data.frames[0]
	var rest := Vector4(zero[0],zero[1],zero[2],zero[3])
	var attach := float(data.attach)
	var half_spacing := absf(float(rider.get("across",.28)))
	var eyes: Array = suspension.get("eyes",[[-0.22,0.0],[0.22,0.0]])
	var crown := "Desktop_Swing_Crown/crown"
	if pieces.has(crown):
		var top := rest
		for frame: Array in data.frames:
			if float(frame[0]) > top.x:
				top = Vector4(frame[0],frame[1],frame[2],frame[3])
		var fill_height := top.x+2.45
		lighting.fit_tower_fills(pivot+Vector3.UP*fill_height,attach*1.25,top.y,fill_height-top.z,direction)
	for i in gondolas:
		var azimuth := _azimuth(i)
		var radial := _radial(azimuth)
		var forward := _radial(azimuth+direction*PI/2)
		var centre := _seat_center(rest,azimuth)
		var seat_binding := "Desktop_Swing_Seat/%d" % i
		var colour := i % lighting.PALETTE.size()
		if pieces.has(crown):
			var at := pivot+radial*(attach-.24)+Vector3.UP*(rest.x-.092)
			lighting.add_fixture(crown,"TrussDownlight",at,Vector3.DOWN,Vector3(.34,.16,.10),colour,Vector3(6.2,31,.46))
		if not pieces.has(seat_binding):
			continue
		for side in [-1,1]:
			# Behind the raked shell. A shallow rearward tilt shows the lens from the following chair.
			var back := centre+radial*(float(side)*half_spacing)-forward*.405+Vector3.UP*(.515-seat_anchor)
			lighting.add_fixture(seat_binding,"SeatBack",back,-forward+Vector3.DOWN*.78,
				Vector3(.28,.08,.055),colour,Vector3(4.2,24,.37))
		for link in eyes.size():
			var across := float(eyes[link][0])
			var along := float(eyes[link][1])
			if along < 0.0:
				continue
			var key: String = ["-0.22","0.22"][link] if suspension.is_empty() else str(link)
			var chain_binding := "Desktop_Swing_Chain/%d/%s" % [i,key]
			if not pieces.has(chain_binding):
				continue
			var lower := centre+radial*across+forward*along
			var eye := pivot+radial*(attach+across)+forward*along+Vector3.UP*(rest.x-crown_drop)
			var inward := -signf(across)*radial
			var axis := -forward*.62+inward*.28+Vector3.DOWN*.70
			# The lower clips illuminate the faces. One higher lens per chair marks the hanging chain.
			var low := lower.lerp(eye,.35)+inward*.063-forward*.025
			lighting.add_fixture(chain_binding,"ChainRiderLight",low,axis,Vector3(.09,.10,.10),
				2 if across*direction > 0 else 0,Vector3(3.8,38,1.06))
			if link%2 == i%2:
				var high := lower.lerp(eye,.61)+inward*.057
				lighting.add_fixture(chain_binding,"ChainMarker",high,Vector3.DOWN+inward*.52,
					Vector3(.076,.09,.085),colour,Vector3(2.6,29,.23))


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
	boarded_at = _absolute_clock()

func seated_seconds() -> float:
	return maxf(0.0,_absolute_clock()-boarded_at)

func _absolute_clock() -> float:
	return clock+completed_cycles*float(data.get("duration",0.0))

func leave() -> void:
	seat = -1
	exiting = false
	queued = false
	companion_frames.clear()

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
	return float(data.angle)+_rotation(pose())+TAU*seat/gondolas+direction*PI/2

func view_up() -> Vector3:
	var at := pose()
	return _bank(at,_azimuth(seat)+_rotation(at)) * Vector3.UP

func _rotation(at: Vector4) -> float:
	return at.w + completed_cycles * float(data.frames.back()[3])

func _azimuth(gondola: int) -> float:
	return float(data.angle)+TAU*gondola/gondolas

func _radial(angle: float) -> Vector3:
	return Vector3(cos(angle),0,sin(angle))

func _bank(at: Vector4, heading: float) -> Basis:
	var tilt := atan2(at.y-float(data.attach),at.x-at.z-seat_anchor-crown_drop)
	return Basis(_radial(heading+PI/2),tilt)

func _seat_center(at: Vector4, angle: float) -> Vector3:
	return pivot+_radial(angle)*at.y+Vector3.UP*(at.z+seat_anchor)

func eye() -> Vector3:
	var at := pose()
	var angle := _azimuth(seat)+_rotation(at)
	var across := -direction*absf(float(rider.get("across",0.0)))
	var along := float(rider.get("along",0.0))
	var height := float(rider.get("height",1.18))-seat_anchor
	return _seat_center(at,angle)+_bank(at,angle)*(_radial(angle)*across+Vector3.UP*height)+_radial(angle+direction*PI/2)*along

func _seat_frame(at: Vector4, rest: Vector4, target: int, source: int) -> Transform3D:
	var original := _azimuth(source)
	var heading := _azimuth(target)+_rotation(at)
	var basis := _bank(at,heading)*Basis(Vector3.UP,original-heading)
	return Transform3D(basis,_seat_center(at,heading)-basis*_seat_center(rest,original))

func _animate() -> void:
	var at := pose()
	var zero: Array = data.frames[0]
	var rest := Vector4(zero[0],zero[1],zero[2],zero[3])
	var angle := _rotation(at)
	var spin := Basis(Vector3.UP,-angle)
	var rise := Vector3(0,at.x-rest.x,0)
	_set_pose("Desktop_Swing_Crown/crown", Transform3D(spin,pivot+rise-spin*pivot))
	var eyes: Array = suspension.get("eyes",[[-0.22,0.0],[0.22,0.0]])
	public_seat_frames.resize(2*gondolas)
	for i in range(gondolas):
		var rest_angle := _azimuth(i)
		var heading := rest_angle+angle
		var seat_frame := _seat_frame(at,rest,i,i)
		_set_pose("Desktop_Swing_Seat/%d" % i,seat_frame)
		var bank := _bank(at,heading)
		var forward := _radial(heading+direction*PI/2)
		var basis := Basis(forward,bank*Vector3.UP,forward.cross(bank*Vector3.UP))
		var reference := _seat_center(at,heading)+forward*float(rider.get("along",-.08))
		var separation := absf(float(rider.get("across",.28)))
		for side in 2:
			var across := (2*side-1)*direction*separation
			public_seat_frames[2*i+side] = Transform3D(basis,reference+bank*(_radial(heading)*across+Vector3.UP*(.279-seat_anchor)))
		for link in range(eyes.size()):
			var across := float(eyes[link][0])
			var r := float(data.attach)+across
			var along := float(eyes[link][1])
			var offset := _radial(rest_angle+direction*PI/2)*along
			var rest_eye := pivot+_radial(rest_angle)*r+offset+Vector3.UP*(rest.x-crown_drop)
			var eye_now := pivot+rise+spin*(rest_eye-pivot)
			var lower := _seat_center(rest,rest_angle)+_radial(rest_angle)*across+offset
			var chain := seat_frame*lower-eye_now
			var align := Basis(Quaternion(Vector3.DOWN,chain.normalized()))
			var extend := Basis.from_scale(Vector3(1,chain.length()/lower.distance_to(rest_eye),1))
			var frame := align*extend*spin
			var key: String = ["-0.22","0.22"][link] if suspension.is_empty() else str(link)
			var binding := "Desktop_Swing_Chain/%d/%s" % [i,key]
			var fitted := Transform3D(frame,eye_now-frame*rest_eye)
			lighting.follow(binding,fitted)
			for mesh: MeshInstance3D in pieces.get(binding,[]):
				mesh.transform = Transform3D(frame,eye_now) if mesh.mesh == chain_mesh else fitted
	_animate_companions(at,rest)

func _animate_companions(at: Vector4, rest: Vector4) -> void:
	companion_frames.clear()
	if seat < 0:
		return
	companion_frames.append(_seat_frame(at,rest,seat,0))
	companion_frames.append(_seat_frame(at,rest,posmod(seat+direction,gondolas),0))
	var frames: Array = data.frames
	var sample := clampf(clock/float(data.interval),0.0,frames.size()-1)
	var lo := floori(sample)
	var wind := lerpf(frames[lo][4],frames[mini(lo+1,frames.size()-1)][4],sample-lo)
	var time := clock+completed_cycles*float(data.duration)
	companion_wind = wind*(0.94+0.16*sin(time*6.9)+0.08*sin(time*11.8))

func _set_pose(name: String, transform: Transform3D) -> void:
	lighting.follow(name,transform)
	for mesh in pieces.get(name,[]):
		mesh.transform = transform
