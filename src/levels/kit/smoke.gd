extends SceneTree

# Run on the worker copy after import. A packaged boot starts the main
# scene normally and checks the same saved setup in Ready.gd.
const Startup = preload("res://Ready.gd")

func _initialize():
    _check.call_deferred()

func _check():
    var packed = load(ProjectSettings.get_setting("application/run/main_scene"))
    if not packed is PackedScene:
        push_error("Select a game as the main scene.")
        quit(1)
        return
    var game = packed.instantiate()
    root.add_child(game)
    await process_frame
    var valid = Startup.is_playable(game)
    if valid and game.get("play") != null:
        # Exercise a real move and recovery on a copy. Do not fire a film.
        var play = game.play
        var original = play.state.duplicate(true)
        valid = play.apply(play.state.moves.keys()[0]) and play.can_undo() and play.apply("undo") and original == play.state
    game.queue_free()
    await process_frame
    if not valid:
        push_error("The saved game failed its startup check.")
        quit(1)
        return
    print("Starter game source opened: " + Startup.GAME)
    quit()
