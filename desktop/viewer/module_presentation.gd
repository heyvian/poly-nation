extends RefCounted

const SiteMotion = preload("res://site_motion.gd")
const DockStudy = preload("res://dock_study.gd")
const PROGRAMME := preload("res://module_programme.gdshader")
const GHOST := preload("res://framework_context.gdshader")
const CYCLE_SECONDS := 24.0
const HALF_CYCLE_SECONDS := CYCLE_SECONDS * 0.5
const TRAVEL := 60.0
const EXCHANGE_MODULE_PREFIX := "Crane_Cycle_Module_"

var active := false
var study := DockStudy.new()
var legend: Array = []
var modules: Array[Dictionary] = []
var moving: Array[Dictionary] = []
var root: Node3D
var shutters: Node3D
var _transforms: Dictionary = {}
var _visibility: Dictionary = {}
var _original_materials: Dictionary = {}
var _programme_materials: Dictionary = {}
var _core_programmes: Array[Dictionary] = []
var _envelope: Array[MeshInstance3D] = []
var _context_meshes: Array[MeshInstance3D] = []
var _context_appearance: Dictionary = {}
var _visitor_appearance: Dictionary = {}

func configure(model: Node3D, data: Dictionary, nodes: Dictionary, context: Array = [], sections: Array = []) -> void:
	stop()
	root = model
	study.configure(model,data,nodes,sections)
	_context_meshes = _meshes(context,nodes)
	modules.clear()
	legend.clear()
	_programme_materials.clear()
	_core_programmes.clear()
	var allocation: Dictionary = data.get("allocation",{})
	_envelope = _meshes(allocation.get("envelope",[]),nodes)
	var palette := {}
	var occupied := {}
	for programme in data.get("palette",[]):
		var colour := Color(programme.color)
		palette[programme.id] = colour
		var rooms := _meshes(allocation.get("room/"+str(programme.id),[]),nodes)
		var diagram := not rooms.is_empty()
		if diagram:
			for mesh in rooms:
				mesh.hide()
		else:
			rooms = _meshes(allocation.get(programme.id,[]),nodes)
		if not rooms.is_empty():
			_core_programmes.append({"nodes":rooms,"colour":colour,"diagram":diagram})
			occupied[programme.id] = true
	for module in data.get("slots",[]):
		var shell := _meshes(module.shell,nodes)
		var programme := str(module.get("programme",""))
		if shell.is_empty() or not palette.has(programme):
			continue
		var entry: Dictionary = module.duplicate()
		entry.nodes = shell + _meshes(module.fittings,nodes)
		entry.shutter = _meshes(module.shutter,nodes)
		entry.colour = palette[programme]
		modules.append(entry)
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
	active = not modules.is_empty() or not animate and not _core_programmes.is_empty()
	if not active:
		return
	if animate:
		_ghost_context()
	else:
		for mesh in _envelope:
			_hide_for_presentation(mesh)
		var fins := root.get_node_or_null("AtriumSolarFins") as Node3D
		if fins != null:
			_hide_for_presentation(fins)
		for programme in _core_programmes:
			if programme.diagram:
				for mesh: MeshInstance3D in programme.nodes:
					_visibility[mesh] = mesh.visible
					mesh.show()
			_colour_meshes(programme.nodes,programme.colour)
	# Show the installed originals while the freight sequence is paused.
	for item in modules:
		for mesh: MeshInstance3D in item.nodes:
			_transforms[mesh] = mesh.transform
			mesh.transform = Transform3D.IDENTITY
		if not animate:
			_colour_meshes(item.nodes,item.colour)
	for name in parts:
		if (name.begins_with(EXCHANGE_MODULE_PREFIX) and name.ends_with("_1")) or name.begins_with("Crane_Cycle_Gate_"):
			for mesh: MeshInstance3D in parts[name]:
				_hide_for_presentation(mesh)
	if not animate:
		return
	var eligible := modules.filter(func(item): return item.has("closure") and not item.shutter.is_empty())
	if eligible.is_empty():
		return
	eligible.sort_custom(func(a,b): return a.floor < b.floor if a.bay == b.bay else a.bay < b.bay)
	var count := maxi(1,roundi(eligible.size()/3.0))
	var pair_count := ceili(count * 0.5)
	var late_start := ceili(pair_count * 0.5)
	shutters = Node3D.new()
	shutters.name = "PresentationBayDoors"
	root.add_child(shutters)
	var finish := StandardMaterial3D.new()
	finish.albedo_color = Color("#84998d")
	finish.roughness = .85
	for i in count:
		var entry: Dictionary = eligible[floori((i+.5)*eligible.size()/count)].duplicate()
		entry.axis = SiteMotion.point(entry.axis)
		# Neighbouring modules travel in opposite directions. Alternate early
		# and late starts between pairs so the movement is spread around the ring.
		var pair := floori(i * 0.5)
		var phase_order := floori(pair * 0.5) + (pair % 2) * late_start
		entry.offset = HALF_CYCLE_SECONDS * (float(phase_order) / pair_count + i % 2)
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

func _hide_for_presentation(node: Node3D) -> void:
	_visibility[node] = node.visible
	node.hide()

func step(elapsed: float) -> void:
	for item in moving:
		var phase := fposmod(elapsed+float(item.offset),CYCLE_SECONDS)
		var outward := smoothstep(1.0,7.0,phase)
		var inward := smoothstep(1.0,7.0,phase-HALF_CYCLE_SECONDS)
		var distance := TRAVEL * (outward - inward)
		for mesh: MeshInstance3D in item.nodes:
			mesh.position = item.axis*distance
		_shutter_pose(item,smoothstep(1.2,5.5,distance))

func start_study() -> bool:
	active = study.start()
	return active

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

func _colour_meshes(meshes: Array, colour: Color) -> void:
	if not _programme_materials.has(colour):
		var material := ShaderMaterial.new()
		material.shader = PROGRAMME
		material.set_shader_parameter("programme_colour",colour)
		_programme_materials[colour] = material
	for mesh: MeshInstance3D in meshes:
		_original_materials[mesh] = mesh.material_override
		mesh.material_override = _programme_materials[colour]

func _fade_meshes(meshes: Array[MeshInstance3D], opacity: float) -> void:
	if meshes.is_empty():
		return
	var material := ShaderMaterial.new()
	material.shader = GHOST
	material.render_priority = -2
	material.set_shader_parameter("opacity",opacity)
	for mesh in meshes:
		_context_appearance[mesh] = [mesh.material_override,mesh.cast_shadow,mesh.gi_mode]
		mesh.material_override = material
		mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mesh.gi_mode = GeometryInstance3D.GI_MODE_DISABLED

func _ghost_context() -> void:
	_fade_meshes(_context_meshes,.22)
	var population := root.get_node_or_null("StudioPopulation")
	if population != null:
		for visitor: GeometryInstance3D in population.find_children("*","GeometryInstance3D",true,false):
			_visitor_appearance[visitor] = [visitor.transparency,visitor.cast_shadow]
			visitor.transparency = .78
			visitor.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func stop() -> void:
	study.stop()
	for mesh: MeshInstance3D in _context_appearance:
		if is_instance_valid(mesh):
			var previous: Array = _context_appearance[mesh]
			mesh.material_override = previous[0]
			mesh.cast_shadow = previous[1]
			mesh.gi_mode = previous[2]
	for visitor: GeometryInstance3D in _visitor_appearance:
		if is_instance_valid(visitor):
			var previous: Array = _visitor_appearance[visitor]
			visitor.transparency = previous[0]
			visitor.cast_shadow = previous[1]
	_context_appearance.clear()
	_visitor_appearance.clear()
	if not active:
		return
	for mesh: MeshInstance3D in _original_materials:
		mesh.material_override = _original_materials[mesh]
	for mesh: MeshInstance3D in _transforms:
		mesh.transform = _transforms[mesh]
	for mesh: Node3D in _visibility:
		mesh.visible = _visibility[mesh]
	_transforms.clear()
	_visibility.clear()
	_original_materials.clear()
	moving.clear()
	if is_instance_valid(shutters):
		shutters.hide()
		shutters.queue_free()
		shutters = null
	active = false
