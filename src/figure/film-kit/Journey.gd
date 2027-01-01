extends RefCounted

# Story state is independent of the renderer. All shot ranges are zero
# based, with the last frame excluded. Only a completed scene enters history.
const SIDES := ["left", "right"]
const VISITS := {"met": 1, "promise": 2, "returned": 3}
var film: Dictionary
var scene: Dictionary
var settings: Dictionary
var history: Array = []
var chapter := 0
var clock := 0.0
var last := 0
var frame := 0
var mode := ""
var visit := 0
var chosen := ""
var cue := ""
var cue_time := 0.0
var actor: int
var partner: float
var time := 0.0
var turn := 0.0
var point := Vector2.ZERO
var aim := ""
var side := ""
var motion := "still"
var phase := 0.0
var guest := "still"
var guest_time := 0.0
var skipped := false
var interactive := false
var change := 0

func _init(data: Dictionary) -> void:
    film = data
    open(0)

func open(index: int, skip := false) -> void:
    chapter = index
    skipped = false
    scene = film.scenes[index]
    settings = scene.settings.duplicate(true)
    var rule = film.compiled[index]
    if rule != null:
        for step in history:
            if step.scene != rule.from:
                continue
            var level := int(VISITS.get(rule.side, 0))
            if (step.visit >= level if level > 0 else step.choice == rule.side):
                if rule.question != "":
                    settings.question = rule.question
                for key in SIDES:
                    if rule[key] != "":
                        settings[key].reply = rule[key]
    actor = 1 if settings.slot == "b" else 0
    partner = -float(scene.cast[actor].x)
    if skip:
        take_control()
    else:
        visit = 0
        chosen = ""
        cue = ""
        watch(0, int(settings.at) + 1, "opening")

func watch(start: int, stop: int, section: String) -> void:
    mode = section
    frame = start
    clock = float(start)
    last = stop
    interactive = false
    change += 1

func take_control(early := false) -> void:
    skipped = early
    mode = "move"
    frame = int(settings.at)
    point = Vector2(-partner, 0)
    visit = 0
    aim = ""
    side = ""
    cue = ""
    chosen = ""
    time = 0.0
    turn = 0.0
    motion = "still"
    guest = "still"
    guest_time = 0.0
    phase = 0.0
    interactive = true
    change += 1

# Captions are a released audience track. No author notes or approval
# identifiers are needed in the editable player.
func story_line() -> String:
    if not scene.has("cues"):
        return ""
    var beats: Dictionary = scene.cues
    if mode == "opening" and frame < beats.reveal:
        return beats.opening
    if mode == "opening" or mode == "move":
        var line: String = beats.reminder if skipped and mode == "move" else beats.line
        return line + "\n" + beats.clue
    if mode == "ending" and frame < beats.handoff + beats.reaction:
        return settings[chosen].reply + "\n" + beats.echo
    if mode in ["ending", "done"]:
        return beats[chosen + "Later"]
    return ""

func next_scene() -> int:
    if mode != "done" or chosen == "":
        return -1
    return int(film.targets[chapter][SIDES.find(chosen)])

func advance() -> void:
    var index := next_scene()
    if index < 0:
        return
    history.append({"scene": chapter, "choice": chosen, "visit": visit})
    open(index)

func previous() -> void:
    if not history.is_empty():
        var entry = history.pop_back()
        open(int(entry.scene), true)

func reset() -> void:
    history.clear()
    open(0)

func locked(key: String) -> bool:
    return settings.has("talk") and settings.talk.gate == key and visit < 3

func go(key: String) -> void:
    if mode != "move" or not (key in SIDES or key == "talk" and settings.has("talk")):
        return
    aim = key
    change += 1

func line(key: String, reaction: String) -> void:
    mode = "talk"
    cue = key
    cue_time = 0.0
    guest = reaction
    guest_time = 0.0
    change += 1

func say(key: String) -> void:
    if mode != "talk":
        return
    if key == "leave":
        cue = ""
        mode = "move"
        change += 1
    elif key == "choose" and visit == 1:
        visit = 2
        line("choice", "greet")
    elif key == "undo" and cue == "choice":
        visit = 1
        line("greeting", "still")
    elif key == "ask" and cue in ["greeting", "return"]:
        line("fallback", "guard")

func confirm() -> void:
    if mode != "move" or side == "" or aim != "" or locked(side):
        return
    chosen = side
    mode = "react"
    motion = settings[side].gesture
    phase = 0.0
    change += 1

func resolve() -> void:
    var path: Dictionary = settings[chosen]
    if path.first < 0:
        mode = "done"
        change += 1
    else:
        watch(int(scene.shots[int(path.first)].start), int(scene.shots[int(path.last)].end), "ending")

# Follow the same baked ten-centimetre cells as the Studio preview.
# Directions use a 3 x 3 keypad in row order with 4 as the destination.
func floor_cell(p: Vector2) -> int:
    var grid: Dictionary = scene.floor
    return int(grid.cx) + floori(p.x * 10.0 + 0.5) + int(grid.width) * (int(grid.cz) + floori(p.y * 10.0 + 0.5))

func floor_step(delta: Vector2) -> void:
    var open: String = scene.floor.routes.left.flow
    var to := (point + delta).clamp(Vector2(-2.74, -1.64), Vector2(2.74, 1.64))
    var z_ok := open[floor_cell(Vector2(point.x, to.y))] != "-"
    if open[floor_cell(Vector2(to.x, point.y))] != "-":
        point.x = to.x
    if z_ok and open[floor_cell(Vector2(point.x, to.y))] != "-":
        point.y = to.y

func face_goal(key: String) -> float:
    if key in SIDES and scene.has("floor") and scene.floor.routes[key].has("face"):
        var mark: Array = scene.floor.routes[key].face
        return atan2(float(mark[0]) - point.x, float(mark[1]) - point.y)
    return 0.0

func goal(key: String) -> Vector2:
    if scene.has("floor"):
        var target: Array = scene.floor.routes[key].to
        return Vector2(target[0], target[1])
    if key == "talk":
        return Vector2(partner - signf(partner), 1.02)
    var mark: Array = film.spots[SIDES.find(key)]
    return Vector2(mark[0], mark[1])

func steer() -> Vector2:
    var target := goal(aim)
    if point.distance_to(target) < 0.035:
        if aim == "talk":
            visit = 3 if visit >= 2 else 1
            line("return" if visit == 3 else "greeting", "still" if visit == 3 else "greet")
        aim = ""
        change += 1
        return Vector2.ZERO
    if scene.has("floor"):
        var grid: Dictionary = scene.floor
        var cell := floor_cell(point)
        var flow: String = grid.routes[aim].flow
        var code := int(flow[cell])
        var x := cell % int(grid.width) - int(grid.cx) + code % 3 - 1
        var z := floori(float(cell) / grid.width) - int(grid.cz) + floori(float(code) / 3.0) - 1
        return Vector2(x, z) * 0.1 - point
    if scene.cast.size() > 1 and point.y < 0.0 and absf(point.x - partner) < 0.83:
        var direction := signf(point.x - partner) if point.x != partner else -signf(partner)
        return Vector2(partner + direction * 0.92 - point.x, 0)
    var delta := target - point
    return Vector2(0, delta.y) if point.y < 0.96 else delta

func walk(axis: Vector2, dt: float) -> void:
    time += dt
    guest_time += dt
    var clips: Dictionary = scene.cast[actor].clips
    if mode == "react":
        turn = rotate_toward(turn, face_goal(chosen), dt * 8)
        phase = minf(1, phase + dt / float(clips[motion].seconds))
        if phase >= 1:
            resolve()
        return
    if mode == "talk":
        cue_time += dt
        axis = Vector2.ZERO
    if axis != Vector2.ZERO and aim != "":
        aim = ""
        change += 1
    var before := point
    var speed := clampf(float(clips.walk.stride) / float(clips.walk.seconds), 1.12, 3.1)
    var delta := steer().limit_length(dt * speed) if aim != "" else axis.limit_length(1.0) * dt * speed
    if scene.has("floor"):
        floor_step(delta)
    else:
        point = (point + delta).clamp(Vector2(-2.78, -1.66), Vector2(2.78, 1.66))
        var gap := point - Vector2(partner, 0)
        if scene.cast.size() > 1 and gap.length() < 0.76:
            point = Vector2(partner, 0) + gap.normalized() * 0.76
    var offset := point - before
    var moving := offset.length() > 0.0000001
    var look := atan2(partner - point.x, -point.y) if mode == "talk" else face_goal(side)
    turn = rotate_toward(turn, atan2(offset.x, offset.y) if moving else look, dt * 12)
    var action := "walk" if moving else "still"
    if action != motion:
        phase = 0.0
    motion = action
    phase = fposmod(phase + (offset.length() / clips.walk.stride if moving else dt / clips.still.seconds), 1.0)
    var old := side
    side = ""
    for key in SIDES:
        if point.distance_to(goal(key)) <= float(film.radius):
            side = key
    if side != old:
        change += 1

func tick(seconds: float, axis := Vector2.ZERO) -> void:
    if mode in ["opening", "ending"]:
        var before := frame
        clock += seconds * float(film.fps)
        frame = mini(int(clock), last - 1)
        if scene.has("cues"):
            var beats: Dictionary = scene.cues
            var boundary := int(beats.reveal if mode == "opening" else beats.handoff + beats.reaction)
            if before < boundary and frame >= boundary:
                change += 1
        if clock >= last:
            if mode == "opening":
                take_control()
            else:
                mode = "done"
                change += 1
        return
    var remaining := minf(seconds, 0.12)
    while remaining > 0.0000001 and mode in ["move", "talk", "react"]:
        var dt := minf(remaining, 1.0 / 90.0)
        remaining -= dt
        walk(axis, dt)
