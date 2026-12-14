extends RefCounted

const CABLE_RADIUS := .016
const CABLE_SIDES := 8
const WRAP_RADIUS := .018
const LED_COUNT := 43


static func build(length: float, lenses: StandardMaterial3D) -> ArrayMesh:
	var mesh := ArrayMesh.new()
	var metal := StandardMaterial3D.new()
	metal.albedo_color = Color("#788582")
	metal.metallic = .56
	metal.roughness = .37
	var strand := SurfaceTool.new()
	strand.begin(Mesh.PRIMITIVE_TRIANGLES)
	for side in CABLE_SIDES:
		var a := TAU*float(side)/CABLE_SIDES
		var b := TAU*float(side+1)/CABLE_SIDES
		_band(strand,0.0,length,a,b,CABLE_RADIUS)
	strand.set_material(metal)
	strand.commit(mesh)

	var wire := SurfaceTool.new()
	wire.begin(Mesh.PRIMITIVE_TRIANGLES)
	# The insulated lead winds around the rope. Only the tiny lenses emit light.
	var span := length-.28
	var turns := float(LED_COUNT-1)*1.31
	var steps := ceili(turns*10.0)
	for i in steps:
		var start := float(i)/steps
		var end := float(i+1)/steps
		var a := start*turns*TAU
		var b := end*turns*TAU
		var s := .14+span*start
		var t := .14+span*end
		_quad(wire,[
			_point(s-.002,a,WRAP_RADIUS),_point(s+.002,a,WRAP_RADIUS),
			_point(t+.002,b,WRAP_RADIUS),_point(t-.002,b,WRAP_RADIUS)
		],[a,a,b,b])
	var insulation := StandardMaterial3D.new()
	insulation.albedo_color = Color("#4f5550")
	insulation.roughness = .83
	wire.set_material(insulation)
	wire.commit(mesh)

	var leds := SurfaceTool.new()
	leds.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in LED_COUNT:
		var s := .14+span*float(i)/(LED_COUNT-1)
		var a := TAU*float(i)*1.31
		_band(leds,s-.010,s+.010,a-.34,a+.34,WRAP_RADIUS+.003)
	leds.set_material(lenses)
	leds.commit(mesh)
	return mesh


static func _normal(angle: float) -> Vector3:
	return Vector3(cos(angle),0.0,sin(angle))


static func _point(station: float, angle: float, radius: float) -> Vector3:
	return _normal(angle)*radius+Vector3.DOWN*station


static func _band(surface: SurfaceTool, start: float, end: float, a: float, b: float, radius: float) -> void:
	_quad(surface,[
		_point(start,a,radius),_point(end,a,radius),_point(end,b,radius),_point(start,b,radius)
	],[a,a,b,b])


static func _quad(surface: SurfaceTool, vertices: Array[Vector3], angles: Array[float]) -> void:
	for i in [0,1,2,0,2,3]:
		surface.set_normal(_normal(angles[i]))
		surface.add_vertex(vertices[i])
