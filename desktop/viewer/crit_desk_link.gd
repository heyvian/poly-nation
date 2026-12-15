extends Node
## Loopback presentation control and a live view of Studio's composed deck.

signal frame_requested

const PORT := 17609
const ORIGIN := "https://heyvian.github.io"
const HOST := "127.0.0.1:17609"
const API := "/crit-desk/v1/"
const MAX_REQUEST := 8192
const MAX_PAYLOAD := 256
const FRAME_INTERVAL := 33
const FRAME_REQUEST_TIMEOUT := 250
const STARTUP_TIMEOUT := 60000
const STREAM_TIMEOUT := 15000
const FRAME_SIZE := Vector2i(1920,1080)
const MAX_STAGE_SIZE := 16384
const KEYS := {"left":KEY_LEFT,"right":KEY_RIGHT,"space":KEY_RIGHT,"escape":KEY_ESCAPE}
const BUTTONS := [MOUSE_BUTTON_LEFT,MOUSE_BUTTON_MIDDLE,MOUSE_BUTTON_RIGHT]

var server := TCPServer.new()
var clients: Array[Dictionary] = []
var open_presentation: Callable
var close_presentation: Callable
var output := SubViewport.new()
var session := ""
var status := ""
var streaming := false
var identifier := RegEx.new()
var last_activity := 0
var last_frame_request := -FRAME_REQUEST_TIMEOUT
var last_capture := -FRAME_INTERVAL
var capture_revision := 0
var frame_pending := false
var encoder := Thread.new()
var encoding_revision := 0
var frame_sent := false
var frame := PackedByteArray()
var pointer_buttons := 0
var pointer_position := Vector2.ZERO

func _ready() -> void:
	identifier.compile("^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\\z")
	output.disable_3d = true
	output.world_2d = World2D.new()
	output.gui_embed_subwindows = true
	output.size_2d_override_stretch = true
	output.render_target_update_mode = SubViewport.UPDATE_DISABLED
	add_child(output)
	set_process(false)

func _exit_tree() -> void:
	if encoder.is_started():
		encoder.wait_to_finish()

func enable(enabled: bool) -> Error:
	if enabled:
		var result := server.listen(PORT,"127.0.0.1")
		set_process(result == OK)
		return result
	server.stop()
	_detach()
	for client in clients:
		client.peer.disconnect_from_host()
	clients.clear()
	set_process(false)
	session = ""
	status = ""
	return OK

func is_streaming() -> bool:
	return streaming and status == "running"

func is_waiting() -> bool:
	return server.is_listening() and status != "running"

func complete() -> void:
	if status != "running":
		return
	status = "finished"
	_reset_stream()

func _detach() -> void:
	if status != "running":
		return
	status = "detached"
	_reset_stream()
	if close_presentation.is_valid():
		close_presentation.call()

func _reset_stream() -> void:
	streaming = false
	output.render_target_update_mode = SubViewport.UPDATE_DISABLED
	_discard_frame()
	last_frame_request = -FRAME_REQUEST_TIMEOUT
	frame_sent = false
	pointer_buttons = 0
	pointer_position = Vector2.ZERO

func _discard_frame() -> void:
	capture_revision += 1
	frame_pending = false
	frame = PackedByteArray()
	last_capture = -FRAME_INTERVAL

func _fit_output(requested: Vector2i) -> void:
	var scale := minf(1.0,minf(float(FRAME_SIZE.x)/requested.x,float(FRAME_SIZE.y)/requested.y))
	var size := Vector2i((Vector2(requested)*scale).round()).max(Vector2i(2,2))
	if size == output.size and output.size_2d_override != Vector2i.ZERO:
		return
	# Leave room for the deck controls in a small browser window.
	var min_width := 520.0 if size.x < size.y else 900.0
	var ui_scale := clampf(maxf(min_width/size.x,520.0/size.y),1.0,3.0)
	_discard_frame()
	output.size = size
	output.size_2d_override = Vector2i((Vector2(size)*ui_scale).round())

func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec()
	if encoder.is_started() and not encoder.is_alive():
		var encoded: PackedByteArray = encoder.wait_to_finish()
		if capture_revision == encoding_revision:
			frame_pending = false
			frame = encoded
	var timeout := STREAM_TIMEOUT if frame_sent else STARTUP_TIMEOUT
	if is_streaming() and now - last_activity > timeout:
		_detach()
	while server.is_connection_available() and clients.size() < 6:
		var peer := server.take_connection()
		if peer == null:
			break
		clients.append({"peer":peer,"request":"","response":PackedByteArray(),"deadline":now+1800})
	for index in range(clients.size()-1,-1,-1):
		var client := clients[index]
		if _serve(client,now):
			client.peer.disconnect_from_host()
			clients.remove_at(index)
	# Keep one frame ready for the browser and stop rendering when it stops polling.
	if is_streaming() and now - last_frame_request < FRAME_REQUEST_TIMEOUT \
			and now - last_capture >= FRAME_INTERVAL and not frame_pending \
			and not encoder.is_started() and frame.is_empty():
		var frame_step := (now - last_capture) / 1000.0 if last_capture >= 0 else get_process_delta_time()
		last_capture = now
		frame_pending = true
		_capture.call_deferred(capture_revision,frame_step)

func _serve(client: Dictionary, now: int) -> bool:
	var peer: StreamPeerTCP = client.peer
	peer.poll()
	if peer.get_status() != StreamPeerTCP.STATUS_CONNECTED or now > client.deadline:
		return true
	if client.response.is_empty():
		if _read(client):
			return true
		if client.response.is_empty():
			return false
	var sent := peer.put_partial_data(client.response)
	if sent[0] != OK or sent[1] == client.response.size():
		return true
	if sent[1] > 0:
		client.response = client.response.slice(sent[1])
	return false

func _read(client: Dictionary) -> bool:
	var peer: StreamPeerTCP = client.peer
	var size := peer.get_available_bytes()
	if size == 0:
		return false
	if client.request.length()+size > MAX_REQUEST:
		return true
	var chunk := peer.get_data(size)
	if chunk[0] != OK:
		return true
	client.request += chunk[1].get_string_from_ascii()
	var request: String = client.request
	var end := request.find("\r\n\r\n")
	if end < 0:
		return false
	var lines := request.left(end).split("\r\n")
	var fields := lines[0].split(" ",false)
	if fields.size() != 3:
		return true
	var headers := {}
	for line in lines.slice(1):
		var divider := line.find(":")
		if divider < 1:
			return true
		headers[line.left(divider).to_lower()] = line.substr(divider+1).strip_edges()
	if headers.get("host") != HOST or headers.get("origin") != ORIGIN:
		client.response = _text(403,"forbidden",false)
		return false
	var length: String = headers.get("content-length","0")
	if not length.is_valid_int() or int(length) < 0 or int(length) > MAX_PAYLOAD or headers.has("transfer-encoding"):
		client.response = _text(400,"invalid request")
		return false
	if request.length() >= end+4+int(length):
		client.response = _route(fields[0],fields[1],request.substr(end+4,int(length)))
	return false

func _route(method: String, path: String, body: String) -> PackedByteArray:
	if not path.begins_with(API):
		return _text(404,"not found")
	var action := path.trim_prefix(API)
	if method == "OPTIONS":
		return _text(204,"")
	if method == "POST" and action in ["start","stream"]:
		return _start(body,action == "stream")
	if method == "POST" and action == "detach" and not session.is_empty() and body == session:
		_detach()
		return _text(204,"")
	if not session.is_empty() and method == "GET" and action == session:
		last_activity = Time.get_ticks_msec()
		return _text(200,status)
	if is_streaming() and method == "GET" and action == session+"/frame":
		last_activity = Time.get_ticks_msec()
		return _next_frame()
	if is_streaming() and method == "POST" and action == session+"/input":
		last_activity = Time.get_ticks_msec()
		if _present_input(JSON.parse_string(body)):
			return _text(204,"")
		return _text(400,"invalid presentation input")
	return _text(404,"not found")

func _start(id: String, stream: bool) -> PackedByteArray:
	if identifier.search(id) == null:
		return _text(400,"invalid session")
	if id == session and status != "detached":
		return _text(200,status)
	if status == "running":
		return _text(409,"already presenting")
	if stream:
		_fit_output(get_window().size.max(Vector2i(32,32)))
	if not open_presentation.is_valid() or not open_presentation.call(stream):
		return _text(409,"open the saved project and exit Studio tools before starting")
	session = id
	streaming = stream
	status = "running"
	last_activity = Time.get_ticks_msec()
	return _text(200,status)

func _next_frame() -> PackedByteArray:
	last_frame_request = last_activity
	if frame.is_empty():
		return _text(204,"")
	var response := _response(200,frame,"image/jpeg")
	frame = PackedByteArray()
	frame_sent = true
	return response

func _capture(revision: int, frame_step: float) -> void:
	if not is_streaming() or capture_revision != revision:
		return
	frame_requested.emit()
	output.render_target_update_mode = SubViewport.UPDATE_ONCE
	if DisplayServer.window_can_draw():
		await RenderingServer.frame_post_draw
	else:
		# Godot skips its regular draw when every native window is minimized.
		RenderingServer.force_draw(false,frame_step)
	# An old in-flight render cannot populate a replacement session.
	if not is_streaming() or capture_revision != revision:
		return
	var image := output.get_texture().get_image()
	if image != null and image.get_size() == output.size:
		encoding_revision = revision
		# The captured Image belongs to the encoder until the job finishes.
		if encoder.start(func() -> PackedByteArray: return image.save_jpg_to_buffer(0.88)) == OK:
			return
		frame = image.save_jpg_to_buffer(0.88)
	frame_pending = false

func _present_input(command: Variant) -> bool:
	if not command is Dictionary:
		return false
	if command.get("kind") == "viewport":
		var width: Variant = command.get("width")
		var height: Variant = command.get("height")
		for dimension: Variant in [width,height]:
			if not (dimension is int or dimension is float) or not is_finite(dimension) \
					or dimension < 32 or dimension > MAX_STAGE_SIZE:
				return false
		_fit_output(Vector2i(roundi(width),roundi(height)))
		return true
	if command.get("kind") == "key":
		var code: Key = KEYS.get(command.get("key"),KEY_NONE)
		if code == KEY_NONE:
			return false
		for pressed: bool in [true,false]:
			var key := InputEventKey.new()
			key.keycode = code
			key.pressed = pressed
			output.push_input(key,true)
		return true
	if command.get("kind") != "pointer":
		return false
	var x: Variant = command.get("x")
	var y: Variant = command.get("y")
	if not (x is float or x is int) or not (y is float or y is int):
		return false
	if not is_finite(x) or not is_finite(y) or x < 0.0 or x > 1.0 or y < 0.0 or y > 1.0:
		return false
	var normalized := Vector2(x,y)
	var extent := Vector2(output.size_2d_override)-Vector2.ONE
	var point := normalized*extent
	var action: Variant = command.get("action")
	var event: InputEventMouse
	match action:
		"move":
			var motion := InputEventMouseMotion.new()
			motion.relative = (normalized-pointer_position)*extent
			event = motion
		"down","up","wheel":
			var click := InputEventMouseButton.new()
			click.pressed = action != "up"
			if action == "wheel":
				var direction: Variant = command.get("delta")
				if direction != -1 and direction != 1:
					return false
				click.button_index = MOUSE_BUTTON_WHEEL_UP if direction < 0 else MOUSE_BUTTON_WHEEL_DOWN
			else:
				var button: Variant = command.get("button")
				if button != 0 and button != 1 and button != 2:
					return false
				click.button_index = BUTTONS[int(button)]
				var mask := 1 << (click.button_index-1)
				pointer_buttons = pointer_buttons | mask if click.pressed else pointer_buttons & ~mask
			event = click
		_:
			return false
	pointer_position = normalized
	event.position = point
	event.global_position = point
	event.button_mask = pointer_buttons
	output.push_input(event,true)
	return true

func _text(code: int, body: String, cors := true) -> PackedByteArray:
	return _response(code,body.to_utf8_buffer(),"text/plain; charset=utf-8",cors)

func _response(code: int, data: PackedByteArray, type: String, cors := true) -> PackedByteArray:
	var reason: String = {200:"OK",204:"No Content",400:"Bad Request",403:"Forbidden",404:"Not Found",409:"Conflict"}[code]
	var response := "HTTP/1.1 %d %s\r\nContent-Type: %s\r\nCache-Control: no-store\r\nConnection: close\r\n" % [code,reason,type]
	if cors:
		response += "Access-Control-Allow-Origin: %s\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\nVary: Origin\r\n" % ORIGIN
	if code != 204:
		response += "Content-Length: %d\r\n" % data.size()
	var packet := (response+"\r\n").to_utf8_buffer()
	packet.append_array(data)
	return packet
