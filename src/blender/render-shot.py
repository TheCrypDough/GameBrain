import json
import math
from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from packed_source import open_packed_source


def change_lens(scene, camera, trial):
    """Sample the pinned animation before changing this in-memory copy."""
    percent = trial["percent"]
    if percent not in (85, 115) or bpy.app.version_string != trial["version"]:
        raise RuntimeError("The lens test requires the reviewed Blender version and focal length change.")
    lens = camera.data
    animation = lens.animation_data
    if animation and (animation.nla_tracks or any(d.data_path == "lens" for d in animation.drivers)):
        raise RuntimeError("Bake the camera lens animation before trying a different lens.")
    samples = []
    for frame in range(scene.frame_start, scene.frame_end + 1):
        scene.frame_set(frame)
        if lens.type != "PERSP" or not 1 <= lens.lens * percent / 100 <= 5000:
            raise RuntimeError("Choose a perspective camera with room to adjust the focal length.")
        samples.append(lens.lens)
    camera.data = lens.copy()
    if animation and animation.action:
        camera.data.animation_data.action = animation.action.copy()
    for frame, value in enumerate(samples, scene.frame_start):
        camera.data.lens = value * percent / 100
        if not camera.data.keyframe_insert(data_path="lens", frame=frame):
            raise RuntimeError("Unable to set a verified lens key on the staged camera.")
    scene.frame_set(scene.frame_start)
    return samples


def render_shot():
    request = Path(sys.argv[sys.argv.index("--") + 1])
    spec = json.loads(request.read_text(encoding="utf-8"))
    work = request.parent

    open_packed_source(work / "source.blend")

    scene = bpy.data.scenes.get(spec["scene"]) if spec["scene"] else bpy.context.scene
    if scene is None:
        raise RuntimeError("The requested scene is unavailable in the pinned Blender file.")
    camera = scene.objects.get(spec["camera"]) if spec["camera"] else scene.camera
    markers = sorted((m for m in scene.timeline_markers if m.camera), key=lambda m: m.frame)
    film = spec.get("film")
    if film and (scene.get("GameBrain source") != film["fingerprint"] or scene.frame_start != 1
                 or scene.frame_end != film["frames"] or [m.frame for m in markers] != film["starts"]
                 or len({m.camera.name for m in markers}) != 3):
        raise RuntimeError("The packed sequence differs from its approved camera timeline.")
    if spec.get("timelineCameras"):
        if not markers or markers[0].frame > spec["startFrame"] or len({m.frame for m in markers}) != len(markers):
            raise RuntimeError("Bind one camera per cut, starting at or before the first requested frame.")
        for marker in markers:
            if marker.camera.type != "CAMERA" or marker.camera.name not in scene.objects:
                raise RuntimeError("A timeline camera is unavailable.")
            if marker.frame <= spec["startFrame"]:
                camera = marker.camera
    else:
        if camera is None or camera.type != "CAMERA":
            raise RuntimeError("Choose an existing camera in the requested scene.")
        for marker in markers:
            marker.camera = None
    scene.camera = camera
    scene.frame_start = spec["startFrame"]
    scene.frame_end = spec["endFrame"]
    scene.frame_step = 1
    fps = scene.render.fps / scene.render.fps_base
    if not 12 <= fps <= 60:
        raise RuntimeError("Set the saved scene frame rate from 12 through 60 frames per second.")
    trial = spec.get("lensTrial")
    if trial:
        if film or spec.get("timelineCameras") or not math.isclose(fps, trial["fps"]):
            raise RuntimeError("Use one reviewed camera and its original frame rate.")
        original = change_lens(scene, camera, trial)

    render = scene.render
    render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = film["samples"] if film else 8
    if film:
        scene.cycles.use_denoising = True
        scene.cycles.max_bounces = 3 if film["samples"] == 2 else 8
        render.use_persistent_data = True
    render.threads_mode = "FIXED"
    render.threads = 8 if film else 2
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
    render.use_stamp_filename = False
    render.image_settings.file_format = "PNG"
    render.image_settings.color_mode = "RGB"
    render.image_settings.color_depth = "8"

    cuts = []
    lenses = []
    evaluated = {}
    poses = {}
    movement = []
    first = None

    def remember_lens(active, graph):
        # The original datablock can keep its pre-render value throughout
        # an animation. Only read the evaluated render graph at whole frames.
        if graph and graph.mode == "RENDER" and active.frame_subframe == 0 and active.camera:
            obj = active.camera.evaluated_get(graph)
            key = (active.frame_current, active.camera.name)
            evaluated[key] = obj.data.lens if obj.data.type == "PERSP" else None
            if not film:
                poses[key] = obj.matrix_world.decompose()[:2]

    def remember_camera(active, *_):
        nonlocal first
        key = (active.frame_current, active.camera.name)
        lenses.append(evaluated.get(key))
        if not cuts or cuts[-1]["camera"] != active.camera.name:
            cuts.append({"frame": active.frame_current, "camera": active.camera.name})
            first = poses.get(key)
        if first and key in poses:
            # Each cut has its own origin. Record motion relative to the opening
            # camera, without exporting world coordinates or object names.
            origin, facing = first
            position, rotation = poses[key]
            x, y, z = facing.inverted() @ (position - origin)
            angle = math.degrees(facing.rotation_difference(rotation).angle)
            values = [x, y, -z, min(angle, 360 - angle)]
            if all(map(math.isfinite, values)):
                movement.append([round(n, 6) for n in values])

    # Blender updates its marker binding during the render, after render_pre.
    bpy.app.handlers.frame_change_post.append(remember_lens)
    bpy.app.handlers.render_write.append(remember_camera)
    try:
        outcome = bpy.ops.render.render(animation=True, scene=scene.name)
    finally:
        bpy.app.handlers.frame_change_post.remove(remember_lens)
        bpy.app.handlers.render_write.remove(remember_camera)
    if "FINISHED" not in outcome:
        raise RuntimeError("Blender did not finish rendering the selected shot.")
    expected = [{"frame": spec["startFrame"], "camera": camera.name}]
    if spec.get("timelineCameras"):
        for marker in markers:
            if spec["startFrame"] < marker.frame <= spec["endFrame"] and marker.camera.name != expected[-1]["camera"]:
                expected.append({"frame": marker.frame, "camera": marker.camera.name})
    if cuts != expected:
        raise RuntimeError("The cameras used by Blender differed from the selected shot.")
    if trial and (len(lenses) != len(original) or any(
            after is None or not math.isclose(before * trial["percent"] / 100, after, abs_tol=0.0005)
            for before, after in zip(original, lenses))):
        raise RuntimeError("The rendered focal lengths differ from the requested trial.")
    (work / "shot.json").write_text(json.dumps({
        "scene": scene.name, "camera": "Timeline cameras" if spec.get("timelineCameras") else camera.name,
        **({"lenses": lenses} if not film and not spec.get("timelineCameras") and all(lenses) else {}),
        **({"movement": movement} if not film and len(movement) == len(lenses) else {}),
        **({"lensTrial": {**trial, "original": original}} if trial else {}),
        "fps": fps, "version": bpy.app.version_string, "cuts": cuts
    }), encoding="utf-8")


render_shot()
