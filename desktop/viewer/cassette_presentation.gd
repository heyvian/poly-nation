extends RefCounted

const SiteMotion = preload("res://site_motion.gd")
const SURFACE := preload("res://surface.gdshader")
const CYCLE_SECONDS := 24.0
const TRAVEL := 60.0
const EXCHANGE_CASSETTE_PREFIX := "Crane_Cycle_Module_"

var active := false
var legend: Array = []
var cassettes: Array[Dictionary] = []
var moving: Array[Dictionary] = []
var root: Node3D
var shutters: Node3D
var _transforms: Dictionary = {}
var _visibility: Dictionary = {}
var _original_surfaces: Array = []
var _tinted_materials: Dictionary = {}

func configure(model: Node3D, data: Dictionary, nodes: Dictionary) -> void:
	stop()
	root = model
	cassettes.clear()
	legend.clear()
	_tinted_materials.clear()
	var palette := {}
	var occupied := {}
	for programme in data.get("palette",[]):
		palette[programme.id] = Color(programme.color)
	for cassette in data.get("slots",[]):
		var shell := _meshes(cassette.shell,nodes)
		var programme := str(cassette.get("programme",""))
		if shell.is_empty() or not palette.has(programme):
			continue
		var entry: Dictionary = cassette.duplicate()
		entry.shell = shell
		entry.nodes = shell + _meshes(cassette.fittings,nodes)
		entry.shutter = _meshes(cassette.shutter,nodes)
		entry.colour = palette[programme]
		cassettes.append(entry)
		occupied[programme] = true
	for programme in data.get("palette",[]):
		if occupied.has(programme.id):
			legend.append(programme)

func _meshes(ids: Array, nodes: Dictionary) -> Array[MeshInstance3D]:
	var meshes: Array[MeshInstance3D] = []
	for id in ids:
		if nodes.has(id):
			meshes.push_back(nodes[id])
	return meshes

func start(animate: bool, parts: Dictionary) -> void:
	active = not cassettes.is_empty()
	if not active:
		return
	# Show the installed originals while the freight sequence is paused.
	for item in cassettes:
		for mesh: MeshInstance3D in item.nodes:
			_transforms[mesh] = mesh.transform
			mesh.transform = Transform3D.IDENTITY
		if not animate:
			var tint: Color = item.colour
			tint.a = .74
			for mesh: MeshInstance3D in item.shell:
				_tint_shell(mesh,tint)
	for name in parts:
		if (name.begins_with(EXCHANGE_CASSETTE_PREFIX) and name.ends_with("_1")) or name.begins_with("Crane_Cycle_Gate_"):
			for mesh: MeshInstance3D in parts[name]:
				_visibility[mesh] = mesh.visible
				mesh.hide()
	if not animate:
		return
	var eligible := cassettes.filter(func(item): return item.has("axis"))
	if eligible.is_empty():
		return
	eligible.sort_custom(func(a,b): return a.floor < b.floor if a.bay == b.bay else a.bay < b.bay)
	var count := maxi(1,roundi(eligible.size()/3.0))
	shutters = Node3D.new()
	shutters.name = "PresentationBayDoors"
	root.add_child(shutters)
	var finish := StandardMaterial3D.new()
	finish.albedo_color = Color("#84998d")
	finish.roughness = .85
	for i in count:
		var entry: Dictionary = eligible[floori((i+.5)*eligible.size()/count)].duplicate()
		entry.axis = SiteMotion.point(entry.axis)
		entry.offset = CYCLE_SECONDS*float(i)/count
		if entry.has("closure") and not entry.shutter.is_empty():
			var closure: Dictionary = entry.closure
			var leaf := BoxMesh.new()
			leaf.size = Vector3(closure.width,closure.leaf-.004,.075)
			leaf.material = finish
			entry.leaves = []
			for j in 2:
				var panel := MeshInstance3D.new()
				panel.mesh = leaf
				shutters.add_child(panel)
				entry.leaves.append(panel)
			for mesh: MeshInstance3D in entry.shutter:
				_visibility[mesh] = mesh.visible
		moving.append(entry)

func _tint_shell(mesh: MeshInstance3D, colour: Color) -> void:
	for surface in mesh.mesh.get_surface_count():
		var material := mesh.get_active_material(surface) as ShaderMaterial
		if material == null or material.shader != SURFACE:
			continue
		var key := [material.get_instance_id(),colour]
		if not _tinted_materials.has(key):
			var tinted := material.duplicate() as ShaderMaterial
			tinted.set_shader_parameter("cassette_programme",colour)
			_tinted_materials[key] = tinted
		_original_surfaces.append([mesh,surface,mesh.get_surface_override_material(surface)])
		mesh.set_surface_override_material(surface,_tinted_materials[key])

func step(elapsed: float) -> void:
	for item in moving:
		var phase := fposmod(elapsed+float(item.offset),CYCLE_SECONDS)
		var distance := TRAVEL*smoothstep(1.0,7.0,phase)*(1.0-smoothstep(12.0,19.0,phase))
		for mesh: MeshInstance3D in item.nodes:
			mesh.position = item.axis*distance
		if item.has("leaves"):
			_shutter_pose(item,smoothstep(1.2,5.5,distance))

func _shutter_pose(item: Dictionary, closed: float) -> void:
	var axis: Vector3 = item.axis
	var closure: Dictionary = item.closure
	var hinge := SiteMotion.point(closure.point)
	var angle := closed*PI*.5
	var upper := -axis*cos(angle)+Vector3.DOWN*sin(angle)
	var lower := axis*cos(angle)+Vector3.DOWN*sin(angle)
	var across := Vector3.UP.cross(axis).normalized()
	var span := float(closure.leaf)
	_place_leaf(item.leaves[0],across,upper,hinge+upper*span*.5,closed)
	_place_leaf(item.leaves[1],across,lower,hinge+upper*span+lower*span*.5+Vector3.UP*.06*(1.0-closed),closed)
	for mesh: MeshInstance3D in item.shutter:
		mesh.visible = closed <= 0.0 and _visibility[mesh]

func _place_leaf(mesh: MeshInstance3D, across: Vector3, down: Vector3, centre: Vector3, closed: float) -> void:
	mesh.transform = Transform3D(Basis(across,-down,across.cross(-down)),centre)
	mesh.visible = closed > 0.0

func stop() -> void:
	if not active:
		return
	for surface in _original_surfaces:
		surface[0].set_surface_override_material(surface[1],surface[2])
	for mesh: MeshInstance3D in _transforms:
		mesh.transform = _transforms[mesh]
	for mesh: MeshInstance3D in _visibility:
		mesh.visible = _visibility[mesh]
	_transforms.clear()
	_visibility.clear()
	_original_surfaces.clear()
	moving.clear()
	if is_instance_valid(shutters):
		shutters.hide()
		shutters.queue_free()
		shutters = null
	active = false
