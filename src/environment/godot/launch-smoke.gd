extends SceneTree

const Stage = preload("res://launch.tscn")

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
	if not stage.hull or not stage.boat:
		fail("Launch did not load.")
		return
	stage.tick(Vector2.ZERO, 0.1)
	if stage.blocked or stage.clock != 0 or stage.hull.elapsed != 0:
		fail("The launch needs clear water and a stationary start.")
		return
	for i in 15:
		stage.tick(Vector2.UP, 1.0 / 60.0)
	if stage.hull.point.length() <= 0.0:
		fail("The launch did not move.")
		return
	stage.command(KEY_P)
	var frozen: float = stage.clock
	stage.tick(Vector2.UP, 0.05)
	if stage.clock != frozen or stage.hull.elapsed <= frozen:
		fail("Weather hold must leave the boat under power.")
		return
	stage.command(KEY_P)
	stage.command(KEY_R)
	if stage.takes.size() > 1:
		stage.command(KEY_T)
		if stage.sampler.profile.keyframes != stage.takes[1]:
			fail("The alternate weather take did not load.")
			return
		stage.command(KEY_T)
	if stage.hull.point != Vector2.ZERO or stage.hull.aboard or stage.clock:
		fail("Reset failed.")
		return
	print("GameBrain launch smoke passed.")
	quit()
