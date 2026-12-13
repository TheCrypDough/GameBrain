extends SceneTree

# Drive the exported PCK with the same observable cues as the browser test.
func _initialize() -> void:
	run.call_deferred()

func run() -> void:
	var stage = load("res://launch.tscn").instantiate()
	root.add_child(stage)
	stage.set_physics_process(false)
	await physics_frame
	stage.tick(Vector2.ZERO, 0.1)
	var h = stage.hull
	var result := {}
	if stage.terrain and h.rafts.is_empty():
		h.heading = PI / 2
		for i in 180:
			stage.tick(Vector2.UP, 1.0 / 30)
			# The renderer requests nearby tiles in _process, outside tick().
			if i % 12 == 0:
				await process_frame
			if h.grounded:
				break
		result.bank = h.point.x
		result.stopped = h.grounded
		# Let the slower wake catch the grounded bow and reach the bank.
		for i in 60:
			stage.tick(Vector2.ZERO, 1.0 / 30)
		var wake = stage.wake
		result.dry = 0
		result.leaks = 0
		result.wet = 0
		result.breakers = 0
		for row in wake.N:
			for col in wake.N:
				var p: Vector2 = wake.centre + Vector2(col - wake.HALF, row - wake.HALF) * wake.DX
				var cell: int = row * wake.N + col
				var active: bool = wake.pixels[cell * 2] != 128 or wake.pixels[cell * 2 + 1] > 0
				var depth: float = stage.sampler.regional_depth(Vector2(p.x, -p.y))
				if depth <= 0:
					result.dry += 1
					if active:
						result.leaks += 1
				elif active:
					result.wet += 1
					if depth < 0.08 and wake.pixels[cell * 2 + 1] > 5:
						result.breakers += 1
		for i in 300:
			stage.tick(Vector2.DOWN, 1.0 / 30)
			if i % 12 == 0:
				await process_frame
			if h.point.x < -40 or (h.grounded and h.point.x < 0):
				break
		result.west = h.point.x
		result.rafts = h.rafts.size()
	else:
		stage.command(KEY_M)
		for i in 120:
			stage.tick(Vector2.UP if i < 90 else Vector2.RIGHT, 1.0 / 60)
			if i == 0:
				await process_frame
		result.motion = [h.point.x, h.point.y, h.y, h.pitch, h.roll, h.heading, h.speed, h.rafts[0].x, h.rafts[0].y]
		result.motor = stage.motor.playing
		result.foam = stage.wake.foam.count(0.0) < 97 * 97 - 50
		stage.command(KEY_V)
		stage.tick(Vector2.ZERO, 0.0)
		result.bow = stage.view_camera.position.z < h.point.y
		stage.command(KEY_V)
		stage.command(KEY_R)
		h = stage.hull
		result.cleared = stage.wake.foam.count(0.0) == 97 * 97 and not stage.motor.playing
		result.crews = [0]
		var anchors: Array = h.rafts.duplicate()
		for i in 1800:
			var offset: Vector2 = h.rafts[h.aboard] - h.point
			var angle := wrapf(offset.angle() + PI / 2 - h.heading, -PI, PI)
			var distance := offset.length()
			var input := Vector2.ZERO
			if distance > 5 and absf(angle) > 0.14:
				input.x = signf(angle)
			var target := 0.0 if distance <= 5 else 1.2 if absf(angle) > 0.68 else clampf((distance - 3) * 0.9, 2.5, 11)
			var speed: float = h.velocity.length() if stage.terrain else h.speed
			if speed < target - 0.45:
				input.y = -1
			elif speed > target + 1.45:
				input.y = 1
			stage.tick(input.limit_length(), 1.0 / 30)
			if stage.terrain and i % 12 == 0:
				await process_frame
			if result.crews.back() != h.aboard:
				result.crews.append(h.aboard)
				await process_frame
			if h.finished > 0:
				break
		result.finish = h.finished
		result.moored = anchors == h.rafts
		result.visible = stage.raft.visible
		stage.command(KEY_R)
		result.restore = stage.hull.aboard == 0 and stage.hull.point == Vector2.ZERO
		if stage.helm.alternate:
			stage.command(KEY_T)
			stage.tick(Vector2.ZERO, 0.1)
			result.alternate = stage.conditions.rain
	print("LAUNCH_RESULT ", JSON.stringify(result))
	# Give the audio mixer a chance to release the last pickup chime.
	await create_timer(0.5).timeout
	quit()
