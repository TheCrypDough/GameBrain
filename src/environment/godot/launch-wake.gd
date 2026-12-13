extends RefCounted

# Follow the current on the browser's 38 cm grid. Scroll by whole cells so
# turning the launch never rotates or smears waves that are already behind it.
const Hull = preload("res://launch-physics.gd")
const N := 97
const HALF := 48
const DX := 0.38
const DT := 1.0 / 30.0
const COURANT2 := (4.8 * DT / DX) ** 2
var centre := Vector2.ZERO
var accumulated := 0.0
var height := PackedFloat32Array()
var prior := PackedFloat32Array()
var foam := PackedFloat32Array()
var damping := PackedFloat32Array()
var next := PackedFloat32Array()
var old := PackedFloat32Array()
var bubbles := PackedFloat32Array()
var pixels := PackedByteArray()
var texture: ImageTexture

func _init() -> void:
	for field in [height, prior, foam, damping, next, old, bubbles]:
		field.resize(N * N)
	pixels.resize(N * N * 2)
	for row in N:
		for col in N:
			var index := row * N + col
			var edge := mini(mini(row, col), mini(N - row - 1, N - col - 1))
			damping[index] = 1.0 - 0.12 * maxf(0, 1.0 - edge / 10.0) ** 2
			pixels[index * 2] = 128
	texture = ImageTexture.create_from_image(image())

func image() -> Image:
	return Image.create_from_data(N, N, false, Image.FORMAT_RG8, pixels)

func advance(hull: Hull, current: Vector2, delta: float) -> void:
	accumulated += delta
	if accumulated < DT:
		return
	while accumulated >= DT:
		centre += current * Vector2(1, -1) * DT
		var shift := Vector2i(((hull.point - centre) / DX).round())
		centre += Vector2(shift) * DX
		step(hull, shift)
		accumulated -= DT
	texture.update(image())

func step(hull: Hull, shift: Vector2i) -> void:
	var power := minf(1, hull.speed ** 2 / 85 + hull.impact / 48)
	var c := cos(hull.heading)
	var s := sin(hull.heading)
	for row in N:
		var z := centre.y + (row - HALF) * DX - hull.point.y
		for col in N:
			var to := row * N + col
			var src := to + shift.x + shift.y * N
			var h := 0.0
			var previous := 0.0
			var f := 0.0
			if col + shift.x > 0 and col + shift.x < N - 1 and row + shift.y > 0 and row + shift.y < N - 1:
				previous = height[src]
				var laplace := height[src - 1] + height[src + 1] + height[src - N] + height[src + N] - 4 * previous
				h = (previous + 0.962 * (previous - prior[src]) + COURANT2 * laplace) * damping[to]
				f = foam[src] * 0.968 * damping[to]
			if power > 0.001 and absf(z) < 3 and absi(col - HALF) < 9:
				var x := centre.x + (col - HALF) * DX - hull.point.x
				var across := absf(x * c + z * s)
				var aft := z * c - x * s
				var bow := maxf(0, 1 - absf(aft + 0.55) * 0.68)
				var ridge := maxf(0, 1 - absf(across - 0.97) * 1.65)
				var keel := maxf(0, 1 - across / 0.85)
				h += 0.052 * bow * power * (ridge - 1.3 * keel)
				if aft > -1.15 and aft < 2.45:
					f = maxf(f, power * (ridge + (keel if aft > 1.45 else 0.0)))
			next[to] = clampf(h, -0.4, 0.4)
			old[to] = previous
			bubbles[to] = f
			pixels[to * 2] = roundi(128 + 310 * next[to])
			pixels[to * 2 + 1] = roundi(255 * minf(f, 1))
	var swap := height
	height = next
	next = swap
	swap = prior
	prior = old
	old = swap
	swap = foam
	foam = bubbles
	bubbles = swap
