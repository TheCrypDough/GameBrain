extends "res://environment.gd"

const Rules = preload("res://flight-rules.gd")
const GOLD := Color("#ffcf70")
const MINT := Color("#84f4dd")
const INK := Color("#081f2b")
const MOVES := {
	Vector2.UP: [KEY_W, KEY_UP], Vector2.DOWN: [KEY_S, KEY_DOWN],
	Vector2.LEFT: [KEY_A, KEY_LEFT], Vector2.RIGHT: [KEY_D, KEY_RIGHT]
}

class Radar extends Control:
	var run: Rules
	var relief: Texture2D

	func _draw() -> void:
		if not run:
			return
		var span := run.high - run.low
		var ratio := minf((size.x - 24.0) / span.x, (size.y - 24.0) / span.y)
		var origin := (size - span * ratio) * 0.5
		var shift := origin + Vector2(-run.low.x, run.high.y) * ratio
		draw_rect(Rect2(Vector2.ZERO, size), Color("#08222eee"))
		var area := Rect2(origin, span * ratio)
		if relief:
			draw_texture_rect(relief, area, false)
		else:
			draw_rect(area, Color("#205266"))
		var last := shift
		for gate in run.gates:
			var target := shift + Vector2(gate.x, -gate.y) * ratio
			draw_line(last, target, GOLD, 2.0, true)
			last = target
		for i in run.gates.size():
			var gate := run.gates[i]
			var target := shift + Vector2(gate.x, -gate.y) * ratio
			draw_circle(target, 6.0 if i == run.reached else 4.0, MINT if i < run.reached else GOLD if i == run.reached else Color.WHITE)
		var pilot := shift + Vector2(run.point.x, -run.point.y) * ratio
		draw_circle(pilot, 6.0, INK)
		draw_circle(pilot, 4.0, MINT)

var course: Dictionary
var run: Rules
var takes: Array = []
var take := 0
var best := {}
var racing := false
var in_menu := false
var radius: float
var aircraft := Node3D.new()
var beacon := Node3D.new()
var rotors: Array[Node3D] = []
var overlay := CanvasLayer.new()
var menu := PanelContainer.new()
var headline := Label.new()
var detail := Label.new()
var record := Label.new()
var play_button := Button.new()
var retry := Button.new()
var change := Button.new()
var enter := Button.new()
var strip := PanelContainer.new()
var score := Label.new()
var bearing := Label.new()
var radar := Radar.new()
var pad := Control.new()
var arrows := {}
var initial_fov: float

func _ready() -> void:
	super._ready()
	if not sampler or not view_camera:
		return
	course = JSON.parse_string(FileAccess.get_file_as_string("res://flight-course.json"))
	radius = float(course.radius)
	initial_fov = view_camera.fov
	takes.append(sampler.profile.keyframes)
	if FileAccess.file_exists("res://alternate-weather.json"):
		takes.append(JSON.parse_string(FileAccess.get_file_as_string("res://alternate-weather.json")))
	create_models()
	create_interface()
	prepare()
	print("GameBrain flight course ready.")

func paint(color: Color) -> StandardMaterial3D:
	var result := material(color)
	result.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	result.disable_fog = true
	return result

func ring(parent: Node3D, inner: float, outer: float, surface: Material, height: float) -> void:
	var mesh := TorusMesh.new()
	mesh.inner_radius = inner
	mesh.outer_radius = outer
	mesh_object(parent, mesh, surface, Vector3.UP * height)

func create_models() -> void:
	add_child(aircraft)
	add_child(beacon)
	aircraft.scale = Vector3.ONE * radius * 0.35
	beacon.scale = Vector3.ONE * radius
	var tangerine := paint(Color("#ff753c"))
	var shell := paint(Color("#fff1d3"))
	var dark := paint(INK)
	var light := paint(MINT)
	var hull := mesh_object(aircraft, SphereMesh.new(), tangerine, Vector3.ZERO)
	hull.scale = Vector3(0.58, 0.46, 1.62)
	var canopy := mesh_object(aircraft, SphereMesh.new(), dark, Vector3(0.0, 0.12, -0.27))
	canopy.scale = Vector3(0.5, 0.4, 0.86)
	box(aircraft, Vector3(1.35, 0.14, 0.22), shell, Vector3.ZERO)
	for side in [-1.0, 1.0]:
		var duct := Node3D.new()
		aircraft.add_child(duct)
		duct.position.x = side * 0.71
		ring(duct, 0.31, 0.45, dark, 0.0)
		ring(duct, 0.35, 0.41, shell, 0.065)
		rotors.append(box(duct, Vector3(0.68, 0.04, 0.08), shell, Vector3.ZERO))
		mesh_object(duct, SphereMesh.new(), light, Vector3.UP * 0.04).scale = Vector3.ONE * 0.18
		var fin := box(aircraft, Vector3(0.075, 0.33, 0.3), tangerine, Vector3(side * 0.2, 0.17, 0.59))
		fin.rotation = Vector3(0.45, 0, -side * 0.32)
	ring(beacon, 0.95, 1.05, paint(GOLD), 0.0)
	var glow := paint(Color("#ffbb3436"))
	glow.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	glow.cull_mode = BaseMaterial3D.CULL_DISABLED
	var column := CylinderMesh.new()
	column.top_radius = 1.0
	column.bottom_radius = 1.0
	column.height = 2.4
	column.cap_top = false
	column.cap_bottom = false
	mesh_object(beacon, column, glow, Vector3.ZERO)
	box(beacon, Vector3.ONE * 0.32, paint(GOLD), Vector3.ZERO).rotation = Vector3(0.7, 0, 0.7)

func card(parent: PanelContainer, padding: int) -> void:
	var style := StyleBoxFlat.new()
	style.bg_color = Color("#061e2af4")
	style.set_corner_radius_all(13)
	style.set_content_margin_all(padding)
	parent.add_theme_stylebox_override("panel", style)
	overlay.add_child(parent)

func text_line(parent: Control, item: Label, font_size: int, color: Color, wrap := false) -> void:
	item.add_theme_color_override("font_color", color)
	item.add_theme_font_size_override("font_size", font_size)
	if wrap:
		item.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(item)

func action(parent: Node, item: Button, title: String, handler: Callable) -> void:
	item.text = title
	item.custom_minimum_size.y = 43.0
	item.focus_mode = Control.FOCUS_NONE
	item.pressed.connect(handler)
	parent.add_child(item)

func create_interface() -> void:
	overlay.layer = 2
	add_child(overlay)
	card(menu, 19)
	var layout := VBoxContainer.new()
	menu.add_child(layout)
	layout.add_theme_constant_override("separation", 9)
	var tag := Label.new()
	text_line(layout, tag, 13, MINT)
	tag.text = "FLIGHT TIME TRIAL  /  " + {"normal": "STANDARD", "easy": "RELAXED", "expert": "EXPERT"}[course.pace]
	text_line(layout, headline, 26, Color.WHITE, true)
	text_line(layout, detail, 16, Color("#dbebee"), true)
	text_line(layout, record, 14, GOLD)
	action(layout, play_button, "Start flight", play)
	play_button.add_theme_color_override("font_color", GOLD)
	action(layout, retry, "Restart", restart_trial)
	action(layout, change, "Switch weather", switch_weather)
	change.visible = takes.size() > 1
	action(layout, Button.new(), "Explore world", explore)
	action(overlay, enter, "Flight time trial", prepare)
	enter.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	enter.offset_left = -159
	enter.offset_right = -12
	enter.offset_top = -64
	enter.offset_bottom = -20
	card(strip, 10)
	var row := HBoxContainer.new()
	strip.add_child(row)
	var readout := VBoxContainer.new()
	row.add_child(readout)
	readout.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text_line(readout, score, 16, MINT)
	text_line(readout, bearing, 16, GOLD)
	action(row, Button.new(), "Pause", pause_trial)
	overlay.add_child(radar)
	radar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if flight_map:
		radar.relief = flight_map.relief.texture
	overlay.add_child(pad)
	pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for direction in [Vector2.UP, Vector2.LEFT, Vector2.DOWN, Vector2.RIGHT]:
		var key := Button.new()
		key.text = {Vector2.UP: "↑", Vector2.LEFT: "←", Vector2.DOWN: "↓", Vector2.RIGHT: "→"}[direction]
		key.add_theme_font_size_override("font_size", 23)
		key.focus_mode = Control.FOCUS_NONE
		key.size = Vector2(49, 49)
		key.position = (Vector2(1, 0) if direction == Vector2.UP else Vector2(1 + direction.x, 1)) * 52.0
		pad.add_child(key)
		arrows[key] = direction
	get_viewport().size_changed.connect(position_interface)
	menu.minimum_size_changed.connect(position_interface, CONNECT_DEFERRED)
	position_interface()

func position_interface() -> void:
	var extent := get_viewport().get_visible_rect().size
	menu.size = Vector2(minf(340, extent.x - 24), 0)
	menu.position = Vector2(0.06 * extent.x if extent.x > 740 else (extent.x - menu.size.x) / 2.0,
		maxf(12.0, (extent.y - menu.size.y) * (0.48 if extent.x > 740 else 0.12)))
	strip.size = Vector2(minf(460, extent.x - 18), 0)
	strip.position = Vector2((extent.x - strip.size.x) * 0.5, 12)
	radar.size = Vector2(194, 127) if extent.x > 600 else Vector2(144, 103)
	radar.position = extent - radar.size - Vector2(12, 14)
	pad.position = Vector2(12, extent.y - 115)

func prepare() -> void:
	if not paused_motion.is_empty():
		return
	racing = true
	holding = true
	flyover = true
	inspect_cape = false
	view_camera.fov = 59.0
	atmosphere.ambient_light_energy = 0.36
	float_body.freeze = true
	float_body.hide()
	hud.get_parent().hide()
	if flight_map:
		flight_map.hide()
	enter.hide()
	aircraft.show()
	beacon.show()
	radar.show()
	sampler.profile.keyframes = takes[take]
	run = Rules.new(course)
	radar.run = run
	aircraft.rotation = Vector3.ZERO
	restart()
	view_camera.position = Vector3(0, water_level + radius * 6, radius * 2.7)
	show_menu(str(course.title), "Fly through %d gold beacons in order. Cover %d m in %d seconds using WASD, arrows or the pad. Watch the crosswind." % [
		run.gates.size(), roundi(course.distance), int(course.seconds)], "Start flight")

func switch_weather() -> void:
	take = 1 - take
	prepare()

func show_menu(title: String, message: String, command: String, resume := false) -> void:
	in_menu = true
	holding = true
	menu.show()
	strip.hide()
	pad.hide()
	headline.text = title
	detail.text = message
	record.text = "Session best   %.1f s" % best[take] if best.has(take) else ""
	record.visible = best.has(take)
	play_button.text = command
	retry.visible = resume
	change.visible = takes.size() > 1 and not resume
	change.text = "Use alternate weather" if take == 0 else "Use main weather"
	position_interface()

func play() -> void:
	if run.status in ["finished", "expired"]:
		prepare()
	in_menu = false
	menu.hide()
	strip.show()
	pad.show()

func restart_trial() -> void:
	prepare()
	play()

func pause_trial() -> void:
	if racing and not in_menu:
		show_menu("Flight paused", "%d of %d beacons   ·   %.1f s left" % [run.reached, run.gates.size(), float(course.seconds) - run.elapsed], "Resume", true)

func explore() -> void:
	racing = false
	menu.hide()
	strip.hide()
	pad.hide()
	radar.hide()
	aircraft.hide()
	beacon.hide()
	enter.show()
	hud.get_parent().show()
	float_body.show()
	float_body.freeze = false
	holding = false
	if flight_map:
		flight_map.show()
	view_camera.fov = initial_fov
	atmosphere.ambient_light_energy = 0.55
	return_to_buoy()
	restart()

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT:
		pause_trial()

func _unhandled_key_input(event: InputEvent) -> void:
	if not racing:
		super._unhandled_key_input(event)
		return
	if event is InputEventKey and event.pressed and not event.echo:
		match event.physical_keycode:
			KEY_R:
				restart_trial()
			KEY_ESCAPE, KEY_P:
				if in_menu and retry.visible:
					play()
				else:
					pause_trial()
			KEY_ENTER, KEY_SPACE:
				if in_menu:
					play()

func _process(delta: float) -> void:
	if not racing:
		super._process(delta)
	elif terrain:
		var focus := Vector2(run.point.x, -run.point.y)
		terrain.update_visible_tiles(focus, radius * 10.0)

func _physics_process(delta: float) -> void:
	if not racing:
		super._physics_process(delta)
		return
	var input := Vector2.ZERO
	for button in arrows:
		var direction: Vector2 = arrows[button]
		var keys: Array = MOVES[direction]
		if button.button_pressed or Input.is_physical_key_pressed(keys[0]) or Input.is_physical_key_pressed(keys[1]):
			input += direction
	tick(Vector2(input.x, -input.y), delta)

func tick(steer: Vector2, delta: float) -> void:
	var wind := sampler.wind_at(sampler.sample(run.elapsed), run.point)
	var previous := run.elapsed
	if not in_menu:
		run.advance(steer, wind, delta, terrain)
		if run.status == "finished":
			best[take] = minf(float(best.get(take, INF)), run.elapsed)
			show_menu("Course complete", "All %d beacons in %.1f s. You had %.1f s to spare." % [
				run.reached, run.elapsed, float(course.seconds) - run.elapsed], "Fly again")
		elif run.status == "expired":
			show_menu("Time’s up", "%d of %d beacons reached. Try turning just before each beacon." % [run.reached, run.gates.size()], "Try again")
	clock = run.elapsed
	# The flight clock drives the sampler directly. Do not enqueue thunder on a headless worker.
	holding = in_menu or run.waiting or run.status == "ready" or DisplayServer.get_name() == "headless"
	update_view(delta)
	update_environment(run.elapsed - previous)
	sunlight.light_energy *= 0.58
	var distance := view_camera.position.distance_to(aircraft.position)
	atmosphere.fog_depth_begin += distance
	atmosphere.fog_depth_end += distance + 3.0 * radius
	if sampler.regional_bed:
		water_material.set_shader_parameter("water_focus", run.point)
	if not in_menu:
		score.text = "%d/%d   ·   %.1f s left   ·   %.1f m/s" % [run.reached, run.gates.size(), float(course.seconds) - clock, run.velocity.length()]
		var span := run.gates[run.reached] - run.point
		bearing.text = "%s  %d m   ·   Wind %s %.1f m/s" % [compass(span), ceili(span.length()), compass(wind), wind.length()]
		if run.waiting:
			bearing.text = "Terrain unavailable" if terrain.unavailable_tiles else "Loading   ·   Clock paused"
		elif run.status == "ready":
			bearing.text = "%s  Steer to start the clock" % compass(span)
	radar.queue_redraw()

func compass(vector: Vector2) -> String:
	return ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"][posmod(roundi(atan2(vector.x, vector.y) * 4.0 / PI), 8)]

func altitude(point: Vector2) -> float:
	var level := water_level
	if terrain:
		level = maxf(level, terrain.ground_at(point.x, -point.y))
		if geography.has("city"):
			level = maxf(level, terrain.roof_at(point.x, -point.y))
	return level + maxf(2.5, radius * 1.35)

func update_view(delta: float) -> void:
	var height := altitude(run.point)
	if run.elapsed > 0:
		height = maxf(height, aircraft.position.y - delta * 3.0 * radius)
	aircraft.position = Vector3(run.point.x, height, -run.point.y)
	if run.velocity.length() > float(course.speed) * 0.05:
		var heading := -atan2(run.velocity.x, run.velocity.y)
		aircraft.rotation.z = sin(heading - aircraft.rotation.y) * 0.35
		aircraft.rotation.y = lerp_angle(aircraft.rotation.y, heading, minf(1.0, delta * 9.0))
	aircraft.rotation.x = -0.2 * run.velocity.length() / float(course.speed)
	rotors[0].rotation.y = clock * 42.0
	rotors[1].rotation.y = -clock * 42.0
	beacon.visible = run.reached < run.gates.size()
	if beacon.visible:
		var target := run.gates[run.reached]
		beacon.position = Vector3(target.x, altitude(target), -target.y)
		beacon.rotation.y = clock * 3.0
	var viewport := get_viewport().get_visible_rect().size
	var zoom := radius * maxf(1.0, 0.72 * viewport.y / maxf(1, viewport.x))
	if in_menu and run.status == "ready" and viewport.x > viewport.y:
		view_camera.position = aircraft.position + Vector3(-2, 2.65, 2.25) * zoom
		view_camera.look_at(aircraft.position + Vector3.FORWARD * 2.25 * zoom)
	else:
		view_camera.position = aircraft.position + Vector3(0, 5, 2.7) * zoom
		view_camera.look_at(aircraft.position + Vector3.FORWARD * 0.6 * zoom)
