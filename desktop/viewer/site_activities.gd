extends RefCounted

const Figures = preload("res://visitor_figures.gd")
const SiteMotion = preload("res://site_motion.gd")
const CourtPlay = preload("res://seasonal_court_activity.gd")
const WOMEN := ["braided", "curly", "senior-bob", "long"]
const MEN := ["short", "cropped", "wavy", "bald"]
const COATS := [Color("#383638"), Color("#783642"), Color("#444d45"), Color("#493846"),
	Color("#52616c"), Color("#aa785c"), Color("#8c826b")]
const LEATHER := Color("#353130")
const STEEL := Color("#91a3a5")
const YELLOW := Color("#cb9250")
const KISS_CYCLE := 8.4
# Relative to the baked centre of the practice ice. See drawSiteRinseParks.
const RINK_BENCHES := [Vector3(-1.79,.437,5.26), Vector3(1.79,.437,5.26)]

var groups: Array[Dictionary] = []
var person_count := 0
var props: Node3D
var materials: Dictionary = {}
var cattail_sites: Array = []
var cattail_couple := {}
var cattail_view := Transform3D.IDENTITY
var cattail_lens := 0.0
var cattail_size := Vector2.ZERO
var cattail_allowed := false
var winter_courts: Array[Dictionary] = []
var comparison_courts: Array[Dictionary] = []
var active_court := -1
var winter_court_allowed := false
var court_play := CourtPlay.new()
var lobby_frames: Array[Dictionary] = []
var lobby := {}
var lobby_props: Node3D
var lobby_looks: Array[Dictionary] = []
var lobby_piece: Node3D
var lobby_cup: Node3D
var presentation_time := 0.0


func configure(parent: Node3D, entries: Array, capacities: Dictionary, seed: int, poles: Array,
		courts: Array, lobbies: Array, seasonal: bool) -> void:
	groups.clear()
	winter_courts.clear()
	comparison_courts.clear()
	active_court = -1
	cattail_couple.clear()
	cattail_sites = poles
	cattail_lens = 0.0
	person_count = 0
	props = Node3D.new()
	props.name = "PublicActivities"
	parent.add_child(props)
	court_play.configure(props,capacities,seed,seasonal)
	_configure_lobbies(lobbies,capacities,seed)
	var placements := entries.duplicate()
	if not poles.is_empty():
		placements.append({"kind":"cattail","style":0,"point":poles[0].point,"bearing":poles[0].bearing})
	var shoulder_lean_added := false
	for entry in placements:
		var rng := RandomNumberGenerator.new()
		rng.seed = hash([seed, int(entry.style), entry.kind])
		var kind: String = entry.kind
		if kind == "bench" and not shoulder_lean_added:
			kind = "bench-lean"
			shoulder_lean_added = true
		var frame := Transform3D(Basis(Vector3.UP, -float(entry.bearing)), SiteMotion.point(entry.point))
		var roster := [rng.randf() > .4, rng.randf() > .4]
		match kind:
			"trio-bench": roster = [false, true, false]
			"trio-wall", "canal-trio": roster = [true, false, true]
			"volleyball": roster = [true, false, false, true]
			"cattail": roster = [true,false]
			"picnic": roster.append(rng.randf() > .4)
			"slackline", "soccer-stall": roster.resize(1)
		var activity_cast: Array = []
		match kind:
			"bench-spectators": activity_cast = ["curly","long"]
			"bench-break": activity_cast = ["short"]
			"picnic": activity_cast = ["cropped"]
			"soccer-stall": activity_cast = ["wavy"]
			"canal-pair", "canal-trio":
				var activity: String = entry.get("activity","chat")
				if activity in ["wine","beer"]:
					activity_cast = ["short","braided","wavy"]
				elif activity == "chat":
					activity_cast = ["cropped","curly","wavy"]
		var looks: Array[Dictionary] = []
		var height := rng.randf_range(1.60, 1.83)
		var social := kind in ["bench", "bench-lean", "wall", "trio-bench", "trio-wall", "handhold", "cattail", "canal-pair", "canal-trio"]
		for i in roster.size():
			var choices := WOMEN if roster[i] else MEN
			var cast: String = choices[(int(entry.style) + i) % choices.size()]
			if i < activity_cast.size():
				cast = activity_cast[i]
			var scale := (height + rng.randf_range(-.034, .034))/1.70
			var colour: Color = COATS[(int(entry.style)+i*2) % (5 if social else COATS.size())].srgb_to_linear()
			var complexion := rng.randi_range(0,7)
			var hair := 5 if cast in ["senior-bob", "bald"] else rng.randi_range(0,4)
			var trousers := 1 if social else rng.randi_range(0,3)
			colour.a = float(complexion | (hair << 3) | (trousers << 6))/255.0
			looks.append({"cast":cast, "size":Vector3(scale, scale, rng.randf_range(.89, 1.14)), "colour":colour})
		if kind == "cattail":
			looks[0] = {"cast":"elder-woman", "size":Vector3(1.0,.985,1.0),
				"colour":Color("#6f475f").srgb_to_linear()}
			looks[0].colour.a = float(5 | (6 << 3) | (1 << 6))/255.0
			looks[1] = {"cast":"elder-man", "size":Vector3(1.0,1.02,1.0),
				"colour":Color("#4b6163").srgb_to_linear()}
			looks[1].colour.a = float(5 | (7 << 3) | (2 << 6))/255.0
		var group := {"kind":kind, "frame":frame, "phase":rng.randf_range(0.0, 32.0), "looks":looks, "styled":social,
			"active":true, "props":[]}
		if kind in ["canal-pair","canal-trio"]:
			group.activity = entry.get("activity","kiss" if kind == "canal-pair" else "chat")
			if group.activity in ["wine","beer"]:
				group.drink = _canal_drink(group.activity)
				group.props = [group.drink]
		elif kind == "handhold":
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
		elif entry.has("ends") or kind in ["bench-break", "volleyball"]:
			if entry.has("ends"):
				group.merge({"a":SiteMotion.point(entry.ends[0]), "b":SiteMotion.point(entry.ends[1])})
			if kind == "volleyball":
				group.width = float(entry.width)
			var first_prop := props.get_child_count()
			_add_lawn_props(group)
			group.props = props.get_children().slice(first_prop)
		for look in looks:
			capacities[look.cast] = int(capacities.get(look.cast, 0)) + 1
		if kind == "cattail":
			group.active = false
			cattail_couple = group
			continue
		person_count += looks.size()
		groups.append(group)
	for court in courts:
		var group := _court_group(court,seed,winter_courts.size())
		for look in group.looks:
			capacities[look.cast] = int(capacities.get(look.cast,0))+1
		winter_courts.append(group)
	if winter_courts.is_empty():
		# The same sheltered bench can host the comparison's pair in summer.
		for cast: String in ["short","curly"]:
			capacities[cast] = int(capacities.get(cast,0))+1

func _court_group(court: Dictionary, seed: int, index: int) -> Dictionary:
	var looks := [Figures.generated_look(seed,"winter-court/%d/0" % index,"walk"),
		Figures.generated_look(seed,"winter-court/%d/1" % index,"walk")]
	if court.rink:
		for i in looks.size():
			# Both meshes have the seated poses. Keep shoe height close to the paving.
			looks[i].cast = ["short","curly"][i]
			looks[i].size.y = .96
	return {"kind":"winter-court","rink":court.rink,"looks":looks,"styled":true,"promenade":court.get("promenade",[]),
		"frame":Transform3D(Basis(Vector3.UP,-float(court.bearing)),SiteMotion.point(court.point)), "bench":0}

func compare_courts(winter_groups: Array, metadata := {}) -> void:
	comparison_courts.assign(winter_groups.filter(func(court: Dictionary): return court.rink).duplicate(true))
	active_court = -1
	court_play.stop()
	if not comparison_courts.is_empty():
		return
	if metadata.is_empty():
		return
	comparison_courts.assign(winter_courts.filter(func(court: Dictionary): return court.rink).duplicate(true))
	if not comparison_courts.is_empty():
		return
	# Older scene caches store the centre and bearing in the fitted splash-court shot.
	for slide: Dictionary in metadata.get("presentation",[]):
		if slide.id != "drParcel4" or slide.get("views",[]).is_empty():
			continue
		var shot: Dictionary = slide.views[0]
		if shot.label not in ["Splash park and shelter","Practice ice and warming shelter"]:
			return
		var bearing := float(shot.az)+PI*.5-.30
		var point := SiteMotion.point(shot.target)+Basis(Vector3.UP,-bearing)*Vector3(0,-.955,-3.2)
		comparison_courts.append(_court_group({"rink":true,"bearing":bearing,"point":[point.x,point.y,point.z]},int(metadata.seed),0))
		return

func focus_winter_court(camera: Camera3D) -> void:
	active_court = -1
	if camera == null:
		court_play.stop()
		return
	var center := camera.get_viewport().get_visible_rect().get_center()
	var best := INF
	var courts := comparison_courts if not comparison_courts.is_empty() else winter_courts
	for i in courts.size():
		var target: Vector3 = courts[i].frame.origin+Vector3.UP*.5
		if not camera.is_position_in_frustum(target):
			continue
		var distance := camera.global_position.distance_to(target)
		if distance > 110.0:
			continue
		var rank := camera.unproject_position(target).distance_to(center)+distance*.55
		if rank < best:
			best = rank
			active_court = i
	if active_court < 0 or not courts[active_court].rink:
		return
	var court := courts[active_court]
	var frame: Transform3D = court.frame
	best = INF
	for i in RINK_BENCHES.size():
		var seat: Vector3 = frame*(RINK_BENCHES[i]+Vector3.UP*.56)
		if not camera.is_position_in_frustum(seat):
			continue
		var rank := camera.unproject_position(seat).distance_to(center)
		if rank < best:
			best = rank
			court.bench = i

func focus_cattail(camera: Camera3D) -> void:
	if cattail_couple.is_empty():
		return
	if camera == null:
		cattail_couple.active = false
		cattail_lens = 0.0
		return
	var size := camera.get_viewport().get_visible_rect().size
	if size.x < 1.0 or size.y < 1.0:
		return
	if cattail_view.is_equal_approx(camera.global_transform) and cattail_size == size and is_equal_approx(cattail_lens,camera.fov):
		return
	cattail_view = camera.global_transform
	cattail_size = size
	cattail_lens = camera.fov
	cattail_couple.active = false
	var score := INF
	for site in cattail_sites:
		var near := SiteMotion.point(site.point)
		var far := SiteMotion.point(site.far)
		var centre := (near+far)*.5+Vector3.UP*.90
		var to_eye := camera.global_position-centre
		var distance := to_eye.length()
		if distance < 2.8 or distance > 58.0 or camera.is_position_behind(centre):
			continue
		var lower := camera.unproject_position(centre-Vector3.UP*.81)/size
		var upper := camera.unproject_position(centre+Vector3.UP*.82)/size
		if lower.y > .93 or upper.y < .12 or upper.x < .07 or upper.x > .93:
			continue
		var facing := (far-near).normalized()
		var view_side := facing.dot(to_eye/distance)
		if view_side < .18 or view_side > .90:
			continue
		var rank := distance*.026+absf(upper.x-.57)*2.0+absf(view_side-.62)*.85
		if rank >= score:
			continue
		score = rank
		cattail_couple.active = true
		cattail_couple.frame = Transform3D(Basis(Vector3.UP,-float(site.bearing)),near)
		cattail_couple.partner = cattail_couple.frame.affine_inverse()*far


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
	var a: Vector3 = group.get("a", frame.origin)
	var b: Vector3 = group.get("b", frame.origin)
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
		"volleyball":
			group.ball = _shape(SphereMesh.new(), a, Vector3.ONE*.215, Color("#f2eddb"))
		"soccer-stall":
			group.ball = _shape(SphereMesh.new(), frame.origin, Vector3.ONE*.218, Color("#e4dbb5"))
		"bench-break":
			group.cup = _shape(CylinderMesh.new(), frame.origin, Vector3(.078,.047,.078), Color("#a76850"))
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


func _canal_drink(kind: String) -> Node3D:
	var drink := Node3D.new()
	drink.name = "Wine glass" if kind == "wine" else "Beer can"
	props.add_child(drink)
	var parts: Array[MeshInstance3D] = []
	if kind == "wine":
		var bowl := CylinderMesh.new()
		bowl.top_radius = .037
		bowl.bottom_radius = .020
		bowl.height = .064
		var glass := _shape(bowl,Vector3(0,.028,0),Vector3.ONE,Color("#d5ebe66e"))
		var material := glass.material_override as StandardMaterial3D
		material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		material.roughness = .20
		parts = [glass,
			_shape(CylinderMesh.new(),Vector3(0,.018,0),Vector3(.050,.041,.050),Color("#671b34")),
			_shape(CylinderMesh.new(),Vector3(0,-.029,0),Vector3(.009,.048,.009),Color("#b7cdc7")),
			_shape(CylinderMesh.new(),Vector3(0,-.055,0),Vector3(.049,.006,.049),Color("#b7cdc7"))]
	else:
		parts = [_shape(CylinderMesh.new(),Vector3.ZERO,Vector3(.058,.107,.058),Color("#3a7873")),
			_shape(CylinderMesh.new(),Vector3(0,.055,0),Vector3(.057,.005,.057),STEEL),
			_shape(CylinderMesh.new(),Vector3(0,-.055,0),Vector3(.056,.004,.056),STEEL),
			_shape(CylinderMesh.new(),Vector3(0,-.009,0),Vector3(.059,.020,.059),Color("#dec486"))]
	for part in parts:
		part.reparent(drink,false)
	return drink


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
	if cattail_allowed and cattail_couple.get("active",false):
		_kiss_against_pole(figures,time,observer)
	if winter_court_allowed and active_court >= 0:
		var courts := comparison_courts if not comparison_courts.is_empty() else winter_courts
		_use_winter_court(figures,courts[active_court],time,observer)
	if not comparison_courts.is_empty() and active_court >= 0 and winter_court_allowed:
		var court: Dictionary = comparison_courts[active_court]
		court_play.advance(figures,court.frame,court.promenade,presentation_time)
	else:
		court_play.stop()
	if not lobby.is_empty():
		_play_lobby(figures,presentation_time,observer)
	for group in groups:
		var frame: Transform3D = group.frame
		if not group.active or frame.origin.distance_squared_to(observer) > 280.0*280.0:
			continue
		var phase := time+float(group.phase)
		match group.kind:
			"bench", "trio-bench", "wall", "trio-wall": _meet(figures, group, phase, observer)
			"canal-pair", "canal-trio": _canal_group(figures,group,phase,observer)
			"volleyball": _volleyball(figures,group,phase,observer)
			"bench-lean":
				_person(figures,group,0,Vector3(.025,0,-.22),.10,Figures.BENCH_LEAN,observer)
				_person(figures,group,1,Vector3(-.015,0,.22),-.20+.10*sin(phase*.39),Figures.BENCH,observer)
			"bench-spectators":
				for i in group.looks.size():
					var gesture := fposmod(phase+i*2.4,12.0)
					var sample := minf(1,gesture/4.7)*Figures.ACTIVITY_SPAN
					var cast: String = group.looks[i].cast
					var pose := figures.activity_pose(cast,sample,Figures.BENCH) if gesture < 4.7 else Figures.BENCH
					_person(figures,group,i,Vector3(0,0,-.30+.60*i),-.12+.24*i,pose,observer)
			"bench-break":
				_captured_prop(figures,group,phase,14.5,Vector3(0,0,-.30),Figures.BENCH,observer,group.cup)
				_person(figures,group,1,Vector3(0,0,.30),-.18,Figures.BENCH,observer)
			"handhold": _hands(figures, group, phase, observer)
			"frisbee", "football": _toss(figures, group, phase, observer)
			"slackline": _balance(figures, group, phase, observer)
			"soccer-stall":
				_captured_prop(figures,group,phase,5.7,Vector3(0,.01,0),37.0,observer,group.ball)
			"picnic":
				for i in group.looks.size():
					var angle := TAU*float(i)/3.0+.27
					var offset := Vector3(cos(angle)*.76,.02,sin(angle)*.64)
					var pose := figures.activity_pose(group.looks[i].cast,0,Figures.PICNIC) if i == 0 else Figures.PICNIC
					_person(figures, group, i, offset, angle+PI+.08*sin(phase*.39+i), pose, observer)

func _use_winter_court(figures: Figures, court: Dictionary, time: float, observer: Vector3) -> void:
	if court.rink:
		var bench: Vector3 = RINK_BENCHES[court.bench]
		for i in 2:
			var side := float(i*2-1)
			var turn := .43+.063*sin(time*.62+i*2.1)
			var pose := Figures.BENCH if i == 0 else Figures.BENCH_LEAN
			_person(figures,court,i,bench+Vector3(side*.43,0,-.04),-PI*.5-side*turn,pose,observer)
		return
	for i in 2:
		var phase := time*.56+float(i)*PI
		var offset := Vector3(-1.58+float(i)*2.35,0,-1.25+.15*sin(phase))
		var pose := Figures.PICNIC if i == 0 else Figures.BENCH_LEAN
		_person(figures,court,i,offset,.53-float(i)*1.25,pose,observer)

func _captured_prop(figures: Figures, group: Dictionary, time: float, duration: float, offset: Vector3,
		fallback: float, observer: Vector3, prop: MeshInstance3D) -> void:
	var sample := fposmod(time,duration)/duration*Figures.ACTIVITY_SPAN
	var cast: String = group.looks[0].cast
	var pose := figures.activity_pose(cast,sample,fallback)
	var actor := _person(figures,group,0,offset,.06,pose,observer)
	var anchor := figures.activity_prop(cast,sample)
	prop.visible = anchor != Vector3.ZERO
	prop.position = actor*anchor

func _kiss_against_pole(figures: Figures, time: float, observer: Vector3) -> void:
	var group := cattail_couple
	var phase := fposmod(time,KISS_CYCLE)/KISS_CYCLE
	var partner: Vector3 = group.partner
	partner.z -= .008
	if not group.has("kiss_offset"):
		group.kiss_offset = _fit_kiss(figures,group,Figures.POLE_BACK,Figures.POLE_FRONT,Figures.POLE_FRAMES,
			partner,0.0,PI)
	partner += group.kiss_offset
	var frame := _kiss_phase(phase)*Figures.POLE_FRAMES
	var release := 1.0 - smoothstep(.16,.31,phase)*(1.0-smoothstep(.70,.87,phase))
	_person(figures,group,0,Vector3.ZERO,.035*release*sin(time*.88),Figures.POLE_BACK+frame,observer)
	_person(figures,group,1,partner,PI-.045*release*sin(time*.77+.8),Figures.POLE_FRONT+frame,observer)


func _kiss_phase(clock: float) -> float:
	# Let the pair meet, stay close for a breath, then part together.
	return .44*smoothstep(.04,.34,clock)+.14*smoothstep(.34,.67,clock)+.42*smoothstep(.67,.97,clock)


func _fit_kiss(figures: Figures, group: Dictionary, first_pose: float, second_pose: float, span: float,
		spacing: Vector3, first_heading: float, second_heading: float, first_index := 0, second_index := 1) -> Vector3:
	var first: Dictionary = group.looks[first_index]
	var second: Dictionary = group.looks[second_index]
	var first_lips := figures.lip_centre(first.cast,first_pose+.51*span)
	var second_lips := figures.lip_centre(second.cast,second_pose+.51*span)
	if first_lips == Vector3.ZERO or second_lips == Vector3.ZERO:
		return Vector3.ZERO
	var first_basis := Basis(Vector3.UP,-first_heading)
	var second_basis := Basis(Vector3.UP,-second_heading)
	var first_size: Vector3 = first.size
	var second_size: Vector3 = second.size
	var contact := first_basis*(first_lips*first_size)+first_basis.x*.008
	second_size.y = clampf((contact.y-spacing.y)/second_lips.y,second_size.y*.972,second_size.y*1.028)
	second.size = second_size
	var correction := contact-second_basis*(second_lips*second_size)-spacing
	# Fit once for the whole exchange, keeping the actors' feet in their fitted stance.
	return Vector3(clampf(correction.x,-.085,.085),0,clampf(correction.z,-.055,.055))


func _person(figures: Figures, group: Dictionary, index: int, offset: Vector3, heading: float,
		pose: float, observer: Vector3, trail := Vector3.ZERO) -> Transform3D:
	var look: Dictionary = group.looks[index]
	var root: Transform3D = group.frame
	var person := root*Transform3D(Basis(Vector3.UP,-heading).scaled_local(look.size),offset)
	var styled_pose := pose
	if group.styled or pose >= Figures.ACTIVITY_START:
		styled_pose += -Figures.CapturedWalk.STREET_BAND if pose <= -Figures.CapturedWalk.POSE_OFFSET else 128.0
	if group.kind in ["cattail","winter-court","lobby"]:
		styled_pose += Figures.PRESENTATION_OPACITY
	figures.draw(look.cast, person, styled_pose, trail, look.colour,
		person.origin.distance_squared_to(observer) > Figures.DETAIL_DISTANCE*Figures.DETAIL_DISTANCE)
	return person


func _meet(figures: Figures, group: Dictionary, time: float, observer: Vector3) -> void:
	var contact := smoothstep(-.38,.40,sin(time*.52))
	var kind: String = group.kind
	var bench := kind in ["bench", "trio-bench"]
	var trio: bool = group.looks.size() == 3
	var slots := [Vector3(0,0,-.29), Vector3(0,0,.29)]
	var looks := [1.22,-1.22]
	var movements := [lerpf(Figures.BENCH,Figures.BENCH_KISS,contact),lerpf(Figures.BENCH,Figures.BENCH_KISS,contact)]
	if kind == "trio-bench":
		var attention := sin(time*.41)
		var left := smoothstep(.18,.77,-attention)
		var right := smoothstep(.18,.77,attention)
		contact = maxf(left,right)
		# Give the centre partner time to turn before the next approach.
		slots = [Vector3(.05+.09*right,0,-.43), Vector3(.02,0,.03*(right-left)), Vector3(.05+.09*left,0,.43)]
		looks = [1.33-.19*right,1.40*clampf(attention*1.42,-1.0,1.0),-1.33+.19*left]
		movements = [lerpf(Figures.BENCH,Figures.BENCH_KISS,maxf(left,.58*right)),
			lerpf(Figures.BENCH,Figures.BENCH_KISS,contact),
			lerpf(Figures.BENCH,Figures.BENCH_KISS,maxf(right,.58*left))]
	elif not bench:
		var frame := _kiss_phase(fposmod(time,KISS_CYCLE)/KISS_CYCLE)*Figures.POLE_FRAMES
		slots = [Vector3(-.05,0,0),Vector3(.51,0,-.018)]
		looks = [.065,PI-.065]
		movements = [Figures.POLE_BACK+frame,Figures.POLE_FRONT+frame]
		if not group.has("kiss_offset"):
			var back := Figures.POLE_BACK if trio else Figures.QUICK_KISS_BACK
			var front := Figures.POLE_FRONT if trio else Figures.QUICK_KISS_FRONT
			var span := Figures.POLE_FRAMES if trio else Figures.QUICK_KISS_FRAMES
			group.kiss_offset = _fit_kiss(figures,group,back,front,span,slots[1]-slots[0],looks[0],looks[1])
		slots[1] += group.kiss_offset
		if trio:
			slots.append(Vector3(.08,0,.39))
			looks.append(-1.86)
			movements.append(Figures.NECK)
		else:
			var clock := fposmod(time,16.0)
			if clock < 5.7:
				var quick := _kiss_phase(clock/5.7)*Figures.QUICK_KISS_FRAMES
				movements = [Figures.QUICK_KISS_BACK+quick,Figures.QUICK_KISS_FRONT+quick]
			elif clock < 10.8:
				var gesture := (clock-5.7)/5.1*Figures.BLOW_KISS_FRAMES
				movements = [Figures.BLOW_KISS+gesture,37.0]
			else:
				movements = [37.0,37.0]
	for i in group.looks.size():
		var at: Vector3 = slots[i]
		var angle: float = looks[i]+(.16 if bench or i==2 else .04)*sin(time*.61+i)
		var closeness := (1.0-contact)*.12 if bench or i==2 else 0.0
		at -= Vector3(cos(angle),0,sin(angle))*closeness
		_person(figures,group,i,at,angle,movements[i],observer)


func _canal_group(figures: Figures, group: Dictionary, time: float, observer: Vector3) -> void:
	if group.activity == "kiss":
		if group.looks.size() == 3:
			_canal_trio(figures,group,time,observer)
			return
		# Most of the time the couple is sitting and looking around.
		var beat := fposmod(time,33.0)
		var contact := smoothstep(8.4,10.9,beat)*(1.0-smoothstep(13.9,16.4,beat))
		var angle := lerpf(.37,1.05,contact)
		var seats := [Vector3(.028*contact,-.029,-.264),Vector3(.028*contact,-.029,.264)]
		if not group.has("kiss_offset"):
			group.kiss_offset = _fit_kiss(figures,group,Figures.BENCH_KISS,Figures.BENCH_KISS,0.0,
				seats[1]-seats[0],1.05,-1.05)
		seats[1] += group.kiss_offset*contact
		for i in 2:
			_person(figures,group,i,seats[i],angle*(1-2*i),lerpf(Figures.BENCH,Figures.BENCH_KISS,contact),observer)
		return
	var places := [-.59,0.0,.59] if group.kind == "canal-trio" else [-.34,.34]
	for i in group.looks.size():
		var cast: String = group.looks[i].cast
		var heading := (.34 if i == 0 else -.32 if i == group.looks.size()-1 else 0.0)+.13*sin(time*.58+i)
		var cross_legged := cast in ["braided","cropped"]
		var at := Vector3(-.50 if cross_legged else 0.0,-.029,places[i])
		var pose := figures.cross_legged_pose(cast) if cross_legged else Figures.BENCH
		if i==0 and group.has("drink"):
			var beat := fposmod(time,23.0)
			var progress := clampf((beat-6.0)/5.8,0.0,1.0)
			var sample := progress*Figures.ACTIVITY_SPAN
			var actor := _person(figures,group,i,at,heading,figures.activity_pose(cast,sample,pose),observer)
			var grip := figures.activity_prop(cast,sample)
			var tilt := .38*smoothstep(.22,.52,progress)*(1.0-smoothstep(.65,.9,progress))
			group.drink.visible = grip != Vector3.ZERO
			group.drink.transform = Transform3D(actor.basis.orthonormalized()*Basis(Vector3.FORWARD,tilt),actor*grip)
		else:
			_person(figures,group,i,at,heading,pose,observer)

func _canal_trio(figures: Figures, group: Dictionary, time: float, observer: Vector3) -> void:
	var beat := fposmod(time,51.0)
	var left := smoothstep(8.4,10.9,beat)*(1.0-smoothstep(13.9,16.4,beat))
	var right := smoothstep(30.1,32.6,beat)*(1.0-smoothstep(35.6,38.1,beat))
	var seats := [Vector3(.028*left,-.029,-.53),Vector3(.028*maxf(left,right),-.029,0),Vector3(.028*right,-.029,.53)]
	if not group.has("trio_left"):
		group.trio_left = _fit_kiss(figures,group,Figures.BENCH_KISS,Figures.BENCH_KISS,0.0,seats[1]-seats[0],1.05,-1.05)
		group.trio_right = _fit_kiss(figures,group,Figures.BENCH_KISS,Figures.BENCH_KISS,0.0,seats[2]-seats[1],1.05,-1.05,1,2)
	seats[1] += group.trio_left*left
	seats[2] += group.trio_right*right
	var angles := [lerpf(.34,1.05,left),1.05*(right-left)+.19*sin(time*.55)*(1.0-maxf(left,right)),lerpf(-.34,-1.05,right)]
	var leaning := [left,maxf(left,right),right]
	for i in 3:
		_person(figures,group,i,seats[i],angles[i],lerpf(Figures.BENCH,Figures.BENCH_KISS,leaning[i]),observer)


func _volleyball(figures: Figures, group: Dictionary, time: float, observer: Vector3) -> void:
	var slots := [Vector3(-.24*group.width,0,-1.2),Vector3(.24*group.width,0,1.2),
		Vector3(-.21*group.width,0,1.43),Vector3(.21*group.width,0,-1.43)]
	var frame: Transform3D = group.frame
	var rally := fposmod(time,8.8)/2.2
	var from := int(rally)
	var to := (from+1)%4
	var flight := fposmod(rally,1.0)
	var a: Vector3 = slots[from]*Vector3(.85,1.0,.93)+Vector3.UP*1.57
	var b: Vector3 = slots[to]*Vector3(.85,1.0,.93)+Vector3.UP*1.57
	var ball := a.lerp(b,flight)+Vector3.UP*(6.25*flight*(1.0-flight))
	group.ball.position = frame*ball
	for i in 4:
		var offset: Vector3 = slots[i]
		var contact := 1.0-smoothstep(.02,.28,flight) if i == from else (smoothstep(.65,1.0,flight) if i == to else 0.0)
		offset.x *= 1.0-.15*contact
		offset.z *= 1.0-.14*contact
		var target := ball-offset
		var heading := atan2(target.z,target.x) if Vector2(target.x,target.z).length_squared() > .11 else (PI if offset.x > 0.0 else 0.0)
		var pose := lerpf(Figures.CATCH,Figures.FOOTBALL,contact)
		_person(figures,group,i,offset,heading,pose,observer)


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
	if not group.has("hand_offsets"):
		_fit_joined_hands(figures,group)
	var walked := distance-cycle+(at if cycle <= total else 2.0*total-at)
	for i in 2:
		var look: Dictionary = group.looks[i]
		var pose := figures.casual_walk_pose(look.cast,walked,look.size.x,smoothstep(0.0,.52,edge),1 if i == 0 else -1)
		_person(figures,moving,i,group.hand_offsets[i],0.0,pose,observer,frame.basis.x*.14*smoothstep(0.0,.52,edge))


func _fit_joined_hands(figures: Figures, group: Dictionary) -> void:
	var left: Dictionary = group.looks[0]
	var right: Dictionary = group.looks[1]
	var first := figures.holding_centre(left.cast,true)
	var second := figures.holding_centre(right.cast,false)
	if first.y <= .1 or second.y <= .1:
		group.hand_offsets = [Vector3(0,.008,-.345),Vector3(0,.008,.345)]
		return
	var height: float = (first.y*left.size.y+second.y*right.size.y)*.5
	left.size.y = clampf(height/first.y,left.size.y*.94,left.size.y*1.06)
	right.size.y = clampf(height/second.y,right.size.y*.94,right.size.y*1.06)
	var reach: float = (first.x*left.size.x+second.x*right.size.x)*.5
	group.hand_offsets = [Vector3(reach-first.x*left.size.x,.008,-first.z*left.size.z-.007),
		Vector3(reach-second.x*right.size.x,.008,-second.z*right.size.z+.007)]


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

func _configure_lobbies(entries: Array, capacities: Dictionary, seed: int) -> void:
	lobby_frames.clear()
	lobby.clear()
	lobby_looks.clear()
	lobby_props = null
	if entries.is_empty():
		return
	for entry: Dictionary in entries:
		var centre := SiteMotion.point(entry.point)
		var axis := (SiteMotion.point(entry.along)-centre).normalized()
		lobby_frames.append({"frame":Transform3D(Basis(axis,Vector3.UP,axis.cross(Vector3.UP)),centre),
			"edge":float(entry.passage)*.5,"table":float(entry.tableRadius),
			"couch":float(entry.couchInner),"arch":float(entry.arch)})
	for i in 6:
		var look := Figures.generated_look(seed,"encounters/%d" % i,"adult")
		look.cast = ["elder-woman","elder-man","short","curly","braided","wavy"][i]
		if i < 2:
			look.size = Vector3.ONE*(.975 if i == 0 else 1.01)
			look.colour = Color("#9a697c" if i == 0 else "#607975").srgb_to_linear()
			look.colour.a = float(5 | ((6+i) << 3) | (2 << 6))/255.0
		capacities[look.cast] = int(capacities.get(look.cast,0))+1
		lobby_looks.append(look)


func focus_lobby(camera: Camera3D) -> void:
	if camera == null:
		lobby.clear()
		if is_instance_valid(lobby_props):
			lobby_props.hide()
		return
	if not lobby.is_empty() and camera.global_position.distance_to(lobby.frame.origin) < 8.5:
		return
	var nearest := {}
	var distance := 8.5
	for entry in lobby_frames:
		var at: Vector3 = entry.frame.origin
		var gap := camera.global_position.distance_to(at)
		if gap < distance and camera.is_position_in_frustum(at+Vector3.UP*1.12):
			distance = gap
			nearest = entry
	if nearest.is_empty():
		focus_lobby(null)
		return
	lobby = nearest.duplicate()
	var camera_local: Vector3 = lobby.frame.affine_inverse()*camera.global_position
	var entrance := 1.0 if camera_local.x >= 0.0 else -1.0
	var side := 1.0 if camera_local.z < 0.0 else -1.0
	var inward := Basis(Vector3.UP,side*PI*.5)
	var seat := Vector3(entrance*.10,.52,side*(float(lobby.edge)+float(lobby.couch)+.22))
	lobby.couple = {"kind":"lobby","styled":true,"frame":lobby.frame*Transform3D(inward,seat),
		"looks":lobby_looks.slice(0,2).duplicate(true)}
	lobby.game_side = -side
	lobby.entrance = entrance
	if not is_instance_valid(lobby_props):
		_build_lobby_game()
	var table_z := float(lobby.game_side)*(float(lobby.edge)+float(lobby.table)*.64)
	lobby_props.transform = lobby.frame*Transform3D(Basis(Vector3.UP,PI if lobby.game_side < 0.0 else 0.0),
		Vector3(entrance*.09,.765,table_z))
	lobby_props.show()


func _build_lobby_game() -> void:
	lobby_props = Node3D.new()
	lobby_props.name = "Shared lobby checkers and drinks"
	props.add_child(lobby_props)
	var board_size := .43
	var tray := _shape(BoxMesh.new(),Vector3(0,.010,0),Vector3(.47,.02,.47),Color("#77513d"))
	tray.reparent(lobby_props,false)
	var squares := Image.create_empty(8,8,false,Image.FORMAT_RGB8)
	for row in 8:
		for column in 8:
			squares.set_pixel(column,row,Color("#e8d2a0") if (row+column)%2 == 0 else Color("#595447"))
	var tiles := PlaneMesh.new()
	tiles.size = Vector2.ONE*board_size
	var surface := StandardMaterial3D.new()
	surface.albedo_texture = ImageTexture.create_from_image(squares)
	surface.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	surface.roughness = .82
	tiles.material = surface
	var top := MeshInstance3D.new()
	top.mesh = tiles
	top.position.y = .021
	lobby_props.add_child(top)
	var pieces := CylinderMesh.new()
	pieces.radial_segments = 12
	pieces.rings = 1
	for play_side in [-1,1]:
		var colour := Color("#952f27") if play_side < 0 else Color("#2c3c47")
		for index in 6:
			var row := 0 if index < 4 else 1
			var column := 2*(index%4)+(1-row if play_side < 0 else row)
			var site := Vector3((float(column)-3.5)*board_size/8.0,.033,play_side*(3.5-row)*board_size/8.0)
			var piece := _shape(pieces,site,Vector3(.040,.018,.040),colour)
			piece.reparent(lobby_props,false)
		var drink := _canal_drink("wine" if play_side < 0 else "beer")
		drink.reparent(lobby_props,false)
		drink.position = Vector3(play_side*.33,.059,-play_side*.16)
		if play_side > 0:
			lobby_cup = drink
	lobby_piece = _shape(pieces,Vector3.ZERO,Vector3(.041,.018,.041),Color("#952f27"))
	lobby_piece.reparent(lobby_props,false)


func _play_lobby(figures: Figures, clock: float, observer: Vector3) -> void:
	var couple: Dictionary = lobby.couple
	var beat := fposmod(clock+1.8,18.0)
	var kiss := smoothstep(2.6,4.3,beat)*(1.0-smoothstep(6.3,8.4,beat))
	var cuddle := 1.0-smoothstep(10.0,15.0,beat)
	var seats := [Vector3(0,-.125*couple.looks[0].size.y,-.257),Vector3(0,-.125*couple.looks[1].size.y,.257)]
	if not couple.has("kiss_offset"):
		couple.kiss_offset = _fit_kiss(figures,couple,Figures.BENCH_KISS,Figures.BENCH_KISS,0.0,
			seats[1]-seats[0],1.05,-1.05)
	seats[1] += couple.kiss_offset*kiss
	var turn := lerpf(.19,1.05,kiss)
	_person(figures,couple,0,seats[0],turn,lerpf(Figures.BENCH,Figures.BENCH_KISS,kiss),observer)
	_person(figures,couple,1,seats[1],-turn,lerpf(lerpf(Figures.BENCH,Figures.BENCH_LEAN,cuddle),Figures.BENCH_KISS,kiss),observer)

	var side: float = lobby.game_side
	var frame: Transform3D = lobby.frame
	var group := {"kind":"lobby","styled":true,"frame":frame,"looks":lobby_looks}
	var game_time := fposmod(clock,11.0)
	var move := smoothstep(2.8,4.25,game_time)
	var piece_from := Vector3(.026875,.033,-.080625)
	var piece_to := Vector3(-.026875,.033,-.026875)
	lobby_piece.position = piece_from.lerp(piece_to,move)+Vector3.UP*(.041*sin(PI*move))
	var chat := smoothstep(3.65,4.50,game_time)*(1.0-smoothstep(7.4,8.0,game_time))
	for i in 2:
		var angle := .28+float(i)*.77
		var radius := float(lobby.couch)+.23
		var at := Vector3(lobby.entrance*cos(angle)*radius,.52-.125*lobby_looks[2+i].size.y,
			side*(float(lobby.edge)+sin(angle)*radius))
		var toward := Vector3(-at.x,0,side*(float(lobby.edge)+.22)-at.z)
		var to_visitor := Vector3(lobby.entrance*1.24-at.x,0,side*float(lobby.edge)*.51-at.z)
		var facing := toward.normalized().lerp(to_visitor.normalized(),chat*(.55 if i == 0 else .80))
		var think := sin(PI*move) if i == 0 else .25+.20*sin(clock*1.4)
		var pose := lerpf(Figures.BENCH,Figures.BENCH_KISS,think*.66)
		var sip := smoothstep(8.0,10.7,game_time)*Figures.ACTIVITY_SPAN
		if i == 0 and game_time >= 8.0:
			pose = figures.activity_pose(lobby_looks[2].cast,sip,pose)
		var actor := _person(figures,group,2+i,at,atan2(facing.z,facing.x),pose,observer)
		if i == 0:
			var table_cup := Vector3(.33,.059,-.16)
			var grip := figures.activity_prop(lobby_looks[2].cast,sip)
			var hold := smoothstep(8.0,8.5,game_time)*(1.0-smoothstep(10.5,11.0,game_time))
			lobby_cup.position = table_cup if grip == Vector3.ZERO else table_cup.lerp(
				lobby_props.global_transform.affine_inverse()*(actor*grip),hold)
			lobby_cup.rotation.z = .28*sin(hold*PI*.5)*sin(sip*PI/Figures.ACTIVITY_SPAN)

	var along: float = lobby.arch+.38
	var halt := float(lobby.entrance)*1.24
	var toward_game := smoothstep(0.0,4.3,game_time)
	var onward := smoothstep(7.25,11.0,game_time)
	var x := lerpf(float(lobby.entrance)*along,halt,toward_game)
	x = lerpf(x,-float(lobby.entrance)*along,onward)
	var look_to_game := smoothstep(3.55,4.6,game_time)*(1.0-smoothstep(7.45,8.55,game_time))
	var along_aisle := 0.0 if lobby.entrance < 0 else PI
	var facing_game := atan2(side, .3*lobby.entrance)
	var walker := 4+posmod(floori(clock/11.0),2)
	var pose := Figures.walking_pose(absf(x-along*lobby.entrance),lobby_looks[walker].size.y)
	var trail: Vector3 = frame.basis.x*(-lobby.entrance*.068*(1.0-look_to_game))
	_person(figures,group,walker,Vector3(x,.029,side*float(lobby.edge)*.51),
		lerp_angle(along_aisle,facing_game,look_to_game),pose,observer,trail)
