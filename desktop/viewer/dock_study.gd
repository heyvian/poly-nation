extends RefCounted

const Graphics = preload("res://presentation_graphics.gd")
const SiteMotion = preload("res://site_motion.gd")

var model: Node3D
var variants: Node3D
var shapes: Dictionary = {}
var floors: Dictionary = {}
var original_visibility: Dictionary = {}
var originals: Array[MeshInstance3D] = []
var batches: Dictionary = {}
var option := -1

func configure(root: Node3D, data: Dictionary, nodes: Dictionary, sections: Array) -> void:
	stop()
	model = root
	floors.clear()
	originals.clear()
	var palette := {}
	for item in data.get("palette",[]):
		palette[item.id] = item.color
	var slots: Array = data.get("study",[])
	if slots.is_empty():
		# Cached scenes can still cycle their installed modules without exporting the building again.
		slots = _cached_slots(data.get("slots",[]),sections,palette)
	for slot in slots:
		if not floors.has(slot.floor):
			floors[slot.floor] = []
		floors[slot.floor].append(slot)
		for key in slot.nodes:
			if nodes.has(key):
				originals.append(nodes[key])
	for key in data.get("studyFixtures",[]):
		if nodes.has(key):
			originals.append(nodes[key])

func _cached_slots(cassettes: Array, sections: Array, palette: Dictionary) -> Array:
	var slots := []
	for cassette in cassettes:
		var floor := int(cassette.get("floor",-1))
		if floor < 0 or floor >= sections.size() or not cassette.has("closure"):
			continue
		var axis := SiteMotion.point(cassette.axis)
		var foot := SiteMotion.point(cassette.closure.point)+axis*.13
		foot.y = sections[floor].base
		var use: String = ["module","module","garden","module","balcony","empty"][posmod(slots.size(),6)]
		slots.append({"floor":floor,"angle":atan2(axis.z,axis.x),"point":[foot.x,foot.y,foot.z],
			"use":use,"color":palette.get(cassette.programme,"#b19367"),"nodes":cassette.shell+cassette.fittings})
	return slots

func start() -> bool:
	if floors.is_empty():
		return false
	if shapes.is_empty():
		var source: Variant = JSON.parse_string(FileAccess.get_file_as_string(Graphics.asset_file("assets/rationale/dock-study.json")))
		if not source is Dictionary:
			return false
		shapes = source
	variants = Node3D.new()
	variants.name = "DockLayoutPreview"
	model.add_child(variants)
	for mesh in originals:
		original_visibility[mesh] = mesh.visible
		mesh.hide()
	step(0.0)
	return true

func step(elapsed: float) -> bool:
	if not is_instance_valid(variants):
		return false
	var next := floori(elapsed/float(shapes.seconds))
	if next == option:
		return false
	option = next
	var instances := {}
	for floor in floors.values():
		for index in floor.size():
			var slot: Dictionary = floor[index]
			var source: Dictionary = floor[(index+option)%floor.size()]
			var at := SiteMotion.point(slot.point)
			var rotation := Basis(Vector3.UP,-float(slot.angle))
			for part in shapes.forms.get(source.use,[]):
				var offset := SiteMotion.point(part[0])
				var size := SiteMotion.point(part[1])
				var finish: String = source.color if part[2] == "programme" else shapes.finishes[part[2]]
				if not instances.has(finish):
					instances[finish] = []
				instances[finish].append(Transform3D(rotation.scaled_local(size),at+rotation*offset))
	for finish in instances:
		if not batches.has(finish):
			batches[finish] = _batch(Color(finish))
		var batch: MultiMesh = batches[finish]
		var transforms: Array = instances[finish]
		batch.instance_count = transforms.size()
		for index in transforms.size():
			batch.set_instance_transform(index,transforms[index])
	return true

func _batch(color: Color) -> MultiMesh:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = .8
	var block := BoxMesh.new()
	block.size = Vector3.ONE
	block.material = material
	var scatter := MultiMesh.new()
	scatter.transform_format = MultiMesh.TRANSFORM_3D
	scatter.mesh = block
	var node := MultiMeshInstance3D.new()
	node.multimesh = scatter
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	variants.add_child(node)
	return scatter

func stop() -> void:
	for mesh in original_visibility:
		if is_instance_valid(mesh):
			mesh.visible = original_visibility[mesh]
	original_visibility.clear()
	if is_instance_valid(variants):
		variants.hide()
		variants.queue_free()
	variants = null
	batches.clear()
	option = -1
