extends RefCounted

const WIRE_RADIUS := .0057
const LINK_HALF_WIDTH := .024
const LINK_PITCH := .093
const ARC_SEGMENTS := 6
const WIRE_SIDES := 6


static func build(length: float) -> ArrayMesh:
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var links := PackedInt32Array()
	var count := maxi(2,roundi((length-4.0*WIRE_RADIUS)/LINK_PITCH))
	var pitch := (length-4.0*WIRE_RADIUS)/count
	var straight := pitch*.5+WIRE_RADIUS-LINK_HALF_WIDTH
	var ring_count := 2*(ARC_SEGMENTS+1)
	for link in count:
		var first := vertices.size()
		var twist := Basis(Vector3.DOWN,.34+float(link%2)*PI*.5)
		var centre := Vector3.DOWN*(2.0*WIRE_RADIUS+(float(link)+.5)*pitch)
		for ring in ring_count:
			var top := ring <= ARC_SEGMENTS
			var sample := ring if top else ring-ARC_SEGMENTS-1
			var angle := PI*float(sample)/ARC_SEGMENTS+(0.0 if top else PI)
			var outward := Vector3(cos(angle),sin(angle),0.0)
			var bend := outward*LINK_HALF_WIDTH+Vector3.UP*(straight if top else -straight)
			for side in WIRE_SIDES:
				var sweep := TAU*float(side)/WIRE_SIDES
				var normal := outward*cos(sweep)+Vector3.BACK*sin(sweep)
				vertices.append(centre+twist*(bend+normal*WIRE_RADIUS))
				normals.append(twist*normal)
		for ring in ring_count:
			var a := first+ring*WIRE_SIDES
			var b := first+((ring+1)%ring_count)*WIRE_SIDES
			for side in WIRE_SIDES:
				var next := (side+1)%WIRE_SIDES
				links.append_array([a+side,a+next,b+side,a+next,b+next,b+side])

	# The same draw switches to a slim round strand once its link openings are subpixel.
	var far := PackedInt32Array()
	var first := vertices.size()
	for side in WIRE_SIDES:
		var angle := TAU*float(side)/WIRE_SIDES
		var normal := Vector3(cos(angle),0.0,sin(angle))
		var edge := normal*.017
		vertices.append_array([edge,edge+Vector3.DOWN*length])
		normals.append_array([normal,normal])
		var a := first+2*side
		var b := first+2*((side+1)%WIRE_SIDES)
		far.append_array([a,a+1,b,b,a+1,b+1])

	var surface := []
	surface.resize(Mesh.ARRAY_MAX)
	surface[Mesh.ARRAY_VERTEX] = vertices
	surface[Mesh.ARRAY_NORMAL] = normals
	surface[Mesh.ARRAY_INDEX] = links
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,surface,[],{.018:far})
	var steel := StandardMaterial3D.new()
	steel.albedo_color = Color("#788582")
	steel.metallic = .46
	steel.roughness = .43
	mesh.surface_set_material(0,steel)
	return mesh
