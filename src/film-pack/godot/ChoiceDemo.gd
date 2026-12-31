extends Control

# Replace advance() with the player's next real action in your own game.
const Film = preload("res://GameBrainFilm/Choice.gd")
const WARM := Color("ffca81")
const MINT := Color("94e7ca")
const DIM := Color("c6d4d1")
var film := Film.new()
var play := Button.new()
var step := Button.new()
var note := Label.new()
var path := ""
var distance := 0
var visited := {}

func _ready() -> void:
    add_child(film)
    var box := VBoxContainer.new()
    add_child(box)
    box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    box.anchor_left = 0.08
    box.anchor_right = 0.92
    box.anchor_top = 0.08
    box.anchor_bottom = 0.92
    box.add_theme_constant_override("separation", 12)
    var heading := Label.new()
    heading.text = "GAMEBRAIN     /     ONE SHOT, TWO PATHS"
    style(heading, 18, MINT)
    box.add_child(heading)
    var title := Label.new()
    title.text = film.decision.copy.prompt if not film.decision.is_empty() else "Check GameBrainFilm/events.json"
    title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    style(title, 33, Color.WHITE)
    box.add_child(title)
    var row := HBoxContainer.new()
    row.add_theme_constant_override("separation", 14)
    box.add_child(row)
    for b in [play, step]:
        row.add_child(b)
        b.custom_minimum_size = Vector2(204, 52)
        style(b, 22, Color.WHITE)
    play.text = "Play movie"
    step.text = "Take a step"
    step.disabled = true
    play.pressed.connect(start)
    step.pressed.connect(advance)
    style(note, 20, DIM)
    note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    note.text = "Tap the moving ring or press F. Wait to take the other path."
    if film.decision.has("ink"):
        note.text = "When the action is available, tap the print or press F. Wait for the other path."
    box.add_child(note)
    var space := Control.new()
    space.size_flags_vertical = Control.SIZE_EXPAND_FILL
    box.add_child(space)
    var help := Label.new()
    help.text = "P    Pause        F    Catch        S    Pass or skip ending        Esc    Exit movie"
    help.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    style(help, 18, DIM)
    box.add_child(help)
    play.grab_focus()

func style(control: Control, points: int, tint: Color) -> void:
    control.add_theme_font_size_override("font_size", points)
    control.add_theme_color_override("font_color", tint)

func start() -> void:
    if film.playing:
        return
    var result: Dictionary = await film.play_choice()
    # During scene removal the parent can outlive its buttons for one signal.
    if not is_inside_tree() or not play.is_inside_tree() or not step.is_inside_tree():
        return
    if result.reason in ["ended", "skipped"]:
        path = result.choice
        distance = 0
        step.disabled = false
        note.text = result.event + ("   /   Watched" if result.reason == "ended" else "   /   Skipped ending") + "   ·   Take a step along this path."
        play.text = "Play again"
        step.grab_focus()
    else:
        note.text = "Exited. Your position is unchanged." if result.reason == "cancelled" else "Check the movie and event files."
        play.grab_focus()
    queue_redraw()

func advance() -> void:
    if film.playing or path == "":
        return
    distance = mini(distance + 1, 5)
    visited[path] = true
    note.text = "Both paths explored." if visited.size() == 2 else "Try the other choice and take a step."
    if distance == 5:
        play.grab_focus()
        step.disabled = true
    queue_redraw()

func _draw() -> void:
    var origin := Vector2(size.x * 0.11, size.y * 0.68)
    for key in ["found", "missed"]:
        var sign_y := -1.0 if key == "found" else 1.0
        var tint := MINT if key == "found" else WARM
        var stride := Vector2(size.x * 0.118, sign_y * size.y * 0.024)
        var target := origin + 5 * stride
        draw_line(origin, target, tint if path == key else Color("475955"), 3.0, true)
        for n in range(1, 6):
            draw_circle(origin + n * stride, 7, tint if path == key else DIM)
        draw_string(ThemeDB.fallback_font, target + Vector2(24, 8), "Found" if key == "found" else "Passed by", HORIZONTAL_ALIGNMENT_LEFT, -1.0, 23, tint)
        if path == key or path == "":
            draw_circle(origin + distance * stride, 16.0, Color.WHITE)
            draw_arc(origin + distance * stride, 24.0, 0.0, TAU, 64, Color.WHITE, 2.0, true)
