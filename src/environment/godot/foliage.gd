extends RefCounted

const SHADER = preload("res://canopy.gdshader")
const FILE := "res://foliage.json"
const LABELS: Array[String] = ["Evergreen", "Broadleaf", "Shrub"]
const STIFFNESS_LAG: Array[float] = [0.53, 0.38, 0.18]

var groups: Dictionary = {}
var trunks: Array[ArrayMesh] = []
var crowns: Array[ArrayMesh] = []
var bark: Array[ShaderMaterial] = []
var leaves: Array[ShaderMaterial] = []

func load_record(receipt: Dictionary, expected_models: PackedStringArray) -> bool:
	var file := FileAccess.open(FILE, FileAccess.READ)
	if not file or file.get_length() > 3_000_000 or receipt.get("schema") != 1 \
			or receipt.get("file") != "foliage.json" or FileAccess.get_sha256(FILE) != receipt.get("sha256"):
		return false
	var record: Variant = JSON.parse_string(file.get_as_text())
	if not record is Dictionary or record.get("schema") != 1 or not record.get("groups") is Array \
			or record.groups.size() != expected_models.size():
		return false
	var count := 0
	for group in record.groups:
		if not group is Dictionary or not group.get("model") is String or not group.get("plants") is Array:
			return false
		var model := "res://" + str(group.model)
		if groups.has(model) or not expected_models.has(model) or group.plants.size() > 1681:
			return false
		for plant in group.plants:
			if not plant is Array or plant.size() != 6:
				return false
			for value in plant:
				if not (value is float or value is int) or not is_finite(value):
					return false
			if plant[0] < 0 or plant[0] >= LABELS.size() or plant[0] != floorf(plant[0]) \
					or absf(plant[1]) > 100_000.0 or absf(plant[2]) > 100_000.0 or absf(plant[3]) > 20_000.0 \
					or plant[4] < 0.5 or plant[4] > 16.0 or plant[5] < 0.0 or plant[5] > 6.284:
				return false
		groups[model] = group.plants
		count += group.plants.size()
	if count != int(receipt.get("count", -1)):
		return false
	build_species()
	return true

func build_species() -> void:
	for kind in range(LABELS.size()):
		var trunk := CylinderMesh.new()
		var trunk_height: float = [0.58, 0.72, 0.59][kind]
		trunk.height = trunk_height
		trunk.bottom_radius = 0.04 if kind != 1 else 0.055
		trunk.top_radius = trunk.bottom_radius * 0.48
		trunk.radial_segments = 7
		trunk.rings = 3
		var wood := surface()
		wood.append_from(trunk, 0, Transform3D(Basis.IDENTITY, Vector3.UP * trunk_height * 0.5))
		trunks.append(wood.commit())
		var foliage := surface()
		if kind == 0:
			append_cone(foliage, 0.246, 0.55, 0.47)
			append_cone(foliage, 0.184, 0.47, 0.66)
			append_cone(foliage, 0.111, 0.39, 0.805)
		else:
			var spread := 1.4 if kind == 2 else 1.0
			append_crown(foliage, Vector3(0.0, 0.69, 0.0), Vector3(0.63 * spread, 0.62, 0.58 * spread))
			append_crown(foliage, Vector3(-0.21 * spread, 0.6, -0.03), Vector3(0.38 * spread, 0.35, 0.46))
			append_crown(foliage, Vector3(0.2 * spread, 0.56, 0.11), Vector3(0.46 * spread, 0.42, 0.37))
		crowns.append(foliage.commit())
		bark.append(material(Color("#514130"), STIFFNESS_LAG[kind], 0.0))
		var color := Color(["#315339", "#4c723b", "#677c46"][kind])
		leaves.append(material(color, STIFFNESS_LAG[kind], 1.0))

func surface() -> SurfaceTool:
	var mesh := SurfaceTool.new()
	mesh.begin(Mesh.PRIMITIVE_TRIANGLES)
	return mesh

func append_cone(mesh: SurfaceTool, radius: float, height: float, center: float) -> void:
	var cone := CylinderMesh.new()
	cone.bottom_radius = radius
	cone.top_radius = 0.007
	cone.height = height
	cone.radial_segments = 7
	cone.rings = 3
	mesh.append_from(cone, 0, Transform3D(Basis.IDENTITY, Vector3.UP * center))

func append_crown(mesh: SurfaceTool, center: Vector3, size: Vector3) -> void:
	var sphere := SphereMesh.new()
	sphere.height = 1.0
	sphere.radius = 0.5
	sphere.radial_segments = 8
	sphere.rings = 4
	mesh.append_from(sphere, 0, Transform3D(Basis.from_scale(size), center))

func material(color: Color, lag: float, leaf: float) -> ShaderMaterial:
	var result := ShaderMaterial.new()
	result.shader = SHADER
	result.set_shader_parameter("tint", color)
	result.set_shader_parameter("crown_lag", lag)
	result.set_shader_parameter("leaf", leaf)
	return result

func mount(model: String, tile: Node3D) -> void:
	var plants: Array = groups.get(model, [])
	if plants.is_empty():
		return
	var canopy := Node3D.new()
	canopy.name = "Woodland"
	tile.add_child(canopy)
	for kind in range(LABELS.size()):
		var transforms: Array[Transform3D] = []
		var variants := PackedColorArray()
		for plant in plants:
			if int(plant[0]) != kind:
				continue
			var height := float(plant[4])
			var basis := Basis(Vector3.UP, float(plant[5])).scaled(Vector3.ONE * height)
			transforms.append(Transform3D(basis, Vector3(plant[1], plant[3], -plant[2])))
			variants.append(Color(fposmod(plant[5] * 0.73, 1.0), 0.0, 0.0, 1.0))
		if not transforms.is_empty():
			batch(canopy, LABELS[kind] + " bark", trunks[kind], bark[kind], transforms, variants)
			batch(canopy, LABELS[kind] + " crowns", crowns[kind], leaves[kind], transforms, variants)

func batch(parent: Node3D, label: String, mesh: ArrayMesh, shader: ShaderMaterial,
		transforms: Array[Transform3D], variants: PackedColorArray) -> void:
	var instances := MultiMesh.new()
	instances.transform_format = MultiMesh.TRANSFORM_3D
	instances.use_custom_data = true
	instances.mesh = mesh
	instances.instance_count = transforms.size()
	for index in range(transforms.size()):
		instances.set_instance_transform(index, transforms[index])
		instances.set_instance_custom_data(index, variants[index])
	# Include the extra wind displacement in the render culling bounds.
	instances.custom_aabb = instances.get_aabb().grow(3.0)
	var node := MultiMeshInstance3D.new()
	node.name = label
	node.multimesh = instances
	node.material_override = shader
	parent.add_child(node)

func update_wind(state: Dictionary, east: float, north: float, seed: int) -> void:
	var drift: Vector2 = state.wind_drift
	var x := east - drift.x
	var y := north - drift.y
	var seed_phase := float(seed % 997) / 997.0 * TAU
	var phase := Vector2(fposmod(TAU * (0.85 * x + 0.53 * y) / 43.0 + seed_phase, TAU),
		fposmod(TAU * (-0.39 * x + 0.92 * y) / 16.0 - seed_phase, TAU))
	for shader in bark + leaves:
		shader.set_shader_parameter("field_phase", phase)
		shader.set_shader_parameter("base_wind", state.base_wind)
		shader.set_shader_parameter("gust_strength", state.gust_strength)
