extends SceneTree

const Diagnostics := preload("res://locomotion_diagnostics.gd")
const Capture := preload("res://captured_walk.gd")


class PopulationFixture extends RefCounted:
	var actors: Array[Dictionary] = []


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var stage := Node3D.new()
	root.add_child(stage)
	var camera := Camera3D.new()
	stage.add_child(camera)
	camera.position = Vector3(3,4,6)
	camera.look_at(Vector3(0,.3,0))
	camera.make_current()
	var inspector := Diagnostics.new()
	stage.add_child(inspector)
	var source := PopulationFixture.new()
	var capture := Capture.new()
	capture.source_member = "Library/Male Standard Walk.fbx"
	capture.source_sha256 = "benchmark-source-hash"
	var actor := {
		"human":true,"active":true,"kind":"walk","last_position":Vector3.ZERO,
		"velocity":Vector3(1.04,0,.08),"heading":.15,"locomotion":"Walk",
		"nav_state":"ApproachSlot","nav_goal":12,"nav_previous_goal":9,
		"nav_points":PackedVector3Array([Vector3.ZERO,Vector3(1,0,-.3),Vector3(2,0,-.3)]),
		"nav_slot":{"point":Vector3(2,0,-.3)},"diagnostic_footprint":Vector2(.28,.04),
		"captured_walk":capture,"pose_phase":.35,"capture_weight":.75,"last_pose":-1084.0
	}
	source.actors.append(actor)
	inspector.configure(source)
	var row: Dictionary = Diagnostics.describe_actor(0,actor)
	assert(row.id==0 and row.goal==12 and row.previous_goal==9)
	assert(row.clip=="Male Standard Walk" and row.phase==.35 and row.blend==.75)
	assert(row.source_sha256==capture.source_sha256)
	assert(row.velocity_known and row.velocity==Vector3(1.04,0,.08))
	assert(row.footprint==Vector2(.28,.04) and row.slot==Vector3(2,0,-.3))
	var swatch := ColorRect.new()
	var layer := CanvasLayer.new()
	layer.layer = 99
	root.add_child(layer)
	layer.add_child(swatch)
	swatch.size = Vector2(8,8)
	var material := ShaderMaterial.new()
	material.shader = Shader.new()
	material.shader.code = """
		shader_type canvas_item;
		global uniform float visitor_opacity;
		global uniform float visitor_blur_intensity;
		void fragment() { COLOR = vec4(visitor_opacity,visitor_blur_intensity,0.0,1.0); }
	"""
	swatch.material = material
	assert(not inspector.set_visitor_appearance("visitor_opacity",.64))
	assert(not inspector.set_visitor_appearance("visitor_blur_intensity",.58))
	RenderingServer.global_shader_parameter_set("visitor_opacity",.64)
	RenderingServer.global_shader_parameter_set("visitor_blur_intensity",.58)
	await RenderingServer.frame_post_draw
	var before := root.get_texture().get_image().get_pixel(3,3)
	inspector.set_enabled(true,camera)
	await process_frame
	await RenderingServer.frame_post_draw
	assert(inspector.enabled and inspector._mesh.get_surface_count()==1)
	var opaque := root.get_texture().get_image().get_pixel(3,3)
	assert(opaque.r>.98 and opaque.g<.02)
	assert(inspector.set_visitor_appearance("visitor_opacity",.32))
	assert(not inspector.set_visitor_appearance("visitor_trail_length",.5))
	inspector.set_enabled(false)
	assert(inspector._mesh.get_surface_count()==0 and not inspector.enabled)
	await RenderingServer.frame_post_draw
	var restored := root.get_texture().get_image().get_pixel(3,3)
	assert(before.r-restored.r>.10 and is_equal_approx(restored.g,before.g))
	print("Native locomotion diagnostics verified the trace fields, drawn overlays and reversible opaque appearance.")
	quit(0)
