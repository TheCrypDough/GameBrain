extends Node3D

const Sampler = preload("res://sampler.gd")
const VolumeShader = preload("res://storm-volume.gdshader")
const PERIOD := 8.0
const PROPAGATION := 343.0
const SOUND_RATE := 22050
const MAX_THUNDER_DISTANCE := 9000.0
const THUNDER_HISTORY := 4 # Retain strikes through the longest audible delay, including their offset within a slot.

var sampler: Sampler
var settings: Dictionary
var layer_base: float
var cloud_material := ShaderMaterial.new()
var bolt: MeshInstance3D
var bolt_material := StandardMaterial3D.new()
var thunder_stream: AudioStreamWAV
var thunder_voices: Node3D
var strikes: Dictionary = {}
var slot := -2
var played: Array[int] = []

func setup(source: Sampler, camera: Camera3D, water_level: float) -> void:
	sampler = source
	settings = source.profile.storm
	layer_base = water_level + float(settings.base)
	var quad := QuadMesh.new()
	quad.size = Vector2(2.0, 2.0)
	var volume := MeshInstance3D.new()
	volume.mesh = quad
	volume.material_override = cloud_material
	volume.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	volume.extra_cull_margin = 16384.0
	camera.add_child(volume)
	cloud_material.shader = VolumeShader
	cloud_material.set_shader_parameter("cloud_base", layer_base)
	cloud_material.set_shader_parameter("cloud_depth", float(settings.depth))
	cloud_material.set_shader_parameter("seed_phase", float(int(source.profile.seed) % 997) / 997.0 * 17.0)
	if settings.thunder:
		bolt = MeshInstance3D.new()
		bolt.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		bolt_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		bolt_material.cull_mode = BaseMaterial3D.CULL_DISABLED
		bolt.material_override = bolt_material
		bolt.hide()
		add_child(bolt)
		thunder_stream = thunder_sound(int(source.profile.seed))
		thunder_voices = Node3D.new()
		add_child(thunder_voices)

func next_random(previous: int) -> int:
	return (previous * 48271) % 2147483647

func strike_at(index: int) -> Dictionary:
	if index < 0 or not settings.thunder:
		return {}
	var value := (int(sampler.profile.seed) + (index % 2147483647) * 104729) % 2147483646 + 1
	value = next_random(value)
	var time := float(index) * PERIOD + 1.1 + 4.0 * float(value) / 2147483647.0
	value = next_random(value)
	var angle := TAU * float(value) / 2147483647.0
	value = next_random(value)
	var radius := 240.0 + 840.0 * float(value) / 2147483647.0
	value = next_random(value)
	var tilt := TAU * float(value) / 2147483647.0
	var rain := float(sampler.sample(time).rain)
	if rain < 8.0:
		return {}
	return {"time": time, "point": Vector3(radius * cos(angle), layer_base + float(settings.depth) * 0.38, -radius * sin(angle)),
		"tilt": tilt, "strength": clampf(rain / 32.0, 0.24, 1.0)}

func luminosity(event: Dictionary, time: float) -> float:
	if event.is_empty():
		return 0.0
	var age := time - float(event.time)
	if age < 0.0 or age >= 0.48:
		return 0.0
	return float(event.strength) * (exp(-age * 23.0) + maxf(0.0, 1.0 - absf(age - 0.16) * 21.0) * 0.45)

func update_weather(state: Dictionary, camera_position: Vector3, horizon: Color, running: bool) -> float:
	var coverage := lerpf(settings.clearCoverage, 1.0, clampf(float(state.rain) / 54.0, 0.0, 1.0))
	var drift: Vector2 = state.wind_drift
	cloud_material.set_shader_parameter("field_offset", Vector2(sampler.wind_origin_east - drift.x, drift.y - sampler.wind_origin_north))
	cloud_material.set_shader_parameter("coverage", coverage)
	cloud_material.set_shader_parameter("horizon", horizon)
	if not thunder_stream:
		return 0.0
	var time := float(state.time)
	var index := floori(time / PERIOD)
	if index != slot:
		slot = index
		var recent := {}
		for ordinal in range(maxi(0, index - THUNDER_HISTORY), index + 1):
			recent[ordinal] = strikes[ordinal] if strikes.has(ordinal) else strike_at(ordinal)
		strikes = recent
		played = played.filter(func(id: int) -> bool: return id >= index - THUNDER_HISTORY)
		var strike: Dictionary = strikes[index]
		if not strike.is_empty():
			shape_bolt(strike, index)
			cloud_material.set_shader_parameter("bolt", strike.point)
	var light := luminosity(strikes[index], time)
	bolt.visible = light > 0.065
	bolt_material.albedo_color = Color(0.56, 0.68, 1.0) * minf(3.2, light * 3.2)
	cloud_material.set_shader_parameter("flash", light)
	if running:
		for ordinal in strikes:
			play_due(strikes[ordinal], ordinal, time, camera_position)
	return light

func reset() -> void:
	played.clear()
	if thunder_voices:
		for voice in thunder_voices.get_children():
			voice.stop()
			thunder_voices.remove_child(voice)
			voice.queue_free()

func arrival_time(event: Dictionary, listener: Vector3) -> float:
	return float(event.time) + listener.distance_to(event.point) / PROPAGATION

func play_due(event: Dictionary, index: int, time: float, listener: Vector3) -> void:
	if event.is_empty() or played.has(index):
		return
	var lateness := time - arrival_time(event, listener)
	if lateness >= 0.0 and lateness <= 0.18 and listener.distance_to(event.point) < MAX_THUNDER_DISTANCE:
		played.append(index)
		var voice := AudioStreamPlayer3D.new()
		voice.stream = thunder_stream
		voice.unit_size = 550.0
		voice.max_distance = MAX_THUNDER_DISTANCE
		voice.position = event.point
		voice.volume_db = linear_to_db(event.strength * 0.82)
		thunder_voices.add_child(voice)
		voice.finished.connect(voice.queue_free)
		voice.play()

func shape_bolt(event: Dictionary, index: int) -> void:
	var random := RandomNumberGenerator.new()
	random.seed = int(sampler.profile.seed) + index * 31
	var direction := Vector3(cos(event.tilt), -0.28, sin(event.tilt))
	var center: Vector3 = event.point
	var mesh := ImmediateMesh.new()
	mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
	var last := center - direction * 160.0
	for segment in range(1, 13):
		var point := center + direction * (float(segment) * 27.0 - 160.0)
		point += Vector3(random.randf_range(-14.0, 14.0), random.randf_range(-18.0, 18.0), random.randf_range(-14.0, 14.0))
		bolt_segment(mesh, last, point, 1.1)
		if segment % 3 == 0:
			var fork := point + Vector3.UP * 36.0 + direction * 34.0
			bolt_segment(mesh, point, fork, 0.47)
			bolt_segment(mesh, fork, fork + direction * 39.0 + Vector3.UP * 18.0, 0.24)
		last = point
	mesh.surface_end()
	bolt.mesh = mesh

func bolt_segment(mesh: ImmediateMesh, start: Vector3, end: Vector3, width: float) -> void:
	var tangent := (end - start).normalized()
	var side := tangent.cross(Vector3.UP).normalized() * width
	var up := tangent.cross(side)
	for direction in [side, up]:
		for point in [start - direction, start + direction, end + direction, start - direction, end + direction, end - direction]:
			mesh.surface_add_vertex(point)

func thunder_sound(seed_value: int) -> AudioStreamWAV:
	var duration := 2.65
	var frames := roundi(SOUND_RATE * duration)
	var samples := PackedByteArray()
	samples.resize(frames * 2)
	var random := RandomNumberGenerator.new()
	random.seed = seed_value
	var rumble := 0.0
	var crack := 0.0
	for i in range(frames):
		var t := float(i) / SOUND_RATE
		var noise := random.randf_range(-1.0, 1.0)
		rumble = lerpf(rumble, noise, 0.055)
		crack = lerpf(crack, noise, 0.34)
		var tail := sin(PI * clampf(t / duration, 0.0, 1.0)) * exp(-t * 1.1)
		var attacks := (exp(-t * 14.0) + exp(-absf(t - 0.25) * 11.0) * 0.43) * minf(1.0, t * 85.0)
		var voice := clampf(rumble * tail * 3.3 + crack * attacks * 0.6, -0.95, 0.95)
		samples.encode_s16(i * 2, roundi(voice * 32767.0))
	var stream := AudioStreamWAV.new()
	stream.format = AudioStreamWAV.FORMAT_16_BITS
	stream.mix_rate = SOUND_RATE
	stream.data = samples
	return stream
