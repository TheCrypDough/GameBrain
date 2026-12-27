extends SceneTree

var results: Array = []
var saves: Array = []

func _initialize():
    check.call_deferred()

func decide(room, side: String, skip: bool) -> bool:
    if skip:
        room.skip_opening()
    else:
        room.next_beat()
        room.next_beat()
    var ok: bool = room.walking and room.clue.text == room.story.clue
    ok = ok and room.words.text == (room.story.reminder if skip else room.story.line)
    if not room.previous.is_empty():
        ok = ok and room.context.visible and room.context.text.contains(room.previous.later if skip else room.previous.value)
    room.paths[side].pressed.emit()
    ok = ok and room.consequence == room.story[side + "Value"] and not room.walking
    room.next_beat()
    ok = ok and room.words.text == room.story[side + "Later"]
    room.next_beat()
    return ok and room.paused and room.frame == room.duration()

func exercise(stage) -> bool:
    stage.outcome.connect(func(step): results.append(step))
    stage.completed.connect(func(play): saves.append(play))
    var ok: bool = stage.room.eye.is_current() and stage.room.words.text == stage.room.story.opening
    stage.begin("film")
    var first: String = stage.room.story.film
    stage.room.go_to(stage.room.duration())
    await process_frame
    if stage.routes.next[first] != null:
        ok = ok and stage.slot == stage.routes.next[first] and not stage.room.paused
        stage.room.go_to(stage.room.duration())
    ok = ok and stage.history[0].branch == first and saves.is_empty() and stage.room.endings.visible
    for side in ["left", "right"]:
        var dest = stage.routes.next[side]
        for last in (["left", "right"] if dest != null else [""]):
            for skip in [false, true]:
                results.clear()
                saves.clear()
                stage.begin("play")
                ok = decide(stage.room, side, skip) and ok
                await process_frame
                if dest != null:
                    ok = ok and stage.slot == dest and stage.room.paused and stage.room.eye.is_current()
                    ok = ok and saves.is_empty() and stage.room.context.text.contains(results[0].value)
                    ok = decide(stage.room, last, skip) and ok
                ok = ok and results.size() == (2 if dest != null else 1) and saves.size() == 1
                ok = ok and results == saves[0] and results[0].destination == dest
                ok = ok and stage.room.endings.visible and stage.room.replay.visible
                stage.room.replay.pressed.emit()
                await process_frame
                for step in saves[0]:
                    ok = ok and stage.room.mode == "film" and stage.room.story.film == step.branch and stage.slot == step.index
                    stage.room.go_to(stage.room.duration())
                    await process_frame
                ok = ok and saves.size() == 1 and stage.last_play == saves[0]
    return ok

func check():
    var stage = load("res://layout.tscn").instantiate()
    root.add_child(stage)
    await process_frame
    var ok: bool = false
    if is_instance_valid(stage.room):
        ok = await exercise(stage)
    stage.queue_free()
    await process_frame
    if ok:
        print("Verified the linked film, all plays, Skip and replay.")
    else:
        printerr("Review the story destinations, cuts and consequences.")
    quit(0 if ok else 1)
