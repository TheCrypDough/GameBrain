extends Control

const PALETTES := {
	"garden": ["091a2c", "185b57", "edac69"],
	"harbor": ["101734", "20516b", "f5986b"],
	"ridge": ["201b48", "5b477a", "ff9960"],
	"orbit": ["100e2b", "302453", "b85b67"]
}
const GOLD := Color("ffda89")
const INK := Color("081728")
var world := "garden"
var progress := 0.0
var lives := 2
var time := 0.0
var last_draw := 0.0

func set_progress(setting: String, fraction: float, chances: int) -> void:
	world = setting
	progress = fraction
	lives = chances
	queue_redraw()

func _process(delta: float) -> void:
	time += delta
	if time - last_draw >= 1.0 / 30.0:
		last_draw = time
		queue_redraw()

func _halo(center: Vector2, radius: float, color: Color) -> void:
	for i in range(32, 0, -1):
		draw_circle(center, radius * i / 32.0, Color(color, 0.017))

func _shape(points: Array, tint: Color) -> void:
	draw_colored_polygon(PackedVector2Array(points), tint)

func _sky() -> void:
	var colors: Array = PALETTES[world]
	var top := Color(colors[0])
	var middle := Color(colors[1])
	var sunset := Color(colors[2])
	for i in 104:
		var t := i / 103.0
		var c := top.lerp(middle, t / 0.49) if t < 0.49 else middle.lerp(sunset, minf(1.0, (t - 0.49) / 0.23))
		draw_rect(Rect2(0, size.y * i / 104.0, size.x, size.y / 104.0 + 1), c)
	for i in 100:
		var p := Vector2(fposmod(i * 0.618034, 1.0), fposmod(i * i * 0.0737, 0.54)) * size
		draw_circle(p, 0.9 + 0.5 * sin(i * 2.7), Color(GOLD, 0.48 + 0.3 * sin(i + time)))
	var moon := size * Vector2(0.79, 0.36 - 0.09 * progress)
	var r := minf(size.x, size.y) * 0.066
	_halo(moon, r * 2.7, GOLD)
	draw_circle(moon, r, Color("fff0b8"), true, -1.0, true)
	if world == "orbit":
		return
	for j in 4:
		var shape := [Vector2(0, size.y)]
		for i in 61:
			var x := i / 60.0
			var high := 0.56 + 0.085 * j + 0.065 * sin(13 * x + j * 4) + 0.027 * cos(25 * x + j) + 0.016 * sin(92 * x + j)
			shape.append(Vector2(size.x * x, size.y * high))
		shape.append(size)
		_shape(shape, Color("374960").lerp(INK, j / 3.0))

func _garden(s: float) -> void:
	var base := size * Vector2(0.48, 0.81)
	draw_set_transform(base, 0, Vector2.ONE * s)
	_shape([Vector2(-49, 0), Vector2(49, 0), Vector2(31, 47), Vector2(-31, 47)], Color("a9533c"))
	_shape([Vector2(-49, 0), Vector2(4, 0), Vector2(0, 47), Vector2(-31, 47)], Color("763941"))
	draw_rect(Rect2(-53, -7, 106, 12), Color("ed9958"))
	draw_line(Vector2(-38, 21), Vector2(38, 21), GOLD, 2, true)
	draw_circle(Vector2(0, 21), 11, INK)
	draw_arc(Vector2(0, 21), 8, 0, TAU, 32, GOLD, 2, true)
	var tip := Vector2(5 * sin(time * 1.5), -79 - progress * 64)
	draw_line(Vector2(0, -7), tip, Color("a7ca73"), 4, true)
	var leaves := 3 + int(progress * 7)
	for i in leaves:
		var origin := tip * ((i + 1.0) / (leaves + 1))
		var angle := (-0.5 - i * 0.03 if i % 2 else PI + 0.52) + 0.08 * sin(time * 1.5 + i * 0.5)
		draw_set_transform(base + origin * s, angle, Vector2.ONE * s)
		var outline := [Vector2.ZERO, Vector2(16, -9), Vector2(33, -10), Vector2(51, 0), Vector2(31, 11), Vector2(12, 7)]
		_shape(outline, Color("82c782") if i % 2 else Color("509e81"))
		draw_line(Vector2.ZERO, Vector2(44, 0), Color("dae794"), 1.4, true)
	draw_set_transform(base, 0, Vector2.ONE * s)
	_halo(tip, 38 + 33 * progress, GOLD)
	draw_circle(tip, 6 + progress * 8, GOLD, true, -1.0, true)
	for i in 7:
		var offset := Vector2.RIGHT.rotated(i * TAU / 7 + sin(time) * 0.08) * (9 + progress * 12)
		draw_circle(tip + offset, 3 + progress * 5, Color("f8a653"), true, -1.0, true)
	draw_set_transform(Vector2.ZERO)
	for i in 22:
		var p := size * Vector2(0.49 + 0.32 * sin(i * 11 + time * 0.18), 0.66 + 0.18 * cos(i * 7 + time * 0.35))
		draw_circle(p, 1.25, Color(GOLD, 0.55 + 0.4 * sin(time + i)))

func _harbor(s: float) -> void:
	draw_rect(Rect2(0, size.y * 0.66, size.x, size.y * 0.34), Color("0b2439"))
	for i in 126:
		var point := size * Vector2(fposmod(i * 0.618, 1.0), 0.66 + fposmod(i * 0.071, 0.34))
		point.x += 6 * sin(time + i)
		var tint := GOLD if absf(point.x / size.x - 0.79) < 0.09 else Color("6bb4bd")
		draw_line(point, point + Vector2(5 + i % 16, 0), Color(tint, 0.2 + 0.14 * sin(time * 1.4 + i)), 2)
	draw_set_transform(size * Vector2(0.28 + 0.38 * progress, 0.78) + Vector2(0, sin(time * 1.6) * 2.8), 0.035 * sin(time), Vector2.ONE * s)
	_shape([Vector2(-71, -18), Vector2(65, -18), Vector2(43, 2), Vector2(-43, 2)], INK)
	draw_line(Vector2(-71, -18), Vector2(65, -18), GOLD, 3, true)
	draw_line(Vector2(-8, -18), Vector2(-8, -131), INK, 5, true)
	_shape([Vector2(-13, -124), Vector2(-13, -26), Vector2(-66, -26)], Color("f9deaa"))
	_shape([Vector2(-3, -104), Vector2(-3, -26), Vector2(48, -26)], Color("e99258"))
	_halo(Vector2(49, -25), 23, GOLD)
	draw_circle(Vector2(49, -25), 4, GOLD)

func _ridge(s: float) -> void:
	draw_set_transform(size * Vector2(0.45, 0.86), 0, Vector2.ONE * s)
	var beacon := Vector2(0, -144)
	for side in [-1, 1]:
		draw_line(Vector2(side * 45, 0), beacon, INK, 6, true)
	for i in 6:
		var y := -139 + i * 22
		draw_line(Vector2(-i * 7, y), Vector2(i * 7 + 6, y + 22), INK, 3, true)
		draw_line(Vector2(i * 7, y), Vector2(-i * 7 - 6, y + 22), INK, 3, true)
	for i in 4:
		var phase := fposmod(i / 4.0 + time * (0.27 + progress * 0.18), 1.0)
		draw_arc(beacon, 8 + phase * 82, 0, TAU, 64, Color(GOLD, 0.65 * (1 - phase)), 1.5, true)
	_halo(beacon, 35, GOLD)
	draw_circle(beacon, 6, GOLD)

func _orbit(s: float) -> void:
	draw_set_transform(size * Vector2(0.46, 0.65), -0.32, Vector2.ONE * s)
	draw_arc(Vector2.ZERO, 112, 0, TAU, 128, Color("a9ceef80"), 2, true)
	draw_circle(Vector2.ZERO, 66, Color("f69969"), true, -1.0, true)
	draw_circle(Vector2(-7, 8), 61, Color("673b64"), true, -1.0, true)
	draw_arc(Vector2.ZERO, 77, 0, TAU, 96, Color("ffc895"), 3, true)
	var ship := Vector2.RIGHT.rotated(-2.6 + progress * 3.7 + 0.04 * sin(time)) * 112
	draw_rect(Rect2(ship - Vector2(28, 7), Vector2(56, 14)), Color("7ab7cd"))
	draw_rect(Rect2(ship - Vector2(10, 12), Vector2(20, 24)), GOLD)
	_halo(ship, 26, GOLD)

func _draw() -> void:
	if size.x <= 0 or size.y <= 0:
		return
	_sky()
	var s := minf(size.x / 340.0, size.y / 350.0)
	match world:
		"garden": _garden(s)
		"harbor": _harbor(s)
		"ridge": _ridge(s)
		"orbit": _orbit(s)
	draw_set_transform(Vector2.ZERO)
	if lives == 0:
		draw_rect(Rect2(Vector2.ZERO, size), Color("0a13277f"))
