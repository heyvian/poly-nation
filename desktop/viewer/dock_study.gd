extends RefCounted

const SiteMotion = preload("res://site_motion.gd")
const PROGRAMME := preload("res://module_programme.gdshader")
const OPTION_SECONDS := .72

var floors: Dictionary = {}
var fixtures: Array[MeshInstance3D] = []
var originals: Dictionary = {}
var materials: Dictionary = {}
var active := false
var option := -1


func configure(_root: Node3D, data: Dictionary, nodes: Dictionary, sections: Array) -> void:
	stop()
	floors.clear()
	fixtures.clear()
	materials.clear()
	var palette := {}
	for item in data.get("palette",[]):
		palette[item.id] = item.color
	var slots: Array = data.get("study",[])
	if slots.is_empty():
		slots = _cached_slots(data.get("slots",[]),sections,palette)
	for slot in slots:
		if not floors.has(slot.floor):
			floors[slot.floor] = []
		var meshes: Array[MeshInstance3D] = []
		for key in slot.nodes:
			if nodes.has(key):
				meshes.append(nodes[key])
		var fitted := Transform3D(Basis(Vector3.UP,-float(slot.angle)),SiteMotion.point(slot.point))
		floors[slot.floor].append({"at":fitted,"meshes":meshes,"programme":slot.color if slot.use == "module" else ""})
	for key in data.get("studyFixtures",[]):
		if nodes.has(key):
			fixtures.append(nodes[key])


func _cached_slots(cassettes: Array, sections: Array, palette: Dictionary) -> Array:
	var slots := []
	for cassette in cassettes:
		var floor := int(cassette.get("floor",-1))
		if floor < 0 or floor >= sections.size() or not cassette.has("closure"):
			continue
		var axis := SiteMotion.point(cassette.axis)
		var foot := SiteMotion.point(cassette.closure.point)+axis*.13
		foot.y = sections[floor].base
		slots.append({"floor":floor,"angle":atan2(axis.z,axis.x),"point":[foot.x,foot.y,foot.z],
			"use":"module","color":palette.get(cassette.programme,"#b19367"),"nodes":cassette.shell+cassette.fittings})
	return slots


func start() -> bool:
	if active:
		return true
	for floor in floors.values():
		for slot in floor:
			for mesh: MeshInstance3D in slot.meshes:
				originals[mesh] = [mesh.transform,mesh.visible,mesh.material_override]
				if not slot.programme.is_empty():
					mesh.material_override = _material(slot.programme)
	if originals.is_empty():
		return false
	for mesh in fixtures:
		originals[mesh] = [mesh.transform,mesh.visible,mesh.material_override]
		mesh.hide()
	active = true
	step(0.0)
	return true


func step(elapsed: float) -> bool:
	if not active:
		return false
	var next := floori(elapsed/OPTION_SECONDS)
	if next == option:
		return false
	option = next
	var random := RandomNumberGenerator.new()
	for floor in floors.values():
		var order := range(floor.size())
		if option != 0:
			random.seed = hash([option,int(floor[0].at.origin.y*1000)])
			for i in range(order.size()-1,0,-1):
				var j := random.randi_range(0,i-1)
				var swap: int = order[i]
				order[i] = order[j]
				order[j] = swap
		for i in floor.size():
			var source: Dictionary = floor[order[i]]
			var placement: Transform3D = floor[i].at*source.at.affine_inverse()
			for mesh: MeshInstance3D in source.meshes:
				# Live motion can move the same fittings. The study uses the installed
				# generated geometry before moving the whole cassette to its new dock.
				mesh.transform = placement
	return true


func _material(colour: String) -> ShaderMaterial:
	if not materials.has(colour):
		var finish := ShaderMaterial.new()
		finish.shader = PROGRAMME
		finish.set_shader_parameter("programme_colour",Color(colour))
		materials[colour] = finish
	return materials[colour]


func stop() -> void:
	for mesh in originals:
		if is_instance_valid(mesh):
			mesh.transform = originals[mesh][0]
			mesh.visible = originals[mesh][1]
			mesh.material_override = originals[mesh][2]
	originals.clear()
	active = false
	option = -1
