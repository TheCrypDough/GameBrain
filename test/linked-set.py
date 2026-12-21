"""Exercise copies of GameBrain's own new files after moving them."""
import bpy
import json
import math
from pathlib import Path
from mathutils import Vector


def load(name):
    bpy.ops.wm.open_mainfile(filepath=str(Path(name + ".blend").resolve()), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    assert scene.unit_settings.system == "METRIC" and scene.unit_settings.scale_length == 1
    assert (scene.frame_start, scene.frame_end, scene.render.fps) == (1, 288, 24)
    assert len([o for o in scene.objects if o.type == "CAMERA"]) == 1
    assert not any(o.is_missing for o in scene.objects)
    if name == "Stage":
        assert {lib.filepath for lib in bpy.data.libraries} == {
            "//Ground.blend", "//Props.blend", "//Architecture.blend"}
        assert len([o for o in scene.objects if o.type == "MESH"]) == 38 + 67 + 1
        layer = bpy.context.view_layer.layer_collection.children["Geometry"]
        for art in layer.children:
            wire = art.children[art.name + " · Collision"]
            assert wire.hide_viewport and not wire.collection.hide_viewport and wire.collection.hide_render
            wire.hide_viewport = False
        bpy.context.view_layer.update()
    else:
        assert not bpy.data.libraries and not bpy.data.texts
        assert not any(o.select_get() for o in scene.objects)
        assert not any(o.type == "POINTCLOUD" for o in scene.objects)
        layer = bpy.data.collections[name + " · Collision"]
        assert not layer.hide_viewport and layer.hide_render
        assert bpy.context.view_layer.layer_collection.children[name].children[layer.name].hide_viewport
        assert all(o.parent for o in layer.objects)
        assert any(a.type == "VIEW_3D" for a in bpy.context.screen.areas)
    return scene


def pos(p):
    return Vector((p[0], -p[2], p[1]))


def poses(scene, frames):
    c = scene.camera
    for i, p in enumerate(frames):
        scene.frame_set(i + 1)
        assert (c.matrix_world.translation - pos(p["eye"])).length < .00001
        gaze = c.matrix_world.to_quaternion() @ Vector((0, 0, -1))
        assert (gaze - pos(p["forward"])).length < .00001
        assert abs(math.degrees(c.data.angle_x) - p["horizontalFov"]) < .001
    scene.frame_set(1)


def pivot(obj):
    return obj.matrix_world.translation.copy()


def detail(obj):
    return [slot.material.name for slot in obj.material_slots]


original = load("Stage")
frames = json.loads(bpy.data.texts["layout.json"].as_string())["film"]["frames"]
poses(original, frames)
bench = original.objects["bench-1"]
item = next(o for o in bench.children if o.get("owner") == bench.name)
proxy = item.name
where, solid = pivot(bench), pivot(item)
assert (solid - Vector((-2.85, 2.25, .24))).length < .00001
sibling = original.objects["bench-2"]
before, slots = pivot(sibling), detail(sibling)
assert "oak" in slots and "oak" in detail(bench)
assert original.objects["door-1"].parent == original.objects["wall-1"]
assert original.objects["Light lamp-1"].parent == original.objects["lamp-1"]

for layer in ["Ground", "Architecture", "Props"]:
    department = load(layer)
    poses(department, frames)

target = department.objects["bench-1"]
target.location.x += .15
target.location.y += .1
target.rotation_mode = "XYZ"
target.rotation_euler.z = math.radians(15)
slot = target.material_slots["oak"]
slot.material = slot.material.copy()
slot.material.name = "Paint test"
slot.material.diffuse_color = (.27, .1, .06, 1)
target.select_set(True)
bpy.context.view_layer.objects.active = target
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(Path("only.glb").resolve()), export_format="GLB",
                          export_extras=True, use_selection=True, export_animations=False)
target.select_set(False)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(Path("Props.blend").resolve()), compress=False, relative_remap=False)
changed = load("Stage")
poses(changed, frames)
delta = Vector((.15, .1, 0))
assert abs(changed.objects["bench-1"].rotation_euler.z - math.radians(15)) < .00001
assert (pivot(changed.objects["bench-1"]) - where - delta).length < .00001
assert (pivot(changed.objects[proxy]) - solid - delta).length < .00001
assert "Paint test" in detail(changed.objects["bench-1"])
assert (pivot(changed.objects["bench-2"]) - before).length < .00001
assert slots == detail(changed.objects["bench-2"])
print("Reopened 4 files and tracked the local edit")
