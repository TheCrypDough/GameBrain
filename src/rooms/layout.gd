# The visual GLB and collision proxy use the same Y-up metre frame.
extends Node3D

const LAYOUT = preload("res://layout.glb")
@export var collision_source: PackedScene = preload("res://collision.glb")
@export_file("*.json") var layout_file := "res://layout.json"
var data: Dictionary
var actor := CharacterBody3D.new()
var shape := CapsuleShape3D.new()
var eye := Camera3D.new()
var cue := Label.new()
var play: Button
var take: Button
var clock := -1.0
var frame := -1
var keys: Array[Button] = []

func _ready():
    data = JSON.parse_string(FileAccess.get_file_as_string(layout_file))
    # A playable scene can also expose the set directly in the editor.
    if not has_node("Set"):
        add_child(LAYOUT.instantiate())
    build_proxies()
    set_light()
    var holder := CollisionShape3D.new()
    shape.radius = data.walker.radius
    shape.height = data.walker.height - 0.004
    holder.shape = shape
    actor.add_child(holder)
    actor.motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
    actor.safe_margin = 0.0001
    add_child(actor)
    eye.keep_aspect = Camera3D.KEEP_WIDTH
    eye.near = 0.04
    eye.far = 2200
    add_child(eye)
    eye.make_current()
    controls()
    restart()

func build_proxies():
    var source := collision_source.instantiate()
    source.name = "Import"
    add_child(source)
    var fixed := StaticBody3D.new()
    fixed.name = "Collision"
    add_child(fixed)
    for part in source.find_children("*", "MeshInstance3D", true, false):
        var hit := CollisionShape3D.new()
        # Floors may be concave. Closed boxes still have to block a
        # takeover starting entirely inside a desk or broad wall.
        if part.name.begins_with("proxy-floor-") or part.name.begins_with("proxy-ceiling-"):
            var geometry: ConcavePolygonShape3D = part.mesh.create_trimesh_shape()
            geometry.backface_collision = true
            hit.shape = geometry
        else:
            hit.shape = part.mesh.create_convex_shape(false, false)
        hit.name = part.name
        fixed.add_child(hit)
        hit.global_transform = part.global_transform
    source.free()

func vec(a: Array) -> Vector3:
    return Vector3(a[0], a[1], a[2])

func set_light():
    var world := WorldEnvironment.new()
    world.environment = Environment.new()
    var env := world.environment
    env.background_mode = Environment.BG_COLOR
    env.background_color = Color.from_string(data.light.air, Color.WHITE)
    env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    var measured: bool = data.light.time == "measured"
    env.ambient_light_color = Color.from_string(data.light.air if measured else data.light.sky, Color.WHITE)
    env.ambient_light_energy = data.light.ambient / PI if measured else 0.65
    if measured:
        env.tonemap_exposure = data.light.exposure
    env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
    add_child(world)
    var sun := DirectionalLight3D.new()
    sun.light_color = Color.from_string(data.light.sky, Color.WHITE)
    sun.light_energy = data.light.intensity * 0.67
    sun.shadow_enabled = data.light.intensity > 0.0
    if measured:
        sun.light_angular_distance = data.light.diameter
    add_child(sun)
    var toward := vec(data.light.sun).normalized()
    sun.look_at(-toward, Vector3.FORWARD if absf(toward.y) > 0.9999 else Vector3.UP)
    var ground := MeshInstance3D.new()
    ground.name = "Ground"
    var plane := PlaneMesh.new()
    plane.size = Vector2(2100, 2100)
    ground.mesh = plane
    ground.position.y = -0.018
    var material := StandardMaterial3D.new()
    material.albedo_color = Color.from_string(data.light.bounce, Color.WHITE).darkened(0.43)
    ground.material_override = material
    add_child(ground)

func action(label: String, row: HBoxContainer) -> Button:
    var button := Button.new()
    button.text = label
    button.focus_mode = Control.FOCUS_NONE
    button.custom_minimum_size = Vector2(54, 48)
    row.add_child(button)
    return button

func controls():
    var hud := CanvasLayer.new()
    add_child(hud)
    var row := HBoxContainer.new()
    hud.add_child(row)
    row.position = Vector2(16, 16)
    action("Reset", row).pressed.connect(restart)
    play = action("Film", row)
    play.pressed.connect(show_film)
    play.visible = not data.film.frames.is_empty()
    take = action("Walk here", row)
    take.pressed.connect(take_over)
    row.add_child(cue)
    cue.add_theme_constant_override("outline_size", 5)
    var pad := HBoxContainer.new()
    hud.add_child(pad)
    pad.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
    pad.position += Vector2(16, -64)
    for label in ["Left", "Up", "Back", "Right"]:
        keys.append(action(label, pad))

func set_camera(pose: Dictionary):
    eye.position = vec(pose.eye)
    eye.rotation = Vector3(deg_to_rad(pose.pitch), -deg_to_rad(pose.heading), 0)
    eye.fov = pose.horizontalFov

func walk_center() -> Vector3:
    return Vector3(eye.position.x, data.walker.height / 2, eye.position.z)

func start_walk():
    clock = -1
    frame = -1
    play.text = "Film"
    take.visible = false
    actor.position = walk_center()
    cue.text = "  WASD · Drag to look"

func restart():
    set_camera(data.film.start)
    start_walk()
    if not data.checks.issues.is_empty():
        cue.text = "  " + str(data.checks.issues[0])

func show_film():
    if data.film.frames.is_empty():
        return
    if frame >= 0:
        restart()
        return
    clock = 0
    play.text = "Stop"
    take.visible = true
    show_frame(0)

func show_frame(index: int):
    frame = index
    set_camera(data.film.frames[frame])
    cue.text = "  %d / %d" % [frame + 1, data.film.frames.size()]

func take_over():
    if frame < 0:
        return
    var query := PhysicsShapeQueryParameters3D.new()
    query.shape = shape
    query.transform = Transform3D(Basis.IDENTITY, walk_center())
    query.collision_mask = actor.collision_mask
    query.exclude = [actor.get_rid()]
    if not get_world_3d().direct_space_state.intersect_shape(query, 1).is_empty():
        cue.text = "  Choose a clearer spot"
        return
    start_walk()

func _unhandled_input(event):
    if event is InputEventKey and event.pressed and not event.echo:
        if event.keycode == KEY_R:
            restart()
        elif event.keycode == KEY_F:
            show_film()
        elif event.keycode == KEY_SPACE:
            take_over()
    if frame >= 0:
        return
    if event is InputEventScreenDrag or (event is InputEventMouseMotion and event.button_mask & MOUSE_BUTTON_MASK_LEFT):
        eye.rotation.y -= event.relative.x * 0.004
        eye.rotation.x = clamp(eye.rotation.x - event.relative.y * 0.004, -1.48, 1.48)

func down(index: int, letter: Key, arrow: Key) -> float:
    return float(keys[index].button_pressed or Input.is_physical_key_pressed(letter) or Input.is_key_pressed(arrow))

func move_walker(direction: Vector2):
    var local := Vector3(direction.x, 0, direction.y).limit_length(1.0)
    actor.velocity = local.rotated(Vector3.UP, eye.rotation.y) * 3.2
    actor.move_and_slide()
    actor.position.y = data.walker.height / 2
    eye.position.x = actor.position.x
    eye.position.z = actor.position.z

func _physics_process(delta):
    if frame >= 0:
        clock += delta
        var i := mini(floori(clock * data.film.fps), data.film.frames.size() - 1)
        if i != frame:
            show_frame(i)
        return
    move_walker(Vector2(down(3, KEY_D, KEY_RIGHT) - down(0, KEY_A, KEY_LEFT),
        down(2, KEY_S, KEY_DOWN) - down(1, KEY_W, KEY_UP)))
    follow_floor(delta)

func follow_floor(delta: float):
    eye.position.y = move_toward(eye.position.y, 1.63, delta * 1.4)
