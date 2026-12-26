# The two model boats and the full-size vessels move on the same shot clock.
extends Node3D

var pairs: Dictionary = {}

func part(parent: Node3D, mesh: Mesh, color: Color, lit := true) -> MeshInstance3D:
    var item := MeshInstance3D.new()
    var mat := StandardMaterial3D.new()
    mat.albedo_color = color
    if not lit:
        mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    item.mesh = mesh
    item.material_override = mat
    parent.add_child(item)
    return item

func vector(a: Array) -> Vector3:
    return Vector3(a[0], a[1], a[2])

func build(stage: Node3D, with_ships: bool):
    stage.get_node("Ground").position.z = 1036
    var water := PlaneMesh.new()
    water.size = Vector2(2100, 2100)
    var plane := MeshInstance3D.new()
    plane.mesh = water
    add_child(plane)
    var waves := ShaderMaterial.new()
    waves.shader = preload("res://water.gdshader")
    waves.set_shader_parameter("sun", vector(stage.data.light.sun).normalized())
    waves.set_shader_parameter("dusk", stage.data.light.time == "blue")
    plane.material_override = waves
    plane.position = Vector3(0, -3.17, -1050)
    var wall := BoxMesh.new()
    wall.size = Vector3(2100, 4, 0.1)
    part(self, wall, Color("3c423e")).position = Vector3(0, -2.1, -14)
    for i in range(23):
        var rock := SphereMesh.new()
        rock.radial_segments = 12
        rock.rings = 5
        var island := part(self, rock, Color("696774") if i % 3 else Color("907b7a"), false)
        island.position = Vector3(sin(i * 2.6) * 248, -6, -107 - (i % 5) * 34)
        island.scale = Vector3(33 + i % 4 * 17, 8 + i % 7 * 1.5, 18)
    if with_ships:
        rig("left", load("res://ferry.glb"), Color("ffe389"))
        rig("right", load("res://school.glb"), Color("52dfd5"))

func rig(key: String, source: PackedScene, paint: Color):
    var ship := source.instantiate()
    var model := source.instantiate()
    add_child(ship)
    var base := Node3D.new()
    add_child(base)
    var plate := CylinderMesh.new()
    plate.top_radius = 0.335
    plate.bottom_radius = 0.285
    plate.height = 0.044
    part(base, plate, Color("ca9441")).position.y = -0.03
    var top := CylinderMesh.new()
    top.top_radius = 0.31
    top.bottom_radius = 0.31
    top.height = 0.015
    part(base, top, paint, false).position.y = -0.006
    base.add_child(model)
    model.position.y = 0.022
    model.scale = Vector3.ONE * 0.063
    var post := CylinderMesh.new()
    post.top_radius = 0.009
    post.bottom_radius = 0.018
    post.height = 1
    var arm := part(self, post, Color("dfab56"))
    pairs[key] = {"ship":ship, "model":model, "base":base, "arm":arm}

func draw(sample: Dictionary):
    for key in pairs:
        var pose: Dictionary = sample.boats[key]
        var rigging: Dictionary = pairs[key]
        var ship: Node3D = rigging.ship
        var base: Node3D = rigging.base
        var arm: Node3D = rigging.arm
        ship.visible = pose.size > 0.001
        if ship.visible:
            ship.position = vector(pose.position)
            ship.rotation = vector(pose.rotation)
            ship.scale = Vector3.ONE * pose.size
        base.visible = pose.stemSize > 0.001
        arm.visible = base.visible
        if base.visible:
            base.position = vector(pose.platform)
            base.scale = Vector3.ONE * pose.scale
            rigging.model.rotation = Vector3(0, pose.turn, pose.rotation[2])
            var pivot := Vector3(0, 1.49, -8.8)
            var offset := base.position - pivot
            arm.position = pivot + offset * 0.5
            arm.quaternion = Quaternion(Vector3.UP, offset.normalized())
            arm.scale = Vector3(pose.stemSize, offset.length(), pose.stemSize)
