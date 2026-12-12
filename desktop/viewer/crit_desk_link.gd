extends Node
## A short-lived handoff for the ARCH 606 browser on this computer.

const PORT := 17609
const ORIGIN := "https://heyvian.github.io"
const HOST := "127.0.0.1:17609"
const API := "/crit-desk/v1/"
const MAX_REQUEST := 4096

var server := TCPServer.new()
var clients: Array[Dictionary] = []
var open_presentation: Callable
var session := ""
var status := ""
var identifier := RegEx.new()

func _ready() -> void:
	identifier.compile("^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\\z")
	set_process(false)

func enable(enabled: bool) -> Error:
	if enabled:
		var result := server.listen(PORT,"127.0.0.1")
		set_process(result == OK)
		return result
	server.stop()
	for client in clients:
		client.peer.disconnect_from_host()
	clients.clear()
	set_process(false)
	session = ""
	status = ""
	return OK

func complete() -> bool:
	if status != "running":
		return false
	status = "finished"
	return true

func _process(_delta: float) -> void:
	while server.is_connection_available() and clients.size() < 6:
		var peer := server.take_connection()
		if peer == null:
			break
		clients.append({"peer":peer,"request":"","deadline":Time.get_ticks_msec()+1800})
	for index in range(clients.size()-1,-1,-1):
		var client := clients[index]
		if _receive(client):
			client.peer.disconnect_from_host()
			clients.remove_at(index)

func _receive(client: Dictionary) -> bool:
	var peer: StreamPeerTCP = client.peer
	peer.poll()
	if peer.get_status() != StreamPeerTCP.STATUS_CONNECTED or Time.get_ticks_msec() > client.deadline:
		return true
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
		_reply(peer,403,"forbidden",false)
		return true
	var length: String = headers.get("content-length","0")
	if not length.is_valid_int() or int(length) < 0 or int(length) > 64 or headers.has("transfer-encoding"):
		_reply(peer,400,"invalid request")
		return true
	if request.length() < end+4+int(length):
		return false
	_route(peer,fields[0],fields[1],request.substr(end+4,int(length)))
	return true

func _route(peer: StreamPeerTCP, method: String, path: String, body: String) -> void:
	if not path.begins_with(API):
		_reply(peer,404,"not found")
		return
	var action := path.trim_prefix(API)
	if method == "OPTIONS":
		_reply(peer,204,"")
	elif method == "POST" and action == "start":
		if identifier.search(body) == null:
			_reply(peer,400,"invalid session")
		elif body == session and status != "detached":
			_reply(peer,200,status)
		elif status == "running":
			_reply(peer,409,"already presenting")
		elif not open_presentation.is_valid() or not open_presentation.call():
			_reply(peer,409,"open the saved project and exit Studio tools before starting")
		else:
			session = body
			status = "running"
			_reply(peer,200,status)
	elif method == "GET" and identifier.search(action) != null and action == session:
		_reply(peer,200,status)
	elif method == "POST" and action == "detach" and body == session and status == "running":
		status = "detached"
		_reply(peer,204,"")
	else:
		_reply(peer,404,"not found")

func _reply(peer: StreamPeerTCP, code: int, body: String, cors := true) -> void:
	var reason: String = {200:"OK",204:"No Content",400:"Bad Request",403:"Forbidden",404:"Not Found",409:"Conflict"}[code]
	var response := "HTTP/1.1 %d %s\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\n" % [code,reason]
	if cors:
		response += "Access-Control-Allow-Origin: %s\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\nVary: Origin\r\n" % ORIGIN
	var data := body.to_utf8_buffer()
	response += "Content-Length: %d\r\n\r\n" % data.size()
	var packet := response.to_utf8_buffer()
	packet.append_array(data)
	peer.put_data(packet)
