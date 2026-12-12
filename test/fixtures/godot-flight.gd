extends SceneTree

func _initialize() -> void:
	run.call_deferred()

func keyboard(pressed: bool) -> void:
	for code in [KEY_W, KEY_D]:
		var event := InputEventKey.new()
		event.physical_keycode = code
		event.pressed = pressed
		Input.parse_input_event(event)
	Input.flush_buffered_events()

func run() -> void:
	var stage = load("res://flight-game.tscn").instantiate()
	root.add_child(stage)
	stage.set_physics_process(false)
	stage.play()
	var down: Button = stage.arrows.find_key(Vector2.DOWN)
	down.toggle_mode = true
	down.button_pressed = true
	keyboard(true)
	stage._physics_process(0.25)
	keyboard(false)
	down.button_pressed = false
	if stage.run.point.x <= 0.0 or absf(stage.run.point.y) > 0.0001:
		printerr("W and the down pad should cancel while D steers due east.")
		quit(1)
		return
	stage.switch_weather()
	stage.play()
	stage.run.advance(Vector2.LEFT, Vector2.ZERO, float(stage.course.seconds) + 1.0, null)
	stage.tick(Vector2.ZERO, 0.05)
	if stage.run.status != "expired" or not stage.best.is_empty() or not stage.in_menu:
		printerr("Missing the route must time out without a score.")
		quit(1)
		return
	stage.play()
	while stage.run.status in ["ready", "running"]:
		var delta: Vector2 = stage.run.gates[stage.run.reached] - stage.run.point
		stage.tick(delta.normalized(), 0.05)
	if not stage.best.has(1) or stage.best.has(0):
		printerr("The run must count for the alternate weather take only.")
		quit(1)
		return
	print("FLIGHT_ALTERNATE " + JSON.stringify({"beacons": stage.run.reached, "elapsed": stage.run.elapsed, "result": stage.run.status}))
	quit()
