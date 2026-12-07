extends Node3D

const FabricShader = preload("res://live-cloth.gdshader")
const STEP := 1.0 / 120.0
const PASSES := 6

var points := PackedVector3Array()
var rest := PackedVector3Array()
var previous := PackedVector3Array()
var velocity := PackedVector3Array()
var force := PackedVector3Array()
var inverse_mass := PackedFloat64Array()
var lambda := PackedFloat64Array()
var contact := PackedByteArray()
var links: Array
var area: Array
var triangles: Array
var movable := PackedInt32Array()
var normals := PackedVector3Array()
var fitting: RefCounted
var world_scale := 1.0
var columns: int
var fabric: Dictionary
var collider: Dictionary
var carry := 0.0
var wetness := 0.0
var contacts := 0
var surface: ArrayMesh
var cloth_material: ShaderMaterial

func setup(model: Dictionary, draw: bool = true, fitted_body: RefCounted = null) -> bool:
	if model.get("schema") != 1 or (not fitted_body and model.positions.size() != int(model.rows) * int(model.columns)):
		return false
	fitting = fitted_body
	world_scale = float(model.get("mount", {}).get("scale", 1.0))
	columns = int(model.get("columns", 0))
	fabric = model.fabric
	collider = model.get("collider", {})
	links = model.links
	area = model.area
	triangles = model.triangles if fitting else []
	for point in model.positions:
		rest.append(Vector3(point[0], point[1], point[2]))
	for i in range(rest.size()):
		if (fitting and not fitting.pins.has(i)) or (not fitting and i >= columns):
			movable.append(i)
	points = rest.duplicate()
	previous.resize(rest.size())
	velocity.resize(rest.size())
	force.resize(rest.size())
	normals.resize(rest.size())
	inverse_mass.resize(rest.size())
	lambda.resize(links.size())
	contact.resize(rest.size())
	reset()
	if draw and not fitting:
		setup_view(model)
	return true

func reset(rain: float = 0.0) -> void:
	wetness = clampf(rain / 62.0, 0.0, 1.0)
	carry = 0.0
	contacts = 0
	points = rest.duplicate()
	velocity.fill(Vector3.ZERO)
	contact.fill(0)
	if fitting:
		fitting.pose(0.0, points, true)
	for i in movable:
		project_contact(i)
	paint()

func project_contact(index: int) -> void:
	var point := points[index]
	if fitting:
		var corrected: Vector3 = fitting.contact_point(point)
		if corrected != point:
			points[index] = corrected
			contact[index] = 1
		return
	var deck: float = collider.deck
	var side := float(collider.halfWidth) - absf(point.x)
	var end := float(collider.halfLength) - absf(point.z)
	var top := deck - point.y
	var bottom := point.y - float(collider.bottom)
	var penetration := minf(minf(side, end), minf(top, bottom))
	if penetration > 0.0:
		if penetration == top:
			point.y = deck
		elif penetration == bottom:
			point.y = collider.bottom
		elif penetration == side:
			point.x = (-1.0 if point.x < 0.0 else 1.0) * float(collider.halfWidth)
		else:
			point.z = (-1.0 if point.z < 0.0 else 1.0) * float(collider.halfLength)
		contact[index] = 1
	var center := Vector3(collider.x, clampf(point.y, collider.low, collider.high), collider.z)
	var delta := point - center
	var distance := delta.length()
	var radius: float = collider.radius
	if distance < radius:
		var offset := radius / maxf(distance, 1e-8) - 1.0
		if (point.y >= deck and point.y + delta.y * offset < deck) or distance < 1e-8:
			var slice := sqrt(radius * radius - delta.y * delta.y)
			var flat := Vector2(delta.x, delta.z)
			var direction := flat.normalized() if flat.length() > 1e-8 else Vector2(0, 1)
			point.x = center.x + direction.x * slice
			point.z = center.z + direction.y * slice
		else:
			point += delta * offset
		contact[index] = 1
	points[index] = point

func substep(wind: Vector3, gravity: Vector3, rain: float) -> void:
	var target := clampf(rain / 62.0, 0.0, 1.0)
	var absorption: float = fabric.absorption if target > wetness else 0.12
	wetness += (target - wetness) * (1.0 - exp(-absorption * STEP))
	var density: float = fabric.density * (1.0 + fabric.wetGain * wetness)
	var loss := exp(-(1.9 + wetness * 0.75) * STEP)
	if fitting:
		fitting.pose(STEP, points, false)
		normals.fill(Vector3.ZERO)
		for triangle in triangles:
			var a := int(triangle[0])
			var b := int(triangle[1])
			var c := int(triangle[2])
			var normal := (points[b] - points[a]).cross(points[c] - points[a])
			for vertex in [a, b, c]:
				normals[vertex] += normal
	for i in movable:
		var face: Vector3
		if fitting:
			face = normals[i].normalized()
		else:
			var col := i % columns
			var across := points[i if col == columns - 1 else i + 1] - points[i if col == 0 else i - 1]
			var along := points[mini(i + columns, points.size() - columns + col)] - points[i - columns]
			face = across.cross(along).normalized()
		# The mesh uses source units. Wind, gravity and the physical limits use metres.
		var flow := (wind - velocity[i] * world_scale).limit_length(31.0)
		var incidence := face.dot(flow)
		force[i] = (face * (0.44 * incidence * absf(incidence) / density) + flow * (0.077 * flow.length() / density)).limit_length(36.0) / world_scale
		inverse_mass[i] = 1.0 / (float(area[i]) * world_scale * world_scale * density)
		previous[i] = points[i]
	for i in movable:
		velocity[i] = velocity[i] * loss + force[i] * STEP + gravity * (STEP / world_scale)
		points[i] += velocity[i] * STEP
	contact.fill(0)
	lambda.fill(0.0)
	for pass_index in range(PASSES):
		for i in range(links.size()):
			var constraint: Array = links[i]
			var a := int(constraint[0])
			var b := int(constraint[1])
			var edge := points[a] - points[b]
			var distance := edge.length()
			if distance < 1e-7 or (inverse_mass[a] == 0.0 and inverse_mass[b] == 0.0):
				continue
			var alpha := float(constraint[3]) / (STEP * STEP)
			var correction := (float(constraint[2]) - distance - alpha * lambda[i]) / (inverse_mass[a] + inverse_mass[b] + alpha)
			lambda[i] += correction
			points[a] += edge * (inverse_mass[a] * correction / distance)
			points[b] -= edge * (inverse_mass[b] * correction / distance)
		if not fitting or pass_index == 0 or pass_index == PASSES - 1:
			for i in movable:
				project_contact(i)
	contacts = 0
	for i in movable:
		contacts += contact[i]
		var friction := 0.76 if contact[i] else 1.0
		velocity[i] = ((points[i] - previous[i]) * (friction / STEP)).limit_length(12.0 / world_scale)

func advance(delta: float, wind: Vector3, gravity: Vector3, rain: float) -> bool:
	carry += clampf(delta, 0.0, 0.075)
	var stepped := false
	while carry + 1e-9 >= STEP:
		carry -= STEP
		substep(wind, gravity, rain)
		stepped = true
	if stepped:
		paint()
	return stepped

func paint() -> void:
	if surface:
		surface.surface_update_vertex_region(0, 0, points.to_byte_array())
		cloth_material.set_shader_parameter("wetness", wetness)

func setup_view(model: Dictionary) -> void:
	surface = ArrayMesh.new()
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_INDEX] = PackedInt32Array(model.triangles)
	var uv := PackedVector2Array()
	for coordinate in model.uv:
		uv.append(Vector2(coordinate[0], coordinate[1]))
	arrays[Mesh.ARRAY_TEX_UV] = uv
	surface.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {}, Mesh.ARRAY_FLAG_USE_DYNAMIC_UPDATE)
	surface.custom_aabb = AABB(Vector3(-2, 0, -2), Vector3(4, 3, 4))
	cloth_material = ShaderMaterial.new()
	cloth_material.shader = FabricShader
	cloth_material.set_shader_parameter("cloth_color", Color(fabric.color))
	mesh_part(surface, cloth_material, Vector3.ZERO)

	var suit := StandardMaterial3D.new()
	suit.albedo_color = Color("#263c44")
	var equipment := StandardMaterial3D.new()
	equipment.albedo_color = Color("#e4ded1")
	var torso := CapsuleMesh.new()
	torso.radius = collider.radius
	torso.height = float(collider.high) - float(collider.low) + float(collider.radius) * 2.0
	mesh_part(torso, suit, Vector3(collider.x, (float(collider.low) + float(collider.high)) * 0.5, collider.z))
	var head := SphereMesh.new()
	head.radius = 0.162
	head.height = 0.324
	mesh_part(head, equipment, Vector3(0, 1.47, -0.12))
	var cap := SphereMesh.new()
	cap.radius = 0.171
	cap.height = 0.18
	cap.is_hemisphere = true
	mesh_part(cap, suit, Vector3(0, 1.52, -0.12))
	var boot := CapsuleMesh.new()
	boot.radius = 0.095
	boot.height = 0.43
	for x in [-0.16, 0.16]:
		mesh_part(boot, suit, Vector3(x, 0.43, -0.08))

func mesh_part(mesh: Mesh, material: Material, at: Vector3) -> void:
	var part := MeshInstance3D.new()
	part.mesh = mesh
	part.material_override = material
	part.position = at
	add_child(part)
