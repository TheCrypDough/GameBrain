extends Control

const CREAM = Color("fcf7eb")
const MUTED = Color("a9bdcb")
const SUN = Color("ffca73")
const INK = Color("101a24")
const ACCENT = Color("89e2cd")

@onready var actor = $Stage/View/Actor
@onready var voice = $Voice
var data
var frame = 1
var rate = 0
var mark = 0
var pass_number = 0
var start_us = 0
var actual
var loaded = false
var board = Control.new()
var title = Label.new()
var stamp = Label.new()
var cues = OptionButton.new()
var scrub = HSlider.new()
var previous = Button.new()
var next = Button.new()
var jump = Button.new()
var play = Button.new()
var rates = [Button.new(), Button.new()]
var sound = CheckBox.new()
var hint = Label.new()
var rows = []
var backdrop = ColorRect.new()
var comparison
var inspect_peak = Button.new()
var zoom = Button.new()

func _ready():
    data = JSON.parse_string(FileAccess.get_file_as_string("res://performance.json"))
    if typeof(data) != TYPE_DICTIONARY or data.get("schema") != 1 or data.get("fps") != 24 or data.get("frames") != 96:
        fail("Check performance.json in the project folder.")
        return
    if not actor.prepare(not data.width.is_empty()):
        fail("Reopen the original actor.glb from your download.")
        return
    if data.sound:
        voice.stream = AudioStreamWAV.load_from_buffer(FileAccess.get_file_as_bytes("res://take.wav"))
        if not voice.stream:
            fail("Copy take.wav from the same download.")
            return
    mark = int(data.start)
    comparison = actor.compare()
    build_controls()
    resized.connect(arrange)
    arrange()
    choose(mark)
    loaded = true
    print("GameBrain performance ready.")

func fail(message):
    var label = Label.new()
    add_child(label)
    label.text = message
    label.position = Vector2(16, 32)
    push_error(message)

func box(color, border = Color.TRANSPARENT):
    var style = StyleBoxFlat.new()
    style.set_corner_radius_all(7)
    style.bg_color = color
    style.set_border_width_all(2)
    style.border_color = border
    style.content_margin_left = 10
    style.content_margin_right = 10
    return style

func label(node, color, points):
    node.add_theme_color_override("font_color", color)
    node.add_theme_font_size_override("font_size", points)
    node.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
    board.add_child(node)
    return node

func button(node, text, action):
    board.add_child(node)
    node.text = text
    node.add_theme_font_size_override("font_size", 15)
    node.add_theme_stylebox_override("normal", box(Color("223746")))
    node.add_theme_stylebox_override("hover", box(Color("354e60")))
    node.add_theme_stylebox_override("pressed", box(Color("37586b")))
    node.add_theme_stylebox_override("focus", box(Color.TRANSPARENT, CREAM))
    if action:
        node.pressed.connect(action)

func build_controls():
    # An unlit backdrop keeps the face readable in both window shapes.
    backdrop.mouse_filter = Control.MOUSE_FILTER_IGNORE
    var gradient = ShaderMaterial.new()
    gradient.shader = Shader.new()
    gradient.shader.code = """
        shader_type canvas_item;
        void fragment() {
            float light = smoothstep(0.08, 0.77, length(UV - vec2(0.42, 0.46)));
            COLOR = vec4(mix(vec3(0.27,0.42,0.47), vec3(0.06,0.11,0.16), light), 1.0);
        }
    """
    backdrop.material = gradient
    add_child(backdrop)
    move_child(backdrop, 0)
    $Stage/View.transparent_bg = true
    add_child(board)
    button(zoom, "Close-up", arrange)
    zoom.toggle_mode = true
    zoom.reparent(self)
    label(title, CREAM, 25)
    label(stamp, MUTED, 15).horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
    button(cues, "", null)
    for cue in data.marks:
        cues.add_item("%s   /   frame %02d" % [cue.label, cue.frame])
    cues.item_selected.connect(choose)
    sound.visible = data.sound
    sound.text = "Voice"
    sound.button_pressed = data.sound
    sound.toggled.connect(func(enabled): voice.volume_db = 0 if enabled else -80)
    board.add_child(sound)
    scrub.min_value = 1
    scrub.max_value = 96
    scrub.step = 1
    scrub.accessibility_name = "Source frame"
    scrub.value_changed.connect(func(value): go(int(value)))
    board.add_child(scrub)
    scrub.draw.connect(draw_changes)
    button(previous, "−1", func(): go(frame - 1))
    button(jump, "Mark", func(): choose(mark))
    button(next, "+1", func(): go(frame + 1))
    button(play, "Play twice", toggle)
    play.add_theme_stylebox_override("normal", box(SUN))
    play.add_theme_stylebox_override("hover", box(Color("ffdf99")))
    play.add_theme_stylebox_override("pressed", box(Color("e4ac54")))
    for state in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
        play.add_theme_color_override(state, INK)
    for i in rates.size():
        button(rates[i], "Import at %d fps" % actor.RATES[i], change_rate.bind(i))
        rates[i].toggle_mode = true
        rates[i].add_theme_stylebox_override("pressed", box(Color("204841"), ACCENT))
    for i in 3:
        var row = []
        for j in 3:
            var cell = label(Label.new(), MUTED if i == 0 else CREAM, 14 if i == 0 else 17)
            if j > 0:
                cell.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
            row.append(cell)
        rows.append(row)
    label(hint, SUN, 14)
    if comparison.peak:
        var prompt = "Compare rates"
        button(inspect_peak, prompt, func():
            rate = 0 if frame == comparison.peak and rate == 1 else 1
            go(comparison.peak))
    else:
        inspect_peak.free()

func draw_changes():
    for f in comparison.frames:
        var x = 8 + (f - 1) / 95.0 * (scrub.size.x - 16)
        scrub.draw_line(Vector2(x, 28), Vector2(x, 32), SUN, 2.0)

func put(node, x, y, w, h):
    node.position = Vector2(round(x), round(y))
    node.size = Vector2(floor(w), h)

func arrange():
    var wide = size.x >= 760
    var bw = min(462, max(392, size.x * 0.48)) if wide else min(482, size.x)
    var margin = 32 if wide else 18
    var w = bw - 2 * margin
    var pad = 18 if wide else 6
    var block = 349 + 4 * pad + (49 if comparison.peak else 0)
    var area = Vector2(size.x - bw, size.y) if wide else Vector2(size.x, size.y - block - 2 * margin)
    $Stage.size = area
    backdrop.size = area
    var close = zoom.button_pressed
    zoom.text = "Pull back" if close else "Close-up"
    put(zoom, 10, area.y - 54, 98, 44)
    $Stage/View/Portrait.size = max(1.2, 1.6 * area.y / area.x) if close else max(3.5, 2.64 * area.y / area.x)
    board.position = Vector2(area.x + margin, (size.y - block) / 2) if wide else Vector2((size.x - w) / 2, area.y + margin)
    put(title, 0, 0, w * 0.6, 36)
    put(stamp, w * 0.6, 0, w * 0.4, 36)
    put(cues, 0, 41 + pad, w - (96 if data.sound else 0), 44)
    put(sound, w - 90, 41 + pad, 90, 44)
    put(scrub, 0, 89 + pad, w, 34)
    var b = floor((w - 194) / 2)
    put(previous, 0, 129 + pad, b, 44)
    put(jump, b + 6, 129 + pad, 66, 44)
    put(next, b + 78, 129 + pad, b, 44)
    put(play, b * 2 + 84, 129 + pad, w - b * 2 - 84, 44)
    for i in 2:
        put(rates[i], i * ((w + 8) / 2), 183 + 2 * pad, (w - 8) / 2, 44)
    for i in 3:
        for j in 3:
            put(rows[i][j], j * w / 3, 230 + 3 * pad + 29 * i, w / 3, 29)
    put(hint, 0, 319 + 4 * pad, w, 28)
    if comparison.peak:
        put(inspect_peak, 0, block - 44, w, 44)

func choose(index):
    mark = index
    cues.select(mark)
    go(int(data.marks[mark].frame))

func change_rate(index):
    rate = index
    go(frame)

func go(target):
    pass_number = 0
    voice.stop()
    show_frame(target)

func show_frame(target):
    frame = clampi(target, 1, 96)
    actual = actor.pose(frame, rate)
    title.text = "Frame %02d" % frame
    stamp.text = "%.3f s    /    4 s" % ((frame - 1) / 24.0)
    previous.disabled = frame == 1
    next.disabled = frame == 96
    play.text = "Stop  %d/2" % pass_number if pass_number else "Play twice"
    scrub.set_value_no_signal(frame)
    for i in rates.size():
        rates[i].set_pressed_no_signal(i == rate)
    var source = [data.opening, data.width]
    var seen = [actual.opening, actual.width]
    var delta = false
    rows[0][0].text = "24 fps clock"
    rows[0][1].text = "Open"
    rows[0][2].text = "Width"
    rows[1][0].text = "Studio"
    rows[2][0].text = "Godot"
    for i in 2:
        var present = not source[i].is_empty()
        var value = int(source[i][frame - 1]) if present else 0
        var differs = present and value != seen[i]
        delta = delta or differs
        rows[1][i + 1].text = "%d%%" % value if present else "—"
        rows[2][i + 1].text = "%d%%" % seen[i] if present else "—"
        rows[2][i + 1].add_theme_color_override("font_color", SUN if differs else ACCENT)
    hint.text = "Gold numbers changed on import." if delta else "Step around the mark with −1 and +1."
    if comparison.peak:
        if frame == comparison.peak and rate == 1:
            inspect_peak.text = "See this frame at 24 fps"
        else:
            inspect_peak.text = "%d frames differ   /   See frame %02d" % [comparison.frames.size(), comparison.peak]
    if rate == 0 and comparison.frames.has(frame):
        hint.text = "Watch the gold ticks. Try 30 fps here."
    if data.opening.is_empty():
        rows[0][1].text = "Turn"
        rows[0][2].text = "Tilt"
        for i in 2:
            var copy = actor.pose(frame, i)
            rows[i + 1][0].text = "%d fps" % actor.RATES[i]
            rows[i + 1][1].text = "%.1f°" % copy.turn
            rows[i + 1][2].text = "%.1f°" % copy.tilt
        actor.pose(frame, rate)
        hint.text = "Step through the turn with −1 and +1."

func toggle():
    if pass_number:
        go(frame)
    else:
        begin_pass(1)

func begin_pass(number):
    pass_number = number
    show_frame(1)
    start_us = Time.get_ticks_usec()
    if voice.stream:
        start_us += roundi((AudioServer.get_time_to_next_mix() + AudioServer.get_output_latency()) * 1000000)
        voice.play(0.0)

func _process(_delta):
    if pass_number:
        advance(Time.get_ticks_usec() - start_us)

func advance(elapsed_us):
    if elapsed_us >= 4000000:
        if pass_number == 1:
            begin_pass(2)
        else:
            choose(mark)
        return
    var target = 1 + floori(maxi(elapsed_us, 0) * 24.0 / 1000000)
    if frame != target:
        show_frame(target)

func _unhandled_key_input(event):
    if loaded and event.pressed and event.keycode in [KEY_LEFT, KEY_RIGHT]:
        go(frame + (1 if event.keycode == KEY_RIGHT else -1))
        accept_event()
