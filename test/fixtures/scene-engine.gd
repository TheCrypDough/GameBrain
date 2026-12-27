extends SceneTree

var failures: Array[String] = []

func _initialize():
    check.call_deferred()

func expect(value: bool, detail: String):
    if not value:
        failures.append(detail)

func check():
    var instance = load("res://layout.tscn").instantiate()
    root.add_child(instance)
    await process_frame
    instance.set_physics_process(false)
    var p = instance.story
    var hand = int(p.handoff)
    var end = int(p.handoff + p.reaction + p.payoff)
    expect(instance.get_node("Collision").get_child_count() > 10, "collision")
    expect(instance.get_node("Set").find_children("*", "MeshInstance3D", true, false).size() > 10, "editable set")
    expect(instance.eye.is_current(), "active story camera")
    expect(instance.words.text == p.opening and instance.frame == 0 and instance.paused, "opening")
    instance.start("film")
    instance.next_beat()
    expect(instance.frame == p.reveal and instance.words.text == p.line and instance.clue.text == p.clue, "reveal")
    instance.next_beat()
    expect(instance.branch == p.film and not instance.walking, "film route")
    instance.next_beat()
    expect(instance.words.text == p[p.film + "Later"], "film payoff")
    instance.next_beat()
    expect(instance.frame == end and instance.paused, "film end")
    instance.start("film")
    for i in range(end):
        instance.go_to(i)
        var camera = instance.data.film.frames[i]
        expect(instance.eye.position.distance_to(instance.vec(camera.eye)) < 0.001, "eye %d" % i)
        expect((-instance.eye.global_basis.z).distance_to(instance.vec(camera.forward)) < 0.001, "look %d" % i)
        expect(absf(instance.eye.fov - camera.horizontalFov) < 0.001, "lens %d" % i)
    for key in ["left", "right"]:
        for skip in [true, false]:
            instance.start("play")
            instance.choose_path(key)
            expect(instance.branch.is_empty(), "early choice")
            if skip:
                instance.skip_opening()
            else:
                instance._physics_process(60.0)
            expect(instance.walking and instance.paused and instance.frame == hand, "decision")
            expect(instance.words.text == (p.reminder if skip else p.line), "recovery")
            expect(instance.clue.text == p.clue and instance.choices.visible, "choice clue")
            var origin = instance.eye.position
            expect(instance.near_action() == "", "marks apart")
            for step in range(5):
                await physics_frame
                instance.move_walker(Vector2(0, 1))
            expect(instance.eye.position.distance_to(origin) > 0.05, "walk")
            instance.return_to_mark()
            expect(instance.eye.position.is_equal_approx(origin), "reset")
            if skip:
                instance.paths[key].pressed.emit()
            else:
                instance.eye.position = instance.route_camera(key)
                var enter = InputEventKey.new()
                enter.keycode = KEY_ENTER
                enter.pressed = true
                instance._unhandled_input(enter)
            expect(instance.branch == key and not instance.walking, "choice %s" % key)
            expect(instance.words.text == p[key + "Reply"] and instance.clue.text == p.echo, "reaction")
            instance.next_beat()
            expect(instance.frame == hand + p.reaction, "timing")
            expect(instance.words.text == p[key + "Later"] and instance.consequence == p[key + "Value"], "outcome")
            expect(instance.eye.position.distance_to(instance.route_camera(key)) < 0.001, "arrival")
            if instance.cut.control.has("boats"):
                var ships = instance.coast.pairs
                var other = "right" if key == "left" else "left"
                expect(ships[key].ship.visible and ships[key].base.visible, "returned vessel")
                expect(not ships[other].ship.visible and not ships[other].base.visible, "lost vessel")
            else:
                expect(instance.coast == null, "custom set")
    instance.restart()
    expect(instance.frame == 0 and instance.branch.is_empty() and instance.consequence.is_empty(), "fresh start")
    root.size = Vector2i(390, 844)
    instance.arrange()
    instance.start("play")
    instance.skip_opening()
    await process_frame
    await process_frame
    expect(instance.compact and instance.bar.get_child(0).text == "Film", "portrait mode")
    for i in range(5):
        expect(instance.pad.get_child(i).text == ["Left", "Ahead", "Back", "Right", "Reset"][i], "portrait movement without missing glyphs")
    for row in [instance.bar, instance.choices, instance.pad]:
        for button in row.get_children():
            if button is Button and button.visible:
                expect(button.size.y >= 44 and button.get_global_rect().end.x <= 390, "portrait button fits")
    print("SCENE OK " + p.film if failures.is_empty() else "SCENE FAIL " + str(failures.slice(0, 10)))
    instance.queue_free()
    await process_frame
    quit(0 if failures.is_empty() else 1)
