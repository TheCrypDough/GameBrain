extends SceneTree

var app
func _initialize() -> void:
    call_deferred("run")

func tick(count: int) -> void:
    for i in count:
        app._process(1.0 / 24.0)

func run() -> void:
    app = load("res://Film.tscn").instantiate()
    root.add_child(app)
    app.set_process(false)
    var s = app.story
    var beats = s.scene.cues
    var line = app.controls.prompt
    for side in ["left", "right"]:
        if side == "left":
            assert(line.text.contains(beats.opening))
            tick(8)
            assert(s.mode == "opening" and line.text.contains(beats.clue))
            tick(16)
            assert(line.text.contains(beats.line))
            assert(not line.text.contains(beats.reminder))
        else:
            app.perform("restart")
            app.perform("skip")
            assert(line.text.contains(beats.reminder))
        assert(s.mode == "move" and s.frame == 23 and line.text.contains(beats.clue))
        app.perform(side)
        tick(115)
        assert(s.side == side)
        app.perform("confirm")
        for frame in 200:
            tick(1)
            if s.mode == "ending":
                break
        assert(s.mode == "ending" and line.text.contains(beats.echo))
        assert(line.text.contains(s.settings[side].reply))
        tick(16)
        assert(s.mode == "ending" and line.text.contains(beats[side + "Later"]))
        tick(14)
        assert(s.mode == "done" and line.text.contains(beats[side + "Later"]))
    print("Both paths played")
    app.queue_free()
    quit()
