extends SceneTree

func _initialize():
    check.call_deferred()

func check():
    var stage = load("res://layout.tscn").instantiate()
    root.add_child(stage)
    await process_frame
    stage.set_physics_process(false)
    var story: Dictionary = stage.story
    var ok: bool = stage.eye.is_current() and stage.words.text == story.opening
    stage.start("film")
    stage.next_beat()
    ok = ok and stage.words.text == story.line and stage.clue.text == story.clue
    stage.next_beat()
    ok = ok and stage.branch == story.film
    stage.next_beat()
    ok = ok and stage.words.text == story[story.film + "Later"]
    for key in ["left", "right"]:
        for skip in [true, false]:
            stage.start("play")
            if skip:
                stage.skip_opening()
            else:
                stage.next_beat()
                stage.next_beat()
            ok = ok and stage.walking and stage.clue.text == story.clue
            ok = ok and stage.words.text == (story.reminder if skip else story.line)
            stage.paths[key].pressed.emit()
            ok = ok and stage.consequence == story[key + "Value"]
            stage.next_beat()
            ok = ok and stage.words.text == story[key + "Later"]
    stage.queue_free()
    await process_frame
    if ok:
        print("Verified film, both actions and Skip.")
    else:
        printerr("Review the scene timing, clue and consequences.")
    quit(0 if ok else 1)
