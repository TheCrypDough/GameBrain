extends RefCounted

# Follow the current on the browser's 38 cm grid. Scroll by whole cells so
# turning the launch never rotates or smears waves that are already behind it.
const Hull = preload("res://launch-physics.gd")
const Sampler = preload("res://sampler.gd")
const N := 97
const HALF := 48
const DX := 0.38
const DT := 1.0 / 30.0
const COURANT2 := (4.8 * DT / DX) ** 2
const DEEP := 4.8 ** 2 / 9.81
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
var raster: Image
var bounds := Rect2()
var sampled := Vector2.INF
var depth := PackedFloat32Array()
var bed := PackedFloat32Array()
var columns := PackedInt32Array()
var weights := PackedFloat32Array()

func _init(sampler: Sampler) -> void:
	# Match the fragment shader's shoreline, including disconnected basins.
	if sampler.regional_bed:
		raster = sampler.regional_bed
		bounds = sampler.water_rect
	elif sampler.coastal_phase:
		raster = sampler.coastal_phase
		var size := Vector2.ONE * sampler.coastal_span
		bounds = Rect2(-size / 2, size)
	if raster:
		depth.resize(N * N)
		bed.resize(N * N)
		columns.resize(N)
		weights.resize(N)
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

# Bilinear depth in the launch frame. Resolve each column once per shift
# instead of doing a terrain raycast or a full wave query at every cell.
func sample_bed() -> void:
	var last := raster.get_size() - Vector2i.ONE
	var scale := Vector2(last) / bounds.size
	for col in N:
		var x := (centre.x + (col - HALF) * DX - bounds.position.x) * scale.x
		columns[col] = mini(floori(x), last.x - 1) if x >= 0 and x <= last.x else -1
		weights[col] = x - columns[col]
	for row in N:
		var y := (-centre.y + (HALF - row) * DX - bounds.position.y) * scale.y
		var bottom := mini(floori(y), last.y - 1)
		for col in N:
			var left := columns[col]
			if y < 0 or y > last.y or left < 0:
				bed[row * N + col] = 0.0
				continue
			var low := lerpf(raster.get_pixel(left, bottom).r, raster.get_pixel(left + 1, bottom).r, weights[col])
			var high := lerpf(raster.get_pixel(left, bottom + 1).r, raster.get_pixel(left + 1, bottom + 1).r, weights[col])
			bed[row * N + col] = clampf(lerpf(low, high, y - bottom), 0.0, DEEP)
	sampled = centre

# Check an edge-connected wet path before adding pressure outside the hull.
func reaches_hull(destination: PackedFloat32Array, col: int, row: int) -> bool:
	while col != HALF or row != HALF:
		if absi(col - HALF) >= absi(row - HALF):
			col += signi(HALF - col)
		else:
			row += signi(HALF - row)
		if destination[row * N + col] <= 0:
			return false
	return true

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
	var moved := raster != null and centre != sampled
	if moved:
		sample_bed()
	var destination := bed if moved else depth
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
			var limit := minf(0.4, 0.39 * destination[to]) if raster else 0.4
			var inside := col + shift.x > 0 and col + shift.x < N - 1 and row + shift.y > 0 and row + shift.y < N - 1
			if limit > 0 and inside and (not raster or depth[src] > 0):
				previous = height[src]
				var laplace: float
				var bank := false
				if raster:
					# Flux uses the old bed. The new bed blocks drift onto dry cells.
					var d := depth[src]
					var left := minf(d, depth[src - 1])
					var right := minf(d, depth[src + 1])
					var up := minf(d, depth[src - N])
					var down := minf(d, depth[src + N])
					laplace = (left * (height[src - 1] - previous) + right * (height[src + 1] - previous)
						+ up * (height[src - N] - previous) + down * (height[src + N] - previous)) / DEEP
					bank = left == 0 or right == 0 or up == 0 or down == 0
				else:
					laplace = height[src - 1] + height[src + 1] + height[src - N] + height[src + N] - 4 * previous
				h = (previous + 0.962 * (previous - prior[src]) + COURANT2 * laplace) * damping[to]
				f = foam[src] * 0.968 * damping[to]
				if bank:
					f = maxf(f, minf(1, absf(h - previous) * 36))
			if limit > 0 and power > 0.001 and absf(z) < 3 and absi(col - HALF) < 9 \
					and (not raster or reaches_hull(destination, col, row)):
				var x := centre.x + (col - HALF) * DX - hull.point.x
				var across := absf(x * c + z * s)
				var aft := z * c - x * s
				var bow := maxf(0, 1 - absf(aft + 0.55) * 0.68)
				var ridge := maxf(0, 1 - absf(across - 0.97) * 1.65)
				var keel := maxf(0, 1 - across / 0.85)
				h += 0.052 * bow * power * (ridge - 1.3 * keel)
				if aft > -1.15 and aft < 2.45:
					f = maxf(f, power * (ridge + (keel if aft > 1.45 else 0.0)))
			next[to] = clampf(h, -limit, limit)
			old[to] = clampf(previous, -limit, limit)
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
	if moved:
		swap = depth
		depth = bed
		bed = swap
