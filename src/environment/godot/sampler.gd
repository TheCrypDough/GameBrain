extends RefCounted

const BANDS: Array[Vector4] = [
	Vector4(0.56, 7.5, 1.7, 0.16),
	Vector4(0.30, 4.2, 2.5, 0.93),
	Vector4(0.14, 2.1, 3.6, -0.62)
]

var profile: Dictionary
var waves: Array[Dictionary] = []
var wind_origin_east: float
var wind_origin_north: float
var coastal_phase: Image
var coastal_gain: Image
var coastal_span := 0.0
var regional_bed: Image
var water_rect := Rect2()

func _init(source: Dictionary, origin_east: float = 0.0, origin_north: float = 0.0) -> void:
	profile = source
	wind_origin_east = origin_east
	wind_origin_north = origin_north
	var seed_value := int(profile.seed)
	var angle := float(seed_value % 360) / 360.0 * TAU
	for i in range(BANDS.size()):
		var band := BANDS[i]
		var east := cos(angle + band.w)
		var north := sin(angle + band.w)
		var wave_number := TAU / band.y
		waves.append({
			"share": band.x, "direction": Vector2(east, north), "wave_number": wave_number, "speed": band.z,
			"phase": fposmod(float((seed_value + 53 * i) % 997) / 997.0 * TAU
				+ wave_number * (east * origin_east + north * origin_north), TAU)
		})

func sample(seconds: float) -> Dictionary:
	var keys: Array = profile.keyframes
	var time := maxf(0.0, seconds)
	var key_time := minf(time, float(keys.back().at))
	var index := 0
	while float(keys[index].at) < key_time:
		index += 1
	var right: Dictionary = keys[index]
	var left: Dictionary = keys[maxi(0, index - 1)]
	var ratio := 0.0 if index == 0 else (key_time - float(left.at)) / (float(right.at) - float(left.at))
	var wind := Vector2(lerpf(left.windEast, right.windEast, ratio), lerpf(left.windNorth, right.windNorth, ratio))
	var phase := float(int(profile.seed) % 997) / 997.0 * TAU
	var gust_signal := 0.5 + 0.3 * sin(time * 1.4 + phase) + 0.2 * sin(time * 2.7 + phase * 2.0)
	var speed := wind.length()
	var gust_strength := lerpf(left.gust, right.gust, ratio)
	var gust_scale := gust_signal * gust_strength / maxf(speed, 1.5)
	var gust := speed * gust_scale
	var wave_height := lerpf(left.waveHeight, right.waveHeight, ratio)
	var current := Vector2(lerpf(left.currentEast, right.currentEast, ratio), lerpf(left.currentNorth, right.currentNorth, ratio))
	var drift := (time - key_time) * current
	var wind_drift := (time - key_time) * wind
	for i in range(1, index + 1):
		var start_key: Dictionary = keys[i - 1]
		var end_key: Dictionary = keys[i]
		var elapsed := minf(key_time, end_key.at) - float(start_key.at)
		var fraction := elapsed / (float(end_key.at) - float(start_key.at))
		var start_current := Vector2(start_key.currentEast, start_key.currentNorth)
		var end_current := Vector2(end_key.currentEast, end_key.currentNorth)
		drift += elapsed * start_current.lerp(end_current, fraction / 2.0)
		var start_wind := Vector2(start_key.windEast, start_key.windNorth)
		var end_wind := Vector2(end_key.windEast, end_key.windNorth)
		wind_drift += elapsed * start_wind.lerp(end_wind, fraction / 2.0)
	return {
		"time": time, "wind": wind * (1.0 + gust_scale), "gust": gust, "current": current, "drift": drift,
		"rain": lerpf(left.rain, right.rain, ratio), "visibility": lerpf(left.visibility, right.visibility, ratio),
		"wave_height": wave_height, "wind_chop": wave_height * 0.17 * minf((speed + gust) / 25.0, 1.0),
		"base_wind": wind, "gust_strength": gust_strength, "wind_drift": wind_drift
	}

func wind_at(state: Dictionary, east_north: Vector2) -> Vector2:
	var wind: Vector2 = state.base_wind
	var drift: Vector2 = state.wind_drift
	var x := wind_origin_east + east_north.x - drift.x
	var y := wind_origin_north + east_north.y - drift.y
	var phase := float(int(profile.seed) % 997) / 997.0 * TAU
	var front := TAU * (0.85 * x + 0.53 * y) / 43.0 + phase
	var eddy := TAU * (-0.39 * x + 0.92 * y) / 16.0 - phase
	var surge := 0.5 + 0.35 * sin(front) + 0.15 * sin(eddy)
	var scale := float(state.gust_strength) / maxf(wind.length(), 1.5)
	var sideways := 0.24 * scale * surge * sin(eddy)
	return wind * (1.0 + surge * scale) + Vector2(-wind.y, wind.x) * sideways

func load_coastal_waves(record: Dictionary) -> bool:
	const PATH := "res://coastal-waves.bin"
	var side := int(record.get("samples", 0))
	var span := float(record.get("span", 0.0))
	if int(record.get("schema", 0)) != 1 or str(record.get("file", "")) != "coastal-waves.bin" \
			or side < 2 or side > 129 or span < 24.0 or span > 512.0:
		return false
	var bytes := FileAccess.get_file_as_bytes(PATH)
	var split := side * side * 16
	if bytes.size() != split * 2 or FileAccess.get_sha256(PATH) != record.get("sha256", ""):
		return false
	coastal_phase = Image.create_from_data(side, side, false, Image.FORMAT_RGBAF, bytes.slice(0, split))
	coastal_gain = Image.create_from_data(side, side, false, Image.FORMAT_RGBAF, bytes.slice(split))
	coastal_span = span
	return true

func load_regional_water(record: Dictionary) -> bool:
	const PATH := "res://regional-water.bin"
	var columns := int(record.get("columns", 0))
	var rows := int(record.get("rows", 0))
	if int(record.get("schema", 0)) != 1 or record.get("file") != "regional-water.bin" \
			or columns < 2 or columns > 2048 or rows < 2 or rows > 2048:
		return false
	water_rect = Rect2(float(record.west), float(record.south), float(record.width), float(record.length))
	if not water_rect.is_finite() or not water_rect.has_point(Vector2.ZERO):
		return false
	var bytes := FileAccess.get_file_as_bytes(PATH)
	if bytes.size() != columns * rows * 4 or FileAccess.get_sha256(PATH) != record.get("sha256", ""):
		return false
	regional_bed = Image.create_from_data(columns, rows, false, Image.FORMAT_RF, bytes)
	return true

func field_sample(raster: Image, uv: Vector2) -> Color:
	var last := raster.get_size() - Vector2i.ONE
	var at := uv.clamp(Vector2.ZERO, Vector2.ONE) * Vector2(last)
	var left := floori(at.x)
	var bottom := floori(at.y)
	var right := mini(left + 1, last.x)
	var top := mini(bottom + 1, last.y)
	var low := raster.get_pixel(left, bottom).lerp(raster.get_pixel(right, bottom), at.x - left)
	var high := raster.get_pixel(left, top).lerp(raster.get_pixel(right, top), at.x - left)
	return low.lerp(high, at.y - bottom)

func regional_depth(point: Vector2) -> float:
	var uv := (point - water_rect.position) / water_rect.size
	if uv.x < 0.0 or uv.x > 1.0 or uv.y < 0.0 or uv.y > 1.0:
		return 0.0
	return field_sample(regional_bed, uv).r

func water(state: Dictionary, east_north: Vector2) -> float:
	if not regional_bed:
		return wave_level(state, east_north, coastal_phase != null, INF)
	var depth := regional_depth(east_north)
	if depth <= 0.0:
		return float(profile.waterLevel)
	var blend := smoothstep(0.4, 0.5, maxf(absf(east_north.x), absf(east_north.y)) / coastal_span) if coastal_phase else 1.0
	if blend >= 1.0:
		return wave_level(state, east_north, false, depth)
	var shore := wave_level(state, east_north, true, depth)
	return shore if blend <= 0.0 else lerpf(shore, wave_level(state, east_north, false, depth), blend)

func wave_level(state: Dictionary, east_north: Vector2, coastal: bool, depth: float) -> float:
	var elevation := float(profile.waterLevel)
	var amplitude_total := 0.0
	var offsets := Color(0.0, 0.0, 0.0, 0.0)
	var shoaling := Color(1.0, 1.0, 1.0, 1.0)
	if coastal:
		var uv := east_north / coastal_span + Vector2(0.5, 0.5)
		offsets = field_sample(coastal_phase, uv)
		shoaling = field_sample(coastal_gain, uv)
		depth = minf(depth, offsets.r)
	for i in range(waves.size()):
		var wave := waves[i]
		var direction: Vector2 = wave.direction
		var position: Vector2 = east_north - state.drift
		var phase: float = float(wave.wave_number) * direction.dot(position) - float(state.time) * float(wave.speed) + float(wave.phase) + offsets[i + 1]
		var amplitude: float = (float(state.wave_height) * float(wave.share) + (float(state.wind_chop) if i == 2 else 0.0)) * shoaling[i] * 0.5
		amplitude_total += amplitude
		elevation += amplitude * sin(phase)
	if is_finite(depth) and amplitude_total > 0.0:
		var limit_factor := minf(1.0, maxf(0.0, depth) * 0.39 / amplitude_total)
		return float(profile.waterLevel) + (elevation - float(profile.waterLevel)) * limit_factor
	return elevation
