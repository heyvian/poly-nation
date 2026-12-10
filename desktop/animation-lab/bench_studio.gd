extends SceneTree

const Figures = preload("res://visitor_figures.gd")

func _initialize() -> void:
	call_deferred("run")

func run() -> void:
	root.size=Vector2i(800,450)
	root.use_taa=false
	root.msaa_3d=Viewport.MSAA_DISABLED
	var stage:=Node3D.new()
	root.add_child(stage)
	var camera:=Camera3D.new()
	stage.add_child(camera)
	camera.set_orthogonal(45,.05,100)
	camera.position=Vector3(23,27,42)
	camera.look_at(Vector3(0,0,0))
	camera.current=true
	var environment:=WorldEnvironment.new()
	environment.environment=Environment.new()
	environment.environment.background_mode=Environment.BG_COLOR
	environment.environment.background_color=Color("#dee6dd")
	environment.environment.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	environment.environment.ambient_light_energy=.6
	stage.add_child(environment)
	var light:=DirectionalLight3D.new()
	light.rotation_degrees=Vector3(-50,30,0)
	stage.add_child(light)
	var figures:=Figures.new()
	figures.configure(stage,{"tied":1000},AABB(Vector3(-70,-10,-70),Vector3(140,24,140)))
	var captured=figures.captured_walk("tied")
	assert(captured!=null)
	assert(captured.pose(captured.distances[-1])==captured.pose(0))
	assert(captured.pose(captured.distances[-1]*.5)!=captured.pose(0))
	RenderingServer.global_shader_parameter_set("visitor_opacity",1.0)
	RenderingServer.global_shader_parameter_set("visitor_blur_intensity",0.0)
	var results: Array[Dictionary]=[]
	for total in [10,100,500,1000]:
		var samples: Array[float]=[]
		for sample in range(7):
			var started:=Time.get_ticks_usec()
			figures.begin_frame()
			var side:=ceili(sqrt(float(total)))
			for i in range(total):
				var x:=(float(i%side)-side*.5)*1.05
				var z:=(float(i/side)-side*.5)*1.05
				var position:=Vector3(x,0,z)
				var phase:=i*.173+sample*.031*float(captured.natural_speed)
				var frame:=Transform3D(Basis.IDENTITY,position)
				figures.draw("tied",frame,captured.pose(phase),Vector3(.15,0,0),Color("#879a89"),
					position.distance_to(camera.position)>Figures.DETAIL_DISTANCE)
			figures.finish_frame()
			assert(figures.visible_count()==total)
			await RenderingServer.frame_post_draw
			var picture:=root.get_texture().get_image()
			if sample>=2:
				samples.append((Time.get_ticks_usec()-started)/1000.0)
			if total==100 and sample==6:
				picture.save_png(OS.get_cmdline_user_args()[0].path_join("studio-capture-population.png"))
		samples.sort()
		results.append({"population":total,"medianMs":samples[2],"rangeMs":[samples[0],samples[-1]],"samples":samples.size()})
		print("CAPTURED_CROWD ",JSON.stringify(results[-1]))
	var output:=FileAccess.open(OS.get_cmdline_user_args()[0].path_join("studio-population-benchmark.json"),FileAccess.WRITE)
	output.store_string(JSON.stringify({"renderer":RenderingServer.get_video_adapter_name(),"viewport":[800,450],"method":"Frame submission, rasterization and synchronous readback on a synthetic stage","observations":results},"  "))
	quit(0)
