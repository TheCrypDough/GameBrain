"""In a trusted GameBrain scan file, run this text with Alt-P.
Read Scan camera.json into Edit a copy on the original pass. This writes
only camera samples to a new file next to the saved Blender file.
"""
import json
import math
from pathlib import Path
import re

import bpy
from mathutils import Vector


def sample(obj, graph, scene):
    evaluated = obj.evaluated_get(graph)
    data = evaluated.data
    if data.type != "PERSP" or data.shift_x or data.shift_y or data.dof.use_dof:
        raise ValueError("Use a perspective camera without lens shift or depth of field.")
    world = evaluated.matrix_world
    rotation = world.to_quaternion()
    forward = rotation @ Vector((0, 0, -1))
    right = rotation @ Vector((1, 0, 0))
    h = math.atan2(forward.x, forward.y)
    p = math.degrees(math.asin(max(-1, min(1, forward.z))))
    if abs(p) > 89 or (right - Vector((math.cos(h), -math.sin(h), 0))).length > .0001:
        raise ValueError("Keep tilt within 89 degrees and remove roll at frame %d." % scene.frame_current)
    projection = evaluated.calc_matrix_camera(graph, x=scene.render.resolution_x, y=scene.render.resolution_y)
    fov = math.degrees(2 * math.atan(1 / projection[0][0]))
    if not 24.9999 <= fov <= 100.0001:
        raise ValueError("Keep the horizontal view between 25 and 100 degrees at frame %d." % scene.frame_current)
    return [round(v, 6) for v in (*world.translation, math.degrees(h) % 360, p, max(25, min(fov, 100)))]


def capture(scene):
    camera, r = scene.camera, scene.render
    source = camera.get("gamebrain_camera") if camera else None
    if not isinstance(source, str) or not re.fullmatch("[0-9a-f]{64}", source):
        raise ValueError("Use the original camera in a scan scene from GameBrain.")
    if (scene.frame_start != 1 or scene.frame_end != camera["stop_frames"][-1] or
            not 24 <= scene.frame_end <= 480 or (r.fps, r.fps_base) != (24, 1) or
            r.frame_map_old != r.frame_map_new or r.resolution_x * 9 != r.resolution_y * 16 or
            r.pixel_aspect_x != r.pixel_aspect_y or r.use_border or any(m.camera for m in scene.timeline_markers)):
        raise ValueError("Use the original full frame range at 24 fps, one camera and a 16 by 9 picture.")
    graph = bpy.context.evaluated_depsgraph_get()
    original = scene.frame_current, scene.frame_subframe
    frames = []
    try:
        for i in range(1, scene.frame_end + 1):
            scene.frame_set(i)
            frames.append(sample(camera, graph, scene))
    finally:
        scene.frame_set(original[0], subframe=original[1])
    return {"format": "gamebrain.scan-camera.v1", "source": source, "fps": 24, "frames": frames}


def export_camera():
    if not bpy.data.filepath:
        raise ValueError("Save your Blender file to a writable folder first.")
    data = json.dumps(capture(bpy.context.scene), separators=(",", ":"), allow_nan=False)
    path = Path(bpy.data.filepath)
    for i in range(1, 1000):
        target = path.with_name("Scan camera.json" if i == 1 else f"Scan camera-{i:03d}.json")
        try:
            with target.open("x", encoding="utf-8", newline="\n") as stream:
                stream.write(data + "\n")
            return target
        except FileExistsError:
            continue
    raise ValueError("Choose a different folder for this shot.")


def message(title, text):
    print(title, text)
    if not bpy.app.background:
        bpy.context.window_manager.popup_menu(lambda self, _: self.layout.label(text=text), title=title)


if __name__ == "__main__":
    try:
        message("Camera exported beside the scene", export_camera().name)
    except (OSError, ValueError, KeyError) as error:
        if bpy.app.background:
            raise
        message("Could not return the camera", str(error))
