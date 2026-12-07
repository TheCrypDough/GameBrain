extends Node3D

const Fitting = preload("res://fitting-garment.gd")

var fitting := Fitting.new()
var active := false
var wind: HSlider
var rain: HSlider
var orbit: HSlider
var centre: Vector3
var radius: float
@onready var camera: Camera3D = $Camera3D
@onready var controls: VBoxContainer = $HUD/Panel/Margin/Controls

func _ready() -> void:
	var heading := Label.new()
	heading.text = "Live garment fitting"
	heading.add_theme_font_size_override("font_size", 22)
	controls.add_child(heading)
	add_child(fitting)
	if not fitting.load_fitting():
		failure(fitting.error_message)
		return
	var body := fitting.body
	var bounds := AABB(fitting.cloth.rest[0], Vector3.ZERO)
	for point in fitting.cloth.rest:
		bounds = bounds.expand(point)
	for i in range(0, body.samples.size(), 3):
		bounds = bounds.expand(Vector3(body.samples[i], body.samples[i + 1], body.samples[i + 2]))
	centre = bounds.get_center()
	radius = maxf(0.1, bounds.size.length() * 0.5)
	heading.text = str(fitting.receipt.title).left(32)
	var info := Label.new()
	info.text = "%d attachments · Live cloth" % body.anchors.size()
	info.tooltip_text = "\n".join(fitting.receipt.credits.map(func(credit: Dictionary) -> String:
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
	proxy_button.toggled.connect(func(enabled: bool) -> void: fitting.proxy.visible = enabled)
	var reset := Button.new()
	reset.text = "Reset fitting"
	controls.add_child(reset)
	reset.pressed.connect(func() -> void: fitting.reset(rain.value))
	active = true
	print("GameBrain live garment ready.")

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

func _process(delta: float) -> void:
	if active:
		fitting.advance(delta, Vector3(wind.value, 0, wind.value * 0.18), Vector3.DOWN * 9.81, rain.value)
