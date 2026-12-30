"""Run this trusted text with Alt-P to send cameras back to Film stage.

Open the resulting Cameras.json beside your saved .blend in the original
GameBrain scene under Edit in Blender. Only cameras go back. Keep the camera
cuts, frame range and format. Existing files are never overwritten.
"""
import json
import math
from pathlib import Path
import re

import bpy
from mathutils import Quaternion

TO_STAGE = Quaternion((1, 0, 0), -math.pi / 2)


def sample(obj, graph, scene):
    camera = obj.evaluated_get(graph)
    data = camera.data
    if data.type != "PERSP" or data.shift_x or data.shift_y:
        raise ValueError("Use a perspective camera without lens shift.")
    matrix = camera.matrix_world
    position = TO_STAGE @ matrix.translation
    rotation = (TO_STAGE @ matrix.to_quaternion()).normalized()
    projection = camera.calc_matrix_camera(
        graph, x=scene.render.resolution_x, y=scene.render.resolution_y)
    angle = math.degrees(2 * math.atan(1 / projection[1][1]))
    dof = data.dof
    distance = dof.focus_distance
    if dof.focus_object:
        if dof.focus_subtarget:
            raise ValueError("Use an object or focus distance instead of a bone.")
        target = dof.focus_object.evaluated_get(graph).matrix_world.translation
        distance = abs((target - matrix.translation).dot(matrix.col[2].xyz.normalized()))
    strength = 0 if not dof.use_dof else 10 if dof.aperture_fstop <= 4 else 3
    if not (.01 <= distance <= 2600 and 1 <= angle <= 150 and max(map(abs, position)) <= 2600):
        raise ValueError("Check camera distance, focus and field of view at frame %d." % scene.frame_current)
    return [round(v, 6) for v in (*position, rotation.x, rotation.y, rotation.z, rotation.w,
                                 angle, distance, strength)]


def capture(scene):
    info = json.loads(scene.get("GameBrain cameras", "{}"))
    render = scene.render
    if not re.fullmatch("[0-9a-f]{64}", info.get("source", "")):
        raise ValueError("Open a saved Film stage performance with camera return enabled.")
    if (scene.frame_start != 1 or scene.frame_end != info["frames"] or
            not 3 <= scene.frame_end <= 576 or (render.fps, render.fps_base) != (24, 1) or
            render.frame_map_old != render.frame_map_new or render.pixel_aspect_x != render.pixel_aspect_y or
            [render.resolution_x, render.resolution_y] != info["size"] or render.use_border):
        raise ValueError("Restore the original picture size, full frame range and timing at 24 fps.")
    cuts = sorted((m for m in scene.timeline_markers if m.camera), key=lambda m: m.frame)
    if [m.frame for m in cuts] != info["cuts"] or any(m.camera.type != "CAMERA" for m in cuts):
        raise ValueError("Restore the original camera cuts before sending your moves to Studio.")
    original = scene.frame_current, scene.frame_subframe
    active = scene.camera
    shots = []
    try:
        for marker, end in zip(cuts, info["cuts"][1:] + [scene.frame_end + 1]):
            track = []
            for frame in range(marker.frame, end):
                scene.frame_set(frame)
                graph = bpy.context.evaluated_depsgraph_get()
                track.append(sample(marker.camera, graph, scene))
            shots.append(track)
    finally:
        scene.frame_set(original[0], subframe=original[1])
        scene.camera = active
    return {"format": "gamebrain.cameras.v1", "source": info["source"], "fps": 24, "shots": shots}


def export_cameras():
    if not bpy.data.filepath:
        raise ValueError("Save the performance in a writable folder first.")
    path = Path(bpy.data.filepath)
    source = json.dumps(capture(bpy.context.scene), separators=(",", ":"), allow_nan=False)
    for i in range(1, 1000):
        item = path.with_name("Cameras.json" if i == 1 else "Cameras-%03d.json" % i)
        try:
            with item.open("x", encoding="utf-8", newline="\n") as stream:
                stream.write(source + "\n")
            return item
        except FileExistsError:
            continue
    raise ValueError("Save a copy of your scene in a new folder.")


def message(title, body):
    def draw(self, context):
        self.layout.label(text=body)
    bpy.context.window_manager.popup_menu(draw, title=title)


if __name__ == "__main__":
    try:
        result = export_cameras()
        if not bpy.app.background:
            message("Open in the original Film stage scene", result.name + " is beside your .blend file.")
    except (OSError, ValueError) as error:
        if bpy.app.background:
            raise
        message("Could not return the cameras", str(error))
