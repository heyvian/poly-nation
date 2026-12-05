extends Node3D

# Normal and cut views share their fitted meshes. Only the pieces crossing a
# section plane were baked separately. Keep collision in the walking scene.
const VIEW := Vector3(1,1,-1)
const SIDEBAR := 286.0
const TOP := 69.0
const BOTTOM := 44.0
const MARGIN := 24.0

var levels: Array = []
var selected := 0
var zoom := 1.0
var pan := Vector2.ZERO
var bounds := AABB()
var _nodes: Dictionary = {}
var _loaded := -1


func configure(sections: Array, nodes: Dictionary) -> void:
	levels = sections
	_nodes = nodes
	_loaded = -1
	_clear()
	selected = clampi(selected,0,maxi(0,levels.size()-1))


func _clear() -> void:
	for child in get_children():
		remove_child(child)
		child.queue_free()


func select(index: int) -> void:
	if index < 0 or index >= levels.size():
		return
	selected = index
	reset_frame()
	if _loaded == index:
		return
	_clear()
	bounds = AABB()
	for id in levels[index].nodes:
		var original: MeshInstance3D = _nodes.get(id)
		if original == null:
			continue
		var slice := MeshInstance3D.new()
		slice.mesh = original.mesh
		for surface in original.mesh.get_surface_count():
			slice.set_surface_override_material(surface,original.get_surface_override_material(surface))
		bounds = slice.get_aabb() if get_child_count() == 0 else bounds.merge(slice.get_aabb())
		add_child(slice)
	_loaded = index


func reset_frame() -> void:
	zoom = 1.0
	pan = Vector2.ZERO


func frame(camera: Camera3D, viewport: Vector2, bearing: float) -> void:
	var direction := VIEW.normalized().rotated(Vector3.UP,bearing)
	var basis := Basis.looking_at(-direction)
	var horizontal := basis.x.abs()
	var vertical := basis.y.abs()
	var low := Vector2.INF
	var high := -Vector2.INF
	var centre := bounds.get_center()
	for child: MeshInstance3D in get_children():
		var mesh_bounds := child.get_aabb()
		var delta := mesh_bounds.get_center()-centre
		var local := Vector2(delta.dot(basis.x),delta.dot(basis.y))
		var half_size := Vector2(mesh_bounds.size.dot(horizontal),mesh_bounds.size.dot(vertical))*0.5
		low = low.min(local-half_size)
		high = high.max(local+half_size)
	var span := high-low
	var midpoint := (high+low)*0.5
	var area := viewport - Vector2(SIDEBAR,TOP+BOTTOM) - Vector2.ONE*2.0*MARGIN
	area = area.max(Vector2(180,180))
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = maxf(5.0,maxf(span.y/area.y,span.x/area.x)*viewport.y)*zoom
	var metres := camera.size/maxf(1.0,viewport.y)
	var shift := midpoint+Vector2(-SIDEBAR/2.0,(TOP-BOTTOM)/2.0)*metres
	var position := centre+direction*maxf(90.0,bounds.size.length())
	position += basis.x*(shift.x+pan.x) + basis.y*(shift.y+pan.y)
	camera.transform = Transform3D(basis,position)


func drag(relative: Vector2, height: float, size: float) -> void:
	pan += Vector2(-relative.x,relative.y)*size/maxf(1.0,height)
