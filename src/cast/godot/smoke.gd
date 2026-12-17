extends SceneTree

func _initialize():
    run.call_deferred()

func run():
    var game = load("res://main.tscn").instantiate()
    root.add_child(game)
    await process_frame
    var result = check(game)
    # The two simulated passes can finish before the first audio callback.
    # Let the player release both mixer handles while it is still in the tree.
    if game.loaded and game.voice.stream:
        await process_frame
        await create_timer(0.35).timeout
    game.queue_free()
    await process_frame
    if not result.is_empty():
        push_error(result)
    quit(0 if result.is_empty() else 1)

func check(game):
    if not game.loaded or game.pass_number or game.voice.playing:
        return "Expected a paused take."
    var selected = int(game.data.marks[game.mark].frame)
    if game.frame != selected or (game.voice.stream != null) != game.data.sound:
        return "Unexpected starting frame or recording."
    for copy in game.actor.copies:
        if copy.actor.find_children("*", "MeshInstance3D", true, false).is_empty():
            return "No actor meshes."
    var differences = 0
    var first_head = game.actor.copies[0].head.transform
    var moved = false
    for frame in range(1, 97):
        game.go(frame)
        var pose = game.actual
        moved = moved or first_head != game.actor.copies[0].head.transform
        for key in ["opening", "width"]:
            var source = game.data[key]
            if not source.is_empty() and pose[key] != int(source[frame - 1]):
                return "Frame %d at 24 fps, %s, got %s expected %s." % [frame, key, pose[key], source[frame - 1]]
        game.change_rate(1)
        if game.actual.opening != pose.opening or game.actual.width != pose.width:
            differences += 1
        game.change_rate(0)
    if not moved:
        return "The head never moves."
    for i in game.data.marks.size():
        game.choose(i)
        var center = game.frame
        for frame in range(maxi(center - 1, 1), mini(center + 1, 96) + 1):
            game.go(frame)
            print("Frame %d / open %d / width %d" % [frame, game.actual.opening, game.actual.width])
    game.choose(int(game.data.start))
    game.toggle()
    for playback in [1, 2]:
        if game.pass_number != playback or game.frame != 1:
            return "Playback did not restart."
        if game.voice.playing != game.data.sound:
            return "Unexpected voice state on restart."
        game.advance(ceil((selected - 1) * 1000000.0 / 24))
        if game.frame != selected:
            return "Mark moved during playback."
        game.advance(4000000)
    if game.pass_number or game.frame != selected or game.voice.playing:
        return "Playback did not return to the mark."
    print("96 frames checked at 24 fps. Changed mouth samples at 30 fps: %d. Two passes returned to frame %d." % [differences, selected])
    return ""
