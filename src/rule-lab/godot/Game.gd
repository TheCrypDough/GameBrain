extends Control

const Rules = preload("Rules.gd")
const Board = preload("Board.gd")
const NAMES = {
    "puzzle":["Relay","Switch puzzle"], "tactics":["Last courier","Tactical turn"],
    "survival":["The return","Supply run"], "squad":["Gate shift","Squad orders"],
    "runmap":["Afterlight","Seeded run"], "racing":["Overpass","Checkpoint run"]
}
@export var accent := Color("#7cead1")
@export var light := Color("#f5f5ef")
@export var quiet := Color("#a3becb")
@export var gold := Color("#ffce7d")
@export var danger := Color("#ff907b")

var play := Rules.new()
var board := Board.new()
var heading := Label.new()
var prompt := Label.new()
var counter := Label.new()
var subtitle := Label.new()
var clock := Label.new()
var actions := GridContainer.new()
var tip := Label.new()
var undo: Button
var retry: Button
var hints: Button
var started := -1
var frame := MarginContainer.new()
var col := VBoxContainer.new()
var bar := HBoxContainer.new()
var valid := false
var movies
var held := -1
var opening: Dictionary

func _ready():
    var source = JSON.parse_string(FileAccess.get_file_as_string("res://rules.json"))
    if not play.start(source):
        var error := Label.new()
        _text(self, error, 22, danger, "Check the settings in rules.json or restore the original file.")
        error.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
        return
    valid = true
    opening = play.state.duplicate(true)
    var window = get_window()
    window.title = NAMES[play.mode][0]
    window.size_changed.connect(_scale)
    _scale()
    col.add_theme_constant_override("separation", 11)
    add_child(frame)
    frame.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    frame.add_child(col)
    var title_bar := HBoxContainer.new()
    col.add_child(title_bar)
    var title := Label.new()
    _text(title_bar, title, 32, light, NAMES[play.mode][0])
    title.size_flags_horizontal = SIZE_EXPAND_FILL
    _text(title_bar, clock, 22, gold)
    _text(title_bar, counter, 22, accent)
    var ribbon := HBoxContainer.new()
    col.add_child(ribbon)
    _text(ribbon, subtitle, 15, quiet)
    board.size_flags_vertical = SIZE_EXPAND_FILL
    board.custom_minimum_size.y = 188
    board.mouse_filter = MOUSE_FILTER_IGNORE
    col.add_child(board)
    _text(col, heading, 26, light)
    _text(col, prompt, 18, quiet)
    _text(col, tip, 17, gold)
    tip.hide()
    actions.add_theme_constant_override("h_separation", 8)
    actions.add_theme_constant_override("v_separation", 8)
    col.add_child(actions)
    col.add_child(bar)
    bar.add_theme_constant_override("separation", 8)
    undo = _button(bar, "Undo", _move.bind("undo"), true)
    retry = _button(bar, "Start over", restart, true)
    hints = _button(bar, "Hint", _hint, true)
    _setup_films()
    resized.connect(_place)
    _refresh("")

func _scale():
    var window = get_window()
    var ratio = Vector2(window.size).aspect()
    var narrow = ratio < 1.0
    var scale_size = Vector2i(540, 1120) if narrow else Vector2i(1120, 760)
    if window.content_scale_size != scale_size:
        window.content_scale_size = scale_size

func _place():
    var space = 18 if size.x < 760 else 32
    var width = minf(1080, size.x - 2 * space)
    for side in ["left","right"]:
        frame.add_theme_constant_override("margin_" + side, floori((size.x - width) / 2))
    for side in ["top","bottom"]:
        frame.add_theme_constant_override("margin_" + side, space)
    var total = actions.get_child_count()
    var max_cols = 3 if width < 660 else 5
    if play.mode == "runmap":
        max_cols = 1 if width < 560 else 2
    # Keep the action targets usable in portrait and after a rotation.
    var tall := size.y > size.x
    for item in bar.get_children():
        item.custom_minimum_size.y = 68 if tall else 44
    for btn in actions.get_children():
        btn.custom_minimum_size.y = 72 if tall else 51
        max_cols = mini(max_cols, maxi(1, floori(width / (btn.get_combined_minimum_size().x + 14))))
    var cols = mini(max_cols, maxi(total, 1))
    if total > cols:
        cols = ceili(float(total) / ceili(float(total) / cols))
    actions.columns = cols
    queue_redraw()

func _draw():
    draw_rect(Rect2(Vector2.ZERO, size), Color("#09131c"))
    for i in 18:
        draw_circle(Vector2(size.x * 0.3, 0), 720 - 32 * i, Color(accent, 0.004))

func _text(parent, label, px, color, message = ""):
    label.add_theme_font_size_override("font_size", px)
    label.add_theme_color_override("font_color", color)
    label.text = message
    if parent == col:
        label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    parent.add_child(label)

func _button(parent, title, callback, small = false) -> Button:
    var btn := Button.new()
    btn.text = title
    btn.custom_minimum_size.y = 44 if small else 51
    btn.size_flags_horizontal = SIZE_EXPAND_FILL
    btn.add_theme_font_size_override("font_size", 16 if small or play.mode == "puzzle" else 18)
    btn.add_theme_color_override("font_color", quiet if small else light)
    btn.add_theme_color_override("font_disabled_color", Color("#728799"))
    for key in ["normal","hover","focus","pressed","disabled"]:
        var box := StyleBoxFlat.new()
        box.set_corner_radius_all(7)
        box.bg_color = Color("#132633") if small else Color("#194054")
        if key == "hover" or key == "pressed":
            box.bg_color = Color("#256075")
        if key == "focus":
            box.bg_color = Color.TRANSPARENT
            box.border_color = gold
            box.set_border_width_all(2)
        btn.add_theme_stylebox_override(key, box)
    btn.pressed.connect(callback)
    parent.add_child(btn)
    return btn

func _refresh(previous):
    var view = play.state
    var color = accent if view.signal == "won" else danger if view.signal == "lost" else light
    heading.add_theme_color_override("font_color", color)
    heading.text = view.heading
    prompt.text = view.line
    counter.text = view.measure
    tip.text = view.hint
    subtitle.text = NAMES[play.mode][1].to_upper() + "    /    " + str(play.count) + (" ACTION" if play.count == 1 else " ACTIONS")
    undo.disabled = not play.can_undo()
    board.present(play, accent, gold, danger, light, quiet)
    for child in actions.get_children():
        actions.remove_child(child)
        child.queue_free()
    var focus = null
    for key in view.moves:
        var btn = _button(actions, view.moves[key], _move.bind(key))
        btn.set_meta("move", key)
        if focus == null or key == previous:
            focus = btn
    if focus == null:
        focus = retry
    _place()
    focus.grab_focus()
    if play.mode == "racing":
        _tick()
        set_process(started >= 0 and view.signal.is_empty() and play.count < Rules.LIMIT)
    else:
        set_process(false)

func _tick():
    var elapsed = (Time.get_ticks_msec() - started) / 1000.0 if started >= 0 else 0.0
    clock.text = "%.1f s   " % elapsed

func _process(_delta):
    if valid:
        _tick()

func _hint():
    if _blocked():
        return
    tip.visible = not tip.visible
    hints.text = "Hide hint" if tip.visible else "Hint"

func restart():
    if _blocked():
        return
    if movies:
        movies.clear_cue()
    if tip.visible:
        _hint()
    started = -1
    play.reset()
    _refresh("")

func _move(key):
    if _blocked() or not play.apply(key):
        return
    if started < 0:
        started = Time.get_ticks_msec()
    _refresh(key)
    # Log outcomes only. No choice, title, seed or other story detail
    # should have to leave the game to check the controls.
    if play.count == 1 and key != "undo" and play.can_undo():
        print("First action accepted.")
    if play.count == 2 and key == "undo" and not play.can_undo() and play.state == opening:
        print("Opening restored.")
    if movies:
        movies.clear_cue()
        held = Time.get_ticks_msec()
        if not movies.screen(play.film_events(key)):
            held = -1

# Play an optional scene after committing the decision and refreshing
# focus. Count the full queue once, including pauses, against film time.
func _setup_films():
    if not FileAccess.file_exists("res://films.json") or not ResourceLoader.exists("res://Cutscenes.gd"):
        return
    var rows = JSON.parse_string(FileAccess.get_file_as_string("res://films.json"))
    if rows is Array:
        movies = load("res://Cutscenes.gd").new(rows)
        add_child(movies)
        movies.returned.connect(_after_film)

func _after_film(_skipped):
    if held >= 0 and started >= 0:
        started += Time.get_ticks_msec() - held
    held = -1

func _blocked():
    return held >= 0 or (movies != null and movies.playing)

func _unhandled_key_input(event):
    if not valid or _blocked() or not event.pressed or event.echo:
        return
    match event.keycode:
        KEY_R: restart()
        KEY_Z, KEY_BACKSPACE: _move("undo")
        KEY_F1: _hint()
        _:
            if play.mode != "puzzle" or event.keycode < KEY_A or event.keycode > KEY_L:
                return
            _move(String.chr(event.keycode))
    get_viewport().set_input_as_handled()
