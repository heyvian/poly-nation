extends SceneTree

# Run with godot --headless --path desktop/viewer --script ../../tests/studio_scene_cache.gd.
class CacheProbe extends "res://studio.gd":
	var bake_count := 0
	var failed_cache_was_invalidated := false

	func _restore_project_session() -> void:
		pass

	func _bake_scene(_source: String, target: String) -> void:
		bake_count += 1
		failed_cache_was_invalidated = not FileAccess.file_exists(target.path_join("ready"))
		_fail("Test generator unavailable.")

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var studio := CacheProbe.new()
	root.add_child(studio)
	var project := ProjectSettings.globalize_path("user://cache-probe-%d.json" % OS.get_process_id())
	var file := FileAccess.open(project,FileAccess.WRITE)
	file.store_string(JSON.stringify({"state":{},"probe":OS.get_process_id()}))
	file.close()
	var digest := FileAccess.get_sha256(project)
	var path := ProjectSettings.globalize_path("user://scenes/"+studio.SCENE_CACHE_EPOCH+"-"+digest)
	DirAccess.make_dir_recursive_absolute(path)
	var files := {"ready":"1", "scene.json":'{"version":1}', "project.json":"{}"}
	for entry in files:
		file = FileAccess.open(path.path_join(entry),FileAccess.WRITE)
		file.store_string(files[entry])
		file.close()
	studio._open_project(project)
	while studio.working:
		await process_frame
	var success := studio.bake_count == 1 and studio.failed_cache_was_invalidated
	for entry in DirAccess.get_files_at(path):
		DirAccess.remove_absolute(path.path_join(entry))
	DirAccess.remove_absolute(path)
	DirAccess.remove_absolute(project)
	if not success:
		printerr("Studio reused an invalid cache or attempted multiple rebuilds.")
		quit(1)
		return
	print("Studio invalid scene cache rebuilt once.")
	studio.authored = {"site":{"sunDate":"2026-07-21","sunTime":720}}
	studio.scene_meta = {"winter":false}
	studio._quality(0)
	studio._daylight_changed("2026-07-21",780)
	studio.authored.clear()
	if not is_equal_approx(studio.sun.directional_shadow_max_distance,125.0):
		printerr("Updating daylight overrode the low render setting’s shadow distance.")
		quit(1)
		return
	print("Studio daylight kept the low render setting’s shadow distance.")
	quit()
