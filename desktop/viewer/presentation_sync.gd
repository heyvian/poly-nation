extends Node

signal received(settings: Dictionary)
signal status_changed(message: String)

const URL := "https://raw.githubusercontent.com/heyvian/poly-nation/main/assets/rationale/presentation-views.json"
const ENDPOINT := "repos/heyvian/poly-nation/contents/assets/rationale/presentation-views.json"
const CACHE := "user://published-presentation.json"
const DRAFT := "user://presentation-draft.json"

var current := {}
var queued := {}
var request := HTTPRequest.new()
var job: Thread
var submitted := {}
var revision := 0
var fetching := 0


func _ready() -> void:
	add_child(request)
	request.timeout = 12.0
	request.body_size_limit = 512 * 1024
	request.request_completed.connect(_downloaded)
	current = parse(FileAccess.get_file_as_string(CACHE))
	if current.is_empty():
		var file := preload("res://presentation_graphics.gd").asset_file("assets/rationale/presentation-views.json")
		current = parse(FileAccess.get_file_as_string(file))
	var refresh_timer := Timer.new()
	refresh_timer.wait_time = 30
	refresh_timer.autostart = true
	add_child(refresh_timer)
	refresh_timer.timeout.connect(refresh)
	set_process(false)
	refresh()
	if not _draft().is_empty():
		status_changed.emit("Saved locally. A presentation draft is waiting to sync.")


static func parse(raw: String) -> Dictionary:
	if raw.is_empty():
		return {}
	var value: Variant = JSON.parse_string(raw)
	if (value is Dictionary and value.get("schemaVersion") == 1
			and value.get("slides") is Dictionary and value.get("order") is Array
			and not value.slides.is_empty()):
		return value
	return {}


static func merge(base: Dictionary, patch: Dictionary) -> Dictionary:
	var settings := base.duplicate(true)
	var slides: Dictionary = settings.get("slides",{})
	for id in patch.get("slides",{}):
		var slide: Dictionary = slides.get(id,{})
		slide.merge(patch.slides[id],true)
		slides[id] = slide
	if not slides.is_empty():
		settings.slides = slides
	for key in ["seasonSplit","closingDepthOfField"]:
		if patch.has(key):
			settings[key] = patch[key]
	return settings


func refresh() -> void:
	if job != null or request.get_http_client_status() != HTTPClient.STATUS_DISCONNECTED:
		return
	fetching = revision
	request.request(URL+"?v="+str(Time.get_unix_time_from_system()))


func _downloaded(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if result != HTTPRequest.RESULT_SUCCESS or code != 200 or fetching != revision or job != null:
		return
	_accept(parse(body.get_string_from_utf8()))


func _accept(settings: Dictionary) -> void:
	if settings.is_empty() or settings == current:
		return
	current = settings
	_write(CACHE,JSON.stringify(settings,"\t"))
	received.emit(settings)


func save(patch: Dictionary) -> void:
	revision += 1
	var draft := merge(_draft(),patch)
	if not _write(DRAFT,JSON.stringify(draft,"\t")):
		status_changed.emit("Studio couldn’t save the presentation draft.")
		return
	queued = draft
	if job == null:
		_publish()


func retry() -> void:
	if job != null:
		return
	var draft := _draft()
	if draft.is_empty():
		refresh()
		return
	save(draft)


func _draft() -> Dictionary:
	if not FileAccess.file_exists(DRAFT):
		return {}
	var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(DRAFT))
	return saved if saved is Dictionary else {}


func _exit_tree() -> void:
	if job != null:
		job.wait_to_finish()


func _publish() -> void:
	submitted = queued
	queued = {}
	var options := [OS.get_environment("ProgramFiles"),OS.get_environment("LOCALAPPDATA")]
	var gh := "gh"
	if OS.get_name() == "Windows":
		for parent: String in options:
			if parent.is_empty():
				continue
			var file := parent.path_join("GitHub CLI/gh.exe")
			if FileAccess.file_exists(file):
				gh = file
				break
	job = Thread.new()
	var payload := ProjectSettings.globalize_path("user://publish-presentation-%d.json" % OS.get_process_id())
	if job.start(_commit.bind(gh,payload,submitted)) != OK:
		job = null
		status_changed.emit("Saved locally. Studio couldn’t start GitHub sync.")
		return
	status_changed.emit("Saving presentation to GitHub…")
	set_process(true)


func _process(_delta: float) -> void:
	if job.is_alive():
		return
	var saved: Dictionary = job.wait_to_finish()
	job = null
	if saved.has("settings"):
		if queued.is_empty():
			_accept(saved.settings)
			if _draft() == submitted:
				DirAccess.remove_absolute(DRAFT)
			status_changed.emit("Presentation saved to GitHub")
	else:
		status_changed.emit(saved.error)
	if not queued.is_empty():
		_publish()
	else:
		set_process(false)


static func _write(path: String, contents: String) -> bool:
	var pending := path+".%d.pending" % OS.get_process_id()
	var file := FileAccess.open(pending,FileAccess.WRITE)
	if file == null:
		return false
	file.store_string(contents)
	var status := file.get_error()
	file.close()
	if status == OK:
		status = DirAccess.rename_absolute(pending,path)
	if status != OK:
		DirAccess.remove_absolute(pending)
	return status == OK


static func _commit(gh: String, payload: String, patch: Dictionary) -> Dictionary:
	for _attempt in 3:
		var output := []
		var status := OS.execute(gh,["api","--hostname","github.com",ENDPOINT+"?ref=main"],output,true)
		if status < 0:
			return {"error":"Saved locally. Install GitHub CLI and sign in to sync."}
		if status != 0:
			return {"error":"Saved locally. Check GitHub CLI sign-in and repository access, then retry."}
		var response: Variant = JSON.parse_string(str(output[0])) if not output.is_empty() else null
		if (not response is Dictionary or not response.get("sha") is String
				or not response.get("content") is String):
			break
		var settings := parse(Marshalls.base64_to_raw(str(response.get("content","")).replace("\n","")).get_string_from_utf8())
		if settings.is_empty():
			break
		var updated := merge(settings,patch)
		if updated == settings:
			return {"settings":settings}
		var body := JSON.stringify(updated,"\t")+"\n"
		var message := {"branch":"main","message":"Save Studio presentation settings","sha":response.sha,
			"content":Marshalls.raw_to_base64(body.to_utf8_buffer())}
		if not _write(payload,JSON.stringify(message)):
			break
		output.clear()
		status = OS.execute(gh,["api","--hostname","github.com","--method","PUT",ENDPOINT,"--input",payload],output,true)
		DirAccess.remove_absolute(payload)
		if status == 0:
			return {"settings":updated}
		var error := " ".join(output)
		if not "(HTTP 409)" in error and not "(HTTP 422)" in error:
			break
	return {"error":"Saved locally. GitHub didn’t accept the update. Use Retry sync to publish it."}
