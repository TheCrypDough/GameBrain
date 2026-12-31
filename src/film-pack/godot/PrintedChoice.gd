extends "Choice.gd"

# Consume the same rendered ink as the browser. Zero-width rectangles are
# hidden frames. Reuse the decoded mask until the displayed frame changes.
var action: Button
var shown := -1
var pixels := PackedByteArray()

func _ready() -> void:
    super()
    action = button("", catch_ring)
    action.custom_minimum_size = Vector2(270, 46)
    action.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    if not decision.is_empty():
        action.text = decision.copy.action
    action.hide()

func valid_choice(data: Variant) -> bool:
    if not data is Dictionary or not data.get("copy") is Dictionary:
        return false
    for key in ["prompt", "action", "found", "missed"]:
        if not data.copy.get(key) is String or data.copy[key].strip_edges().is_empty():
            return false
    if not whole(data.get("width"), 1, 4096) or not whole(data.get("height"), 1, 4096):
        return false
    if (data.get("fps") != 24 and data.get("fps") != 30) or not data.get("ink") is Array:
        return false
    if data.ink.is_empty() or data.ink.size() > 6 * data.fps:
        return false
    var live := false
    for box in data.ink:
        if not box is Dictionary or not box.get("bits") is String:
            return false
        if box.get("w") == 0 and box.get("h") == 0 and box.bits == "":
            continue
        if not whole(box.get("x"), 0, data.width) or not whole(box.get("y"), 0, data.height):
            return false
        if not whole(box.get("w"), 1, data.width - box.x) or not whole(box.get("h"), 1, data.height - box.y):
            return false
        if Marshalls.base64_to_raw(box.bits).size() != ceili(box.w * box.h / 8.0):
            return false
        live = true
    return live

func whole(value: Variant, low: int, high: int) -> bool:
    return typeof(value) in [TYPE_FLOAT, TYPE_INT] and value >= low and value <= high and value == floor(value)

func frame_now() -> int:
    if not interactive or selected != "" or not film.stream:
        return -1
    var index := floori(film.stream_position * float(decision.fps) + 0.00001)
    return index if index >= 0 and index < decision.ink.size() else -1

func position_ring() -> void:
    var index := frame_now()
    if index != shown:
        shown = index
        pixels = PackedByteArray()
        if index >= 0 and decision.ink[index].w > 0:
            pixels = Marshalls.base64_to_raw(decision.ink[index].bits)
    action.visible = interactive and selected == ""
    action.disabled = pixels.is_empty()

func hit(local: Vector2) -> bool:
    position_ring()
    if pixels.is_empty() or film.size.x <= 0 or film.size.y <= 0:
        return false
    var box: Dictionary = decision.ink[shown]
    var x := floori(local.x * decision.width / film.size.x) - int(box.x)
    var y := floori(local.y * decision.height / film.size.y) - int(box.y)
    if x < 0 or x >= box.w or y < 0 or y >= box.h:
        return false
    var bit := y * int(box.w) + x
    return (pixels[bit >> 3] & (1 << (bit & 7))) != 0

func _input(event: InputEvent) -> void:
    if interactive and selected == "" and ((event is InputEventScreenTouch and event.pressed) or
            (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed)):
        var local: Vector2 = film.get_global_transform_with_canvas().affine_inverse() * event.position
        if Rect2(Vector2.ZERO, film.size).has_point(local):
            get_viewport().set_input_as_handled()
            if hit(local):
                choose("found")
            return
    super(event)

func catch_ring() -> void:
    position_ring()
    if action.visible and not action.disabled:
        choose("found")

func choose(key: String) -> void:
    action.hide()
    super(key)

func set_interactive(enabled: bool) -> void:
    super(enabled)
    action.hide()
    shown = -1
    pixels = PackedByteArray()
