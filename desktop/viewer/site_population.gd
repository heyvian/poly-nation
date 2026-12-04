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
const SHUTTER_SECONDS := 0.33
const TRAIL_LIMIT := 0.68
const FIGURE_DETAIL_DISTANCE := 36.0
var actors: Array[Dictionary] = []
var batches: Dictionary = {}
var written: Dictionary = {}
var human_batches: Array[MultiMeshInstance3D] = []
var passengers: Array[Dictionary] = []
var solid_material: StandardMaterial3D
var exposure_material: ShaderMaterial
var exposing := false
var human_parts := false
var human_trail := Vector3.ZERO
var detailed := true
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
	sphere.radial_segments = 16
	sphere.rings = 9
	var cylinder := CylinderMesh.new()
	cylinder.radial_segments = 12
	cylinder.rings = 0
	cylinder.height = 1.0
	var distant_sphere := SphereMesh.new()
	distant_sphere.radial_segments = 8
	distant_sphere.rings = 4
	var distant_cylinder := CylinderMesh.new()
	distant_cylinder.radial_segments = 6
	distant_cylinder.height = 1.0
	distant_cylinder.rings = 0
	var jacket := _jacket_mesh()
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
		var count := humans if human else actors.size()-humans+bicycles
		var shapes := [["body",sphere,26],["limb",cylinder,24],["jacket",jacket,1],["tire",tire,2],
			["body_far",distant_sphere,26],["limb_far",distant_cylinder,24],["jacket_far",distant_sphere,1]]
		for setup in shapes:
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
		node.set_instance_shader_parameter("passenger_motion",Vector4.ZERO)
		record.previous = Vector3.INF

func configure_passengers(names: Array, nodes: Dictionary) -> void:
	for record in passengers:
		var node: MeshInstance3D = record.node
		if is_instance_valid(node):
			node.material_override = null
			node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	passengers.clear()
	for name in names:
		if nodes.has(name):
			var node: MeshInstance3D = nodes[name]
			passengers.append({"node":node,"centre":node.get_aabb().get_center(),"previous":Vector3.INF})

func _part(shape: String, frame: Transform3D, at: Vector3, size: Vector3, color: Color, local := Basis.IDENTITY) -> void:
	if not detailed and shape != "tire":
		shape += "_far"
	if human_parts:
		shape = "human_"+shape
	var group: MultiMesh = batches[shape]
	var index: int = written.get(shape,0)
	group.set_instance_transform(index,frame * Transform3D(local.scaled_local(size),at))
	group.set_instance_color(index,color.srgb_to_linear())
	if human_parts and exposing:
		var centre_offset := (frame.origin-(frame*at)).dot(human_trail.normalized())
		group.set_instance_custom_data(index,Color(human_trail.x,human_trail.y,human_trail.z,centre_offset))
	written[shape] = index+1

func _limb(frame: Transform3D, a: Vector3, b: Vector3, width: float, color: Color) -> void:
	var offset := b-a
	var length := offset.length()
	if length > 0.001:
		_part("limb",frame,(a+b)*0.5,Vector3(width,length,width),color,Basis(Quaternion(Vector3.UP,offset/length)))

func _body(frame: Transform3D, at: Vector3, size: Vector3, color: Color, angle := 0.0) -> void:
	_part("body",frame,at,size,color,Basis(Vector3.BACK,angle))

# A jacket profile gives the shoulders, waist and hem their own widths.
func _jacket_mesh() -> ArrayMesh:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var rings: Array[Vector3] = [
		Vector3(-0.50,0.0,0.0),Vector3(-0.50,0.39,0.42),Vector3(-0.27,0.44,0.39),
		Vector3(0.23,0.50,0.50),Vector3(0.41,0.45,0.46),Vector3(0.50,0.24,0.26),
		Vector3(0.50,0.0,0.0)
	]
	for i in rings.size()-1:
		for j in 16:
			var a := _jacket_ring(rings[i],j)
			var b := _jacket_ring(rings[i],j+1)
			var c := _jacket_ring(rings[i+1],j+1)
			var d := _jacket_ring(rings[i+1],j)
			for p in [a,b,c,a,c,d]:
				surface.add_vertex(p)
	surface.generate_normals()
	return surface.commit()

func _jacket_ring(ring: Vector3, index: int) -> Vector3:
	var angle := TAU*float(index)/16.0
	return Vector3(cos(angle)*ring.y,ring.x,sin(angle)*ring.z)

func _head(frame: Transform3D, at: Vector3, skin: Color, appearance: Dictionary, style: int) -> void:
	_body(frame,at,Vector3(0.202,0.248,0.184),skin)
	if not detailed:
		_hair(frame,at,appearance,style)
		return
	_body(frame,at+Vector3(0.026,-0.064,0),Vector3(0.157,0.103,0.145),skin)
	_body(frame,at+Vector3(0.091,-0.010,0),Vector3(0.054,0.058,0.047),skin.darkened(0.065),-0.22)
	for side in [-1,1]:
		_body(frame,at+Vector3(-0.013,-0.011,side*0.087),Vector3(0.053,0.067,0.035),skin)
		_body(frame,at+Vector3(0.087,0.021,side*0.040),Vector3(0.017,0.013,0.026),BLACK)
		if appearance.get("lenses",false):
			_limb(frame,at+Vector3(0.093,0.023,side*0.016),at+Vector3(0.084,0.023,side*0.067),0.009,SHADE)
	_hair(frame,at,appearance,style)

func _hair(frame: Transform3D, at: Vector3, appearance: Dictionary, style: int) -> void:
	var shape: String = appearance.get("hairStyle","short")
	if shape == "bald":
		return
	var hair := Color.from_string(str(appearance.get("hair","")),HAZEL.darkened(0.32+style%4*0.13))
	var height := 0.171 if shape == "curly" else 0.091 if shape == "cropped" else 0.137
	_body(frame,at+Vector3(-0.024,0.077,0),Vector3(0.207,height,0.191),hair,-0.14)
	if shape == "long":
		_body(frame,at+Vector3(-0.077,-0.076,0),Vector3(0.128,0.36,0.186),hair,0.12)
		for side in [-1,1]:
			_body(frame,at+Vector3(-0.064,-0.128,side*0.075),
				Vector3(0.086,0.264,0.072),hair.lightened(0.06),side*0.09)
	elif shape == "tied":
		_body(frame,at+Vector3(-0.11,0.062,0),Vector3(0.105,0.121,0.116),hair)
		_body(frame,at+Vector3(-0.111,-0.095,0),Vector3(0.095,0.247,0.10),hair,0.20)
	elif shape == "curly" and detailed:
		for i in 5:
			var angle := TAU*i/5.0
			_body(frame,at+Vector3(cos(angle)*0.059-0.024,0.131,sin(angle)*0.059),
				Vector3(0.093,0.084,0.086),hair.lightened(i*0.015))

func _step(distance: float, side: int) -> Vector3:
	var cycle := 1.16
	var phase := fposmod(distance/cycle+(0.5 if side > 0 else 0.0),1.0)
	var stance := 0.62
	var reach := cycle*stance*0.5
	var swing := clampf((phase-stance)/(1.0-stance),0.0,1.0)
	var foot := reach-cycle*phase if phase < stance else lerpf(-reach,reach,smoothstep(0.0,1.0,swing))
	return Vector3(foot,sin(PI*swing)*0.106,cos(TAU*phase))

func _knee(hip: Vector3, ankle: Vector3, thigh: float, shin: float) -> Vector3:
	var axis := Vector2(ankle.x-hip.x,ankle.y-hip.y)
	var d := axis.length()
	var along := minf(d,(thigh*thigh-shin*shin+d*d)/(2.0*d))
	var bend := sqrt(maxf(0.0,thigh*thigh-along*along))
	var normal := axis/d
	var joint := normal*along+Vector2(-normal.y,normal.x)*bend
	return hip+Vector3(joint.x,joint.y,0)

func _person(frame: Transform3D, style: int, distance: float, appearance: Dictionary) -> void:
	var coat: Color = COATS[style%COATS.size()]
	var skin := Color.from_string(str(appearance.get("skin","")),SKIN[floori(style/7.0)%SKIN.size()])
	var step_distance := distance/frame.basis.x.length()
	var rise := cos(2.0*TAU*(step_distance/1.16-0.31))*0.025
	var at := frame.translated_local(Vector3(0,rise,0))
	var pants := SHADE.lerp(Color("#364b61"),float(style%3)*0.23)
	_body(at,Vector3(-0.021,0.846,0),Vector3(0.253,0.204,0.327),pants)
	_part("jacket",at,Vector3(-0.006,1.11,0),Vector3(0.263,0.48,0.423),coat)
	_limb(at,Vector3(0.018,1.30,0),Vector3(0.019,1.407,0),0.109,skin)
	_body(at,Vector3(0.014,1.327,0),Vector3(0.167,0.073,0.163),coat.darkened(0.15))
	if appearance.get("jacket",true):
		_limb(at,Vector3(0.112,0.875,0),Vector3(0.115,1.306,0),0.014,coat.darkened(0.20))
		_limb(at,Vector3(0.116,1.023,-0.09),Vector3(0.124,0.981,-0.16),0.016,coat.lightened(0.12))
		_limb(at,Vector3(0.116,1.023,0.09),Vector3(0.124,0.981,0.16),0.016,coat.lightened(0.12))
	_head(at,Vector3(0.027,1.492,0),skin,appearance,style)
	for side in [-1,1]:
		var step := _step(step_distance,side)
		var hip := Vector3(-0.009,0.854+rise,side*0.097)
		var ankle := Vector3(step.x,0.070+step.y,side*0.097)
		var knee := _knee(hip,ankle,0.427,0.422)
		_limb(frame,hip,knee,0.133,pants)
		_limb(frame,knee,ankle,0.109,pants)
		_body(frame,ankle+Vector3(0.060,-0.025,0),Vector3(0.228,0.090,0.113),BLACK)
		_body(frame,ankle+Vector3(0.063,-0.052,0),Vector3(0.227,0.034,0.114),SHADE.lightened(0.20))
		var shoulder := Vector3(0.009,1.27,side*0.192)
		var aid: Variant = appearance.get("aid") if side < 0 else null
		var swing := step.z*(-0.13 if aid != null else -0.32)
		var elbow := shoulder+Vector3(sin(swing)*0.247,-cos(swing)*0.247,side*0.024)
		var angle := swing+(0.68 if aid != null else 0.26)
		var hand := elbow+Vector3(sin(angle)*0.23,-cos(angle)*0.23,-side*0.009)
		_limb(at,shoulder,elbow,0.109,coat)
		_limb(at,elbow,hand,0.085,coat if appearance.get("jacket",true) else skin)
		_body(at,hand,Vector3(0.071,0.098,0.062),skin)
		if aid != null:
			var end := Vector3(hand.x+0.135,0.023,hand.z-0.092)
			var shaft := HAZEL.darkened(0.27) if aid == "cane" else Color("#91a4a6")
			var top := hand if aid == "cane" else Vector3(hand.x-0.16,shoulder.y-0.064,hand.z)
			_limb(at,end,top,0.027,shaft)
			_limb(at,hand-Vector3(0.048,0,0),hand+Vector3(0.062,0,0),0.034,SHADE)
			if aid == "crutch":
				_limb(at,top-Vector3(0.073,0,0),top+Vector3(0.081,0,0),0.039,SHADE)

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
		human_parts = false
		for pair in [[rear,saddle],[rear,crank],[crank,saddle],[saddle,mast],[mast,crank],[mast,front]]:
			_limb(frame,pair[0],pair[1],0.055,coat.lightened(0.16))
		for hub in [rear,front]:
			_wheel(frame,hub,0.69,-cadence*1.8)
		_limb(frame,mast,Vector3(0.43,1.025,0),0.032,SHADE)
		_limb(frame,Vector3(0.43,1.025,-0.24),Vector3(0.43,1.025,0.24),0.048,SHADE)
		human_parts = true
		_part("jacket",frame,Vector3(0.018,1.151,0),Vector3(0.27,0.48,0.375),coat,Basis(Vector3.BACK,-0.62))
		_head(frame,Vector3(0.18,1.42,0),skin,{"hairStyle":"cropped","hair":appearance.get("hair","")},style)
		_body(frame,Vector3(0.17,1.51,0),Vector3(0.258,0.13,0.225),coat.lightened(0.22))
		for side in [-1,1]:
			var t := cadence+float(side)*PI/2.0
			var foot := crank+Vector3(cos(t)*0.153,sin(t)*0.153,side*0.15)
			var knee := Vector3(0.19+cos(t)*0.105,0.71+sin(t)*0.09,side*0.132)
			_limb(frame,saddle+Vector3(0,0.045,side*0.102),knee,0.14,SHADE)
			_limb(frame,knee,foot,0.105,SHADE)
			_limb(frame,Vector3(0.115,1.25,side*0.172),Vector3(0.43,1.025,side*0.238),0.095,coat)
	else:
		_part("jacket",frame,Vector3(-0.105,0.882,0),Vector3(0.267,0.44,0.357),coat)
		_head(frame,Vector3(-0.07,1.23,0),skin,appearance,style)
		_limb(frame,Vector3(-0.082,1.057,0),Vector3(-0.074,1.151,0),0.109,skin)
		_limb(frame,Vector3(-0.28,0.36,-0.224),Vector3(-0.28,0.94,-0.224),0.039,SHADE)
		_limb(frame,Vector3(-0.28,0.36,0.224),Vector3(-0.28,0.94,0.224),0.039,SHADE)
		for side in [-1,1]:
			_wheel(frame,Vector3(-0.12,0.32,side*0.289),0.65,-cadence)
			_body(frame,Vector3(0.38,0.108,side*0.215),Vector3(0.19,0.19,0.085),BLACK)
			_limb(frame,Vector3(-0.17,0.37,side*0.19),Vector3(0.39,0.23,side*0.213),0.06,SHADE)
			var grip := Vector3(-0.12+sin(cadence)*0.18,0.59,side*0.28)
			var elbow := Vector3(-0.19+sin(cadence)*0.06,0.79,side*0.23)
			_limb(frame,Vector3(-0.13,0.99,side*0.169),elbow,0.097,coat)
			_limb(frame,elbow,grip,0.073,coat)
			_body(frame,grip,Vector3(0.081,0.065,0.058),skin)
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
				_body(frame,paw+Vector3(0.023,-0.006,0),Vector3(0.094,0.057,0.071),chest.darkened(0.21))
			_body(frame,Vector3(0.39,0.611,side*0.105),Vector3(0.11,0.161,0.060),HAZEL,0.34)
			_body(frame,Vector3(0.482,0.662,side*0.085),Vector3(0.029,0.030,0.024),BLACK)
		return
	var hare := kind == "hare"
	var fur := OAT.lerp(Color("#f4f5ef"),0.7) if winter and hare else HAZEL.lerp(OAT,(style%5)*0.032)
	var light := fur.lerp(OAT,0.42)
	var hop := maxf(0.0,sin(gait))*(0.115 if hare else 0.055)
	var up := Vector3(0,hop,0)
	_body(frame,up+Vector3(-0.07,0.171,0),Vector3(0.364 if hare else 0.29,0.239,0.183),fur,0.18)
	_body(frame,up+Vector3(0.078,0.175,0),Vector3(0.158,0.160,0.129),light,0.32)
	_body(frame,up+Vector3(0.139,0.235,0),Vector3(0.163,0.155,0.135),fur,-0.11)
	_body(frame,up+Vector3(0.204,0.213,0),Vector3(0.079,0.074,0.075),light)
	_body(frame,up+Vector3(0.243,0.218,0),Vector3(0.028,0.023,0.045),BLACK)
	if hare:
		_body(frame,up+Vector3(-0.24,0.17,0),Vector3(0.092,0.104,0.087),light)
	else:
		var sway := sin(gait)*0.038
		_body(frame,up+Vector3(-0.249,0.285,sway*0.7),Vector3(0.14,0.30,0.123),fur,0.57)
		_body(frame,up+Vector3(-0.256,0.432,sway),Vector3(0.17,0.23,0.142),fur,-0.24)
		_body(frame,up+Vector3(-0.182,0.500,sway),Vector3(0.145,0.132,0.128),light,-0.86)
	for side in [-1,1]:
		var ear := up+Vector3(0.099,0.329 if hare else 0.313,side*0.049)
		var length := 0.222 if hare else 0.081
		var ear_angle := 0.33+sin(gait)*0.10
		_body(frame,ear+Vector3(-0.02,length*0.28,0),Vector3(0.053,length,0.043),fur,ear_angle)
		_body(frame,ear+Vector3(0.002,length*0.31,0),Vector3(0.016,length*0.70,0.031),
			BLACK if hare and winter else Color("#9f7e76"),ear_angle)
		_body(frame,up+Vector3(0.169,0.258,side*0.054),Vector3(0.030,0.029,0.026),BLACK)
		_body(frame,up+Vector3(-0.113,0.104,side*0.079),Vector3(0.214,0.138,0.096),fur,0.26)
		var back_paw := Vector3(-0.087+cos(gait)*0.089,0.029+hop*0.55,side*0.085)
		var front_paw := Vector3(0.127-cos(gait)*0.073,0.025+hop*0.77,side*0.051)
		_limb(frame,up+Vector3(-0.164,0.104,side*0.081),back_paw,0.059,fur)
		_limb(frame,up+Vector3(0.104,0.144,side*0.045),front_paw,0.038,light)
		_body(frame,back_paw+Vector3(0.028,0,0),Vector3(0.130 if hare else 0.089,0.056,0.060),fur)
		_body(frame,front_paw+Vector3(0.016,0,0),Vector3(0.074,0.039,0.042),light)

func _bird(frame: Transform3D, goose: bool, gait: float) -> void:
	var size := 1.0 if goose else 0.59
	var back := HAZEL if goose else Color("#324950")
	_body(frame,Vector3.ZERO,Vector3(0.67,0.27,0.36)*size,back)
	_body(frame,Vector3(-0.01,-0.069*size,0),Vector3(0.49,0.143,0.29)*size,OAT)
	_body(frame,Vector3(-0.41*size,0.016,0),Vector3(0.35 if goose else 0.53,0.060,0.153)*size,BLACK,0.11)
	if goose:
		_limb(frame,Vector3(0.197,0.052,0),Vector3(0.382,0.118,0),0.114,BLACK)
		_limb(frame,Vector3(0.382,0.118,0),Vector3(0.577,0.187,0),0.082,BLACK)
	var head := Vector3(0.565,0.182,0) if goose else Vector3(0.225,0.086,0)
	_body(frame,head,Vector3(0.135,0.124,0.108)*size,BLACK)
	_body(frame,head+Vector3(0.094*size,-0.013*size,0),Vector3(0.116,0.049,0.060)*size,BLACK,-0.07)
	if goose:
		_body(frame,head+Vector3(0,-0.017,0),Vector3(0.109,0.054,0.117),OAT)
	for side in [-1,1]:
		var flap := sin(gait*(0.69 if goose else 1.0))*0.82
		var root := Vector3(0.10,0.03,0.12*side)*size
		var wing := Basis(Vector3.RIGHT,-float(side)*flap)
		var end := wing*Vector3(-0.162,-0.018,0.55*side)*size
		var wrist := Basis(Vector3.RIGHT,float(side)*cos(gait)*0.22)
		_part("body",frame,root+wing*Vector3(-0.074,0,0.26*side)*size,Vector3(0.34,0.072,0.61)*size,back,wing)
		_part("body",frame,root+end+wing*wrist*Vector3(-0.047,0,0.113*side)*size,
			Vector3(0.242,0.048,0.39)*size,BLACK,wing*wrist)
		if not goose:
			_part("body",frame,root+wing*Vector3(-0.09,0.028,0.29*side)*size,Vector3(0.212,0.023,0.36)*size,OAT,wing)
		for i in 4:
			var tip := Vector3(-0.12+0.048*i,-0.014,(0.22-0.026*i)*side)*size
			_part("body",frame,root+end+wing*wrist*tip,Vector3(0.062,0.019,0.36-0.016*i)*size,
				BLACK.lightened(i*0.045),wing*wrist*Basis(Vector3.UP,side*0.22))
		_body(frame,head+Vector3(0.039*size,0.015*size,side*0.044*size),
			Vector3(0.019,0.019,0.018)*size,SHADE.lightened(0.26))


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
	return Transform3D(Basis(Vector3.UP,-heading).scaled_local(Vector3(lerpf(1.0,height,0.68),height,width)),p)

func _motion_trail(step: Vector3, delta: float) -> Vector3:
	if delta <= 0.0 or delta >= 0.55 or step.length_squared() > pow(45.0*delta,2):
		return Vector3.ZERO
	return (step*SHUTTER_SECONDS/delta).limit_length(TRAIL_LIMIT)

func _advance_passengers(delta: float, people: bool) -> void:
	if not exposing:
		return
	for record in passengers:
		var node: MeshInstance3D = record.node
		var centre: Vector3 = node.global_transform*record.centre
		var previous: Vector3 = record.previous
		var trail := _motion_trail(centre-previous,delta) if people and previous.is_finite() else Vector3.ZERO
		var centre_offset := (centre-node.global_position).dot(trail.normalized())
		node.set_instance_shader_parameter("passenger_motion",Vector4(trail.x,trail.y,trail.z,centre_offset))
		record.previous = centre if people else Vector3.INF

func advance(delta: float, observer: Vector3, people: bool, wildlife: bool) -> void:
	time += delta
	_advance_passengers(delta,people)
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
		detailed = frame.origin.distance_squared_to(observer) < FIGURE_DETAIL_DISTANCE*FIGURE_DETAIL_DISTANCE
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
		var distance := time*float(actor.speed)+float(actor.origin)-float(actor.get("spacing_delay",0.0))
		var gait := distance*6.8
		var style := int(actor.style)
		if actor.human:
			human_parts = true
			var previous := positions[id]
			human_trail = _motion_trail(frame.origin-previous,delta) if exposing and previous.is_finite() else Vector3.ZERO
			if actor.kind == "walk":
				_person(frame,style,distance,actor.appearance)
			else:
				_rider(frame,style,gait,actor.kind == "chair",actor.appearance)
			human_parts = false
		elif actor.kind in ["magpie","goose"]:
			_bird(frame,actor.kind == "goose",gait)
		else:
			_ground_animal(frame,actor.kind,gait,style)
	for shape in batches:
		batches[shape].visible_instance_count = written.get(shape,0)
