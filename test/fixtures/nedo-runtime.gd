extends SceneTree

func _initialize() -> void:
	call_deferred("_verify")

func check(condition: bool, message: String) -> bool:
	if not condition:
		push_error(message)
		quit(1)
	return condition

func point(values: Array) -> Vector3:
	return Vector3(values[0], values[1], values[2])

func _verify() -> void:
	var clip := load("res://deformation.glb") as PackedScene
	if not check(clip != null, "The downloaded GLB did not import as a Godot scene."):
		return
	var model := clip.instantiate()
	root.add_child(model)
	var instances := model.find_children("*", "MeshInstance3D", true, false)
	var players := model.find_children("*", "AnimationPlayer", true, false)
	if not check(instances.size() == 1 and players.size() == 1, "Expected one deforming mesh and an animation player."):
		return
	var body := instances[0] as MeshInstance3D
	var player := players[0] as AnimationPlayer
	var reference: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://runtime-poses.json"))
	if not check(body.get_blend_shape_count() == int(reference.morphTargets), "The morph target count changed at import."):
		return
	var animation := player.get_animation("Deformation")
	var duration := float(reference.samples[-1][0])
	if not check(animation != null and absf(animation.length - duration) < 0.000001, "The animation duration changed at import."):
		return
	var base: Array = reference.base
	var mapping: Array[PackedInt32Array] = []
	var textured := false
	for surface in body.mesh.get_surface_count():
		var geometry := body.mesh.surface_get_arrays(surface)
		var material := body.mesh.surface_get_material(surface) as BaseMaterial3D
		if material and material.albedo_texture:
			textured = true
		var indices := PackedInt32Array()
		for vertex: Vector3 in geometry[Mesh.ARRAY_VERTEX]:
			var match_index := -1
			for index in base.size():
				if vertex.distance_to(point(base[index])) < 0.0001:
					match_index = index
					break
			if not check(match_index >= 0, "An imported base vertex is absent from the original rollout."):
				return
			indices.append(match_index)
		mapping.append(indices)
		if reference.authored and not check(not geometry[Mesh.ARRAY_TEX_UV].is_empty() and
			not geometry[Mesh.ARRAY_COLOR].is_empty(), "The authored UV or color layer was lost."):
			return
	if reference.authored and not check(textured and mapping.size() == 2, "The authored material surfaces or texture were lost."):
		return
	player.play("Deformation")
	var maximum := 0.0
	for sample: Array in reference.samples:
		player.seek(float(sample[0]), true)
		var evaluated := body.bake_mesh_from_current_blend_shape_mix()
		if not check(evaluated != null, "Godot did not evaluate the current morph pose."):
			return
		for surface in mapping.size():
			var vertices: PackedVector3Array = evaluated.surface_get_arrays(surface)[Mesh.ARRAY_VERTEX]
			var indices := mapping[surface]
			if not check(vertices.size() == indices.size(), "The evaluated topology changed."):
				return
			for index in vertices.size():
				maximum = maxf(maximum, vertices[index].distance_to(point(sample[1][indices[index]])))
	if check(maximum < 0.0003, "Godot cloth positions differ from the solver by " + str(maximum) + " metres."):
		print("CLOTH_GLTF ", JSON.stringify({"duration": animation.length, "surfaces": mapping.size(), "error": maximum}))
		quit()
