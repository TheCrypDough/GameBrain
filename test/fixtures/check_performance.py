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
assert len(bpy.data.sounds) == 1 and bpy.data.sounds[0].packed_file.size == 44 + 27 * 4000
assert not bpy.data.libraries
assert scene.objects["Actor B mark"].location.x > 0
assert scene.objects["Actor A mark"].location.x < 0
assert scene.objects["Prop mark"]
assert not any(obj.animation_data for obj in bpy.data.collections["Prop"].objects)
poses = set()
faces = []
for n in range(1, 28):
    scene.frame_set(n)
    assert scene.camera.name.startswith("Shot %02d" % ((n - 1) // 9 + 1))
    poses.add(tuple(round(f, 4) for f in scene.objects["Chest"].rotation_quaternion))
    faces.append(scene.objects["Mouth"].scale.z)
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
print("Reopened complete performance")
