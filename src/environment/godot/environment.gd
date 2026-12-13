extends Node3D

const Sampler = preload("res://sampler.gd")
const WaterShader = preload("res://water.gdshader")
const GeographicTerrain = preload("res://geographic-terrain.gd")
const FlightMap = preload("res://flight-map.gd")
const Storm = preload("res://storm.gd")
const LiveCloth = preload("res://live-cloth.gd")
const Fitting = preload("res://fitting-garment.gd")
const PROBES: Array[Vector3] = [
	Vector3(-0.45, -0.22, -0.67), Vector3(0.45, -0.22, -0.67),
	Vector3(-0.45, -0.22, 0.67), Vector3(0.45, -0.22, 0.67)
]

class Reed extends Node3D:
	var upper: Node3D
	var height: float
	var bend := Vector2.ZERO
	var bend_velocity := Vector2.ZERO

	func reset_bend() -> void:
		bend = Vector2.ZERO
		bend_velocity = Vector2.ZERO
		apply_bend()

	func bend_towards(target: Vector2, delta: float) -> void:
		# Critical damping gives taller stems a slower response without overshoot from rest.
		var frequency := lerpf(11.0, 5.0, clampf((height - 0.48) / 1.01, 0.0, 1.0))
		var residual := bend - target
		var impulse := bend_velocity + frequency * residual
		var decay := exp(-frequency * delta)
		bend = target + (residual + impulse * delta) * decay
		bend_velocity = (bend_velocity - frequency * impulse * delta) * decay
		apply_bend()

	func apply_bend() -> void:
		var axis_rotation := Vector3(-bend.y, 0.0, -bend.x)
		rotation = axis_rotation * 0.37
		upper.rotation = axis_rotation * 0.63

var water_bounds := Rect2(-28.0, -17.0, 56.0, 34.0)
var geography: Dictionary = {}
var terrain: GeographicTerrain
var flight_map: FlightMap
var destination: Dictionary = {}
var paused_motion: Dictionary = {}
var shore_aligned := false

var sampler: Sampler
var clock := 0.0
var conditions: Dictionary
var float_body: RigidBody3D
var cloth: LiveCloth
var fitted_operator: Fitting
var previous_wear_velocity := Vector3.ZERO
var wear_acceleration := Vector3.ZERO
var wear_sampled := false
var atmosphere: Environment
var storm: Storm
var sunlight: DirectionalLight3D
var water_material: ShaderMaterial
var rain_mesh: MultiMesh
var rain_node: MultiMeshInstance3D
var rain_seeds: Array[Vector3] = []
var reeds: Array[Reed] = []
var hud: Label
var view_camera: Camera3D
var buoy_view := Transform3D.IDENTITY
var previous_water_position := Vector2.ZERO
var flyover := false
var inspect_cape := false
var flight_height := 48.0
var water_level := 0.0
var holding := false
var reset_held := false

func _ready() -> void:
	var source: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://environment.json"))
	if not source is Dictionary or source.get("schema") != 1 or not source.get("keyframes") is Array or source.keyframes.size() < 2:
		push_error("Open this project beside a GameBrain environment.json.")
		set_physics_process(false)
		return
	if FileAccess.file_exists("res://geography.json"):
		var site: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://geography.json"))
		if not site is Dictionary or site.get("schema") != 1 or not site.get("placement") is Dictionary:
			push_error("The geographic environment record is missing or invalid.")
			set_physics_process(false)
			return
		geography = site
		terrain = GeographicTerrain.new()
		add_child(terrain)
		if not terrain.load_terrain(geography, float(source.waterLevel)):
			push_error("The pinned geographic terrain could not be opened.")
			set_physics_process(false)
			return
		var span := float(geography.placement.span)
		water_bounds = Rect2(-span * 0.5, -span * 0.5, span, span)
		sampler = Sampler.new(source, float(geography.placement.east), float(geography.placement.north))
		if geography.has("regionalWater") and not sampler.load_regional_water(geography.regionalWater):
			push_error("The pinned regional water field is missing or differs from the geography record.")
			sampler = null
			set_physics_process(false)
			set_process(false)
			return
		if geography.has("coastalWaves") and (float(geography.coastalWaves.get("span", 0.0)) != span \
				or not sampler.load_coastal_waves(geography.coastalWaves)):
			push_error("The pinned coastal wave field is missing or differs from the geography record.")
			sampler = null
			set_physics_process(false)
			set_process(false)
			return
	else:
		sampler = Sampler.new(source)
	water_level = float(source.waterLevel)
	setup_view()
	if source.has("storm"):
		storm = Storm.new()
		add_child(storm)
		var horizon_height := water_level + (view_camera.position.y - water_level) * 0.47
		view_camera.look_at(Vector3(0.0, horizon_height, 0.0))
		view_camera.fov = 60.0
		buoy_view = view_camera.transform
		storm.setup(sampler, view_camera, water_level)
	setup_water()
	setup_buoy(source.has("cloth") or source.has("garment"))
	if source.has("garment"):
		fitted_operator = Fitting.new()
		float_body.add_child(fitted_operator)
		if not fitted_operator.load_fitting(true):
			hud.text = "The fitted garment could not be opened.\n" + fitted_operator.error_message
			push_error(fitted_operator.error_message)
			fitted_operator.free()
			fitted_operator = null
			sampler = null
			set_physics_process(false)
			set_process(false)
			return
	elif source.has("cloth"):
		var model: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://live-cloth.json"))
		cloth = LiveCloth.new()
		if not model is Dictionary or not cloth.setup(model):
			push_error("The pinned live cloth geometry is missing or invalid.")
			cloth.free()
			cloth = null
			sampler = null
			set_physics_process(false)
			set_process(false)
			return
		float_body.add_child(cloth)
	setup_shore(source.seed)
	setup_rain(source.seed)
	if terrain and geography.has("flightMap"):
		flight_map = FlightMap.new()
		add_child(flight_map)
		if flight_map.setup(terrain.landscape_bounds, geography.flightMap):
			flight_map.open_requested.connect(open_map)
			flight_map.flight_requested.connect(request_flight)
			flight_map.closed.connect(resume_scene)
			flight_map.return_requested.connect(return_to_buoy)
		else:
			flight_map.free()
			flight_map = null
			push_warning("Flight map unavailable. Manual flyover is still available.")
	update_environment(0.0)
	print("GameBrain environment stage ready.")

func material(color: Color, roughness: float = 0.8) -> StandardMaterial3D:
	var result := StandardMaterial3D.new()
	result.albedo_color = color
	result.roughness = roughness
	return result

func mesh_object(parent: Node3D, mesh: Mesh, surface: Material, position_at: Vector3) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = surface
	node.position = position_at
	parent.add_child(node)
	return node

func box(parent: Node3D, extent: Vector3, color: Material, center: Vector3) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = extent
	return mesh_object(parent, mesh, color, center)

func obstacle(extent: Vector3, color: Material, center: Vector3) -> void:
	var body := StaticBody3D.new()
	body.position = center
	add_child(body)
	var collider := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = extent
	collider.shape = shape
	body.add_child(collider)
	box(body, extent, color, Vector3.ZERO)

func setup_view() -> void:
	var world := WorldEnvironment.new()
	atmosphere = Environment.new()
	atmosphere.background_mode = Environment.BG_COLOR
	atmosphere.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	atmosphere.ambient_light_color = Color("#aac5d4")
	atmosphere.ambient_light_energy = 0.55
	atmosphere.fog_enabled = true
	atmosphere.fog_mode = Environment.FOG_MODE_DEPTH
	atmosphere.fog_density = 1.0
	atmosphere.fog_depth_curve = 1.45
	world.environment = atmosphere
	add_child(world)
	sunlight = DirectionalLight3D.new()
	sunlight.rotation_degrees = Vector3(-47.0, -32.0, 0.0)
	sunlight.shadow_enabled = true
	add_child(sunlight)
	view_camera = Camera3D.new()
	add_child(view_camera)
	view_camera.position = Vector3(24.0, water_level + 22.0, 29.0)
	view_camera.look_at(Vector3(0.0, water_level + 0.2, -1.0))
	view_camera.current = true
	view_camera.fov = 49.0
	if terrain:
		var scale_factor := clampf(water_bounds.size.x / 56.0, 0.85, 4.0)
		view_camera.position = Vector3(24.0 * scale_factor, water_level + 22.0 * scale_factor, 29.0 * scale_factor)
		if sampler.regional_bed:
			view_camera.position = Vector3(6.0, water_level + 7.0, 11.0)
		view_camera.look_at(Vector3(0.0, water_level, 0.0))
		view_camera.far = 6000.0
	buoy_view = view_camera.transform
	var layer := CanvasLayer.new()
	add_child(layer)
	hud = Label.new()
	hud.position = Vector2(24.0, 20.0)
	hud.add_theme_font_size_override("font_size", 17)
	hud.add_theme_constant_override("outline_size", 6)
	hud.add_theme_color_override("font_outline_color", Color("#101d23"))
	layer.add_child(hud)
	hud.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	hud.offset_left = 20
	hud.offset_right = -20
	hud.offset_top = 18
	hud.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if FileAccess.file_exists("res://terrain-credits.txt"):
		var notice := AcceptDialog.new()
		notice.name = "TerrainCreditNotice"
		notice.title = "Terrain credits"
		notice.dialog_text = FileAccess.get_file_as_string("res://terrain-credits.txt")
		notice.dialog_autowrap = true
		layer.add_child(notice)
		var button := Button.new()
		button.name = "TerrainCredits"
		button.text = "Terrain credits"
		layer.add_child(button)
		button.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
		button.offset_left = -169.0
		button.offset_right = -20.0
		button.offset_top = -112.0
		button.offset_bottom = -70.0
		button.pressed.connect(func(): notice.popup_centered_clamped(Vector2i(500, 220)))

func setup_water() -> void:
	var plane := PlaneMesh.new()
	plane.size = water_bounds.size
	plane.subdivide_width = 111
	plane.subdivide_depth = 67
	if sampler.regional_bed:
		water_bounds = terrain.landscape_bounds
		plane.size = Vector2(2.0, 2.0)
		plane.subdivide_width = 319
		plane.subdivide_depth = 319
	elif terrain:
		var mesh_spacing := 0.30 if sampler.coastal_phase else 0.57
		var subdivisions := clampi(ceili(water_bounds.size.x / mesh_spacing), 48, 512) - 1
		plane.subdivide_width = subdivisions
		plane.subdivide_depth = subdivisions
	water_material = ShaderMaterial.new()
	water_material.shader = WaterShader
	for i in range(sampler.waves.size()):
		var wave: Dictionary = sampler.waves[i]
		var direction: Vector2 = wave.direction
		water_material.set_shader_parameter(["wave_a", "wave_b", "wave_c"][i],
			Vector4(direction.x, direction.y, wave.wave_number, wave.speed))
	water_material.set_shader_parameter("phase_offsets", Vector3(sampler.waves[0].phase, sampler.waves[1].phase, sampler.waves[2].phase))
	water_material.set_shader_parameter("shares", Vector3(sampler.waves[0].share, sampler.waves[1].share, sampler.waves[2].share))
	if sampler.coastal_phase:
		water_material.set_shader_parameter("coastal_enabled", true)
		water_material.set_shader_parameter("coastal_phase", ImageTexture.create_from_image(sampler.coastal_phase))
		water_material.set_shader_parameter("coastal_gain", ImageTexture.create_from_image(sampler.coastal_gain))
		water_material.set_shader_parameter("coastal_span", sampler.coastal_span)
		water_material.set_shader_parameter("coastal_width", float(sampler.coastal_phase.get_width()))
	var surface := mesh_object(self, plane, water_material, Vector3(0.0, water_level, 0.0))
	if sampler.regional_bed:
		var rect := sampler.water_rect
		water_material.set_shader_parameter("regional_enabled", true)
		water_material.set_shader_parameter("regional_bed", ImageTexture.create_from_image(sampler.regional_bed))
		water_material.set_shader_parameter("water_rect", Vector4(rect.position.x, rect.position.y, rect.size.x, rect.size.y))
		surface.custom_aabb = AABB(Vector3(rect.position.x, -6.0, -rect.end.y), Vector3(rect.size.x, 12.0, rect.size.y))
	surface.extra_cull_margin = 3.6

func setup_buoy(wearer: bool) -> void:
	float_body = RigidBody3D.new()
	float_body.mass = 78.0
	float_body.linear_damp = 0.30
	float_body.angular_damp = 1.6
	float_body.can_sleep = false
	float_body.position = launch_position()
	add_child(float_body)
	var hull := BoxShape3D.new()
	hull.size = Vector3(1.3, 0.48, 1.8)
	var shape := CollisionShape3D.new()
	shape.shape = hull
	float_body.add_child(shape)
	box(float_body, hull.size, material(Color("#e17b30"), 0.42), Vector3.ZERO)
	var deck_size := Vector3(1.30, 0.15, 1.80) if wearer else Vector3(1.12, 0.15, 1.55)
	box(float_body, deck_size, material(Color("#f3d8a2")), Vector3(0.0, 0.28, 0.0))
	if not wearer:
		var mast := material(Color("#23393d"))
		box(float_body, Vector3(0.08, 0.89, 0.08), mast, Vector3(0.0, 0.72, 0.0))
		box(float_body, Vector3(0.40, 0.22, 0.04), material(Color("#fd7242")), Vector3(0.16, 1.12, 0.0))

func setup_shore(seed_value: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var leaf := material(Color("#829269"), 0.92)
	var tip_color := material(Color("#c4b588"), 0.87)
	if terrain:
		float_body.collision_mask |= GeographicTerrain.TERRAIN_LAYER
		if int(geography.get("city", {}).get("buildings", 0)) > 0:
			float_body.collision_mask |= GeographicTerrain.BUILDING_LAYER
		for point in geography.reeds:
			add_reed(Vector3(point[0], point[1], point[2]), rng.randf_range(0.48, 1.49), leaf, tip_color)
	else:
		var stone := material(Color("#434947"))
		var sand := material(Color("#97896c"))
		obstacle(Vector3(55.8, 0.86, 5.0), sand, Vector3(0.0, water_level - 0.06, -15.8))
		obstacle(Vector3(11.5, 0.8, 1.6), stone, Vector3(-9.0, water_level + 0.2, -10.8))
		obstacle(Vector3(2.2, 0.72, 4.7), stone, Vector3(-3.4, water_level + 0.16, -11.9))
		for i in range(72):
			var point := Vector3(rng.randf_range(-23.0, 23.0), water_level + 0.22, rng.randf_range(-15.9, -12.55))
			add_reed(point, rng.randf_range(0.48, 1.49), leaf, tip_color)

func add_reed(point: Vector3, height: float, leaf: Material, tip_color: Material) -> void:
	var reed := Reed.new()
	reed.position = point
	reed.height = height
	add_child(reed)
	var lower_length := 0.52 * height
	var upper_length := height - lower_length
	box(reed, Vector3(0.085, lower_length + 0.02, 0.08), leaf, Vector3.UP * lower_length * 0.5)
	reed.upper = Node3D.new()
	reed.upper.position.y = lower_length
	reed.add_child(reed.upper)
	box(reed.upper, Vector3(0.067, upper_length + 0.02, 0.064), leaf, Vector3.UP * upper_length * 0.5)
	box(reed.upper, Vector3(0.11, 0.21, 0.12), tip_color, Vector3.UP * upper_length)
	reeds.append(reed)

func setup_rain(seed_value: int) -> void:
	var streak := BoxMesh.new()
	streak.size = Vector3(0.026, 0.54, 0.027)
	rain_mesh = MultiMesh.new()
	rain_mesh.transform_format = MultiMesh.TRANSFORM_3D
	rain_mesh.mesh = streak
	rain_mesh.instance_count = 240
	rain_node = MultiMeshInstance3D.new()
	rain_node.multimesh = rain_mesh
	rain_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	rain_node.material_override = material(Color("#c1d7df"))
	add_child(rain_node)
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value + 173
	for i in range(rain_mesh.instance_count):
		rain_seeds.append(Vector3(rng.randf(), rng.randf(), rng.randf()))

func _physics_process(delta: float) -> void:
	if not paused_motion.is_empty():
		if not destination.is_empty():
			check_flight()
		return
	if terrain and not shore_aligned:
		for reed in reeds:
			var ground := terrain.ground_at(reed.position.x, reed.position.z)
			if is_finite(ground) and ground >= water_level - 0.05:
				reed.position.y = ground
			else:
				reed.hide()
		shore_aligned = true
	var wants_reset := Input.is_physical_key_pressed(KEY_R)
	if wants_reset and not reset_held:
		restart()
	reset_held = wants_reset
	if not holding:
		clock += delta
	if flyover:
		update_flight(delta)
	if sampler.regional_bed:
		keep_buoy_on_water()
		if not flyover and not inspect_cape:
			follow_buoy()
	update_environment(delta)
	apply_buoyancy(delta)

func _process(_delta: float) -> void:
	if terrain and view_camera and terrain.landscape_bounds.has_area():
		if not paused_motion.is_empty() and destination.is_empty():
			return
		var focus := Vector2(view_camera.position.x, view_camera.position.z)
		var view_depth := view_camera.far
		if not flyover and atmosphere.fog_enabled and atmosphere.fog_mode == Environment.FOG_MODE_DEPTH \
			and atmosphere.fog_density >= 1.0 and atmosphere.fog_depth_end > 0.0:
			# The buoy camera can stop at the fully obscured part of the authored fog.
			view_depth = minf(view_depth, atmosphere.fog_depth_end)
		var buoy := Vector2(float_body.position.x, float_body.position.z) if sampler.regional_bed else Vector2.INF
		terrain.update_visible_tiles(focus, camera_view_radius(view_depth), destination, buoy)

func follow_buoy() -> void:
	view_camera.position = buoy_view.origin + Vector3(float_body.position.x, 0.0, float_body.position.z)

func keep_buoy_on_water() -> void:
	var point := Vector2(float_body.position.x, float_body.position.z)
	if water_bounds.grow(-1.25).has_point(point) and terrain.loaded_at(point) \
			and sampler.regional_depth(Vector2(point.x, -point.y)) > 0.0:
		previous_water_position = point
		return
	float_body.position = Vector3(previous_water_position.x, float_body.position.y, previous_water_position.y)
	float_body.linear_velocity = Vector3.UP * float_body.linear_velocity.y

func open_map() -> void:
	if not paused_motion.is_empty():
		return
	paused_motion = {"velocity": float_body.linear_velocity, "spin": float_body.angular_velocity,
		"frozen": float_body.freeze, "sleeping": float_body.sleeping}
	float_body.freeze = true
	var location := view_camera.position if flyover else float_body.position
	flight_map.present(Vector2(location.x, location.z))

func resume_scene() -> void:
	destination = {}
	flight_map.set_loading("", false)
	float_body.freeze = paused_motion.frozen
	float_body.linear_velocity = paused_motion.velocity
	float_body.angular_velocity = paused_motion.spin
	float_body.sleeping = paused_motion.sleeping
	paused_motion = {}

func request_flight(point: Vector2) -> void:
	destination = terrain.destination_at(point)
	if destination.is_empty():
		flight_map.set_loading("Choose a point inside the landscape.", false)

func check_flight() -> void:
	for tile in destination.tiles:
		if tile.get("failed", false):
			destination = {}
			flight_map.set_loading("Tile unavailable. Retry or pick another point.", false)
			return
		if not tile.has("node"):
			return
	# Newly installed ground and roofs enter the physics world on the next tick.
	if not destination.has("ready"):
		destination.ready = true
		return
	var surface := terrain.landing_height(destination)
	if not is_finite(surface):
		destination = {}
		flight_map.set_loading("No ground here. Choose a different point.", false)
		return
	var point: Vector2 = destination.point
	flyover = true
	inspect_cape = false
	flight_map.back.show()
	view_camera.rotation = Vector3(deg_to_rad(-55.0), 0.0, 0.0)
	view_camera.position = Vector3(point.x, maxf(water_level, surface) + flight_height, point.y)
	flight_map.dismiss()

func return_to_buoy() -> void:
	flyover = false
	inspect_cape = false
	view_camera.transform = buoy_view
	if sampler.regional_bed:
		follow_buoy()
	if flight_map:
		flight_map.back.hide()

func camera_view_radius(view_depth: float) -> float:
	# The lowest terrain plane gives a conservative footprint for the current view.
	var height := maxf(0.0, view_camera.position.y - terrain.lowest)
	var viewport := get_viewport().get_visible_rect()
	var radius := 0.0
	var forward := -view_camera.global_basis.z
	for corner in [viewport.position, viewport.end, Vector2(viewport.position.x, viewport.end.y), Vector2(viewport.end.x, viewport.position.y)]:
		var ray := view_camera.project_ray_normal(corner)
		var end := view_depth / maxf(0.01, forward.dot(ray))
		if ray.y < 0.0:
			end = minf(end, height / -ray.y)
		radius = maxf(radius, end * Vector2(ray.x, ray.z).length())
	return radius

func _unhandled_key_input(event: InputEvent) -> void:
	if not paused_motion.is_empty() or not view_camera or not event is InputEventKey or not event.pressed or event.echo:
		return
	if event.physical_keycode == KEY_M and flight_map:
		open_map()
		get_viewport().set_input_as_handled()
	elif event.physical_keycode == KEY_C and (cloth or fitted_operator):
		inspect_cape = not inspect_cape
		flyover = false
		if flight_map:
			flight_map.back.hide()
		if not inspect_cape:
			view_camera.transform = buoy_view
		get_viewport().set_input_as_handled()
	elif event.physical_keycode == KEY_F and terrain and terrain.landscape_bounds.has_area():
		flyover = not flyover
		inspect_cape = false
		if flyover:
			view_camera.rotation = Vector3(deg_to_rad(-55.0), 0.0, 0.0)
			if flight_map:
				flight_map.back.show()
		else:
			return_to_buoy()
		get_viewport().set_input_as_handled()

func nav_input() -> Vector2:
	var east := int(Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT)) - int(Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT))
	var south := int(Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN)) - int(Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP))
	return Vector2(east, south).limit_length()

func update_flight(delta: float) -> void:
	var rate := 400.0 if Input.is_physical_key_pressed(KEY_SHIFT) else 110.0
	var bounds := terrain.landscape_bounds
	var here := Vector2(view_camera.position.x, view_camera.position.z)
	var next := (here + nav_input() * rate * delta).clamp(bounds.position, bounds.end)
	var lift := int(Input.is_physical_key_pressed(KEY_E)) - int(Input.is_physical_key_pressed(KEY_Q))
	flight_height = clampf(flight_height + lift * 55.0 * delta, 12.0, 500.0)
	var ground := terrain.ground_at(next.x, next.y)
	if not is_finite(ground):
		var inside := next.clamp(bounds.position + Vector2.ONE * 0.01, bounds.end - Vector2.ONE * 0.01)
		if inside != next:
			ground = terrain.ground_at(inside.x, inside.y)
	var roof := terrain.roof_at(next.x, next.y) if geography.has("city") else -INF
	var floor_height := maxf(maxf(ground, roof), water_level)
	var altitude := maxf(floor_height + 5.0, lerpf(view_camera.position.y, floor_height + flight_height, minf(1.0, delta * 5.0)))
	view_camera.position = Vector3(next.x, altitude, next.y)

func restart() -> void:
	clock = 0.0
	reset_buoy()
	if storm:
		storm.reset()
	if cloth:
		cloth.reset()
	if fitted_operator:
		fitted_operator.reset()
	for reed in reeds:
		reed.reset_bend()

func reset_buoy() -> void:
	previous_water_position = Vector2.ZERO
	float_body.global_transform = Transform3D(Basis.IDENTITY, launch_position())
	float_body.linear_velocity = Vector3.ZERO
	float_body.angular_velocity = Vector3.ZERO
	wear_sampled = false
	wear_acceleration = Vector3.ZERO

func mounted_airflow(airflow: Vector3, delta: float) -> Vector3:
	var offset := float_body.basis * Vector3.UP * float(fitted_operator.model.mount.centreHeight)
	var travel := float_body.linear_velocity + float_body.angular_velocity.cross(offset)
	if wear_sampled and delta > 0.0:
		var change := ((travel - previous_wear_velocity) / delta).limit_length(24.0)
		wear_acceleration = wear_acceleration.lerp(change, 1.0 - exp(-12.0 * delta))
	previous_wear_velocity = travel
	wear_sampled = true
	return airflow - travel

func launch_position() -> Vector3:
	return Vector3(0.0, water_level + 0.9, 0.0) if terrain else Vector3(-7.0, water_level + 0.9, 4.0)

func update_environment(delta: float) -> void:
	conditions = sampler.sample(clock)
	var rain: float = conditions.rain
	var visibility: float = conditions.visibility
	var wind: Vector2 = conditions.wind
	var wet := clampf(rain / 46.0, 0.0, 1.0)
	var sky := Color("#a9bfc4").lerp(Color("#4b656e"), wet)
	atmosphere.background_color = sky
	atmosphere.fog_light_color = sky
	atmosphere.fog_depth_begin = visibility * 0.13
	atmosphere.fog_depth_end = visibility * 1.6
	sunlight.light_energy = lerpf(1.4, 0.53, wet)
	if storm:
		var flash := storm.update_weather(conditions, view_camera.position, sky, not holding and delta > 0.0)
		sunlight.light_energy += flash * 1.8
	water_material.set_shader_parameter("time_seconds", conditions.time)
	water_material.set_shader_parameter("wave_height", conditions.wave_height)
	water_material.set_shader_parameter("wind_chop", conditions.wind_chop)
	water_material.set_shader_parameter("water_drift", conditions.drift)
	water_material.set_shader_parameter("rainfall", rain)
	if sampler.regional_bed:
		var centre := view_camera.position if flyover else float_body.position
		water_material.set_shader_parameter("water_focus", Vector2(centre.x, -centre.z))
		var travel := Vector2(float_body.linear_velocity.x, -float_body.linear_velocity.z) - Vector2(conditions.current)
		water_material.set_shader_parameter("hull_motion", Vector4(float_body.position.x, -float_body.position.z, travel.x, travel.y))
	if terrain and terrain.foliage:
		terrain.foliage.update_wind(conditions, sampler.wind_origin_east, sampler.wind_origin_north, int(sampler.profile.seed))
	if terrain and terrain.traffic:
		terrain.traffic.move_cars(sampler.profile.keyframes, clock)
	animate_reeds(conditions, delta)
	animate_rain(wind, wet)
	if cloth or fitted_operator:
		var buoy := float_body.position
		var airflow := sampler.wind_at(conditions, Vector2(buoy.x, -buoy.z))
		var local := float_body.basis.orthonormalized().inverse()
		var wind_at_buoy := Vector3(airflow.x, 0.0, -airflow.y)
		var gravity := Vector3(0.0, -9.81, 0.0)
		if fitted_operator:
			var relative := mounted_airflow(wind_at_buoy, delta)
			fitted_operator.advance(delta, local * relative, local * (gravity - wear_acceleration), rain)
		else:
			var travel := float_body.linear_velocity
			travel.y = 0.0
			cloth.advance(delta, local * (wind_at_buoy - travel), local * gravity, rain)
		if inspect_cape:
			view_camera.position = buoy + Vector3(1.92, 1.42, 3.02)
			var focus := float(fitted_operator.model.mount.centreHeight) if fitted_operator else 1.04
			view_camera.look_at(buoy + Vector3(0.0, focus, 0.02))
	var scene_title := str(geography.get("city", {}).get("title", geography.get("terrain", {}).get("title", "Breakwater")))
	var controls := "Arrow keys or WASD steer   ·   R resets"
	if terrain and terrain.landscape_bounds.has_area():
		controls += "   ·   F flyover"
		if flyover:
			controls = "WASD or arrows fly   ·   Shift faster   ·   Q/E altitude   ·   F returns"
			controls += "\nEast %.1f m   ·   North %.1f m" % [view_camera.position.x, -view_camera.position.z]
		if not terrain.pending.is_empty():
			controls += "\nLoading terrain…"
		if terrain.unavailable_tiles:
			controls += "\nUnavailable terrain tiles: %d" % terrain.unavailable_tiles
	if fitted_operator:
		controls += "\nGarment wetness %d%%   ·   C %s" % [roundi(fitted_operator.cloth.wetness * 100.0), "returns to wide view" if inspect_cape else "inspects garment"]
	elif cloth:
		controls += "\nCape wetness %d%%   ·   C %s" % [roundi(cloth.wetness * 100.0), "returns to wide view" if inspect_cape else "inspects cape"]
	hud.text = "%s   ·   %05.1f s\nRain %.1f mm/h   ·   Wind %.1f m/s   ·   Visibility %.0f m\n%s" % [
		scene_title, clock, rain, wind.length(), visibility, controls
	]

func animate_reeds(state: Dictionary, delta: float) -> void:
	var buoy := float_body.position
	for reed in reeds:
		if not reed.visible:
			continue
		var wind := sampler.wind_at(state, Vector2(reed.position.x, -reed.position.z))
		var load := wind.normalized() * (0.78 * tanh(wind.length_squared() * reed.height / 190.0))
		var separation := Vector2(reed.position.x - buoy.x, buoy.z - reed.position.z)
		var horizontal := 1.0 - smoothstep(0.35, 1.65, separation.length())
		var vertical := 1.0 - smoothstep(0.3, reed.height * 0.55 + 0.55, absf(buoy.y - (reed.position.y + reed.height * 0.45)))
		var contact := separation.normalized() * (0.82 * horizontal * vertical)
		reed.bend_towards((load + contact).limit_length(0.91), delta)

func animate_rain(wind: Vector2, wet: float) -> void:
	rain_mesh.visible_instance_count = roundi(wet * rain_mesh.instance_count)
	var drift := Vector3(wind.x * 0.32, -13.0, -wind.y * 0.32)
	var orientation := Basis(Quaternion(Vector3.DOWN, drift.normalized()))
	var rain_area := Vector2(120.0, 120.0) if flyover else (water_bounds.size - Vector2(4.0, 2.0)).min(Vector2(120.0, 120.0))
	rain_node.position = view_camera.position + Vector3(0.0, -18.0, -25.0) if flyover else Vector3(0.0, water_level, 0.0)
	if sampler.regional_bed and not flyover:
		rain_node.position += Vector3(float_body.position.x, 0.0, float_body.position.z)
	for i in range(rain_mesh.visible_instance_count):
		var seed_point := rain_seeds[i]
		var point := Vector3(
			fposmod(seed_point.x * rain_area.x + clock * drift.x, rain_area.x) - rain_area.x * 0.5,
			fposmod(seed_point.y * 15.0 + clock * drift.y, 15.0),
			fposmod(seed_point.z * rain_area.y + clock * drift.z, rain_area.y) - rain_area.y * 0.5
		)
		rain_mesh.set_instance_transform(i, Transform3D(orientation, point))

func apply_buoyancy(delta: float) -> void:
	var previous := sampler.sample(clock - delta)
	for probe in PROBES:
		var offset := float_body.global_basis * probe
		var point := float_body.global_position + offset
		if not water_bounds.has_point(Vector2(point.x, point.z)):
			continue
		var east_north := Vector2(point.x, -point.z)
		if sampler.regional_bed and (sampler.regional_depth(east_north) <= 0.0 or not is_finite(terrain.ground_at(point.x, point.z))):
			continue
		var surface := sampler.water(conditions, east_north)
		var depth := surface - point.y
		if depth <= 0.0 or (terrain and terrain.ground_at(point.x, point.z) >= surface):
			continue
		var speed := (float_body.linear_velocity + float_body.angular_velocity.cross(offset)).y
		var surface_speed := (surface - sampler.water(previous, east_north)) / delta
		var lift := clampf(minf(depth, 1.1) * 1350.0 - (speed - surface_speed) * 130.0, 0.0, 1500.0)
		float_body.apply_force(Vector3.UP * lift, offset)
	if water_bounds.has_point(Vector2(float_body.position.x, float_body.position.z)) and float_body.position.y < water_level + 0.8 \
		and (not terrain or terrain.ground_at(float_body.position.x, float_body.position.z) < water_level):
		var current: Vector2 = conditions.current
		var wind: Vector2 = conditions.wind
		var velocity := float_body.linear_velocity
		var drag := (Vector3(current.x, 0.0, -current.y) - Vector3(velocity.x, 0.0, velocity.z)) * 59.0
		float_body.apply_central_force(drag + Vector3(wind.x, 0.0, -wind.y) * 2.4)
	if not flyover:
		var direction := nav_input()
		float_body.apply_central_force(Vector3(direction.x, 0.0, direction.y) * 160.0)
	if float_body.position.y < water_level - 7.0:
		reset_buoy()
