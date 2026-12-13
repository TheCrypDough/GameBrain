extends RefCounted

# Same six water contacts and fixed integration step as launch-physics.mjs.
# Horizontal vectors are (east, south). Heading turns clockwise from north.
const STATIONS := [Vector2(-0.48, -1.73), Vector2(0.48, -1.73), Vector2(-0.89, 0),
	Vector2(0.89, 0), Vector2(-0.77, 1.73), Vector2(0.77, 1.73)]
const STEP := 1.0 / 90.0

var point := Vector2.ZERO
var velocity := Vector2.ZERO
var y: float
var vy := 0.0
var heading := 0.0
var yaw := 0.0
var pitch := 0.0
var roll := 0.0
var pitch_speed := 0.0
var roll_speed := 0.0
var elapsed := 0.0
var remainder := 0.0
var speed := 0.0
var grounded := false
var impact := 0.0
var rules: Dictionary
var rafts: Array[Vector2] = []
var aboard := 0
var alongside := 0.0
var finished := 0.0

func _init(level: float, mission: Dictionary) -> void:
	y = level + 0.17
	rules = mission
	for raft in rules.rafts:
		rafts.append(Vector2(raft.x, raft.z))

func fits(centre: Vector2, angle: float, afloat: Callable) -> bool:
	if not afloat.call(centre):
		return false
	for station: Vector2 in STATIONS:
		if not afloat.call(centre + station.rotated(angle)):
			return false
	return true

func transfer_speed() -> float:
	return velocity.length() if rules.get("moored", false) else speed

func advance(seconds: float, input: Vector2, state: Dictionary, surface: Callable, afloat: Callable) -> void:
	remainder += minf(0.1, seconds)
	var current: Vector2 = state.current * Vector2(1, -1)
	var wind: Vector2 = state.wind * Vector2(1, -1)
	while remainder + 1e-10 >= STEP:
		integrate(-input.y, input.x, current, wind, surface, afloat)
		remainder -= STEP
	if aboard == rafts.size():
		return
	if not rules.get("moored", false):
		for i in rafts.size():
			rafts[i] += current * seconds
	if point.distance_to(rafts[aboard]) <= rules.pickupRadius and transfer_speed() <= rules.pickupSpeed:
		alongside += seconds
	else:
		alongside = 0.0
	if alongside >= rules.alongsideSeconds:
		aboard += 1
		alongside = 0.0
		if aboard == rafts.size():
			finished = elapsed

func integrate(throttle: float, wheel: float, current: Vector2, wind: Vector2, surface: Callable, afloat: Callable) -> void:
	var forward := Vector2.UP.rotated(heading)
	var right := Vector2.RIGHT.rotated(heading)
	var ahead := (velocity - current).dot(forward)
	var across := (velocity - current).dot(right)
	var lift := 0.0
	var pitch_torque := 0.0
	var roll_torque := 0.0
	for station: Vector2 in STATIONS:
		var height: float = surface.call(point + station.rotated(heading))
		var depth := height - (y + station.x * sin(roll) - station.y * sin(pitch) - 0.40)
		if depth <= 0.0:
			continue
		var motion := vy + station.x * roll_speed - station.y * pitch_speed
		var force := maxf(0.0, 9.81 * minf(depth / 0.23, 3.4) - motion * 7.8 * minf(1.0, depth / 0.23)) / STATIONS.size()
		lift += force
		pitch_torque -= station.y * force
		roll_torque += station.x * force
	var traction := minf(1.0, lift / 8.0)
	var thrust := throttle * (6.0 if throttle < 0 else 11.0) * traction
	var drive := thrust - traction * ahead * (0.29 + 0.054 * absf(ahead))
	var lateral := -traction * across * (3.1 + 0.27 * absf(across))
	var air := wind - velocity
	velocity += (forward * drive + right * lateral + 0.0016 * air.length() * air) * STEP
	var turn := wheel * (-1.0 if ahead < -1.0 else 1.0) * (0.65 + 0.55 * minf(1.0, absf(ahead) / 5.0))
	yaw += (turn * traction - yaw) * 4.5 * STEP
	var angle := heading + yaw * STEP
	var next := point + velocity * STEP
	grounded = afloat.is_valid() and not fits(next, angle, afloat)
	if grounded:
		if fits(point, angle, afloat):
			heading = angle
		velocity = Vector2.ZERO
	else:
		point = next
		heading = angle
	speed = (velocity - current).length()
	impact = maxf(impact * 0.93, lift - 13.0)
	vy += (lift - 9.81) * STEP
	y += vy * STEP
	pitch_speed += (pitch_torque / 2.3 + 0.24 * thrust - 1.2 * pitch_speed) * STEP
	roll_speed += (roll_torque / 0.78 - 0.56 * yaw * ahead - 1.4 * roll_speed) * STEP
	pitch = clampf(pitch + pitch_speed * STEP, -0.62, 0.62)
	roll = clampf(roll + roll_speed * STEP, -0.76, 0.76)
	elapsed += STEP
