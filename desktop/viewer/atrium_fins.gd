extends RefCounted

const OPEN := deg_to_rad(82.0)
const THICKNESS := 0.026

var mode := ""
var blades: Array = []
var instances: MultiMesh
var last_sun := Vector3.INF

func configure(world: Node3D, data: Dictionary) -> void:
	mode = str(data.get("mode", ""))
	blades = data.get("blades", [])
	var node := world.get_node_or_null("AtriumSolarFins") as MultiMeshInstance3D
	instances = null
	last_sun = Vector3.INF
	if blades.is_empty():
		return
	# Seasonal scene swaps reuse the batch already attached to that scene.
	if node != null:
		instances = node.multimesh
		return
	var blade := BoxMesh.new()
	blade.size = Vector3(float(data.chord), THICKNESS, 1)
	var finish := StandardMaterial3D.new()
	finish.albedo_color = Color("#b08e63")
	finish.roughness = 0.68
	blade.material = finish
	instances = MultiMesh.new()
	instances.transform_format = MultiMesh.TRANSFORM_3D
	instances.mesh = blade
	instances.instance_count = blades.size()
	node = MultiMeshInstance3D.new()
	node.name = "AtriumSolarFins"
	node.multimesh = instances
	world.add_child(node)

static func tilt(mode_id: String, direction: Vector3, radial: Vector3) -> float:
	if mode_id == "open":
		return OPEN
	var parked := 0.0 if mode_id == "shade" else OPEN
	if direction.y <= 0.0:
		return parked
	var section := atan2(direction.y, direction.dot(radial))
	var target := section - PI / 2.0 if mode_id == "shade" else section
	return lerpf(parked, target, smoothstep(0.0, 0.045, direction.y))

func follow(direction: Vector3) -> void:
	if instances == null or last_sun == direction or (mode == "open" and last_sun != Vector3.INF):
		return
	last_sun = direction
	for i in blades.size():
		var blade: Dictionary = blades[i]
		var pivot: Array = blade.pivot
		var angle := float(blade.angle)
		var radial := Vector3(cos(angle), 0, sin(angle))
		var tangent := Vector3(-radial.z, 0, radial.x)
		var basis := Basis(tangent, tilt(mode, direction, radial)) * Basis(radial, Vector3.UP, tangent)
		basis.z *= float(blade.length)
		instances.set_instance_transform(i, Transform3D(basis, Vector3(pivot[0], pivot[1], pivot[2])))
