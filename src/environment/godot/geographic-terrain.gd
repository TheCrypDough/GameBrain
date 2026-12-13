extends Node3D

const Foliage = preload("res://foliage.gd")
const Traffic = preload("res://traffic.gd")
const Shore = preload("res://shore.gdshader")

const TERRAIN_LAYER := 2
const BUILDING_LAYER := 4
const APPROACH_METERS := 192.0
const VIEW_MARGIN_METERS := 64.0

var highest := 0.0
var lowest := 0.0
var highest_roof := 0.0
var building_count := 0
var terrain_count := 0
var landscape_bounds := Rect2()
var tiles: Array[Dictionary] = []
var pending: Dictionary = {}
var unavailable_tiles := 0
var foliage: Foliage
var street_models: Dictionary = {}
var traffic: Traffic
var shore: ShaderMaterial

func load_terrain(geography: Dictionary, still_level := 0.0) -> bool:
	if geography.has("coastalWaves") or geography.has("regionalWater"):
		shore = ShaderMaterial.new()
		shore.shader = Shore
		shore.set_shader_parameter("still_level", still_level)
	var city: Dictionary = geography.get("city", {})
	var placement: Dictionary = geography.placement
	var city_chunks: Array = city.get("chunks", [])
	var combined_city := city if city_chunks.is_empty() else {}
	highest = float(geography.elevation.max)
	lowest = float(geography.elevation.min)
	highest_roof = maxf(highest, float(city.get("highestRoof", 0.0)) - float(placement.up))
	position = Vector3(-float(placement.east), -float(placement.up), float(placement.north))
	var primary := "res://terrain.glb" if combined_city.is_empty() else "res://district.glb"
	var landscape: Dictionary = geography.get("landscape", {})
	var neighbors: Array = landscape.get("neighbors", [])
	for street in city.get("streets", {}).get("models", []):
		var index := int(street.tile)
		var ground_path := primary if index == 1 else "res://" + str(neighbors[index - 2].model)
		street_models[ground_path] = "res://" + str(street.model)
	if geography.has("traffic"):
		traffic = Traffic.new()
		add_child(traffic)
		# Baked routes already use launch coordinates.
		traffic.position = -position
		if not traffic.setup(geography.traffic, read_tile("res://traffic.glb"), street_resident):
			return false
	if geography.has("flightMap"):
		landscape_bounds = tile_bounds(geography.flightMap.bounds)
	if geography.has("foliage"):
		var models := PackedStringArray([primary])
		for neighbor in neighbors:
			models.append("res://" + str(neighbor.model))
		foliage = Foliage.new()
		if not foliage.load_record(geography.foliage, models):
			return false
		landscape_bounds = tile_bounds(geography.foliage.primaryGrid)
	if landscape.has("primaryGrid"):
		landscape_bounds = tile_bounds(landscape.bounds)
		var half := float(placement.span) * 0.5
		var water := Rect2(Vector2(-half, -half), Vector2(half * 2.0, half * 2.0)).grow(2.0)
		tiles.append(describe_tile(primary, landscape.primaryGrid, water, combined_city))
		for neighbor in neighbors:
			tiles.append(describe_tile("res://" + str(neighbor.model), neighbor.grid, water, {}))
		for chunk in city_chunks:
			tiles.append(describe_tile("res://" + str(chunk.model), chunk.bounds, water, {}, int(chunk.buildings)))
		if landscape.has("overview") and not mount_overview(landscape.overview):
			push_warning("Terrain overview unavailable. Detailed tiles will still load on approach.")
		for tile in tiles:
			if tile.keep and not install_tile(tile, read_tile(tile.path)):
				return false
		return terrain_count > 0
	if not mount_tile(read_tile(primary), city, 0, primary):
		return false
	for tile in neighbors:
		var path := "res://" + str(tile.model)
		if not mount_tile(read_tile(path), {}, 0, path):
			return false
	return terrain_count == 1 + neighbors.size() and building_count == int(city.get("buildings", 0))

func street_resident(point: Vector2) -> bool:
	if tiles.is_empty():
		return true
	for tile in tiles:
		if tile.has("node") and street_models.has(tile.path) and distance_to_tile(tile.bounds, point) == 0.0:
			return true
	return false

func tile_bounds(grid: Dictionary) -> Rect2:
	var origin := Vector2(float(grid.westMeters) + position.x, -float(grid.northMeters) + position.z)
	var size := Vector2(float(grid.eastMeters) - float(grid.westMeters), float(grid.northMeters) - float(grid.southMeters))
	return Rect2(origin, size)

func describe_tile(path: String, grid: Dictionary, water: Rect2, city: Dictionary, chunk_buildings := 0) -> Dictionary:
	var bounds := tile_bounds(grid)
	return {"path": path, "bounds": bounds, "keep": bounds.intersects(water, true), "city": city,
		"chunk_buildings": chunk_buildings, "grounds": 1 if chunk_buildings == 0 else 0,
		"buildings": int(city.get("buildings", 0)) + chunk_buildings}

func read_tile(path: String) -> Node:
	# The editor can supply an imported scene. A freshly extracted kit can read the GLB directly.
	if ResourceLoader.exists(path, "PackedScene"):
		var packed := ResourceLoader.load(path, "PackedScene", ResourceLoader.CACHE_MODE_IGNORE) as PackedScene
		return packed.instantiate() if packed else null
	var document := GLTFDocument.new()
	var gltf := GLTFState.new()
	return document.generate_scene(gltf) if document.append_from_file(path, gltf) == OK else null

func install_tile(tile: Dictionary, content: Node) -> bool:
	var model := mount_tile(content, tile.city, tile.chunk_buildings, tile.path)
	if not model:
		return false
	tile.node = model
	if tile.has("overview"):
		tile.overview.hide()
	return true

func mount_overview(record: Dictionary) -> bool:
	var model := read_tile("res://" + str(record.get("file", "")))
	if not model is Node3D:
		if model:
			model.free()
		return false
	var names := {}
	var used := {}
	for entry in record.get("tiles", []):
		var path := "res://" + str(entry.model)
		var mesh := model.find_child(str(entry.node), true, false) as MeshInstance3D
		if not mesh or names.has(path) or used.has(mesh):
			model.free()
			return false
		names[path] = mesh
		used[mesh] = true
	var grounds := 0
	for tile in tiles:
		if not tile.grounds:
			continue
		grounds += 1
		if not names.has(tile.path):
			model.free()
			return false
	if names.size() != grounds:
		model.free()
		return false
	for tile in tiles:
		if tile.grounds:
			tile.overview = names[tile.path]
			if shore:
				tile.overview.material_override = shore
	add_child(model)
	return true

func mount_tile(content: Node, city: Dictionary, chunk_buildings := 0, path := "") -> Node3D:
	if not content is Node3D:
		if content:
			content.free()
		return null
	var grounds := 0
	var buildings := 0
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
		var ground := chunk_buildings == 0 and (city.is_empty() or matches_terrain(mesh.mesh, city.terrainMesh))
		var body := StaticBody3D.new()
		body.collision_layer = TERRAIN_LAYER if ground else BUILDING_LAYER
		body.collision_mask = 0
		var collider := CollisionShape3D.new()
		collider.shape = shape
		mesh.add_child(body)
		body.add_child(collider)
		if ground:
			if shore:
				mesh.material_override = shore
			grounds += 1
		else:
			buildings += 1
	if grounds != (1 if chunk_buildings == 0 else 0) or buildings != int(city.get("buildings", 0)) + chunk_buildings:
		content.free()
		return null
	var tile := content as Node3D
	if (foliage and chunk_buildings == 0) or street_models.has(path):
		tile = Node3D.new()
		tile.add_child(content)
		if street_models.has(path):
			var streets := read_tile(street_models[path])
			if not streets is Node3D:
				if streets:
					streets.free()
				tile.free()
				return null
			streets.name = "StreetSurface"
			tile.add_child(streets)
		if foliage:
			foliage.mount(path, tile)
	add_child(tile)
	terrain_count += grounds
	building_count += buildings
	return tile

func distance_to_tile(bounds: Rect2, focus: Vector2) -> float:
	return focus.distance_to(focus.clamp(bounds.position, bounds.end))

func destination_at(point: Vector2) -> Dictionary:
	if distance_to_tile(landscape_bounds, point) > 0.0:
		return {}
	var required: Array[Dictionary] = []
	var ground := landscape_bounds if tiles.is_empty() else Rect2()
	for tile in tiles:
		if distance_to_tile(tile.bounds, point) > 0.005:
			continue
		required.append(tile)
		if tile.grounds and distance_to_tile(tile.bounds, point) == 0.0:
			ground = tile.bounds
		if tile.get("failed", false):
			tile.erase("failed")
			unavailable_tiles -= 1
	if not ground.has_area():
		return {}
	return {"point": point, "bounds": ground, "tiles": required}

func landing_height(destination: Dictionary) -> float:
	var point: Vector2 = destination.point
	var ground := ground_at(point.x, point.y)
	if not is_finite(ground):
		# Only the height probe moves inward when a float32 edge misses its nominal bounds.
		var inset: Rect2 = destination.bounds.grow(-0.01)
		var probe := point.clamp(inset.position, inset.end)
		ground = ground_at(probe.x, probe.y)
	if not is_finite(ground):
		return -INF
	return maxf(ground, roof_at(point.x, point.y))

func loaded_at(point: Vector2) -> bool:
	for tile in tiles:
		if not tile.has("node") and distance_to_tile(tile.bounds, point) < 1.25:
			return false
	return true

func update_visible_tiles(focus: Vector2, view_radius: float, destination: Dictionary = {}, buoy: Vector2 = Vector2.INF) -> void:
	var approach := maxf(APPROACH_METERS, view_radius + VIEW_MARGIN_METERS)
	var release := approach + VIEW_MARGIN_METERS
	var nearest: Dictionary = {}
	var nearest_distance := approach
	var required: Array = destination.get("tiles", [])
	for tile in tiles:
		if tile.keep or tile.get("failed", false):
			continue
		if not destination.is_empty():
			# Keep the previous view live until the player can land or cancels.
			if required.has(tile) and not tile.has("node"):
				nearest = tile
				break
			continue
		var bounds: Rect2 = tile.bounds
		var distance := distance_to_tile(bounds, focus)
		if buoy.is_finite() and distance_to_tile(bounds, buoy) < 32.0:
			distance = 0.0
		if tile.has("node"):
			if distance > release:
				tile.node.hide()
				tile.node.queue_free()
				tile.erase("node")
				if tile.has("overview"):
					tile.overview.show()
				terrain_count -= int(tile.grounds)
				building_count -= int(tile.buildings)
		elif distance <= nearest_distance:
			nearest = tile
			nearest_distance = distance
	if not pending.is_empty():
		var status := ResourceLoader.load_threaded_get_status(pending.path)
		if status == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
			return
		var tile := pending
		pending = {}
		var packed := ResourceLoader.load_threaded_get(tile.path) as PackedScene
		var bounds: Rect2 = tile.bounds
		var wanted := distance_to_tile(bounds, focus) <= release or required.has(tile)
		wanted = wanted or (buoy.is_finite() and distance_to_tile(bounds, buoy) < 32.0)
		if not packed or (wanted and not install_tile(tile, packed.instantiate())):
			report_unavailable(tile)
		return
	if nearest.is_empty():
		return
	if ResourceLoader.exists(nearest.path, "PackedScene"):
		if ResourceLoader.load_threaded_request(nearest.path, "PackedScene", false, ResourceLoader.CACHE_MODE_IGNORE) == OK:
			pending = nearest
		else:
			report_unavailable(nearest)
	elif not FileAccess.file_exists(nearest.path) or not install_tile(nearest, read_tile(nearest.path)):
		report_unavailable(nearest)

func report_unavailable(tile: Dictionary) -> void:
	tile.failed = true
	unavailable_tiles += 1
	var label := "Building group unavailable: " if int(tile.chunk_buildings) > 0 else "Terrain tile unavailable: "
	push_warning(label + str(tile.path))

func _exit_tree() -> void:
	if not pending.is_empty():
		ResourceLoader.load_threaded_get(pending.path)
		pending = {}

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
