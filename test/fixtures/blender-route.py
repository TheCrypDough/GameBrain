"""Open the relocated Film.blend without any Studio sources and check the edit."""
import bpy
import json
from math import degrees
from pathlib import Path
from mathutils import Vector


def xyz(p):
    return Vector((p[0], -p[2], p[1]))


def handles(strip):
    if hasattr(strip, "left_handle"):
        return strip.left_handle, strip.right_handle
    return strip.frame_final_start, strip.frame_final_end


spec = json.loads(Path("expected.json").read_text(encoding="utf8"))
master = bpy.context.scene
assert master.name == "Film" and master.render.use_sequencer
assert (master.frame_start, master.frame_end, master.render.fps) == (1, spec["frames"], 24)
assert not bpy.data.libraries and not bpy.data.filepath.endswith("Film.blend")
assert all(not item.use_module for item in bpy.data.texts)
assert bpy.data.texts["Film.vtt"].as_string() == spec["captions"]
assert "Copyright 2020 Braille Institute" in bpy.data.texts["OFL.txt"].as_string()
assert any(a.type == "SEQUENCE_EDITOR" and a.spaces.active.view_type == "SEQUENCER_PREVIEW"
           for a in bpy.context.screen.areas)
ed = master.sequence_editor
strips = sorted(ed.strips, key=lambda item: (item.channel, handles(item)))
rooms = [v for v in strips if v.type == "SCENE"]
texts = [v for v in strips if v.type == "TEXT"]
assert len(bpy.data.scenes) == len(rooms) + 1 == len(spec["tracks"]) + 1
assert sorted(m.frame for m in master.timeline_markers) == [shot["start"] + 1 for shot in spec["shots"]]
for item, shot in zip(texts, spec["shots"], strict=True):
    assert item.channel == 2 and handles(item) == (shot["start"] + 1, shot["end"] + 1)
    assert item.text == "\n".join(v for v in (shot["line"], shot.get("clue")) if v)
    assert item.font and item.font.packed_file and item.use_box and not item.mute
offset = 0
for index, (strip, track) in enumerate(zip(rooms, spec["tracks"], strict=True), 1):
    assert strip.channel == 1 and not strip.mute and strip.scene_input == "CAMERA"
    assert handles(strip) == (offset + 1, offset + 1 + len(track))
    scene = strip.scene
    bpy.context.window.scene = scene
    assert scene.render.fps == 24 and (scene.frame_start, scene.frame_end) == (1, len(track))
    prefix = f"{index:02d} · "
    assert scene.name == prefix + "Set"
    assert scene.collection.children[prefix + "Collision"].hide_render
    assert len(scene.timeline_markers) == 4
    for frame, point in enumerate(track, 1):
        scene.frame_set(frame)
        # In 4.4 an inactive scene strip can retain the last viewport
        # transform on its original object. Check the evaluated animation.
        graph = bpy.context.evaluated_depsgraph_get()
        cam = scene.camera.evaluated_get(graph)
        desired = point["camera"]
        assert (cam.matrix_world.translation - xyz(desired["eye"])).length < .00001
        assert (cam.matrix_world.to_quaternion() @ Vector((0, 0, -1)) - xyz(desired["forward"])).length < .00001
        assert abs(degrees(cam.data.angle_x) - desired["horizontalFov"]) < .001
        if "boats" in point:
            for key, name in [("left", "Ferry"), ("right", "School")]:
                boat = point["boats"][key]
                hull = scene.objects[prefix + name].evaluated_get(graph)
                assert hull.hide_render == (boat["size"] <= .001)
                if not hull.hide_render:
                    assert (hull.matrix_world.translation - xyz(boat["position"])).length < .00001
    offset += len(track)
assert offset == spec["frames"]
print("Checked all", offset, "frames and", len(texts), "caption strips")
