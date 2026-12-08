extends RefCounted

# The same surveyed controls used by West Village's PDF registration.
const PAGE := [Vector2(321.0699,406.2604), Vector2(319.6578,437.7654), Vector2(770.7353,382.987)]
const SURVEY := [[51.04657408143171,-114.10994351062043],
	[51.04608401244230,-114.11000040885965], [51.046849659262335,-114.09870863269303]]
const LATITUDE := 51.049
const LONGITUDE := -114.103
const METRES_PER_DEGREE := 6378137.0 * PI / 180.0

static func ground_to_page(landmarks: Variant) -> Vector4:
	var fit := _fit(landmarks)
	if fit == Vector4.ZERO:
		fit = _fit(SURVEY)
	var determinant := fit.x*fit.x + fit.y*fit.y
	var a := fit.x / determinant
	var b := fit.y / determinant
	return Vector4(a,b,-a*fit.z-b*fit.w,b*fit.z-a*fit.w)

static func _fit(landmarks: Variant) -> Vector4:
	if not landmarks is Array or landmarks.size() != PAGE.size():
		return Vector4.ZERO
	var surveyed := PackedVector2Array()
	var page_center := Vector2.ZERO
	var ground_center := Vector2.ZERO
	for i in PAGE.size():
		var pair: Variant = landmarks[i]
		if not pair is Array or pair.size() != 2 or not (pair[0] is float or pair[0] is int) \
				or not (pair[1] is float or pair[1] is int):
			return Vector4.ZERO
		var latitude := float(pair[0])
		var longitude := float(pair[1])
		var ground := Vector2(
			(180.0-fposmod(longitude-LONGITUDE+180.0,360.0))*METRES_PER_DEGREE*cos(deg_to_rad(LATITUDE)),
			(latitude-LATITUDE)*METRES_PER_DEGREE)
		if not ground.is_finite() or ground.length_squared() > 1400.0*1400.0:
			return Vector4.ZERO
		surveyed.append(ground)
		page_center += PAGE[i]/PAGE.size()
		ground_center += ground/PAGE.size()
	var square := 0.0
	var dot_product := 0.0
	var cross_product := 0.0
	for i in PAGE.size():
		var page_offset: Vector2 = PAGE[i]-page_center
		var ground_offset := surveyed[i]-ground_center
		square += page_offset.length_squared()
		dot_product += page_offset.dot(ground_offset)
		cross_product += page_offset.cross(ground_offset)
	var a := dot_product/square
	var b := cross_product/square
	var scale := Vector2(a,b).length()
	if a >= 0.0 or scale < 1.25 or scale > 2.3:
		return Vector4.ZERO
	var x := Vector2(a,b)
	var y := Vector2(-b,a)
	var origin := ground_center-x*page_center.x-y*page_center.y
	var square_error := 0.0
	for i in PAGE.size():
		square_error += surveyed[i].distance_squared_to(origin+x*PAGE[i].x+y*PAGE[i].y)
	if sqrt(square_error/PAGE.size()) > 15.0:
		return Vector4.ZERO
	return Vector4(a,b,origin.x,origin.y)
