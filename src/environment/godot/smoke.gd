extends SceneTree

const Stage = preload("res://environment.tscn")

func _initialize() -> void:
	run.call_deferred()

func fail(message: String) -> void:
	printerr(message)
	quit(1)

func run() -> void:
	var stage = Stage.instantiate()
	root.add_child(stage)
	if stage.sampler == null:
		fail("The environment profile could not be opened.")
		return
	stage.holding = true
	var initial_x: float = stage.float_body.position.x
	for i in range(150):
		await physics_frame
	var settled: Vector3 = stage.float_body.position
	var water: float = stage.sampler.water(stage.conditions, Vector2(settled.x, -settled.z))
	if not is_finite(settled.y) or absf(settled.y - water) > 1.9:
		fail("The simulated buoy did not settle near the sampled water surface.")
		return
	var placement_proof := {}
	if stage.terrain:
		var ground: float = stage.terrain.ground_at(0.0, 0.0)
		if not is_finite(ground) or ground >= stage.water_level:
			fail("The mapped buoy has no submerged terrain below its launch.")
			return
		placement_proof = {"launchGroundUp": ground, "reeds": stage.reeds.size(),
			"terrainColliders": stage.terrain.terrain_count, "buildingColliders": stage.terrain.building_count,
			"buoyCollisionMask": stage.float_body.collision_mask}
		var recipe_sha: String = stage.geography.terrain.get("recipeSha256", "")
		if not recipe_sha.is_empty():
			if FileAccess.get_sha256("res://terrain-recipe.json") != recipe_sha:
				fail("The generated terrain recipe is missing or differs from the saved geography.")
				return
			placement_proof["recipeSha256"] = recipe_sha
		var neighbors: Array = stage.geography.get("landscape", {}).get("neighbors", [])
		var checked_records := []
		for tile in neighbors:
			if FileAccess.get_sha256("res://" + str(tile.record)) != tile.recordSha256:
				fail("A companion terrain receipt is missing or differs from the saved geography.")
				return
			if tile.has("recipe") and FileAccess.get_sha256("res://" + str(tile.recipe)) != tile.recipeSha256:
				fail("A companion terrain recipe is missing or differs from the saved geography.")
				return
			checked_records.push_back(tile.recordSha256)
		if not checked_records.is_empty():
			placement_proof["companionReceipts"] = checked_records
	var sample_output := []
	var end: float = stage.sampler.profile.keyframes.back().at
	for timestamp in [0.0, end * 0.145, end * 0.3, end * 0.7, end, end + 9.0]:
		var state: Dictionary = stage.sampler.sample(timestamp)
		var wind: Vector2 = state.wind
		var drift: Vector2 = state.drift
		sample_output.append([timestamp, wind.x, wind.y, state.rain, state.visibility, state.wave_height, drift.x, drift.y,
			stage.sampler.water(state, Vector2(-1.5, 2.0)), state.wind_chop])
	var peak: Dictionary = stage.sampler.profile.keyframes[0]
	for frame in stage.sampler.profile.keyframes:
		if frame.rain > peak.rain:
			peak = frame
	stage.clock = peak.at
	stage.update_environment(1.0 / 60.0)
	if stage.rain_mesh.visible_instance_count != roundi(clampf(float(peak.rain) / 46.0, 0.0, 1.0) * 240.0):
		fail("The rain mesh did not follow the keyframe.")
		return
	if not is_equal_approx(stage.atmosphere.fog_depth_end, float(peak.visibility) * 1.6):
		fail("The fog did not follow the keyframe.")
		return
	var water_time: float = stage.water_material.get_shader_parameter("time_seconds")
	var water_wave_height: float = stage.water_material.get_shader_parameter("wave_height")
	if not is_equal_approx(water_time, float(peak.at)) or not is_equal_approx(water_wave_height, float(peak.waveHeight)):
		fail("The water shader did not use the physics clock and wave height.")
		return
	var deflection := 0.0
	if not stage.reeds.is_empty():
		var reed: Node3D = stage.reeds[0]
		stage.float_body.position = reed.position + Vector3(-1.0, 0.0, 0.0)
		reed.rotation = Vector3.ZERO
		stage.animate_reeds(Vector2.ZERO, 0.1)
		deflection = absf(reed.rotation.z)
		if deflection < 0.01:
			fail("The buoy did not displace nearby foliage.")
			return
	stage.float_body.position = Vector3(stage.water_bounds.end.x + 5.0, stage.water_level - 9.0, 0.0)
	await physics_frame
	await physics_frame
	if not is_equal_approx(float(stage.clock), float(peak.at)) or absf(stage.float_body.position.x - stage.launch_position().x) > 0.1:
		fail("The buoy could not recover without resetting the environment timeline.")
		return
	print("ENVIRONMENT_CHECK " + JSON.stringify({
		"samples": sample_output, "buoyHeight": settled.y, "waterHeight": water,
		"buoyTravelEast": settled.x - initial_x, "peakRainInstances": stage.rain_mesh.visible_instance_count,
		"peakFogEnd": stage.atmosphere.fog_depth_end, "reedDisplacement": deflection, "geography": placement_proof
	}))
	quit()
