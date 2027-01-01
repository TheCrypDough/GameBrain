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
    var player = app.stage.company[0].player
    assert(app.stage.details.size() == 4)
    var lid = app.stage.find_child("Cue_14", true, false)
    var minute = app.stage.find_child("Cue_15", true, false)
    var latch = app.stage.find_child("Cue_16", true, false)
    assert(lid and minute and latch)
    var chair = app.stage.find_child("Prop_13_chair", true, false)
    assert(chair and chair.global_position.distance_to(Vector3(1.52, 0, -1.46)) < 0.001)
    tick(12)
    assert(s.mode == "opening" and player.assigned_animation == "Take5")
    tick(12)
    assert(s.mode == "opening" and s.frame == 24)
    assert(absf(app.stage.camera.position.x - 1.52) < 0.001)
    tick(12)
    assert(s.mode == "opening" and s.frame == 36)
    assert(absf(app.stage.camera.position.x - 1.52) > 0.1)
    assert(absf(minute.rotation.z) < 0.001)
    tick(36)
    assert(s.mode == "move" and s.frame == 71)
    tick(2)
    assert(player.assigned_animation == "Take1")
    assert(s.goal("left").is_equal_approx(Vector2(-2.0, -0.8)))
    assert(s.goal("right").is_equal_approx(Vector2(2.0, -0.7)))
    # A free walk stops at the crate. Assisted walking goes around it.
    for i in 100:
        s.walk(Vector2.LEFT, 0.01)
    assert(s.point.x > -0.36 and s.point.x < -0.30)
    app.perform("left")
    tick(16)
    assert(s.motion == "walk" and player.assigned_animation == "Take2")
    assert(s.point.length() > 0.2)
    tick(94)
    assert(s.side == "left" and player.assigned_animation == "Take1")
    assert(absf(minute.rotation.z - PI / 2) < 0.001)
    assert(absf(lid.rotation.x) < 0.001)
    assert(s.point.distance_to(s.goal("left")) < 0.04)
    # Reuse the object cut as a film reaction after this choice.
    s.settings.left.first = 1
    s.settings.left.last = 1
    app.perform("confirm")
    tick(25)
    assert(s.motion == "greet" and player.assigned_animation == "Take5")
    assert(absf(player.current_animation_position - 25.0 / 24.0) < 0.005)
    assert(lid.rotation.x < -0.13 and absf(latch.rotation.z) < 0.001)
    assert(absf(app.stage.camera.fov - 34.0) < 0.001 and app.stage.camera.near > 0.1)
    tick(49)
    assert(s.mode == "ending")
    assert(absf(lid.rotation.x + 0.52) < 0.001 and app.stage.camera.near < 0.1)
    var mark: Vector3 = app.stage.company[0].node.position
    assert(mark.distance_to(Vector3(s.point.x, 0, s.point.y)) < 0.001)
    assert(absf(app.stage.camera.position.x - 1.52) < 0.001)
    tick(12)
    assert(s.mode == "done")
    app.perform("restart")
    tick(1)
    assert(absf(app.stage.company[0].node.position.x) < 0.001)
    assert(absf(minute.rotation.z) < 0.001 and absf(lid.rotation.x) < 0.001)
    app.perform("skip")
    tick(1)
    assert(s.mode == "move" and s.frame == 71)
    app.perform("right")
    tick(110)
    assert(s.side == "right")
    assert(s.point.distance_to(s.goal("right")) < 0.04)
    assert(absf(minute.rotation.z - PI / 2) < 0.001)
    app.perform("confirm")
    tick(12)
    assert(absf(lid.rotation.x) < 0.001 and latch.rotation.z > 0.001)
    assert(s.motion == "guard" and player.assigned_animation == "Take6")
    tick(50)
    assert(s.mode == "done")
    s.watch(36, 72, "ending")
    tick(1)
    var pos: Vector3 = app.stage.company[0].node.position
    assert(pos.distance_to(Vector3(s.point.x, 0, s.point.y)) < 0.001)
    assert(absf(app.stage.camera.position.x - s.point.x - s.scene.camera[s.frame][0]) < 0.001)
    print("Both paths played")
    quit()
