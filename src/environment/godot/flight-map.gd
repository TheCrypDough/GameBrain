extends CanvasLayer

signal open_requested
signal flight_requested(point: Vector2)
signal closed
signal return_requested

class Relief extends Control:
	signal selected(point: Vector2)
	var texture: Texture2D
	var bounds: Rect2
	var target := Vector2.ZERO

	func image_rect() -> Rect2:
		var extent := bounds.size * minf(size.x / bounds.size.x, size.y / bounds.size.y)
		return Rect2((size - extent) * 0.5, extent)

	func _draw() -> void:
		var rect := image_rect()
		draw_texture_rect(texture, rect, false)
		var origin := rect.position - bounds.position / bounds.size * rect.size
		var marker := origin + target / bounds.size * rect.size
		var corners := PackedVector2Array([Vector2(0, -7), Vector2(7, 0), Vector2(0, 7), Vector2(-7, 0)])
		for i in corners.size():
			corners[i] += origin
		draw_colored_polygon(corners, Color.WHITE)
		corners.append(corners[0])
		draw_polyline(corners, Color("#132828"), 2.0, true)
		draw_arc(marker, 12.0, 0, TAU, 48, Color("#132828"), 7.0, true)
		draw_arc(marker, 12.0, 0, TAU, 48, Color("#ffdb72"), 3.0, true)

	func _gui_input(event: InputEvent) -> void:
		if (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed) \
				or (event is InputEventScreenTouch and event.pressed):
			var rect := image_rect()
			if rect.has_point(event.position):
				selected.emit(bounds.position + (event.position - rect.position) / rect.size * bounds.size)
				accept_event()

var launch := Button.new()
var back := Button.new()
var shade := ColorRect.new()
var relief := Relief.new()
var east := LineEdit.new()
var north := LineEdit.new()
var status := Label.new()
var travel := Button.new()
var close_button := Button.new()

func button(parent: Control, item: Button, text: String, action: Callable) -> void:
	item.text = text
	item.custom_minimum_size = Vector2(94, 42)
	item.pressed.connect(action)
	parent.add_child(item)

func label(parent: Control, text: String) -> Label:
	var item := Label.new()
	item.text = text
	item.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	parent.add_child(item)
	return item

func editor(parent: Control, field: LineEdit, title: String) -> void:
	var column := VBoxContainer.new()
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	parent.add_child(column)
	label(column, title)
	column.add_child(field)
	field.placeholder_text = title
	field.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_NUMBER_DECIMAL
	field.custom_minimum_size.y = 42
	field.text_changed.connect(func(_value: String): edit())
	field.text_submitted.connect(func(_value: String): submit())

func setup(bounds: Rect2, record: Dictionary) -> bool:
	const path := "res://flight-map.png"
	var texture: Texture2D
	if ResourceLoader.exists(path, "Texture2D"):
		texture = ResourceLoader.load(path) as Texture2D
	elif FileAccess.file_exists(path):
		var image := Image.new()
		if image.load_png_from_buffer(FileAccess.get_file_as_bytes(path)) == OK:
			texture = ImageTexture.create_from_image(image)
	if not texture or texture.get_size() != Vector2(record.width, record.height) or not bounds.has_area():
		return false
	layer = 3
	var actions := HBoxContainer.new()
	add_child(actions)
	actions.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
	actions.offset_left = 20
	actions.offset_top = -64
	actions.offset_bottom = -20
	actions.add_theme_constant_override("separation", 10)
	button(actions, launch, "Map   M", func(): open_requested.emit())
	button(actions, back, "Return to buoy", func(): return_requested.emit())
	back.hide()
	add_child(shade)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.color = Color("#061514b8")
	shade.hide()
	var centre := CenterContainer.new()
	shade.add_child(centre)
	centre.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var panel := PanelContainer.new()
	var style := StyleBoxFlat.new()
	style.bg_color = Color("#132828")
	style.set_corner_radius_all(12)
	style.set_content_margin_all(16)
	panel.add_theme_stylebox_override("panel", style)
	centre.add_child(panel)
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation", 8)
	panel.add_child(stack)
	var header := HBoxContainer.new()
	stack.add_child(header)
	label(header, "Flight map").add_theme_font_size_override("font_size", 23)
	button(header, close_button, "Close", dismiss)
	var dimensions := HBoxContainer.new()
	stack.add_child(dimensions)
	label(dimensions, "%d × %d m" % [roundi(bounds.size.x), roundi(bounds.size.y)])
	label(dimensions, "↑ North").horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	relief.bounds = bounds
	relief.texture = texture
	resize_map()
	get_viewport().size_changed.connect(resize_map)
	relief.mouse_default_cursor_shape = Control.CURSOR_CROSS
	relief.selected.connect(select_point)
	stack.add_child(relief)
	var hint := label(stack, "Tap a point or enter metres from launch (white diamond).")
	hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var fields := HBoxContainer.new()
	fields.add_theme_constant_override("separation", 12)
	stack.add_child(fields)
	editor(fields, east, "East (m)")
	editor(fields, north, "North (m)")
	stack.add_child(status)
	status.add_theme_color_override("font_color", Color("#ffdf97"))
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	status.custom_minimum_size.y = 23
	button(stack, travel, "Fly here", submit)
	var primary := StyleBoxFlat.new()
	primary.bg_color = Color("#bce3c5")
	primary.set_corner_radius_all(6)
	travel.add_theme_stylebox_override("normal", primary)
	travel.add_theme_color_override("font_color", Color("#102d27"))
	return true

func resize_map() -> void:
	var width := clampf(get_viewport().get_visible_rect().size.x - 64.0, 300.0, 560.0)
	relief.custom_minimum_size = Vector2(width, clampf(width * relief.bounds.size.y / relief.bounds.size.x, 96.0, 310.0))

func present(point: Vector2) -> void:
	select_point(point.clamp(relief.bounds.position, relief.bounds.end))
	launch.disabled = true
	back.disabled = true
	shade.show()
	close_button.grab_focus()

func dismiss() -> void:
	if shade.visible:
		shade.hide()
		launch.disabled = false
		back.disabled = false
		closed.emit()

func _input(event: InputEvent) -> void:
	if shade.visible and event is InputEventKey and event.pressed and not event.echo \
			and (event.keycode == KEY_ESCAPE or event.physical_keycode == KEY_ESCAPE or event.physical_keycode == KEY_M):
		dismiss()
		get_viewport().set_input_as_handled()

func select_point(point: Vector2) -> void:
	east.text = str(point.x)
	north.text = str(-point.y)
	edit()

func edit() -> void:
	if travel.disabled:
		return
	status.text = ""
	if east.text.is_valid_float() and north.text.is_valid_float():
		var point := Vector2(east.text.to_float(), -north.text.to_float())
		if point.is_finite():
			relief.target = point.clamp(relief.bounds.position, relief.bounds.end)
			relief.queue_redraw()
			if point == relief.target:
				var bearing := posmod(roundi(rad_to_deg(atan2(point.x, -point.y))), 360)
				status.text = "At launch" if point.length() < 0.5 else "%d m from launch   ·   %03d°" % [roundi(point.length()), bearing]

func set_loading(message: String, busy: bool) -> void:
	status.text = message
	travel.disabled = busy
	east.editable = not busy
	north.editable = not busy
	relief.mouse_filter = Control.MOUSE_FILTER_IGNORE if busy else Control.MOUSE_FILTER_STOP

func submit() -> void:
	if not shade.visible or travel.disabled:
		return
	if not east.text.is_valid_float() or not north.text.is_valid_float():
		status.text = "Enter an east and north coordinate."
		return
	var point := Vector2(east.text.to_float(), -north.text.to_float())
	var bounds := relief.bounds
	if not point.is_finite() or point != point.clamp(bounds.position, bounds.end):
		status.text = "Choose a point inside the map."
		return
	set_loading("Loading destination…", true)
	flight_requested.emit(point)
