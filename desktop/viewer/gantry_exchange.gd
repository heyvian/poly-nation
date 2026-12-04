extends RefCounted

# Motion comes from the same local gantry positions and timetable as the browser.
var data: Dictionary = {}
var phase: Dictionary = {}
var clock := 0.0
var pivot := Vector3.ZERO
var orientation := Basis.IDENTITY

func configure(clip: Dictionary, keep_time: bool) -> void:
	data = clip
	phase = {}
	if data.is_empty():
		return
	if not keep_time:
		clock = maxf(0.0,float(data.time))
	pivot = Vector3(data.pivot[0],data.pivot[1],data.pivot[2])
	orientation = Basis(Vector3.UP,-float(data.bearing))

func _rotate(p: Vector3, angle: float) -> Vector3:
	return p.rotated(Vector3.UP,-angle)

func _position(p: Array) -> Vector3:
	return Vector3(p[0],p[1],p[2])

func advance(delta: float, feet: Vector3) -> Dictionary:
	if data.is_empty():
		return {}
	if not _walker_in_dock(feet):
		clock += delta
	var at := fposmod(clock,float(data.duration))
	var phases: Array = data.phases
	var first := 0
	var last := phases.size()-1
	while first < last:
		var middle := (first+last) >> 1
		if at < float(phases[middle].end):
			last = middle
		else:
			first = middle+1
	phase = phases[first]
	var t := smoothstep(float(phase.start),float(phase.end),at)
	var start_angle: float = phase.from.gantry[3]
	var end_angle: float = phase.to.gantry[3]
	var travel := lerpf(start_angle,end_angle,t)
	var poses := {}
	for part in phase.from:
		var a: Array = phase.from[part]
		var p := _position(a)
		var heading: float = a[3]
		var stretch: float = a[4]
		var reach := float(a[5]) if a.size()>5 else 1.0
		var across := float(a[6]) if a.size()>6 else 1.0
		if part in phase.changed:
			var b: Array = phase.to[part]
			var end_heading: float = b[3]
			if part in phase.arc:
				var u := _rotate(p,-start_angle)
				var v := _rotate(_position(b),-end_angle)
				p = _rotate(u.lerp(v,t),travel)
				var offset := heading-start_angle
				heading = travel+offset+wrapf(end_heading-end_angle-offset,-PI,PI)*t
			else:
				p = p.lerp(_position(b),t)
				if part != "gantry":
					end_heading = heading+wrapf(end_heading-heading,-PI,PI)
				heading = lerpf(heading,end_heading,t)
			stretch = lerpf(stretch,float(b[4]),t)
			if b.size()>5:
				reach = lerpf(reach,float(b[5]),t)
			if b.size()>6:
				across = lerpf(across,float(b[6]),t)
		poses[part] = [p.x,p.y,p.z,heading,stretch,reach,across]
	if data.has("rig"):
		_fit_slings(poses)
	var result := {}
	for part in data.refs:
		var pose: Array = poses[part]
		var rest: Array = data.refs[part]
		var from_yaw := float(data.bearing)+float(rest[3])
		var to_yaw := float(data.bearing)+float(pose[3])
		var scale := Vector3(pose[5],pose[4],pose[6])
		# Form the relative rotation directly for rigid parts. Two absolute
		# rotations can leave a tiny residual translation at a distant site pivot.
		var spin := Basis(Vector3.UP, wrapf(from_yaw-to_yaw,-PI,PI))
		if scale != Vector3.ONE:
			spin = Basis(Vector3.UP,-to_yaw).scaled_local(scale)*Basis(Vector3.UP,from_yaw)
		result[part] = Transform3D(spin,pivot+orientation*_position(pose)-spin*(pivot+orientation*_position(rest)))
	return result

func _fit_slings(poses: Dictionary) -> void:
	var rig: Dictionary = data.rig
	var hook: Array = poses.hook
	var centre := _position(hook)
	var heading := float(hook[3])
	var radius := Vector2(centre.x,centre.z).length()
	var top := float(rig.head)+0.25*(radius-float(rig.roofInner))/(float(rig.tower)-float(rig.roofInner))-float(rig.topDrop)
	poses.spreader = [centre.x,top,centre.z,heading,1.0,1.0,1.0]
	for i in 4:
		var along := float(rig.pickupOffset)*(-1.0 if i < 2 else 1.0)
		var across := float(rig.jawHalfWidth)*(-1.0 if i%2 else 1.0)
		var shoe := centre+_rotate(Vector3(along,0.0,across),heading)
		var low := shoe.y+float(rig.socketTop)
		poses["shoe"+str(i)] = [shoe.x,shoe.y,shoe.z,heading,1.0,1.0,1.0]
		poses["pin"+str(i)] = [shoe.x,shoe.y,shoe.z,heading,1.0,1.0,0.06+0.94*float(hook[4])]
		poses["cable"+str(i)] = [shoe.x,low,shoe.z,heading,maxf(0.04,top+float(rig.cableTop)-low),1.0,1.0]

func _walker_in_dock(feet: Vector3) -> bool:
	if not phase.get("unload",false) or not feet.is_finite():
		return false
	var id := str(int(phase.bay))
	if not data.docks.has(id):
		return false
	var dock: Dictionary = data.docks[id]
	var local := _rotate(orientation.inverse()*(feet-pivot),-float(dock.angle))
	var radial := local.x-float(dock.foot)
	return absf(local.y-float(dock.y))<=0.8 and radial> -0.8 and radial<float(dock.length)+0.35 and \
		absf(local.z)<float(dock.halfWidth)+0.24

func boarding() -> bool:
	return phase.get("boarding",false)

func unloading() -> bool:
	return phase.get("unload",false)
