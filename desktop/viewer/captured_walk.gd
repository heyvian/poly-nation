extends RefCounted

const POSE_OFFSET := 512.0
const FRAME_BAND := 256
const BLEND_STEPS := 32
const HAND_BAND := 16384
const STREET_BAND := 3 * HAND_BAND

# The offline bake removes forward displacement and retains the sampled
# pelvis and limb transforms. Match its native samples to the distance
# actually travelled through Studio's circulation graph.
var distances := PackedFloat32Array()
var positions: ImageTexture
var normals: ImageTexture
var natural_speed := 0.0
var source_member := ""
var source_sha256 := ""

static func load_for(cast: String, layout: PackedByteArray, width: int, rows: int, vertices: int):
	var directory := OS.get_environment("POLY_NATION_MOTION_LIBRARY")
	var path := (directory if not directory.is_empty() else "res://visitors/walks").path_join(cast+".pnm")
	if directory.is_empty() and not FileAccess.file_exists(path):
		path = "user://motion-library".path_join(cast+".pnm")
	if not FileAccess.file_exists(path):
		return null
	var source := FileAccess.get_file_as_bytes(path)
	if source.size()<8:
		return null
	var length:=source.decode_u32(0)
	if length<100 or length>64*1024*1024:
		return null
	var raw:=source.slice(4).decompress(length,FileAccess.COMPRESSION_ZSTD)
	if raw.size()!=length:
		return null
	var header_length:=raw.decode_u32(0)
	if header_length<100 or header_length>min(1048576,raw.size()-8):
		return null
	var meta: Variant=JSON.parse_string(raw.slice(4,header_length+4).get_string_from_utf8())
	if not meta is Dictionary or int(meta.get("version",0)) not in [1,2]:
		return null
	if int(meta.get("width",0))!=width or int(meta.get("rows",0))!=rows or int(meta.get("vertices",0))!=vertices:
		return null
	var hash_context:=HashingContext.new()
	hash_context.start(HashingContext.HASH_SHA256)
	hash_context.update(layout)
	if hash_context.finish().hex_encode()!=str(meta.get("layoutSha256","")):
		return null
	var frames:=int(meta.get("frames",0))
	var pixels:=width*rows*frames
	var begin:=header_length+4
	var end:=begin+pixels*8
	var travel: Variant=meta.get("distance")
	if frames<2 or frames>FRAME_BAND or end+pixels*2!=raw.size() or not travel is Array or travel.size()!=frames:
		return null
	var clip=load("res://captured_walk.gd").new()
	var prior:=0.0
	for sample in travel:
		if not (sample is float or sample is int) or not is_finite(float(sample)) or float(sample)<prior:
			return null
		prior=float(sample)
		clip.distances.append(float(sample))
	if clip.distances[0]!=0.0 or clip.distances[-1]<=0.01:
		return null
	clip.natural_speed=float(meta.get("naturalSpeedMps",0.0))
	if not is_finite(clip.natural_speed) or clip.natural_speed<=0.01:
		return null
	clip.source_member=str(meta.get("member",""))
	clip.source_sha256=str(meta.get("sourceSha256",""))
	var positions_data := raw.slice(begin,end)
	var normals_data := raw.slice(end)
	if int(meta.version) == 2:
		if (width*rows)%2 != 0:
			return null
		positions_data = restore_frame_deltas(positions_data,width*rows*8)
		normals_data = restore_frame_deltas(normals_data,width*rows*2)
	clip.positions=ImageTexture.create_from_image(Image.create_from_data(width,rows*frames,false,Image.FORMAT_RGBAH,positions_data))
	clip.normals=ImageTexture.create_from_image(Image.create_from_data(width,rows*frames,false,Image.FORMAT_RG8,normals_data))
	return clip

# PackedInt32Array assignment wraps at 32 bits, matching the lossless encoder.
static func restore_frame_deltas(data: PackedByteArray, stride: int) -> PackedByteArray:
	var words := data.to_int32_array()
	var frame_words := stride >> 2
	for i in range(frame_words, words.size()):
		words[i] = words[i] + words[i-frame_words]
	return words.to_byte_array()

func pose(travel: float, walk_weight := 1.0, holding := 0) -> float:
	var position:=fposmod(travel,distances[-1])
	var left:=0
	var right:=distances.size()-1
	while right-left>1:
		var at:=(left+right)>>1
		if distances[at]<=position:
			left=at
		else:
			right=at
	var fraction:=(position-distances[left])/maxf(.000001,distances[right]-distances[left])
	var blend_band := roundi(clampf(walk_weight,0.0,1.0)*BLEND_STEPS)
	var hand_band := 1 if holding < 0 else 2 if holding > 0 else 0
	return -POSE_OFFSET-float(hand_band*HAND_BAND+blend_band*FRAME_BAND+left)-clampf(fraction,0.0,1.0)
