extends Node3D

const SiteMotion = preload("res://site_motion.gd")
const DISTANT_BUS := &"Site ambience distant"
const OCCLUDED_BUS := &"Site ambience interior"
const MASTER_LEVEL := .76
const PRESENTATION_INTERVALS := {
	"crowd":[7.0,18.0], "district":[12.0,28.0], "daycare":[16.0,35.0], "line":[10.0,23.0],
	"ride":[2.0,6.0], "chain":[4.0,12.0], "wake":[2.6,6.4]
}
const LOCAL_FOLEY := {
	"table":{"gain":.29,"near":1.0,"far":7.0,"zone":"interior","category":"people","interval":[5.3,13.4]},
	"skate":{"gain":.36,"near":2.0,"far":25.0,"zone":"outdoor","category":"people","interval":[2.2,6.9]}
}

var enabled := true
var listener := AudioListener3D.new()
var layout: Dictionary = {}
var shores: Dictionary = {}
var voices: Dictionary = {}
var calls: Dictionary = {}
var samples: Dictionary = {}
var profiles: Dictionary = {}
var variants: Dictionary = {}
var assets_path := ""
var clock := 0.0
var next_update := 0.0
var step_distance := 0.0
var last_step := -INF
var last_move := -INF
var foot: AudioStreamPlayer

func _ready() -> void:
	add_child(listener)
	listener.make_current()
	assets_path = OS.get_executable_path().get_base_dir().path_join("generator/assets/sounds")
	if not DirAccess.dir_exists_absolute(assets_path):
		assets_path = ProjectSettings.globalize_path("res://").path_join("../../assets/sounds").simplify_path()
	var profile_file := preload("res://presentation_graphics.gd").asset_file("assets/rationale/presentation-audio.json")
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(profile_file))
	if parsed is Dictionary:
		profiles = parsed
	foot = AudioStreamPlayer.new()
	foot.max_polyphony = 2
	add_child(foot)
	_create_filter(DISTANT_BUS,2500.0)
	_create_filter(OCCLUDED_BUS,1250.0)

func _create_filter(bus: StringName, hz: float) -> void:
	if AudioServer.get_bus_index(bus)>=0:
		return
	var at := AudioServer.bus_count
	AudioServer.add_bus()
	AudioServer.set_bus_name(at,bus)
	var effect := AudioEffectLowPassFilter.new()
	effect.cutoff_hz = hz
	AudioServer.add_bus_effect(at,effect)

func silence() -> void:
	for id in voices.keys():
		_remove(id)
	calls.clear()
	variants.clear()
	foot.stop()
	step_distance = 0.0

func _remove(id: String) -> void:
	var player: AudioStreamPlayer3D = voices[id].player
	player.stop()
	player.queue_free()
	voices.erase(id)

func _stream(kind: String, looping: bool, voice_id := "") -> AudioStreamMP3:
	var asset: String = layout.get("samples",{}).get(kind,kind)
	if LOCAL_FOLEY.has(kind):
		var previous := int(variants.get(voice_id,-1))
		var choice := randi_range(0,2) if previous < 0 else (previous+randi_range(1,2))%3
		variants[voice_id] = choice
		asset = "%s-%d" % [kind,choice+1]
	var key := asset+str(looping)
	if not samples.has(key):
		var path := assets_path.path_join(asset+".mp3")
		var stream := AudioStreamMP3.new()
		if FileAccess.file_exists(path):
			stream.data = FileAccess.get_file_as_bytes(path)
			stream.loop = looping
		samples[key] = stream if not stream.data.is_empty() else null
	return samples[key]

func _bind(next: Dictionary) -> void:
	if is_same(layout,next):
		return
	silence()
	layout = next
	shores.clear()
	for kind in ["river","canal"]:
		var lines: Array = []
		for line: Array in layout.get(kind,[]):
			lines.append([SiteMotion.point(line[0]),SiteMotion.point(line[1])])
		shores[kind] = lines

func _nearest(kind: String, eye: Vector3) -> Vector3:
	var nearest := Vector3.INF
	var distance := INF
	for line: Array in shores.get(kind,[]):
		var a: Vector3 = line[0]
		var b: Vector3 = line[1]
		var delta := b-a
		var t := clampf((eye-a).dot(delta)/maxf(.00001,delta.length_squared()),0.0,1.0)
		var p := a+delta*t
		var d := eye.distance_squared_to(p)
		if d<distance:
			nearest = p
			distance = d
	return nearest

static func daycare_sample(route: Dictionary, time: float, person: int) -> Dictionary:
	var margin := float(route.gap)*(int(route.count)-1)
	var length := float(route.length)
	var speed := float(route.speed)
	var travel_time := (length-margin)/speed
	var t := fposmod(time+float(route.phase),2.0*(travel_time+7.0))
	var returning := t>=travel_time+7.0
	var leg := t-travel_time-7.0 if returning else t
	var run := minf(leg,travel_time)*speed
	var distance := (length-run if returning else margin+run)-person*float(route.gap)
	var lengths: Array = route.lengths
	var at := 1
	while at<lengths.size()-1 and lengths[at]<distance:
		at += 1
	var a := SiteMotion.point(route.points[at-1])
	var b := SiteMotion.point(route.points[at])
	var point := a.lerp(b,(distance-float(lengths[at-1]))/(float(lengths[at])-float(lengths[at-1])))
	var turn := smoothstep(travel_time+5.4,travel_time+7.0,leg)
	return {"point":point,"heading":atan2(b.z-a.z,b.x-a.x)+PI*(float(returning)+turn),
		"walking":leg<travel_time,"travel":run+person*.21}

func _add(sources: Array, id: String, kind: String, p: Vector3, level := 1.0) -> void:
	if p.is_finite():
		sources.append({"id":id,"kind":kind,"position":p,"level":level})

func update(delta: float, view: Transform3D, scene: Dictionary, motion, population, swing, environment: Dictionary) -> void:
	clock += delta
	if not enabled or scene.is_empty():
		if not voices.is_empty():
			silence()
		return
	listener.global_transform = view
	if clock<next_update:
		return
	next_update = clock+.095
	_bind(scene.get("soundscape",{}))
	if layout.is_empty():
		return
	var eye := view.origin
	var origin := SiteMotion.point(layout.origin)
	var roof := float(layout.roof)
	var inside := (Vector2(eye.x-origin.x,eye.z-origin.z).length()<float(layout.radius)
		and eye.y>=origin.y-1.5 and eye.y<=roof+.5)
	var winter: bool = scene.get("winter",false)
	var blend := float(environment.get("season_mix",-1.0))
	var winter_mix := blend if blend>=0.0 else float(winter)
	var sources: Array = []
	for source: Dictionary in layout.sources:
		var p := SiteMotion.point(source.point)
		var binding: String = source.get("binding","")
		var level := float(source.get("level",1.0))
		if not binding.is_empty():
			p = motion.transform_for(binding)*p
			var track: Dictionary = motion.tracks.get(binding,{})
			var period := float(track.get("duration",0))
			if period>0.0 and binding.begins_with("coaster") and fposmod(motion.clock,period)<6.5:
				level = 0.0
		elif source.get("swing",false) and not swing.data.is_empty():
			var pose: Vector4 = swing.pose()
			p = swing.pivot+Vector3.UP*pose.x
			if environment.get("riding",false):
				p = swing.eye() if swing.seat>=0 else eye+view.basis.z*2.0
			level = .52 if swing.docked() else 1.0
		sources.append({"id":source.id,"kind":source.kind,"position":p,"level":level,"zone":source.get("zone","")})
	for kind in ["river","canal"]:
		_add(sources,kind,kind,_nearest(kind,eye))
	_add(sources,"wind","wind",eye,clampf((eye.y-origin.y-7.0)/61.0,.10,.9))
	if environment.get("weather","")=="precipitation" and not winter:
		_add(sources,"rain","rain",eye,.18 if inside else 1.0)
	if environment.get("people",false):
		for i in layout.daycare.size():
			var member := daycare_sample(layout.daycare[i],population.time,2)
			_add(sources,"daycare-line/"+str(i),"line",member.point+Vector3.UP*.86,1.0 if member.walking else .50)
		var activities = population.public_activities
		if environment.get("slide") == "dr08" and not activities.lobby.is_empty() and is_instance_valid(activities.lobby_props):
			_add(sources,"shared-lobby-game","table",activities.lobby_props.global_position)
		if winter_mix > .05 and environment.get("slide") == "drParcel4" and not activities.comparison_courts.is_empty():
			var court = activities.court_play
			if is_instance_valid(court.root) and court.root.visible:
				_add(sources,"practice-ice-blades","skate",court.court.origin,winter_mix)
	if environment.get("wildlife",false):
		for i in population.actors.size():
			var actor: Dictionary = population.actors[i]
			var kind := "bird" if actor.kind in ["magpie","goose","bird"] else str(actor.kind)
			if kind in ["bird","squirrel","dog"]:
				_add(sources,"animal/%s/%d" % [kind,i],kind,actor.get("audio_position",Vector3.INF))
	for source: Dictionary in layout.get("boats",[]):
		var public_launch: bool = source.get("publicLaunch",false)
		var response_clip: Dictionary = motion.tracks.get(source.binding,{}).get("response",{})
		var response_clock := float(environment.get("response_time",-1.0))
		var responding := not response_clip.is_empty() and response_clock > 4.2 and response_clock < float(response_clip.duration)
		if (public_launch and environment.get("people",false) and winter_mix<1.0
				or motion.departures.has(source.binding)
				or responding):
			var p: Vector3 = motion.transform_for(source.binding)*SiteMotion.point(source.point)
			_add(sources,"wake/"+source.binding,"wake",p,.37*(1.0-winter_mix) if public_launch else .75)
	var selection: Array = []
	var mix: Dictionary = profiles.get(str(environment.get("slide","")),{}).get("mix",{})
	for source: Dictionary in sources:
		var levels := _levels(source,eye,inside,winter,environment,mix)
		if not levels.is_empty():
			selection.append(levels)
	selection.sort_custom(func(a: Dictionary,b: Dictionary): return a.gain>b.gain)
	var counts := {}
	var total := 0
	var wildlife_count := voices.values().filter(func(voice: Dictionary): return not voice.loop).size()
	for entry: Dictionary in selection:
		var kind: String = entry.kind
		if entry.interval is Array:
			if not calls.has(entry.id):
				calls[entry.id] = clock+randf_range(.15,2.7) if kind in ["ride","wake","table"] else clock+randf_range(1.0,7.0)
			elif voices.has(entry.id):
				_voice(entry,false)
			elif clock>=float(calls[entry.id]) and wildlife_count<3:
				_voice(entry,false)
				wildlife_count += 1
				calls[entry.id] = clock+randf_range(entry.interval[0],entry.interval[1])
			continue
		counts[kind] = int(counts.get(kind,0))+1
		if int(counts[kind])>(3 if kind in ["fountain","district"] else 2):
			continue
		if kind not in ["wind","rain"]:
			total += 1
			if total>12:
				continue
		_voice(entry,true)
	for id: String in voices.keys():
		var record: Dictionary = voices[id]
		var player: AudioStreamPlayer3D = record.player
		var age := clock-float(record.seen)
		if (record.loop and age>1.1) or (not record.loop and not player.playing):
			_remove(id)
			continue
		var target := 0.00005 if age>.22 else float(record.gain)
		if record.loop:
			var seed := float(id.hash()%1021)
			target *= .87+.08*sin(clock*.37+seed)+.045*sin(clock*.73-seed)
		var current := db_to_linear(player.volume_db)
		player.volume_db = linear_to_db(lerpf(current,target,.48))

func _levels(source: Dictionary, eye: Vector3, inside: bool, winter: bool, environment: Dictionary, mix: Dictionary) -> Dictionary:
	var cue: Dictionary = LOCAL_FOLEY.get(source.kind,layout.settings.get(source.kind,{}))
	if cue.is_empty():
		return {}
	var category: String = cue.get("category","")
	var blend := float(environment.get("season_mix",-1.0))
	var winter_mix := blend if blend>=0.0 else float(winter)
	if (not category.is_empty() and not environment.get(category,false)) or (source.kind=="spray" and winter_mix>=1.0):
		return {}
	var p: Vector3 = source.position
	var distance := eye.distance_to(p)
	var reach: float = cue.far
	if distance>=reach:
		return {}
	var zone: String = source.get("zone","")
	if zone.is_empty():
		zone = cue.get("zone","")
	var through := not zone.is_empty() and inside!=(zone=="interior")
	var floor_gap: bool = zone=="interior" and inside and absf(eye.y-p.y)>5.0
	var t := clampf((distance-float(cue.near))/(reach-float(cue.near)),0.0,1.0)
	var seasonal := (pow(1.0-winter_mix,1.3) if source.kind=="spray"
		else lerpf(1.0,float({"river":.69,"canal":.22,"district":.72,"bird":.49}.get(source.kind,1.0)),winter_mix))
	var gain := float(cue.gain)*pow(1.0-t,2.4)*seasonal*(.28 if through else .57 if floor_gap else 1.0)*float(source.level)
	gain *= float(mix.get(source.kind,1.0))
	if gain<=.003:
		return {}
	var diffuse: bool = cue.get("diffuse",false) or source.kind=="district" and t>.28
	var bus := OCCLUDED_BUS if through else DISTANT_BUS if floor_gap or t>.43 or diffuse and source.kind=="district" else &"Master"
	var interval: Variant = cue.get("interval")
	if interval == null and not mix.is_empty():
		interval = PRESENTATION_INTERVALS.get(source.kind)
	return {"id":source.id,"kind":source.kind,"position":eye if diffuse else p,
		"gain":gain*MASTER_LEVEL,"interval":interval,"bus":bus,"diffuse":diffuse}

func _voice(entry: Dictionary, looping: bool) -> void:
	var id: String = entry.id
	if not voices.has(id):
		var stream := _stream(entry.kind,looping,id)
		if stream==null:
			return
		var player := AudioStreamPlayer3D.new()
		player.attenuation_model = AudioStreamPlayer3D.ATTENUATION_DISABLED
		player.doppler_tracking = AudioStreamPlayer3D.DOPPLER_TRACKING_DISABLED
		player.panning_strength = 0.0 if entry.diffuse else 1.0
		player.volume_db = -72.0 if looping else linear_to_db(entry.gain)
		player.pitch_scale = randf_range(.96,1.04) if looping else randf_range(.89,1.10)
		player.stream = stream
		add_child(player)
		player.global_position = entry.position
		player.play(randf()*stream.get_length() if looping else 0.0)
		voices[id] = {"player":player,"loop":looping}
	var record: Dictionary = voices[id]
	record.player.global_position = entry.position
	record.player.panning_strength = 0.0 if entry.diffuse else 1.0
	record.player.bus = entry.bus
	record.seen = clock
	record.gain = entry.gain

func step(before: Vector3, after: Vector3, grounded: bool, winter: bool, floor_material: Callable) -> void:
	if not enabled or layout.is_empty():
		return
	var distance := before.distance_to(after)
	if not grounded or distance>.9 or clock-last_move>1.1:
		step_distance = 0.0
	if not grounded or distance<=.0001 or distance>.9:
		return
	last_move = clock
	step_distance += distance
	if step_distance<.67 or clock-last_step<.14:
		return
	step_distance = fmod(step_distance,.67)
	last_step = clock
	var origin := SiteMotion.point(layout.origin)
	var radius := float(layout.radius)
	var radial := Vector2(after.x-origin.x,after.z-origin.z).length()
	var asset: String = floor_material.call()
	if asset.is_empty():
		asset = ("step-wood" if radial<radius*.81
			else "step-snow" if winter and radial>radius+18.0 else "step-stone")
	var stream := _stream(asset,false)
	if stream==null:
		return
	if foot.stream!=stream:
		foot.stream = stream
	foot.pitch_scale = randf_range(.91,1.1)
	foot.volume_db = linear_to_db(randf_range(.20,.27))
	foot.play()
