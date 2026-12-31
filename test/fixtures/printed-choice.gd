extends SceneTree

func _initialize() -> void:
    test_ink.call_deferred()

func press(key: int) -> void:
    var input := InputEventKey.new()
    input.pressed = true
    input.keycode = key
    root.push_input(input)
    input.pressed = false
    root.push_input(input)

func tap(player: Node, p: Vector2, touch: bool) -> void:
    var event
    if touch:
        event = InputEventScreenTouch.new()
    else:
        event = InputEventMouseButton.new()
        event.button_index = MOUSE_BUTTON_LEFT
    event.pressed = true
    event.position = player.film.get_global_transform_with_canvas() * p
    root.push_input(event, true)
    event.pressed = false
    root.push_input(event, true)

# Find two pixels inside one tracked patch on this actual decoded frame.
func pixel(player: Node, visible: bool) -> Vector2:
    var box: Dictionary = player.decision.ink[player.shown]
    var bytes := Marshalls.base64_to_raw(box.bits)
    var scale: Vector2 = player.film.size / Vector2(player.decision.width, player.decision.height)
    for bit in int(box.w * box.h):
        var present := (bytes[bit >> 3] & (1 << (bit & 7))) != 0
        if present == visible:
            return Vector2(box.x + bit % int(box.w) + 0.5, box.y + floori(bit / box.w) + 0.5) * scale
    return Vector2(-1,-1)

func test_ink() -> void:
    var demo = load("res://Demo.tscn").instantiate()
    root.add_child(demo)
    var player = demo.film
    await process_frame
    var route = {"seen": 0}
    player.resolved.connect(func(_reason): route.seen += 1)
    create_timer(0.28).timeout.connect(func():
        assert(paused and player.action.visible and player.current.event == "Choice")
        assert((await player.play_choice()).reason == "busy")
        press(KEY_P)
        assert(player.film.paused and not player.action.disabled)
        assert(not player.ring.visible and player.action.text == player.decision.copy.action)
        var miss := pixel(player, false)
        var hit := pixel(player, true)
        assert(miss.x >= 0 and hit.x >= 0)
        tap(player, miss, false)
        assert(player.selected == "")
        tap(player, hit, true)
        assert(paused and player.current.event == "Found" and not player.action.visible)
        assert(not player.film.paused and route.seen == 0)
        press(KEY_S)
    )
    await demo.start()
    assert(not paused and demo.path == "found" and route.seen == 1)
    assert(demo.step.has_focus() and not demo.step.disabled)
    demo.step.pressed.emit()
    assert(demo.distance == 1)
    create_timer(0.21).timeout.connect(func():
        press(KEY_S)
        assert(paused and player.current.event == "Passed" and not player.action.visible)
        press(KEY_S)
    )
    await demo.start()
    assert(demo.path == "missed" and not paused and route.seen == 2)
    demo.step.pressed.emit()
    assert(demo.visited.size() == 2)
    create_timer(0.23).timeout.connect(func():
        press(KEY_F)
        assert(player.current.event == "Found")
        press(KEY_ESCAPE)
    )
    await demo.start()
    assert(not paused and route.seen == 3 and demo.path == "missed" and demo.distance == 1)
    print("PRINT PATHS PASS")
    quit()
