extends VBoxContainer

# Use ordinary Godot controls so keyboard, touch and mouse reach every
# action. A long line can scroll without taking over the picture.
signal action(id: String)

var title := Label.new()
var number := Label.new()
var player := HFlowContainer.new()
var field := Control.new()
var box := SubViewportContainer.new()
var view := SubViewport.new()
var text_box := ScrollContainer.new()
var prompt := Label.new()
var choices := HFlowContainer.new()
var aspect := 1.77778
var primary := ""

func _ready() -> void:
    add_theme_constant_override("separation", 10)
    var top := HBoxContainer.new()
    top.add_theme_constant_override("separation", 14)
    add_child(top)
    title.add_theme_font_size_override("font_size", 21)
    title.size_flags_horizontal = SIZE_EXPAND_FILL
    title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
    top.add_child(title)
    number.add_theme_color_override("font_color", Color("a1b7bd"))
    top.add_child(number)
    field.size_flags_vertical = SIZE_EXPAND_FILL
    field.custom_minimum_size.y = 96
    add_child(field)
    field.add_child(box)
    box.stretch = true
    box.mouse_filter = MOUSE_FILTER_IGNORE
    box.add_child(view)
    view.own_world_3d = true
    view.msaa_3d = Viewport.MSAA_2X
    view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
    field.resized.connect(fit)
    add_child(text_box)
    text_box.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
    text_box.add_child(prompt)
    prompt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    prompt.size_flags_horizontal = SIZE_EXPAND_FILL
    prompt.add_theme_font_size_override("font_size", 18)
    prompt.minimum_size_changed.connect(fit_text)
    for row in [choices, player]:
        row.add_theme_constant_override("h_separation", 9)
        row.add_theme_constant_override("v_separation", 6)
        add_child(row)
    resized.connect(fit_text)

func fit_text() -> void:
    text_box.custom_minimum_size.y = clampf(prompt.get_combined_minimum_size().y + 6, 31, maxf(52, size.y * 0.2))

func fit() -> void:
    var w := minf(field.size.x, field.size.y * aspect)
    box.size = Vector2(w, w / aspect).floor().max(Vector2(2, 2))
    box.position = ((field.size - box.size) * 0.5).round()

func style(hex: String) -> StyleBoxFlat:
    var skin := StyleBoxFlat.new()
    skin.bg_color = Color(hex)
    skin.set_content_margin_all(10)
    skin.set_corner_radius_all(8)
    skin.content_margin_left = 16
    skin.content_margin_right = 16
    return skin

func button(row: Control, id: String, caption: String, accent := "") -> void:
    var control := Button.new()
    var dark := accent == ""
    if primary == "" and row == choices:
        primary = id
    control.name = id
    control.text = caption
    control.custom_minimum_size.y = 43
    control.add_theme_stylebox_override("normal", style("1d303b" if dark else accent))
    control.add_theme_stylebox_override("hover", style("2f4858" if dark else "fff2ba"))
    control.add_theme_stylebox_override("pressed", style("355467" if dark else "e0ebef"))
    for state in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
        control.add_theme_color_override(state, Color("ebf5fa") if dark else Color("101920"))
    control.pressed.connect(func(): action.emit(id))
    row.add_child(control)

func show_state(state, paused: bool, muted: bool) -> void:
    for row in [choices, player]:
        for child in row.get_children():
            row.remove_child(child)
            child.queue_free()
    primary = ""
    var settings: Dictionary = state.settings
    title.text = settings.name
    title.tooltip_text = title.text
    number.text = "Scene %d / %d" % [state.chapter + 1, state.film.scenes.size()]
    aspect = float(state.scene.width) / state.scene.height
    fit()
    var ink := "98f1da"
    var status := ""
    if paused:
        status = "Paused"
        button(choices, "resume", "Resume", ink)
    elif state.mode == "opening":
        status = "Opening"
        button(choices, "skip", "Take control now", ink)
    elif state.mode == "ending":
        status = settings[state.chosen].label
    elif state.mode == "move":
        status = settings.question
        var ready: bool = state.aim == "" and state.side != ""
        if ready and state.locked(state.side):
            status += "    ·    Make a promise to %s, leave and come back." % settings.talk.name
        if ready and not state.locked(state.side):
            status += "    ·    %s" % settings[state.side].label
            button(choices, "confirm", "Confirm choice", ink)
        for key in state.SIDES:
            var label: String = settings[key].label
            if state.locked(key):
                label += "  (locked)"
            if ready and key == state.side and not state.locked(key):
                continue
            var left: bool = key == "left"
            button(choices, key, ("← " if left else "→ ") + label, "ffc36b" if left else "7bf6e8")
        if settings.has("talk"):
            button(choices, "talk", "Return" if state.visit > 0 else "Talk")
    elif state.mode == "talk":
        var cue: String = state.cue
        var who: String = "You" if cue == "choice" else settings.talk.name
        status = who + "   “" + settings.talk[cue] + "”"
        if state.visit == 1:
            status += "\nYour promise   “" + settings.talk.choice + "”"
            button(choices, "choose", "Make promise", ink)
        if cue == "choice":
            button(choices, "undo", "Change my mind")
        elif cue != "fallback":
            button(choices, "ask", "Ask for a secret")
        if state.scene.files.has("say-" + cue):
            button(choices, "repeat", "Hear again")
        button(choices, "leave", "Leave")
    elif state.mode == "react":
        status = settings[state.chosen].label
    elif state.mode == "done":
        status = settings[state.chosen].reply
        if state.next_scene() >= 0:
            button(choices, "next", "Continue →", ink)
        button(choices, "retry", "Try another choice")
    var caption: String = state.story_line()
    if caption != "" and not paused:
        if state.mode in ["opening", "ending"]:
            status = caption
        elif state.mode == "done":
            status = caption + "\n" + status
        else:
            status = status + "\n" + caption
    prompt.text = status
    text_box.scroll_vertical = 0
    fit_text()
    choices.visible = choices.get_child_count() > 0
    if not paused and state.mode != "done":
        button(player, "pause", "Pause")
    if state.scene.files.has("audio") or not state.scene.speaking.is_empty():
        button(player, "sound", "Unmute" if muted else "Mute")
    button(player, "restart", "Replay scene")
    if not state.history.is_empty():
        button(player, "back", "Previous choice")
        button(player, "reset", "From the start")
