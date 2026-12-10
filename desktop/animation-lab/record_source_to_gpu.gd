extends SceneTree

const Figures = preload("res://visitor_figures.gd")
const CapturedWalk = preload("res://captured_walk.gd")
const PANEL := Vector2i(472, 510)
const INK := Color("#1b3435")


func _initialize() -> void:
	call_deferred("run")


func line(parent: Node, text: String, position: Vector2, size: int, color := INK) -> Label:
	var label := Label.new()
	label.position = position
	label.text = text
	label.add_theme_font_size_override("font_size", size)
	label.add_theme_color_override("font_color", color)
	parent.add_child(label)
	return label


func material(color: Color, unlit := false) -> StandardMaterial3D:
	var result := StandardMaterial3D.new()
	result.albedo_color = color
	result.roughness = .9
	if unlit:
		result.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return result


func grid(parent: Node3D) -> void:
	var surface := MeshInstance3D.new()
	var floor_mesh := PlaneMesh.new()
	floor_mesh.size = Vector2(20, 20)
	surface.mesh = floor_mesh
	surface.material_override = material(Color("#e2e9e3"), true)
	parent.add_child(surface)
	var ruling := ImmediateMesh.new()
	ruling.surface_begin(Mesh.PRIMITIVE_LINES, material(Color("#b4c4bf"), true))
	for step in range(-24, 25):
		var coordinate := step * .25
		ruling.surface_add_vertex(Vector3(coordinate, .002, -6))
		ruling.surface_add_vertex(Vector3(coordinate, .002, 6))
		ruling.surface_add_vertex(Vector3(-6, .002, coordinate))
		ruling.surface_add_vertex(Vector3(6, .002, coordinate))
	ruling.surface_end()
	var markings := MeshInstance3D.new()
	markings.mesh = ruling
	parent.add_child(markings)


func panel(parent: Control, column: int, title: String, subtitle: String) -> Dictionary:
	var x := column * (PANEL.x + 5) + 7
	line(parent, title, Vector2(x + 10, 62), 23)
	line(parent, subtitle, Vector2(x + 10, 94), 16, Color("#486369"))
	var container := SubViewportContainer.new()
	container.position = Vector2(x, 120)
	container.size = PANEL
	parent.add_child(container)
	var viewport := SubViewport.new()
	viewport.size = PANEL
	viewport.own_world_3d = true
	viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	viewport.msaa_3d = Viewport.MSAA_2X
	container.add_child(viewport)
	var scene := Node3D.new()
	viewport.add_child(scene)
	var world := WorldEnvironment.new()
	world.environment = Environment.new()
	world.environment.background_mode = Environment.BG_COLOR
	world.environment.background_color = Color("#edf2ef")
	world.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.environment.ambient_light_color = Color("#ffffff")
	world.environment.ambient_light_energy = .83
	scene.add_child(world)
	var sun := DirectionalLight3D.new()
	sun.light_energy = 1.1
	sun.rotation_degrees = Vector3(-38, 53, 0)
	scene.add_child(sun)
	var camera := Camera3D.new()
	scene.add_child(camera)
	camera.set_orthogonal(2.42, .05, 40.0)
	camera.current = true
	grid(scene)
	return {"scene": scene, "camera": camera}


func skeleton(parent: Node3D, names: Array) -> Array[MeshInstance3D]:
	var result: Array[MeshInstance3D] = []
	var left := material(Color("#be673d"))
	var right := material(Color("#22797c"))
	var centre := material(Color("#2b4653"))
	var rod := CylinderMesh.new()
	rod.radial_segments = 10
	rod.top_radius = .015
	rod.bottom_radius = .018
	rod.height = 1.0
	for name: String in names:
		var bone := MeshInstance3D.new()
		bone.material_override = left if "Left" in name else right if "Right" in name else centre
		bone.mesh = rod
		parent.add_child(bone)
		result.append(bone)
	return result


func pose_skeleton(bones: Array[MeshInstance3D], parents: Array, points: Array) -> void:
	for i in bones.size():
		var parent := int(parents[i])
		bones[i].visible = parent >= 0
		if parent < 0:
			continue
		var a := Vector3(float(points[parent][0]), float(points[parent][1]), float(points[parent][2]))
		var b := Vector3(float(points[i][0]), float(points[i][1]), float(points[i][2]))
		var axis := b - a
		if axis.length_squared() <= 1e-9:
			bones[i].hide()
			continue
		var facing := Basis(Quaternion(Vector3.UP, axis.normalized()))
		facing.y *= axis.length()
		bones[i].transform = Transform3D(facing, (a + b) * .5)


func read_vertices(raw: PackedByteArray, frame: int, count: int) -> PackedVector3Array:
	var output := PackedVector3Array()
	output.resize(count)
	var start := frame * count * 12
	for i in count:
		var at := start + i * 12
		output[i] = Vector3(raw.decode_float(at), raw.decode_float(at + 4), raw.decode_float(at + 8))
	return output


func run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() < 2:
		push_error("Supply the prepared comparison folder and the frame output folder after --")
		quit(1)
		return
	var input := args[0]
	var output := args[1]
	DirAccess.make_dir_recursive_absolute(output)
	var info: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(input.path_join("scene.json")))
	var cast_name := str(info["cast"])
	var vertex_count := int(info["vertices"])
	var vertices := FileAccess.get_file_as_bytes(input.path_join("vertices.bin"))
	var normals := FileAccess.get_file_as_bytes(input.path_join("normals.bin"))
	var uv_data := FileAccess.get_file_as_bytes(input.path_join("uv.bin")).to_float32_array()
	var uv := PackedVector2Array()
	for i in vertex_count:
		uv.append(Vector2(uv_data[i * 2], uv_data[i * 2 + 1]))
	var indices := FileAccess.get_file_as_bytes(input.path_join("indices.bin")).to_int32_array()

	root.size = Vector2i(1440, 640)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_DISABLED
	var ui := Control.new()
	root.add_child(ui)
	var background := ColorRect.new()
	background.color = Color("#eef1ed")
	background.size = root.size
	ui.add_child(background)
	line(ui, "Poly Nation  /  Match the source performance", Vector2(17, 10), 30)
	var clock := line(ui, "", Vector2(880, 20), 18)
	var sources := panel(ui, 0, "Original Male Standard Walk", "FBX skeleton   /   constant display scale")
	var evaluated := panel(ui, 1, "Blender retarget", "Poly Nation mesh   /   fitted ground offset")
	var native := panel(ui, 2, "Studio production", "Godot MultiMesh vertex shader   /   opaque")
	var bones := skeleton(sources.scene, info["sourceNames"])
	var offline := MeshInstance3D.new()
	var offline_material := material(Color.WHITE)
	offline_material.albedo_texture = load("res://visitors/" + cast_name + ".png")
	offline_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
	offline_material.alpha_scissor_threshold = .42
	offline.material_override = offline_material
	evaluated.scene.add_child(offline)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_INDEX] = indices
	arrays[Mesh.ARRAY_TEX_UV] = uv

	RenderingServer.global_shader_parameter_set("visitor_opacity", 1.0)
	RenderingServer.global_shader_parameter_set("visitor_blur_intensity", 0.0)
	RenderingServer.global_shader_parameter_set("visitor_trail_length", 0.0)
	RenderingServer.global_shader_parameter_set("studio_winter_clothing", 0.0)
	var figures := Figures.new()
	figures.configure(native.scene, {cast_name: 1}, AABB(Vector3(-3, -1, -3), Vector3(8, 4, 6)))
	var capture = figures.captured_walk(cast_name)
	var total: int = info["timestamps"].size()
	if capture == null or capture.distances.size() != total:
		push_error("The renderer did not load the matching production animation")
		quit(2)
		return
	for frame in total:
		if not is_equal_approx(capture.distances[frame], float(info["nativeDistance"][frame])):
			push_error("The renderer loaded a different production distance curve")
			quit(3)
			return

	var focus := Vector3(capture.distances[-1] * .5, .90, 0)
	var perspectives := [Vector3(0, .64, 4), Vector3(4, .64, 0), Vector3(2.5, .77, 3.6)]
	var labels := ["Side", "Front", "Three-quarter"]
	var clothing := Color(.14, .055, .075, 5.0 / 255.0)
	var picture := 0
	for view in perspectives.size():
		for item in [sources, evaluated, native]:
			var camera: Camera3D = item.camera
			camera.position = focus + perspectives[view]
			camera.look_at(focus)
		for frame in total:
			pose_skeleton(bones, info["parents"], info["source"][frame])
			arrays[Mesh.ARRAY_VERTEX] = read_vertices(vertices, frame, vertex_count)
			arrays[Mesh.ARRAY_NORMAL] = read_vertices(normals, frame, vertex_count)
			var mesh := ArrayMesh.new()
			mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
			offline.mesh = mesh
			var distance: float = capture.distances[frame]
			# Show the authored last frame for seam inspection. The ordinary
			# running cycle wraps the same distance back to its first sample.
			var pose: float = capture.pose(distance)
			if frame == total - 1:
				pose = -CapturedWalk.POSE_OFFSET - CapturedWalk.BLEND_STEPS * CapturedWalk.FRAME_BAND - frame
			figures.begin_frame()
			figures.draw(cast_name, Transform3D(Basis.IDENTITY, Vector3(distance, 0, 0)), pose, Vector3.ZERO, clothing)
			figures.finish_frame()
			clock.text = "%s   |   %.3f s   |   %.3f m   |   frame %02d / %02d" % [
				labels[view], float(info["timestamps"][frame]), distance, frame + 1, total
			]
			await RenderingServer.frame_post_draw
			var snapshot := root.get_texture().get_image()
			if snapshot.save_png(output.path_join("%04d.png" % picture)) != OK:
				push_error("Could not save comparison image")
				quit(4)
				return
			picture += 1
	print("Production source comparison recorded %d synchronized images." % picture)
	quit(0)
