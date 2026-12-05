import json
from pathlib import Path
import sys

import bpy


def is_bundled_asset(path, datafiles):
    if datafiles is None:
        return False
    source = Path(path)
    if source.resolve().is_relative_to(datafiles):
        return True
    # Blender records weak brush references relative to the original .blend path.
    return (
        source.parts[-3:-1] == ("assets", "brushes")
        and source.name.startswith("essentials_brushes-")
        and (datafiles / "assets" / "brushes" / source.name).is_file()
    )


def render_shot():
    request = Path(sys.argv[sys.argv.index("--") + 1])
    spec = json.loads(request.read_text(encoding="utf-8"))
    work = request.parent

    bpy.ops.wm.open_mainfile(filepath=str(work / "source.blend"), load_ui=False, use_scripts=False)
    bundled = bpy.utils.system_resource("DATAFILES")
    trusted = Path(bundled).resolve() if bundled else None
    external = [
        path for path in bpy.utils.blend_paths(absolute=True, packed=False, local=False)
        if path and not is_bundled_asset(path, trusted)
    ]
    if external or bpy.data.libraries:
        raise RuntimeError("Pack the external assets and make linked libraries local before importing this .blend.")

    scene = bpy.data.scenes.get(spec["scene"]) if spec["scene"] else bpy.context.scene
    if scene is None:
        raise RuntimeError("The requested scene is unavailable in the pinned Blender file.")
    camera = scene.objects.get(spec["camera"]) if spec["camera"] else scene.camera
    if camera is None or camera.type != "CAMERA":
        raise RuntimeError("Choose an existing camera in the requested scene.")

    for marker in scene.timeline_markers:
        if marker.camera:
            marker.camera = None
    scene.camera = camera
    scene.frame_start = spec["startFrame"]
    scene.frame_end = spec["endFrame"]
    scene.frame_step = 1
    fps = scene.render.fps / scene.render.fps_base
    if not 12 <= fps <= 60:
        raise RuntimeError("Set the saved scene frame rate from 12 through 60 frames per second.")

    render = scene.render
    render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    render.threads_mode = "FIXED"
    render.threads = 2
    render.resolution_x, render.resolution_y = spec["width"], spec["height"]
    render.resolution_percentage = 100
    render.pixel_aspect_x = 1
    render.pixel_aspect_y = 1
    render.use_border = False
    render.use_multiview = False
    render.use_compositing = False
    render.use_sequencer = False
    render.filepath = str(work / "frame-")
    render.use_file_extension = True
    render.image_settings.file_format = "PNG"
    render.image_settings.color_mode = "RGB"
    render.image_settings.color_depth = "8"

    outcome = bpy.ops.render.render(animation=True, scene=scene.name)
    if "FINISHED" not in outcome:
        raise RuntimeError("Blender did not finish rendering the selected shot.")
    (work / "shot.json").write_text(json.dumps({
        "scene": scene.name, "camera": camera.name, "fps": fps, "version": bpy.app.version_string
    }), encoding="utf-8")


render_shot()
