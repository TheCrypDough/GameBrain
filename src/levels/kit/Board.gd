extends Node2D

const Rules = preload("res://Rules.gd")
const CELL = 50.0
const PAPER = Color("f5fffa")
const INK = Color("0e1a30")
const GOLD = Color("ffcc66")
const MINT = Color("67ffbb")
const PEACH = Color("ff8370")
var rules: Rules
var data: Dictionary
var held := false
var pressed := false
var target := -1

var sounds
var deck
var action_seen := false

func _ready() -> void:
    data = JSON.parse_string(FileAccess.get_file_as_string("res://course.json"))
    if data.has("levelColors"):
        add_child(load("res://LevelColors.gd").new(data.levelColors, true))
    if data.has("sounds") or data.has("playHints") or data.has("films"):
        sounds = load("res://ActionSounds.gd").new()
        sounds.kind = "stealth" if data.has("tokens") else "scroll"
        add_child(sounds)
    var controls := CanvasLayer.new()
    controls.layer = 8
    add_child(controls)
    deck = preload("res://Deck.gd").new(self)
    controls.add_child(deck)
    restart()

func restart() -> void:
    deck.reset()
    if sounds and rules:
        sounds.silence()
    rules = Rules.new(data)
    pressed = false
    held = false
    target = -1
    queue_redraw()

func _notification(what: int) -> void:
    if what == NOTIFICATION_APPLICATION_FOCUS_OUT and is_node_ready():
        hold(true)

func hold(enabled: bool) -> void:
    deck.cancel()
    held = enabled
    if enabled and sounds:
        sounds.silence()
    pressed = false
    target = -1
    queue_redraw()

func _unhandled_input(event: InputEvent) -> void:
    if event is InputEventKey and event.pressed and not event.echo:
        match event.keycode:
            KEY_ESCAPE: hold(not held)
            KEY_R: restart()
            KEY_SPACE: pressed = not held
    if event is InputEventJoypadButton and event.pressed:
        match event.button_index:
            JOY_BUTTON_START: hold(not held)
            JOY_BUTTON_Y: restart()
            JOY_BUTTON_A: pressed = not held
    if data.has("tokens") and not held and event is InputEventMouseButton and event.pressed:
        var point: Vector2 = to_local(event.position)
        if event.button_index == MOUSE_BUTTON_LEFT and Rect2(0, 0, 1200, 700).has_point(point):
            target = floori(point.x / CELL) + floori(point.y / CELL) * int(data.columns)
            pressed = true

func down(key: Key, other: Key, pad: int, button: JoyButton) -> bool:
    return Input.is_physical_key_pressed(key) or Input.is_key_pressed(other) or (pad >= 0 and Input.is_joy_button_pressed(pad, button))

func _physics_process(_delta: float) -> void:
    if rules.won or held:
        return
    var pads := Input.get_connected_joypads()
    var pad: int = pads[0] if not pads.is_empty() else -1
    var mx := int(down(KEY_D, KEY_RIGHT, pad, JOY_BUTTON_DPAD_RIGHT)) - int(down(KEY_A, KEY_LEFT, pad, JOY_BUTTON_DPAD_LEFT))
    var my := int(down(KEY_S, KEY_DOWN, pad, JOY_BUTTON_DPAD_DOWN)) - int(down(KEY_W, KEY_UP, pad, JOY_BUTTON_DPAD_UP))
    if pad >= 0:
        var stick := Vector2(Input.get_joy_axis(pad, JOY_AXIS_LEFT_X), Input.get_joy_axis(pad, JOY_AXIS_LEFT_Y))
        if absf(stick.x) > 0.4:
            mx = signi(roundi(stick.x * 5))
        if absf(stick.y) > 0.4:
            my = signi(roundi(stick.y * 5))
    var jump := Input.is_key_pressed(KEY_SPACE) or (pad >= 0 and Input.is_joy_button_pressed(pad, JOY_BUTTON_A))
    var quiet := Input.is_key_pressed(KEY_SHIFT) or (pad >= 0 and Input.is_joy_button_pressed(pad, JOY_BUTTON_LEFT_SHOULDER))
    if deck.touch:
        var direction: Vector2i = deck.axis()
        mx = clampi(mx + direction.x, -1, 1)
        my = clampi(my + direction.y, -1, 1)
        jump = jump or deck.action_id != -1
        quiet = quiet or deck.quiet
        deck.queue_redraw()
    if sounds:
        sounds.watch(rules)
    rules.step(mx, my, pressed, jump, quiet, target)
    if not action_seen:
        if data.has("tokens") and rules.delay > 0:
            action_seen = true
            print("Decoy launched.")
        elif not data.has("tokens") and rules.jump_tick == rules.tick:
            action_seen = true
            print("Jump started.")
    if sounds:
        sounds.finish(rules)
    pressed = false
    target = -1
    queue_redraw()

func text(pos: Vector2, message: String, color: Color = PAPER, px := 21) -> void:
    draw_string(ThemeDB.fallback_font, pos, message, HORIZONTAL_ALIGNMENT_LEFT, -1, px, color)

func gate(pos: Vector2, open: bool) -> void:
    var tint := MINT if open else PEACH
    draw_rect(Rect2(pos - Vector2(19, 23), Vector2(38, 46)), INK)
    draw_rect(Rect2(pos - Vector2(19, 23), Vector2(38, 46)), tint, false, 4)
    if open:
        draw_polyline(PackedVector2Array([pos - Vector2(6,10), pos + Vector2(6,0), pos + Vector2(-6,10)]), tint, 4)
    else:
        draw_rect(Rect2(pos - Vector2(9, 3), Vector2(18, 6)), tint)

func flag(pos: Vector2, active: bool) -> void:
    draw_line(pos + Vector2(-7,22), pos + Vector2(-7,-22), PAPER, 4)
    draw_colored_polygon(PackedVector2Array([pos + Vector2(-6,-22),pos + Vector2(20,-12),pos + Vector2(-6,-3)]), MINT if active else GOLD)

func banner(summary: String, help: String, result: String) -> void:
    if deck.touch:
        return
    draw_rect(Rect2(0,700,1200,100), INK)
    text(Vector2(32,738), summary, MINT, 24)
    text(Vector2(32,776), help, PAPER, 19)
    text(Vector2(935,738), "%.1fs    %d retries" % [rules.tick / 60.0, rules.retries], PAPER)
    text(Vector2(935,776), "R  Restart     Esc  Pause", Color("b4d6dc"), 19)
    if rules.won or held:
        draw_rect(Rect2(0,0,1200,700),Color("081629ac"))
        draw_rect(Rect2(378,280,444,140),INK)
        text(Vector2(425,339),result if rules.won else "Paused", GOLD, 36)
        text(Vector2(425,382),"Press R to play again" if rules.won else "Press Escape to resume")
