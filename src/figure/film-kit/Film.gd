extends MarginContainer

const Journey = preload("res://Journey.gd")
const Controls = preload("res://Controls.gd")
var controls = Controls.new()
var story
var stage
var paused := false
var muted := false
var sound := AudioStreamPlayer.new()
var version := -1
var track := ""
var sound_version := 0
var chapter := -1

func _ready() -> void:
    for side in ["margin_top", "margin_bottom", "margin_left", "margin_right"]:
        add_theme_constant_override(side, 16)
    add_child(controls)
    add_child(sound)
    controls.action.connect(perform)
    story = Journey.new(preload("res://film.json").data)
    refresh()

func stop_sound() -> void:
    sound_version += 1
    sound.stream_paused = false
    sound.stop()
    sound.stream = null

# A skip, replay or scene change can supersede a cue on the same tick.
# Only send the final selection to the audio mixer.
func play_sound(selected: int, offset: float) -> void:
    if selected == sound_version and is_inside_tree() and not is_queued_for_deletion():
        sound.play(offset)
        sound.stream_paused = paused

func refresh() -> void:
    if chapter != story.chapter:
        if stage:
            stop_sound()
            stage.free()
        chapter = story.chapter
        stage = load("res://Stage%02d.tscn" % [chapter + 1]).instantiate()
        controls.view.add_child(stage)
        stage.setup(story)
        track = ""
    version = story.change
    if stage.weather and stage.weather.drops:
        stage.weather.drops.speed_scale = 0.0 if paused or story.mode == "done" else 1.0
    controls.show_state(story, paused, muted)
    stage.draw_frame(story)
    var key := ""
    var offset := 0.0
    if story.mode in ["opening", "ending"]:
        key = "audio"
        offset = story.clock / story.film.fps
    elif story.mode == "talk":
        key = "say-" + story.cue
        offset = story.cue_time
    if key != track:
        stop_sound()
        track = key
        if story.scene.files.has(key):
            sound.stream = load("res://" + story.scene.files[key])
            play_sound.call_deferred(sound_version, offset)
    sound.stream_paused = paused
    sound.volume_db = -80 if muted else 0

func perform(id: String) -> void:
    match id:
        "pause": paused = true
        "resume": paused = false
        "sound": muted = not muted
        "restart", "back", "reset":
            paused = false
            track = ""
            if id == "restart":
                story.open(story.chapter)
            elif id == "back":
                story.previous()
            else:
                story.reset()
        _:
            if paused:
                return
            match id:
                "next": story.advance()
                "skip": story.take_control(true)
                "retry": story.take_control()
                "left", "right", "talk": story.go(id)
                "confirm": story.confirm()
                "choose", "undo", "ask", "leave": story.say(id)
                "repeat":
                    story.cue_time = 0
                    track = ""
    refresh()

func _process(dt: float) -> void:
    if paused or story.mode == "done":
        return
    var dx := int(Input.is_physical_key_pressed(KEY_D)) - int(Input.is_physical_key_pressed(KEY_A))
    var dz := int(Input.is_physical_key_pressed(KEY_S)) - int(Input.is_physical_key_pressed(KEY_W))
    story.tick(dt, Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down") + Vector2(dx, dz))
    if story.change != version:
        refresh()
    else:
        stage.draw_frame(story)

func _unhandled_key_input(event: InputEvent) -> void:
    if not event is InputEventKey or not event.pressed or event.echo:
        return
    match event.keycode:
        KEY_ESCAPE:
            if story.mode != "done":
                perform("resume" if paused else "pause")
        KEY_R: perform("restart")
        KEY_M: perform("sound")
        KEY_T:
            if story.mode == "move":
                perform("talk")
        KEY_SPACE, KEY_ENTER:
            if story.mode == "move":
                perform("resume" if paused else "confirm")
            elif controls.primary != "":
                perform(controls.primary)
        KEY_1, KEY_2:
            if story.mode == "move":
                perform("left" if event.keycode == KEY_1 else "right")

func _exit_tree() -> void:
    stop_sound()

func _notification(what: int) -> void:
    if what == NOTIFICATION_APPLICATION_FOCUS_OUT and is_node_ready() and story and story.mode != "done":
        perform("pause")
