extends SceneTree

# Run with godot --headless --path desktop/viewer --script ../../tests/studio_update_restart.gd.
class RestartProbe extends "res://studio.gd":
	var staged := ""
	var launch_error := false
	var session_error := OK
	var checks := 0
	var attempts: Array[String] = []

	func _restore_project_session() -> void:
		pass

	func _staged_update() -> String:
		return staged

	func _check_updates() -> void:
		checks += 1

	func _remember_project_session() -> Error:
		return session_error

	func _launch_update(path: String, _args: PackedStringArray) -> bool:
		if path.is_empty():
			return false
		attempts.append(path)
		restarting_update = not launch_error
		return restarting_update

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var studio := RestartProbe.new()
	root.add_child(studio)
	studio.staged = "/staged/Poly Nation Studio.exe"
	studio.checks = 0
	var button: Button = studio.ui.update_button
	var message: Label = studio.ui.update_status
	studio.editor_process = 123
	button.pressed.emit()
	if not _check(studio.attempts.is_empty() and message.text.contains("open project edits"),"The editor blocks restart with feedback."):
		return
	studio.editor_process = -1
	studio.working = true
	button.pressed.emit()
	if not _check(studio.attempts.is_empty() and message.text.contains("build or capture"),"A build blocks restart with feedback."):
		return
	studio.working = false
	studio.session_error = ERR_CANT_CREATE
	button.pressed.emit()
	if not _check(studio.attempts.is_empty() and message.text.contains("save this session"),"An unsaved session blocks restart."):
		return
	studio.session_error = OK
	studio.launch_error = true
	button.pressed.emit()
	if not _check(studio.attempts == [studio.staged] and not button.disabled and message.text.contains("could not start"),"A failed launch leaves the restart button available."):
		return
	studio.launch_error = false
	button.pressed.emit()
	button.pressed.emit()
	if not _check(studio.attempts == [studio.staged,studio.staged] and button.disabled and studio.restarting_update,"Restart launches the staged build once."):
		return
	studio.restarting_update = false
	studio.staged = ""
	button.pressed.emit()
	if not _check(studio.checks == 1,"Clicking without a staged build checks for updates."):
		return
	print("Studio update restart passed.")
	quit()

func _check(condition: bool, message: String) -> bool:
	if not condition:
		printerr(message)
		quit(1)
	return condition
