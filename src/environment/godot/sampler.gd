extends RefCounted

const BANDS: Array[Vector4] = [
	Vector4(0.56, 7.5, 1.7, 0.16),
	Vector4(0.30, 4.2, 2.5, 0.93),
	Vector4(0.14, 2.1, 3.6, -0.62)
]

var profile: Dictionary
var waves: Array[Dictionary] = []

func _init(source: Dictionary, origin_east: float = 0.0, origin_north: float = 0.0) -> void:
	profile = source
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
	var gust_scale := gust_signal * lerpf(left.gust, right.gust, ratio) / maxf(speed, 1.5)
	var gust := speed * gust_scale
	var wave_height := lerpf(left.waveHeight, right.waveHeight, ratio)
	var current := Vector2(lerpf(left.currentEast, right.currentEast, ratio), lerpf(left.currentNorth, right.currentNorth, ratio))
	var drift := (time - key_time) * current
	for i in range(1, index + 1):
		var start_key: Dictionary = keys[i - 1]
		var end_key: Dictionary = keys[i]
		var elapsed := minf(key_time, end_key.at) - float(start_key.at)
		var fraction := elapsed / (float(end_key.at) - float(start_key.at))
		var start_current := Vector2(start_key.currentEast, start_key.currentNorth)
		var end_current := Vector2(end_key.currentEast, end_key.currentNorth)
		drift += elapsed * start_current.lerp(end_current, fraction / 2.0)
	return {
		"time": time, "wind": wind * (1.0 + gust_scale), "gust": gust, "current": current, "drift": drift,
		"rain": lerpf(left.rain, right.rain, ratio), "visibility": lerpf(left.visibility, right.visibility, ratio),
		"wave_height": wave_height, "wind_chop": wave_height * 0.17 * minf((speed + gust) / 25.0, 1.0)
	}

func water(state: Dictionary, east_north: Vector2) -> float:
	var elevation := float(profile.waterLevel)
	for i in range(waves.size()):
		var wave := waves[i]
		var direction: Vector2 = wave.direction
		var position: Vector2 = east_north - state.drift
		var phase: float = float(wave.wave_number) * direction.dot(position) - float(state.time) * float(wave.speed) + float(wave.phase)
		var amplitude := (float(state.wave_height) * float(wave.share) + (float(state.wind_chop) if i == 2 else 0.0)) * 0.5
		elevation += amplitude * sin(phase)
	return elevation
