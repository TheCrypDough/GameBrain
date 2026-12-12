extends RefCounted

# Same east/north frame, turn response and bounded wind as three/flight-course.mjs.
var course: Dictionary
var gates: Array[Vector2] = []
var low: Vector2
var high: Vector2
var point := Vector2.ZERO
var velocity := Vector2.ZERO
var elapsed := 0.0
var reached := 0
var status := "ready"
var waiting := false

func _init(record: Dictionary) -> void:
	course = record
	low = Vector2(course.bounds.west, course.bounds.south)
	high = Vector2(course.bounds.east, course.bounds.north)
	for entry in course.gates:
		gates.append(Vector2(entry[0], entry[1]))

func advance(input: Vector2, wind: Vector2, duration: float, terrain: Node3D) -> void:
	if status == "ready" and input.length_squared() > 0:
		status = "running"
	if status != "running":
		return
	var speed := float(course.speed)
	var drift := speed * 0.19 / maxf(25.0, wind.length())
	var target := input.limit_length() * speed + wind * drift
	var seconds := float(course.seconds)
	waiting = false
	while duration > 0 and status == "running":
		var dt := minf(minf(1.0 / 90.0, duration), seconds - elapsed)
		var next_velocity := velocity.lerp(target, 1.0 - exp(-6.0 * dt))
		var next := (point + next_velocity * dt).clamp(low, high)
		if terrain and not terrain.loaded_at(Vector2(next.x, -next.y)):
			waiting = true
			return
		velocity = next_velocity
		point = next
		elapsed += dt
		duration -= dt
		if point.distance_to(gates[reached]) <= float(course.radius):
			reached += 1
			if reached == gates.size():
				status = "finished"
		if elapsed >= seconds and status == "running":
			status = "expired"
