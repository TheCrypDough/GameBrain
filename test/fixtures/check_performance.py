"""Reopen just the downloaded file, including its sound, on a fresh host."""
from pathlib import Path
import sys
import wave

import bpy

folder = Path(sys.argv[-1])
bpy.ops.wm.open_mainfile(filepath=str(folder / "Film.blend"), load_ui=False, use_scripts=False)
scene = bpy.context.scene
assert (scene.frame_start, scene.frame_end, scene.render.fps) == (1, 27, 24)
assert sorted(m.frame for m in scene.timeline_markers if m.camera) == [1, 10, 19]
assert len(bpy.data.cameras) == 3
assert not [o for o in scene.objects if o.name.startswith("Icosphere")]
assert any(i.packed_file and i.size[0] == 32 for i in bpy.data.images)
if hasattr(scene, "compositor_effects"):
    tree = scene.compositor_effects["Foreground"].node_group
else:
    tree = scene.compositing_node_group if hasattr(scene, "compositing_node_group") else scene.node_tree
assert any(n.bl_idname == "CompositorNodeAlphaOver" and n.outputs[0].is_linked for n in tree.nodes)
cutout = next(n.image for n in tree.nodes if n.bl_idname == "CompositorNodeImage")
assert cutout.packed_file and tuple(cutout.size) == (1280, 720)
assert cutout.pixels[4 * (95 * 1280 + 480) + 3] == 1
assert cutout.pixels[4 * (610 * 1280 + 480) + 3] == 0
assert len(bpy.data.sounds) == 1 and bpy.data.sounds[0].packed_file.size == 44 + 27 * 4000
assert not bpy.data.libraries
assert scene.objects["Actor B mark"].location.x > 0
assert scene.objects["Actor A mark"].location.x < 0
assert scene.objects["Prop mark"]
assert not any(obj.animation_data for obj in bpy.data.collections["Prop"].objects)
poses = set()
faces = []
smiles = [o.data.shape_keys.key_blocks["Smile"] for o in bpy.data.collections["Actor A"].objects
          if getattr(o.data, "shape_keys", None) and "Smile" in o.data.shape_keys.key_blocks]
assert len(smiles) == 4, len(smiles)
for n in range(1, 28):
    scene.frame_set(n)
    assert scene.camera.name.startswith("Shot %02d" % ((n - 1) // 9 + 1))
    poses.add(tuple(round(f, 4) for f in scene.objects["Chest"].rotation_quaternion))
    faces.append(scene.objects["Mouth"].scale.z)
    if n in (1, 9, 21):
        for smile in smiles:
            # A line overlays a small smile at 80% on the actor's own 90% key.
            assert abs(smile.value - (.572 if n == 9 else 0)) < .015, (n, smile.value)
assert len(poses) > 4 and max(faces) > .08 and min(faces) < .04
other = bpy.data.collections["Actor B"]
assert any(obj.animation_data and any(
    not track.mute and track.name.startswith("Take2") for track in obj.animation_data.nla_tracks
) for obj in other.objects)
dest = folder / "mix.wav"
bpy.ops.sound.mixdown(filepath=str(dest), container="WAV", codec="PCM", format="S16")
with wave.open(str(dest), "rb") as audio:
    samples = audio.readframes(audio.getnframes())
    assert len(samples) > 50000 and len(set(samples)) > 20
def check_return():
    import json
    import math
    text = bpy.data.texts["Return cameras to GameBrain.py"]
    assert not text.use_module
    scope = {"__name__": "camera_check"}
    exec(compile(text.as_string(), "trusted/studio-source", "exec"), scope)
    capture = scope["capture"]
    send = scope["export_cameras"]
    scene.frame_set(8)
    original = capture(scene)
    assert scene.frame_current == 8
    (folder / "Before.json").write_text(json.dumps(original), encoding="utf-8")
    if folder.name == "Return":
        return
    middle = next(m for m in scene.timeline_markers if m.frame == 10)
    middle.frame = 11
    try:
        capture(scene)
    except ValueError as err:
        assert "cuts" in str(err)
    else:
        raise AssertionError("Moved marker was accepted")
    middle.frame = 10
    camera = middle.camera
    scene.frame_set(14)
    camera.location.x += .45
    camera.keyframe_insert("location", index=0, frame=14)
    camera.data.lens = 42
    camera.data.dof.focus_distance = 2.75
    camera.data.dof.keyframe_insert("focus_distance", frame=14)
    camera.data.shift_x = .2
    try:
        capture(scene)
    except ValueError as err:
        assert "shift" in str(err)
    else:
        raise AssertionError("Shift was lost")
    camera.data.shift_x = 0
    assert scene.frame_current == 14 and scene.camera == camera
    item = send()
    assert item.name == "Cameras.json"
    assert send().name == "Cameras-002.json"
    changed = json.loads(item.read_text(encoding="utf-8"))
    assert original["shots"][0] == changed["shots"][0]
    assert original["shots"][2] == changed["shots"][2]
    before, after = original["shots"][1][4], changed["shots"][1][4]
    assert abs(after[0] - before[0] - .45) < .0001
    assert abs(after[7] - math.degrees(2 * math.atan(10.125 / 42))) < .0001
    assert abs(after[8] - 2.75) < .0001


check_return()
print("Reopened complete performance")
