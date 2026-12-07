extends Node3D

const Cloth = preload("res://live-cloth.gd")
const Body = preload("res://fitting-body.gd")
const Surface = preload("res://fitting-surface.gd")

var cloth := Cloth.new()
var body := Body.new()
var surface := Surface.new()
var model: Dictionary
var active := false
var wind: HSlider
var rain: HSlider
var orbit: HSlider
var centre: Vector3
var radius: float
var proxy_mesh := ArrayMesh.new()
var proxy_material := StandardMaterial3D.new()
var indices := PackedInt32Array()

@onready var proxy: MeshInstance3D = $Proxy
@onready var camera: Camera3D = $Camera3D
@onready var controls: VBoxContainer = $HUD/Panel/Margin/Controls

func _ready() -> void:
	var heading := Label.new()
	heading.text = "Live garment fitting"
	heading.add_theme_font_size_override("font_size", 22)
	controls.add_child(heading)
	var data: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://fitting.json"))
	var receipt: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://fitting-build.json"))
	if not data is Dictionary or not receipt is Dictionary:
		failure("The saved fitting data is unavailable.")
		return
	model = data
	var motion := FileAccess.get_file_as_bytes("res://body-motion.bin")
	if not body.setup(model, motion):
		failure("The sampled body motion is incomplete.")
		return
	add_child(cloth)
	cloth.setup(model, false, body)
	var garment := load_garment()
	if not garment:
		failure("The imported garment is unavailable.")
		return
	add_child(garment)
	if not surface.bind(garment, cloth.rest, self):
		failure(surface.error_message)
		return
	for face in body.faces:
		# The fitting uses glTF winding. Godot renders front faces clockwise.
		indices.append_array(PackedInt32Array([int(face[0]), int(face[2]), int(face[1])]))
	proxy_material.albedo_color = Color("829bad")
	proxy_material.roughness = 0.85
	proxy.mesh = proxy_mesh
	paint()
	var bounds := AABB(cloth.rest[0], Vector3.ZERO)
	for point in cloth.rest:
		bounds = bounds.expand(point)
	for i in range(0, body.samples.size(), 3):
		bounds = bounds.expand(Vector3(body.samples[i], body.samples[i + 1], body.samples[i + 2]))
	centre = bounds.get_center()
	radius = maxf(0.1, bounds.size.length() * 0.5)
	heading.text = str(receipt.title).left(32)
	var info := Label.new()
	info.text = "%d attachments · Live cloth" % body.anchors.size()
	info.tooltip_text = "\n".join(receipt.credits.map(func(credit: Dictionary) -> String:
		return "%s · %s · %s" % [credit.title, credit.credit, credit.rights]))
	controls.add_child(info)
	wind = slider("Wind", "m/s", 18.0, 0.0)
	rain = slider("Rain", "mm/h", 62.0, 0.0)
	orbit = slider("View", "°", 360.0, 32.0)
	orbit.value_changed.connect(place_camera)
	place_camera(orbit.value)
	var buttons := HBoxContainer.new()
	controls.add_child(buttons)
	var motion_button := toggle("Body motion", buttons)
	motion_button.toggled.connect(func(enabled: bool) -> void: body.moving = enabled)
	var proxy_button := toggle("Show proxy", buttons)
	proxy_button.toggled.connect(func(enabled: bool) -> void: proxy.visible = enabled)
	var reset := Button.new()
	reset.text = "Reset fitting"
	controls.add_child(reset)
	reset.pressed.connect(func() -> void:
		cloth.reset(rain.value)
		paint())
	active = true
	print("GameBrain live garment ready.")

func load_garment() -> Node3D:
	const path := "res://garment.glb"
	if ResourceLoader.exists(path, "PackedScene"):
		var scene := load(path) as PackedScene
		if scene:
			return scene.instantiate() as Node3D
	# A just-extracted workspace has source bytes before the editor's first import.
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.is_empty():
		return null
	var document := GLTFDocument.new()
	var state := GLTFState.new()
	if document.append_from_buffer(bytes, "", state, GLTFDocument.IMPORT_FLAG_FORCE_DISABLE_MESH_COMPRESSION) != OK:
		return null
	return document.generate_scene(state) as Node3D

func failure(message: String) -> void:
	var status := Label.new()
	status.text = message
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	controls.add_child(status)
	push_error(message)

func toggle(text: String, parent: Control) -> CheckButton:
	var button := CheckButton.new()
	button.text = text
	button.button_pressed = true
	parent.add_child(button)
	return button

func slider(text: String, unit: String, maximum: float, value: float) -> HSlider:
	var label := Label.new()
	var control := HSlider.new()
	control.max_value = maximum
	control.step = 1.0
	control.value = value
	control.custom_minimum_size.y = 20.0
	control.accessibility_name = text
	var update := func(amount: float) -> void: label.text = "%s · %d %s" % [text, int(amount), unit]
	update.call(value)
	control.value_changed.connect(update)
	controls.add_child(label)
	controls.add_child(control)
	return control

func place_camera(degrees: float) -> void:
	var angle := deg_to_rad(degrees)
	camera.near = radius / 150.0
	camera.far = radius * 18.0
	camera.position = centre + Vector3(sin(angle), 0.24, cos(angle)) * radius * 3.5
	camera.look_at(to_global(centre), global_transform.basis.y.normalized())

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

func _process(delta: float) -> void:
	if active and cloth.advance(delta, Vector3(wind.value, 0, wind.value * 0.18), Vector3.DOWN * 9.81, rain.value):
		paint()
