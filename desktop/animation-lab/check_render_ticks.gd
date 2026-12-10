extends SceneTree

# Run from the repository root with Godot's headless launcher.
# godot --headless --path desktop/viewer --script ../animation-lab/check_render_ticks.gd
const Population = preload("res://site_population.gd")
const SiteMotion = preload("res://site_motion.gd")
const Swing = preload("res://tower_swing.gd")
const TICKS := 120
const OBSERVER := Vector3(0,3,8)

class Trial extends Node3D:
	signal finished
	var crowd := Population.new()
	var trail: Array[Vector4] = []
	var headings := PackedFloat64Array()
	var process_frames := 0
	var active := false
	var render_changed_movement := false

	func _ready() -> void:
		var ground := StaticBody3D.new()
		var collider := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = Vector3(40,.3,12)
		collider.shape = box
		ground.position.y = -.15
		ground.add_child(collider)
		add_child(ground)
		var paths := [{"path":[[-7,0,0],[7,0,0]],"kind":"walk","style":1,"speed":1.15,"loop":false}]
		var graph := {"nodes":[[-7,0,0,1,0],[7,0,0,1,0]], "links":[[0,1,1,290,[-7,0,0,0,0,0,7,0,0]]]}
		crowd.configure(self,paths,[],SiteMotion.new(),Swing.new(),false,false,
			{"seed":609,"life":{"navigation":graph}})

	func _physics_process(delta: float) -> void:
		if not active or trail.size() == TICKS:
			return
		crowd.advance(delta,OBSERVER,true,false)
		trail.append(_state())
		headings.append(float(crowd.actors[0].heading))

	func _process(_delta: float) -> void:
		if not active:
			return
		var before := _state()
		crowd.render_interpolated(Engine.get_physics_interpolation_fraction(),OBSERVER)
		render_changed_movement = render_changed_movement or not before.is_equal_approx(_state())
		process_frames += 1
		if trail.size() == TICKS:
			active = false
			finished.emit()

	func _state() -> Vector4:
		var actor := crowd.actors[0]
		var p: Vector3 = actor.get("last_position",Vector3.ZERO)
		return Vector4(p.x,p.y,p.z,float(actor.stride_distance))

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var baseline: Array[Vector4] = []
	var baseline_heading := PackedFloat64Array()
	var report: Array[Dictionary] = []
	Engine.physics_ticks_per_second = 60
	Engine.max_physics_steps_per_frame = 8
	if DisplayServer.get_name() != "headless":
		DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	for fps: int in [30,60,120]:
		Engine.max_fps = fps
		var trial := Trial.new()
		root.add_child(trial)
		await physics_frame
		await process_frame
		trial.active = true
		await trial.finished
		var position_error := 0.0
		var stride_error := 0.0
		var heading_error := 0.0
		if baseline.is_empty():
			baseline.assign(trial.trail)
			baseline_heading = trial.headings.duplicate()
		else:
			for tick in TICKS:
				var error := baseline[tick]-trial.trail[tick]
				position_error = maxf(position_error,Vector3(error.x,error.y,error.z).length())
				stride_error = maxf(stride_error,absf(error.w))
				heading_error = maxf(heading_error,absf(angle_difference(baseline_heading[tick],trial.headings[tick])))
		report.append({"render_fps_cap":fps,"render_frames":trial.process_frames,"fixed_ticks":TICKS,
			"maximum_position_difference_m":position_error,"maximum_stride_difference_m":stride_error,
			"maximum_heading_difference_degrees":rad_to_deg(heading_error)})
		var start := trial.trail[0]
		var finish := trial.trail[-1]
		if int(trial.crowd.actors[0].get("nav_node",-1)) < 0 or trial.render_changed_movement \
			or not finish.is_finite() or absf(finish.x-start.x) < .3 \
			or maxf(maxf(position_error,stride_error),heading_error)>1e-6:
			push_error("Fixed-tick crowd check failed at %d render fps" % fps)
			print(JSON.stringify(report))
			quit(1)
			return
		trial.queue_free()
		await process_frame
	print(JSON.stringify(report))
	quit()
