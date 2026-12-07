extends RefCounted

const TOLERANCE := 0.00001

var bindings: Array[Dictionary]
var grid: Dictionary
var rest: PackedVector3Array
var error_message := "The imported garment must contain triangle surfaces."

func bind(root: Node3D, prepared: PackedVector3Array, fitting_frame: Node3D) -> bool:
	rest = prepared
	for i in range(rest.size()):
		var key := cell(rest[i])
		if not grid.has(key):
			grid[key] = []
		grid[key].append(i)
	var parts := root.find_children("*", "MeshInstance3D", true, false)
	var world_to_fitting := fitting_frame.global_transform.affine_inverse()
	if root is MeshInstance3D:
		parts.push_front(root)
	for child in parts:
		var part := child as MeshInstance3D
		var source := part.mesh
		var local_to_fitting := world_to_fitting * part.global_transform
		var surfaces: Array[Dictionary] = []
		if not source is ArrayMesh:
			return false
		for index in range(source.get_surface_count()):
			var arrays := source.surface_get_arrays(index)
			var map := PackedInt32Array()
			for value in arrays[Mesh.ARRAY_VERTEX]:
				var point: Vector3 = local_to_fitting * value
				var vertex := match_point(point)
				if vertex < 0:
					var distance := INF
					for fitted in rest:
						distance = minf(distance, point.distance_to(fitted))
					error_message = "Cannot join %s to the saved fitting. The nearest cloth point is %.3f mm away." % [part.name, distance * 1000.0]
					return false
				map.append(vertex)
			surfaces.append({"map": map, "arrays": arrays, "material": part.get_active_material(index), "name": source.surface_get_name(index)})
		bindings.append({"part": part, "mesh": ArrayMesh.new(), "surfaces": surfaces, "inverse": local_to_fitting.affine_inverse(),
			"normal_basis": local_to_fitting.basis.transposed()})
	return not bindings.is_empty()

func cell(point: Vector3) -> Vector3i:
	return Vector3i((point / TOLERANCE).floor())

func match_point(point: Vector3) -> int:
	var base := cell(point)
	var match_id := -1
	var distance := TOLERANCE * TOLERANCE
	for x in range(-1, 2):
		for y in range(-1, 2):
			for z in range(-1, 2):
				for i in grid.get(base + Vector3i(x, y, z), []):
					var delta := point.distance_squared_to(rest[int(i)])
					if delta < distance:
						distance = delta
						match_id = int(i)
	return match_id

func update(points: PackedVector3Array, triangles: Array) -> void:
	var normals := smooth_normals(points, triangles)
	for binding in bindings:
		var mesh: ArrayMesh = binding.mesh
		var part: MeshInstance3D = binding.part
		var inverse: Transform3D = binding.inverse
		var normal_basis: Basis = binding.normal_basis
		mesh.clear_surfaces()
		for surface in binding.surfaces:
			var arrays: Array = surface.arrays
			var map: PackedInt32Array = surface.map
			var positions: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
			var directions := PackedVector3Array()
			directions.resize(map.size())
			for vertex in range(map.size()):
				var index := map[vertex]
				positions[vertex] = inverse * points[index]
				directions[vertex] = (normal_basis * normals[index]).normalized()
			arrays[Mesh.ARRAY_VERTEX] = positions
			arrays[Mesh.ARRAY_NORMAL] = directions
			mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
			var index := mesh.get_surface_count() - 1
			mesh.surface_set_material(index, surface.material)
			mesh.surface_set_name(index, surface.name)
		part.mesh = mesh

static func smooth_normals(points: PackedVector3Array, faces: Array) -> PackedVector3Array:
	var normals := PackedVector3Array()
	normals.resize(points.size())
	for face in faces:
		var a := int(face[0])
		var b := int(face[1])
		var c := int(face[2])
		var area := (points[b] - points[a]).cross(points[c] - points[a])
		normals[a] += area
		normals[b] += area
		normals[c] += area
	return normals
