extends "res://environment.gd"

const Hull = preload("res://launch-physics.gd")
const Wake = preload("res://launch-wake.gd")
const Helm = preload("res://helm.gd")
const Offshore = preload("res://offshore.gdshader")

var helm := Helm.new()
var boat: Node3D
var raft: Node3D
var flare: MeshInstance3D
var sky_material: ShaderMaterial
var mission: Dictionary
var hull: Hull
var wake: Wake
var takes := []
var underway := false
var checking_channel := true
var blocked := false
var bearing := 0.0
var camera_height := 0.0
var motor := AudioStreamPlayer.new()
var bell := AudioStreamPlayer.new()
var sprays: Array[CPUParticles3D] = []

func _ready() -> void:
	super._ready()
	if not sampler or not view_camera:
		return
	mission = JSON.parse_string(FileAccess.get_file_as_string("res://launch.json"))
	takes.append(sampler.profile.keyframes)
	if FileAccess.file_exists("res://alternate-weather.json"):
		takes.append(JSON.parse_string(FileAccess.get_file_as_string("res://alternate-weather.json")))
		helm.alternate = true
	# Use the same raw or editor-imported glTF path as the terrain tiles.
	var loader := GeographicTerrain.new()
	boat = loader.read_tile("res://launch.glb")
	if not mission.rafts.is_empty():
		raft = loader.read_tile("res://raft.glb")
	loader.free()
	if not boat or (not mission.rafts.is_empty() and not raft):
		push_error("The boat models are missing or unreadable.")
		set_physics_process(false)
		return
	add_child(boat)
	apply_paint(boat)
	if raft:
		add_child(raft)
		apply_paint(raft)
		var gold := material(Helm.GOLD)
		gold.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		gold.disable_fog = true
		flare = box(self, Vector3.ONE * 0.78, gold, Vector3.ZERO)
		flare.rotation.z = PI / 4
	float_body.freeze = true
	float_body.hide()
	hud.hide()
	if flight_map:
		flight_map.hide()
	var overlay := CanvasLayer.new()
	add_child(overlay)
	overlay.add_child(helm)
	helm.command.connect(command)
	helm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var credit_button := hud.get_parent().get_node_or_null("TerrainCredits") as Button
	if credit_button:
		credit_button.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
		credit_button.offset_left = -162
		credit_button.offset_right = -16
		credit_button.offset_top = 93
		credit_button.offset_bottom = 133
		credit_button.focus_mode = Control.FOCUS_NONE
	setup_effects()
	reset_launch()
	print("GameBrain launch ready.")

func apply_paint(model: Node3D) -> void:
	# GLTFDocument preserves COLOR_0 but can leave the material flag off.
	for node in model.find_children("*", "MeshInstance3D", true, false):
		var paint := node.get_active_material(0) as StandardMaterial3D
		if paint:
			paint.vertex_color_use_as_albedo = true

func setup_water() -> void:
	super.setup_water()
	water_material.set_shader_parameter("piloting", true)
	if terrain:
		return
	for node in get_children():
		if node is MeshInstance3D and node.material_override == water_material:
			var sea := node.mesh as PlaneMesh
			sea.size = Vector2(2, 2)
			sea.subdivide_width = 279
			sea.subdivide_depth = 279
			node.ignore_occlusion_culling = true
			node.extra_cull_margin = 16384.0
	water_material.set_shader_parameter("offshore", true)
	view_camera.far = 2900
	if not storm:
		atmosphere.background_mode = Environment.BG_SKY
		atmosphere.sky = Sky.new()
		sky_material = ShaderMaterial.new()
		sky_material.shader = Offshore
		atmosphere.sky.sky_material = sky_material
		atmosphere.fog_sky_affect = 0.0
		atmosphere.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED

func setup_shore(seed_value: int) -> void:
	if terrain:
		super.setup_shore(seed_value)

func tone(loop: bool) -> AudioStreamWAV:
	var stream := AudioStreamWAV.new()
	stream.mix_rate = 16000
	stream.format = AudioStreamWAV.FORMAT_16_BITS
	var samples := PackedByteArray()
	samples.resize(16000)
	for i in 8000:
		var t := i / 16000.0
		var v: float
		if loop:
			v = sin(TAU * 58 * t + 0.5 * sin(TAU * 12 * t)) + 0.5 * sin(TAU * 116 * t) + 0.2 * sin(TAU * 174 * t)
		else:
			v = sin(TAU * 660 * t) * exp(-10 * t)
			if t > 0.1:
				v += sin(TAU * 990 * (t - 0.1)) * exp(-10 * (t - 0.1))
		samples.encode_s16(i * 2, roundi(v * 9600))
	stream.data = samples
	if loop:
		stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
		stream.loop_end = 8000
	return stream

func setup_effects() -> void:
	add_child(motor)
	add_child(bell)
	motor.stream = tone(true)
	motor.volume_db = -14
	bell.stream = tone(false)
	for side in [-1, 1]:
		var spray := CPUParticles3D.new()
		spray.mesh = SphereMesh.new()
		spray.material_override = material(Color("#cef9ff"))
		spray.lifetime = 0.63
		spray.amount = 110
		spray.scale_amount_min = 0.015
		spray.scale_amount_max = 0.066
		spray.gravity = Vector3.DOWN * 9.81
		spray.spread = 26
		spray.emitting = false
		spray.direction = Vector3(side, 1.4, 0.7)
		spray.position = Vector3(0.79 * side, -0.16, -0.67)
		boat.add_child(spray)
		sprays.append(spray)

func reset_launch() -> void:
	restart()
	hull = Hull.new(water_level, mission)
	if mission.get("moored", false):
		hull.heading = atan2(hull.rafts[0].x, -hull.rafts[0].y)
	wake = Wake.new(sampler)
	water_material.set_shader_parameter("wake_field", wake.texture)
	helm.hull = hull
	helm.pointers.clear()
	underway = false
	checking_channel = true
	blocked = false
	bearing = hull.heading
	camera_height = water_level
	for spray in sprays:
		spray.restart()
		spray.emitting = false
	motor.stop()
	bell.stop()

func _unhandled_key_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		command(event.physical_keycode)

func command(key: int) -> void:
	match key:
		KEY_R:
			reset_launch()
		KEY_V:
			helm.bow = not helm.bow
		KEY_P:
			helm.held = not helm.held
			holding = helm.held
		KEY_M:
			helm.sound = not helm.sound
			if not helm.sound:
				motor.stop()
				bell.stop()
		KEY_T:
			if helm.alternate:
				helm.take = 1 - helm.take
				sampler.profile.keyframes = takes[helm.take]
				reset_launch()

func afloat(point: Vector2) -> bool:
	if not water_bounds.grow(-0.7).has_point(point) or not terrain.loaded_at(point):
		return false
	var floor_height := maxf(terrain.ground_at(point.x, point.y), terrain.roof_at(point.x, point.y) if geography.has("city") else -INF)
	return is_finite(floor_height) and floor_height < water_level - 0.3 and (
		not sampler.regional_bed or sampler.regional_depth(point * Vector2(1, -1)) > 0.3)

func water(point: Vector2) -> float:
	return sampler.water(conditions, point * Vector2(1, -1))

func _physics_process(delta: float) -> void:
	tick((nav_input() + helm.steer()).limit_length(), delta)

func tick(input: Vector2, delta: float) -> void:
	if checking_channel:
		checking_channel = false
		if terrain and not hull.fits(Vector2.ZERO, hull.heading, afloat):
			hull.heading = PI / 2
			blocked = not hull.fits(Vector2.ZERO, hull.heading, afloat)
			bearing = hull.heading
		boat.visible = not blocked
	if underway and not holding:
		clock += delta
	update_environment(delta if underway and not holding else 0.0)
	underway = not blocked and (underway or input != Vector2.ZERO)
	if underway:
		var before := hull.aboard
		hull.advance(delta, input, conditions, water, afloat if terrain else Callable())
		wake.advance(hull, conditions.current, delta)
		if helm.sound:
			motor.pitch_scale = 0.84 + minf(hull.speed / 7.0, 2.1)
			if not motor.playing:
				motor.play()
			if before != hull.aboard:
				bell.play()
	boat.position = Vector3(hull.point.x, hull.y, hull.point.y)
	boat.rotation = Vector3(hull.pitch, -hull.heading, hull.roll)
	float_body.position = boat.position
	rain_node.position = Vector3(hull.point.x, water_level, hull.point.y)
	water_material.set_shader_parameter("water_focus", hull.point * Vector2(1, -1))
	water_material.set_shader_parameter("hull_motion", Vector4.ZERO)
	water_material.set_shader_parameter("wake_center", wake.centre)
	if sky_material:
		sky_material.set_shader_parameter("rain", minf(1, conditions.rain / 38.0))
		sky_material.set_shader_parameter("drift", conditions.wind_drift * Vector2(1, -1))
	for spray in sprays:
		spray.emitting = hull.speed > 3.5 and not hull.grounded
		spray.initial_velocity_max = minf(6, hull.speed * 0.36 + hull.impact * 0.04)
		spray.initial_velocity_min = spray.initial_velocity_max * 0.35
	follow(delta)
	guide()

func follow(delta: float) -> void:
	bearing = lerpf(bearing, hull.heading, 1 - exp(-7 * delta))
	camera_height = lerpf(camera_height, hull.y, 1 - exp(-3.2 * delta))
	var forward := Vector2.UP.rotated(bearing) * (-1 if helm.bow else 1)
	var narrow := get_viewport().get_visible_rect().size.aspect() < 0.9
	var eye := hull.point - forward * (12.3 if narrow else 9.6)
	var altitude := maxf(camera_height + 3.35, water(eye) + 1.35)
	if terrain:
		altitude = maxf(altitude, terrain.ground_at(eye.x, eye.y) + 1.3)
		if geography.has("city"):
			altitude = maxf(altitude, terrain.roof_at(eye.x, eye.y) + 1.3)
	view_camera.position = Vector3(eye.x, altitude, eye.y)
	var target := hull.point + forward * 3.0
	view_camera.look_at(Vector3(target.x, camera_height + 1.4, target.y))

func guide() -> void:
	var distance := INF
	if raft:
		raft.visible = hull.finished == 0
		flare.visible = raft.visible
		if raft.visible:
			var target := hull.rafts[hull.aboard]
			distance = target.distance_to(hull.point)
			raft.position = Vector3(target.x, water(target), target.y)
			raft.rotation.z = atan(water(target + Vector2.RIGHT * 0.5) - water(target + Vector2.LEFT * 0.5)) * 0.7
			raft.rotation.x = atan(water(target + Vector2.DOWN * 0.5) - water(target + Vector2.UP * 0.5)) * 0.7
			flare.position = raft.position + Vector3.UP * (4 + 0.3 * sin(hull.elapsed * 3))
			flare.rotation.y = hull.elapsed * 2
	if blocked:
		helm.hint = "Too shallow for the launch.\nChoose deeper water in Studio."
	elif hull.finished:
		helm.hint = "All crews safe in %.1f seconds\nReset to play again" % hull.finished
	elif not underway:
		helm.hint = "Use the arrows or WASD to steer.\nDown brakes and reverses."
		if raft:
			helm.hint = "Follow the gold arrow to each crew.\nSlow to %s m/s within %s m." % [String.num(mission.pickupSpeed, 2), String.num(mission.pickupRadius, 2)]
	elif hull.grounded:
		helm.hint = "Shallows or map edge. Reverse and turn."
	elif hull.alongside > 0:
		helm.hint = "Taking crew aboard…"
	elif distance < mission.pickupRadius + 9 and hull.transfer_speed() > mission.pickupSpeed:
		helm.hint = "Brake now · Hold ↓"
	else:
		helm.hint = ""
	helm.queue_redraw()
