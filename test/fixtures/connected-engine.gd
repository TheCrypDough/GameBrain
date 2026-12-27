extends SceneTree

var writes := 0

func _initialize():
    check.call_deferred()

func check():
    var stage = load("res://layout.tscn").instantiate()
    root.add_child(stage)
    await process_frame
    stage.completed.connect(func(play):
        writes += 1
        play[0].value = "outside"
    )
    stage.outcome.connect(func(choice): choice.destination = 0)
    var ok: bool = stage.valid_routes()
    var dest = stage.routes.next.right
    for bad in [0, 1.5, -1, 3, "res://other.tscn"]:
        stage.routes.next.right = bad
        if stage.valid_routes():
            ok = false
    stage.routes.next.right = dest
    stage.begin("play")
    stage.room.skip_opening()
    stage.room.choose_path("right")
    stage.room.go_to(stage.room.duration())
    await process_frame
    ok = ok and stage.slot == dest and stage.room.eye.is_current() and stage.room.get_node("Collision").get_child_count() > 0
    ok = ok and stage.room.context.text.contains(stage.history[0].value) and stage.room.previous.skipped
    stage.room.skip_opening()
    ok = ok and stage.room.context.text == stage.history[0].later and not stage.room.replay.visible
    ok = ok and stage.room.again.visible and stage.room.again.text == "Change first choice"
    stage.room.again.pressed.emit()
    await process_frame
    ok = ok and writes == 0 and stage.history.is_empty() and stage.last_play.is_empty() and stage.room.walking
    stage.room.choose_path("right")
    stage.room.go_to(stage.room.duration())
    await process_frame
    stage.room.skip_opening()
    stage.room.choose_path("left")
    stage.room.go_to(stage.room.duration())
    await process_frame
    ok = ok and writes == 1 and stage.last_play.size() == 2 and stage.last_play[0].value != "outside"
    ok = ok and not stage.last_play[0].skipped and stage.last_play[1].skipped and stage.last_play[1].branch == "left"
    var saved: Array = stage.last_play.duplicate(true)
    stage.room.again.pressed.emit()
    await process_frame
    stage.room.choose_path("right")
    stage.room.go_to(stage.room.duration())
    await process_frame
    stage.room.restart()
    await process_frame
    ok = ok and stage.history.is_empty() and stage.last_play == saved and writes == 1
    ok = ok and stage.room.mode == "ready" and stage.room.eye.is_current() and stage.slot == 0
    root.size = Vector2i(390, 590)
    stage.begin("play")
    stage.room.skip_opening()
    stage.room.choose_path("right")
    stage.room.go_to(stage.room.duration())
    await process_frame
    stage.room.previous.later = "When the night ferry returns, the names are missing. ".repeat(4)
    stage.room.story.reminder = "The papers are in the master's coat. ".repeat(4)
    stage.room.story.clue = "A torn page falls to the floor. ".repeat(4)
    stage.room.story.left = "Leave the papers on the windowsill beside the old radio."
    stage.room.story.right = "Keep the papers and carry them over the hill to the station."
    stage.room.arrange()
    stage.room.skip_opening()
    for i in range(6):
        await process_frame
    var reader: ScrollContainer = stage.room.reader
    ok = ok and reader.get_global_rect().position.y > stage.room.bar.get_global_rect().end.y
    ok = ok and reader.get_v_scroll_bar().visible and not reader.get_h_scroll_bar().visible
    reader.scroll_vertical = 5000
    await process_frame
    ok = ok and stage.room.again.get_global_rect().end.y <= reader.get_global_rect().end.y + 1
    stage.queue_free()
    await process_frame
    if ok:
        print("ROUTES OK")
    quit(0 if ok else 1)
