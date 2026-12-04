extends RefCounted

# Calgary solar coordinates use the same equations and local standard meridian
# as the web site model. The Official Time Act established UTC−6 year-round.
static func valid_date(date: String) -> bool:
	if RegEx.create_from_string("^[0-9]{4}-[0-9]{2}-[0-9]{2}$").search(date) == null:
		return false
	var stamp := Time.get_unix_time_from_datetime_string(date)
	return Time.get_date_string_from_unix_time(int(stamp)) == date

static func uses_six_hour_offset(year: int, month: int, day: int, minutes: float) -> bool:
	if year > 2026 or (year == 2026 and (month > 6 or (month == 6 and day >= 18))):
		return true
	if month < 3 or month > 11:
		return false
	if month > 3 and month < 11:
		return true
	var first := Time.get_unix_time_from_datetime_string("%04d-%02d-01" % [year,month])
	var weekday := int(Time.get_datetime_dict_from_unix_time(int(first)).weekday)
	var sunday := 1+posmod(-weekday,7)+(7 if month == 3 else 0)
	if month == 3:
		return day > sunday or day == sunday and minutes >= 120
	# The clock slider selects the standard-time occurrence of the repeated hour,
	# matching the web lookup from a Calgary standard-time offset.
	return day < sunday or day == sunday and minutes < 60

static func direction(date: String, minutes: float, bearing: float) -> Vector3:
	var parts := date.split("-")
	var year := int(parts[0])
	var stamp := Time.get_unix_time_from_datetime_string(date)
	var jan := Time.get_unix_time_from_datetime_string("%04d-01-01" % year)
	var hour := minutes/60.0 - float(uses_six_hour_offset(year,int(parts[1]),int(parts[2]),minutes))
	var cycle := TAU/365.0*((stamp-jan)/86400.0+(hour-12.0)/24.0)
	var declination := 0.006918-0.399912*cos(cycle)+0.070257*sin(cycle)-0.006758*cos(2*cycle)+0.000907*sin(2*cycle)-0.002697*cos(3*cycle)+0.00148*sin(3*cycle)
	var equation := 229.18*(0.000075+0.001868*cos(cycle)-0.032077*sin(cycle)-0.014615*cos(2*cycle)-0.040849*sin(2*cycle))
	var angle := (hour+(equation+4.0*(-114.072+105.0))/60.0-12.0)*PI/12.0
	var latitude := deg_to_rad(51.045)
	var up := sin(latitude)*sin(declination)+cos(latitude)*cos(declination)*cos(angle)
	var east := -cos(declination)*sin(angle)
	var north := cos(latitude)*sin(declination)-sin(latitude)*cos(declination)*cos(angle)
	return Vector3(-east,up,north).rotated(Vector3.UP,bearing).normalized()
