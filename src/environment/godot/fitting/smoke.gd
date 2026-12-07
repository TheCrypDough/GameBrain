extends SceneTree

const Cloth = preload("res://live-cloth.gd")
const Body = preload("res://fitting-body.gd")

func _initialize() -> void:
	call_deferred("check")

func check() -> void:
	var scene = load("res://fitting.tscn").instantiate()
	scene.position = Vector3(5, -1, 7)
	scene.rotation.y = 0.38
	root.add_child(scene)
	if not scene.active or scene.fitting.surface.bindings.is_empty() or scene.fitting.body.anchors.size() < 3:
		fail("The live fitting did not open with a textured garment and body anchors.")
		return
	scene.set_process(false)
	var model: Dictionary = scene.fitting.model
	var dry := scene.fitting.cloth as Cloth
	var storm := Cloth.new()
	root.add_child(storm)
	var body := Body.new()
	if not body.setup(model, FileAccess.get_file_as_bytes("res://body-motion.bin")) or not storm.setup(model, false, body):
		fail("Could not open the comparison fitting.")
		return
	var anchor := int(model.anchors[0].point)
	var before := dry.points[anchor]
	var gravity := Vector3.DOWN * 9.81
	var gust := Vector3(17, 0, 3)
	var collisions := 0
	for frame in range(36):
		dry.advance(Cloth.STEP, Vector3.ZERO, gravity, 0.0)
		storm.advance(Cloth.STEP, gust, gravity, 62.0)
		collisions += storm.contacts
	var travel := 0.0
	for i in range(dry.points.size()):
		if not dry.points[i].is_finite() or not storm.points[i].is_finite():
			fail("A cloth vertex left the finite fitting space.")
			return
		travel = maxf(travel, dry.points[i].distance_to(storm.points[i]))
	var anchor_delta := dry.points[anchor] - before
	var wetness := storm.wetness
	if not dry.points[anchor].is_equal_approx(storm.points[anchor]) or wetness <= 0.1:
		fail("The cloth effects moved a pin away from its body attachment or prevented rain absorption.")
		return
	var surfaces := 0
	var textured := 0
	var colored := 0
	scene.fitting.paint()
	for binding in scene.fitting.surface.bindings:
		var mesh: ArrayMesh = binding.mesh
		for index in range(mesh.get_surface_count()):
			var material := mesh.surface_get_material(index) as BaseMaterial3D
			var arrays := mesh.surface_get_arrays(index)
			if material and material.albedo_texture:
				textured += 1
			if arrays[Mesh.ARRAY_COLOR] != null:
				colored += 1
			surfaces += 1
	if surfaces == 0:
		fail("The fitted garment has no rendered surface.")
		return
	body.moving = false
	var last_pose := storm.points[anchor]
	storm.advance(1.0 / 30.0, gust, gravity, 62.0)
	if not storm.points[anchor].is_equal_approx(last_pose):
		fail("The attachment moved while the body was paused.")
		return
	storm.reset()
	if not storm.points[anchor].is_equal_approx(before):
		fail("Reset did not restore the first attachment pose.")
		return
	print("GameBrain fitting result: " + JSON.stringify({"pins": body.anchors.size(), "anchor": [anchor_delta.x, anchor_delta.y, anchor_delta.z],
		"surfaces": surfaces, "textured": textured, "colored": colored, "wetness": wetness,
		"travel": travel, "contacts": collisions}))
	quit()

func fail(message: String) -> void:
	push_error(message)
	quit(1)
