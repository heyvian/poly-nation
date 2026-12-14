extends RefCounted

const Figures = preload("res://visitor_figures.gd")
const Seasons = preload("res://presentation_seasons.gd")
const SiteMotion = preload("res://site_motion.gd")

const FRAME := Color("#b84733")
const DARK := Color("#292e31")
const METAL := Color("#a6b5b6")

var root: Node3D
var bike: Node3D
var looks: Array[Dictionary] = []
var skates: Array[Node3D] = []
var wheels: Array[Node3D] = []
var materials: Dictionary = {}
var court := Transform3D.IDENTITY
var route := PackedVector3Array()
var lengths := PackedFloat32Array()


func configure(parent: Node3D, capacities: Dictionary, seed: int, enabled: bool) -> void:
	root = null
	looks.clear()
	skates.clear()
	wheels.clear()
	route.clear()
	lengths.clear()
	court = Transform3D.IDENTITY
	if not enabled:
		return
	root = Node3D.new()
	root.name = "Seasonal court activities"
	parent.add_child(root)
	root.hide()
	for i in 7:
		var role := "toddler" if i < 4 else "cycle" if i == 4 else "adult"
		var look := Figures.generated_look(seed,"splash-court/%d" % i,role)
		if i < 4:
			look.size *= 1.18
			look.colour = Color(["#e26243","#ecb949","#488e91","#b66ead"][i]).srgb_to_linear()
			look.colour.a = float(4+i+(i<<3)+((i%4)<<6))/255.0
			var blades := Node3D.new()
			root.add_child(blades)
			for side in [-1.0,1.0]:
				var blade := Vector3(.065+side*.08,.026,-side*.123)
				_box(blades,blade,Vector3(.26,.023,.013),METAL,Seasons.WINTER)
				_box(blades,blade+Vector3(0,.018,0),Vector3(.15,.022,.034),DARK,Seasons.WINTER)
			skates.append(blades)
		elif i == 4:
			look.cast = "short"
		looks.append(look)
		capacities[look.cast] = int(capacities.get(look.cast,0))+1
	bike = Node3D.new()
	bike.name = "Bicycle and winter ski-bike"
	root.add_child(bike)
	_build_bike()


func stop() -> void:
	if is_instance_valid(root):
		root.hide()


func advance(figures: Figures, fitted: Transform3D, promenade: Array, time: float) -> void:
	if not is_instance_valid(root):
		return
	if court != fitted:
		court = fitted
		_fit_bike_route(promenade)
	root.show()
	for i in 4:
		var lap := time*.54+float(i)*TAU/4.0
		var lane := 1.0-.07*float(i%2)
		var at := Vector3(cos(lap)*5.25*lane,-.027,sin(lap)*1.10*lane)
		var forward := Vector3(-sin(lap)*5.25,0,cos(lap)*1.10).normalized()
		var heading := atan2(forward.z,forward.x)
		var pose := Figures.COURT_PLAY_POSE+Figures.walking_pose(time*2.38+float(i)*.26,looks[i].size.y)
		var frame := court*Transform3D(Basis(Vector3.UP,-heading),at)
		_draw(figures,i,frame,pose)
		# The skating pose is raised to clear its blades. Summer shoes meet the splash pad.
		var skate_frame := frame
		skate_frame.origin.y += .027
		skates[i].transform = skate_frame.scaled_local(looks[i].size)
	for i in range(5,7):
		var walk := time*.44+float(i-5)*.28
		var at := Vector3(5.35*sin(walk),-.017,-3.85-float(i-5)*.55)
		var speed := absf(cos(walk))
		var heading := 0.0 if cos(walk) >= 0 else PI
		var frame := court*Transform3D(Basis(Vector3.UP,-heading),at)
		var stride := Figures.walking_pose(time*1.45,looks[i].size.y)
		_draw(figures,i,frame,Figures.PRESENTATION_OPACITY+stride,frame.basis.x*speed*.07)
	_ride(figures,time)


func _draw(figures: Figures, index: int, frame: Transform3D, pose: float, trail := Vector3.ZERO) -> void:
	var look: Dictionary = looks[index]
	figures.draw(look.cast,frame.scaled_local(look.size),pose,trail,look.colour)


func _fit_bike_route(promenade: Array) -> void:
	route.clear()
	lengths.clear()
	var distance := 0.0
	for point: Array in promenade:
		var at := SiteMotion.point(point)
		if not route.is_empty():
			var gap := route[-1].distance_to(at)
			if gap < .004:
				continue
			distance += gap
		route.append(at)
		lengths.append(distance)
	if route.size() < 2:
		route.clear()
		lengths.clear()


func _ride(figures: Figures, time: float) -> void:
	bike.visible = not route.is_empty()
	if route.is_empty():
		return
	var leg := Seasons.SWEEP_SECONDS+Seasons.END_HOLD
	var phase := fposmod(time,2.0*leg)/leg
	var distance := smoothstep(0.0,1.0,1.0-absf(1.0-phase))*lengths[-1]
	var at := SiteMotion.route_position(route,lengths,distance)
	var a := SiteMotion.route_position(route,lengths,maxf(0.0,distance-.60))
	var b := SiteMotion.route_position(route,lengths,minf(lengths[-1],distance+.60))
	var direction := b-a if phase < 1.0 else a-b
	bike.transform = Transform3D(Basis(Vector3.UP,-atan2(direction.z,direction.x)),at)
	var pedal := fposmod(distance/.34,TAU)
	for wheel in wheels:
		wheel.rotation.z = -distance/.34
	_draw(figures,4,bike.transform,Figures.PRESENTATION_OPACITY+Figures.PEDAL_START+pedal/TAU*Figures.PEDAL_FRAMES)


func _build_bike() -> void:
	var rear := Vector3(-.61,.34,0)
	var front := Vector3(.62,.34,0)
	var saddle := Vector3(-.18,.94,0)
	var crank := Vector3(-.03,.37,0)
	var mast := Vector3(.46,.83,0)
	for edge in [[rear,saddle],[rear,crank],[crank,saddle],[saddle,mast],[mast,crank]]:
		_tube(bike,edge[0],edge[1],.049,FRAME)
	_tube(bike,mast,front,.043,METAL,Seasons.SUMMER)
	_tube(bike,mast,Vector3(.65,.11,0),.061,METAL,Seasons.WINTER)
	_tube(bike,mast,Vector3(.36,1.035,0),.032,DARK)
	_tube(bike,Vector3(.36,1.053,-.245),Vector3(.36,1.053,.245),.038,DARK)
	_box(bike,saddle,Vector3(.26,.048,.155),DARK)
	_box(bike,Vector3(.65,.059,0),Vector3(.68,.039,.12),Color("#25808b"),Seasons.WINTER)
	var tip := _box(bike,Vector3(1.035,.09,0),Vector3(.18,.032,.12),Color("#25808b"),Seasons.WINTER)
	tip.rotation.z = .30
	_wheel(rear,1)
	_wheel(front,Seasons.SUMMER)


func _wheel(hub: Vector3, layer: int) -> void:
	var wheel := Node3D.new()
	bike.add_child(wheel)
	wheel.position = hub
	var tyre := TorusMesh.new()
	tyre.inner_radius = .299
	tyre.outer_radius = .345
	tyre.rings = 24
	tyre.ring_segments = 8
	var rim := _part(wheel,tyre,Vector3.ZERO,DARK,layer)
	rim.rotation.x = PI*.5
	for i in 6:
		var ray := Vector3(cos(float(i)*PI/6.0),sin(float(i)*PI/6.0),0)*.306
		_tube(wheel,-ray,ray,.010,METAL,layer)
	wheels.append(wheel)


func _tube(parent: Node3D, a: Vector3, b: Vector3, width: float, colour: Color, layer := 1) -> void:
	var rod := CylinderMesh.new()
	rod.height = a.distance_to(b)
	rod.top_radius = width*.5
	rod.bottom_radius = rod.top_radius
	rod.radial_segments = 8
	rod.rings = 1
	_part(parent,rod,(a+b)*.5,colour,layer).basis = Basis(Quaternion(Vector3.UP,(b-a).normalized()))


func _box(parent: Node3D, at: Vector3, size: Vector3, colour: Color, layer := 1) -> MeshInstance3D:
	var box := BoxMesh.new()
	box.size = size
	return _part(parent,box,at,colour,layer)


func _part(parent: Node3D, mesh: PrimitiveMesh, at: Vector3, colour: Color, layer: int) -> MeshInstance3D:
	if not materials.has(colour):
		var finish := StandardMaterial3D.new()
		finish.albedo_color = colour
		finish.roughness = .72
		materials[colour] = finish
	mesh.material = materials[colour]
	var instance := MeshInstance3D.new()
	instance.mesh = mesh
	instance.position = at
	instance.layers = layer
	parent.add_child(instance)
	return instance
