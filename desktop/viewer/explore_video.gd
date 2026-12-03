extends RefCounted

# A streaming MJPEG AVI uses Godot's built-in JPEG encoder and plays at a fixed
# frame rate. Hyperlapse changes the capture interval while Explore stays live.
const FPS := 24
const LIMIT := 1024 * 1024 * 1024
var path := ""
var temporary := ""
var file: FileAccess
var size := Vector2i.ZERO
var index := PackedInt32Array()
var largest := 0
var speed := 1
var previous := PackedByteArray()
var started := 0.0

func begin(destination: String, rate: int) -> bool:
	path = destination
	temporary = destination + ".recording-" + str(Time.get_ticks_usec()) + ".avi"
	file = FileAccess.open(temporary,FileAccess.WRITE)
	if file == null:
		return false
	size = Vector2i.ZERO
	index.clear()
	largest = 0
	speed = rate
	previous.clear()
	started = Time.get_ticks_usec()/1000000.0
	return true

func active() -> bool:
	return file != null

func next_frame(now: float) -> int:
	# A suspended or minimized window should not fill the clip with frozen time.
	var slot := floori((now-started)*FPS/speed)
	var count := index.size()/2
	if slot > count+FPS:
		started = now-float(count)*speed/FPS
		return count
	return slot

func needs_frame(slot: int) -> bool:
	return slot >= index.size()/2

func sample(image: Image, slot: int) -> Error:
	if image == null or image.is_empty():
		return ERR_UNAVAILABLE
	if size == Vector2i.ZERO:
		var original := image.get_size()
		var scale := minf(1.0,minf(1280.0/original.x,720.0/original.y))
		size = Vector2i(maxi(2,roundi(original.x*scale/2)*2),maxi(2,roundi(original.y*scale/2)*2))
		_header()
	if image.get_size() != size:
		image.resize(size.x,size.y,Image.INTERPOLATE_BILINEAR)
	var frame := image.save_jpg_to_buffer(0.82)
	if frame.is_empty():
		return ERR_INVALID_DATA
	while not previous.is_empty() and index.size()/2 < slot:
		var result := _write_frame(previous)
		if result != OK:
			return result
	var result := _write_frame(frame)
	previous = frame
	return result

func _write_frame(frame: PackedByteArray) -> Error:
	if file.get_position()+frame.size()+32+index.size()*8 >= LIMIT:
		return ERR_OUT_OF_MEMORY
	index.append(int(file.get_position())-220)
	index.append(frame.size())
	largest = maxi(largest,frame.size())
	file.store_string("00dc")
	file.store_32(frame.size())
	file.store_buffer(frame)
	if frame.size()%2:
		file.store_8(0)
	return file.get_error()

func _header() -> void:
	file.store_string("RIFF")
	file.store_32(0)
	file.store_string("AVI LIST")
	file.store_32(192)
	file.store_string("hdrlavih")
	file.store_32(56)
	for value in [roundi(1000000.0/FPS),0,0,16,0,0,1,0,size.x,size.y,0,0,0,0]:
		file.store_32(value)
	file.store_string("LIST")
	file.store_32(116)
	file.store_string("strlstrh")
	file.store_32(56)
	file.store_string("vidsMJPG")
	for value in [0,0,0,1,FPS,0,0,0,0xffffffff,0,0,size.x+size.y*65536]:
		file.store_32(value)
	file.store_string("strf")
	file.store_32(40)
	for value in [40,size.x,size.y,24*65536+1]:
		file.store_32(value)
	file.store_string("MJPG")
	for value in [size.x*size.y*3,0,0,0,0]:
		file.store_32(value)
	file.store_string("LIST")
	file.store_32(0)
	file.store_string("movi")

func finish() -> Error:
	if file == null:
		return ERR_UNAVAILABLE
	var result := ERR_UNAVAILABLE
	if not index.is_empty():
		var movi_end := file.get_position()
		file.store_string("idx1")
		file.store_32(index.size()*8)
		for i in range(0,index.size(),2):
			file.store_string("00dc")
			file.store_32(16)
			file.store_32(index[i])
			file.store_32(index[i+1])
		var total := file.get_position()
		for entry in [[4,total-8],[36,largest*FPS],[48,index.size()/2],[60,largest],
			[140,index.size()/2],[144,largest],[216,movi_end-220]]:
			file.seek(entry[0])
			file.store_32(entry[1])
		file.flush()
		result = file.get_error()
	file.close()
	file = null
	index.clear()
	previous.clear()
	if result == OK:
		result = DirAccess.rename_absolute(temporary,path)
		if result != OK:
			return result
	else:
		DirAccess.remove_absolute(temporary)
	return result
