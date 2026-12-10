extends RefCounted

const Surface = preload("res://surface.gdshader")
const Glazing = preload("res://glazing.gdshader")
const SiteLightPools = preload("res://site_light_pools.gdshader")
const Maps = preload("res://finish-maps.png")
const WaterCurrent = preload("res://water-current.png")
const RiverRegistration = preload("res://river_registration.gd")
const WaterSpray = preload("res://water_spray.gdshader")
const CoolingMist = preload("res://cooling_mist.gdshader")

# Use real scale and a different reflection response for each architectural finish.
# Profiles 0–12 also accept scene caches baked before the detailed finishes existed.
const PROFILES := [
	Vector4(1, 0, 0.88, 0),          # mural paint and neutral details
	Vector4(2.15, 0.023, 0.89, 0),   # grass and mixed ground cover
	Vector4(2.65, 0.007, 0.85, 0),   # paving
	Vector4(2.55, 0.006, 0.81, 0),   # architectural concrete
	Vector4(1.18, 0.004, 0.62, 0),   # timber
	Vector4(1.4, 0.002, 0.44, 0.26), # coated steel
	Vector4(1.75, 0.006, 0.83, 0),   # roof membrane and granules
	Vector4(2.10, 0.028, 0.85, 0),   # soft snow over the existing drifts
	Vector4(3.45, 0.029, 0.12, 0),   # canal and river surface
	Vector4(0.95, 0.013, 0.84, 0),   # foliage
	Vector4(1, 0, 0.23, 0),          # opaque glazing details
	Vector4(1.65, 0.009, 0.81, 0),   # brick, terracotta and stone
	Vector4(1.36, 0.003, 0.48, 0.36), # sheet metal
	Vector4(1.04, 0.001, 0.30, 0.8), # brushed and bare metal
	Vector4(1.9, 0.006, 0.79, 0.10), # weathering steel
	Vector4(1.57, 0.008, 0.80, 0),   # weathered and charred timber
	Vector4(1.31, 0.009, 0.87, 0),   # mineral stucco
	Vector4(0.84, 0.009, 0.87, 0),   # cork and fibre composite
	Vector4(0.43, 0.001, 0.93, 0),   # woven shades and fabrics
	Vector4(1.56, 0.002, 0.53, 0),   # finished deck and flooring
	Vector4(2.0, 0.017, 0.93, 0),    # dry soil and gravel
	Vector4(1.06, 0.001, 0.23, 0.06),# solar glass with a low-reflectance coating
	Vector4(2.56, 0.016, 0.48, 0),   # static ice
	Vector4(1.48, 0.008, 0.61, 0.23),# ribbed siding
	Vector4(1.32, 0.001, 0.32, 0.05),# enamel and painted vehicle shells
	Vector4(1, 0.002, 0.33, 0),      # ceramic
	Vector4(1, 0, 0.52, 0),          # sheltered luminaire lens
	Vector4(1.56, 0.001, 0.49, 0),   # multiwall polycarbonate skin
	Vector4(1, 0, 0.68, 0),          # dim carnival marker under an opaque hood
	Vector4(5.8, 0.046, 0.11, 0),     # faster Bow River current
	Vector4(1, 0, 0.38, 0),          # screened private module window
	Vector4(1, 0, 0.57, 0),          # recessed module luminaire
	Vector4.ZERO,                    # separate additive receiver for site light pools
	Vector4(1, 0, 0.62, 0),          # recessed moving-carriage lens
	Vector4(1, 0, 0.92, 0),          # warm paper lantern
	Vector4.ZERO,                    # spray mesh
	Vector4.ZERO,                    # interior light pool
	Vector4.ZERO,                    # mist mesh
	Vector4(1.55, .005, .80, 0),     # formwork, mortar and pinholes on fitted concrete
	Vector4(1.80, .009, .86, 0),     # rammed-earth lifts and aggregate
	Vector4(2.40, .004, .56, 0),     # dowel-laminated boards and fine grain
	Vector4(1.12, .012, .84, 0),     # brick faces and mortar
	Vector4(1.70, .004, .55, 0),     # fitted timber decking and trim
	Vector4(.23, .001, .58, 0),      # lightly textured frosted blocks
	Vector4.ZERO,                    # clear atrium pool surface
	Vector4(.48, .0008, .94, 0),     # matte grit on climbing walls
	Vector4(.85, .0012, .72, 0),     # fine grain on fitted joinery and laminated timber
]

var _materials: Dictionary = {}
var _lens: ShaderMaterial
var _ride_lens: ShaderMaterial
var _carriage_lens: ShaderMaterial
var _lamp_output := 0.08
var _ride_output := 0.0
var _water_surfaces: Array[ShaderMaterial] = []
var _water_spray: ShaderMaterial
var _cooling_mist: ShaderMaterial
var _water_frame := RiverRegistration.ground_to_page([])
var _water_level := -9999.0
var site_light_pool: ShaderMaterial
var interior_light_pool: ShaderMaterial

func has_profiles() -> bool:
	return not _materials.is_empty()

func for_surface(original: Material, detail: Array) -> Material:
	if original == null:
		return null
	var tags := original.resource_name.split("_")
	if tags.size() != 3 or tags[0] != "Family":
		return original
	var authored := int(detail[0]) if not detail.is_empty() else int(tags[1])
	if authored == 35:
		if _water_spray == null:
			_water_spray = ShaderMaterial.new()
			_water_spray.shader = WaterSpray
		return _water_spray
	if authored == 37:
		if _cooling_mist == null:
			_cooling_mist = ShaderMaterial.new()
			_cooling_mist.shader = CoolingMist
		return _cooling_mist
	if authored == 32:
		if site_light_pool == null:
			site_light_pool = ShaderMaterial.new()
			site_light_pool.shader = SiteLightPools
		return site_light_pool
	if authored == 36:
		if interior_light_pool == null:
			interior_light_pool = ShaderMaterial.new()
			interior_light_pool.shader = SiteLightPools
			interior_light_pool.set_shader_parameter("interior",true)
		return interior_light_pool
	var profile := clampi(authored, 0, PROFILES.size()-1)
	var sheen := float(detail[1]) if detail.size() > 1 else 0.0
	var cross_grain := detail.size() > 2 and bool(detail[2])
	var mapped := detail.size() > 3 and bool(detail[3])
	var glass := tags[2] == "true"
	# Translucent artwork, canopy fabrics, and water-edge decals keep their authored alpha.
	if glass and profile not in [10,27,30,31,43,44]:
		return original
	var key := "%d/%s/%.2f/%s/%s" % [profile, glass, sheen, cross_grain, mapped]
	if not _materials.has(key):
		var mat := ShaderMaterial.new()
		if glass:
			mat.shader = Glazing
			mat.set_shader_parameter("frosted", .62 if profile == 43 else 1.0 if profile in [27,30] else 0.0)
			mat.set_shader_parameter("private_window", profile == 30)
			mat.set_shader_parameter("luminaire", profile == 31)
			mat.set_shader_parameter("filter_water",profile == 44)
		else:
			mat.shader = Surface
			mat.set_shader_parameter("finish_maps", Maps)
			mat.set_shader_parameter("family", profile)
			mat.set_shader_parameter("finish", PROFILES[profile])
			mat.set_shader_parameter("sheen", sheen)
			mat.set_shader_parameter("horizontal_grain", cross_grain)
			mat.set_shader_parameter("mapped_finish",mapped)
			if profile in [8,29]:
				mat.set_shader_parameter("water_current",WaterCurrent)
				mat.set_shader_parameter("water_frame",_water_frame)
				mat.set_shader_parameter("water_level",_water_level)
				_water_surfaces.append(mat)
		if profile == 26:
			_lens = mat
			_lens.set_shader_parameter("lamp_output", _lamp_output)
		elif profile == 28:
			_ride_lens = mat
			_ride_lens.set_shader_parameter("lamp_output", _ride_output)
		elif profile == 33:
			_carriage_lens = mat
			_carriage_lens.set_shader_parameter("lamp_output", _ride_output*3.0)
		_materials[key] = mat
	return _materials[key]

func set_water_registration(landmarks: Variant, water_level: float) -> void:
	_water_frame = RiverRegistration.ground_to_page(landmarks)
	_water_level = water_level
	for material in _water_surfaces:
		material.set_shader_parameter("water_frame",_water_frame)
		material.set_shader_parameter("water_level",_water_level)

func daylight(twilight: float) -> void:
	_lamp_output = lerpf(1.9, 0.12, twilight)
	_ride_output = 0.56*pow(1.0-twilight,1.4)
	if _lens:
		_lens.set_shader_parameter("lamp_output", _lamp_output)
	if _ride_lens:
		_ride_lens.set_shader_parameter("lamp_output", _ride_output)
	if _carriage_lens:
		_carriage_lens.set_shader_parameter("lamp_output", _ride_output*3.0)
	if site_light_pool:
		site_light_pool.set_shader_parameter("night_strength", smoothstep(0.06, 0.94, 1.0-twilight))
