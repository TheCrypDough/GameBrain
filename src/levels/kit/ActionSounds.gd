extends CanvasLayer

# The event list is a property of this saved game. Load one stereo clip
# per distinct public file, even when several outcomes use the same mix.
var enabled := false
var captions := true
var entries := {}
var clips := {}
var active := {}
var channel_order: Array[String] = []
var notice := Label.new()
var timeout := Timer.new()
var cinema
var tips := {}
var hints_on := true
var hint: Label
var hint_timer: Timer
var before := {}
var kind: String
var ready_to_play := false
var listening := true
var effect_frame := -1
var effect_text := ""

func _ready() -> void:
    layer = 40
    notice.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
    notice.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
    notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    notice.mouse_filter = Control.MOUSE_FILTER_IGNORE
    notice.add_theme_font_size_override("font_size",20)
    var style := StyleBoxFlat.new()
    style.bg_color = Color("101914ed")
    style.set_corner_radius_all(7)
    style.set_content_margin_all(8)
    notice.add_theme_stylebox_override("normal",style)
    add_child(notice)
    notice.set_anchors_preset(Control.PRESET_TOP_WIDE)
    notice.anchor_left = 0.14
    notice.anchor_right = 0.86
    notice.offset_top = 55
    notice.offset_bottom = 98
    timeout.one_shot = true
    add_child(timeout)
    timeout.timeout.connect(notice.hide)
    notice.resized.connect(position_tip)
    notice.visibility_changed.connect(position_tip)
    var host = get_parent()
    var profile: Dictionary = host.data if kind in ["scroll","stealth"] else host.profile
    notice.hide()
    if profile.has("films"):
        cinema = load("res://Cutscenes.gd").new(profile.films)
        cinema.recapture = func() -> bool: return kind == "shooter" and not host.rules.won
        add_child(cinema)
    for row in profile.get("playHints", []):
        tips[row.event] = row
    if not tips.is_empty():
        hint = Label.new()
        hint_timer = Timer.new()
        hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
        hint.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
        hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        hint.mouse_filter = Control.MOUSE_FILTER_IGNORE
        hint.add_theme_font_size_override("font_size",20)
        hint.add_theme_stylebox_override("normal",style)
        add_child(hint)
        hint.set_anchors_preset(Control.PRESET_TOP_WIDE)
        hint.anchor_left = 0.10
        hint.anchor_right = 0.90
        hint.offset_top = 55
        hint.offset_bottom = 98
        hint_timer.one_shot = true
        add_child(hint_timer)
        hint_timer.timeout.connect(hint.hide)
        hint.hide()
        show_tip("H  Hints on", 3.5)
    for row in profile.get("sounds", []):
        var name_only := str(row.file)
        if name_only not in clips:
            clips[name_only] = clip(name_only)
        entries[row.event] = row
    if entries.is_empty():
        return
    ready_to_play = not clips.values().has(null)
    announce("J  Action sounds off     K  Captions on" if ready_to_play else "Sound file unavailable · Captions on",3.5)

func clip(file: String) -> AudioStream:
    var allowed := 17 if kind == "quest" else 8
    var index := file.trim_prefix("cue-").trim_suffix(".wav").to_int()
    if index < 1 or index > allowed or file != "cue-%d.wav" % index:
        return null
    var path := "res://" + file
    if ResourceLoader.exists(path):
        return load(path) as AudioStream
    # A first headless run may precede the editor audio import.
    if not FileAccess.file_exists(path):
        return null
    var bytes := FileAccess.get_file_as_bytes(path)
    if bytes.size() < 48 or bytes.size() > 5760044 or (bytes.size() - 44) % 4 != 0:
        return null
    if bytes.decode_u16(20) != 1 or bytes.decode_u16(22) != 2 or bytes.decode_u32(24) != 48000 or bytes.decode_u16(34) != 16:
        return null
    var sound := AudioStreamWAV.new()
    sound.mix_rate = 48000
    sound.stereo = true
    sound.format = AudioStreamWAV.FORMAT_16_BITS
    sound.data = bytes.slice(44)
    return sound

func show_tip(words: String, seconds: float) -> void:
    hint.text = words
    hint.show()
    hint_timer.start(seconds)
    position_tip()

func position_tip() -> void:
    if not tips.is_empty():
        hint.offset_top = notice.offset_top + notice.size.y + 6 if notice.visible else 55
        hint.offset_bottom = hint.offset_top + 43

func announce(words: String, seconds: float) -> void:
    notice.text = words
    notice.show()
    timeout.start(seconds)

func _input(event: InputEvent) -> void:
    if not (event is InputEventKey and event.pressed and not event.echo):
        return
    if event.keycode == KEY_H and not tips.is_empty():
        hints_on = not hints_on
        get_viewport().set_input_as_handled()
        show_tip("H  Hints on" if hints_on else "H  Hints off", 1.7)
        return
    if entries.is_empty():
        return
    match event.keycode:
        KEY_J:
            enabled = not enabled and ready_to_play
            if not enabled:
                stop_audio()
        KEY_K:
            captions = not captions
        _:
            return
    get_viewport().set_input_as_handled()
    announce("J  Action sounds %s     K  Captions %s" % ["on" if enabled else "off","on" if captions else "off"],1.7)

func silence() -> void:
    if cinema:
        cinema.clear_cue()
    if not tips.is_empty():
        hint.hide()
        hint_timer.stop()
    stop_audio()

func stop_audio() -> void:
    for channel in active.values():
        channel.stop()
    notice.hide()
    channel_order.clear()

func _notification(what: int) -> void:
    if what == NOTIFICATION_APPLICATION_FOCUS_OUT:
        listening = false
        if is_node_ready():
            silence()
    if what == NOTIFICATION_APPLICATION_FOCUS_IN:
        listening = true

func stop_line() -> void:
    for id: String in active:
        if id.begins_with("say-") and active[id].playing:
            active[id].stop()
            channel_order.erase(id)
            notice.hide()

func fire(events: Array) -> void:
    if listening and hints_on and not tips.is_empty():
        for i in range(events.size() - 1, -1, -1):
            if tips.has(events[i]):
                var tip: Dictionary = tips[events[i]]
                show_tip(str(tip.text), float(tip.ms)/1000.0)
                break
    var lines := PackedStringArray()
    var duration := 1.7
    for id in events:
        if not entries.has(id):
            continue
        var row: Dictionary = entries[id]
        lines.append(row.caption)
        var sound: AudioStream = clips[row.file]
        if sound:
            duration = maxf(duration,sound.get_length())
        if not enabled or not listening or not sound:
            continue
        if not active.has(id):
            var voice := AudioStreamPlayer.new()
            voice.stream = sound
            voice.volume_db = -6
            add_child(voice)
            active[id] = voice
        channel_order.erase(id)
        if channel_order.size() >= 4:
            active[channel_order.pop_front()].stop()
        channel_order.append(id)
        active[id].play()
    if captions and not lines.is_empty():
        if str(events[0]).begins_with("say-"):
            if effect_frame == Engine.get_process_frames():
                lines.insert(0,effect_text)
        else:
            effect_frame = Engine.get_process_frames()
            effect_text = " · ".join(lines)
        announce(" · ".join(lines),duration)

# Compare one accepted simulation step. Editing, importing, rewinding and
# seeking do not call these hooks.
func watch(r) -> void:
    match kind:
        "scroll":
            before = {"grounded":r.grounded,"picked":r.stars.size(),"flag":r.checkpoint,"retries":r.retries}
        "stealth":
            before = {"picked":r.keys.size(),"alerts":r.alerts,"flag":r.checkpoint,"retries":r.retries}
        "shooter":
            before = {"shots":r.shots,"lit":r.lit.size()}
        "life":
            before = {"made":r.made,"met":r.met,"missed":r.missed}
        "voxel":
            before = {"target":r.target}

func finish(r) -> void:
    var events := []
    match kind:
        "scroll":
            if r.jump_tick == r.tick:
                events.append("jump")
            if not before.grounded and r.grounded and r.retries == before.retries:
                events.append("land")
            if r.stars.size() > before.picked:
                events.append("collect")
        "stealth":
            if r.keys.size() > before.picked:
                events.append("pickup")
            if r.alerts > before.alerts:
                events.append("spotted")
        "shooter":
            if r.shots > before.shots:
                events.append("fire")
            if r.lit.size() > before.lit:
                events.append("beacon")
                if r.lit.size() == r.data.beacons.size():
                    events.append("ready")
        "life":
            if r.cursor == 1:
                events.append("morning")
            if before.made == 0 and r.made > 0:
                events.append("made")
            if r.met > before.met:
                events.append("met")
            if r.missed > before.missed:
                events.append("missed")
            if r.hour == r.LAST:
                events.append("evening")
        "voxel":
            if r.target > before.target and not r.won:
                events.append("light-" + str(before.target))
    if kind in ["scroll","stealth"]:
        if before.flag != r.checkpoint:
            events.append("checkpoint")
        if r.retries > before.retries:
            events.append("caught" if kind == "stealth" else "retry")
    if kind != "life" and r.won:
        events.append("won")
    if not events.is_empty():
        fire(events)
        if cinema:
            cinema.screen(moments(r,events))

# Film introductions and repeatable sounds have different boundaries.
# Preserve the browser order when more than one event lands together.
func moments(r, events: Array) -> Array:
    if kind in ["life","voxel"]:
        return events
    var cuts := []
    match kind:
        "scroll":
            if before.picked == 0 and not r.stars.is_empty():
                cuts.append("star")
        "stealth":
            if before.picked == 0 and not r.keys.is_empty():
                cuts.append("key")
            if before.alerts == 0 and r.alerts > 0:
                cuts.append("alert")
        "shooter":
            if before.shots == 0 and r.shots > 0:
                cuts.append("pulse")
            if before.lit == 0 and not r.lit.is_empty():
                cuts.append("light")
    for event in ["checkpoint","retry","caught","ready","won"]:
        if event in events:
            cuts.append(event)
    return cuts
