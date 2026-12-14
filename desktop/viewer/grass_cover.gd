extends RefCounted

const BLADES := preload("res://grass_cover.gdshader")
const TILE_SIZE := 18.0

static func install(parent: Node3D, roots: Array) -> void:
	if roots.is_empty() or parent.has_node("StudioGrass"):
		return
	var cover := Node3D.new()
	cover.name = "StudioGrass"
	parent.add_child(cover)
	var mesh := _tuft()
	var tiles := {}
	for root: Array in roots:
		var at := Vector3(root[0],root[1],root[2])
		var tile := Vector2i(floori(at.x/TILE_SIZE),floori(at.z/TILE_SIZE))
		if not tiles.has(tile):
			tiles[tile] = []
		var style: float = root[3]
		var up := Vector3(-float(root[4]),1,-float(root[5])).normalized()
		var axes := Basis(Quaternion(Vector3.UP,up))*Basis(Vector3.UP,style*TAU)
		var scale := lerpf(.67,1.24,style)
		tiles[tile].append(Transform3D(axes.scaled_local(Vector3.ONE*scale),at))
	for tile: Vector2i in tiles:
		var transforms: Array = tiles[tile]
		var origin: Vector3 = transforms[0].origin
		var batch := MultiMesh.new()
		batch.mesh = mesh
		batch.transform_format = MultiMesh.TRANSFORM_3D
		batch.instance_count = transforms.size()
		for i in transforms.size():
			var frame: Transform3D = transforms[i]
			frame.origin -= origin
			batch.set_instance_transform(i,frame)
		var patch := MultiMeshInstance3D.new()
		patch.name = "Grass_%d_%d" % [tile.x,tile.y]
		patch.multimesh = batch
		patch.position = origin
		patch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		patch.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
		patch.visibility_range_end = 55.0
		patch.visibility_range_end_margin = 10.0
		patch.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
		cover.add_child(patch)


static func _tuft() -> ArrayMesh:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 7:
		var angle := float(i)*2.39996
		var axis := Vector3(cos(angle),0,sin(angle))
		var across := Vector3(-axis.z,0,axis.x)
		var root := axis*(.02+.014*float(i%3))
		var stem := Vector3.UP*(.059+.015*float(i%4))
		var middle := root+stem*.59+axis*.022
		var tip := root+stem+axis*(.033+float(i%3)*.008)
		var width := .010+.002*float(i%3)
		var a := root-across*width
		var b := root+across*width
		var c := middle+across*width*.56
		var d := middle-across*width*.56
		for vertex in [a,b,c,a,c,d,d,c,tip]:
			surface.add_vertex(vertex)
	surface.generate_normals()
	var finish := ShaderMaterial.new()
	finish.shader = BLADES
	surface.set_material(finish)
	return surface.commit()
