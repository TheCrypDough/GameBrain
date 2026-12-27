# The directed camera, the walk and both continuations share one set.
extends "res://layout.gd"

const Coast = preload("res://coast.gd")
@export_file("*.json") var story_file := "res://story.json"
var cut: Dictionary
var story: Dictionary
var mode := "ready"
var branch := ""
var consequence := ""
var skipped := false
var paused := true
var walking := false
var coast
var panel := VBoxContainer.new()
var reader := ScrollContainer.new()
var status := Label.new()
var words := Label.new()
var clue := Label.new()
var skip_button: Button
var pause_button: Button
var advance: Button
var pad := HBoxContainer.new()
var choices := HBoxContainer.new()
var paths: Dictionary = {}
var bar := HBoxContainer.new()
var compact := false
var web_canvas: JavaScriptObject
var announced := ""

func _ready():
    cut = JSON.parse_string(FileAccess.get_file_as_string(story_file))
    story = cut.scene
    if OS.has_feature("web"):
        web_canvas = JavaScriptBridge.get_interface("document").getElementById("canvas")
        if web_canvas:
            web_canvas.setAttribute("aria-description", "F for film. P to play. K to skip. N for next beat. Space to pause. R to reset.")
    super._ready()
    if cut.coast:
        coast = Coast.new()
        add_child(coast)
        coast.build(self, cut.control.has("boats"))
        coast.draw(cut.shots.opening[0])
    print("GameBrain scene ready.")

func set_light():
    super.set_light()
    var light: Dictionary = data.light
    var evening: bool = light.time == "blue"
    var env: Environment = find_children("*", "WorldEnvironment", false, false)[0].environment
    var sun: DirectionalLight3D = find_children("*", "DirectionalLight3D", false, false)[0]
    var air := Color.from_string(light.air, Color.WHITE)
    var key := Color.from_string(light.sky, Color.WHITE)
    var sky := ProceduralSkyMaterial.new()
    sky.sky_top_color = air.darkened(0.48).lerp(Color("255e88"), 0.45)
    sky.sky_horizon_color = air.lerp(key, 0.3).lightened(0.34)
    sky.ground_horizon_color = sky.sky_horizon_color
    sky.ground_bottom_color = Color("4d3c3a")
    env.sky = Sky.new()
    env.sky.sky_material = sky
    env.background_mode = Environment.BG_SKY
    env.ambient_light_sky_contribution = 0.34
    env.ambient_light_color = Color("e0ecff") if not evening else Color("a9bcf8")
    env.ambient_light_energy = 0.88 if not evening else 0.66
    env.tonemap_exposure = light.exposure
    sun.light_color = key.lerp(Color.WHITE, 0.49)
    sun.light_energy = light.intensity * 0.32
    sun.light_angular_distance = 1.1
    var fill := DirectionalLight3D.new()
    fill.light_color = Color("ebf6ff")
    fill.light_energy = 0.45 if not evening else 0.31
    add_child(fill)
    fill.look_at(Vector3(-0.63, -0.37, -0.82))
    get_viewport().msaa_3d = Viewport.MSAA_2X

func label_in(parent: Control, caption: Label, size: int, tint: Color):
    caption.add_theme_font_size_override("font_size", size)
    caption.add_theme_color_override("font_color", tint)
    caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
    caption.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    caption.mouse_filter = Control.MOUSE_FILTER_IGNORE
    parent.add_child(caption)

func controls():
    var hud := CanvasLayer.new()
    add_child(hud)
    var row := bar
    hud.add_child(row)
    hud.layer = 1
    row.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
    row.offset_left = 18
    row.offset_top = 14
    row.offset_right = -18
    row.add_theme_constant_override("separation", 8)
    action("Watch film", row).pressed.connect(start.bind("film"))
    action("Play scene", row).pressed.connect(start.bind("play"))
    pause_button = action("Pause", row)
    pause_button.pressed.connect(toggle_pause)
    advance = action("Next beat", row)
    advance.pressed.connect(next_beat)
    skip_button = action("Skip opening", row)
    skip_button.pressed.connect(skip_opening)
    row.add_child(status)
    status.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    status.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
    status.add_theme_constant_override("outline_size", 6)
    status.add_theme_font_size_override("font_size", 18)
    status.clip_text = true
    var shade := PanelContainer.new()
    hud.add_child(shade)
    shade.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
    shade.grow_vertical = Control.GROW_DIRECTION_BEGIN
    var theme_box := StyleBoxFlat.new()
    theme_box.bg_color = Color(0.025, 0.065, 0.085, 0.92)
    theme_box.set_content_margin_all(14)
    shade.add_theme_stylebox_override("panel", theme_box)
    shade.add_child(reader)
    reader.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
    panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    reader.add_child(panel)
    panel.minimum_size_changed.connect(fit_reader, CONNECT_DEFERRED)
    panel.add_theme_constant_override("separation", 7)
    label_in(panel, words, 23, Color("fff6e5"))
    label_in(panel, clue, 19, Color("ffcf88"))
    label_in(panel, cue, 16, Color("b9e7df"))
    panel.add_child(choices)
    choices.add_theme_constant_override("separation", 12)
    for key in ["left", "right"]:
        var button := action("", choices)
        button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
        button.custom_minimum_size.y = 60
        button.pressed.connect(choose_path.bind(key))
        paths[key] = button
    panel.add_child(pad)
    pad.alignment = BoxContainer.ALIGNMENT_CENTER
    for title in ["Left", "Forward", "Back", "Right"]:
        keys.append(action(title, pad))
    action("Back to mark", pad).pressed.connect(return_to_mark)
    for group in [row, choices, pad]:
        for control in group.get_children():
            if control is Button:
                style_button(control, group == choices)
    get_window().size_changed.connect(arrange, CONNECT_DEFERRED)
    arrange()

func fit_reader():
    if not is_inside_tree():
        return
    # A long earlier consequence and two long actions can exceed a phone's
    # height. Let the reader scroll without covering the transport controls.
    var limit := maxf(220.0, get_viewport().get_visible_rect().size.y - 126.0)
    reader.custom_minimum_size.y = minf(panel.get_combined_minimum_size().y, limit)

func arrange():
    if not is_inside_tree():
        return
    var window := get_window()
    var ratio := float(window.size.x) / maxf(1, window.size.y)
    compact = ratio < 1.25
    var target := Vector2i(390, 590) if compact else Vector2i(1152, 648)
    if not compact and window.size.x <= 960:
        target = Vector2i(860, 454)
    if window.content_scale_size != target:
        window.content_scale_size = target
    status.visible = not compact
    bar.offset_left = 8 if compact else 18
    bar.offset_right = -bar.offset_left
    bar.offset_top = 8 if compact else 14
    bar.add_theme_constant_override("separation", 4 if compact else 8)
    bar.get_child(0).text = "Film" if compact else "Watch film"
    bar.get_child(1).text = "Play" if compact else "Play scene"
    skip_button.text = "Skip" if compact else "Skip opening"
    advance.text = "Next" if compact else "Next beat"
    for i in range(5):
        bar.get_child(i).add_theme_font_size_override("font_size", 14 if compact else 16)
        # Godot Web's default font can lack the arrow glyphs on phones.
        pad.get_child(i).text = ["Left", "Ahead", "Back", "Right", "Reset"][i] if compact else ["Left", "Forward", "Back", "Right", "Back to mark"][i]
        pad.get_child(i).add_theme_font_size_override("font_size", 16)
    words.add_theme_font_size_override("font_size", 17 if compact else 23)
    clue.add_theme_font_size_override("font_size", 15 if compact else 19)
    cue.add_theme_font_size_override("font_size", 14 if compact else 16)
    for button in paths.values():
        button.add_theme_font_size_override("font_size", 15 if compact else 16)
    if walking:
        show_choices()
    fit_reader.call_deferred()

func style_button(button: Button, route: bool):
    var style := StyleBoxFlat.new()
    style.bg_color = Color("22484e") if route else Color("122329ef")
    style.set_corner_radius_all(7)
    style.set_content_margin_all(11)
    style.set_border_width_all(1)
    style.border_color = Color("57888c") if route else Color("43626b")
    button.add_theme_stylebox_override("normal", style)
    var hover := style.duplicate() as StyleBoxFlat
    hover.bg_color = Color("33605f")
    hover.border_color = Color("a9ebcf")
    button.add_theme_stylebox_override("hover", hover)
    button.add_theme_stylebox_override("pressed", hover)
    var inactive := style.duplicate() as StyleBoxFlat
    inactive.bg_color = Color("142124e0")
    inactive.border_color = Color("2a383b")
    button.add_theme_stylebox_override("disabled", inactive)
    button.add_theme_color_override("font_disabled_color", Color("a2b1b3"))
    button.add_theme_color_override("font_color", Color("ffdda7") if route else Color("e8fafa"))

func restart():
    start("ready")

func start(kind: String):
    reader.scroll_vertical = 0
    mode = kind
    branch = ""
    consequence = ""
    skipped = false
    paused = kind == "ready"
    walking = false
    clock = 0
    go_to(0)

func duration() -> int:
    return int(story.handoff + story.reaction + story.payoff)

func route_camera(key: String) -> Vector3:
    return vec(cut.shots[key][-1].camera.eye)

func distance_to_mark(key: String) -> float:
    var offset := route_camera(key) - eye.position
    return Vector2(offset.x, offset.z).length()

func near_action() -> String:
    for key in ["left", "right"]:
        if distance_to_mark(key) <= 0.65:
            return key
    return ""

func show_choices():
    var near := near_action()
    for key in ["left", "right"]:
        var distance := distance_to_mark(key)
        var side := "A" if key == "left" else "B"
        var local_point := eye.to_local(route_camera(key))
        var angle := rad_to_deg(atan2(local_point.x, -local_point.z))
        var hint := "ahead" if absf(angle) < 18 else ("turn left" if angle < 0 else "turn right")
        var marker := "At mark" if near == key else "%.1f m · %s" % [distance, hint]
        var layout := "%s · %s\n%s" if compact else "%s   %s    /    %s"
        paths[key].text = layout % [side, story[key], marker]
    if compact:
        cue.text = "Drag to look. Walk or choose below."
    else:
        cue.text = "Enter to choose here, or pick either action." if near else "Walk with WASD or the pad. Drag to look. Choose either action."

func return_to_mark():
    if not walking:
        return
    set_camera(cut.control.camera)
    actor.position = Vector3(eye.position.x, data.walker.height / 2.0, eye.position.z)
    show_choices()

func go_to(requested: int):
    var handoff := int(story.handoff)
    frame = clampi(requested, 0, duration())
    if frame >= handoff and branch.is_empty():
        if mode == "play":
            # Stop before consuming a decision, even after a long frame.
            walking = true
            paused = true
            frame = handoff
            clock = float(frame) / cut.fps
        else:
            branch = story.film
            consequence = story[branch + "Value"]
    var sample: Dictionary
    if walking:
        sample = cut.control
        return_to_mark()
    elif frame < handoff:
        sample = cut.shots.opening[frame]
    else:
        var track: Array = cut.shots[branch]
        sample = track[mini(frame - handoff, track.size() - 1)]
    set_camera(sample.camera)
    if coast:
        coast.draw(sample)
    words.text = story.opening
    clue.text = ""
    if frame >= story.reveal and (frame < handoff or walking):
        words.text = story.reminder if skipped else story.line
        clue.text = story.clue
    elif frame >= handoff:
        if frame < handoff + story.reaction:
            words.text = story[branch + "Reply"]
            clue.text = story.echo
        else:
            var result := "left" if consequence == story.leftValue else "right"
            words.text = story[result + "Later"]
    clue.visible = not clue.text.is_empty()
    var ended := frame == duration()
    if ended:
        paused = true
    if not walking:
        cue.text = consequence
        if mode == "ready":
            cue.text = "Watch the chosen cut, or play to decide."
        elif branch.is_empty():
            cue.text = "Film" if mode == "film" else "Look for the clue."
    pad.visible = walking
    choices.visible = walking
    skip_button.visible = mode == "play" and frame < handoff
    pause_button.disabled = mode == "ready" or walking or ended
    advance.disabled = pause_button.disabled
    pause_button.text = "Resume" if paused and not pause_button.disabled else "Pause"
    status.text = "%s   ·   %s   %03d / %03d" % [story.title, "End" if ended else "F", frame, duration()]
    if web_canvas:
        # Describe the current public beat once, never the unreached ending.
        var label := words.text
        if clue.visible:
            label += " " + clue.text
        if walking:
            label += " Press 1 for " + story.left + ". Press 2 for " + story.right + "."
        elif not consequence.is_empty():
            label += " " + consequence
        if announced != label:
            announced = label
            web_canvas.setAttribute("aria-label", label)

func choose_path(key: String):
    if not walking or not paths.has(key):
        return
    reader.scroll_vertical = 0
    walking = false
    branch = key
    consequence = story[key + "Value"]
    paused = false
    go_to(frame)

func toggle_pause():
    if pause_button.disabled:
        return
    paused = not paused
    pause_button.text = "Resume" if paused else "Pause"

func next_beat():
    if advance.disabled:
        return
    for target in [story.reveal, story.handoff, story.handoff + story.reaction, duration()]:
        if target > frame:
            paused = true
            clock = float(target) / cut.fps
            go_to(int(target))
            return

func skip_opening():
    if mode == "play" and frame < story.handoff:
        skipped = true
        go_to(int(story.handoff))

func _unhandled_input(event):
    if event is InputEventKey and event.pressed and not event.echo:
        match event.keycode:
            KEY_R: restart()
            KEY_F: start("film")
            KEY_P: start("play")
            KEY_SPACE: toggle_pause()
            KEY_N: next_beat()
            KEY_K: skip_opening()
            KEY_ENTER, KEY_KP_ENTER: choose_path(near_action())
            KEY_1: choose_path("left")
            KEY_2: choose_path("right")
    if walking and (event is InputEventScreenDrag or (event is InputEventMouseMotion and event.button_mask & MOUSE_BUTTON_MASK_LEFT)):
        eye.rotation.y -= event.relative.x * 0.004
        eye.rotation.x = clampf(eye.rotation.x - event.relative.y * 0.004, -1.48, 1.48)

func _physics_process(delta):
    if walking:
        eye.rotation.y += (float(Input.is_physical_key_pressed(KEY_Q)) - float(Input.is_physical_key_pressed(KEY_E))) * delta * 1.8
        var before := actor.position
        move_walker(Vector2(down(3, KEY_D, KEY_RIGHT) - down(0, KEY_A, KEY_LEFT),
            down(2, KEY_S, KEY_DOWN) - down(1, KEY_W, KEY_UP)))
        if cut.coast and actor.position.z < -13.7:
            actor.position = before
            eye.position.x = before.x
            eye.position.z = before.z
        show_choices()
    elif not paused:
        clock += delta
        var target := floori(clock * cut.fps)
        if target > frame:
            go_to(target)
