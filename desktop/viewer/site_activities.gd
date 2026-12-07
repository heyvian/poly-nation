extends RefCounted

const Figures = preload("res://visitor_figures.gd")
const SiteMotion = preload("res://site_motion.gd")
const WOMEN := ["braided", "curly", "senior-bob", "long"]
const MEN := ["short", "cropped", "wavy", "bald"]
const COATS := [Color("#383638"), Color("#783642"), Color("#444d45"), Color("#493846"),
	Color("#52616c"), Color("#aa785c"), Color("#8c826b")]
const LEATHER := Color("#353130")
const STEEL := Color("#91a3a5")
const YELLOW := Color("#cb9250")

var groups: Array[Dictionary] = []
var person_count := 0
var props: Node3D
var materials: Dictionary = {}


func configure(parent: Node3D, entries: Array, capacities: Dictionary, seed: int) -> void:
	groups.clear()
	person_count = 0
	props = Node3D.new()
	props.name = "PublicActivities"
	parent.add_child(props)
	for entry in entries:
		var rng := RandomNumberGenerator.new()
		rng.seed = hash([seed, int(entry.style), entry.kind])
		var kind: String = entry.kind
		var frame := Transform3D(Basis(Vector3.UP, -float(entry.bearing)), SiteMotion.point(entry.point))
		var roster := [rng.randf() > .4, rng.randf() > .4]
		match kind:
			"trio-bench": roster = [false, true, false]
			"trio-wall": roster = [true, false, true]
			"picnic": roster.append(rng.randf() > .4)
			"slackline": roster.resize(1)
		var looks: Array[Dictionary] = []
		var height := rng.randf_range(1.60, 1.83)
		var social := kind in ["bench", "wall", "trio-bench", "trio-wall", "handhold"]
		for i in roster.size():
			var choices := WOMEN if roster[i] else MEN
			var cast: String = choices[(int(entry.style) + i) % choices.size()]
			var scale := (height + rng.randf_range(-.034, .034))/1.70
			var colour: Color = COATS[(int(entry.style)+i*2) % (5 if social else COATS.size())].srgb_to_linear()
			var complexion := rng.randi_range(0,7)
			var hair := 5 if cast in ["senior-bob", "bald"] else rng.randi_range(0,4)
			var trousers := 1 if social else rng.randi_range(0,3)
			colour.a = float(complexion | (hair << 3) | (trousers << 6))/255.0
			looks.append({"cast":cast, "size":Vector3(scale, scale, rng.randf_range(.89, 1.14)), "colour":colour})
		var group := {"kind":kind, "frame":frame, "phase":rng.randf_range(0.0, 32.0), "looks":looks, "styled":social,
			"active":true, "props":[]}
		if kind == "handhold":
			var path := PackedVector3Array()
			var lengths := PackedFloat32Array()
			var total := 0.0
			for value in entry.path:
				var p := SiteMotion.point(value)
				if not path.is_empty():
					var span := p.distance_to(path[-1])
					if span < .001:
						continue
					total += span
				path.append(p)
				lengths.append(total)
			if total < 2.0:
				continue
			group.merge({"path":path, "lengths":lengths, "total":total})
		elif entry.has("ends"):
			group.merge({"a":SiteMotion.point(entry.ends[0]), "b":SiteMotion.point(entry.ends[1])})
			var first_prop := props.get_child_count()
			_add_lawn_props(group)
			group.props = props.get_children().slice(first_prop)
		for look in looks:
			capacities[look.cast] = int(capacities.get(look.cast, 0)) + 1
		person_count += looks.size()
		groups.append(group)


func _shape(mesh: PrimitiveMesh, at: Vector3, size: Vector3, colour: Color) -> MeshInstance3D:
	var material: StandardMaterial3D = materials.get(colour)
	if material == null:
		material = StandardMaterial3D.new()
		material.albedo_color = colour
		material.roughness = .85
		materials[colour] = material
	var prop := MeshInstance3D.new()
	prop.mesh = mesh
	prop.material_override = material
	prop.position = at
	prop.scale = size
	props.add_child(prop)
	return prop


func _add_lawn_props(group: Dictionary) -> void:
	var frame: Transform3D = group.frame
	var a: Vector3 = group.a
	var b: Vector3 = group.b
	match group.kind:
		"slackline":
			for end in [a,b]:
				_shape(CylinderMesh.new(), end+Vector3.UP*.38, Vector3(.14,.40,.14), STEEL)
				_shape(CylinderMesh.new(), end+Vector3.UP*.035, Vector3(.47,.035,.47), LEATHER)
				_shape(CylinderMesh.new(), end+Vector3.UP*.79, Vector3(.15,.032,.15), YELLOW)
			group.strap = _shape(BoxMesh.new(), a, Vector3.ONE, YELLOW)
			group.strap_end = _shape(BoxMesh.new(), b, Vector3.ONE, YELLOW)
		"frisbee":
			group.ball = _shape(CylinderMesh.new(), a, Vector3(.265,.009,.265), Color("#d36945"))
		"football":
			group.ball = _shape(SphereMesh.new(), a, Vector3(.27,.156,.156), Color("#7c4432"))
		"picnic":
			var textile := _shape(BoxMesh.new(), frame.origin+Vector3.UP*.018, Vector3(2.10,.025,1.66), Color("#765464"))
			textile.rotation.y = frame.basis.get_euler().y
			for offset in [-.72,-.66,.66,.72]:
				var stripe := _shape(BoxMesh.new(), frame*Vector3(0,.032,offset), Vector3(2.09,.004,.025), Color("#caa389"))
				stripe.rotation.y = textile.rotation.y
			_shape(BoxMesh.new(), frame*Vector3(-.17,.11,.40), Vector3(.34,.19,.24), Color("#91704d"))
			_shape(CylinderMesh.new(), frame*Vector3(-.22,.134,.28), Vector3(.085,.114,.085), Color("#497477"))
			for i in 3:
				_shape(CylinderMesh.new(), frame*Vector3(.14*i-.15,.045,-.18), Vector3(.09,.022,.09), Color("#e1cdb8"))


func set_human_limit(limit: int) -> int:
	var used := 0
	for group in groups:
		var size: int = group.looks.size()
		group.active = used+size <= limit
		if group.active:
			used += size
		for item: Node3D in group.props:
			item.visible = group.active
	return used


func advance(figures: Figures, time: float, observer: Vector3, people: bool) -> void:
	props.visible = people
	if not people:
		return
	for group in groups:
		var frame: Transform3D = group.frame
		if not group.active or frame.origin.distance_squared_to(observer) > 280.0*280.0:
			continue
		var phase := time+float(group.phase)
		match group.kind:
			"bench", "trio-bench", "wall", "trio-wall": _meet(figures, group, phase, observer)
			"handhold": _hands(figures, group, phase, observer)
			"frisbee", "football": _toss(figures, group, phase, observer)
			"slackline": _balance(figures, group, phase, observer)
			"picnic":
				for i in group.looks.size():
					var angle := TAU*float(i)/3.0+.27
					var offset := Vector3(cos(angle)*.76,.02,sin(angle)*.64)
					_person(figures, group, i, offset, angle+PI+.08*sin(phase*.39+i), Figures.PICNIC, observer)


func _person(figures: Figures, group: Dictionary, index: int, offset: Vector3, heading: float,
		pose: float, observer: Vector3, trail := Vector3.ZERO) -> void:
	var look: Dictionary = group.looks[index]
	var root: Transform3D = group.frame
	var person := root*Transform3D(Basis(Vector3.UP,-heading).scaled_local(look.size),offset)
	var styled_pose := pose+128.0 if group.styled else pose
	figures.draw(look.cast, person, styled_pose, trail, look.colour,
		person.origin.distance_squared_to(observer) > Figures.DETAIL_DISTANCE*Figures.DETAIL_DISTANCE)


func _meet(figures: Figures, group: Dictionary, time: float, observer: Vector3) -> void:
	var contact := smoothstep(-.38,.40,sin(time*.52))
	var kind: String = group.kind
	var bench := kind in ["bench", "trio-bench"]
	var trio: bool = group.looks.size() == 3
	var slots := [Vector3(0,0,-.29), Vector3(0,0,.29)]
	var looks := [1.22,-1.22]
	var movements := [lerpf(Figures.BENCH,Figures.BENCH_KISS,contact),lerpf(Figures.BENCH,Figures.BENCH_KISS,contact)]
	if kind == "trio-bench":
		slots = [Vector3(.01,0,-.46), Vector3(-.025,0,0), Vector3(.04,0,.46)]
		looks = [1.30,.14*sin(time*.59),-1.33]
		movements = [movements[0],Figures.BENCH,movements[1]]
	elif not bench:
		slots = [Vector3(-.05,0,0),Vector3(.39,0,-.055)]
		looks = [.19,PI-.17]
		movements = [Figures.KISS,Figures.KISS]
		if trio:
			slots.append(Vector3(.08,0,.39))
			looks.append(-1.86)
			movements.append(Figures.NECK)
	for i in group.looks.size():
		var at: Vector3 = slots[i]
		var angle: float = looks[i]+.16*sin(time*.61+i)
		var closeness := (1.0-contact)*.12
		at -= Vector3(cos(angle),0,sin(angle))*closeness
		_person(figures,group,i,at,angle,movements[i],observer)


func _hands(figures: Figures, group: Dictionary, time: float, observer: Vector3) -> void:
	var total: float = group.total
	var distance := time*.98
	var cycle := fposmod(distance,2.0*total)
	var at := minf(cycle,2.0*total-cycle)
	var turn := .66
	var edge := minf(at,total-at)
	var eased := turn*smoothstep(0.0,turn,edge)
	if edge < turn:
		at = eased if at < total*.5 else total-eased
	var p: Vector3 = SiteMotion.route_position(group.path,group.lengths,at)
	var before: Vector3 = SiteMotion.route_position(group.path,group.lengths,maxf(0.0,at-.35))
	var after: Vector3 = SiteMotion.route_position(group.path,group.lengths,minf(total,at+.35))
	var vector := (after-before).normalized()
	var angle := atan2(vector.z,vector.x)
	var far := cycle-total
	var near := wrapf(cycle,-total,total)
	if absf(far) < turn:
		angle += PI*smoothstep(-turn,turn,far)
	elif absf(near) < turn:
		angle += PI*(1.0-smoothstep(-turn,turn,near))
	elif cycle > total:
		angle += PI
	var moving := group.duplicate()
	var frame := Transform3D(Basis(Vector3.UP,-angle),p)
	moving.frame = frame
	for i in 2:
		var scale: Vector3 = group.looks[i].size
		var pose := Figures.holding_hands_pose(Figures.walking_pose(distance,scale.x),1 if i == 0 else -1)
		var side := -.345 if i == 0 else .345
		_person(figures,moving,i,Vector3(0, .008, side),0.0,pose,observer,frame.basis.x*.14*smoothstep(0.0,.52,edge))


func _toss(figures: Figures, group: Dictionary, time: float, observer: Vector3) -> void:
	var frame: Transform3D = group.frame
	var a: Vector3 = frame.affine_inverse()*group.a
	var b: Vector3 = frame.affine_inverse()*group.b
	var frisbee: bool = group.kind == "frisbee"
	var release := Figures.FRISBEE if frisbee else Figures.FOOTBALL
	var segment := fposmod(time,5.4)
	var forward := segment < 2.7
	var local := fposmod(segment,2.7)
	var reach := smoothstep(.34,.67,local)*(1.0-smoothstep(.86,1.46,local))
	var amount := clampf((local-.68)/1.20,0.0,1.0)
	var a_hand := a+Vector3(.40,1.38,.22)
	var b_hand := b+Vector3(-.40,1.38,-.22)
	var ball := a_hand.lerp(b_hand,amount if forward else 1.0-amount)
	ball.y += 4.0*amount*(1.0-amount)*(.78 if frisbee else 1.65)
	group.ball.position = frame*ball
	group.ball.rotation = Vector3(.13*sin(time*7.0),time*8.0 if frisbee else frame.basis.get_euler().y,.12*sin(time*8.6))
	_person(figures,group,0,a,0.0,lerpf(Figures.CATCH,release,reach) if forward else Figures.CATCH,observer)
	_person(figures,group,1,b,PI,lerpf(Figures.CATCH,release,reach) if not forward else Figures.CATCH,observer)


func _strap(prop: MeshInstance3D, a: Vector3, b: Vector3) -> void:
	var gap := b-a
	prop.transform = Transform3D(Basis(Quaternion(Vector3.RIGHT,gap.normalized())).scaled_local(Vector3(gap.length(),.025,.065)),(a+b)*.5)


func _balance(figures: Figures, group: Dictionary, time: float, observer: Vector3) -> void:
	var frame: Transform3D = group.frame
	var a: Vector3 = group.a+Vector3.UP*.73
	var b: Vector3 = group.b+Vector3.UP*.73
	var path := fposmod(time,20.0)
	var position := .24+.52*smoothstep(0.0,10.0,minf(path,20.0-path))
	var p := a.lerp(b,position)-Vector3.UP*(.16+.028*sin(time*3.4))
	_strap(group.strap,a,p)
	_strap(group.strap_end,p,b)
	var pose := Figures.BALANCE+.5-.5*cos(time*4.8)
	var heading := PI*smoothstep(9.25,10.75,path)*(1.0-smoothstep(19.25,20.0,path))
	_person(figures,group,0,frame.affine_inverse()*p,heading,pose,observer)
