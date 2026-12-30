extends Node3D

const Rules = preload("res://Rules.gd")
var profile: Dictionary
var rules: Rules
var lamps := {}
var warm: StandardMaterial3D
var lit: StandardMaterial3D
var held := false
var drag := Vector2.ZERO
var pulse := false
var pressing := false
var steady := false
var invert := false
var swap := false

func finish(color: Color) -> StandardMaterial3D:
    var material := StandardMaterial3D.new()
    material.albedo_color = color
    material.emission_enabled = true
    material.emission = color
    return material

var sounds

func _ready() -> void:
    profile = JSON.parse_string(FileAccess.get_file_as_string("res://course.json"))
    if profile.has("levelColors"):
        add_child(load("res://LevelColors.gd").new(profile.levelColors))
    if profile.has("sounds") or profile.has("playHints") or profile.has("films"):
        sounds = load("res://ActionSounds.gd").new()
        sounds.kind = "shooter"
        add_child(sounds)
    var sky := Environment.new()
    sky.background_mode = Environment.BG_COLOR
    sky.background_color = Color(profile.sky.air)
    sky.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    sky.ambient_light_color = Color(profile.sky.paint)
    sky.ambient_light_energy = 0.53
    $Sky.environment = sky
    $Camera.fov = profile.fov
    warm = finish(Color(profile.sky.flash))
    lit = finish(Color(profile.sky.lit))
    var ball := SphereMesh.new()
    ball.radius = profile.radius * profile.metres
    ball.height = ball.radius * 2
    for b in profile.beacons:
        var lamp := MeshInstance3D.new()
        lamp.mesh = ball
        lamp.name = "Beacon_%d" % b.k
        add_child(lamp)
        lamps[int(b.k)] = lamp
    restart()

func restart() -> void:
    if sounds and rules:
        sounds.silence()
    rules = Rules.new(profile)
    drag = Vector2.ZERO
    pulse = false
    pressing = false
    sync_view()

func pause(value: bool) -> void:
    held = value
    if value and sounds:
        sounds.silence()
    if value:
        Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
        drag = Vector2.ZERO
        pulse = false
        pressing = false
    $HUD/Panel.queue_redraw()

func _notification(what: int) -> void:
    if what == NOTIFICATION_APPLICATION_FOCUS_OUT and is_node_ready():
        pause(true)

func _unhandled_input(event: InputEvent) -> void:
    if event is InputEventKey and event.pressed and not event.echo:
        match event.keycode:
            KEY_ESCAPE: pause(not held)
            KEY_R:
                restart()
                pause(false)
            KEY_Q: steady = not steady
            KEY_I: invert = not invert
            KEY_X: swap = not swap
    if event is InputEventJoypadButton and event.pressed:
        if event.button_index == JOY_BUTTON_START:
            pause(not held)
        if event.button_index == JOY_BUTTON_Y:
            restart()
            pause(false)
    if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not rules.won:
        if not event.pressed:
            pressing = false
        elif Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
            pause(false)
            Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
        else:
            pulse = true
            pressing = true
    if not held and not rules.won and event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
        drag += event.relative

func stick(device: int, axis: JoyAxis) -> float:
    if device < 0:
        return 0.0
    var v := Input.get_joy_axis(device, axis)
    var n := clampf((absf(v) - 0.14) / 0.86, 0.0, 1.0)
    return signf(v) * (n * n if profile.curve == "Precision" else n)

func axis_pair(positive: Key, negative: Key, analog: float) -> float:
    return clampf(float(Input.is_physical_key_pressed(positive)) - float(Input.is_physical_key_pressed(negative)) + analog, -1.0, 1.0)

func _physics_process(_delta: float) -> void:
    if held or rules.won:
        return
    var pads := Input.get_connected_joypads()
    var player: int = pads[0] if not pads.is_empty() else -1
    var left := Vector2(stick(player, JOY_AXIS_LEFT_X), stick(player, JOY_AXIS_LEFT_Y))
    var right := Vector2(stick(player, JOY_AXIS_RIGHT_X), stick(player, JOY_AXIS_RIGHT_Y))
    var move := right if swap else left
    var aim := left if swap else right
    var k := deg_to_rad(profile.turn) * (0.32 if Input.is_key_pressed(KEY_SHIFT) else 1.0)
    var turn := k * (drag.x / 100.0 + axis_pair(KEY_RIGHT, KEY_LEFT, aim.x) * 6.2 / Rules.HZ)
    var tilt := k * (drag.y / 100.0 + axis_pair(KEY_DOWN, KEY_UP, aim.y) * 4.5 / Rules.HZ)
    var fire := pulse or Input.is_key_pressed(KEY_SPACE) or pressing
    fire = fire or (player >= 0 and Input.get_joy_axis(player, JOY_AXIS_TRIGGER_RIGHT) > 0.5)
    if sounds:
        sounds.watch(rules)
    rules.step(turn, tilt if invert else -tilt, axis_pair(KEY_W, KEY_S, -move.y), axis_pair(KEY_D, KEY_A, move.x), fire, steady)
    if sounds:
        sounds.finish(rules)
        if sounds.cinema and sounds.cinema.playing:
            pressing = false
    drag = Vector2.ZERO
    pulse = false
    if rules.won:
        Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
    sync_view()

func sync_view() -> void:
    $Camera.position = rules.to_stage(Vector3(rules.x, rules.eye, rules.y))
    $Camera.rotation = Vector3(rules.pitch, -PI / 2.0 - rules.yaw, 0)
    for b in profile.beacons:
        var lamp: MeshInstance3D = lamps[int(b.k)]
        lamp.position = rules.to_stage(rules.beacon(b))
        var done := rules.lit.has(int(b.k))
        lamp.material_override = lit if done else warm
        lamp.scale = Vector3.ONE * (0.32 if done else 1.0)
    $HUD/Panel.queue_redraw()
