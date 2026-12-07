extends RefCounted

# Recessed lenses stay visible at a distance. A small pool of short-range
# spotlights supplies the actual light on nearby riders and ride hardware.
const PALETTE := [Color("#ffbd79"), Color("#f5a0a4"), Color("#f5d3a0"), Color("#a7cfbd"), Color("#c7b0da")]
const LIGHT_BUDGET := 10
const LIGHT_DISTANCE := 36.0

var root: Node3D
var mounts: Dictionary = {}
var fixtures: Array[Dictionary] = []
var lights: Array[SpotLight3D] = []
var lens_materials: Array[StandardMaterial3D] = []
var housing: ArrayMesh
var lens: BoxMesh
var night := 0.0


func configure(parent: Node3D) -> void:
	mounts.clear()
	fixtures.clear()
	lights.clear()
	lens_materials.clear()
	var previous := parent.get_node_or_null("TowerSwingLighting")
	if previous != null:
		parent.remove_child(previous)
		previous.queue_free()
	root = Node3D.new()
	root.name = "TowerSwingLighting"
	parent.add_child(root)
	_build_models()
	for tint in PALETTE:
		var material := StandardMaterial3D.new()
		material.albedo_color = tint.darkened(.54)
		material.roughness = .78
		material.emission_enabled = true
		material.emission = tint
		lens_materials.append(material)
	set_darkness(0.0)


func _build_models() -> void:
	var box := BoxMesh.new()
	box.size = Vector3.ONE
	var frame := SurfaceTool.new()
	frame.begin(Mesh.PRIMITIVE_TRIANGLES)
	# Back plate plus four opaque lips. The lens sits behind the front rim at z=-.50.
	for panel in [
		[Vector3(0,0,.19),Vector3(1,1,.62)],
		[Vector3(0,.43,-.25),Vector3(1,.14,.50)],
		[Vector3(0,-.43,-.25),Vector3(1,.14,.50)],
		[Vector3(.44,0,-.25),Vector3(.12,.72,.50)],
		[Vector3(-.44,0,-.25),Vector3(.12,.72,.50)]
	]:
		frame.append_from(box,0,Transform3D(Basis.from_scale(panel[1]),panel[0]))
	var metal := StandardMaterial3D.new()
	metal.albedo_color = Color("#42514a")
	metal.roughness = .81
	frame.set_material(metal)
	housing = frame.commit()
	lens = BoxMesh.new()
	lens.size = Vector3(.74,.68,.04)


func add_fixture(binding: String, label: String, position: Vector3, direction: Vector3,
		dimensions: Vector3, tint: int, beam: Vector3) -> void:
	if not mounts.has(binding):
		var mount := Node3D.new()
		mount.name = binding.replace("/","_")
		root.add_child(mount)
		mounts[binding] = mount
	var fixture := Node3D.new()
	fixture.name = label
	fixture.transform = Transform3D(Basis.looking_at(direction,Vector3.FORWARD),position)
	mounts[binding].add_child(fixture,true)
	var hood := MeshInstance3D.new()
	hood.mesh = housing
	hood.scale = dimensions
	hood.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	fixture.add_child(hood)
	var diffuser := MeshInstance3D.new()
	diffuser.mesh = lens
	diffuser.scale = dimensions
	diffuser.position.z = -.21*dimensions.z
	diffuser.material_override = lens_materials[tint]
	diffuser.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	diffuser.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
	fixture.add_child(diffuser)
	# Keep the light origin at the opening so the housing doesn't hide the beam.
	fixtures.append({"node":fixture,"offset":.51*dimensions.z,"tint":tint,"beam":beam})


func follow(binding: String, pose: Transform3D) -> void:
	if mounts.has(binding):
		mounts[binding].transform = pose


func set_darkness(darkness: float) -> void:
	night = smoothstep(.12,.91,darkness)
	for material in lens_materials:
		material.emission_energy_multiplier = .70*night
	if night <= .001:
		for light in lights:
			light.hide()


func illuminate(observer: Vector3) -> void:
	if night <= .001 or fixtures.is_empty() or not root.is_visible_in_tree():
		return
	var nearby := []
	for fixture in fixtures:
		var node: Node3D = fixture.node
		var distance := node.global_position.distance_squared_to(observer)
		if distance < LIGHT_DISTANCE*LIGHT_DISTANCE:
			nearby.append([distance,fixture])
	nearby.sort_custom(func(a,b): return a[0] < b[0])
	var count := mini(nearby.size(),LIGHT_BUDGET)
	while lights.size() < count:
		var light := SpotLight3D.new()
		light.name = "LocalSwingLight"
		light.light_specular = .22
		light.light_indirect_energy = 0.0
		light.light_volumetric_fog_energy = 0.0
		light.spot_attenuation = 1.35
		light.spot_angle_attenuation = 1.25
		root.add_child(light,true)
		lights.append(light)
	for i in lights.size():
		var light := lights[i]
		light.visible = i < count
		if light.visible:
			var fixture: Dictionary = nearby[i][1]
			var node: Node3D = fixture.node
			var beam: Vector3 = fixture.beam
			var direction := -node.global_basis.z.normalized()
			light.global_position = node.global_position + direction*float(fixture.offset)
			# Banking can tip a lamp. Keep the entire beam below the horizon.
			var cutoff := deg_to_rad(beam.y + 7.0)
			if direction.y > -sin(cutoff):
				var horizontal := Vector3(direction.x,0,direction.z).normalized()
				direction = horizontal*cos(cutoff) + Vector3.DOWN*sin(cutoff)
			light.look_at(light.global_position+direction,Vector3.FORWARD)
			light.light_color = PALETTE[fixture.tint].lerp(Color("#fff3dd"),.47)
			light.spot_range = beam.x
			light.spot_angle = beam.y
			light.light_energy = beam.z * night
