extends SceneTree

func _initialize() -> void:
	call_deferred("run")

func run() -> void:
	var world = load("res://World.tscn").instantiate()
	root.add_child(world)
	world.set_physics_process(false)
	var weather = world.weather
	assert(world.opening.running and weather.snow and not weather.drops)
	assert(weather.snow.mesh.surface_get_array_len(0) == 12288)
	assert(weather.state.rain == 0 and weather.clock == 4)
	var effect: ShaderMaterial = weather.snow.effect
	var first: Vector2 = effect.get_shader_parameter("wind_travel")
	assert(first.y < -40.0 and first.x == 0)
	world.opening.seek(48)
	assert(weather.clock == 6)
	assert(effect.get_shader_parameter("wind_travel").y < first.y)
	world.opening.seek(0)
	assert(effect.get_shader_parameter("wind_travel") == first)
	if DisplayServer.get_name() != "headless":
		# Nothing else moves. Check real snow pixels, independent of setup data.
		await RenderingServer.frame_post_draw
		var snow := root.get_texture().get_image()
		weather.snow.hide()
		await RenderingServer.frame_post_draw
		var clear := root.get_texture().get_image()
		weather.snow.show()
		await RenderingServer.frame_post_draw
		var again := root.get_texture().get_image()
		assert(snow.get_data() == again.get_data())
		var diff := 0
		for y in range(0, snow.get_height(), 2):
			for x in range(0, snow.get_width(), 2):
				var change := snow.get_pixel(x, y) - clear.get_pixel(x, y)
				if maxf(change.r, maxf(change.g, change.b)) > .08:
					diff += 1
		print("Snow samples ", diff)
		assert(diff >= 30, str(diff))
	world.finish_opening()
	assert(not world.opening.running and weather.clock == 8)
	var after_skip: Vector2 = effect.get_shader_parameter("wind_travel")
	world.restart()
	assert(effect.get_shader_parameter("wind_travel") == first)
	world.opening.seek(95)
	world._physics_process(4.0)
	assert(not world.opening.running and weather.clock == 8)
	assert(effect.get_shader_parameter("wind_travel") == after_skip)
	world.queue_free()
	await process_frame
	print("Snow at the cut")
	quit()
