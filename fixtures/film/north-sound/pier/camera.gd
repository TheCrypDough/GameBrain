extends SceneTree

# Three identical 3D camera rigs. They all read the rendered position of
# their target in _process, independent of the camera's own interpolation.
const MODES = ["control", "camera", "target"]
var targets: Array[Node3D] = []
var cameras: Array[Camera3D] = []
var crossing := [[], [], []]
var walking := [[], [], []]
var tick := 0

func _initialize():
    for i in MODES.size():
        var follow := Node3D.new()
        var camera := Camera3D.new()
        root.add_child(follow)
        root.add_child(camera)
        camera.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
        targets.append(follow)
        cameras.append(camera)

func _physics_process(_delta):
    tick += 1
    for i in MODES.size():
        var follow := targets[i]
        if tick == 1:
            follow.get_global_transform_interpolated()
            follow.reset_physics_interpolation()
        elif tick == 2:
            follow.position.x = 1.0
        elif tick == 4:
            follow.position.x = 41.0
            match MODES[i]:
                "camera":
                    cameras[i].reset_physics_interpolation()
                "target":
                    follow.reset_physics_interpolation()
    return false

func _process(_delta):
    for i in MODES.size():
        cameras[i].position = targets[i].get_global_transform_interpolated().origin + Vector3(0, 2, 6)
        var x := cameras[i].position.x
        if tick == 2:
            walking[i].append(x)
        elif tick == 4:
            crossing[i].append(x)
    if tick >= 6:
        var data = {"walk": walking, "cut": crossing, "modes": MODES}
        # For a cut we want no positions in the gap. On a normal walk we
        # need the intervening samples to survive. Neither measures speed.
        for i in MODES.size():
            var condition = ["control", "camera_reset", "target_reset"][i]
            var cut_steps := 0
            var walk_steps := 0
            for position in crossing[i]:
                if position > 1.0 and position < 41.0:
                    cut_steps += 1
            for position in walking[i]:
                if position > 0.0 and position < 1.0:
                    walk_steps += 1
            print("GAMEBRAIN_METRIC cut_steps__", condition, " ", cut_steps, " frames")
            print("GAMEBRAIN_METRIC walk_steps__", condition, " ", walk_steps, " frames")

        print("PIER ", JSON.stringify(data))
        quit()
    return false
