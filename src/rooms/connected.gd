# World coordinates are X east, Y up and Z south, in metres.
extends "res://layout.gd"

var slabs: Array = []
var ring := PackedVector2Array()
var level := 0
var flight := -1
var marker := 0
var paused := false
var scrub := HSlider.new()
var hint := Label.new()

func build_proxies():
    super.build_proxies()
    # The player follows the recorded stair profile and floor boundaries.
    # Other physics bodies can use the actual slopes, guards and cut slabs.
    var surfaces := StaticBody3D.new()
    surfaces.name = "Surfaces"
    surfaces.collision_layer = 2
    add_child(surfaces)
    for hit in get_node("Collision").get_children():
        if hit.name.begins_with("proxy-floor-") or hit.name.begins_with("proxy-ceiling-") or \
                hit.name.begins_with("proxy-ramp-") or hit.name.begins_with("proxy-guard-"):
            hit.reparent(surfaces)
    for story in data.location.levels:
        var footprints: Array[PackedVector2Array] = []
        for slab in story.floors:
            var outline := PackedVector2Array()
            for pair in slab.points:
                outline.append(Vector2(pair[0], pair[1]))
            footprints.append(outline)
        slabs.append(footprints)
    ring.append(Vector2.ZERO)
    for index in 12:
        ring.append(Vector2.from_angle(index * TAU / 12.0) * float(data.walker.radius))

func set_light():
    super.set_light()
    var group := Node3D.new()
    group.name = "StairLights"
    add_child(group)
    for item in data.fill:
        var lamp := SpotLight3D.new()
        lamp.name = item.name
        lamp.light_color = Color.from_string(item.color, Color.WHITE)
        lamp.light_energy = item.watts / 25.0
        lamp.spot_angle = 68
        lamp.spot_range = 5.2
        group.add_child(lamp)
        lamp.position = vec(item.eye)
        lamp.look_at(lamp.position + vec(item.forward), Vector3.UP)

func controls():
    super.controls()
    keys[1].text = "Forward"
    var hud := cue.get_parent().get_parent()
    hud.add_child(scrub)
    scrub.position = Vector2(16, 75)
    scrub.custom_minimum_size = Vector2(460, 42)
    scrub.min_value = 1
    scrub.max_value = data.film.frames.size()
    scrub.step = 1
    scrub.focus_mode = Control.FOCUS_NONE
    scrub.value_changed.connect(seek_picture)
    hud.add_child(hint)
    hint.add_theme_constant_override("outline_size", 6)
    hint.position = Vector2(24, 75)

func restart():
    frame = -1
    set_camera(data.film.start)
    start_walk()

func show_frame(index: int):
    super.show_frame(index)
    scrub.set_value_no_signal(index + 1)
    if index == data.film.frames.size() - 1:
        paused = true
        play.text = "Replay"

func show_film():
    if frame < 0 or frame == data.film.frames.size() - 1:
        paused = false
        clock = 0
        scrub.visible = true
        take.visible = true
        hint.visible = false
        show_frame(0)
    else:
        paused = not paused
    play.text = "Resume" if paused else "Hold"

func seek_picture(number: float):
    if frame < 0:
        return
    paused = true
    play.text = "Resume"
    var index := int(number) - 1
    clock = float(index) / data.film.fps
    show_frame(index)

func start_walk():
    var pose: Dictionary = data.film.frames[maxi(frame, 0)]
    level = int(pose.level)
    flight = -1 if pose.climb == null else int(pose.climb)
    marker = 0
    while marker < data.marks.size() - 1 and data.marks[marker] <= frame:
        marker += 1
    super.start_walk()
    paused = false
    scrub.visible = false
    hint.visible = true
    directions()

func walk_center() -> Vector3:
    return eye.position + Vector3.UP * (data.walker.height * 0.5 - data.walker.eye)

func follow_floor(_delta: float):
    eye.position = actor.position + Vector3.UP * (data.walker.eye - data.walker.height * 0.5)
    directions()

func directions():
    var where := "Floor %d" % (level + 1) if flight < 0 else "Stairs %d–%d" % [level + 1, level + 2]
    cue.text = "  " + where + "   ·   WASD or arrows   ·   Drag to look"
    if data.marks.is_empty():
        hint.text = "Explore freely"
        return
    if marker >= data.marks.size():
        hint.text = "Shot matched   ·   Reset to play again"
        return
    var goal: Dictionary = data.film.frames[int(data.marks[marker])]
    var toward := vec(goal.eye) - eye.position
    var distance := toward.length()
    var here := distance < 0.78 and int(goal.level) == level
    var head := float(goal.heading) if here else rad_to_deg(atan2(toward.x, -toward.z))
    var turn := wrapf(head + rad_to_deg(eye.rotation.y), -180.0, 180.0)
    var pitch := float(goal.pitch) - rad_to_deg(eye.rotation.x)
    if here and (marker < data.marks.size() - 1 or (absf(turn) <= 12 and absf(pitch) <= 10)):
        marker += 1
        directions()
        return
    var aim := "Go ahead"
    if absf(turn) > 12:
        aim = ("Turn right" if turn > 0 else "Turn left") + " %d°" % roundi(absf(turn))
    elif here:
        aim = ("Look up" if pitch > 0 else "Look down") + " %d°" % roundi(absf(pitch))
    hint.text = "Mark %d / %d   ·   %.1f m   ·   %s" % [marker + 1, data.marks.size(), distance, aim]

func supported(p: Vector2) -> bool:
    for offset in ring:
        var found := false
        for outline in slabs[level]:
            if Geometry2D.is_point_in_polygon(p + offset, outline):
                found = true
                break
        if not found:
            return false
    return true

func to_step(stair: Dictionary, p: Vector2) -> Vector2:
    var center := Vector2(stair.center[0], stair.center[1])
    return (p - center).rotated(deg_to_rad(stair.heading))

func attempt(delta: Vector2) -> bool:
    var p := Vector2(actor.position.x, -actor.position.z) + delta
    var next := flight
    var story := level
    var along := 0.0
    if flight >= 0:
        var stair: Dictionary = data.location.flights[flight]
        var step := to_step(stair, p)
        var half_run := float(stair.run) / 2
        along = step.y
        step.x = clampf(step.x, -data.walker.lane, data.walker.lane)
        p = Vector2(stair.center[0], stair.center[1]) + step.rotated(-deg_to_rad(stair.heading))
        if along <= -half_run or along >= half_run:
            story = flight + int(along >= half_run)
            next = -1
    else:
        if not supported(p):
            return false
        for index in [level - 1, level]:
            if index < 0 or index >= data.location.flights.size():
                continue
            var stair: Dictionary = data.location.flights[index]
            var step := to_step(stair, p)
            var half_run := float(stair.run) / 2
            if absf(step.x) >= data.walker.edge + data.walker.radius or absf(step.y) >= half_run + data.walker.radius:
                continue
            var toward := step.y if level == index else -step.y
            if absf(step.x) > data.walker.lane or toward > half_run:
                return false
            if toward >= -half_run:
                next = index
                story = index
                along = step.y
                break
    var height := float(data.location.levels[story].base)
    if next >= 0:
        var stair: Dictionary = data.location.flights[next]
        var fraction := clampf(along / stair.run + 0.5, 0, 1)
        var over := minf(0.5, minf(fraction, 1.0 - fraction) * stair.steps)
        height += (fraction + over / stair.steps) * stair.rise
    var destination := Vector3(p.x, height + data.walker.height * 0.5, -p.y)
    if actor.test_move(actor.global_transform, destination - actor.position, null, actor.safe_margin):
        return false
    actor.position = destination
    level = story
    flight = next
    return true

func travel(motion: Vector2):
    var count := ceili(motion.length() / 0.035)
    if count <= 0:
        return
    var part := motion / count
    for index in count:
        if attempt(part):
            continue
        # Glance along walls and guards without jumping across thin edges.
        if part.x == 0 or part.y == 0:
            break
        if not attempt(Vector2(part.x, 0)) and not attempt(Vector2(0, part.y)):
            break

func move_walker(direction: Vector2):
    if direction.is_zero_approx():
        return
    var local := Vector3(direction.x, 0, direction.y).limit_length(1.0)
    var step := local.rotated(Vector3.UP, eye.rotation.y) * 2.45 * get_physics_process_delta_time()
    travel(Vector2(step.x, -step.z))

func _physics_process(delta):
    if frame >= 0 and paused:
        return
    super._physics_process(delta)
