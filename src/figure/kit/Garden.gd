extends Node3D

# Each entry is one material and mesh. No script or file references come
# from the garden layout. Hidden planters do not obstruct the side view.
var planters := Node3D.new()

func geometry(kind: String) -> Mesh:
    if kind == "box":
        return BoxMesh.new()
    if kind == "crown":
        var ball := SphereMesh.new()
        ball.radial_segments = 6
        ball.rings = 3
        ball.radius = 1.0
        ball.height = 2.0
        return ball
    var cylinder := CylinderMesh.new()
    cylinder.height = 1.0
    cylinder.radial_segments = 10 if kind == "pot" else 5
    cylinder.top_radius = 0.98 if kind == "pot" else 0.0
    cylinder.bottom_radius = 0.78 if kind == "pot" else 1.0
    return cylinder

func _ready() -> void:
    planters.name = "Planters"
    add_child(planters)
    var batches: Array = JSON.parse_string(FileAccess.get_file_as_string("res://garden.json"))
    for group in batches:
        var surface := StandardMaterial3D.new()
        surface.vertex_color_use_as_albedo = true
        surface.roughness = 0.94
        if group.glow:
            surface.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
        var parts := MultiMesh.new()
        parts.transform_format = MultiMesh.TRANSFORM_3D
        parts.use_colors = true
        parts.mesh = geometry(group.shape)
        parts.instance_count = group.items.size()
        for i in parts.instance_count:
            var p: Array = group.items[i]
            var size := Vector3(p[4], p[5], p[6])
            var basis := Basis(Vector3.UP, p[7]) * Basis.from_scale(size)
            parts.set_instance_transform(i, Transform3D(basis, Vector3(p[1], p[2], p[3])))
            parts.set_instance_color(i, Color(p[0]))
        var batch := MultiMeshInstance3D.new()
        batch.multimesh = parts
        batch.material_override = surface
        if group.layer != "near" or group.glow:
            batch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
        if group.layer == "near":
            planters.add_child(batch)
        else:
            add_child(batch)
