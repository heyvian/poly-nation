extends Node3D

const SkyShader = preload("res://weather_sky.gdshader")
const DropShader = preload("res://weather_drops.gdshader")
const ORDER := ["clear","partly","overcast","windy","precipitation"]
const LABELS := ["Bright blue sky","Partially overcast","Overcast","Windy","Precipitation"]

var data: Dictionary = {}
var preset: Dictionary = {}
var key := "clear"
var kind := ""
var cover: ImageTexture
var cover_origin := Vector3.ZERO
var rockies_profile: Texture2D
var terrain_datum := 1055.0
var sky_material := ShaderMaterial.new()
var drops: MultiMeshInstance3D
var drop_material: ShaderMaterial

func build() -> Sky:
	sky_material.shader = SkyShader
	const HORIZON := "res://rockies-horizon.png"
	if ResourceLoader.exists(HORIZON,"Texture2D"):
		rockies_profile = load(HORIZON)
	else:
		var source := ProjectSettings.globalize_path("res://").path_join("../../assets/site/rockies-horizon.png").simplify_path()
		if FileAccess.file_exists(source):
			var image := Image.load_from_file(source)
			if image != null:
				rockies_profile = ImageTexture.create_from_image(image)
	sky_material.set_shader_parameter("rockies_profile",rockies_profile)
	var sky := Sky.new()
	sky.sky_material = sky_material
	sky.process_mode = Sky.PROCESS_MODE_INCREMENTAL
	sky.radiance_size = Sky.RADIANCE_SIZE_128
	return sky

func configure(info: Dictionary) -> void:
	data = info
	terrain_datum = float(info.get("terrainDatum",1055.0))
	sky_material.set_shader_parameter("rockies_enabled",rockies_profile != null and info.has("terrainDatum"))
	cover = null
	if info.has("cover"):
		var image := Image.new()
		if image.load_png_from_buffer(Marshalls.base64_to_raw(str(info.cover))) == OK:
			cover = ImageTexture.create_from_image(image)
	if info.has("origin"):
		var p: Array = info.origin
		cover_origin = Vector3(p[0],p[1],p[2])
	_set_cover()

func _set_cover() -> void:
	if drop_material == null:
		return
	drop_material.set_shader_parameter("has_cover",cover != null)
	drop_material.set_shader_parameter("roof_height",cover)
	drop_material.set_shader_parameter("cover_origin",cover_origin)
	drop_material.set_shader_parameter("cover_span",float(data.get("span",1.0)))

func apply(id: String, winter: bool, direction: Vector3, twilight: float, warm: float, daylight: float) -> void:
	key = id if id in ORDER else "clear"
	preset = data.get("presets",{}).get(key,{})
	kind = ("snow" if winter else "rain") if key == "precipitation" else ""
	var cloud := float(preset.get("clouds",0))
	var grey := cloud*cloud
	var wind := float(preset.get("wind",.24))
	var dusk := Color("#101a2b").lerp(Color("#547eae"),twilight)
	var base := Color("#233748").lerp(Color("#d1dedd").lerp(Color("#f2c39d"),warm*.68),twilight)
	var storm := Color("#232b39").lerp(Color("#a4b0b6"),twilight)
	sky_material.set_shader_parameter("zenith",dusk.lerp(storm,grey))
	sky_material.set_shader_parameter("horizon",base.lerp(storm,grey*.85))
	sky_material.set_shader_parameter("cloud_light",Color("#292e3e").lerp(Color("#eceff1"),twilight))
	sky_material.set_shader_parameter("cloud_dark",Color("#151e2d").lerp(Color("#798590"),twilight))
	sky_material.set_shader_parameter("sun_direction",direction)
	sky_material.set_shader_parameter("sunlight",daylight*float(preset.get("sun",1.0)))
	sky_material.set_shader_parameter("cover",cloud)
	sky_material.set_shader_parameter("wind",wind)
	var haze := float(preset.get("haze",0))*(.37+.63*daylight)
	sky_material.set_shader_parameter("ridge_conditions",
		Vector3(pow(daylight,1.35)*exp(-5.2*haze),terrain_datum,.76 if winter else .54))
	RenderingServer.global_shader_parameter_set("studio_wind",wind)
	if not kind.is_empty() and drops == null:
		_make_drops()
	if drops != null:
		drops.visible = not kind.is_empty()
		drop_material.set_shader_parameter("snow",kind == "snow")
		drop_material.set_shader_parameter("wind",wind)
		drop_material.set_shader_parameter("daylight",daylight)

func _make_drops() -> void:
	drops = MultiMeshInstance3D.new()
	drops.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var cloud := MultiMesh.new()
	cloud.transform_format = MultiMesh.TRANSFORM_3D
	cloud.use_custom_data = true
	var flake := QuadMesh.new()
	flake.size = Vector2.ONE
	cloud.mesh = flake
	cloud.custom_aabb = AABB(Vector3(-3000,-500,-3000),Vector3(6000,1300,6000))
	cloud.instance_count = 2050
	var rng := RandomNumberGenerator.new()
	rng.seed = 190405
	for i in cloud.instance_count:
		cloud.set_instance_transform(i,Transform3D.IDENTITY)
		cloud.set_instance_custom_data(i,Color(rng.randf(),rng.randf(),rng.randf(),rng.randf()))
	drop_material = ShaderMaterial.new()
	drop_material.shader = DropShader
	_set_cover()
	drops.material_override = drop_material
	drops.multimesh = cloud
	add_child(drops)

func follow(eye: Vector3) -> void:
	if drops != null and drops.visible:
		drop_material.set_shader_parameter("centre",eye.snapped(Vector3(16,13,16)))
