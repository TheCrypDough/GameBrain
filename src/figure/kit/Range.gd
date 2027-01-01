extends Node3D

const VIEWS := ["Courtyard", "Side view", "Overhead"]
@onready var actor = $Actor
@onready var camera: Camera3D = $Camera
var view := 0
var marked := 0
var course: Dictionary
var spots: Array
var garden := preload("res://Garden.gd").new()
var beacon := Node3D.new()
var gem: MeshInstance3D
var run := false

func marker(shape: Mesh, y: float, gold: bool) -> MeshInstance3D:
    var obj := MeshInstance3D.new()
    obj.mesh = shape
    var surface := StandardMaterial3D.new()
    surface.albedo_color = Color("ffcf53") if gold else Color("524130")
    surface.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    obj.material_override = surface
    obj.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    beacon.add_child(obj)
    obj.position.y = y
    return obj

func _ready() -> void:
    course = actor.profile.course
    if actor.profile.has("levelColors"):
        add_child(load("res://LevelColors.gd").new(actor.profile.levelColors))
        $HUD/Help.text += "      G   Look"
    if actor.clips.greet.has("captured"):
        $HUD/Help.text = $HUD/Help.text.replace("Wave", "Gesture")
    run = bool(actor.profile.startRunning)
    var lights: Dictionary = actor.profile.lights
    # Scale the preview rig for Godot's compatibility renderer.
    var rim := DirectionalLight3D.new()
    add_child(rim)
    rim.rotation_degrees = Vector3(-26, 146, 0)
    rim.light_color = Color(lights.rim)
    rim.light_energy = lights.edge * 0.064
    var sun := DirectionalLight3D.new()
    add_child(sun)
    sun.rotation_degrees = Vector3(-53, -43, 0)
    sun.shadow_enabled = true
    sun.light_energy = lights.power * 0.245
    sun.light_color = Color(lights.sun)
    sun.directional_shadow_max_distance = 24.0
    var sky := Environment.new()
    sky.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    sky.ambient_light_color = Color(lights.sky).lerp(Color(lights.earth), 0.38)
    sky.ambient_light_energy = lights.ambient * 0.28
    sky.fog_enabled = true
    sky.fog_density = 0.006
    sky.fog_light_color = Color("f5d4ae")
    sky.fog_sky_affect = 0.25
    camera.environment = sky
    add_child(garden)
    add_child(beacon)
    var base := CylinderMesh.new()
    base.height = 0.038
    marker(base, 0.022, false)
    var ring := TorusMesh.new()
    ring.inner_radius = 0.355
    ring.outer_radius = 0.445
    marker(ring, 0.046, true)
    var stone := BoxMesh.new()
    stone.size = Vector3(0.32, 0.32, 0.32)
    gem = marker(stone, 0.92, true)
    gem.rotation.x = 0.8
    gem.rotation.z = 0.8
    change_view(0)

func change_view(index: int) -> void:
    view = index
    actor.reset()
    garden.planters.visible = view != 1
    spots = course.lane if view == 1 else course.targets
    marked = 0
    update_goal()
    follow()

func slide(origin: Vector2, offset: Vector2) -> Vector2:
    var size := Vector2(course.edges.x, course.edges.z)
    var point := (origin + offset).clamp(-size, size)
    if view == 1:
        point.y = 0.0
    else:
        for item in course.islands:
            var center := Vector2(item[0], item[1])
            if point.distance_to(center) < course.radius:
                point = center + center.direction_to(point) * float(course.radius)
    return point

func update_goal() -> void:
    var p: Vector3 = actor.position
    if marked < spots.size():
        var at := Vector2(spots[marked][0], spots[marked][1])
        if at.distance_to(Vector2(p.x, p.z)) < 0.47:
            marked += 1
    gem.visible = marked < spots.size()
    beacon.visible = gem.visible
    if gem.visible:
        beacon.position = Vector3(spots[marked][0], 0, spots[marked][1])
    var goal := "%d / %d" % [marked, spots.size()] if gem.visible else "Course complete"
    $HUD/Score.text = "%s     %s     %s     %.1f m" % [VIEWS[view], goal, actor.motion, actor.distance]

func follow() -> void:
    var p: Vector3 = actor.position
    camera.fov = 26.0 if view == 1 else 38.0
    if view == 2:
        var center := Vector3(p.x * 0.63, 0, p.z * 0.62)
        camera.position = center + Vector3(0, 9, 3.7)
        camera.look_at(center)
    else:
        camera.position = p + (Vector3(0, 1.32, 7.8) if view == 1 else Vector3(0, 2.64, 4.48))
        camera.look_at(p + Vector3(0, 1.15 if view == 1 else 1.02, 0))

func _unhandled_key_input(event: InputEvent) -> void:
    if event is InputEventKey and event.pressed and not event.echo:
        match event.keycode:
            KEY_SPACE: actor.gesture("jump")
            KEY_E: actor.gesture("greet")
            KEY_Q: actor.gesture("guard")
            KEY_R: change_view(view)
            KEY_1, KEY_2, KEY_3: change_view(event.keycode - KEY_1)
            KEY_T: run = not run

func _physics_process(delta: float) -> void:
    var axis := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
    axis.x += int(Input.is_physical_key_pressed(KEY_D)) - int(Input.is_physical_key_pressed(KEY_A))
    axis.y += int(Input.is_physical_key_pressed(KEY_S)) - int(Input.is_physical_key_pressed(KEY_W))
    if view == 1:
        axis.y = 0.0
    actor.advance(axis, run or Input.is_key_pressed(KEY_SHIFT), delta, slide)
    gem.rotate_y(delta * 1.7)
    update_goal()
    follow()
