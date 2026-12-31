extends "Player.gd"

# The tree stays paused from the first picture to the chosen ending.
# Use play_choice() for the decision, or play("Found") for a single clip.
var decision: Dictionary = {}
var interactive := false
var cancelled := false
var selected := ""
var ring := Button.new()
var line := Label.new()
var leave: Button
var skip: Button

func _ready() -> void:
    super()
    var path := media_folder.path_join("events.json")
    if FileAccess.file_exists(path):
        var book = JSON.parse_string(FileAccess.get_file_as_string(path))
        if book is Dictionary and valid_choice(book.get("choice")):
            decision = book.choice
    skip = controls.get_child(-1) as Button
    leave = button("Exit movie", cancel_choice)
    leave.hide()
    backdrop.add_child(line)
    line.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
    line.offset_left = 20
    line.offset_right = -20
    line.offset_bottom = -16
    line.offset_top = -108
    line.grow_vertical = Control.GROW_DIRECTION_BEGIN
    line.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
    line.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
    line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    line.add_theme_font_size_override("font_size", 21)
    line.add_theme_color_override("font_color", Color("fff5da"))
    line.mouse_filter = Control.MOUSE_FILTER_IGNORE
    line.hide()
    film.add_child(ring)
    ring.size = Vector2(56, 56)
    ring.tooltip_text = "Catch the ring (F)"
    ring.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
    ring.flat = true
    ring.draw.connect(draw_ring)
    ring.pressed.connect(catch_ring)
    ring.hide()

func valid_choice(data: Variant) -> bool:
    if not data is Dictionary or not data.get("copy") is Dictionary:
        return false
    for key in ["prompt", "found", "missed"]:
        if not data.copy.get(key) is String:
            return false
    for key in ["width", "height", "fps"]:
        if typeof(data.get(key)) not in [TYPE_INT, TYPE_FLOAT] or data[key] <= 0:
            return false
    if not data.get("points") is Array or data.points.is_empty():
        return false
    var live := false
    for p in data.points:
        if p == null:
            continue
        if not p is Dictionary or typeof(p.get("x")) not in [TYPE_INT, TYPE_FLOAT] or typeof(p.get("y")) not in [TYPE_INT, TYPE_FLOAT]:
            return false
        live = true
    return live

func draw_ring() -> void:
    var center := ring.size * 0.5
    ring.draw_arc(center, 20, 0.0, TAU, 64, Color("261500"), 9.0, true)
    ring.draw_arc(center, 20, 0.0, TAU, 64, Color("ffce81"), 5.0, true)

func position_ring() -> void:
    if not interactive or selected != "" or not film.stream:
        ring.hide()
        return
    var index := floori(film.stream_position * float(decision.fps) + 0.00001)
    if index < 0 or index >= decision.points.size():
        ring.hide()
        return
    var point = decision.points[index]
    if point == null:
        ring.hide()
        return
    # Use the fitted rectangle, independent of letterboxing and conversion size.
    var uv := Vector2(point.x / decision.width, point.y / decision.height)
    ring.position = film.size * uv - ring.size * 0.5
    ring.show()

# A decoder can publish another frame between the draw and a pause.
# Re-sample the clock synchronously so a tap on the frozen shot is exact.
func pause_movie() -> void:
    super()
    if interactive:
        position_ring()

func _process(delta: float) -> void:
    super(delta)
    if interactive:
        position_ring()

func _input(event: InputEvent) -> void:
    if interactive:
        if event is InputEventKey and event.pressed and not event.echo:
            if event.keycode in [KEY_ESCAPE, KEY_F, KEY_S]:
                get_viewport().set_input_as_handled()
                match event.keycode:
                    KEY_ESCAPE: cancel_choice()
                    KEY_F: catch_ring()
                    KEY_S: done(true)
                return
        if event is InputEventJoypadButton and event.pressed and event.button_index in [JOY_BUTTON_B, JOY_BUTTON_X]:
            get_viewport().set_input_as_handled()
            if event.button_index == JOY_BUTTON_B:
                cancel_choice()
            else:
                catch_ring()
            return
    super(event)

func catch_ring() -> void:
    if not interactive or selected != "":
        return
    position_ring()
    if ring.visible:
        choose("found")

func choose(key: String) -> void:
    selected = key
    line.text = decision.copy[key]
    ring.hide()
    skip.text = "Skip ending"
    film.stop()
    queue.append(bindings["Found" if selected == "found" else "Passed"])
    next_clip()

func cancel_choice() -> void:
    if interactive:
        cancelled = true
        done(true, false)

func done(skipped: bool, valid := true) -> void:
    if interactive and selected == "" and valid:
        choose("missed")
    else:
        super(skipped, valid)

func set_interactive(enabled: bool) -> void:
    interactive = enabled
    leave.visible = enabled
    line.visible = enabled
    skip.text = "Let it pass" if enabled else "Skip"
    picture.offset_top = 76 if enabled else 0
    picture.offset_bottom = -118 if enabled else 0
    subtitles.offset_top = -198 if enabled else -80
    subtitles.offset_bottom = -148 if enabled else -30
    ring.hide()

func play_choice() -> Dictionary:
    var outcome := {"choice": null, "event": null, "reason": "error"}
    if not is_inside_tree() or not is_node_ready() or is_queued_for_deletion():
        return outcome
    if playing or interactive or get_tree().paused:
        outcome.reason = "busy"
        return outcome
    if decision.is_empty():
        return outcome
    for event in ["Choice", "Found", "Passed"]:
        if not bindings.has(event) or not ResourceLoader.exists(media_folder.path_join(bindings[event].file)):
            return outcome
    selected = ""
    cancelled = false
    set_interactive(true)
    line.text = decision.copy.prompt
    if screen(["Choice"]):
        position_ring()
        var reason: String = await resolved
        outcome.reason = "cancelled" if cancelled else reason
        if selected != "":
            outcome.choice = selected
            outcome.event = "Found" if selected == "found" else "Passed"
    set_interactive(false)
    return outcome
