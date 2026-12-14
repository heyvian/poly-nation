extends RefCounted

# Routes come from the fitted project. Equipment and wildlife keep their
# lightweight primitive batches. Each person is drawn by VisitorFigures.
const Figures = preload("res://visitor_figures.gd")
const EQUIPMENT_EXPOSURE := preload("res://visitor_equipment.gdshader")
const SiteMotion = preload("res://site_motion.gd")
const TowerSwing = preload("res://tower_swing.gd")
const VisitorNavigation = preload("res://visitor_navigation.gd")
const VisitorMotor = preload("res://visitor_motor.gd")
const VisitorLifts = preload("res://visitor_lifts.gd")
const COATS := [Color("#a46150"),Color("#617798"),Color("#9c8757"),Color("#527963"),Color("#88697c"),Color("#c5ae80")]
const SHADE := Color("#414846")
const BLACK := Color("#252e33")
const OAT := Color("#e6dfcc")
const HAZEL := Color("#8b7257")
const FIGURE_DETAIL_DISTANCE := 36.0
const MAX_HUMANS := 400
const WALKER_CELL := 2.1
var actors: Array[Dictionary] = []
var lift_visitors: Array[Dictionary] = []
var lifts := VisitorLifts.new()
var walking_roster: Array[int] = []
var swing_roster: Array[int] = []
var human_limit := MAX_HUMANS
var activity_count := 0
var passenger_count := 0
var walking_count := 0
var riding_count := 0
var batches: Dictionary = {}
var written: Dictionary = {}
var passengers: Array[Dictionary] = []
var companions: Array[Dictionary] = []
var figures := Figures.new()
var public_activities := preload("res://site_activities.gd").new()
var motion: SiteMotion
var swing: TowerSwing
var route_root: Node3D
var navigation := VisitorNavigation.new()
var motor := VisitorMotor.new()
var player_position := Vector3.INF
var nearby_people: Dictionary = {}
var wildlife_behavior := preload("res://wildlife_behavior.gd").new()
const SceneAudio = preload("res://scene_audio.gd")
var daycare: Array[Dictionary] = []
var ride_stops: Dictionary = {}
var equipment_exposure: ShaderMaterial
var motion_sample := Vector3.ZERO
var exposure_centre := Vector3.ZERO
var detailed := true
var record_equipment := false
var equipment_frames: Array = []
var bounds := AABB()
var time := 0.0
var winter := false

func configure(root: Node3D, definitions: Array, seats: Array, site_motion: SiteMotion,
		tower: TowerSwing, is_winter: bool, keep_time: bool, metadata: Dictionary) -> void:
	route_root = root
	if not keep_time:
		time = 0.0
	var old := root.get_node_or_null("StudioPopulation")
	if old != null:
		root.remove_child(old)
		old.queue_free()
	actors.clear()
	lift_visitors.clear()
	lifts.configure(metadata.get("lift",[]))
	walking_roster.clear()
	batches.clear()
	passengers.clear()
	companions.clear()
	motion = site_motion
	swing = tower
	winter = is_winter
	bounds = AABB()
	var capacities := {}
	var equipment_count := 0
	var project_seed := int(metadata.seed)
	var life: Dictionary = metadata.get("life",{})
	daycare.clear()
	for route: Dictionary in metadata.get("soundscape",{}).get("daycare",[]):
		var looks: Array = []
		for i in int(route.count):
			var look := Figures.generated_look(project_seed,"daycare/%d/%d" % [daycare.size(),i],"teacher" if i==0 else "toddler")
			looks.append(look)
			capacities[look.cast] = int(capacities.get(look.cast,0))+1
		daycare.append({"route":route,"looks":looks})
	wildlife_behavior.configure(life.get("wildlifePerches",[]))
	var authored_walkers := _companion_routes(definitions,metadata)
	for index in definitions.size():
		var entry: Dictionary = definitions[index]
		var points := PackedVector3Array()
		var distance := PackedFloat32Array()
		var total := 0.0
		for value in entry.path:
			var p := Vector3(float(value[0]),float(value[1]),float(value[2]))
			if not points.is_empty():
				var length := points[-1].distance_to(p)
				if length < 0.001:
					continue
				total += length
			bounds = bounds.expand(p) if not (points.is_empty() and actors.is_empty()) else AABB(p,Vector3.ZERO)
			points.append(p)
			distance.append(total)
		if points.size() < 2:
			continue
		var style := int(entry.style)
		var human: bool = entry.kind in ["walk","chair","cycle"]
		var appearance: Dictionary = entry.get("appearance",{})
		var companion := str(authored_walkers.get(index,""))
		var look := Figures.companion_look(companion) if not companion.is_empty() else (
			Figures.generated_look(project_seed,"visitor/%s/%d" % [entry.kind,index],entry.kind) if human else {})
		var aid: Variant = appearance.get("aid")
		if human and aid != null and entry.kind == "walk" and not look.cast in Figures.CANE_CAST:
			look.cast = Figures.CANE_CAST[posmod(index+project_seed,Figures.CANE_CAST.size())]
		equipment_count += int(entry.kind != "walk" or appearance.get("aid") != null)
		if human:
			capacities[look.cast] = int(capacities.get(look.cast,0)) + 1
		var actor := { "points": points, "lengths": distance, "total": total, "loop": entry.loop,
			"kind": entry.kind, "style": style, "speed": minf(float(entry.speed),.98) if aid != null else float(entry.speed),
			"origin": total*style/257.0, "heading": NAN, "aid": aid, "human": human, "look": look,
			"companion": not companion.is_empty(), "outdoors":entry.get("outdoors",false),
			"stride_distance": total*style/257.0, "perch_pause":entry.get("perchPause",0.0) }
		if entry.has("climbNormal"):
			actor.climb_normal = SiteMotion.point(entry.climbNormal).normalized()
		if entry.has("climbCenter"):
			actor.climb_center = SiteMotion.point(entry.climbCenter)
		wildlife_behavior.initialise(actor,entry,index,project_seed)
		if entry.has("liftJourney") and entry.liftJourney.all(func(stop): return lifts.stops.has(stop.name)):
			actor.lift_journey = entry.liftJourney
			actor.last_position = points[0]
			actor.heading = atan2(points[1].z-points[0].z,points[1].x-points[0].x)
			actor.velocity = Vector3.ZERO
			actor.locomotion = "idle"
			lift_visitors.append(actor)
		actors.append(actor)
	_order_walkers()
	var filled_seats := {}
	for seat in seats:
		var rest := SiteMotion.pose(seat.frame)
		var seat_number := int(filled_seats.get(seat.binding,0))
		filled_seats[seat.binding] = seat_number + 1
		var look := Figures.generated_look(project_seed,"seat/%s/%d" % [seat.binding,seat_number],seat.pose)
		rest.basis = rest.basis.scaled_local(look.size)
		capacities[look.cast] = int(capacities.get(look.cast,0)) + 1
		passengers.append({"rest":rest,"binding":seat.binding,"look":look,
			"pose":seat.pose,"previous":Vector3.INF,"distance":0.0,"trail":Vector3.ZERO})
		bounds = bounds.expand(rest.origin)
	for entry in swing.data.get("companions",[]):
		var rest := SiteMotion.pose(entry.frame)
		rest.basis = rest.basis.scaled_local(Figures.companion_look(entry.cast).size)
		capacities[entry.cast] = 1
		companions.append({"rest":rest,"cast":entry.cast,"previous":Vector3.INF})
		bounds = bounds.expand(rest.origin)
	var root_node := Node3D.new()
	root_node.name = "StudioPopulation"
	root.add_child(root_node)
	navigation.configure(life.get("navigation",{}))
	if not swing.data.is_empty() and swing.data.get("anchor") != null:
		navigation.add_ride("tower-swings",swing.anchor,2.0)
	ride_stops.clear()
	for stop: Dictionary in life.get("rides",[]):
		if stop.id in navigation.ride_stops.values():
			ride_stops[stop.id] = stop
	for record in passengers:
		var binding: String = record.binding
		for id: String in ride_stops:
			if binding == id or binding.begins_with(id+"-"):
				if id != "wheel" or binding == "wheel-cabin-0":
					record.stop = id
				else:
					record.stop = "unused"
				break
	var poles: Array = life.get("cattailPairs",[])
	public_activities.configure(root_node,life.get("activities",[]),capacities,project_seed,poles,
		life.get("winterCourts",[]),life.get("encounterLobbies",[]),
		bool(metadata.get("district",false)) and not is_winter)
	for pole in poles:
		bounds = bounds.expand(SiteMotion.point(pole.point))
	set_human_count(human_limit)
	# The ride frames move well outside their rest bounds.
	figures.configure(root_node,capacities,bounds.grow(200.0))
	for actor in actors:
		if actor.kind != "walk" or actor.aid != null:
			continue
		var captured = figures.captured_walk(actor.look.cast)
		if captured != null:
			actor.captured_walk = captured
			actor.speed = captured.natural_speed*float(actor.look.size.x)
	if equipment_count == 0:
		return
	var sphere := SphereMesh.new()
	sphere.radial_segments = 16
	sphere.rings = 9
	var cylinder := CylinderMesh.new()
	cylinder.radial_segments = 12
	cylinder.rings = 0
	cylinder.height = 1.0
	var distant_sphere := SphereMesh.new()
	distant_sphere.radial_segments = 8
	distant_sphere.rings = 4
	var distant_cylinder := CylinderMesh.new()
	distant_cylinder.radial_segments = 6
	distant_cylinder.height = 1.0
	distant_cylinder.rings = 0
	var tire := TorusMesh.new()
	tire.inner_radius = 0.43
	tire.outer_radius = 0.50
	tire.rings = 18
	tire.ring_segments = 6
	var surface := ShaderMaterial.new()
	surface.shader = EQUIPMENT_EXPOSURE
	equipment_exposure = surface.duplicate() as ShaderMaterial
	equipment_exposure.set_shader_parameter("depth_only",true)
	equipment_exposure.render_priority = -1
	equipment_exposure.next_pass = surface
	var shapes := [["body",sphere,26],["limb",cylinder,24],["tire",tire,2],
		["body_far",distant_sphere,26],["limb_far",distant_cylinder,24]]
	for setup in shapes:
		var field := MultiMesh.new()
		field.transform_format = MultiMesh.TRANSFORM_3D
		field.use_colors = true
		field.use_custom_data = true
		field.mesh = setup[1]
		field.instance_count = equipment_count*int(setup[2])
		field.visible_instance_count = 0
		field.custom_aabb = bounds.grow(3.6)
		var batch := MultiMeshInstance3D.new()
		batch.multimesh = field
		batch.material_override = equipment_exposure
		batch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root_node.add_child(batch)
		batches[setup[0]] = field

func _order_walkers() -> void:
	var indoors: Array[int] = []
	var outdoors: Array[int] = []
	for i in actors.size():
		var actor := actors[i]
		if actor.companion:
			walking_roster.append(i)
		elif actor.human:
			(outdoors if actor.outdoors else indoors).append(i)
	var inside := 0
	var outside := 0
	while inside < indoors.size() or outside < outdoors.size():
		if outside == outdoors.size() or (inside < indoors.size() and
				(inside+.5)*outdoors.size() <= (outside+.5)*indoors.size()):
			walking_roster.append(indoors[inside])
			inside += 1
		else:
			walking_roster.append(outdoors[outside])
			outside += 1

func set_human_count(value: int) -> void:
	human_limit = clampi(value,0,MAX_HUMANS)
	public_activities.cattail_allowed = human_limit >= 2
	public_activities.winter_court_allowed = human_limit >= 2
	var ride_target := maxi(roundi(human_limit*.16),human_limit-walking_roster.size())
	var static_seats := passengers.filter(func(record: Dictionary): return not record.has("stop"))
	passenger_count = mini(static_seats.size(),ride_target)
	activity_count = public_activities.set_human_limit(maxi(roundi(human_limit*.15),
		human_limit-passenger_count-walking_roster.size()))
	walking_count = mini(walking_roster.size(),human_limit-activity_count-passenger_count)
	for record in passengers:
		record.active = false
	for i in passenger_count:
		static_seats[floori((i+.5)*static_seats.size()/passenger_count)].active = true
	swing_roster.clear()
	for i in walking_roster.size():
		var id := walking_roster[i]
		var actor := actors[id]
		actor.active = i < walking_count
		if actor.active and actor.kind == "walk" and actor.aid == null and not actor.companion and not actor.has("lift_journey"):
			swing_roster.append(id)

func _advance_swing_visitors(delta: float, observer: Vector3, people: bool, authored: bool) -> Dictionary:
	# Borrow existing visitors for one cycle so riders never count as a second crowd.
	var riding := {}
	riding_count = 0
	if not people or swing.public_seat_frames.is_empty():
		return riding
	if not authored and "tower-swings" in navigation.ride_stops.values():
		return _board_tower_swings(delta,observer)
	var seats := swing.public_seat_frames.size()
	# Keep the whole gondola ahead reserved so the blonde rider sits alone.
	var ahead := posmod(swing.seat+swing.direction,swing.gondolas)
	var capacity := seats-4 if swing.seat >= 0 else seats
	var signed_up := mini(mini(capacity,swing_roster.size()),roundi(human_limit*.45))
	var turnout := 1.0
	if swing.docked():
		var loading := smoothstep(0.0,float(swing.data.boarding)-2.0,swing.clock)
		var unloading := 1.0-smoothstep(float(swing.data.duration)-float(swing.data.unload)+1.0,
			float(swing.data.duration)-.5,swing.clock)
		turnout = minf(loading,unloading)
	var occupied := roundi(signed_up*turnout)
	var slots := 0
	var cycle_offset := swing.completed_cycles*maxi(signed_up,1)
	for slot in seats:
		var chair := slot/2
		if swing.seat >= 0 and chair in [swing.seat,ahead]:
			continue
		var before := slots
		slots += 1
		var ordinal := floori(float(slots*occupied)/capacity)
		if ordinal == floori(float(before*occupied)/capacity):
			continue
		var id := swing_roster[posmod(cycle_offset+ordinal-1,swing_roster.size())]
		var actor := actors[id]
		var frame := swing.public_seat_frames[slot]
		frame.basis = frame.basis.scaled_local(actor.look.size)
		var previous: Vector3 = actor.get("ambient_swing_position",frame.origin) if actor.get("ambient_swing_slot",-1) == slot else frame.origin
		actor.ambient_swing_position = frame.origin
		actor.ambient_swing_slot = slot
		riding[id] = true
		figures.draw(actor.look.cast,frame,Figures.SEAT,Figures.motion_trail(frame.origin-previous,delta),
			actor.look.colour,frame.origin.distance_squared_to(observer) > pow(Figures.DETAIL_DISTANCE,2))
	riding_count = riding.size()
	return riding

func _ride_queue(name: String) -> Array[int]:
	var waiting: Array[int] = []
	for id in swing_roster:
		var actor := actors[id]
		if not actor.has("boarded") and actor.has("nav_queue_at") and float(actor.get("nav_wait",0.0)) > 0.0 \
				and navigation.ride_stops.get(actor.get("nav_node",-1)) == name:
			waiting.append(id)
	waiting.sort_custom(func(a: int,b: int) -> bool: return actors[a].nav_queue_at < actors[b].nav_queue_at)
	return waiting

func _disembark(actor: Dictionary) -> void:
	actor.erase("boarded")
	actor.erase("swing_slot")
	actor.erase("nav_queue_at")
	if actor.has("nav_points") and not actor.has("last_position"):
		actor.returning_from_ride = true
	actor.nav_ride_after = navigation.clock+65.0+float(int(actor.style)%17)*4.0
	actor.nav_wait = .6+float(int(actor.style)%5)*.22

func _board_tower_swings(delta: float, observer: Vector3) -> Dictionary:
	const STOP := "tower-swings"
	var boarding := swing.clock < float(swing.data.boarding)-.35
	var unloading := swing.clock >= float(swing.data.duration)-float(swing.data.unload)+.3
	var riding := {}
	var reserved := {}
	if swing.seat >= 0:
		var ahead := posmod(swing.seat+swing.direction,swing.gondolas)
		for chair in [swing.seat,ahead]:
			reserved[chair*2] = true
			reserved[chair*2+1] = true
	for id in swing_roster:
		var actor := actors[id]
		if actor.get("boarded") != STOP:
			continue
		var slot: int = actor.swing_slot
		if unloading or actor.swing_cycle != swing.completed_cycles or reserved.has(slot):
			_disembark(actor)
		else:
			riding[id] = slot
			reserved[slot] = true
	if boarding:
		var waiting := _ride_queue(STOP)
		var index := 0
		for slot in swing.public_seat_frames.size():
			if index == waiting.size():
				break
			if reserved.has(slot):
				continue
			var id := waiting[index]
			var actor := actors[id]
			riding[id] = slot
			actor.boarded = STOP
			actor.swing_slot = slot
			actor.swing_cycle = swing.completed_cycles
			actor.erase("last_swing_position")
			index += 1
	for id: int in riding:
		var actor := actors[id]
		var frame := swing.public_seat_frames[riding[id]]
		frame.basis = frame.basis.scaled_local(actor.look.size)
		var previous: Vector3 = actor.get("last_swing_position",frame.origin)
		actor.last_swing_position = frame.origin
		figures.draw(actor.look.cast,frame,Figures.SEAT,Figures.motion_trail(frame.origin-previous,delta),
			actor.look.colour,frame.origin.distance_squared_to(observer) > pow(Figures.DETAIL_DISTANCE,2))
	riding_count = riding.size()
	return riding

func _companion_routes(definitions: Array, metadata: Dictionary) -> Dictionary:
	if not metadata.get("district",false):
		return {}
	# Reserve two public walkers from the already fitted path network. Cached
	# projects have the same route geometry, so a visual cast change needs no bake.
	var centre := SiteMotion.point(metadata.focus)
	var grade := float(metadata.start[1])
	var plaza := maxf(8.0,float(metadata.extent)-19.0)
	var nearby: Array[int] = []
	var other: Array[int] = []
	for i in definitions.size():
		var person: Dictionary = definitions[i]
		if person.kind != "walk" or person.get("appearance",{}).get("aid") != null:
			continue
		var path: Array = person.path
		var outside := 0
		var closest := INF
		for j in range(0,path.size(),4):
			var p := SiteMotion.point(path[j])
			var radius := Vector2(p.x-centre.x,p.z-centre.z).length()
			if radius > plaza and absf(p.y-grade) < 3.2:
				outside += 1
				closest = minf(closest,radius)
		if outside >= 8:
			(nearby if closest < plaza + 36.0 else other).append(i)
	var rng := RandomNumberGenerator.new()
	rng.seed = hash([int(metadata.seed),"tower companions"])
	var assigned := {}
	for cast in Figures.COMPANION_HEIGHTS:
		var pool := nearby if not nearby.is_empty() else other
		if pool.is_empty():
			break
		var index := rng.randi_range(0,pool.size()-1)
		assigned[pool[index]] = cast
		pool.remove_at(index)
	return assigned

func _part(shape: String, frame: Transform3D, at: Vector3, size: Vector3, color: Color, local := Basis.IDENTITY) -> void:
	if not detailed and shape != "tire":
		shape += "_far"
	var group: MultiMesh = batches[shape]
	var index: int = written.get(shape,0)
	var part := frame * Transform3D(local.scaled_local(size),at)
	group.set_instance_transform(index,part)
	group.set_instance_color(index,color.srgb_to_linear())
	var along := (part.origin-exposure_centre).dot(motion_sample.normalized())
	group.set_instance_custom_data(index,Color(motion_sample.x,motion_sample.y,motion_sample.z,along))
	written[shape] = index+1
	if record_equipment:
		equipment_frames.append([group,index,part])

func _limb(frame: Transform3D, a: Vector3, b: Vector3, width: float, color: Color) -> void:
	var offset := b-a
	var length := offset.length()
	if length > 0.001:
		_part("limb",frame,(a+b)*0.5,Vector3(width,length,width),color,Basis(Quaternion(Vector3.UP,offset/length)))

func _body(frame: Transform3D, at: Vector3, size: Vector3, color: Color, angle := 0.0) -> void:
	_part("body",frame,at,size,color,Basis(Vector3.BACK,angle))

func _mobility_aid(frame: Transform3D, aid: String, contact: PackedVector3Array) -> void:
	var hand := contact[0]
	var foot := contact[1]
	var top := hand if aid == "cane" else Vector3(hand.x-0.15,1.24,hand.z)
	var paint := HAZEL.darkened(0.27) if aid == "cane" else Color("#91a4a6")
	_limb(frame,foot,top,0.027,paint)
	_limb(frame,hand-Vector3(0.048,0,0),hand+Vector3(0.062,0,0),0.034,SHADE)
	_body(frame,foot+Vector3.UP*.013,Vector3(.038,.032,.038),SHADE)
	if aid == "crutch":
		_limb(frame,top-Vector3(0.073,0,0),top+Vector3(0.081,0,0),0.039,SHADE)

func _wheel(frame: Transform3D, hub: Vector3, diameter: float, spin: float) -> void:
	_part("tire",frame,hub,Vector3(diameter,diameter,diameter),BLACK,Basis(Vector3.RIGHT,PI*0.5))
	for offset in [0.0,PI/2.0]:
		var ray := Vector3(cos(spin+offset),sin(spin+offset),0)*diameter*0.44
		_limb(frame,hub-ray,hub+ray,0.014,OAT)

func _mobility_equipment(frame: Transform3D, style: int, crank_phase: float, wheel_spin: float, chair: bool) -> void:
	if not chair:
		var coat: Color = COATS[style%COATS.size()]
		var rear := Vector3(-0.61,0.34,0)
		var front := Vector3(0.62,0.34,0)
		var saddle := Vector3(-0.18,0.94,0)
		var crank := Vector3(-0.03,0.37,0)
		var mast := Vector3(0.46,0.83,0)
		for pair in [[rear,saddle],[rear,crank],[crank,saddle],[saddle,mast],[mast,crank],[mast,front]]:
			_limb(frame,pair[0],pair[1],0.055,coat.lightened(0.16))
		for hub in [rear,front]:
			_wheel(frame,hub,0.69,wheel_spin)
		_limb(frame,mast,Vector3(0.43,1.025,0),0.032,SHADE)
		_limb(frame,Vector3(0.43,1.025,-0.24),Vector3(0.43,1.025,0.24),0.048,SHADE)
		_body(frame,saddle,Vector3(0.27,0.075,0.165),BLACK)
		for side in [-1,1]:
			var angle := crank_phase*TAU+(0.0 if side < 0 else PI)
			var pedal := crank+Vector3(cos(angle)*0.153,sin(angle)*0.153,side*0.15)
			_limb(frame,crank+Vector3(0,0,side*0.078),pedal,0.025,SHADE)
			_body(frame,pedal,Vector3(0.09,0.03,0.10),BLACK)
	else:
		_body(frame,Vector3(-0.12,0.64,0),Vector3(0.49,0.085,0.42),BLACK)
		_body(frame,Vector3(-0.28,0.81,0),Vector3(0.076,0.34,0.41),SHADE)
		for side in [-1,1]:
			_limb(frame,Vector3(-0.28,0.36,side*0.224),Vector3(-0.28,0.94,side*0.224),0.039,SHADE)
			_wheel(frame,Vector3(-0.12,0.32,side*0.289),0.65,wheel_spin)
			_body(frame,Vector3(0.38,0.108,side*0.215),Vector3(0.19,0.19,0.085),BLACK)
			_limb(frame,Vector3(-0.17,0.37,side*0.19),Vector3(0.39,0.23,side*0.213),0.06,SHADE)
			_body(frame,Vector3(0.37,0.184,side*0.12),Vector3(0.18,0.029,0.13),BLACK)

func _ground_animal(frame: Transform3D, kind: String, gait: float, style: int) -> void:
	if kind == "dog":
		var fur := HAZEL.lerp(OAT,style%6/9.0)
		var chest := fur.lerp(OAT,0.31)
		_body(frame,Vector3(-0.07,0.455,0),Vector3(0.70,0.27,0.255),fur)
		_body(frame,Vector3(0.20,0.445,0),Vector3(0.26,0.35,0.292),fur)
		_body(frame,Vector3(-0.30,0.443,0),Vector3(0.228,0.269,0.26),fur)
		_limb(frame,Vector3(0.22,0.49,0),Vector3(0.42,0.622,0),0.19,chest)
		_body(frame,Vector3(0.427,0.619,0),Vector3(0.255,0.214,0.192),fur,-0.10)
		_body(frame,Vector3(0.554,0.579,0),Vector3(0.21,0.116,0.132),chest)
		_body(frame,Vector3(0.646,0.593,0),Vector3(0.051,0.061,0.087),BLACK)
		var tail := Vector3(-0.58,0.569,sin(gait)*0.074)
		_limb(frame,Vector3(-0.37,0.49,0),tail,0.077,fur)
		_limb(frame,tail,tail+Vector3(-0.146,0.063,sin(gait)*0.062),0.045,fur)
		for side in [-1,1]:
			for along in [-0.272,0.195]:
				var step := sin(gait*1.39)*float(side)*signf(along)
				var joint := Vector3(along+0.034+step*0.083,0.214,side*0.115)
				var paw := Vector3(along+step*0.108,0.038+maxf(0.0,step)*0.051,side*0.118)
				_limb(frame,Vector3(along,0.405,side*0.095),joint,0.086,fur)
				_limb(frame,joint,paw,0.048,chest)
				_body(frame,paw+Vector3(0.023,-0.006,0),Vector3(0.094,0.057,0.071),chest.darkened(0.21))
			_body(frame,Vector3(0.39,0.611,side*0.105),Vector3(0.11,0.161,0.060),HAZEL,0.34)
			_body(frame,Vector3(0.482,0.662,side*0.085),Vector3(0.029,0.030,0.024),BLACK)
		return
	var hare := kind == "hare"
	var fur := OAT.lerp(Color("#f4f5ef"),0.7) if winter and hare else HAZEL.lerp(OAT,(style%5)*0.032)
	var light := fur.lerp(OAT,0.42)
	var hop := maxf(0.0,sin(gait))*(0.115 if hare else 0.055)
	var up := Vector3(0,hop,0)
	_body(frame,up+Vector3(-0.07,0.171,0),Vector3(0.364 if hare else 0.29,0.239,0.183),fur,0.18)
	_body(frame,up+Vector3(0.078,0.175,0),Vector3(0.158,0.160,0.129),light,0.32)
	_body(frame,up+Vector3(0.139,0.235,0),Vector3(0.163,0.155,0.135),fur,-0.11)
	_body(frame,up+Vector3(0.204,0.213,0),Vector3(0.079,0.074,0.075),light)
	_body(frame,up+Vector3(0.243,0.218,0),Vector3(0.028,0.023,0.045),BLACK)
	if hare:
		_body(frame,up+Vector3(-0.24,0.17,0),Vector3(0.092,0.104,0.087),light)
	else:
		var sway := sin(gait)*0.038
		_body(frame,up+Vector3(-0.249,0.285,sway*0.7),Vector3(0.14,0.30,0.123),fur,0.57)
		_body(frame,up+Vector3(-0.256,0.432,sway),Vector3(0.17,0.23,0.142),fur,-0.24)
		_body(frame,up+Vector3(-0.182,0.500,sway),Vector3(0.145,0.132,0.128),light,-0.86)
	for side in [-1,1]:
		var ear := up+Vector3(0.099,0.329 if hare else 0.313,side*0.049)
		var length := 0.222 if hare else 0.081
		var ear_angle := 0.33+sin(gait)*0.10
		_body(frame,ear+Vector3(-0.02,length*0.28,0),Vector3(0.053,length,0.043),fur,ear_angle)
		_body(frame,ear+Vector3(0.002,length*0.31,0),Vector3(0.016,length*0.70,0.031),
			BLACK if hare and winter else Color("#9f7e76"),ear_angle)
		_body(frame,up+Vector3(0.169,0.258,side*0.054),Vector3(0.030,0.029,0.026),BLACK)
		_body(frame,up+Vector3(-0.113,0.104,side*0.079),Vector3(0.214,0.138,0.096),fur,0.26)
		var back_paw := Vector3(-0.087+cos(gait)*0.089,0.029+hop*0.55,side*0.085)
		var front_paw := Vector3(0.127-cos(gait)*0.073,0.025+hop*0.77,side*0.051)
		_limb(frame,up+Vector3(-0.164,0.104,side*0.081),back_paw,0.059,fur)
		_limb(frame,up+Vector3(0.104,0.144,side*0.045),front_paw,0.038,light)
		_body(frame,back_paw+Vector3(0.028,0,0),Vector3(0.130 if hare else 0.089,0.056,0.060),fur)
		_body(frame,front_paw+Vector3(0.016,0,0),Vector3(0.074,0.039,0.042),light)

func _bird(frame: Transform3D, goose: bool, gait: float, perched := false) -> void:
	if perched:
		frame.origin += frame.basis.y*.15
	var size := 1.0 if goose else 0.59
	var back := HAZEL if goose else Color("#324950")
	_body(frame,Vector3.ZERO,Vector3(0.67,0.27,0.36)*size,back)
	_body(frame,Vector3(-0.01,-0.069*size,0),Vector3(0.49,0.143,0.29)*size,OAT)
	_body(frame,Vector3(-0.41*size,0.016,0),Vector3(0.35 if goose else 0.53,0.060,0.153)*size,BLACK,0.11)
	if goose:
		_limb(frame,Vector3(0.197,0.052,0),Vector3(0.382,0.118,0),0.114,BLACK)
		_limb(frame,Vector3(0.382,0.118,0),Vector3(0.577,0.187,0),0.082,BLACK)
	var head := Vector3(0.565,0.182,0) if goose else Vector3(0.225,0.086,0)
	_body(frame,head,Vector3(0.135,0.124,0.108)*size,BLACK)
	_body(frame,head+Vector3(0.094*size,-0.013*size,0),Vector3(0.116,0.049,0.060)*size,BLACK,-0.07)
	if goose:
		_body(frame,head+Vector3(0,-0.017,0),Vector3(0.109,0.054,0.117),OAT)
	for side in [-1,1]:
		if perched:
			_body(frame,Vector3(-.022,-.012,.093*side),Vector3(.29,.071,.087),back,.14)
			_limb(frame,Vector3(.009,-.058,.041*side),Vector3(.038,-.144,.044*side),.018,BLACK)
			continue
		var flap := sin(gait*(0.69 if goose else 1.0))*0.82
		var root := Vector3(0.10,0.03,0.12*side)*size
		var wing := Basis(Vector3.RIGHT,-float(side)*flap)
		var end := wing*Vector3(-0.162,-0.018,0.55*side)*size
		var wrist := Basis(Vector3.RIGHT,float(side)*cos(gait)*0.22)
		_part("body",frame,root+wing*Vector3(-0.074,0,0.26*side)*size,Vector3(0.34,0.072,0.61)*size,back,wing)
		_part("body",frame,root+end+wing*wrist*Vector3(-0.047,0,0.113*side)*size,
			Vector3(0.242,0.048,0.39)*size,BLACK,wing*wrist)
		if not goose:
			_part("body",frame,root+wing*Vector3(-0.09,0.028,0.29*side)*size,Vector3(0.212,0.023,0.36)*size,OAT,wing)
		for i in 4:
			var tip := Vector3(-0.12+0.048*i,-0.014,(0.22-0.026*i)*side)*size
			_part("body",frame,root+end+wing*wrist*tip,Vector3(0.062,0.019,0.36-0.016*i)*size,
				BLACK.lightened(i*0.045),wing*wrist*Basis(Vector3.UP,side*0.22))
		_body(frame,head+Vector3(0.039*size,0.015*size,side*0.044*size),
			Vector3(0.019,0.019,0.018)*size,SHADE.lightened(0.26))


static func _animal_up(actor: Dictionary, p: Vector3) -> Vector3:
	if actor.has("climb_center"):
		var radial: Vector3 = p-actor.climb_center
		radial.y = 0.0
		return radial.normalized()
	return actor.get("climb_normal",Vector3.UP)

func _place(actor: Dictionary, delta: float, observer: Vector3, sampled := false) -> Transform3D:
	if actor.has("wild") and not sampled:
		wildlife_behavior.advance(actor,delta,WALKER_CELL)
		var animal: Dictionary = actor.wild
		var forward: Vector3 = animal.direction
		var up := _animal_up(actor,animal.p)
		var climb := forward.dot(up)
		forward = (forward-up*forward.dot(up)).normalized()
		if forward.length_squared() < .5:
			forward = animal.get("facing",Vector3.RIGHT)
		animal.facing = forward
		actor.perched = animal.path.is_empty()
		var right := forward.cross(up)
		if actor.kind == "magpie" and not actor.perched:
			var pitch := clampf(asin(clampf(climb,-1.0,1.0)),-.48,.56)
			forward = forward.rotated(right,pitch)
			up = right.cross(forward)
		var body := Basis(forward,up,right)
		return Transform3D(body.scaled_local(Vector3.ONE*.60 if actor.kind == "squirrel" else Vector3.ONE),animal.p)
	var points: PackedVector3Array = actor.points
	var lengths: PackedFloat32Array = actor.lengths
	var total: float = actor.total
	var travelled: float = actor.origin+time*actor.speed
	var pause := float(actor.perch_pause)
	actor.perched = false
	if pause>0.0:
		var running := total/float(actor.speed)
		var phase := fposmod(time+float(actor.origin)/float(actor.speed),2.0*(running+pause))
		var leg := fmod(phase,running+pause)
		actor.perched = leg>=running
		travelled = minf(leg,running)*float(actor.speed)+(total if phase>=running+pause else 0.0)
	if not sampled:
		travelled -= float(actor.get("spacing_delay",0.0))
	var cycle := fposmod(travelled,total if actor.loop else 2.0*total)
	var position := cycle
	var returning := position > total
	if returning:
		position = 2.0*total-position
	var turn := minf(.84,total*.15)
	if not actor.loop:
		var edge := minf(position,total-position)
		if edge < turn:
			var t := edge/turn
			var eased := turn*t*t*(2.0-t)
			position = eased if position < total*.5 else total-eased
	var p := SiteMotion.route_position(points,lengths,position)
	if p.distance_squared_to(observer)>280.0*280.0:
		return Transform3D(Basis.IDENTITY,Vector3.INF)
	var before := maxf(0.0,position-.25)
	var after := minf(total,position+.47)
	if actor.loop:
		before = fposmod(position-.25,total)
		after = fposmod(position+.47,total)
	var direction := SiteMotion.route_position(points,lengths,after)-SiteMotion.route_position(points,lengths,before)
	var heading := float(actor.heading)
	if Vector2(direction.x,direction.z).length_squared() > 0.00001:
		var tangent := atan2(direction.z,direction.x)
		var target := tangent+(PI if returning else 0.0)
		if actor.kind == "walk" and not actor.loop:
			# Lead with the shoulders at an out-and-back reversal while the
			# eased route sample slows the feet at the same location.
			var far := cycle-total
			var near := wrapf(cycle,-total,total)
			var sign_of_turn := 1.0 if int(actor.style)%2 == 0 else -1.0
			if absf(far) < turn:
				target = tangent+sign_of_turn*PI*smoothstep(-turn,turn,far)
			elif absf(near) < turn:
				target = tangent+sign_of_turn*PI*(1.0-smoothstep(-turn,turn,near))
		heading = target if sampled or is_nan(heading) else lerp_angle(heading,target,1.0-exp(-delta*10.0))
	if is_nan(heading):
		heading = 0.0
	actor.heading = heading
	var size: Vector3 = actor.look.size if actor.human else Vector3.ONE
	if actor.kind == "squirrel":
		size *= .60
	if actor.has("climb_normal"):
		var up := _animal_up(actor,p)
		var along := Vector3.DOWN if returning else Vector3.UP
		if actor.has("climb_center"):
			var tangent := direction-up*direction.dot(up)
			if tangent.length_squared() > .00001:
				along = tangent.normalized()*(-1.0 if returning else 1.0)
		return Transform3D(Basis(along,up,along.cross(up)).scaled_local(size),p)
	return Transform3D(Basis(Vector3.UP,-heading).scaled_local(size),p)

func _advance_passengers(delta: float, observer: Vector3, people: bool, show_companions: bool, sampled: bool, seatmate_sample: float) -> Dictionary:
	var riding := {}
	var queues := {}
	for record in passengers:
		var binding: String = record.binding
		var look: Dictionary = record.look
		var rest: Transform3D = record.rest
		var active: bool = record.active
		if people and not sampled and ride_stops.has(record.get("stop")):
			var stop_id: String = record.stop
			var stop: Dictionary = ride_stops[stop_id]
			var wheel: bool = stop.rule == "wheel"
			var period := 31.0 if wheel else float(stop.period)
			var phase := fposmod(motion.clock,period)
			var docked := phase < (4.45 if wheel else float(stop.end)-.25)
			var id := int(record.get("visitor",-1))
			if id >= 0 and (not actors[id].active or (docked and motion.clock >= float(record.return_at))):
				_disembark(actors[id])
				id = -1
				record.erase("visitor")
			if id < 0 and docked:
				if not queues.has(stop_id):
					queues[stop_id] = _ride_queue(stop_id)
				if not queues[stop_id].is_empty():
					id = queues[stop_id].pop_front()
					actors[id].boarded = stop_id
					record.visitor = id
					record.return_at = (motion.clock-phase)+period*(int(motion.wheel.spokes) if wheel else 1)
					record.ride_cabin = posmod(-floori(motion.clock/period),int(motion.wheel.spokes)) if wheel else 0
					record.previous = Vector3.INF
			if id >= 0:
				riding[id] = true
				active = true
				look = actors[id].look
				rest.basis = rest.basis.orthonormalized().scaled_local(look.size)
				if wheel:
					binding = "wheel-cabin-%d" % int(record.ride_cabin)
					var angle := TAU*float(record.ride_cabin)/float(motion.wheel.spokes)-PI*.5
					rest.origin += motion._wheel_cabin(angle)-motion._wheel_cabin(-PI*.5)
		if not people or not active:
			record.previous = Vector3.INF
			record.trail = Vector3.ZERO
			continue
		var frame: Transform3D = motion.transform_for(binding)*rest
		var previous: Vector3 = record.previous
		var step := frame.origin-previous if previous.is_finite() else Vector3.ZERO
		var trail := Figures.motion_trail(step,delta)
		record.previous = frame.origin
		record.trail = trail
		var pose := Figures.SEAT
		if record.pose == "glide":
			pose = Figures.GLIDE
		elif record.pose == "walk":
			if previous.is_finite() and step.length() < delta*4.0:
				record.distance += step.length()
			pose = figures.casual_walk_pose(look.cast,record.distance,frame.basis.x.length(),
				smoothstep(.015,.32,step.length()/maxf(delta,.001)))
		figures.draw(look.cast,frame,pose,trail,look.colour,
			frame.origin.distance_squared_to(observer) > Figures.DETAIL_DISTANCE*Figures.DETAIL_DISTANCE)
	for i in companions.size():
		var record := companions[i]
		if not ((people and walking_count > i) or show_companions) or swing.seat < 0 or swing.companion_frames.size() <= i:
			record.previous = Vector3.INF
			continue
		var frame: Transform3D = swing.companion_frames[i]*record.rest
		var previous: Vector3 = record.previous
		var trail := Figures.motion_trail(frame.origin-previous,delta) if previous.is_finite() and not show_companions else Vector3.ZERO
		record.previous = frame.origin
		var sample_time := seatmate_sample
		if i == 0 and sample_time < 0.0:
			sample_time = Figures.seatmate_sample_time(swing.seated_seconds(),swing.clock,swing.brace_start)
		figures.draw(record.cast,frame,Figures.swing_pose(swing.clock,swing.companion_wind,i,sample_time),trail,Color.WHITE)
	return riding

func _walker_cell(point: Vector3) -> Vector2i:
	return Vector2i(floori(point.x/WALKER_CELL),floori(point.z/WALKER_CELL))

func visitors_near(point: Vector3, forward: Vector3, reach: float) -> bool:
	var cell := _walker_cell(point)
	var across := Vector3(-forward.z,0,forward.x)
	for x in range(-1,2):
		for z in range(-1,2):
			for feet: Vector3 in nearby_people.get(cell+Vector2i(x,z),[]):
				var gap := feet-point
				if absf(gap.y) < .65 and absf(gap.dot(forward)) < 1.95 and absf(gap.dot(across)) < reach:
					return true
	return false

func advance(delta: float, observer: Vector3, people: bool, wildlife: bool, sample_time := -1.0, show_companions := false, seatmate_sample := -1.0) -> void:
	var sampled := sample_time >= 0.0
	time = sample_time if sampled else time+delta
	figures.begin_frame(show_companions)
	public_activities.advance(figures,time,observer,people)
	if people:
		for group in daycare:
			for i in group.looks.size():
				var member := SceneAudio.daycare_sample(group.route,time,i)
				var p: Vector3 = member.point
				if p.distance_squared_to(observer)>160.0*160.0:
					continue
				var look: Dictionary = group.looks[i]
				var frame := Transform3D(Basis(Vector3.UP,-float(member.heading)).scaled_local(look.size),p)
				var pose := figures.casual_walk_pose(look.cast,member.travel,look.size.x) if member.walking else 37.0
				figures.draw(look.cast,frame,pose,Vector3.ZERO,look.colour,p.distance_squared_to(observer)>1600.0)
	var riding := _advance_passengers(delta,observer,people,show_companions,sampled,seatmate_sample)
	riding.merge(_advance_swing_visitors(delta,observer,people,sampled or show_companions))
	riding_count = riding.size()
	if not sampled and people:
		navigation.begin_frame(actors,riding,delta)
	var companions_seated := swing.seat >= 0 and swing.companion_frames.size() == companions.size() and not companions.is_empty()
	written.clear()
	var live: Array[int] = []
	wildlife_behavior.visitors = nearby_people if people and not sampled else {}
	wildlife_behavior.player = player_position
	nearby_people = {}
	for id in actors.size():
		var actor := actors[id]
		actor.erase("audio_position")
		actor.erase("render_frame")
		actor.previous_position = actor.get("last_position",Vector3.INF)
		actor.previous_heading = actor.heading
		actor.previous_stride = actor.stride_distance
		actor.previous_weight = actor.get("capture_weight",0.0)
		var walking: bool = people and actor.human and actor.active and not actor.has("lift_journey") \
			and not riding.has(id) and not actor.has("boarded") and not (companions_seated and actor.companion)
		if not sampled and (walking or (wildlife and actor.kind == "dog")):
			live.append(id)
	if not sampled:
		lifts.advance(lift_visitors,delta,people)
	var space: PhysicsDirectSpaceState3D
	if is_instance_valid(route_root) and route_root.is_inside_tree():
		space = route_root.get_world_3d().direct_space_state
	if not sampled and not live.is_empty():
		motor.simulate(actors,live,navigation,delta,space,player_position)
	for id in actors.size():
		var actor := actors[id]
		if not (people and actor.active if actor.human else wildlife) or (companions_seated and actor.companion) \
				or riding.has(id) or (not sampled and actor.has("boarded")):
			if not sampled:
				if not actor.has("lift_journey"):
					actor.erase("last_position")
					actor.erase("velocity")
				actor.erase("trail")
			continue
		if sampled and actor.has("lift_journey"):
			continue
		actor.erase("ambient_swing_slot")
		var root: Vector3 = actor.get("last_position",Vector3.INF)
		var dog: bool = actor.kind == "dog"
		var frame: Transform3D
		if sampled or (not actor.human and not dog):
			frame = _place(actor.duplicate() if sampled else actor,delta,observer,sampled)
		elif root.is_finite():
			var size: Vector3 = Vector3.ONE if dog else actor.look.size
			frame = Transform3D(Basis(Vector3.UP,-float(actor.heading)).scaled_local(size),root)
		else:
			continue
		if not frame.origin.is_finite():
			continue
		if not actor.human:
			actor.audio_position = frame.origin
		if actor.human and not sampled:
			var cell := _walker_cell(frame.origin)
			if not nearby_people.has(cell):
				nearby_people[cell] = []
			nearby_people[cell].append(frame.origin)
		if frame.origin.distance_squared_to(observer) > 280.0*280.0:
			continue
		detailed = frame.origin.distance_squared_to(observer) < FIGURE_DETAIL_DISTANCE*FIGURE_DETAIL_DISTANCE
		var taking_seat := not sampled and actor.has("nav_canal")
		var previous: Vector3 = actor.previous_position
		var step := frame.origin-previous if previous.is_finite() else Vector3.ZERO
		if not actor.human and not sampled:
			actor.last_position = frame.origin
		var trail := Figures.motion_trail(step,delta)
		var previous_trail: Vector3 = actor.get("trail",Vector3.ZERO)
		motion_sample = Vector3.ZERO if sampled else previous_trail.lerp(trail,1.0-exp(-delta*16.0))
		actor.trail = motion_sample
		var height := .85 if actor.kind == "walk" else .42 if actor.human else .37
		if actor.kind in ["goose","magpie"]:
			height = 0.0
		exposure_centre = frame.origin + frame.basis.y*height
		var distance := time*float(actor.speed)+float(actor.origin)
		var gait := distance*6.8
		if dog and not sampled:
			gait = float(actor.stride_distance)*6.8 if actor.velocity.length()>.07 else 0.0
		if actor.has("wild") and not sampled:
			gait = (time*22.0+float(actor.style) if actor.kind == "magpie" else 0.0
				if actor.perched else float(actor.wild.travel)*16.0)
		var style := int(actor.style)
		if actor.human:
			var travel: float = actor.stride_distance if not sampled else distance
			var pose := Figures.walking_pose(travel,frame.basis.x.length())
			record_equipment = not sampled and (actor.kind!="walk" or actor.aid!=null)
			equipment_frames = []
			if actor.kind == "walk":
				var aid: Variant = actor.aid
				if aid != null:
					var cycle := fposmod(travel/(Figures.CANE_STRIDE*frame.basis.x.length()),1.0)*Figures.WALK_END
					var contact := figures.walking_aid_fit(actor.look.cast,cycle,motion_sample)
					if contact.size() == 2:
						_mobility_aid(frame,aid,contact)
						pose = Figures.CANE_POSE+cycle
				elif taking_seat and float(actor.nav_seat_blend) > .001:
					pose = lerpf(37.0,Figures.BENCH,float(actor.nav_seat_blend))
					motion_sample = Vector3.ZERO
				elif actor.has("captured_walk"):
					var scale := maxf(.15,frame.basis.x.length())
					var weight := 1.0
					if not sampled:
						var measured_speed: float = actor.velocity.length()
						var natural_speed := float(actor.captured_walk.natural_speed)*scale
						var target_weight := smoothstep(.08,.56,measured_speed/natural_speed)
						if actor.locomotion in ["idle","yield","turn"]:
							target_weight = 0.0
						var response := 8.0 if target_weight>float(actor.previous_weight) else 11.0
						weight = lerpf(float(actor.previous_weight),target_weight,1.0-exp(-delta*response))
						actor.capture_weight = weight
					pose = actor.captured_walk.pose(travel/scale,weight)
				elif sampled:
					pose = Figures.paced_walk(travel,frame.basis.x.length(),actor.speed)
				else:
					var heading := frame.basis.x.normalized()
					var forward_step := clampf(Vector3(step.x,0,step.z).dot(heading),0.0,delta*float(actor.speed)*1.15)
					var actual_speed := forward_step/maxf(.001,delta)
					var gait_speed := lerpf(float(actor.get("gait_speed",0.0)),actual_speed,1.0-exp(-delta*9.0))
					var pace := clampf(.82+.145*gait_speed,.84,1.18)
					var scale := maxf(.15,frame.basis.x.length())
					var cycle := float(actor.get("gait_cycle",float(actor.origin)/Figures.STRIDE))
					cycle = fposmod(cycle+forward_step/(Figures.STRIDE*scale*pace),1.0)
					var facing := atan2(heading.z,heading.x)
					var looking := float(actor.get("nav_look_heading",facing))
					var lead := clampf(angle_difference(facing,looking)*.68,-.24,.24)
					var torso_turn := lerpf(float(actor.get("gait_turn",0.0)),lead,1.0-exp(-delta*11.0))
					actor.gait_speed = gait_speed
					actor.gait_cycle = cycle
					actor.gait_turn = torso_turn
					pose = Figures.continuous_walk(cycle,pace,torso_turn)
			else:
				var chair: bool = actor.kind == "chair"
				var cycle := fposmod(travel/2.35,1.0)
				# In the fitted +X-forward frame, the pedal at the top moves toward +X.
				# Read the existing foot poses in that same direction as the crank.
				var crank := fposmod(-cycle,1.0)
				pose = (Figures.CHAIR+cycle*Figures.PUSH_FRAMES if chair
					else Figures.PEDAL_START+crank*Figures.PEDAL_FRAMES)
				var wheel_spin := -cycle*TAU if chair else -fposmod(travel/.345,TAU)
				_mobility_equipment(frame,style,crank,wheel_spin,chair)
			record_equipment = false
			var cast: String = actor.look.cast
			var low_detail := frame.origin.distance_squared_to(observer)>Figures.DETAIL_DISTANCE*Figures.DETAIL_DISTANCE \
				and figures.distant_batches.has(cast)
			var collection: Dictionary = figures.distant_batches if low_detail else figures.batches
			var counts: Dictionary = figures.distant_counts if low_detail else figures.counts
			var index: int = counts.get(cast,0)
			figures.draw(cast,frame,pose,motion_sample,actor.look.colour,low_detail)
			if not sampled:
				actor.last_pose = pose
				actor.pose_phase = _pose_phase(actor,pose)
				if collection.has(cast) and index < int(counts.get(cast,0)):
					actor.render_frame = frame
					actor.render_field = collection[cast]
					actor.render_index = index
					actor.render_equipment = equipment_frames
		elif actor.kind in ["magpie","goose"]:
			_bird(frame,actor.kind == "goose",gait,actor.get("perched",false))
		else:
			_ground_animal(frame,actor.kind,gait,style)
	for shape in batches:
		batches[shape].visible_instance_count = written.get(shape,0)
	figures.finish_frame()


static func _pose_phase(actor: Dictionary,pose: float) -> float:
	if pose<=-512.0 and actor.has("captured_walk"):
		return fposmod(-pose-512.0,256.0)/maxf(1,actor.captured_walk.distances.size()-1)
	if pose>=Figures.CANE_POSE:
		return (pose-Figures.CANE_POSE)/Figures.WALK_END
	if actor.kind=="chair":
		return (pose-Figures.CHAIR)/Figures.PUSH_FRAMES
	if actor.kind=="cycle":
		return (pose-Figures.PEDAL_START)/Figures.PEDAL_FRAMES
	return NAN


func reset_render_interpolation() -> void:
	for actor in actors:
		actor.erase("render_frame")
		actor.previous_position = Vector3.INF


func render_interpolated(weight: float, _observer: Vector3) -> void:
	var alpha := clampf(weight,0.0,1.0)
	for actor in actors:
		if not actor.has("render_frame"):
			continue
		var origin: Vector3 = actor.previous_position
		if not origin.is_finite():
			continue
		var current: Transform3D = actor.render_frame
		var frame := Transform3D(Basis(Vector3.UP,-lerp_angle(float(actor.previous_heading),float(actor.heading),alpha))
			.scaled_local(actor.look.size),origin.lerp(current.origin,alpha))
		var field: MultiMesh = actor.render_field
		var index: int = actor.render_index
		field.set_instance_transform(index,frame)
		if float(actor.last_pose)<=-512.0 and actor.has("captured_walk"):
			var travelled := lerpf(float(actor.previous_stride),float(actor.stride_distance),alpha)
			var blend := lerpf(float(actor.previous_weight),float(actor.capture_weight),alpha)
			var trail: Vector3 = actor.trail
			field.set_instance_custom_data(index,Color(trail.x,trail.y,trail.z,
				actor.captured_walk.pose(travelled/maxf(.15,actor.look.size.x),blend)))
		if not actor.render_equipment.is_empty():
			var offset := frame*current.affine_inverse()
			for part: Array in actor.render_equipment:
				part[0].set_instance_transform(part[1],offset*part[2])
