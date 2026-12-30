extends Control

const Film = preload("res://GameBrainFilm/Player.gd")
const WARM := Color("ffc36e")
const MINT := Color("95dbcb")
const DIM := Color("bac2c0")
var player := Film.new()
var menu := OptionButton.new()
var trigger := Button.new()
var move := Button.new()
var note := Label.new()
var tally := Label.new()
var checked := {}
var pending := ""
var step := 0
var clock := 0.0
var action := ""

func _ready() -> void:
    add_child(player)
    var box := VBoxContainer.new()
    add_child(box)
    box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    box.anchor_left = 0.09
    box.anchor_right = 0.91
    box.anchor_top = 0.09
    box.anchor_bottom = 0.92
    box.add_theme_constant_override("separation", 16)
    var heading := Label.new()
    heading.text = "GAMEBRAIN     /     GODOT"
    style(heading, 17, WARM)
    box.add_child(heading)
    var title := Label.new()
    title.text = "Does control come back?"
    style(title, 38, Color.WHITE)
    box.add_child(title)
    var buttons := HBoxContainer.new()
    buttons.add_theme_constant_override("separation", 15)
    box.add_child(buttons)
    menu.fit_to_longest_item = false
    menu.clip_text = true
    menu.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    for event in player.bindings:
        menu.add_item(event)
        checked[event] = {}
    menu.item_selected.connect(select)
    trigger.text = "Play scene"
    move.text = "Take a step"
    for b in [menu, trigger, move]:
        buttons.add_child(b)
        b.custom_minimum_size = Vector2(190, 56)
        style(b, 21, Color.WHITE)
        var bg := StyleBoxFlat.new()
        bg.bg_color = Color("273332")
        bg.set_corner_radius_all(5)
        bg.content_margin_left = 16
        bg.content_margin_right = 16
        b.add_theme_stylebox_override("normal", bg)
    trigger.pressed.connect(start)
    move.pressed.connect(advance)
    style(note, 22, DIM)
    note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    box.add_child(note)
    var gap := Control.new()
    gap.size_flags_vertical = Control.SIZE_EXPAND_FILL
    box.add_child(gap)
    style(tally, 22, MINT)
    box.add_child(tally)
    var help := Label.new()
    help.text = "During playback      P  Pause      M  Sound      C  Captions      Esc  Skip"
    style(help, 18, DIM)
    box.add_child(help)
    if menu.item_count:
        select(0)
        trigger.grab_focus()
    else:
        trigger.disabled = true
        move.disabled = true
        note.text = "No scene events. Check that GameBrainFilm/events.json is included."

func style(control: Control, points: int, tint: Color) -> void:
    control.add_theme_font_size_override("font_size", points)
    control.add_theme_color_override("font_color", tint)

func select(index: int) -> void:
    menu.select(index)
    action = menu.get_item_text(index)
    pending = ""
    step = 0
    note.text = "Play the scene, then take a step. Try watching and skipping."
    refresh()

func start() -> void:
    if player.playing:
        return
    pending = ""
    var result: String = await player.play(action)
    if not is_inside_tree():
        return
    if result == "ended" or result == "skipped":
        pending = result
        note.text = ("Watched to the end. " if result == "ended" else "Skipped. ") + "Take a step to check the next input."
        move.grab_focus()
    else:
        note.text = "Could not play this scene (" + result + "). Check the event and film."
    refresh()

func advance() -> void:
    if player.playing:
        return
    step = (step + 1) % 7
    if pending != "":
        checked[action][pending] = true
        note.text = "Input received after both returns." if checked[action].size() == 2 else "Input received. Try the other return."
        pending = ""
        trigger.grab_focus()
    refresh()

func refresh() -> void:
    var pass_end := "received" if checked[action].has("ended") else "waiting"
    var pass_skip := "received" if checked[action].has("skipped") else "waiting"
    tally.text = "Watch  /  " + pass_end + "         Skip  /  " + pass_skip
    queue_redraw()

func _process(delta: float) -> void:
    clock += delta
    queue_redraw()

func _draw() -> void:
    var y := size.y * 0.60
    var origin := Vector2(size.x * 0.12, y)
    var stride := Vector2(size.x * 0.76 / 6.0, 0)
    for n in 7:
        var pos := origin + n * stride
        if n != 6:
            draw_line(pos, pos + stride, Color("394545"), 3)
        draw_circle(pos, 9.0, MINT if n < step else Color("627470"))
        if n == step:
            draw_circle(pos, 20.0, WARM)
            draw_arc(pos, 30.0 + 3.0 * sin(clock * 3.0), 0.0, TAU, 64, WARM, 2.0, true)
