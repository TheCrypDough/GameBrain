extends Control

signal command(key: int)

const Hull = preload("res://launch-physics.gd")
const GOLD := Color("#ffce62")
const MINT := Color("#83f9d6")
const INK := Color("#071d2bef")
const NAVY := Color("#0a293beb")
const MOVES := [Vector2.LEFT, Vector2.RIGHT, Vector2.DOWN, Vector2.UP]
var hull: Hull
var pointers := {}
var zones := {}
var alternate := false
var take := 0
var held := false
var bow := false
var sound := false
var hint := ""

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	get_window().focus_exited.connect(func(): pointers.clear())

func steer() -> Vector2:
	var movement := Vector2.ZERO
	for direction: Vector2 in MOVES:
		if direction in pointers.values():
			movement += direction
	return movement

func _input(event: InputEvent) -> void:
	if not is_visible_in_tree():
		return
	if event is InputEventScreenTouch:
		press(event.index, event.position, event.pressed)
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.device != InputEvent.DEVICE_ID_EMULATION:
		press(-1, event.position, event.pressed)
	elif event is InputEventScreenDrag and event.index in pointers:
		drag(event.index, event.position)
	elif event is InputEventMouseMotion and -1 in pointers:
		drag(-1, event.position)

func press(index: int, at: Vector2, down: bool) -> void:
	pointers.erase(index)
	if not down:
		return
	for key in zones:
		if zones[key].has_point(at):
			if key is Vector2:
				pointers[index] = key
			else:
				command.emit(key)
			break

func drag(index: int, at: Vector2) -> void:
	pointers[index] = Vector2.ZERO
	for key in MOVES:
		if zones[key].has_point(at):
			pointers[index] = key

func plate(rect: Rect2, color: Color, radius := 14) -> void:
	var panel := StyleBoxFlat.new()
	panel.bg_color = color
	panel.set_corner_radius_all(radius)
	draw_style_box(panel, rect)

func caption(text: String, at: Vector2, font_size: int, color := Color.WHITE) -> void:
	var font := ThemeDB.fallback_font
	var width := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
	draw_string(font, (at - Vector2(width / 2, -font_size * 0.34)).round(), text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, color)

func arrow(at: Vector2, angle: float, color: Color) -> void:
	var shape := PackedVector2Array()
	for p in [Vector2(0, -15), Vector2(12, 12), Vector2(0, 6), Vector2(-12, 12)]:
		shape.append(at + p.rotated(angle))
	draw_colored_polygon(shape, color)

func _draw() -> void:
	if not hull:
		return
	zones.clear()
	var middle := size.x / 2
	var rescue := not hull.rafts.is_empty()
	var target := Vector2.UP
	if rescue and not hull.finished:
		target = hull.rafts[hull.aboard] - hull.point
	var left := Vector2(16, 16)
	var right := Vector2(size.x - 142, 16)
	plate(Rect2(left, Vector2(132, 68)), INK)
	caption("CREWS SAFE" if rescue else "HEADING", left + Vector2(66, 18), 13, MINT)
	var count := "%d / %d" % [hull.aboard, hull.rafts.size()] if rescue else "%03d°" % posmod(roundi(rad_to_deg(hull.heading)), 360)
	caption(count, left + Vector2(66, 46), 25)
	plate(Rect2(right, Vector2(126, 68)), INK)
	caption("GROUND SPEED" if hull.rules.get("moored", false) else "WATER SPEED", right + Vector2(63, 18), 13, MINT)
	caption("%.1f m/s" % hull.transfer_speed(), right + Vector2(63, 46), 21)
	var dial := Vector2(middle, 53)
	draw_circle(dial, 37, INK, true, -1, true)
	draw_arc(dial, 35, 0, TAU, 72, GOLD if not hull.finished else MINT, 1.5, true)
	if hull.finished:
		caption("TIME", dial + Vector2(0, -11), 12, MINT)
		caption("%.1fs" % hull.finished, dial + Vector2(0, 9), 15)
	else:
		arrow(dial - Vector2(0, 8), target.angle() + PI / 2 - hull.heading, GOLD)
		caption("%d m" % roundi(target.length()) if rescue else "N", dial + Vector2(0, 17), 14)
	if hull.alongside > 0:
		draw_arc(dial, 40, -PI / 2, -PI / 2 + TAU * hull.alongside / hull.rules.alongsideSeconds, 48, MINT, 5.0, true)
	if not hint.is_empty():
		var lines := hint.split("\n")
		var width := 0.0
		for line in lines:
			width = maxf(width, ThemeDB.fallback_font.get_string_size(line, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x)
		var top := size.y - (67 if size.x > width + 360 else 148) - lines.size() * 22.0
		plate(Rect2(middle - width / 2 - 15, top, width + 30, lines.size() * 22 + 16), INK)
		for i in lines.size():
			caption(lines[i], Vector2(middle, top + 19 + i * 22), 16, MINT if hull.finished else Color.WHITE)
	for i in MOVES.size():
		var move: Vector2 = MOVES[i]
		var centre := Vector2([48, 123, size.x - 123, size.x - 48][i], size.y - 94)
		zones[move] = Rect2(centre - Vector2(34, 34), Vector2(68, 68))
		var down := move in pointers.values()
		plate(zones[move], MINT if down else NAVY, 21)
		arrow(centre, move.angle() + PI / 2, INK if down else Color.WHITE)
	var buttons := {KEY_R: "Reset", KEY_V: "Chase" if bow else "Bow", KEY_P: "Resume" if held else "Hold sky", KEY_M: "Mute" if sound else "Sound"}
	if alternate:
		buttons[KEY_T] = "Take B" if take else "Take A"
	var w := minf(94, (size.x - 22) / buttons.size())
	var x := middle - (buttons.size() - 1) * w / 2
	for key in buttons:
		var centre := Vector2(x, size.y - 29)
		zones[key] = Rect2(centre - Vector2(w / 2 - 2, 21), Vector2(w - 4, 42))
		plate(zones[key], NAVY, 10)
		caption(buttons[key], centre, 14, MINT if key == KEY_T else Color.WHITE)
		x += w
