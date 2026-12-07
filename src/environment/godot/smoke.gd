extends SceneTree

const Stage = preload("res://environment.tscn")
const Cloth = preload("res://live-cloth.gd")

func _initialize() -> void:
	run.call_deferred()

func fail(message: String) -> void:
	printerr(message)
	quit(1)

func cloth_proof() -> Array:
	var model: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://live-cloth.json"))
	var probe := Cloth.new()
	probe.setup(model, false)
	var samples := []
	var cases := [[Vector3(6, 0, -7), 30.0, 20], [Vector3(20, 0, -26), 210.0, 60],
		[Vector3(-20, 8, 26), 80.0, 60], [Vector3.ZERO, 0.0, 120]]
	for entry in cases:
		var contacts := 0
		for _i in range(entry[2]):
			probe.advance(1.0 / 60.0, entry[0], Vector3(0.0, -9.81, 0.0), entry[1])
			contacts += probe.contacts
		var point := probe.points[-1]
		samples.append([probe.wetness, point.x, point.y, point.z, contacts])
	probe.free()
	return samples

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
	var local_wind_output := []
	var end: float = stage.sampler.profile.keyframes.back().at
	for timestamp in [0.0, end * 0.145, end * 0.3, end * 0.7, end, end + 9.0]:
		var state: Dictionary = stage.sampler.sample(timestamp)
		var wind: Vector2 = state.wind
		var drift: Vector2 = state.drift
		sample_output.append([timestamp, wind.x, wind.y, state.rain, state.visibility, state.wave_height, drift.x, drift.y,
			stage.sampler.water(state, Vector2(-1.5, 2.0)), state.wind_chop])
		for point in [Vector2(-11.5, 2.0), Vector2(8.25, 7.5)]:
			var local: Vector2 = stage.sampler.wind_at(state, point)
			local_wind_output.append([timestamp, point.x, point.y, local.x, local.y])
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
	var upper_deflection := 0.0
	var foliage_recovery := 0.0
	for reed in stage.reeds:
		if not reed.visible:
			continue
		var calm := {"base_wind": Vector2.ZERO, "wind_drift": Vector2.ZERO, "gust_strength": 0.0}
		reed.reset_bend()
		stage.float_body.position = reed.position + Vector3(-0.75, reed.height + 2.0, 0.0)
		stage.animate_reeds(calm, 0.3)
		if not reed.bend.is_zero_approx():
			fail("The buoy moved foliage below its contact height.")
			return
		stage.float_body.position.y = reed.position.y + reed.height * 0.45
		stage.animate_reeds(calm, 1.0 / 60.0)
		var initial: float = absf(reed.bend.x)
		for i in range(23):
			stage.animate_reeds(calm, 1.0 / 60.0)
		deflection = -reed.rotation.z
		upper_deflection = -reed.upper.rotation.z
		if initial <= 0.0 or initial >= 0.04 or deflection < 0.12 or upper_deflection <= deflection:
			fail("The buoy did not displace nearby foliage.")
			return
		stage.float_body.position.x -= 3.0
		stage.animate_reeds(calm, 1.0 / 60.0)
		if reed.bend.length() < 0.2:
			fail("The stem lost its bend immediately after contact.")
			return
		stage.animate_reeds(calm, 1.8)
		foliage_recovery = reed.bend.length()
		if foliage_recovery > 0.003:
			fail("The stem did not return to rest after contact.")
			return
		break
	stage.float_body.position = Vector3(stage.water_bounds.end.x + 5.0, stage.water_level - 9.0, 0.0)
	await physics_frame
	await physics_frame
	if not is_equal_approx(float(stage.clock), float(peak.at)) or absf(stage.float_body.position.x - stage.launch_position().x) > 0.1:
		fail("The buoy could not recover without resetting the environment timeline.")
		return
	var clouds := []
	if stage.storm:
		var material: ShaderMaterial = stage.storm.cloud_material
		var offset: Vector2 = material.get_shader_parameter("field_offset")
		clouds = [material.get_shader_parameter("cloud_base"), material.get_shader_parameter("cloud_depth"),
			material.get_shader_parameter("coverage"), offset.x, offset.y]
	var garment := []
	var fitting := {}
	if stage.cloth:
		garment = cloth_proof()
		stage.inspect_cape = true
		stage.update_environment(1.0 / 60.0)
		if stage.cloth.wetness <= 0.0 or stage.view_camera.position.distance_to(stage.float_body.position) > 5.0:
			fail("The worn cape did not react to rain or appear in the inspection view.")
			return
	if stage.fitted_operator:
		var operator = stage.fitted_operator
		stage.inspect_cape = true
		stage.update_environment(1.0 / 60.0)
		if operator.get_parent() != stage.float_body or operator.surface.bindings.is_empty() or \
			stage.view_camera.position.distance_to(stage.float_body.position) > 5.0 or \
			(float(peak.rain) > 0.0 and operator.cloth.wetness <= 0.0):
			fail("The fitted garment did not ride the buoy or respond to the inspection and weather.")
			return
		var deck: AABB = operator.body.deck
		var inside := deck.get_center()
		inside.y = deck.end.y - 0.02 / operator.scale.x
		var outside: Vector3 = operator.body.contact_point(inside)
		if deck.has_point(outside) or (outside - inside).length() * operator.scale.x < 0.019:
			fail("The mounted cloth collider did not project a point out of the buoy deck.")
			return
		fitting = {"anchors": operator.body.anchors.size(), "wetness": operator.cloth.wetness, "scale": operator.scale.x}
		# Compare equal weather and initial cloth poses with and without an upward deck impulse.
		var hem := int(operator.cloth.movable[-1])
		for upward_speed in [0.0, 0.40]:
			stage.reset_buoy()
			operator.reset(float(peak.rain))
			stage.update_environment(1.0 / 60.0)
			stage.float_body.linear_velocity = Vector3.UP * upward_speed
			stage.update_environment(1.0 / 60.0)
			if upward_speed == 0.0:
				fitting["stillHem"] = operator.cloth.points[hem].y
			else:
				fitting["heaveDeflection"] = (float(fitting["stillHem"]) - operator.cloth.points[hem].y) * operator.scale.x
		fitting.erase("stillHem")
		if fitting.heaveDeflection < 0.0001 or stage.wear_acceleration.y < 1.0:
			fail("The garment did not respond to the buoy's vertical acceleration.")
			return
	print("ENVIRONMENT_CHECK " + JSON.stringify({
		"samples": sample_output, "localWindSamples": local_wind_output, "buoyHeight": settled.y, "waterHeight": water,
		"buoyTravelEast": settled.x - initial_x, "peakRainInstances": stage.rain_mesh.visible_instance_count,
		"peakFogEnd": stage.atmosphere.fog_depth_end, "reedDisplacement": deflection, "clouds": clouds,
		"reedUpperDisplacement": upper_deflection, "reedResidualBend": foliage_recovery, "geography": placement_proof, "cloth": garment,
		"fitting": fitting
	}))
	quit()
