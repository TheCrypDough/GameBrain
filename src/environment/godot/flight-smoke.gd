extends SceneTree

const Stage = preload("res://flight-game.tscn")

func _initialize() -> void:
	run.call_deferred()

func fail(message: String) -> void:
	printerr(message)
	quit(1)

func run() -> void:
	var stage = Stage.instantiate()
	root.add_child(stage)
	stage.set_physics_process(false)
	await physics_frame
	if not stage.racing or not stage.in_menu:
		fail("The flight project did not reach its start screen.")
		return
	stage.play()
	stage.tick(Vector2.ZERO, 0.25)
	if stage.run.status != "ready" or stage.run.elapsed != 0:
		fail("The clock moved before the first steering input.")
		return
	var first: Vector2 = stage.run.gates[0].normalized()
	for _i in 30:
		stage.tick(first, 1.0 / 60.0)
	if stage.run.point.length() <= 0.0:
		fail("The aircraft did not move.")
		return
	stage.pause_trial()
	var elapsed: float = stage.run.elapsed
	stage.tick(first, 0.2)
	if stage.run.elapsed != elapsed:
		fail("The paused trial advanced.")
		return
	stage.explore()
	if not stage.float_body.visible or stage.racing:
		fail("The explorer did not resume.")
		return
	stage.prepare()
	if stage.takes.size() > 1:
		stage.switch_weather()
		if stage.sampler.profile.keyframes != stage.takes[1]:
			fail("Alternate weather did not load.")
			return
		stage.switch_weather()
	stage.play()
	var waited := 0
	while stage.run.status in ["ready", "running"]:
		var leg: Vector2 = stage.run.gates[stage.run.reached] - stage.run.point
		stage.tick(leg.normalized(), 1.0 / 20.0)
		if stage.run.waiting:
			waited += 1
			if waited > 1200:
				fail("Timed out loading the route.")
				return
			await process_frame
			await physics_frame
		elif int(stage.run.elapsed * 20) % 10 == 0:
			await process_frame
	if stage.run.status != "finished" or not stage.best.has(0):
		fail("The trial did not finish.")
		return
	print("GAMEBRAIN_FLIGHT " + JSON.stringify({"beacons": stage.run.reached, "elapsed": stage.run.elapsed,
		"takes": stage.takes.size(), "title": stage.course.title, "result": stage.run.status}))
	quit()
