extends Node3D

const Opening = preload("res://Opening.gd")
const Explorer = preload("res://Explorer.gd")
const Conditions = preload("res://Conditions.gd")
var opening := Opening.new()
var overlay := CanvasLayer.new()
var skip := Button.new()
var player := Explorer.new()
var weather := Conditions.new()
var data: Dictionary
var goal := 0
var summary := Label.new()
var hint := Label.new()
var flight: Button
var view: Button
var orbit: Camera3D
var marker := MeshInstance3D.new()
var observing := false
var switch_flight := false

func _ready() -> void:
	data = JSON.parse_string(FileAccess.get_file_as_string("res://world.json"))
	var land: MeshInstance3D = $Landscape.find_child("Terrain",true,false)
	land.create_trimesh_collision()
	var sea: MeshInstance3D = $Landscape.find_child("Water",true,false)
	orbit = $Landscape.find_children("*","Camera3D",true,false)[0]
	orbit.current = false
	add_trunks()
	add_child(weather)
	weather.setup(data,sea)
	add_child(player)
	player.setup(weather)
	player.restart(data)
	add_child(opening)
	opening.setup(data,weather)
	make_marker()
	make_hud()
	begin(true)

func add_trunks() -> void:
	var trees := StaticBody3D.new()
	trees.name = "TrunkCollisions"
	trees.collision_layer = 2
	add_child(trees)
	for entry in data.trunks:
		var shape := CollisionShape3D.new()
		var cylinder := CylinderShape3D.new()
		cylinder.radius = .052*entry[3]
		cylinder.height = entry[3]*.74
		shape.shape = cylinder
		shape.position = Vector3(entry[0],entry[1]+cylinder.height*.5,entry[2])
		trees.add_child(shape)

func make_marker() -> void:
	var ring := TorusMesh.new()
	ring.inner_radius = 1.52
	ring.outer_radius = 1.78
	var glow := StandardMaterial3D.new()
	glow.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	glow.albedo_color = Color("f8c96b")
	ring.material = glow
	marker.mesh = ring
	marker.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(marker)

func button(row: BoxContainer,title: String,fn: Callable) -> Button:
	var node := Button.new()
	node.text = title
	node.custom_minimum_size = Vector2(118,54)
	node.pressed.connect(fn)
	row.add_child(node)
	return node

func make_hud() -> void:
	add_child(overlay)
	var panel := PanelContainer.new()
	overlay.add_child(panel)
	panel.position = Vector2(20,20)
	var group := VBoxContainer.new()
	panel.add_child(group)
	group.add_child(summary)
	summary.add_theme_font_size_override("font_size",22)
	group.add_child(hint)
	var row := HBoxContainer.new()
	group.add_child(row)
	button(row,"Face stop · G",face)
	flight = button(row,"Fly · F",toggle_flight)
	view = button(row,"View · V",toggle_view)
	button(row,"Restart · R",restart)
	if not opening.frames.is_empty():
		button(row,"Replay · P",begin.bind(false))
	var movie := CanvasLayer.new()
	add_child(movie)
	movie.add_child(skip)
	skip.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	skip.offset_left = -238
	skip.offset_right = -22
	skip.offset_top = -78
	skip.offset_bottom = -22
	skip.pressed.connect(finish_opening)

func begin(first_run: bool) -> void:
	switch_flight = false
	player.clear_touch()
	opening.play(first_run)
	if opening.running:
		overlay.hide()
		marker.hide()
		skip.show()
		skip.text = "Skip · Space"
	else:
		skip.hide()
		refresh()

func finish_opening() -> void:
	opening.finish(orbit if observing else player.camera)
	player.clear_touch()
	skip.hide()
	overlay.show()
	refresh()

func point() -> Vector3:
	var p: Array = data.stops[goal].point
	return Vector3(p[0],maxf(p[1],weather.level),p[2])

func face() -> void:
	if observing:
		toggle_view()
	if goal >= data.stops.size():
		return
	var diff := point()+Vector3.UP-player.camera.global_position
	player.rotation.y = atan2(-diff.x,-diff.z)
	player.camera.rotation.x = clampf(atan2(diff.y,Vector2(diff.x,diff.z).length()),-1.04,.67)

func toggle_flight() -> void:
	if observing:
		toggle_view()
	switch_flight = true

func toggle_view() -> void:
	observing = not observing
	player.clear_touch()
	switch_flight = false
	if observing:
		orbit.make_current()
	else:
		player.camera.make_current()

func restart() -> void:
	if observing:
		toggle_view()
	switch_flight = false
	goal = 0
	weather.update(data.clock-weather.clock,Vector3.ZERO)
	player.restart(data)
	begin(true)

# A release over a HUD control must still end a drag started in the world.
func _input(event: InputEvent) -> void:
	if opening.running and event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_SPACE or event.physical_keycode == KEY_P:
			finish_opening()
			get_viewport().set_input_as_handled()
	if event is InputEventScreenTouch and not event.pressed:
		player.input(event)

func _unhandled_input(event: InputEvent) -> void:
	if opening.running:
		if event is InputEventKey and event.physical_keycode == KEY_ESCAPE:
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		return
	if event is InputEventKey and event.pressed and not event.echo:
		match event.physical_keycode:
			KEY_ESCAPE: Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
			KEY_F: toggle_flight()
			KEY_V: toggle_view()
			KEY_G: face()
			KEY_R: restart()
			KEY_P:
				if not opening.frames.is_empty():
					begin(false)
	elif event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if event.device != InputEvent.DEVICE_ID_EMULATION:
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	if not observing:
		player.input(event)

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_WINDOW_FOCUS_OUT:
		player.clear_touch()
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func _physics_process(delta: float) -> void:
	if opening.running:
		if opening.advance(delta):
			finish_opening()
		else:
			skip.text = "Shot %d   ·   Skip (Space)" % int(opening.frames[opening.index].shot)
		return
	var camera := orbit if observing else player.camera
	weather.update(delta,camera.global_position)
	if not observing:
		if switch_flight:
			switch_flight = false
			player.change_flight()
		player.travel(delta)
		if goal < data.stops.size():
			var target := point()
			if player.horizontal().distance_to(Vector2(target.x,target.z)) <= 11.0:
				goal += 1
	refresh()

func refresh() -> void:
	view.text = "Resume · V" if observing else "View · V"
	flight.text = "Land · F" if player.flying else "Fly · F"
	marker.visible = goal < data.stops.size() and not observing
	var mode := "Fly" if player.flying else "Swim" if player.swimming else "Walk"
	hint.text = "  WASD move   ·   Arrows look   ·   Shift boost   ·   Esc cursor  "
	if not player.blocked.is_empty():
		hint.text = "  "+player.blocked
	if observing:
		summary.text = "  Studio view"
	elif goal == data.stops.size():
		summary.text = "  All three stops reached   ·   "+mode
	else:
		marker.position = point()+Vector3.UP*(4.+.25*sin(weather.clock*2.0))
		var diff := marker.position-player.camera.global_position
		var meters := Vector2(diff.x,diff.z).length()
		var turn := wrapf(atan2(diff.x,-diff.z)+player.rotation.y,-PI,PI)
		var heading := "Ahead" if absf(turn)<.16 else ("Left" if turn<0 else "Right")
		summary.text = "  %s  ·  %d/3 %s  ·  %s %d m  " % [mode,goal+1,data.stops[goal].name,heading,roundi(meters)]
