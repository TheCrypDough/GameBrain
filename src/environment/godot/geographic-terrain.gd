extends Node3D

const TERRAIN_LAYER := 2

var highest := 0.0
var lowest := 0.0

func load_terrain(geography: Dictionary) -> bool:
	var content: Node
	var path := "res://terrain.glb"
	# The editor can supply an imported scene. A freshly extracted kit can read the GLB directly.
	if ResourceLoader.exists(path, "PackedScene"):
		var packed := ResourceLoader.load(path, "PackedScene") as PackedScene
		if packed:
			content = packed.instantiate()
	else:
		var document := GLTFDocument.new()
		var gltf := GLTFState.new()
		if document.append_from_file(path, gltf) == OK:
			content = document.generate_scene(gltf)
	if not content is Node3D:
		if content:
			content.free()
		return false
	var placement: Dictionary = geography.placement
	highest = float(geography.elevation.max)
	lowest = float(geography.elevation.min)
	position = Vector3(-float(placement.east), -float(placement.up), float(placement.north))
	add_child(content)
	var meshes := content.find_children("*", "MeshInstance3D", true, false)
	if content is MeshInstance3D:
		meshes.push_front(content)
	var colliders := 0
	for candidate in meshes:
		var mesh := candidate as MeshInstance3D
		if not mesh.mesh:
			continue
		var shape := mesh.mesh.create_trimesh_shape()
		if not shape:
			continue
		var body := StaticBody3D.new()
		body.collision_layer = TERRAIN_LAYER
		body.collision_mask = 0
		var collider := CollisionShape3D.new()
		collider.shape = shape
		mesh.add_child(body)
		body.add_child(collider)
		colliders += 1
	return colliders > 0

func ground_at(x: float, z: float) -> float:
	var query := PhysicsRayQueryParameters3D.create(
		Vector3(x, highest + 1.0, z), Vector3(x, lowest - 1.0, z), TERRAIN_LAYER)
	var hit := get_world_3d().direct_space_state.intersect_ray(query)
	return float(hit.position.y) if not hit.is_empty() else -INF
