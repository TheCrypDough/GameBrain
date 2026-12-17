"""Read only the generated Camera Kit in a disposable empty test scene."""
import json
import math
from pathlib import Path
import sys

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.frame_start, scene.frame_end = 0, 143
bpy.ops.import_scene.gltf(filepath=sys.argv[sys.argv.index("--") + 1])

film, play = [scene.objects[name] for name in ["FilmCamera", "PlayCamera"]]
for camera in (film, play):
    corner = camera.data.view_frame(scene=scene)[0]
    assert math.isclose(math.degrees(math.atan(abs(corner.y / corner.z))) * 2, 22, abs_tol=0.001)
assert math.isclose(scene.objects["Key"].data.energy, 2.8, abs_tol=0.001)
assert len(scene.objects["Oilskin"].data.shape_keys.key_blocks) == 8
scene.frame_set(0)
head = scene.objects["Head"]
rest = head.rotation_quaternion.copy()
scene.frame_set(54)
assert rest.rotation_difference(head.rotation_quaternion).angle < 0.03
start = [-o.location.y for o in (film, play)]
scene.frame_set(68)
assert rest.rotation_difference(head.rotation_quaternion).angle > 0.65
assert scene.objects["Oilskin"].data.shape_keys.key_blocks[3].value > 0.99
scene.frame_set(102)
end = [-o.location.y for o in (film, play)]
root = Path(sys.argv[sys.argv.index("--") + 1]).parent
if (root / "music.wav").is_file():
    editor = scene.sequence_editor_create()
    strips = editor.strips if hasattr(editor, "strips") else editor.sequences
    cue = strips.new_sound("Score", str(root / "music.wav"), 2, 54)
    assert cue.frame_final_start == 54 and cue.frame_final_end == 126
    soundtrack = strips.new_sound("Film", str(root / "film.wav"), 1, 0)
    assert soundtrack.frame_final_start == 0 and soundtrack.frame_final_end == 144
    soundtrack.sound.pack()
    assert soundtrack.sound.packed_file.data == (root / "film.wav").read_bytes()
print("GAMEBRAIN_CAMERAS", json.dumps([start[0], end[0], start[1], end[1]]))
