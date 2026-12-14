extends RefCounted

# One textured, articulated surface per person. Poses live in GPU textures so
# a crowd can share instanced draws without updating many individual skeletons.
const SHADER := preload("res://visitor_exposure.gdshader")
const RIDER_SHADER := preload("res://visitor_rider.gdshader")
const CapturedWalk = preload("res://captured_walk.gd")
const ADULT_MESHES := ["short","long","curly","cropped","bald","tied","braided","senior-bob","wavy"]
const YOUTH_MESHES := ["youth","youth-bob"]
const COMPANION_HEIGHTS := {"knit":1.753,"halter":1.67}
const DETAIL_DISTANCE := 26.0
const SHUTTER_SECONDS := 0.25
const TRAIL_LIMIT := 0.55
const STRIDE := 1.24
const WALK_END := 20.0
const CANE_STRIDE := .86
const CANE_POSE := 2048.0
const CANE_CAST := ["short","curly","bald","senior-bob"]
const SHORT_STRIDE := .87
const LONG_STRIDE := 1.14
const PEDAL_START := 21.0
const PEDAL_FRAMES := 6.0
const SEAT := 28.0
const CHAIR := 29.0
const PUSH_FRAMES := 6.0
const GLIDE := 36.0
const SWING := 50.0
const SEATMATE_TAKE_SECONDS := 8.0
const SEATMATE_CALM_START := 4.6
const SEATMATE_CALM_PERIOD := 12.5
const SEATMATE_SETTLING_SECONDS := .65
const SEATMATE_GLANCES := [0.0,31.75,75.75]
const SEATMATE_GLANCE_SECONDS := 2.1
const SEATMATE_ASCENT_SECONDS := 1.9
const SEATMATE_DESCENT_SECONDS := 1.8
const SEATMATE_POSE_BAND := 192.0
const BENCH := 38.0
const BENCH_KISS := 39.0
const HOLD_LEFT := 42
const HOLD_RIGHT := 43
const BENCH_LEAN := 40.0
const NECK := 41.0
const PICNIC := 44.0
const CATCH := 45.0
const FRISBEE := 46.0
const FOOTBALL := 47.0
const BALANCE := 48.0
const POLE_BACK := 50.0
const POLE_FRONT := 63.0
const POLE_FRAMES := 12.0
const QUICK_KISS_BACK := 76.0
const QUICK_KISS_FRONT := 85.0
const QUICK_KISS_FRAMES := 8.0
const BLOW_KISS := 94.0
const BLOW_KISS_FRAMES := 12.0
const ACTIVITY_START := 107
const ACTIVITY_SPAN := 10.0
const PRESENTATION_OPACITY := 256.0
const COURT_PLAY_POSE := 131072.0
const CLOTHING := [
	Color("#ac7968"), Color("#607e9f"), Color("#647b68"), Color("#a38f66"),
	Color("#8e7788"), Color("#c2c4bb"), Color("#58616d"), Color("#a69785"),
	Color("#907158"), Color("#617b81"), Color("#9c666a"), Color("#b0a376")
]

var assets: Dictionary = {}
var batches: Dictionary = {}
var distant_batches: Dictionary = {}
var distant_counts: Dictionary = {}
var counts: Dictionary = {}
var companion_nodes: Dictionary = {}
var use_rider_material := false
var root: Node3D


func configure(parent: Node3D, capacities: Dictionary, bounds: AABB) -> void:
	batches.clear()
	distant_batches.clear()
	counts.clear()
	distant_counts.clear()
	companion_nodes.clear()
	use_rider_material = false
	root = Node3D.new()
	root.name = "VisitorFigures"
	parent.add_child(root)
	for name in capacities:
		if not assets.has(name):
			assets[name] = _load_figure(name)
		var figure: Dictionary = assets[name]
		if figure.is_empty():
			continue
		batches[name] = _batch(name,figure.mesh,figure.material,capacities[name],bounds)
		if figure.has("rider_material"):
			companion_nodes[name] = root.get_child(-1)
		if figure.has("distant"):
			distant_batches[name] = _batch(name+"Distant",figure.distant,figure.material,capacities[name],bounds)


func _batch(name: String, mesh: Mesh, material: Material, capacity: int, bounds: AABB) -> MultiMesh:
	var instances := MultiMesh.new()
	instances.transform_format = MultiMesh.TRANSFORM_3D
	instances.use_colors = true
	instances.use_custom_data = true
	instances.mesh = mesh
	instances.instance_count = capacity
	instances.visible_instance_count = 0
	var batch := MultiMeshInstance3D.new()
	batch.name = name.capitalize()
	batch.multimesh = instances
	batch.material_override = material
	batch.custom_aabb = bounds
	batch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(batch)
	return instances


func _load_figure(name: String) -> Dictionary:
	var path := "res://visitors/" + name
	var packed_file := FileAccess.get_file_as_bytes(path + ".vat.zst")
	var size := packed_file.decode_u32(0) if packed_file.size() >= 4 else 0
	if size < 24 or size > 32 * 1024 * 1024:
		push_error("Studio visitor animation could not be loaded: " + name)
		return {}
	var bytes := packed_file.slice(4).decompress(size,FileAccess.COMPRESSION_ZSTD)
	var format := bytes.slice(0,4).get_string_from_ascii()
	if bytes.size() < 24 or format not in ["PNV1", "PNV2"]:
		push_error("Studio visitor animation could not be loaded: " + name)
		return {}
	var vertices := bytes.decode_u32(4)
	var triangle_indices := bytes.decode_u32(8)
	var width := bytes.decode_u32(12)
	var rows := bytes.decode_u32(16)
	var frames := bytes.decode_u32(20)
	var samples := width * rows * frames
	var index_offset := 24 + vertices * 16
	var pose_offset := index_offset + triangle_indices * 4
	var normal_offset := pose_offset + samples * 8
	if samples == 0 or vertices > width * rows or normal_offset + samples * 2 != bytes.size():
		push_error("Studio visitor animation has invalid geometry: " + name)
		return {}
	var position_data := bytes.slice(pose_offset,normal_offset)
	var normal_data := bytes.slice(normal_offset)
	if format == "PNV2":
		if frames < 38 or (width*rows)%4 != 0:
			push_error("Studio visitor animation has invalid frame samples: " + name)
			return {}
		_restore_cycles(position_data,width*rows*8)
		_restore_cycles(normal_data,width*rows*2)
	var uv := PackedVector2Array()
	var traits := PackedVector2Array()
	var positions := PackedVector3Array()
	var normals := PackedVector3Array()
	uv.resize(vertices)
	traits.resize(vertices)
	positions.resize(vertices)
	normals.resize(vertices)
	var rest_top := 0.0
	for i in vertices:
		var point := pose_offset + 8 * i
		positions[i] = Vector3(bytes.decode_half(point),bytes.decode_half(point+2),bytes.decode_half(point+4))
		var packed := Vector2(bytes[normal_offset+2*i],bytes[normal_offset+2*i+1])*(2.0/255.0)-Vector2.ONE
		var forward := 1.0-absf(packed.x)-absf(packed.y)
		if forward < 0.0:
			packed = Vector2((1.0-absf(packed.y))*signf(packed.x),(1.0-absf(packed.x))*signf(packed.y))
		normals[i] = Vector3(forward,packed.x,packed.y).normalized()
		uv[i] = Vector2(bytes.decode_float(24+8*i),bytes.decode_float(28+8*i))
		var tint := 24+vertices*8+8*i
		traits[i] = Vector2(bytes.decode_float(tint),bytes.decode_float(tint+4))
		rest_top = maxf(rest_top,traits[i].y)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = positions
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_TEX_UV] = uv
	arrays[Mesh.ARRAY_TEX_UV2] = traits
	arrays[Mesh.ARRAY_INDEX] = bytes.slice(index_offset,pose_offset).to_int32_array()
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	var material := ShaderMaterial.new()
	material.shader = SHADER
	material.set_shader_parameter("positions",ImageTexture.create_from_image(Image.create_from_data(
		width,rows*frames,false,Image.FORMAT_RGBAH,position_data)))
	material.set_shader_parameter("normals",ImageTexture.create_from_image(Image.create_from_data(
		width,rows*frames,false,Image.FORMAT_RG8,normal_data)))
	material.set_shader_parameter("row_width",width)
	material.set_shader_parameter("rows_per_pose",rows)
	material.set_shader_parameter("pose_count",frames)
	material.set_shader_parameter("atlas",load(path + ".png"))
	material.set_shader_parameter("authored_companion",COMPANION_HEIGHTS.has(name))
	material.set_shader_parameter("dark_swing_hair",name=="knit")
	material.set_shader_parameter("rest_top",maxf(rest_top,0.1))
	# First resolve the visitor's front surface in depth. The following pass
	# blends that surface with the scene, so skin and hair never add up like X-rays.
	material.render_priority = 0
	var captured = CapturedWalk.load_for(name,bytes.slice(24,pose_offset),width,rows,vertices)
	if captured != null:
		material.set_shader_parameter("capture_positions",captured.positions)
		material.set_shader_parameter("capture_normals",captured.normals)
		material.set_shader_parameter("capture_frames",captured.distances.size())
	var depth := material.duplicate() as ShaderMaterial
	depth.set_shader_parameter("depth_only",true)
	depth.render_priority = -1
	depth.next_pass = material
	var figure := {"mesh":mesh,"material":depth,"frames":frames}
	if captured != null:
		figure.captured_walk = captured
	if COMPANION_HEIGHTS.has(name):
		var rider_material := material.duplicate() as ShaderMaterial
		rider_material.shader = RIDER_SHADER
		figure.rider_material = rider_material
	var content_frames := frames
	if vertices+1 < width*rows and frames >= 38+22:
		var cane_start := frames-22
		var first_grip := (cane_start*width*rows+vertices)*8
		if position_data.decode_half(first_grip+6) > 1.5:
			content_frames = cane_start
			var grip := PackedVector3Array()
			var tip := PackedVector3Array()
			for frame in range(cane_start,frames):
				var at := (frame*width*rows+vertices)*8
				grip.append(Vector3(position_data.decode_half(at),position_data.decode_half(at+2),position_data.decode_half(at+4)))
				tip.append(Vector3(position_data.decode_half(at+8),position_data.decode_half(at+10),position_data.decode_half(at+12)))
			figure.cane_grip = grip
			figure.cane_tip = tip
	figure.content_frames = content_frames
	if content_frames > HOLD_RIGHT and vertices < width*rows:
		var hand_centres := PackedVector3Array()
		for hold: int in [HOLD_LEFT,HOLD_RIGHT]:
			var anchor := (hold*width*rows+vertices)*8
			hand_centres.append(Vector3(position_data.decode_half(anchor),position_data.decode_half(anchor+2),
				position_data.decode_half(anchor+4)))
		figure.hand_centres = hand_centres
	if content_frames > POLE_FRONT and vertices+1 < width*rows:
		var lip_texel := vertices+1
		var first_marker := (int(POLE_BACK)*width*rows+lip_texel)*8
		if position_data.decode_half(first_marker+6) > .5:
			var lips := PackedVector3Array()
			for frame in content_frames:
				var at := (frame*width*rows+lip_texel)*8
				lips.append(Vector3(position_data.decode_half(at),position_data.decode_half(at+2),
					position_data.decode_half(at+4)))
			figure.lips = lips
	if content_frames > ACTIVITY_START and vertices < width*rows:
		var marker := (ACTIVITY_START*width*rows+vertices)*8
		if position_data.decode_half(marker+6) > .5:
			var prop_points := PackedVector3Array()
			for frame in range(ACTIVITY_START,content_frames):
				var at := (frame*width*rows+vertices)*8
				prop_points.append(Vector3(position_data.decode_half(at),position_data.decode_half(at+2),
					position_data.decode_half(at+4)))
			figure.prop_points = prop_points
	if frames > 1:
		var importer := ImporterMesh.new()
		importer.add_surface(Mesh.PRIMITIVE_TRIANGLES,arrays)
		importer.generate_lods(25.0,0.0,[])
		for level in importer.get_surface_lod_count(0):
			var simpler := importer.get_surface_lod_indices(0,level)
			if simpler.size() > triangle_indices*0.24:
				continue
			arrays[Mesh.ARRAY_INDEX] = simpler
			var distant := ArrayMesh.new()
			distant.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
			figure.distant = distant
			break
	return figure


func activity_pose(cast: String, phase: float, fallback: float) -> float:
	var frames := int(assets.get(cast,{}).get("content_frames",0))
	return ACTIVITY_START+phase if frames > ACTIVITY_START else fallback


func cross_legged_pose(cast: String) -> float:
	var frame := 107 if cast == "braided" else 108
	return float(frame) if int(assets.get(cast,{}).get("content_frames",0)) > frame else PICNIC

func walking_aid_fit(cast: String, phase: float, trail: Vector3) -> PackedVector3Array:
	var figure: Dictionary = assets.get(cast,{})
	if not figure.has("cane_grip"):
		return PackedVector3Array()
	var grip: PackedVector3Array = figure.cane_grip
	var tip: PackedVector3Array = figure.cane_tip
	var frame := clampf(phase,0.0,WALK_END)
	var first := floori(frame)
	var second := mini(first+1,int(WALK_END))
	var weight := smoothstep(.013,.068,trail.length())
	return PackedVector3Array([
		grip[-1].lerp(grip[first].lerp(grip[second],frame-first),weight),
		tip[-1].lerp(tip[first].lerp(tip[second],frame-first),weight)])


func activity_prop(cast: String, phase: float) -> Vector3:
	var points: PackedVector3Array = assets.get(cast,{}).get("prop_points",PackedVector3Array())
	if points.is_empty():
		return Vector3.ZERO
	var frame := clampf(phase,0,points.size()-1)
	var lower := floori(frame)
	return points[lower].lerp(points[mini(lower+1,points.size()-1)],frame-lower)


func holding_centre(cast: String, right_hand: bool) -> Vector3:
	var centres: PackedVector3Array = assets.get(cast,{}).get("hand_centres",PackedVector3Array())
	return centres[int(right_hand)] if centres.size() == 2 else Vector3.ZERO


func lip_centre(cast: String, frame: float) -> Vector3:
	var points: PackedVector3Array = assets.get(cast,{}).get("lips",PackedVector3Array())
	var lower := floori(frame)
	if lower < 0 or lower+1 >= points.size():
		return Vector3.ZERO
	return points[lower].lerp(points[lower+1],frame-lower)


static func _restore_cycles(data: PackedByteArray, stride: int) -> void:
	for cycle in [Vector2i(0,21),Vector2i(21,28),Vector2i(29,36)]:
		for offset in range((cycle.x+1)*stride,cycle.y*stride,8):
			data.encode_u64(offset,data.decode_u64(offset)^data.decode_u64(offset-stride))


static func generated_look(project_seed: int, identity: String, role: String) -> Dictionary:
	# Keep the visual draw independent of the numbers that drive routes and gait.
	var rng := RandomNumberGenerator.new()
	rng.seed = hash([project_seed,identity])
	var young := role == "toddler" or role in ["walk","seat"] and rng.randf() < 0.18
	var meshes := YOUTH_MESHES if young else ADULT_MESHES
	var cast: String = meshes[rng.randi_range(0,meshes.size()-1)]
	var height := rng.randf_range(1.10,1.45) if young else rng.randf_range(1.52,1.91)
	var width := rng.randf_range(0.88,1.13)
	var size := Vector3(lerpf(1.0,height/1.70,0.60),height/1.70,width)
	match role:
		"toddler":
			size = Vector3.ONE * rng.randf_range(.52,.62)
		"seat":
			size = Vector3.ONE * clampf(height/2.02,0.74,0.92)
		"chair","cycle":
			# The normalized poses meet the equipment's seat, grips and pedals.
			size = Vector3(1.0,1.0,width)
	var complexion := rng.randi_range(0,7)
	var hair := rng.randi_range(0,4)
	if cast in ["bald","senior-bob"] and rng.randf() < 0.68:
		hair = 5
	var trousers := rng.randi_range(0,3)
	var colour: Color = CLOTHING[rng.randi_range(0,CLOTHING.size()-1)]
	colour = colour.darkened(rng.randf_range(0.0,0.12)).srgb_to_linear()
	# Encode the three independent swatches in one instance channel, including
	# on renderers that store instance colours in eight bits per channel.
	colour.a = float(complexion | (hair << 3) | (trousers << 6))/255.0
	return {"cast":cast,"size":size,"colour":colour}


static func companion_look(cast: String) -> Dictionary:
	return {"cast":cast,"size":Vector3.ONE*(float(COMPANION_HEIGHTS[cast])/1.70),"colour":Color.WHITE}


static func walking_pose(distance: float, scale: float) -> float:
	return fposmod(distance/(STRIDE*maxf(scale,0.15)),1.0)*WALK_END

func captured_walk(cast: String):
	return assets.get(cast,{}).get("captured_walk")


func casual_walk_pose(cast: String, distance: float, scale: float, weight := 1.0, holding := 0) -> float:
	var capture = captured_walk(cast)
	if capture != null:
		return capture.pose(distance/maxf(.15,scale),weight,holding)
	var legacy := walking_pose(distance,scale)
	return holding_hands_pose(legacy,holding) if holding != 0 else legacy


static func paced_walk(distance: float, scale: float, speed: float) -> float:
	if speed < .94:
		return 512.0 + walking_pose(distance,scale*SHORT_STRIDE)
	if speed > 1.42:
		return 1024.0 + walking_pose(distance,scale*LONG_STRIDE)
	return walking_pose(distance,scale)

static func continuous_walk(cycle: float, pace: float, torso_turn: float) -> float:
	# One channel carries the spine turn, stride-length band and continuous phase.
	var turn_band := roundf(clampf(torso_turn,-.25,.25)*64.0)+16.0
	var stride_band := roundf((clampf(pace,.82,1.20)-.82)*100.0)
	return 4096.0+turn_band*2048.0+stride_band*32.0+fposmod(cycle,1.0)*WALK_END


static func holding_hands_pose(walk: float, side: int) -> float:
	return -walk-1.0 if side < 0 else -walk-24.0


static func seatmate_pose(elapsed: float, ride_clock: float, brace_start: Vector2) -> Vector3:
	elapsed = maxf(0.0,elapsed)
	var phase := .5*(1.0-cos(elapsed*TAU/SEATMATE_CALM_PERIOD))
	var calm := lerpf(SEATMATE_TAKE_SECONDS,SEATMATE_CALM_START,phase)
	var rising := ride_clock-brace_start.x
	var falling := ride_clock-brace_start.y
	# The two reaction windows follow actual ride motion, independently of the camera.
	if rising >= -SEATMATE_SETTLING_SECONDS and rising < SEATMATE_ASCENT_SECONDS+SEATMATE_SETTLING_SECONDS:
		return _seatmate_event(rising,SEATMATE_ASCENT_SECONDS,3.0,SEATMATE_CALM_START,calm)
	if falling >= -SEATMATE_SETTLING_SECONDS and falling < SEATMATE_DESCENT_SECONDS+SEATMATE_SETTLING_SECONDS:
		return _seatmate_event(falling,SEATMATE_DESCENT_SECONDS,3.0,SEATMATE_CALM_START,calm)
	for start in SEATMATE_GLANCES:
		var glance := elapsed-float(start)
		if glance >= -SEATMATE_SETTLING_SECONDS and glance < SEATMATE_GLANCE_SECONDS+SEATMATE_SETTLING_SECONDS:
			# Skip the whole glance if a change in ride timing makes these events collide.
			if _seatmate_glance_overlaps(rising-glance,SEATMATE_ASCENT_SECONDS) or _seatmate_glance_overlaps(falling-glance,SEATMATE_DESCENT_SECONDS):
				return Vector3(calm,calm,0.0)
			var blend := smoothstep(-SEATMATE_SETTLING_SECONDS,0.0,glance)
			blend *= 1.0-smoothstep(SEATMATE_GLANCE_SECONDS,SEATMATE_GLANCE_SECONDS+SEATMATE_SETTLING_SECONDS,glance)
			var look := smoothstep(.1,.98,glance)*(1.0-smoothstep(1.12,2.02,glance))
			return Vector3(calm,lerpf(.80,1.17,look),blend)
	return Vector3(calm,calm,0.0)


static func _seatmate_glance_overlaps(at: float, brace_duration: float) -> bool:
	var margins := 2.0*SEATMATE_SETTLING_SECONDS
	return at > -SEATMATE_GLANCE_SECONDS-margins and at < brace_duration+margins


static func _seatmate_event(elapsed: float, duration: float, first: float, last: float, calm: float) -> Vector3:
	var blend := smoothstep(-SEATMATE_SETTLING_SECONDS,0.0,elapsed)
	blend *= 1.0-smoothstep(duration,duration+SEATMATE_SETTLING_SECONDS,elapsed)
	return Vector3(calm,lerpf(first,last,smoothstep(0.0,duration,elapsed)),blend)


func set_seatmate_pose(pose: Vector3) -> void:
	if not companion_nodes.has("knit"):
		return
	var material: ShaderMaterial = companion_nodes.knit.material_override
	material.set_shader_parameter("seatmate_pose",pose)
	if material.next_pass != null:
		material.next_pass.set_shader_parameter("seatmate_pose",pose)


static func swing_pose(clock: float, wind: float, companion: int) -> float:
	if companion == 0:
		return SEATMATE_POSE_BAND+clampf(wind,0.0,1.25)
	var phase := fposmod(clock+8.0,15.0)/15.0
	return SWING+roundf(phase*120.0)+clampf(wind,0.0,1.25)*.48


static func motion_trail(step: Vector3, delta: float) -> Vector3:
	if delta <= 0.0 or delta >= 0.55 or step.length_squared() > pow(55.0*delta,2):
		return Vector3.ZERO
	return (step*SHUTTER_SECONDS/delta).limit_length(TRAIL_LIMIT)


func begin_frame(presentation_riders := false) -> void:
	counts.clear()
	distant_counts.clear()
	if presentation_riders != use_rider_material:
		use_rider_material = presentation_riders
		for name in companion_nodes:
			var figure: Dictionary = assets[name]
			companion_nodes[name].material_override = figure.rider_material if use_rider_material else figure.material


func draw(name: String, frame: Transform3D, pose: float, trail: Vector3, colour: Color, distant := false) -> void:
	if not batches.has(name):
		return
	var low_detail := distant and distant_batches.has(name)
	var field: MultiMesh = distant_batches[name] if low_detail else batches[name]
	var tally := distant_counts if low_detail else counts
	var index := int(tally.get(name,0))
	if index >= field.instance_count:
		return
	field.set_instance_transform(index,frame)
	field.set_instance_custom_data(index,Color(trail.x,trail.y,trail.z,pose))
	field.set_instance_color(index,colour)
	tally[name] = index + 1


func finish_frame() -> void:
	for name in batches:
		batches[name].visible_instance_count = counts.get(name,0)
	for name in distant_batches:
		distant_batches[name].visible_instance_count = distant_counts.get(name,0)


func visible_count() -> int:
	var total := 0
	for collection in [batches,distant_batches]:
		for batch in collection.values():
			total += batch.visible_instance_count
	return total
