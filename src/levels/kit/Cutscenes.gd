extends CanvasLayer

# This layer alone keeps processing during a screening. The game has already
# committed the action. Resume it once, after the last bound moment.
signal returned(skipped: bool)
signal resolved(outcome: String)

var media_folder: String
var recapture: Callable

var bindings := {}
var queue: Array[Dictionary] = []
var current: Dictionary
var playing := false
var muted := false
var show_text := true
var captured := false
var focus: Control
var backdrop := ColorRect.new()
var picture := AspectRatioContainer.new()
var film := VideoStreamPlayer.new()
var subtitles := Label.new()
var controls := HBoxContainer.new()
var pause_button: Button
var cc_button: Button
var mute_button: Button
var marker := Label.new()
var effect := AudioStreamPlayer.new()
var timeout := Timer.new()
var last_time := 0.0
var idle := 0.0

func _init(rows: Array, folder: String = "res://") -> void:
    media_folder = folder
    for row in rows:
        if not row is Dictionary or not row.get("file") is String or not row.get("event") is String:
            continue
        var file := str(row.file)
        var n := file.trim_prefix("clip-").trim_suffix(".ogv").to_int()
        if n >= 1 and n <= 12 and file == "clip-%d.ogv" % n:
            bindings[row.event] = row

func _ready() -> void:
    process_mode = Node.PROCESS_MODE_ALWAYS
    layer = 90
    backdrop.color = Color.BLACK
    backdrop.hide()
    backdrop.mouse_filter = Control.MOUSE_FILTER_STOP
    add_child(backdrop)
    backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    backdrop.add_child(picture)
    picture.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    film.expand = true
    film.finished.connect(done.bind(false))
    picture.add_child(film)
    backdrop.add_child(controls)
    controls.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
    controls.offset_top = 14
    controls.offset_right = -18
    controls.alignment = BoxContainer.ALIGNMENT_END
    controls.add_theme_constant_override("separation",9)
    pause_button = button("Pause",pause_movie)
    mute_button = button("Mute",mute)
    cc_button = button("Captions on",captions)
    button("Skip",done.bind(true))
    backdrop.add_child(subtitles)
    add_child(marker)
    for line in [subtitles,marker]:
        line.mouse_filter = Control.MOUSE_FILTER_IGNORE
        line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        line.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
        line.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
        line.add_theme_font_size_override("font_size",24 if line == subtitles else 19)
        var style := StyleBoxFlat.new()
        style.bg_color = Color("0d161df2")
        style.set_corner_radius_all(7)
        style.set_content_margin_all(10)
        line.add_theme_stylebox_override("normal",style)
        line.hide()
    subtitles.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
    subtitles.anchor_left = 0.1
    subtitles.anchor_right = 0.9
    subtitles.offset_left = 0
    subtitles.offset_right = 0
    subtitles.grow_vertical = Control.GROW_DIRECTION_BEGIN
    subtitles.offset_top = -80
    subtitles.offset_bottom = -30
    add_child(effect)
    timeout.one_shot = true
    timeout.timeout.connect(clear_cue)
    add_child(timeout)
    set_process(false)

func button(words: String, action: Callable) -> Button:
    var b := Button.new()
    b.text = words
    b.custom_minimum_size = Vector2(106,46)
    b.add_theme_font_size_override("font_size",18)
    var style := StyleBoxFlat.new()
    style.bg_color = Color("0d161def")
    style.set_corner_radius_all(7)
    style.set_content_margin_all(10)
    b.add_theme_stylebox_override("normal",style)
    b.add_theme_color_override("font_color",Color.WHITE)
    b.pressed.connect(action)
    controls.add_child(b)
    return b

func screen(events: Array) -> bool:
    if playing or get_tree().paused:
        return false
    for event in events:
        if bindings.has(event):
            var row: Dictionary = bindings[event]
            if ResourceLoader.exists(media_folder.path_join(row.file)):
                queue.append(row)
    if queue.is_empty():
        return false
    clear_cue()
    focus = get_viewport().gui_get_focus_owner()
    captured = Input.mouse_mode == Input.MOUSE_MODE_CAPTURED
    if captured:
        Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
    playing = true
    get_tree().paused = true
    backdrop.show()
    set_process(true)
    next_clip()
    return true

func next_clip() -> void:
    current = queue.pop_front()
    film.stream = load(media_folder.path_join(current.file)) as VideoStream
    film.paused = false
    last_time = -1.0
    idle = 0.0
    pause_button.text = "Pause"
    cc_button.visible = current.has("captions")
    subtitles.hide()
    pause_button.grab_focus()
    if film.stream:
        film.play()
        fit_picture()
    else:
        done.call_deferred(true,false)

func fit_picture() -> void:
    var texture := film.get_video_texture()
    if texture and texture.get_height() > 0:
        picture.ratio = float(texture.get_width()) / float(texture.get_height())

func _process(delta: float) -> void:
    if not playing or film.paused:
        return
    var pos := film.stream_position
    idle = idle + delta if is_equal_approx(pos,last_time) else 0.0
    last_time = pos
    # A damaged or manually replaced clip must not trap a player.
    if idle > 6.0:
        done(true,false)
        return
    fit_picture()
    if not show_text:
        return
    var lines := PackedStringArray()
    for cue in current.get("captions",[]):
        if cue[0] <= pos*1000 and pos*1000 < cue[1]:
            lines.append(cue[2])
    subtitles.text = "\n".join(lines)
    subtitles.visible = not lines.is_empty()

func pause_movie() -> void:
    film.paused = not film.paused
    pause_button.text = "Resume" if film.paused else "Pause"

func captions() -> void:
    show_text = not show_text
    cc_button.text = "Captions on" if show_text else "Captions off"
    if not show_text:
        subtitles.hide()

func mute() -> void:
    muted = not muted
    film.volume_db = -80.0 if muted else 0.0
    mute_button.text = "Unmute" if muted else "Mute"

func _input(event: InputEvent) -> void:
    if not playing:
        return
    if event is InputEventKey and event.pressed and not event.echo:
        if event.keycode not in [KEY_ESCAPE, KEY_P, KEY_M, KEY_C]:
            return
        get_viewport().set_input_as_handled()
        match event.keycode:
            KEY_ESCAPE: done(true)
            KEY_P: pause_movie()
            KEY_M: mute()
            KEY_C:
                if cc_button.visible:
                    captions()
    elif event is InputEventJoypadButton and event.pressed and event.button_index == JOY_BUTTON_B:
        get_viewport().set_input_as_handled()
        done(true)

func _notification(what: int) -> void:
    if what == NOTIFICATION_APPLICATION_FOCUS_OUT and is_node_ready():
        captured = false
        clear_cue()
        if playing and not film.paused:
            pause_movie()

func done(skipped: bool, valid := true) -> void:
    if not playing:
        return
    film.stop()
    film.stream = null
    if not queue.is_empty():
        next_clip()
        return
    playing = false
    set_process(false)
    backdrop.hide()
    get_tree().paused = false
    if captured and (not recapture.is_valid() or recapture.call()):
        Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
    if is_instance_valid(focus) and focus.is_visible_in_tree():
        focus.grab_focus()
    if valid and current.has("returnCue"):
        show_cue(current.returnCue)
    returned.emit(skipped)
    resolved.emit(("skipped" if skipped else "ended") if valid else "error")

func _exit_tree() -> void:
    if playing:
        playing = false
        queue.clear()
        film.stop()
        if captured and (not recapture.is_valid() or recapture.call()):
            Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
        get_tree().paused = false
        resolved.emit("error")

func clear_cue() -> void:
    effect.stop()
    marker.hide()
    timeout.stop()

func show_cue(cue: Dictionary) -> void:
    var parts := str(cue.get("anchor","bottom-center")).split("-")
    var x := float(["left","center","right"].find(parts[1])) * 0.27 + 0.04
    var y := float(["top","middle","bottom"].find(parts[0])) * 0.32 + 0.07
    marker.anchor_left = x
    marker.anchor_right = x + 0.38
    marker.anchor_top = y
    marker.anchor_bottom = y + 0.10
    marker.text = ("◆  " if cue.kind == "landmark" else "") + str(cue.label)
    marker.show()
    timeout.start(5.2)
    if muted or cue.kind != "sound" or not str(cue.file).is_valid_filename():
        return
    var path := media_folder.path_join(str(cue.file))
    if ResourceLoader.exists(path):
        effect.stream = load(path) as AudioStream
        if effect.stream:
            effect.play()
