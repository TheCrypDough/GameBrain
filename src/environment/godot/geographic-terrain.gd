extends Node3D

const TERRAIN_LAYER := 2
const BUILDING_LAYER := 4

var highest := 0.0
var lowest := 0.0
var highest_roof := 0.0
var building_count := 0
var terrain_count := 0

func load_terrain(geography: Dictionary) -> bool:
	var city: Dictionary = geography.get("city", {})
	var placement: Dictionary = geography.placement
	highest = float(geography.elevation.max)
	lowest = float(geography.elevation.min)
	highest_roof = maxf(highest, float(city.get("highestRoof", 0.0)) - float(placement.up))
	position = Vector3(-float(placement.east), -float(placement.up), float(placement.north))
	var path := "res://terrain.glb" if city.is_empty() else "res://district.glb"
	if not load_tile(path, city):
		return false
	var neighbors: Array = geography.get("landscape", {}).get("neighbors", [])
	for tile in neighbors:
		if not load_tile("res://" + str(tile.model), {}):
			return false
	return terrain_count == 1 + neighbors.size() and building_count == int(city.get("buildings", 0))

func load_tile(path: String, city: Dictionary) -> bool:
	var content: Node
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
	add_child(content)
	var meshes := content.find_children("*", "MeshInstance3D", true, false)
	if content is MeshInstance3D:
		meshes.push_front(content)
	for candidate in meshes:
		var mesh := candidate as MeshInstance3D
		if not mesh.mesh:
			continue
		var shape := mesh.mesh.create_trimesh_shape()
		if not shape:
			continue
		var ground := city.is_empty() or matches_terrain(mesh.mesh, city.terrainMesh)
		var body := StaticBody3D.new()
		body.collision_layer = TERRAIN_LAYER if ground else BUILDING_LAYER
		body.collision_mask = 0
		var collider := CollisionShape3D.new()
		collider.shape = shape
		mesh.add_child(body)
		body.add_child(collider)
		if ground:
			terrain_count += 1
		else:
			building_count += 1
	return true

func matches_terrain(mesh: Mesh, signature: Dictionary) -> bool:
	if mesh.get_surface_count() != 1:
		return false
	var geometry := mesh.surface_get_arrays(0)
	var bounds := mesh.get_aabb()
	var low: Array = signature.min
	var high: Array = signature.max
	return geometry[Mesh.ARRAY_VERTEX].size() == int(signature.vertices) \
		and geometry[Mesh.ARRAY_INDEX] != null and geometry[Mesh.ARRAY_INDEX].size() == int(signature.indices) \
		and bounds.position.distance_to(Vector3(low[0], low[1], low[2])) < 0.03 \
		and bounds.end.distance_to(Vector3(high[0], high[1], high[2])) < 0.03

func ground_at(x: float, z: float) -> float:
	return surface_at(x, z, highest, TERRAIN_LAYER)

func roof_at(x: float, z: float) -> float:
	return surface_at(x, z, highest_roof, BUILDING_LAYER)

func surface_at(x: float, z: float, ceiling: float, layer: int) -> float:
	var query := PhysicsRayQueryParameters3D.create(
		Vector3(x, ceiling + 1.0, z), Vector3(x, lowest - 1.0, z), layer)
	var hit := get_world_3d().direct_space_state.intersect_ray(query)
	return float(hit.position.y) if not hit.is_empty() else -INF
