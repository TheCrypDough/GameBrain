extends Node3D

const Cloth = preload("res://live-cloth.gd")
const Body = preload("res://fitting-body.gd")
const Surface = preload("res://fitting-surface.gd")

var cloth := Cloth.new()
var body := Body.new()
var surface := Surface.new()
var model: Dictionary
var receipt: Dictionary
var proxy := MeshInstance3D.new()
var proxy_mesh := ArrayMesh.new()
var proxy_material := StandardMaterial3D.new()
var indices := PackedInt32Array()
var error_message := "The saved fitting data is unavailable."

func load_fitting(mounted: bool = false) -> bool:
	add_child(cloth)
	add_child(proxy)
	var data: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://fitting.json"))
	var build: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://fitting-build.json"))
	if not data is Dictionary or not build is Dictionary:
		return false
	model = data
	receipt = build
	if mounted:
		if not model.get("mount") is Dictionary or float(model.mount.scale) <= 0:
			return false
		position = Vector3(float(model.mount.origin[0]), float(model.mount.origin[1]), float(model.mount.origin[2]))
		scale = Vector3.ONE * float(model.mount.scale)
	var motion := FileAccess.get_file_as_bytes("res://body-motion.bin")
	if not body.setup(model, motion) or not cloth.setup(model, false, body):
		error_message = "The sampled body motion or cloth geometry is incomplete."
		return false
	var garment := load_garment()
	if not garment:
		error_message = "The imported garment is unavailable."
		return false
	add_child(garment)
	if not surface.bind(garment, cloth.rest, self):
		error_message = surface.error_message
		return false
	for face in body.faces:
		# The fitting uses glTF winding. Godot renders front faces clockwise.
		indices.append_array(PackedInt32Array([int(face[0]), int(face[2]), int(face[1])]))
	proxy_material.albedo_color = Color("829bad")
	proxy_material.roughness = 0.85
	proxy.mesh = proxy_mesh
	paint()
	return true

func load_garment() -> Node3D:
	const path := "res://garment.glb"
	if ResourceLoader.exists(path, "PackedScene"):
		var scene := load(path) as PackedScene
		if scene:
			return scene.instantiate() as Node3D
	# The extracted workspace can be tested before the editor's first import.
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.is_empty():
		return null
	var document := GLTFDocument.new()
	var state := GLTFState.new()
	if document.append_from_buffer(bytes, "", state, GLTFDocument.IMPORT_FLAG_FORCE_DISABLE_MESH_COMPRESSION) != OK:
		return null
	return document.generate_scene(state) as Node3D

func advance(delta: float, wind: Vector3, gravity: Vector3, rain: float) -> void:
	if cloth.advance(delta, wind / scale.x, gravity / scale.x, rain):
		paint()

func reset(rain: float = 0.0) -> void:
	cloth.reset(rain)
	paint()

func paint() -> void:
	surface.update(cloth.points, model.triangles)
	if not proxy.visible:
		return
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = body.vertices
	arrays[Mesh.ARRAY_INDEX] = indices
	var normals := Surface.smooth_normals(body.vertices, body.faces)
	for i in range(normals.size()):
		normals[i] = normals[i].normalized()
	arrays[Mesh.ARRAY_NORMAL] = normals
	proxy_mesh.clear_surfaces()
	proxy_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	proxy_mesh.surface_set_material(0, proxy_material)
