extends RefCounted

# Instanced parts keep the shared paths inhabited without giving each moving
# figure its own draw calls or physics body. Routes come from the fitted project.
const COATS := [Color("#a46150"),Color("#617798"),Color("#9c8757"),Color("#527963"),Color("#88697c"),Color("#c5ae80")]
const SKIN := [Color("#d9b28b"),Color("#ad7f62"),Color("#825f50"),Color("#c59a75"),Color("#e2be9c")]
const SHADE := Color("#414846")
const BLACK := Color("#252e33")
const OAT := Color("#e6dfcc")
const HAZEL := Color("#8b7257")
const EXPOSURE_SHADER := preload("res://visitor_exposure.gdshader")
const SHUTTER_SECONDS := 0.43
const SHUTTER_SAMPLES := 5
var actors: Array[Dictionary] = []
var batches: Dictionary = {}
var written: Dictionary = {}
var human_batches: Array[MultiMeshInstance3D] = []
var passengers: Array[Dictionary] = []
var solid_material: StandardMaterial3D
var exposure_material: ShaderMaterial
var exposing := false
var human_parts := false
var sample_id := -1
var bounds := AABB()
var time := 0.0
var winter := false

func configure(root: Node3D, definitions: Array, is_winter: bool, keep_time: bool) -> void:
	if not keep_time:
		time = 0.0
	var old := root.get_node_or_null("StudioPopulation")
	if old != null:
		root.remove_child(old)
		old.queue_free()
	actors.clear()
	batches.clear()
	human_batches.clear()
	bounds = AABB()
	winter = is_winter
	for entry in definitions:
		var points := PackedVector3Array()
		var distance := PackedFloat32Array()
		var total := 0.0
		for value in entry.path:
			var p := Vector3(float(value[0]),float(value[1]),float(value[2]))
			if not points.is_empty():
				var length := points[-1].distance_to(p)
				if length < 0.001:
					continue
				total += length
			bounds = bounds.expand(p) if not (points.is_empty() and actors.is_empty()) else AABB(p,Vector3.ZERO)
			points.append(p)
			distance.append(total)
		if points.size() < 2:
			continue
		var style := int(entry.style)
		actors.append({ "points": points, "lengths": distance, "total": total, "loop": entry.loop,
			"kind": entry.kind, "style": style, "speed": float(entry.speed), "origin": total*style/257.0,
			"heading": NAN, "appearance": entry.get("appearance",{}), "human": entry.kind in ["walk","chair","cycle"] })
	if actors.is_empty():
		return
	var root_node := Node3D.new()
	root_node.name = "StudioPopulation"
	root.add_child(root_node)
	var sphere := SphereMesh.new()
	sphere.radial_segments = 10
	sphere.rings = 5
	var cylinder := CylinderMesh.new()
	cylinder.radial_segments = 8
	cylinder.rings = 0
	cylinder.height = 1.0
	var tire := TorusMesh.new()
	tire.inner_radius = 0.43
	tire.outer_radius = 0.50
	tire.rings = 18
	tire.ring_segments = 6
	solid_material = StandardMaterial3D.new()
	solid_material.vertex_color_use_as_albedo = true
	solid_material.roughness = 0.79
	var humans := 0
	var bicycles := 0
	for actor in actors:
		humans += int(actor.human)
		bicycles += int(actor.kind == "cycle")
	for human in [false,true]:
		var count := humans*SHUTTER_SAMPLES if human else actors.size()-humans+bicycles
		for setup in [["body",sphere,14],["limb",cylinder,20],["tire",tire,2]]:
			var field := MultiMesh.new()
			field.transform_format = MultiMesh.TRANSFORM_3D
			field.use_colors = true
			field.use_custom_data = human
			field.mesh = setup[1]
			field.instance_count = count*int(setup[2])
			field.visible_instance_count = 0
			field.custom_aabb = bounds.grow(3.6)
			var batch := MultiMeshInstance3D.new()
			batch.multimesh = field
			batch.material_override = solid_material
			if setup[0] == "tire":
				batch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			root_node.add_child(batch)
			batches[("human_" if human else "")+setup[0]] = field
			if human:
				human_batches.append(batch)

func set_exposure(enabled: bool) -> void:
	exposing = enabled
	if exposure_material == null:
		exposure_material = ShaderMaterial.new()
		exposure_material.shader = EXPOSURE_SHADER
	for batch in human_batches:
		batch.material_override = exposure_material if enabled else solid_material
		batch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF if enabled else GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	for record in passengers:
		var node: MeshInstance3D = record.node
		node.material_override = exposure_material if enabled else null
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF if enabled else GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		node.set_instance_shader_parameter("shutter_override",-1.0)
		record.history.clear()
		for ghost in record.ghosts:
			ghost.hide()

func configure_passengers(names: Array, nodes: Dictionary) -> void:
	for record in passengers:
		var node: MeshInstance3D = record.node
		if is_instance_valid(node):
			node.material_override = null
			node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
			for ghost in record.ghosts:
				ghost.queue_free()
	passengers.clear()
	for name in names:
		if nodes.has(name):
			var node: MeshInstance3D = nodes[name]
			passengers.append({"node":node,"centre":node.get_aabb().get_center(),"ghosts":[],"history":[]})

func _part(shape: String, frame: Transform3D, at: Vector3, size: Vector3, color: Color, local := Basis.IDENTITY) -> void:
	if human_parts:
		shape = "human_"+shape
	var group: MultiMesh = batches[shape]
	var index: int = written.get(shape,0)
	group.set_instance_transform(index,frame * Transform3D(local.scaled_local(size),at))
	group.set_instance_color(index,color.srgb_to_linear())
	if human_parts and exposing:
		group.set_instance_custom_data(index,Color(float(sample_id),0,0,0))
	written[shape] = index+1

func _limb(frame: Transform3D, a: Vector3, b: Vector3, width: float, color: Color) -> void:
	var offset := b-a
	var length := offset.length()
	if length > 0.001:
		_part("limb",frame,(a+b)*0.5,Vector3(width,length,width),color,Basis(Quaternion(Vector3.UP,offset/length)))

func _body(frame: Transform3D, at: Vector3, size: Vector3, color: Color, angle := 0.0) -> void:
	_part("body",frame,at,size,color,Basis(Vector3.BACK,angle))

func _hair(frame: Transform3D, at: Vector3, appearance: Dictionary, style: int) -> void:
	var hair := Color.from_string(str(appearance.get("hair","")),HAZEL.darkened(0.32+style%4*0.13))
	var shape: String = appearance.get("hairStyle","short")
	_body(frame,at,Vector3(0.213,0.215 if shape == "curly" else 0.105 if shape == "cropped" else 0.16,0.19),hair)
	if shape == "long":
		_body(frame,at+Vector3(-0.071,-0.13,0),Vector3(0.107,0.32,0.193),hair)

func _person(frame: Transform3D, style: int, gait: float, appearance: Dictionary) -> void:
	var coat: Color = COATS[style%COATS.size()]
	var skin := Color.from_string(str(appearance.get("skin","")),SKIN[floori(style/7.0)%SKIN.size()])
	_body(frame,Vector3(0,1.12,0),Vector3(0.31,0.58,0.41),coat)
	_body(frame,Vector3(0.018,1.49,0),Vector3(0.205,0.25,0.183),skin)
	_hair(frame,Vector3(-0.010,1.55,0),appearance,style)
	for side in [-1,1]:
		var step := sin(gait)*float(side)
		var ankle := Vector3(step*0.245,0.065+maxf(0.0,cos(gait)*float(side))*0.11,side*0.101)
		var knee := Vector3(0.05+step*0.172,0.44,side*0.105)
		_limb(frame,Vector3(0,0.87,side*0.10),knee,0.146,SHADE)
		_limb(frame,knee,ankle,0.116,SHADE)
		_body(frame,ankle+Vector3(0.062,-0.016,0),Vector3(0.23,0.104,0.124),BLACK)
		var shoulder := Vector3(0,1.29,side*0.197)
		var hand := Vector3(-step*0.19+0.018,0.842,side*0.211)
		_limb(frame,shoulder,hand,0.105,coat)
		_body(frame,hand,Vector3(0.087,0.123,0.076),skin)
	var aid: Variant = appearance.get("aid")
	if aid != null:
		var handle := Vector3(0.14+sin(gait)*0.10,0.84,-0.26)
		var end := Vector3(handle.x+0.13,0.03,-0.29)
		var shaft := HAZEL.darkened(0.27) if aid == "cane" else Color("#91a4a6")
		var top := handle if aid == "cane" else handle+Vector3(-0.10,0.38,0)
		_limb(frame,end,top,0.035,shaft)
		_limb(frame,handle-Vector3(0.05,0,0),handle+Vector3(0.08,0,0),0.043,SHADE)
		if aid == "crutch":
			_limb(frame,top-Vector3(0.08,0,0),top+Vector3(0.086,0,0),0.044,SHADE)

func _wheel(frame: Transform3D, hub: Vector3, diameter: float, spin: float) -> void:
	_part("tire",frame,hub,Vector3(diameter,diameter,diameter),BLACK,Basis(Vector3.RIGHT,PI*0.5))
	for offset in [0.0,PI/2.0]:
		var ray := Vector3(cos(spin+offset),sin(spin+offset),0)*diameter*0.44
		_limb(frame,hub-ray,hub+ray,0.014,OAT)

func _rider(frame: Transform3D, style: int, cadence: float, chair: bool, appearance: Dictionary) -> void:
	var coat: Color = COATS[style%COATS.size()]
	var skin := Color.from_string(str(appearance.get("skin","")),SKIN[floori(style/7.0)%SKIN.size()])
	if not chair:
		var rear := Vector3(-0.61,0.34,0)
		var front := Vector3(0.62,0.34,0)
		var saddle := Vector3(-0.18,0.94,0)
		var crank := Vector3(-0.03,0.37,0)
		var mast := Vector3(0.46,0.83,0)
		if sample_id == -1 or sample_id == SHUTTER_SAMPLES-1:
			human_parts = false
			for pair in [[rear,saddle],[rear,crank],[crank,saddle],[saddle,mast],[mast,crank],[mast,front]]:
				_limb(frame,pair[0],pair[1],0.055,coat.lightened(0.16))
			for hub in [rear,front]:
				_wheel(frame,hub,0.69,-cadence*1.8)
			_limb(frame,mast,Vector3(0.43,1.025,0),0.032,SHADE)
			_limb(frame,Vector3(0.43,1.025,-0.24),Vector3(0.43,1.025,0.24),0.048,SHADE)
			human_parts = true
		_body(frame,Vector3(0.018,1.151,0),Vector3(0.27,0.48,0.375),coat,-0.62)
		_body(frame,Vector3(0.18,1.42,0),Vector3(0.225,0.22,0.19),skin)
		_body(frame,Vector3(0.17,1.51,0),Vector3(0.258,0.13,0.225),coat.lightened(0.22))
		for side in [-1,1]:
			var t := cadence+float(side)*PI/2.0
			var foot := crank+Vector3(cos(t)*0.153,sin(t)*0.153,side*0.15)
			var knee := Vector3(0.19+cos(t)*0.105,0.71+sin(t)*0.09,side*0.132)
			_limb(frame,saddle+Vector3(0,0.045,side*0.102),knee,0.14,SHADE)
			_limb(frame,knee,foot,0.105,SHADE)
			_limb(frame,Vector3(0.115,1.25,side*0.172),Vector3(0.43,1.025,side*0.238),0.095,coat)
	else:
		_body(frame,Vector3(-0.105,0.89,0),Vector3(0.32,0.51,0.387),coat)
		_body(frame,Vector3(-0.07,1.23,0),Vector3(0.208,0.238,0.187),skin)
		_hair(frame,Vector3(-0.09,1.30,0),appearance,style)
		for side in [-1,1]:
			_wheel(frame,Vector3(-0.12,0.32,side*0.289),0.65,-cadence)
			_body(frame,Vector3(0.38,0.108,side*0.215),Vector3(0.19,0.19,0.085),BLACK)
			_limb(frame,Vector3(-0.17,0.37,side*0.19),Vector3(0.39,0.23,side*0.213),0.06,SHADE)
			_limb(frame,Vector3(-0.13,0.99,side*0.187),Vector3(-0.12+sin(cadence)*0.18,0.59,side*0.28),0.105,coat)
			_limb(frame,Vector3(-0.12,0.63,side*0.102),Vector3(0.29,0.56,side*0.123),0.143,SHADE)
			_limb(frame,Vector3(0.29,0.56,side*0.123),Vector3(0.41,0.25,side*0.145),0.118,SHADE)

func _ground_animal(frame: Transform3D, kind: String, gait: float, style: int) -> void:
	if kind == "dog":
		var fur := HAZEL.lerp(OAT,style%6/9.0)
		var chest := fur.lerp(OAT,0.31)
		_body(frame,Vector3(-0.07,0.455,0),Vector3(0.70,0.27,0.255),fur)
		_body(frame,Vector3(0.20,0.445,0),Vector3(0.26,0.35,0.292),fur)
		_body(frame,Vector3(-0.30,0.443,0),Vector3(0.228,0.269,0.26),fur)
		_limb(frame,Vector3(0.22,0.49,0),Vector3(0.42,0.622,0),0.19,chest)
		_body(frame,Vector3(0.427,0.619,0),Vector3(0.255,0.214,0.192),fur,-0.10)
		_body(frame,Vector3(0.554,0.579,0),Vector3(0.21,0.116,0.132),chest)
		_body(frame,Vector3(0.646,0.593,0),Vector3(0.051,0.061,0.087),BLACK)
		var tail := Vector3(-0.58,0.569,sin(gait)*0.074)
		_limb(frame,Vector3(-0.37,0.49,0),tail,0.077,fur)
		_limb(frame,tail,tail+Vector3(-0.146,0.063,sin(gait)*0.062),0.045,fur)
		for side in [-1,1]:
			for along in [-0.272,0.195]:
				var step := sin(gait*1.39)*float(side)*signf(along)
				var joint := Vector3(along+0.034+step*0.083,0.214,side*0.115)
				var paw := Vector3(along+step*0.108,0.038+maxf(0.0,step)*0.051,side*0.118)
				_limb(frame,Vector3(along,0.405,side*0.095),joint,0.086,fur)
				_limb(frame,joint,paw,0.048,chest)
			_body(frame,Vector3(0.39,0.611,side*0.105),Vector3(0.11,0.161,0.060),HAZEL,0.34)
			_body(frame,Vector3(0.482,0.662,side*0.085),Vector3(0.029,0.030,0.024),BLACK)
		return
	var hare := kind == "hare"
	var fur := OAT.lerp(Color("#f4f5ef"),0.7) if winter and hare else HAZEL.lerp(OAT,0.22 if hare else 0.06)
	var hop := maxf(0.0,sin(gait))*(0.135 if hare else 0.075)
	_body(frame,Vector3(-0.046,0.17+hop,0),Vector3(0.39 if hare else 0.29,0.239,0.21),fur,0.12)
	_body(frame,Vector3(0.14,0.235+hop,0),Vector3(0.19,0.176,0.148),fur)
	if hare:
		_body(frame,Vector3(-0.24,0.17+hop,0),Vector3(0.114,0.10,0.103),OAT)
	else:
		_body(frame,Vector3(-0.23,0.35+hop,sin(gait)*0.029),Vector3(0.135,0.38,0.138),HAZEL,0.44)
	for side in [-1,1]:
		var ear := Vector3(0.105,0.307+hop,side*0.052)
		_body(frame,ear+Vector3(-0.032,0.088 if hare else 0.016,0),Vector3(0.055,0.23 if hare else 0.09,0.046),fur,0.23)
		_body(frame,Vector3(-0.10,0.071+hop,side*0.081),Vector3(0.20,0.093,0.096),fur)

func _bird(frame: Transform3D, goose: bool, gait: float) -> void:
	var size := 1.0 if goose else 0.59
	_body(frame,Vector3.ZERO,Vector3(0.67,0.27,0.36)*size,HAZEL if goose else BLACK)
	_body(frame,Vector3(-0.01,-0.069*size,0),Vector3(0.49,0.143,0.29)*size,OAT)
	_body(frame,Vector3(-0.40*size,0.016,0),Vector3(0.35,0.064,0.18)*size,BLACK)
	if goose:
		_limb(frame,Vector3(0.197,0.064,0),Vector3(0.57,0.184,0),0.10,BLACK)
	var head := Vector3(0.565,0.182,0) if goose else Vector3(0.204,0.078,0)
	_body(frame,head,Vector3(0.135,0.124,0.108)*size,BLACK)
	if goose:
		_body(frame,head+Vector3(0,-0.013,0),Vector3(0.109,0.058,0.115),OAT)
	for side in [-1,1]:
		var flap := sin(gait*(0.69 if goose else 1.0)) * 0.82
		var root := Vector3(0.10,0.03,0.12*side)*size
		var wing := Basis(Vector3.RIGHT,-float(side)*flap)
		_part("body",frame,root+wing*Vector3(-0.074,0,0.30*side)*size,Vector3(0.34,0.07,0.67)*size,HAZEL if goose else Color("#dce4df"),wing)
		_part("body",frame,root+wing*Vector3(-0.17,-0.016,0.59*side)*size,Vector3(0.224,0.045,0.40)*size,BLACK,wing)

func _place(actor: Dictionary, delta: float, observer: Vector3) -> Transform3D:
	var points: PackedVector3Array = actor.points
	var lengths: PackedFloat32Array = actor.lengths
	var total: float = actor.total
	var travelled: float = actor.origin+time*actor.speed-float(actor.get("spacing_delay",0.0))
	var position := fposmod(travelled,total if actor.loop else 2.0*total)
	var returning := position > total
	if returning:
		position = 2.0*total-position
	var lo := 0
	var hi := lengths.size()-1
	while hi-lo > 1:
		var middle := (hi+lo)>>1
		if lengths[middle] <= position:
			lo = middle
		else:
			hi = middle
	var direction := points[hi]-points[lo]
	var p := points[lo]+direction*((position-lengths[lo])/(lengths[hi]-lengths[lo]))
	if p.distance_squared_to(observer)>280.0*280.0:
		return Transform3D(Basis.IDENTITY,Vector3.INF)
	var heading := float(actor.heading)
	if Vector2(direction.x,direction.z).length_squared() > 0.00001:
		var target := atan2(direction.z,direction.x)+(PI if returning else 0.0)
		heading = target if is_nan(heading) else lerp_angle(heading,target,1.0-exp(-delta*10.0))
	if is_nan(heading):
		heading = 0.0
	actor.heading = heading
	var height := 1.0
	var width := 1.0
	if actor.kind == "walk":
		height = float(actor.appearance.get("h",1.58))/1.67
		width = float(actor.appearance.get("w",0.58))/0.58
	return Transform3D(Basis(Vector3.UP,-heading).scaled_local(Vector3(1,height,width)),p)

func _advance_passengers(people: bool) -> void:
	if not exposing:
		return
	for record in passengers:
		var node: MeshInstance3D = record.node
		var history: Array = record.history
		var ghosts: Array = record.ghosts
		if not people:
			history.clear()
			for ghost in ghosts:
				ghost.hide()
			continue
		var pose := node.transform
		if history.is_empty() or time-float(history[-1][0]) >= 0.05:
			history.append([time,pose])
		while history.size() > 2 and float(history[1][0]) < time-SHUTTER_SECONDS:
			history.pop_front()
		var first: Transform3D = history[0][1]
		if first.is_equal_approx(pose):
			node.set_instance_shader_parameter("shutter_override",-1.0)
			for ghost in ghosts:
				ghost.hide()
			continue
		node.set_instance_shader_parameter("shutter_override",float(SHUTTER_SAMPLES-1))
		for sample in SHUTTER_SAMPLES-1:
			if sample >= ghosts.size():
				var copy := MeshInstance3D.new()
				copy.mesh = node.mesh
				copy.material_override = exposure_material
				copy.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				node.get_parent().add_child(copy)
				copy.set_instance_shader_parameter("shutter_override",float(sample))
				ghosts.append(copy)
			var ghost: MeshInstance3D = ghosts[sample]
			var target := time-SHUTTER_SECONDS*(1.0-float(sample)/(SHUTTER_SAMPLES-1))
			var earlier: Array = history[0]
			var later: Array = [time,pose]
			for entry in history:
				if float(entry[0]) > target:
					later = entry
					break
				earlier = entry
			var from: Transform3D = earlier[1]
			var to: Transform3D = later[1]
			var trailing := from
			if float(earlier[0]) < float(later[0]):
				var blend := clampf(inverse_lerp(float(earlier[0]),float(later[0]),target),0.0,1.0)
				trailing = from.interpolate_with(to,blend)
			var centre: Vector3 = record.centre
			var distance := (pose*centre).distance_to(trailing*centre)
			ghost.transform = pose.interpolate_with(trailing,minf(1.0,1.55/maxf(0.01,distance)))
			ghost.show()

func advance(delta: float, observer: Vector3, people: bool, wildlife: bool) -> void:
	time += delta
	_advance_passengers(people)
	if batches.is_empty():
		return
	written.clear()
	var positions: Array[Vector3] = []
	for actor in actors:
		positions.append(actor.get("last_position",Vector3.INF))
	for id in actors.size():
		var actor := actors[id]
		if not (people if actor.human else wildlife):
			continue
		var frame := _place(actor,delta,observer)
		if not frame.origin.is_finite():
			continue
		if actor.human:
			# Approach more slowly when someone occupies the same lane or crosses ahead.
			var advance := frame.basis.x.normalized()
			var offset := Vector3.ZERO
			for other in positions.size():
				if other == id or not actors[other].human or not positions[other].is_finite():
					continue
				var gap := positions[other]-frame.origin
				var forward := gap.dot(advance)
				var side := gap.dot(frame.basis.z)
				if absf(gap.y) > 0.40 or gap.length_squared() > 0.92*0.92:
					continue
				if forward > 0.06 and absf(side) < 0.39:
					actor.spacing_delay = float(actor.get("spacing_delay",0.0))+delta*float(actor.speed)*0.58
				if gap.length_squared() < 0.60*0.60:
					offset += frame.basis.z*(-0.15 if side >= 0.0 else 0.15)
			frame.origin += offset.limit_length(0.23)
			actor.last_position = frame.origin
		var gait_speed := 11.1 if actor.kind == "walk" else 6.8
		var gait := (time*float(actor.speed)+float(actor.origin)-float(actor.get("spacing_delay",0.0)))*gait_speed
		var style := int(actor.style)
		if actor.human:
			human_parts = true
			var previous := positions[id]
			var trail := Vector3.ZERO
			if exposing and previous.is_finite() and delta > 0.0 and delta < 0.55:
				var step := frame.origin-previous
				if step.length() < 5.0*delta:
					trail = (step*SHUTTER_SECONDS/delta).limit_length(1.55)
			var moving := trail.length_squared() > 0.0003
			for sample in (SHUTTER_SAMPLES if moving else 1):
				sample_id = sample if moving else -1
				var age := 1.0-float(sample)/(SHUTTER_SAMPLES-1) if moving else 0.0
				var at := frame.translated(-trail*age)
				var phase := gait-age*SHUTTER_SECONDS*gait_speed*float(actor.speed)
				if actor.kind == "walk":
					_person(at,style,phase,actor.appearance)
				else:
					_rider(at,style,phase,actor.kind == "chair",actor.appearance)
			human_parts = false
		elif actor.kind in ["magpie","goose"]:
			_bird(frame,actor.kind == "goose",gait)
		else:
			_ground_animal(frame,actor.kind,gait,style)
	for shape in batches:
		batches[shape].visible_instance_count = written.get(shape,0)
