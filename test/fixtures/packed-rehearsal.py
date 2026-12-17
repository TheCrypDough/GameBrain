"""Exercise the public Blender file after the temporary inputs are gone."""

from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src" / "blender"))
from packed_source import open_packed_source

filename, choice = sys.argv[sys.argv.index("--") + 1:]
path = Path(filename)
bpy.ops.wm.open_mainfile(filepath=filename, use_scripts=False, load_ui=False)
scene = bpy.context.scene
assert scene.camera.name == "FilmCamera" and scene.objects["PlayCamera"].type == "CAMERA"
assert (scene.frame_start, scene.frame_end, scene.render.fps) == (0, 143, 24)
assert scene.timeline_markers["Bell 2 / Film turn"].frame == 54
editor = scene.sequence_editor
strips = editor.strips if hasattr(editor, "strips") else editor.sequences
expected = {"sea.wav": 0, "bells.wav": 0, "wind.wav": 54}
if choice != "off":
    expected["music.wav"] = 54
assert len(strips) == len(expected)
for strip in strips:
    sound = strip.sound
    assert sound.filepath.startswith("//")
    name = sound.filepath[2:]
    assert sound.packed_file and not (path.parent / name).exists()
    assert expected.pop(name) == strip.frame_start
assert not expected
bpy.ops.sound.mixdown(filepath=filename + ".wav", container="WAV", codec="PCM", format="S24", split_channels=False)
open_packed_source(path)
assert bpy.context.scene.camera.name == "FilmCamera"

# The picture importer must continue rejecting genuinely external sound.
external = str(path.with_suffix(".unpacked.blend"))
bpy.ops.wm.read_factory_settings(use_empty=True)
editor = bpy.context.scene.sequence_editor_create()
strips = editor.strips if hasattr(editor, "strips") else editor.sequences
strips.new_sound("External", filename + ".wav", 1, 0)
bpy.ops.wm.save_as_mainfile(filepath=external, compress=False)
try:
    open_packed_source(Path(external))
except RuntimeError as error:
    assert "Pack the external assets" in str(error)
else:
    raise AssertionError("An unpacked recording was accepted")
print("GameBrain checked the relocated scene")
