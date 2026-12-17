extends Control

# Both cameras follow one take. Only Film turns on the second signal.
const FPS = 24
const FIRST = 16
const TURN = 54
const LAST = 143
const TAIL = 72
const CREAM = Color("f8f5e9")
const SKY = Color("91e0dc")
const SUN = Color("ffbd58")
const INK = Color("0b1721")
const MUTED = Color("b0cad6")

enum Mode { READY, FILM, PLAY, REPLAY, INTRO }

# Only the foreground prompt can take Skip. On the other side the scene
# listens for a new event. A held button must not become a player action.
class IntroPrompt extends Control:
    signal skipped
    func _gui_input(event):
        if event.is_action_pressed(&"north_sound_turn"):
            accept_event()
            skipped.emit()

@onready var stage = $Picture/View/Harbor
@onready var anim: AnimationPlayer = stage.get_node("AnimationPlayer")
@onready var film: Camera3D = stage.get_node("FilmCamera")
@onready var game: Camera3D = stage.get_node("PlayCamera")
var mode = Mode.READY
var offset = 0
var sample = 0
var turn = -1
var last_input = -1
var change = -1
var last_change = -1
var prompt = IntroPrompt.new()
var combined = Button.new()
var elapsed = 0.0
var playing = false
var held = false
var windy = false
var tracks = []
@onready var music = get_node_or_null("Music")
var headline = Label.new()
var note = Label.new()
var counter = Label.new()
var watch = Button.new()
var play = Button.new()
var action = Button.new()
var repeat = Button.new()
var buttons = [watch, play, combined, action, repeat]
var rail = ColorRect.new()
var progress = ColorRect.new()
var marks = [ColorRect.new(), ColorRect.new()]

func _ready():
    tracks = [$Sea, $Bells, $Wind]
    if music:
        tracks.append(music)
        for player in tracks:
            player.volume_db = linear_to_db(.71)
    # glTF directional intensity is in lux. These scenes use the default
    # nonphysical Godot lights, while Blender imports the original values.
    for light in stage.find_children("*", "DirectionalLight3D", true, false):
        light.light_energy = light.light_energy / 683.0 * .38
    var coast = ShaderMaterial.new()
    coast.shader = preload("res://coast.gdshader")
    for layer in ["Water", "Breakwater", "Granite", "Dusk"]:
        stage.get_node("NorthSound/" + layer).material_override = coast
    var key: DirectionalLight3D = stage.get_node("NorthSound/Key")
    key.shadow_enabled = true
    key.shadow_opacity = .38
    key.directional_shadow_max_distance = 17
    var hood: MeshInstance3D = stage.get_node("Portrait/Shoulders/Head/Oilskin")
    var shell = StandardMaterial3D.new()
    shell.albedo_color = Color("db8620")
    shell.roughness = .49
    hood.material_override = shell
    $Sea.stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
    $Sea.stream.loop_end = $Sea.stream.get_length() * $Sea.stream.mix_rate
    anim.play("SecondBell")
    anim.pause()
    film.make_current()
    for bar in [rail, progress, marks[0], marks[1]]:
        bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
        bar.color = SUN
        add_child(bar)
    rail.color = Color("284352")
    for item in [headline, note, counter]:
        item.clip_text = true
        item.add_theme_color_override("font_color", CREAM)
        add_child(item)
    counter.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
    counter.add_theme_color_override("font_color", MUTED)
    note.add_theme_color_override("font_color", MUTED)
    note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    for button in buttons:
        button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
        button.add_theme_stylebox_override("normal", _paint(SUN if button == action else Color("19313e")))
        button.add_theme_stylebox_override("hover", _paint(SUN.lightened(.12) if button == action else Color("224e5f")))
        button.add_theme_stylebox_override("pressed", _paint(Color("377588")))
        button.add_theme_stylebox_override("disabled", _paint(Color("10212d")))
        button.add_theme_color_override("font_color", INK if button == action else CREAM)
        button.add_theme_color_override("font_hover_color", INK if button == action else CREAM)
        button.add_theme_color_override("font_disabled_color", Color("76919e"))
        add_child(button)
    watch.text = "Watch film"
    play.text = "Play scene"
    repeat.text = "Replay turn"
    watch.pressed.connect(start.bind(Mode.FILM))
    play.pressed.connect(start.bind(Mode.PLAY))
    combined.text = "Watch & play"
    combined.pressed.connect(start.bind(Mode.INTRO))
    action.action_mode = BaseButton.ACTION_MODE_BUTTON_PRESS
    action.pressed.connect(act)
    repeat.pressed.connect(start.bind(Mode.REPLAY))
    prompt.focus_mode = Control.FOCUS_ALL
    prompt.mouse_filter = Control.MOUSE_FILTER_IGNORE
    prompt.skipped.connect(act)
    add_child(prompt)
    prompt.hide()
    resized.connect(_layout)
    _layout()
    _show_frame(0)

func _paint(color: Color):
    var box = StyleBoxFlat.new()
    box.bg_color = color
    box.set_corner_radius_all(6)
    return box

func _layout():
    var w = floorf(size.x)
    var tall = w < 690
    var tight = size.y < 510
    var reserve = (248 if tight else 281) if tall else (111 if tight else 143)
    var width = floorf(minf(w, maxf(90, size.y - reserve) * 16 / 9) / 16) * 16
    var height = width * 9 / 16
    var top = maxf(0, floorf((size.y - height - reserve) / 2))
    $Picture.position = Vector2(floorf((w - width) / 2), top)
    $Picture.size = Vector2(width, height)
    var inner = minf(w - 24, maxf(720, width - 32))
    var x = floorf((w - inner) / 2)
    var y = top + height
    rail.position = Vector2((w - width) / 2, y)
    rail.size = Vector2(width, 4)
    progress.position = rail.position
    for label in [headline, counter, note]:
        label.add_theme_font_size_override("font_size", 14 if tight or tall else 17)
    headline.position = Vector2(x, y + (8 if tight else 13))
    headline.size = Vector2(inner - (90 if tall else 156), 24)
    counter.position = Vector2(x, headline.position.y)
    counter.size = Vector2(inner, 24)
    note.position = Vector2(x, headline.position.y + 26)
    note.size = Vector2(inner, 56 if tall else 26)
    var columns = 2 if tall else 5
    var bw = floorf((inner - (columns - 1) * 8) / columns)
    var bh = 44 if tight else 48
    var by = y + ((92 if tight else 107) if tall else (62 if tight else 79))
    for i in range(buttons.size()):
        var button = buttons[i]
        var cell = i + 1 if tall and i > 2 else i
        button.add_theme_font_size_override("font_size", 14 if bw < 146 else 16)
        button.position = Vector2(x + (cell % columns) * (bw + 8), by + floori(float(cell) / columns) * (bh + 8))
        button.size = Vector2(inner if tall and button == combined else bw, bh)
    _timeline()

func _timeline():
    var duration = maxf(LAST, maxf(offset, (turn + TAIL - 1) if turn >= 0 else 0))
    progress.color = SUN if mode == Mode.FILM else SKY
    progress.size = Vector2(rail.size.x * offset / duration, 4)
    for i in range(2):
        var mark = FIRST if i == 0 else TURN
        marks[i].position = rail.position + Vector2(rail.size.x * mark / duration, -3)
        marks[i].size = Vector2(3, 10)
        marks[i].color = CREAM if offset < mark else SUN

func start(kind):
    if kind == Mode.REPLAY and last_input < 0:
        return
    for player in tracks:
        player.stop()
        player.stream_paused = false
    mode = kind
    change = last_change if kind == Mode.REPLAY else -1
    prompt.visible = kind == Mode.INTRO
    if prompt.visible:
        prompt.grab_focus()
    elapsed = 0.0
    turn = TURN if kind == Mode.FILM else (last_input if kind == Mode.REPLAY else -1)
    if kind == Mode.FILM or kind == Mode.INTRO or change > 0:
        film.make_current()
    else:
        game.make_current()
    playing = true
    held = false
    windy = false
    $Sea.play()
    $Bells.play()
    _show_frame(0)

func _give_control(frame: int):
    prompt.hide()
    var focused = get_viewport().gui_get_focus_owner()
    if focused != null:
        focused.release_focus()
    mode = Mode.PLAY
    change = frame
    game.make_current()

func act():
    if not playing:
        if film.current:
            game.make_current()
        else:
            film.make_current()
        _show_frame(offset)
        note.text = ("Film" if film.current else "Play") + " camera. Compare what you can see at the edges."
        return
    if mode == Mode.INTRO:
        _give_control(offset)
    elif mode == Mode.PLAY and turn < 0:
        turn = offset
        last_input = turn
        last_change = change
    else:
        held = not held
        for player in tracks:
            player.stream_paused = held
    _show_frame(offset)

func _show_frame(at: int):
    if mode == Mode.INTRO and at >= TURN:
        _give_control(TURN)
    if mode == Mode.REPLAY and change >= 0 and at >= change and not game.current:
        game.make_current()
    var ended = turn >= 0 and at >= maxi(LAST + 1, turn + TAIL)
    if ended:
        at = maxi(LAST, turn + TAIL - 1)
    offset = at
    var reached = turn >= 0 and at >= turn
    sample = mini(at, TURN) if not reached else mini(LAST, TURN + at - turn)
    anim.seek(float(sample) / FPS, true)
    if reached and not windy and at - turn < TAIL:
        windy = true
        var head = float(at - turn) / FPS
        $Wind.play(head)
        if music and head < music.stream.get_length():
            music.play(head)
    if ended:
        playing = false
        for player in tracks:
            player.stop()
    var waiting = mode == Mode.PLAY and turn < 0
    if mode == Mode.READY:
        headline.text = "The Second Bell"
        note.text = "Watch the film, then play. Can you wait longer than Mina?"
    elif mode == Mode.INTRO:
        headline.text = "Watch & play"
        note.text = "Take over on the second bell, or press Skip to play sooner."
    elif mode == Mode.FILM:
        headline.text = "Film   /   Second bell"
        note.text = "Watch her eyes as the second bell rings." if at < TURN else "She turns on frame 54. In Play, you choose the moment."
    else:
        headline.text = "Play   /   Your turn" if mode == Mode.PLAY else "Replay   /   Your turn"
        if waiting and change >= 0:
            note.text = "Control is yours at frame %d. Press again to turn, or wait." % change
        elif waiting:
            note.text = "Wait for both bells or turn now." if at < TURN else "Both bells rang. Mina is still waiting for you."
        elif not reached:
            note.text = "Your recorded turn is coming up on frame %d." % turn
        else:
            var unit = "frame" if absi(turn - TURN) == 1 else "frames"
            var when = "on the bell" if turn == TURN else "%d %s %s" % [absi(turn - TURN), unit, "early" if turn < TURN else "late"]
            note.text = "You turned on frame %d, %s." % [turn, when]
            if change >= 0:
                note.text = "Control at frame %d. Turn at frame %d, %s." % [change, turn, when]
    counter.text = "F %03d" % offset
    if not playing:
        action.text = "Play camera" if film.current else "Film camera"
    elif mode == Mode.INTRO:
        action.text = "Skip to play"
    elif waiting:
        action.text = "Turn now"
    else:
        action.text = "Resume" if held else "Pause"
    repeat.disabled = last_input < 0
    _timeline()

func _process(delta):
    if playing and not held:
        elapsed += delta
        var next = floori(elapsed * FPS)
        if next != offset:
            _show_frame(next)

func _unhandled_input(event):
    if mode == Mode.PLAY and change >= 0 and turn < 0 and event.is_action_pressed(&"north_sound_turn"):
        get_viewport().set_input_as_handled()
        act()

func _input(event):
    if event is InputEventKey and event.pressed and not event.echo:
        match event.keycode:
            KEY_F: start(Mode.FILM)
            KEY_P: start(Mode.PLAY)
            KEY_R: start(Mode.REPLAY)
            KEY_T: start(Mode.INTRO)
            KEY_SPACE:
                if mode == Mode.INTRO or (mode == Mode.PLAY and change >= 0 and turn == -1):
                    return
                act()
            _: return
        get_viewport().set_input_as_handled()
