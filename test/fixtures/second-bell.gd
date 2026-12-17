extends SceneTree

var failed = false

func _initialize():
    check_run.call_deferred()

func expect(value, message):
    if not value:
        failed = true
        push_error(message)

func press(code):
    var event = InputEventKey.new()
    event.keycode = code
    event.pressed = true
    Input.parse_input_event(event)
    var up = InputEventKey.new()
    up.keycode = code
    up.pressed = false
    Input.parse_input_event(up)
    Input.flush_buffered_events()

func gesture(pad: bool, down: bool, echo := false):
    if pad:
        var button = InputEventJoypadButton.new()
        button.device = 0
        button.button_index = JOY_BUTTON_A
        button.pressed = down
        Input.parse_input_event(button)
    else:
        var key = InputEventKey.new()
        key.keycode = KEY_SPACE
        key.pressed = down
        key.echo = echo
        Input.parse_input_event(key)
    Input.flush_buffered_events()

func check_run():
    var scene = load("res://main.tscn").instantiate()
    root.add_child(scene)
    scene.set_process(false)
    await process_frame
    var head = scene.stage.find_child("Head")
    var hood = scene.stage.find_child("Oilskin")
    var rest = head.rotation.y
    var film_from = scene.film.position
    var play_from = scene.game.position
    expect(scene.last_input == -1 and scene.repeat.disabled, "A new scene must have no input")
    expect(is_equal_approx(scene.film.fov,22) and is_equal_approx(scene.game.fov,22), "Lens changed")
    expect(is_equal_approx(scene.stage.find_child("Key").light_energy, 2.8 * .38), "Wrong light conversion")
    var music = scene.get_node_or_null("Music")
    expect((music != null) == FileAccess.file_exists("res://music.wav"), "Missing or unexpected score")
    if music:
        expect(is_equal_approx(music.stream.get_length(), 3.0), "Wrong cue length")
        expect(not music.playing and not music.stream.loop_mode, "Music started early or loops")
        expect(music.stream.stereo and music.stream.mix_rate == 48000, "Score is not 48 kHz stereo")
    press(KEY_F)
    expect(scene.film.current and scene.playing, "Film control")
    expect(not music or not music.playing, "Score must wait for the film turn")
    scene._process(54.0 / 24)
    expect(not music or music.playing, "Film lost the music")
    expect(scene.sample == 54 and scene.offset == 54 and scene.windy, "Film mark")
    expect(is_equal_approx(head.rotation.y, rest), "Godot resampled the turn before frame 54")
    scene._process(14.0 / 24)
    var pose = head.rotation.y
    expect(pose - rest > .7 and hood.get_blend_shape_value(2) > .99, "Body or coat did not move")
    press(KEY_SPACE)
    scene._process(2.0)
    expect(scene.held and scene.sample == 68, "Paused film must hold")
    expect(not music or music.stream_paused, "Pause must hold the score")
    press(KEY_SPACE)
    scene._process(34.0 / 24)
    var film_to = scene.film.position
    var play_to = scene.game.position
    expect(scene.offset == 102 and scene.last_input == -1, "Film cannot record an input")
    scene.play.pressed.emit()
    scene._process(11.0)
    expect(scene.game.current and not scene.windy and scene.turn == -1, "The clock took the player's turn")
    expect(scene.sample == 54 and is_equal_approx(head.rotation.y,rest), "The player must be able to wait")
    expect(not music or not music.playing, "Score must wait for the player")
    scene.action.pressed.emit()
    expect(not music or (music.playing and not music.stream_paused), "Music did not follow the player")
    scene._process(14.0 / 24)
    expect(scene.windy and scene.last_input == 264 and scene.sample == 68, "Delayed turn")
    expect(is_equal_approx(head.rotation.y,pose), "Different performance at the same mark")
    scene._process(3.0)
    expect(not scene.playing and scene.offset == 335 and scene.sample == 125, "Allow the full tail on a late input")
    expect(not music or not music.playing, "Music must end with the shot")
    press(KEY_R)
    scene._process(10.75)
    expect(not scene.windy and scene.sample == 54, "Replay started early")
    expect(not music or not music.playing, "Replay score started early")
    scene._process(.25)
    expect(not music or music.playing, "Replay score missed the recorded input")
    expect(scene.windy and scene.turn == 264, "Replay lost the turn")
    press(KEY_P)
    press(KEY_SPACE)
    expect(scene.turn == 0 and scene.last_input == 0, "Immediate turn")
    scene._process(14.0 / 24)
    expect(scene.sample == 68 and is_equal_approx(head.rotation.y,pose), "Immediate turn must use the same take")
    scene._process(6.0)
    expect(not scene.playing and scene.offset == 143, "Retain both signals on an immediate turn")
    scene.repeat.pressed.emit()
    expect(scene.turn == 0 and scene.windy, "Frame zero is an action")
    expect(not music or music.playing, "Missing immediate turn score")
    for pad in [false, true]:
        press(KEY_T)
        scene._process(18.0 / 24)
        expect(scene.film.current and scene.turn == -1 and scene.change == -1, "Intro must start in the film camera")
        gesture(pad, true)
        expect(scene.game.current and scene.change == 18 and scene.turn == -1, "Skip must leave the player in control")
        if not pad:
            gesture(false, true, true)
        scene._process(10.0)
        expect(scene.turn == -1 and not scene.windy, "A held skip became a turn")
        expect(not music or not music.playing, "Music started while waiting")
        gesture(pad, false)
        gesture(pad, true)
        gesture(pad, false)
        expect(scene.turn == 258 and scene.windy and not scene.held, "Lost a quick fresh press")
        expect(not music or music.playing, "Waited turn lost music")
        press(KEY_R)
        expect(scene.film.current and scene.turn == 258, "Replay lost the opening or the player's turn")
        scene._process(18.0 / 24)
        expect(scene.game.current and not scene.windy, "Replay must change cameras at the skip")
        scene._process(10.0)
        expect(scene.windy and not scene.held, "Replay lost the player's decision")
        scene.combined.pressed.emit()
        scene._process(54.0 / 24)
        expect(scene.game.current and scene.change == 54 and scene.turn == -1, "The bell can give control but cannot turn")
        scene._process(8.0)
        expect(scene.turn == -1 and scene.last_input == 258 and not scene.windy, "Silence invented a new take")
        gesture(pad, true)
        gesture(pad, false)
        expect(scene.turn == 246 and scene.last_change == 54, "Post-cut action failed")
    for player in scene.tracks:
        player.stop()
    print("GAMEBRAIN_CAMERAS ",JSON.stringify([film_from.z,film_to.z,play_from.z,play_to.z]))
    scene.queue_free()
    await process_frame
    await create_timer(.18).timeout
    quit(1 if failed else 0)
