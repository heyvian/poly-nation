extends Node3D

const MAX_MARKERS := 18
const MAX_RANGE := 32.0
const PATH_RANGE := 16.0
const LINE_LIFT := Vector3(0.0,0.065,0.0)
const PATH := Color("#67c8e8")
const FOOTPRINT := Color("#f0c366")
const MOVEMENT := Color("#8cde9b")
const HEADING := Color("#f5f2ee")
const GOAL := Color("#efa96f")
const SLOT := Color("#d9a4fe")
const FORCED_APPEARANCE := {"visitor_opacity":1.0,"visitor_blur_intensity":0.0}

var enabled := false
var selected_actor := -1
var _population: RefCounted
var _fallback_camera: Camera3D
var _appearance := {}
var _mesh := ImmediateMesh.new()
var _material := StandardMaterial3D.new()
var _world := MeshInstance3D.new()
var _layer := CanvasLayer.new()
var _overlay := Overlay.new()


class Overlay extends Control:
	const GLASS := Color(0.05,0.10,0.12,0.91)
	const INK := Color("#f2f4f0")
	const DIM := Color("#c5d5dc")
	const LEGEND := {"Path":PATH,"Footprint":FOOTPRINT,"Velocity":MOVEMENT,"Heading":HEADING,"Goal":GOAL,"Slot":SLOT}
	var tags: Array[Dictionary] = []
	var detail: PackedStringArray = []

	func _draw() -> void:
		var font := ThemeDB.fallback_font
		var panel_width := minf(400.0,size.x-32.0)
		if panel_width < 130:
			return
		var panel := Rect2(Vector2(16.0,size.y-94.0-detail.size()*18.0),
			Vector2(panel_width,78.0+detail.size()*18.0))
		draw_rect(panel,GLASS)
		draw_string(font,panel.position+Vector2(11,23),"Locomotion inspection",HORIZONTAL_ALIGNMENT_LEFT,-1,17,INK)
		draw_string(font,panel.position+Vector2(11,44),"F8 exits   [ / ] selects a visitor",HORIZONTAL_ALIGNMENT_LEFT,-1,14,DIM)
		var cursor := panel.position+Vector2(11,65)
		for label: String in LEGEND:
			var width := font.get_string_size(label,HORIZONTAL_ALIGNMENT_LEFT,-1,13).x
			if cursor.x+width>panel.end.x-11:
				break
			draw_string(font,cursor,label,HORIZONTAL_ALIGNMENT_LEFT,-1,13,LEGEND[label])
			cursor.x += width+16.0
		for i in detail.size():
			draw_string(font,panel.position+Vector2(11,85+18*i),detail[i],
				HORIZONTAL_ALIGNMENT_LEFT,int(panel_width-22.0),14,INK)
		var shown: Array[Rect2] = [panel]
		for tag in tags:
			var label: String = tag.text
			var width := font.get_string_size(label,HORIZONTAL_ALIGNMENT_LEFT,-1,13).x+12.0
			var chip := Rect2(tag.point-Vector2(width*.5,24),Vector2(width,20))
			if shown.any(func(area: Rect2): return area.intersects(chip)):
				continue
			shown.append(chip)
			draw_rect(chip,GLASS)
			draw_rect(chip,tag.color,false,1.0)
			draw_string(font,chip.position+Vector2(6,15),label,HORIZONTAL_ALIGNMENT_LEFT,-1,13,INK)


func _ready() -> void:
	for key: String in FORCED_APPEARANCE:
		if not _appearance.has(key):
			var setting: Dictionary = ProjectSettings.get_setting("shader_globals/"+key,{})
			_appearance[key] = float(setting.get("value",.65))
	_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_material.vertex_color_use_as_albedo = true
	_world.mesh = _mesh
	_world.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_world)
	_world.top_level = true
	_world.global_transform = Transform3D.IDENTITY
	_layer.layer = 86
	add_child(_layer)
	_layer.add_child(_overlay)
	_overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_show_overlay(enabled)


func configure(source: RefCounted) -> void:
	if _population != source:
		selected_actor = -1
	_population = source


func toggle(camera: Camera3D = null) -> void:
	set_enabled(not enabled,camera)


func set_enabled(on: bool,camera: Camera3D = null) -> void:
	if camera != null:
		_fallback_camera = camera
	if enabled == on:
		return
	enabled = on
	if enabled:
		for key: String in FORCED_APPEARANCE:
			RenderingServer.global_shader_parameter_set(key,FORCED_APPEARANCE[key])
	else:
		_restore_appearance()
		_mesh.clear_surfaces()
	_show_overlay(on)


func _show_overlay(on: bool) -> void:
	_world.visible = on
	_layer.visible = on
	set_process(on)
	set_process_unhandled_key_input(on)


func set_visitor_appearance(setting: String,value: float) -> bool:
	if not FORCED_APPEARANCE.has(setting):
		return false
	_appearance[setting] = value
	return enabled


func _restore_appearance() -> void:
	for key: String in _appearance:
		RenderingServer.global_shader_parameter_set(key,_appearance[key])


func _exit_tree() -> void:
	if enabled:
		_restore_appearance()


func _unhandled_key_input(event: InputEvent) -> void:
	if not event is InputEventKey or not event.pressed or event.echo:
		return
	if event.keycode == KEY_BRACKETLEFT or event.keycode == KEY_BRACKETRIGHT:
		var ids := PackedInt32Array()
		for row in _visible_rows(_camera()):
			ids.append(row.id)
		if not ids.is_empty():
			ids.sort()
			var direction := 1 if event.keycode == KEY_BRACKETRIGHT else -1
			var current := ids.find(selected_actor)
			if current < 0 and direction < 0:
				current = 0
			selected_actor = ids[posmod(current+direction,ids.size())]
			get_viewport().set_input_as_handled()


func _camera() -> Camera3D:
	var camera := get_viewport().get_camera_3d()
	return camera if camera != null else _fallback_camera if is_instance_valid(_fallback_camera) else null


static func describe_actor(id: int,actor: Dictionary) -> Dictionary:
	var path: PackedVector3Array = actor.get("nav_points",actor.get("points",PackedVector3Array()))
	var clip: String = str(actor.get("pose_clip",""))
	var sha256 := ""
	var capture: Variant = actor.get("captured_walk")
	if capture != null:
		var recorded_hash: Variant = capture.get("source_sha256")
		if recorded_hash is String:
			sha256 = recorded_hash
	if clip.is_empty():
		if capture != null:
			var member: Variant = capture.get("source_member")
			clip = member.get_file().get_basename() if member is String else ""
			if clip.is_empty():
				clip = "Captured walk"
		elif actor.kind == "cycle":
			clip = "Pedalling"
		elif actor.kind == "chair":
			clip = "Wheelchair push"
		elif actor.get("aid") != null:
			clip = "Walking aid"
		else:
			clip = "Legacy gait"
	var position: Vector3 = actor.get("last_position",Vector3.INF)
	var velocity: Vector3 = actor.get("velocity",Vector3.ZERO)
	var slot: Dictionary = actor.get("nav_slot",{})
	return {
		"id":id,"position":position,"velocity":velocity,"velocity_known":actor.has("velocity"),
		"preferred":actor.get("preferred_velocity",Vector3.ZERO),
		"avoidance":actor.get("avoidance_velocity",Vector3.ZERO),
		"heading":float(actor.get("heading",NAN)),
		"state":str(actor.get("locomotion","")),"activity":str(actor.get("nav_state","")),
		"footprint":actor.get("diagnostic_footprint",Vector2.ZERO),
		"goal":int(actor.get("nav_goal",-1)),
		"goal_position":path[-1] if not path.is_empty() else Vector3.INF,
		"previous_goal":int(actor.get("nav_previous_goal",-1)),
		"slot":slot.get("point",Vector3.INF),"path":path,
		"clip":clip,"source_sha256":sha256,"phase":float(actor.get("pose_phase",NAN)),
		"blend":float(actor.get("capture_weight",NAN)),"pose":float(actor.get("last_pose",NAN))
	}


func _visible_rows(camera: Camera3D) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	if camera == null or _population == null:
		return rows
	var viewport := camera.get_viewport().get_visible_rect()
	var center := viewport.get_center()
	var actors: Array = _population.get("actors")
	for id in actors.size():
		var actor: Dictionary = actors[id]
		if not bool(actor.get("human",false)) or not bool(actor.get("active",false)):
			continue
		var position: Vector3 = actor.get("last_position",Vector3.INF)
		var world_label := position+Vector3(0.0,1.9,0.0)
		if (not position.is_finite() or camera.global_position.distance_squared_to(position)>MAX_RANGE*MAX_RANGE
			or camera.is_position_behind(world_label)):
			continue
		var pixel := camera.unproject_position(world_label)
		if not viewport.has_point(pixel):
			continue
		var row := describe_actor(id,actor)
		row.point = pixel
		row.screen_distance = pixel.distance_squared_to(center)
		rows.append(row)
	rows.sort_custom(func(a: Dictionary,b: Dictionary)->bool: return a.screen_distance<b.screen_distance)
	if rows.size()>MAX_MARKERS:
		rows.resize(MAX_MARKERS)
	return rows


func _process(_delta: float) -> void:
	var rows := _visible_rows(_camera())
	_mesh.clear_surfaces()
	_overlay.tags.clear()
	if rows.is_empty():
		_overlay.detail = PackedStringArray(["No active visitor in view"])
		_overlay.queue_redraw()
		return
	var selected := rows.find_custom(func(row: Dictionary)->bool: return row.id == selected_actor)
	if selected < 0:
		selected = 0
	# Draw the selected tag first to keep its label when nearby visitors overlap on screen.
	_overlay.tags.append(_tag(rows[selected],true))
	_mesh.surface_begin(Mesh.PRIMITIVE_LINES,_material)
	for index in rows.size():
		_draw_geometry(rows[index],index==selected)
		if index != selected:
			_overlay.tags.append(_tag(rows[index],false))
	_mesh.surface_end()
	_overlay.detail = _details(rows[selected])
	_overlay.queue_redraw()


func _tag(row: Dictionary,highlight: bool) -> Dictionary:
	var speed := "%.2f m/s" % row.velocity.length() if row.velocity_known else "speed unavailable"
	return {"point":row.point,"text":"#%d  %s" % [row.id,speed],"color":FOOTPRINT if highlight else PATH}


func _details(row: Dictionary) -> PackedStringArray:
	var previous := "–" if row.previous_goal<0 else str(row.previous_goal)
	var goal := "–" if row.goal<0 else str(row.goal)
	var heading := "%0.1f°" % fposmod(rad_to_deg(row.heading),360) if is_finite(row.heading) else "–"
	var phase := "%.3f" % row.phase if is_finite(row.phase) else "–"
	var blend := "%.0f%%" % (row.blend*100.0) if is_finite(row.blend) else "–"
	var sample := "%.2f" % row.pose if is_finite(row.pose) else "–"
	var state: String = row.state if not row.state.is_empty() else "No locomotion state"
	if not row.activity.is_empty():
		state += " / "+row.activity
	return PackedStringArray([
		"#%d    %s" % [row.id,state],
		"Goal %s   Previous %s   Heading %s" % [goal,previous,heading],
		"Clip  "+row.clip,
		"Phase %s   Blend %s   Pose %s" % [phase,blend,sample]
	])


func _line(a: Vector3,b: Vector3,color: Color) -> void:
	_mesh.surface_set_color(color)
	_mesh.surface_add_vertex(a)
	_mesh.surface_set_color(color)
	_mesh.surface_add_vertex(b)


func _arrow(origin: Vector3,vector: Vector3,color: Color) -> void:
	if vector.length_squared()<.0025:
		return
	var tip := origin+vector
	var back := vector.normalized()*minf(.22,vector.length()*.34)
	var spread := back.cross(Vector3.UP)*.56
	_line(origin,tip,color)
	_line(tip,tip-back+spread,color)
	_line(tip,tip-back-spread,color)


func _draw_geometry(row: Dictionary,selected: bool) -> void:
	var center: Vector3 = row.position+LINE_LIFT
	var heading: float = row.heading
	var forward := Vector3(cos(heading),0.0,sin(heading)) if is_finite(heading) else Vector3.RIGHT
	var side := forward.cross(Vector3.UP)
	var footprint: Vector2 = row.footprint
	if footprint.x > .01:
		var first := center+forward*(footprint.x+footprint.y)
		var previous := first
		for i in range(1,25):
			var angle := TAU*i/24.0
			var fore := cos(angle)
			var contact := center+forward*(fore*footprint.x+signf(fore)*footprint.y)+side*sin(angle)*footprint.x
			_line(previous,contact,FOOTPRINT)
			previous = contact
	if is_finite(heading):
		_arrow(center+Vector3.UP*.11,forward*.66,HEADING)
	var velocity: Vector3 = row.velocity
	_arrow(center,Vector3(velocity.x,0.0,velocity.z)*.85,MOVEMENT)
	# A vertical marker remains when the agent stops and has no arrow or footprint yet.
	_line(center,center+Vector3.UP*.15,FOOTPRINT)
	var path: PackedVector3Array = row.path
	if selected:
		for i in range(1,path.size()):
			if center.distance_to(path[i-1])<=PATH_RANGE and center.distance_to(path[i])<=PATH_RANGE:
				_line(path[i-1]+LINE_LIFT,path[i]+LINE_LIFT,PATH)
		_marker(row.goal_position,GOAL,center)
		_marker(row.slot,SLOT,center)


func _marker(position: Vector3,color: Color,center: Vector3) -> void:
	if not position.is_finite() or center.distance_to(position)>PATH_RANGE:
		return
	var base := position+LINE_LIFT
	var top := base+Vector3.UP*.6
	_line(base,top,color)
	_line(top-Vector3.RIGHT*.16,top+Vector3.RIGHT*.16,color)
	_line(top-Vector3.BACK*.16,top+Vector3.BACK*.16,color)
