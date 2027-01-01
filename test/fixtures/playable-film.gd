extends SceneTree

var app
func _initialize() -> void:
    call_deferred("run")

func tick(count: int) -> void:
    for i in count:
        app._process(1.0/24.0)

func run() -> void:
    app = load("res://Film.tscn").instantiate()
    root.add_child(app)
    app.set_process(false)
    var s = app.story
    assert(app.stage.weather.drops.emitting and app.stage.weather.ocean.get_shader_parameter("offshore"))
    assert(app.stage.company.size() == 2 and s.mode == "opening")
    await process_frame
    assert(app.sound.playing)
    assert(app.stage.company[0].player.has_animation("Dialogue"))
    assert(app.stage.company[1].player.has_animation("Dialogue"))
    var lips: Array[MeshInstance3D] = []
    for mesh in app.stage.company[0].node.find_children("*", "MeshInstance3D", true, false):
        if mesh.find_blend_shape_by_name("Smile") >= 0:
            lips.append(mesh)
    assert(lips.size() == 4)
    var reaction: Array[MeshInstance3D] = []
    for mesh in app.stage.company[1].node.find_children("*", "MeshInstance3D", true, false):
        if mesh.find_blend_shape_by_name("Smile") >= 0:
            reaction.append(mesh)
    assert(reaction.size() == 4)
    for lip in lips:
        assert(absf(lip.get_blend_shape_value(lip.find_blend_shape_by_name("Smile"))) < 0.015)
    tick(8)
    assert(s.frame == 8 and s.mode == "opening")
    assert(app.stage.company[0].player.assigned_animation == "Dialogue")
    assert(is_equal_approx(app.stage.company[0].player.current_animation_position, 8.0/24.0))
    for lip in lips:
        assert(absf(lip.get_blend_shape_value(lip.find_blend_shape_by_name("Smile")) - 0.9) < 0.015)
    # Six frames before the listener's peak, halfway into the smile.
    for lip in reaction:
        assert(absf(lip.get_blend_shape_value(lip.find_blend_shape_by_name("Smile")) - 0.4) < 0.015)
    app.perform("pause")
    tick(4)
    assert(s.frame == 8)
    app.perform("resume")
    tick(1)
    assert(s.frame == 8 and s.mode == "move")
    var mark = s.point
    app.perform("restart")
    app.controls.choices.get_node("skip").pressed.emit()
    assert(s.mode == "move" and mark == s.point)
    await process_frame
    assert(not app.sound.playing and app.sound.stream == null)
    s.tick(0.07, Vector2.RIGHT)
    assert(s.point.x > mark.x and s.motion == "walk")
    app.perform("right")
    tick(120)
    app.perform("confirm")
    assert(s.side == "right" and s.mode == "move" and s.locked("right"))
    app.perform("talk")
    tick(95)
    assert(s.cue == "greeting" and s.visit == 1 and app.sound.stream.mix_rate == 48000)
    await process_frame
    assert(app.sound.playing)
    app.perform("ask")
    assert(s.cue == "fallback")
    app.perform("choose")
    app.perform("undo")
    assert(s.cue == "greeting" and s.visit == 1)
    app.perform("choose")
    tick(1)
    assert(s.visit == 2 and s.locked("right") and s.cue == "choice")
    assert(app.stage.company[1].Mouth.scale.y > 0.02)
    app.perform("leave")
    assert(not app.sound.playing)
    app.perform("talk")
    tick(8)
    assert(s.visit == 3 and not s.locked("right"))
    app.perform("leave")
    app.perform("right")
    tick(138)
    app.perform("confirm")
    assert(s.mode == "react")
    tick(110)
    assert(s.mode == "done" and s.frame == 27 and s.next_scene() == 1)
    app.perform("next")
    assert(s.chapter == 1 and s.settings.question == "You came back.")
    assert(s.settings.left.reply == "The letter arrives." and s.history.size() == 1)
    assert(app.stage.company[0].player.has_animation("Take2"))
    assert(app.stage.foreground.visible)
    var shape: Polygon2D = app.stage.foreground.get_child(0)
    assert(shape.polygon.size() == 6 and shape.texture == app.stage.plate.texture)
    assert(shape.uv[0].is_equal_approx(Vector2(2.08, 7.84)))
    assert(app.stage.foreground.offset == app.stage.plate.position)
    app.perform("skip")
    assert(not app.stage.foreground.visible)
    app.perform("left")
    tick(140)
    app.perform("confirm")
    tick(100)
    assert(s.mode == "done" and s.next_scene() == -1)
    # The left path ends in control, with no closing shot.
    assert(s.interactive and not app.stage.foreground.visible)
    app.perform("back")
    assert(s.chapter == 0 and s.visit == 0 and s.history.is_empty())
    app.perform("left")
    tick(144)
    app.perform("confirm")
    tick(120)
    assert(s.mode == "done" and s.next_scene() == 1)
    app.perform("next")
    assert(s.settings.question == "Keep going?" and s.settings.left.reply != "The letter arrives.")
    tick(44)
    assert(s.interactive and not app.stage.foreground.visible)
    app.perform("right")
    tick(140)
    app.perform("confirm")
    tick(110)
    assert(s.mode == "done" and not s.interactive and app.stage.foreground.visible)
    app.perform("reset")
    assert(s.chapter == 0 and s.history.is_empty() and s.mode == "opening")
    app.queue_free()
    await create_timer(0.22).timeout
    print("Both paths played")
    quit()
