extends RefCounted

# Coordinates are measured in floor tiles. The camera uses metres, Y up.
const HZ = 60.0
var data: Dictionary
var x: float
var y: float
var yaw: float
var pitch := 0.0
var eye := 0.65
var walked := 0.0
var moving := 0.0
var tick := 0
var cool := 0
var flash := 0
var hit := false
var shots := 0
var won := false
var lit := {}
var walls: Array[AABB] = []

func _init(settings: Dictionary) -> void:
    data = settings
    x = int(data.start) % int(data.columns) + 0.5
    y = floor(data.start / data.columns) + 0.5
    yaw = data.yaw
    for w in data.blocks:
        walls.append(AABB(Vector3(w.x, 0, w.y), Vector3(1.0, w.height, 1.0)))

func beacon(b: Dictionary) -> Vector3:
    if data.motion == "Still":
        return Vector3(b.x, 0.65, b.y)
    var speed := 2.7 if data.motion == "Quick" else 1.15
    var phase: float = tick * speed / HZ + b.k * 1.7
    return Vector3(b.x + 0.19 * cos(phase), 0.68 + 0.19 * sin(phase * 1.7), b.y + 0.19 * sin(phase))

func to_stage(pos: Vector3) -> Vector3:
    return (pos - Vector3(data.columns / 2, 0, data.height / 2)) * data.metres

func aim() -> int:
    var direction := Vector3(cos(yaw) * cos(pitch), sin(pitch), sin(yaw) * cos(pitch))
    var origin := Vector3(x, eye, y)
    var nearest := INF
    var target := -1
    for b in data.beacons:
        if lit.has(int(b.k)):
            continue
        var offset := beacon(b) - origin
        var ahead := offset.dot(direction)
        var rr: float = data.radius * data.radius - offset.length_squared() + ahead * ahead
        if rr < 0 or ahead + sqrt(rr) < 0:
            continue
        var distance := maxf(0.0, ahead - sqrt(rr))
        if distance < nearest:
            nearest = distance
            target = int(b.k)
    if target >= 0:
        for box in walls:
            if box.intersects_segment(origin, origin + direction * nearest) != null:
                return -1
    return target

func allowed(px: float, py: float) -> bool:
    for dx in [-0.17, 0.17]:
        for dy in [-0.17, 0.17]:
            var i := floori(px + dx)
            var j := floori(py + dy)
            if i < 0 or j < 0 or i >= data.columns or j >= data.height or data.map[j][i] in ["#", "="]:
                return false
    return true

func step(turn: float, tilt: float, forward: float, strafe: float, fire: bool, steady: bool) -> void:
    if won:
        return
    yaw = atan2(sin(yaw + turn), cos(yaw + turn))
    pitch = clampf(pitch + tilt, -1.47, 1.47)
    var speed: float = data.pace / HZ / data.metres / maxf(1.0, sqrt(forward * forward + strafe * strafe))
    var px := x + (forward * cos(yaw) - strafe * sin(yaw)) * speed
    var py := y + (forward * sin(yaw) + strafe * cos(yaw)) * speed
    var old := Vector2(x, y)
    if allowed(px, y):
        x = px
    if allowed(x, py):
        y = py
    var distance := old.distance_to(Vector2(x, y))
    walked += distance
    moving = move_toward(moving, 1.0 if distance > 0 else 0.0, 0.1)
    eye = 0.65 if steady or data.comfort == "Steady" else 0.65 + sin(walked * 10) * 0.018 * moving
    cool = maxi(0, cool - 1)
    flash = maxi(0, flash - 1)
    if fire and cool == 0:
        var target := aim()
        cool = roundi(data.recharge * HZ)
        shots += 1
        flash = 12
        hit = target >= 0
        if hit:
            lit[target] = true
    tick += 1
    won = lit.size() == data.beacons.size() and floori(x) + floori(y) * int(data.columns) == int(data.gate)
