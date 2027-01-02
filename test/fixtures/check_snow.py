"""Open a relocated Blender file with auto-execution off."""
import math
import sys

import bpy

path, drift, amount = sys.argv[-3:]
bpy.ops.wm.open_mainfile(filepath=path, load_ui=False, use_scripts=False)
scene = bpy.context.scene
field = scene.objects["Snowfall"]
angle = 150 if scene.name == "Performance" else 0
assert abs(math.degrees(field.rotation_euler.z) - angle) < 1e-4
modifier = field.modifiers["Snowfall"]
tree = modifier.node_group
assert not tree.animation_data.drivers
controls = {s.name: s.identifier for s in tree.interface.items_tree if s.in_out == "INPUT"}
assert set(controls) == {"Geometry", "Flake size", "Amount", "Wind"}


def sample(frame):
    scene.frame_set(frame)
    obj = field.evaluated_get(bpy.context.evaluated_depsgraph_get())
    values = {n.label: n.outputs[0].default_value for n in tree.nodes if n.bl_idname == "ShaderNodeValue"}
    assert abs(values["Clock"] - (15.5 + (frame - 1) / 24)) < .00001
    if frame == 18:
        assert abs(values["East"] - float(drift)) < .0001
        assert abs(values["Snow intensity"] - float(amount)) < .0001
    if not hasattr(obj, "evaluated_geometry"):
        return tuple(values.values())
    geometry = obj.evaluated_geometry()
    cloud = geometry.pointcloud
    assert cloud and len(cloud.points) > 500
    lens = scene.camera.matrix_world.translation
    for i in range(0, len(cloud.points), 25):
        point = cloud.points[i]
        assert (obj.matrix_world @ point.co - lens).length < 22.01
    return tuple((tuple(point.co), point.radius) for point in cloud.points[:25])


initial = sample(1)
first = scene.camera
after = sample(18)
assert first != scene.camera
assert initial != after
assert sample(1) == initial
if hasattr(modifier, "properties"):
    size = getattr(modifier.properties.inputs, controls["Flake size"])
    size.value = 1.5
    field.update_tag()
    assert sample(1) != initial
print("Snow on both sides of the cut")
