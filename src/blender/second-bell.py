"""Assemble the Studio's own two-camera exercise. No user files or instructions."""

import sys
from pathlib import Path

import bpy

out, side = sys.argv[sys.argv.index("--") + 1:]
if side not in {"A", "B", "off"}:
    raise ValueError("Choose one rehearsal take.")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "North Sound"
scene.render.fps = 24
scene.render.fps_base = 1.0
scene.frame_start, scene.frame_end = 0, 143
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.resolution_percentage = 100
scene.render.filepath = "//Second Bell Frames/Frame-"
scene.render.use_sequencer = False
scene.world = bpy.data.worlds.new("Evening air")
scene.world.color = (.095, .133, .191)
scene.render.engine = "CYCLES"
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.cycles.device = "CPU"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.view_settings.view_transform = "AgX"
bpy.ops.import_scene.gltf(filepath=str(Path("harbor.glb").resolve()))

film, play = (scene.objects[name] for name in ("FilmCamera", "PlayCamera"))
if film.type != "CAMERA" or play.type != "CAMERA" or bpy.data.libraries:
    raise ValueError("The two self-contained cameras are required.")
for camera in (film, play):
    camera.data.name = camera.name + " 22 degrees"
scene.camera = film
for frame, label in ((0, "Watch"), (16, "Bell 1"), (54, "Bell 2 / Film turn"),
                     (68, "Read the eyes"), (102, "Camera settles"), (143, "End")):
    scene.timeline_markers.new(label, frame=frame)
scene.frame_set(68)

# Establish Blender's // directory before creating any sound strip.
# A strip keeps a separate copy of the initial directory on disk.
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=out, compress=False, relative_remap=False)
editor = scene.sequence_editor_create()
strips = editor.strips if hasattr(editor, "strips") else editor.sequences
tracks = [("sea", "Sea", 0, 144), ("bells", "Two bells", 0, 144), ("wind", "Gust", 54, 72)]
if side != "off":
    tracks.append(("music", "Score " + side, 54, 72))
gain = .71 if side != "off" else 1.0
for channel, (name, title, start, frames) in enumerate(tracks, 1):
    filename = name + ".wav"
    strip = strips.new_sound(title, "//" + filename, channel, start)
    # Blender pans centered mono to stereo at equal power. Restore the
    # per-channel amplitude of the mono stems in Studio's reference mix.
    strip.volume = gain if name == "music" else gain * 2 ** .5
    strip.sound.pack()
    packed = strip.sound.packed_file
    if not packed or packed.data != Path(filename).read_bytes():
        raise ValueError("A rehearsal stem was not packed byte for byte.")
    length = strip.duration if hasattr(strip, "duration") else strip.frame_final_duration
    if strip.frame_start != start or length != frames:
        raise ValueError(f"The Blender strip changed cue {name} to {strip.frame_start} for {length}.")

scene.sync_mode = "AUDIO_SYNC"
for obj in bpy.context.selected_objects:
    obj.select_set(False)
scene.camera.select_set(True)
bpy.context.view_layer.objects.active = scene.camera
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.region_3d.view_perspective = "CAMERA"
            space.region_3d.view_camera_zoom = 8
            space.shading.color_type = "MATERIAL"
            space.overlay.show_overlays = False

guide = bpy.data.texts.new("How to direct the shot")
guide.write("North Sound  /  The Second Bell\n\n"
            "Both cameras and all audio are packed in this file.\n"
            "At 24 fps, the first bell is at 16. Mina turns at the second bell on frame 54.\n"
            "Use Shift and Left Arrow to go to frame 0. Press Space to watch.\n"
            "Select PlayCamera and press Ctrl and Numpad 0 over the viewport to compare the same pose.\n"
            "Open the Video Sequencer to edit the sound. The gust starts at the turn.\n"
            "F12 renders a still. Save your changes to a new file.\n"
            "Use the separate Godot kit to let the player choose the moment.\n")
if side != "off":
    guide.write("Score " + side + " starts on frame 54. Mute its strip to hear the original scene.\n")

bpy.ops.wm.save_as_mainfile(filepath=out, compress=False, relative_remap=False)
print("GameBrain Blender version:", bpy.app.version_string)
