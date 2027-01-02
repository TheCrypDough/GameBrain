"""Build a portable scene from the host's freshly generated room kit."""
import json
import math
import runpy
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector


def xyz(p):
    return Vector((p[0], -p[2], p[1]))


def group(scene, name, hidden=False):
    layer = bpy.data.collections.new(name)
    scene.collection.children.link(layer)
    layer.hide_viewport = layer.hide_render = hidden
    return layer


def move(obj, layer):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    layer.objects.link(obj)


def color(hex_color):
    def linear(c):
        return c / 12.92 if c < 0.04045 else ((c + .055) / 1.055) ** 2.4

    return tuple(linear(int(hex_color[i:i + 2], 16) / 255) for i in (1, 3, 5))


def lighting(scene, kit, geometry):
    sky = kit["light"]
    scene.world = bpy.data.worlds.new("Daylight")
    if bpy.app.version < (5, 0, 0):
        scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (*color(sky["air"]), 1)
    measured = sky["time"] == "measured"
    background.inputs["Strength"].default_value = sky["ambient"] / math.pi if measured else .58
    if measured:
        scene.view_settings.exposure = math.log2(sky["exposure"])
    sun = bpy.data.lights.new("Key", "SUN")
    sun.color = color(sky["sky"])
    sun.energy = sky["intensity"]
    sun.angle = math.radians(sky["diameter"]) if measured else .12
    obj = bpy.data.objects.new("Sun", sun)
    geometry.objects.link(obj)
    obj.location = xyz(sky["sun"]) * (12 if measured else 1)
    obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.mesh.primitive_plane_add(size=2100, location=(0, 0, -.018))
    floor = bpy.context.object
    floor.name = "Practice ground"
    move(floor, geometry)
    m = bpy.data.materials.new("Ground")
    m.diffuse_color = (.24, .19, .15, 1)
    floor.data.materials.append(m)
    if kit["quality"] == "blockout":
        return
    lights = [p for p in kit["plan"]["props"] if p["kind"] in ("lamp", "model")]
    for p in lights[:5 if kit["quality"] == "full" else 2]:
        orb = p["kind"] == "model"
        bulb = bpy.data.lights.new("Glow", "POINT")
        bulb.color = color("#ffb55e")
        bulb.energy = 105 if orb else 60
        bulb.shadow_soft_size = .23
        obj = bpy.data.objects.new("Light " + p["id"], bulb)
        geometry.objects.link(obj)
        obj.location = (*p["at"], p.get("levelBase", 0) + p["height"] * (.64 if orb else .876))


def stair_lighting(scene, lights):
    if not lights:
        return
    layer = group(scene, "Stair fill")
    for source in lights:
        lamp = bpy.data.lights.new(source["name"], "AREA")
        lamp.shape = "RECTANGLE"
        lamp.size = source["width"]
        lamp.size_y = source["height"]
        lamp.color = color(source["color"])
        lamp.energy = source["watts"]
        obj = bpy.data.objects.new(source["name"], lamp)
        obj.location = xyz(source["eye"])
        obj.rotation_euler = xyz(source["forward"]).to_track_quat("-Z", "Y").to_euler()
        layer.objects.link(obj)


def sort_levels(geometry, floors):
    # The level prefix is generated from an array position. Original room
    # names, addresses and reference labels never reach this file.
    groups = {}
    for i in range(1, floors + 1):
        name = f"Level {i}"
        part = bpy.data.collections.new(name)
        geometry.children.link(part)
        groups[str(i)] = part
    stairs = bpy.data.collections.new("Stairs")
    geometry.children.link(stairs)
    for obj in list(geometry.objects):
        key = obj.name.removeprefix("Light ")
        if key.startswith("flight-"):
            move(obj, stairs)
        elif key.startswith("level-"):
            move(obj, groups[key.split("-")[1]])


def import_scene(filename, layer):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(Path(filename).resolve()), import_pack_images=True)
    for obj in set(bpy.data.objects) - before:
        if obj.type == "CAMERA":
            continue
        move(obj, layer)
        if layer.name == "Collision":
            obj.display_type = "WIRE"


def camera_track(scene, film):
    obj = scene.objects["Walkthrough"]
    scene.camera = obj
    obj.animation_data_clear()
    obj.data.animation_data_clear()
    obj.rotation_mode = "QUATERNION"
    obj.data.sensor_fit = "HORIZONTAL"
    obj.data.sensor_width = 36
    last = None
    for i, sample in enumerate(film["frames"] or [film["start"]]):
        obj.location = xyz(sample["eye"])
        turn = xyz(sample["forward"]).to_track_quat("-Z", "Y")
        if last and last.dot(turn) < 0:
            turn.negate()
        last = turn
        obj.rotation_quaternion = turn
        obj.data.angle_x = math.radians(sample["horizontalFov"])
        obj.keyframe_insert(data_path="location", frame=i + 1)
        obj.keyframe_insert(data_path="rotation_quaternion", frame=i + 1)
        obj.data.keyframe_insert(data_path="lens", frame=i + 1)
    scene.frame_start = 1
    scene.frame_end = max(1, len(film["frames"]))
    scene.render.fps, scene.render.fps_base = film["fps"], 1
    scene.frame_set(1)


def photo(scene, scan):
    bpy.ops.wm.ply_import(filepath=str(Path("view.ply").resolve()), up_axis="Y",
                          forward_axis="NEGATIVE_Z", import_attributes=True)
    obj = bpy.context.object
    if obj.type != "POINTCLOUD" or obj.data.type != "GAUSSIAN_SPLAT" or len(obj.data.points) != scan["count"]:
        raise ValueError("This installation could not open the original Gaussian point cloud.")
    # Keep the original ellipsoids and SH coefficients in object space.
    # The importer has already applied the Y-up to Z-up rotation.
    turn = Matrix(scan["rows"]).to_4x4()
    shift = Matrix.Translation(-Vector(scan["origin"]))
    obj.matrix_world = obj.matrix_world @ turn @ Matrix.Scale(scan["scale"], 4) @ shift
    move(obj, group(scene, "Photo model"))
    bpy.data.texts.new("CREDITS.txt").write(Path("CREDITS.txt").read_text(encoding="utf8"))
    scene.view_settings.view_transform = "Standard"
    scene.eevee.taa_render_samples = 144


def make_set(mode, suffix=""):
    scene = bpy.context.scene
    scene.name = "Walkthrough"
    scene.unit_settings.system = "METRIC"
    source = Path(f"layout{suffix}.json").read_text(encoding="utf8")
    kit = json.loads(source)
    scan = kit.get("scan")
    scene.render.engine = "BLENDER_EEVEE" if scan else "CYCLES"
    scene.render.filepath = "//Walkthrough renders/Frame-"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.resolution_percentage = 100
    if not scan:
        scene.cycles.samples = 32
        scene.cycles.max_bounces = 5
        scene.cycles.use_denoising = True
    geometry = group(scene, "Geometry")
    import_scene(f"layout{suffix}.glb", geometry)
    proxy = group(scene, "Collision")
    import_scene(f"collision{suffix}.glb", proxy)
    proxy.hide_viewport = proxy.hide_render = True
    camera_track(scene, kit["film"])
    lighting(scene, kit, geometry)
    if "location" in kit:
        sort_levels(geometry, len(kit["location"]["levels"]))
        stair_lighting(scene, kit["fill"])
    if mode in (["cut"], ["sequence"]):
        cut = json.loads(Path(f"cut{suffix}.json").read_text(encoding="utf8"))
        if cut.get("boats"):
            ships = group(scene, "Boats")
            import_scene("ferry.glb", ships)
            import_scene("school.glb", ships)
        add_cut = runpy.run_path(str(Path(__file__).with_name("cut.py")))["add_cut"]
        add_cut(scene, cut, kit["light"]["time"], group, move, xyz)
    if scan:
        photo(scene, scan)
        geometry.hide_viewport = geometry.hide_render = True
    bpy.data.texts.new(f"layout{suffix}.json").write(source)
    return scene, kit


def set_guides(scene, guides):
    layer = group(scene, "Set guides")
    layer.hide_render = True
    for item in guides:
        mesh = bpy.data.meshes.new(item["name"])
        mesh.from_pydata([xyz(p) for p in item["vertices"]], item["edges"], [])
        mesh.update()
        obj = bpy.data.objects.new(item["name"], mesh)
        obj.display_type = "WIRE"
        obj.hide_render = True
        layer.objects.link(obj)


def scan_camera():
    """Build the same shot with or without an explicitly included photo model."""
    scene = bpy.context.scene
    scene.name = "Scan camera"
    scene.unit_settings.system = "METRIC"
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.filepath = "//Shot renders/Frame-"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.resolution_percentage = 100
    kit = json.loads(Path("camera.json").read_text(encoding="utf8"))
    data = bpy.data.cameras.new("Lens")
    data.clip_start, data.clip_end = 0.01, 100000
    camera = bpy.data.objects.new("Walkthrough", data)
    scene.collection.objects.link(camera)
    camera_track(scene, kit["film"])
    # Studio supplies this text, independently of the model. It is never an
    # auto-run module. Only an explicit run in the open editor writes a file.
    helper = bpy.data.texts.new("Return scan camera.py")
    helper.write(Path(__file__).with_name("return-scan.py").read_text(encoding="utf8"))
    helper.use_module = False
    camera["gamebrain_camera"] = kit["match"]
    camera["stop_frames"] = [f + 1 for f in kit["stops"]]
    # The editable position, orientation and lens all have one key per picture.
    for i, f in enumerate(kit["stops"]):
        scene.timeline_markers.new(f"Stop {i + 1}", frame=f + 1)
    cue = bpy.data.texts.new("Foot cues.csv")
    cue.write("Blender frame,Studio frame,Surface,Foot\n")
    for c in kit["contacts"]:
        cue.write(f"{c['frame']+1},{c['frame']},{c['surface']},{'left' if c['left'] else 'right'}\n")
    if kit.get("scan"):
        photo(scene, kit["scan"])
        scene.view_settings.exposure = kit["exposure"]
    else:
        # Make the path visible in a bare scene without introducing a renderable prop.
        guides = group(scene, "Path guide")
        guides.hide_render = True
        curve = bpy.data.curves.new("Original move", "CURVE")
        curve.dimensions = "3D"
        line = curve.splines.new("POLY")
        frames = kit["film"]["frames"]
        line.points.add(len(frames) - 1)
        for p, frame in zip(line.points, frames):
            p.co = (*xyz(frame["eye"]), 1.0)
        guides.objects.link(bpy.data.objects.new("Original move", curve))
    if kit.get("guides"):
        set_guides(scene, kit["guides"])
    bpy.data.texts.new("Start here.txt").write(
        "Blender frame 1 is Studio frame 0. Jump to a Stop marker. "
        "The Walkthrough camera has position, angle and lens keys on every frame. "
        "The foot cue sheet is silent.\n"
        "To take a move back to GameBrain, see Return scan camera.py in this editor.\n" +
        ("Use Rendered view to see the Gaussian model. See CREDITS.txt for terms."
         if kit.get("scan") else "Leave camera view to see the path guide. Add your own set.") +
        ("\nSet guides are editable, non-rendering wire references. Walls are 2.4 m estimates. "
         "Lift rings show the interaction radius. Only camera motion returns to Studio."
         if kit.get("guides") else ""))
    return scene, kit


def build(target, mode):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if mode == ["scan"]:
        scene, kit = scan_camera()
    elif mode == ["sequence"]:
        edit = runpy.run_path(str(Path(__file__).with_name("sequence.py")))["edit"]
        scene = edit(make_set)
        kit = {}
    else:
        scene, kit = make_set(mode)
    scan = kit.get("scan")
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.object.select_all(action="DESELECT")
    if scene.camera:
        bpy.context.view_layer.objects.active = scene.camera
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.overlay.show_overlays = mode == ["scan"] and not scan
            space.region_3d.view_perspective = "CAMERA"
            space.shading.color_type = "TEXTURE"
            if scan:
                space.shading.type = "RENDERED"
    if mode == ["linked"]:
        write_set = runpy.run_path(str(Path(__file__).with_name("linked.py")))["write_set"]
        write_set(target, scene, kit)
    else:
        bpy.ops.wm.save_as_mainfile(filepath=target, compress=False, relative_remap=False)
    print("GameBrain Blender version: " + bpy.app.version_string)


args = sys.argv[sys.argv.index("--") + 1:]
build(args[0], args[1:])
