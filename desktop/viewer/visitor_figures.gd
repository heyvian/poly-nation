extends RefCounted

# One textured, articulated surface per person. Poses live in GPU textures so
# a crowd can share instanced draws without updating many individual skeletons.
const SHADER := preload("res://visitor_exposure.gdshader")
const CAST := ["short","long","curly","cropped","bald","tied","youth","knit","halter"]
const DETAIL_DISTANCE := 26.0
const SHUTTER_SECONDS := 0.25
const TRAIL_LIMIT := 0.55
const STRIDE := 1.22
const WALK_END := 20.0
const PEDAL_START := 21.0
const PEDAL_FRAMES := 12.0
const SEAT := 34.0
const CHAIR := 35.0
const PUSH_FRAMES := 10.0
const GLIDE := 46.0
const SWING := 50.0
const TINTS := [
	Color("#f0c3aa"), Color("#b9c3de"), Color("#c2cdb3"), Color("#dfd1af"),
	Color("#d0bbc4"), Color("#dbe0d8")
]

var assets: Dictionary = {}
var batches: Dictionary = {}
var distant_batches: Dictionary = {}
var distant_counts: Dictionary = {}
var counts: Dictionary = {}
var root: Node3D


func configure(parent: Node3D, capacities: Dictionary, bounds: AABB) -> void:
	batches.clear()
	distant_batches.clear()
	counts.clear()
	distant_counts.clear()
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
	if size < 24 or size > 24 * 1024 * 1024:
		push_error("Studio visitor animation could not be loaded: " + name)
		return {}
	var bytes := packed_file.slice(4).decompress(size,FileAccess.COMPRESSION_ZSTD)
	if bytes.size() < 24 or bytes.slice(0,4).get_string_from_ascii() != "PNV1":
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
	var uv := PackedVector2Array()
	var traits := PackedVector2Array()
	var positions := PackedVector3Array()
	var normals := PackedVector3Array()
	uv.resize(vertices)
	traits.resize(vertices)
	positions.resize(vertices)
	normals.resize(vertices)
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
		width,rows*frames,false,Image.FORMAT_RGBAH,bytes.slice(pose_offset,normal_offset))))
	material.set_shader_parameter("normals",ImageTexture.create_from_image(Image.create_from_data(
		width,rows*frames,false,Image.FORMAT_RG8,bytes.slice(normal_offset))))
	material.set_shader_parameter("row_width",width)
	material.set_shader_parameter("rows_per_pose",rows)
	material.set_shader_parameter("pose_count",frames)
	material.set_shader_parameter("atlas",load(path + ".png"))
	# First resolve the visitor's front surface in depth. The following pass
	# blends that surface with the scene, so skin and hair never add up like X-rays.
	material.render_priority = 0
	var depth := material.duplicate() as ShaderMaterial
	depth.set_shader_parameter("depth_only",true)
	depth.render_priority = -1
	depth.next_pass = material
	var figure := {"mesh":mesh,"material":depth}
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


static func cast_member(appearance: Dictionary, style: int) -> String:
	if int(appearance.get("age",3)) < 2:
		return "youth"
	var hair := str(appearance.get("hairStyle","short"))
	return hair if hair in CAST.slice(0,6) else CAST[posmod(style,6)]


static func scale_for(appearance: Dictionary) -> Vector3:
	var height := float(appearance.get("h",1.70)) / 1.70
	var width := lerpf(1.0,float(appearance.get("w",0.58)) / 0.58,0.45)
	return Vector3(lerpf(1.0,height,0.60),height,width)


static func walking_pose(distance: float, scale: float) -> float:
	return fposmod(distance/(STRIDE*maxf(scale,0.15)),1.0)*WALK_END


static func motion_trail(step: Vector3, delta: float) -> Vector3:
	if delta <= 0.0 or delta >= 0.55 or step.length_squared() > pow(55.0*delta,2):
		return Vector3.ZERO
	return (step*SHUTTER_SECONDS/delta).limit_length(TRAIL_LIMIT)


func begin_frame() -> void:
	counts.clear()
	distant_counts.clear()


func draw(name: String, frame: Transform3D, pose: float, trail: Vector3, style: int, distant := false) -> void:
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
	var tint: Color = TINTS[posmod(style,TINTS.size())]
	field.set_instance_color(index,tint.srgb_to_linear())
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
