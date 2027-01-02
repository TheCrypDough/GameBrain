extends SceneTree

func _initialize() -> void:
    call_deferred("run")

func run() -> void:
    var app = load("res://Film.tscn").instantiate()
    root.add_child(app)
    app.set_process(false)
    var weather = app.stage.weather
    assert(not weather.drops and weather.snow)
    var effect: ShaderMaterial = weather.snow.effect
    var axis: Vector2 = effect.get_shader_parameter("axis")
    assert(axis.is_equal_approx(Vector2.RIGHT.rotated(deg_to_rad(150))))
    var lens: Vector3 = effect.get_shader_parameter("origin")
    var location = app.story.scene.weather
    assert(lens.is_equal_approx(Vector3(location.east, location.height, -location.north)))
    var first: Vector2 = effect.get_shader_parameter("wind_travel")
    assert(first.x < 0 and first.y == 0)
    app.perform("pause")
    app._process(1.0)
    assert(weather.clock == 4)
    assert(effect.get_shader_parameter("wind_travel") == first)
    app.perform("resume")
    for i in 10:
        app._process(1.0 / 24.0)
    assert(app.story.frame == 10 and is_equal_approx(weather.clock, 4 + 10.0 / 24.0))
    assert(effect.get_shader_parameter("wind_travel").x < first.x)
    app.queue_free()
    await process_frame
    print("Snow followed the cut")
    quit()
