"""Rebuild a saved Film stage performance in a fresh Blender process."""
import json
import math
import os
import re
import runpy
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
UP = Quaternion((1, 0, 0), math.pi * .5)


def start():
    args = sys.argv[1:]
    native = args[-2:] == ["--", "--studio"]
    if native:
        args = args[:-2]
    root = HERE.parents[1] if native else HERE
    prepare = (root / "blender" if native else root) / "private-scene.py"
    clean = (
        bpy.app.background and bpy.app.factory_startup and not bpy.data.filepath
        and len(args) == 9
        and args[:6] == ["--background", "--factory-startup", "--disable-autoexec",
                         "--python-exit-code", "1", "--python"]
        and Path(args[6]).resolve() == prepare and args[7] == "--python"
        and Path(args[8]).resolve() == Path(__file__).resolve()
    )
    migrated = bpy.app.version[:2] == (4, 4) and bpy.data.version[:2] == (3, 6)
    if not clean or (bpy.data.is_dirty and not migrated):
        raise RuntimeError("Use the fresh background command in the scene kit.")
    base = Path.cwd().resolve() if native else HERE
    terrain = (root / "landscape" / "blender" if native else root) / "build_landscape.py"
    return base, runpy.run_path(str(terrain))


def vector(p):
    return Vector((p[0], -p[2], p[1]))


def collection(scene, name):
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    return group


def empty(group, name):
    thing = bpy.data.objects.new(name, None)
    thing.empty_display_size = .22
    group.objects.link(thing)
    return thing


def media(folder, name, ext):
    path = folder / name
    if not re.fullmatch(r"media/item[0-9]+\." + ext, name) or not path.resolve().is_relative_to(folder):
        raise ValueError("Invalid media reference")
    return path.relative_to(folder)


def model(folder, path, group, parent=None):
    file = media(folder, path, "glb")
    before = set(bpy.data.objects)
    result = bpy.ops.import_scene.gltf(filepath=str(file), import_pack_images=True, disable_bone_shape=True)
    objects = [o for o in bpy.data.objects if o not in before and o.users_collection]
    if "FINISHED" not in result or not objects:
        raise RuntimeError("Cannot import a scene model")
    for obj in objects:
        for prior in list(obj.users_collection):
            prior.objects.unlink(obj)
        group.objects.link(obj)
        if obj.parent is None:
            obj.parent = parent
    return objects


def name_key(name):
    return re.sub(r"\.[0-9]{3,}$", "", name)


def direct_motion(objects, motion, samples):
    # Each imported slot keeps its original editable action. Drive the
    # matching NLA strip with the performance clock to preserve delayed
    # entrances, exposure holds, cuts and loops without running a script.
    targets = set(objects)
    for item in objects:
        key = getattr(item.data, "shape_keys", None)
        if key:
            targets.add(key)
    found = False
    for item in targets:
        anim = item.animation_data
        if anim is None:
            continue
        anim.action = None
        for track in anim.nla_tracks:
            play = bool(motion and name_key(track.name) == motion)
            track.mute = not play
            if not play:
                continue
            strip = track.strips[0]
            strip.frame_start = 1.0
            strip.frame_end = float(len(samples) + 1)
            strip.use_animated_time = True
            for frame, (seconds, _) in enumerate(samples, 1):
                strip.strip_time = seconds * 24.0
                strip.keyframe_insert("strip_time", frame=frame)
            found = True
    if motion and not found:
        raise ValueError("Could not assign the selected movement")


def voice(objects, poses):
    parts = {name_key(o.name): o for o in objects}
    lips, mouth, jaw = [parts[name] for name in ("LipFrame", "Mouth", "LowerLip")]
    for frame, (opening, width) in enumerate(poses, 1):
        v, w = opening / 100, width / 100
        lips.scale = (w, 1 + .13 * (1 - w), 1)
        mouth.scale = (1 - .078 * v, 1, .02 + .98 * v)
        jaw.location = vector((0, -.073 * v, -.009 * v))
        jaw.scale = (1 - .195 * v, 1, 1)
        for obj in (lips, mouth, jaw):
            obj.keyframe_insert("scale", frame=frame)
        jaw.keyframe_insert("location", frame=frame)


def place(scene, folder, name, item, poses=None):
    group = collection(scene, name)
    mark = empty(group, name + " mark")
    mark.location = vector((item["x"], item["y"], item["z"]))
    mark.rotation_euler.z = math.radians(item["yaw"])
    travel = empty(group, name + " entrance")
    travel.parent = mark
    travel.scale = (item["scale"],) * 3
    origin = empty(group, name + " model origin")
    origin.parent = travel
    origin.location = vector(item["offset"])
    objects = model(folder, item["file"], group, origin)
    for obj in objects:
        obj.visible_shadow = item["shadow"]
    direct_motion(objects, item["motion"], item["samples"])
    if any(z != 0 for _, z in item["samples"]):
        for frame, (_, z) in enumerate(item["samples"], 1):
            travel.location.y = -z
            travel.keyframe_insert("location", index=1, frame=frame)
    if poses and not item["external"]:
        voice(objects, poses)

def camera_return(scene, sheet, data):
    scene["GameBrain cameras"] = json.dumps({
        "source": sheet["cameraSource"], "frames": data["frames"],
        "size": [data["width"], data["height"]],
        "cuts": [s["start"] + 1 for s in data["shots"]],
    })
    # This is a manual Scripting action. Never register or run code on load.
    text = bpy.data.texts.new("Return cameras to GameBrain.py")
    text.write((HERE / "return_cameras.py").read_text(encoding="utf-8"))
    text.use_module = False
    text.cursor_set(0)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "TEXT_EDITOR":
                area.spaces.active.text = text
                area.spaces.active.top = 0


def cameras(scene, data):
    group = collection(scene, "Cameras")
    for i, shot in enumerate(data["shots"]):
        start, end = int(shot["start"]), int(shot["end"])
        plan = data["plan"]["shots"][i]
        name = f"Shot {i + 1:02} - {plan['view'].upper()} - {plan['lens']} mm"
        if "track" in plan:
            name = f"Shot {i + 1:02} - Blender"
        lens = bpy.data.cameras.new(name)
        lens.sensor_fit = "VERTICAL"
        lens.sensor_height = 20.25
        lens.lens = plan["lens"]
        lens.clip_start, lens.clip_end = .04, 2600
        lens.dof.use_dof = plan["focus"] != "deep" and data["plan"]["set"] != "key"
        lens.dof.aperture_fstop = 2.8 if plan["focus"] == "shallow" else 7.1
        camera = bpy.data.objects.new(name, lens)
        group.objects.link(camera)
        camera.rotation_mode = "QUATERNION"
        scene.timeline_markers.new(name, frame=start + 1).camera = camera
        if not i:
            scene.camera = camera
        last = None
        for frame in range(start, end):
            point = data["camera"][frame]
            orientation = UP @ Quaternion((point[6], point[3], point[4], point[5]))
            orientation.normalize()
            if last is not None and orientation.dot(last) < 0:
                orientation.negate()
            camera.location = vector(point)
            camera.rotation_quaternion = orientation
            camera.keyframe_insert("location", frame=frame + 1)
            camera.keyframe_insert("rotation_quaternion", frame=frame + 1)
            if "track" in plan or "endLens" in plan:
                lens.lens = 10.125 / math.tan(math.radians(point[7]) * .5)
                lens.keyframe_insert("lens", frame=frame + 1)
            if "track" in plan or "pull" in plan:
                lens.dof.use_dof = point[9] > 0 and data["plan"]["set"] != "key"
                lens.dof.aperture_fstop = 2.8 if point[9] > 4 else 7.1
                lens.dof.keyframe_insert("use_dof", frame=frame + 1)
                lens.dof.keyframe_insert("aperture_fstop", frame=frame + 1)
            lens.dof.focus_distance = point[8]
            lens.dof.keyframe_insert("focus_distance", frame=frame + 1)
            last = orientation


def foreground(scene, picture, paths, scale, offset):
    """Pack just the traced pixels at the camera gate, above the render."""
    import numpy as np

    width, height = scene.render.resolution_x, scene.render.resolution_y
    source_w, source_h = picture.size
    pixels = np.empty(source_w * source_h * 4, dtype=np.float32)
    picture.pixels.foreach_get(pixels)
    pixels = pixels.reshape(source_h, source_w, 4)
    output = np.zeros((height, width, 4), dtype=np.float32)
    # Blender's first row is at the bottom. The outlines start at the top.
    u = ((np.arange(width) + .5) / width * scale[0] + offset[0])
    v = ((np.arange(height) + .5) / height * scale[1] + offset[1])
    fx = np.clip(u * source_w - .5, 0, source_w - 1)
    i = fx.astype(int)
    j = np.minimum(i + 1, source_w - 1)
    a = (fx - i)[:, None]
    for row, t in enumerate(v):
        y = (1 - t) * 10000
        covered = np.zeros(width, dtype=bool)
        for contour in paths:
            # Use half-open edges so a corner contributes once.
            hits = []
            for k, (x1, y1) in enumerate(contour):
                x2, y2 = contour[k - 1]
                if (y1 > y) != (y2 > y):
                    hits.append((x1 + (x2 - x1) * (y - y1) / (y2 - y1)) / 10000)
            cols = np.searchsorted(u, sorted(hits))
            for left, right in zip(cols[::2], cols[1::2]):
                covered[left:right] = True
        if not covered.any():
            continue
        fy = max(0, min(source_h - 1, t * source_h - .5))
        lo = math.floor(fy)
        hi = min(lo + 1, source_h - 1)
        f = fy - lo
        bottom = pixels[lo, i] * (1 - a) + pixels[lo, j] * a
        top = pixels[hi, i] * (1 - a) + pixels[hi, j] * a
        output[row, covered] = bottom[covered] * (1 - f) + top[covered] * f
    image = bpy.data.images.new("Foreground", width=width, height=height, alpha=True)
    image.pixels.foreach_set(output.ravel())
    image.update()
    image.pack()
    if hasattr(scene, "compositor_effects") or hasattr(scene, "compositing_node_group"):
        tree = bpy.data.node_groups.new("Foreground", "CompositorNodeTree")
        tree.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        if hasattr(scene, "compositor_effects"):
            effect = scene.compositor_effects.new("Foreground")
            effect.node_group = tree
            effect.enable_for_render = True
        else:
            scene.compositing_node_group = tree
        target = tree.nodes.new("NodeGroupOutput")
    else:
        scene.use_nodes = True
        tree = scene.node_tree
        tree.nodes.clear()
        target = tree.nodes.new("CompositorNodeComposite")
    render = tree.nodes.new("CompositorNodeRLayers")
    plate = tree.nodes.new("CompositorNodeImage")
    plate.image = image
    over = tree.nodes.new("CompositorNodeAlphaOver")
    render.location = (-530, 200)
    plate.location = (-530, -160)
    over.location = (-200, 100)
    target.location = (120, 100)
    inputs = [socket for socket in over.inputs if socket.type == "RGBA"]
    tree.links.new(render.outputs["Image"], inputs[0])
    tree.links.new(plate.outputs["Image"], inputs[1])
    tree.links.new(over.outputs["Image"], target.inputs[0])


def background(scene, folder, data, utility):
    plate = data["plan"]["plate"]
    image = bpy.data.images.load("//" + media(folder, data["files"]["plate"], "png").as_posix())
    image.pack()
    nodes = scene.world.node_tree
    nodes.nodes.clear()
    new = lambda kind, x: utility["node"](nodes, kind, x, 0)
    link = nodes.links.new
    sky = new("OutputWorld", 440)
    lamp = new("Background", 205)
    coords = new("TexCoord", -820)
    move = new("Mapping", -530)
    if plate["mode"] == "sphere":
        art = new("TexEnvironment", -105)
        link(coords.outputs["Generated"], move.inputs["Vector"])
        move.inputs["Rotation"].default_value = (math.radians(plate["tilt"]), 0,
                                                 math.radians(-90 - plate["heading"]))
    else:
        art = new("TexImage", -105)
        art.extension = "EXTEND"
        link(coords.outputs["Window"], move.inputs["Vector"])
        ratio = data["width"] / data["height"] * image.size[1] / image.size[0]
        w = min(1, ratio) * 100 / plate["zoom"]
        h = min(1, 1 / ratio) * 100 / plate["zoom"]
        move.inputs["Scale"].default_value = (w, h, 1)
        move.inputs["Location"].default_value = ((1 - w) * (.5 + .005 * plate["x"]),
                                                (1 - h) * (.5 + .005 * plate["y"]), 0)
        if plate.get("front"):
            foreground(scene, image, plate["front"], (w, h), move.inputs["Location"].default_value)
    art.image = image
    link(move.outputs["Vector"], art.inputs["Vector"])
    link(art.outputs["Color"], lamp.inputs["Color"])
    link(lamp.outputs[0], sky.inputs["Surface"])
    if plate["shadow"]:
        bpy.ops.mesh.primitive_plane_add(size=24, location=(0, 0, 0))
        plane = bpy.context.object
        plane.name = "Contact shadows"
        plane.is_shadow_catcher = True


def illuminate(scene, folder, data, utility):
    light = data["light"]
    plan = data["plan"]
    sky, horizon = {
        "arcade": ("7baccb", "ffe5ac"),
        "terrace": ("172450", "ed9176"),
        "key": ("00ff00", "00ff00")
    }.get(plan["set"], ("3c4660", "64687c"))
    night = data.get("night")
    if night:
        sky, horizon = night["zenith"][1:], night["horizon"][1:]
        for pos in night["lanterns"]:
            point = bpy.data.lights.new("Lantern", "POINT")
            point.energy = 36
            point.color = utility["color"]("ffa053")
            point.shadow_soft_size = 0.16
            point.use_shadow = False
            lantern = bpy.data.objects.new("Lantern", point)
            scene.collection.objects.link(lantern)
            lantern.location = vector(pos)
    site = plan.get("site")
    if site:
        sky, horizon = {
            "day": ("5aaaae", "ffe7bc"), "dawn": ("488cc8", "ffb689"),
            "dusk": ("534d87", "ff9364"), "moon": ("0d1a39", "446885")
        }[site["land"]["light"]]
        utility["water"](scene, site["clock"], site["land"]["surf"])
    utility["atmosphere"](scene, [sky, horizon, light["key"][1:], .94, light["power"] * .34])
    key = scene.objects["Key light"]
    key.rotation_euler = Vector((4, 3.8, -6.5)).to_track_quat("-Z", "Y").to_euler()
    rim = bpy.data.lights.new("Rim", "SUN")
    rim.energy = light["edge"] * .58
    rim.color = utility["color"](light["rim"][1:])
    rim.angle = math.radians(8)
    lamp = bpy.data.objects.new("Rim", rim)
    scene.collection.objects.link(lamp)
    lamp.location = (2.38, 3.67, 3.4)
    lamp.rotation_euler = (-lamp.location).to_track_quat("-Z", "Y").to_euler()
    if plan["set"] == "photo":
        background(scene, folder, data, utility)
    if plan["set"] == "key":
        # Keep the chroma screen from casting green light on the actors.
        nodes = scene.world.node_tree
        link = nodes.links.new
        light_path = utility["node"](nodes, "LightPath", -490, -170)
        mix = next(n for n in nodes.nodes if n.type == "MIX_RGB")
        mix.inputs[1].default_value = (.22, .22, .22, 1)
        link(light_path.outputs["Is Camera Ray"], mix.inputs[0])

def soundtrack(scene, folder, file):
    path = media(folder, file, "wav")
    editor = scene.sequence_editor_create()
    strips = editor.strips if hasattr(editor, "strips") else editor.sequences
    strip = strips.new_sound("Performance mix", "//" + path.as_posix(), channel=1, frame_start=1)
    strip.sound.name = "Performance mix"
    scene.render.use_sequencer = False


def relative_images():
    # Blender may keep an absolute file name in each individual packed
    # image, even after its main Image uses a relative path. Clear both
    # 1024-byte buffers. Blender 4.4 can also leave a second path far
    # beyond the current string terminator in ImagePackedFile.
    for i, image in enumerate(bpy.data.images):
        if not image.packed_file:
            continue
        suffix = ".jpg" if image.file_format == "JPEG" else ".png"
        name = "//media/Texture%03d%s" % (i + 1, suffix)
        if re.fullmatch(r"item[0-9]+\.png", image.name):
            name = "//media/" + image.name
        image.filepath_raw = "/" * 1023
        image.filepath_raw = name
        for part in image.packed_files:
            part.filepath = "/" * 1023
            part.filepath = name


def set_motion(objects, data):
    # Local Y up in the set GLB becomes Blender Z up. Each named pivot
    # is independent of its parent's placement, scale and yaw.
    channels = {
        ("rotation", "x"): ("rotation_euler", 0, 1),
        ("rotation", "z"): ("rotation_euler", 1, -1),
        ("position", "z"): ("location", 1, -1),
        ("scale", "y"): ("scale", 2, 1),
    }
    by_name = {obj.name: obj for obj in objects}
    for part in data.get("details", []):
        if part["event"] != "film":
            continue
        obj = by_name[part["name"]]
        path, component, sign = channels[part["channel"], part["axis"]]
        if path == "rotation_euler":
            obj.rotation_mode = "XYZ"
        cue = part["cue"]
        start, span = cue["at"], cue["span"]
        samples = part["samples"]
        for frame in range(start, min(start + span, data["frames"])):
            x = (frame - start) * (len(samples) - 1) / (span - 1)
            i = min(int(x), len(samples) - 2)
            value = samples[i] + (samples[i + 1] - samples[i]) * (x - i)
            getattr(obj, path)[component] = sign * value
            obj.keyframe_insert(data_path=path, index=component, frame=frame + 1)


def build(folder, landscape):
    # Use short, relative media names before Blender fills any fixed-size
    # paths. Relativizing an absolute name at save can leave its tail in
    # unused bytes of both a packed sound and its sequencer strip.
    os.chdir(folder)
    dest = folder / "Performance.blend"
    if dest.exists() or dest.is_symlink():
        raise FileExistsError("Keep your existing file. Extract a fresh kit in a new folder.")
    sheet = json.loads((folder / "performance.json").read_text(encoding="utf-8"))
    if sheet["format"] != "gamebrain.performance.v1" or sheet["fps"] != 24 or len(sheet["scenes"]) != 1:
        raise ValueError("Choose an unmodified GameBrain performance.")
    data = sheet["scenes"][0]
    count = data["frames"]
    if not 3 <= count <= 576 or len(data["camera"]) != count:
        raise ValueError("Check the camera track.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    # Resolve // before the first sound strip or image exists. Blender uses
    # the root of the drive for that prefix in an unsaved scene.
    with tempfile.NamedTemporaryFile(dir=folder, suffix=".blend", delete=False) as temporary:
        anchor = Path(temporary.name)
    try:
        bpy.ops.wm.save_as_mainfile(filepath=str(anchor), compress=False)
    finally:
        anchor.unlink(missing_ok=True)
    scene = bpy.context.scene
    scene.name = "Performance"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "METERS"
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.max_bounces = 4
    scene.render.resolution_x, scene.render.resolution_y = data["width"], data["height"]
    scene.render.resolution_percentage = 100
    scene.render.fps, scene.render.fps_base = 24, 1.0
    scene.frame_start, scene.frame_end = 1, count
    scene.render.filepath = "//frames/shot-"
    files = data["files"]
    if "set" in files:
        scenery = model(folder, files["set"], collection(scene, "Scenery"))
        set_motion(scenery, data)
    for actor in data["cast"]:
        slot = actor["slot"]
        place(scene, folder, "Actor " + slot.upper(), actor, data["mouths"].get(slot))
    if "prop" in data:
        place(scene, folder, "Prop", data["prop"])
    cameras(scene, data)
    camera_return(scene, sheet, data)
    illuminate(scene, folder, data, landscape)
    landscape["snowfall"](scene, data.get("weather"))
    if "audio" in files:
        soundtrack(scene, folder, files["audio"])
    scene.frame_set(1)
    bpy.ops.object.select_all(action="DESELECT")
    scene.camera.select_set(True)
    bpy.context.view_layer.objects.active = scene.camera
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.clip_end = 3500
                space.region_3d.view_perspective = "CAMERA"
                space.shading.color_type = "MATERIAL"
                space.overlay.show_overlays = False
    bpy.ops.file.pack_all()
    relative_images()
    if any(not s.packed_file for s in bpy.data.sounds) or any(
        not i.packed_file for i in bpy.data.images if i.source == "FILE" and i.users
    ):
        raise RuntimeError("The performance has missing media.")
    if "FINISHED" not in bpy.ops.wm.save_as_mainfile(filepath=str(dest), compress=False, relative_remap=False):
        raise RuntimeError("Blender could not save the performance.")


if __name__ == "__main__":
    print("GameBrain Blender version:", bpy.app.version_string)
    build(*start())
