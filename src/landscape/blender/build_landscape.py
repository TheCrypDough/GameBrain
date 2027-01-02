"""Build an editable landscape in a fresh Blender background process."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def color(hex_rgb):
    def linear(byte):
        v = int(byte, 16) / 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(linear(hex_rgb[i:i + 2]) for i in (0, 2, 4))


def node(tree, kind, x, y):
    result = tree.nodes.new("ShaderNode" + kind)
    result.location = (x, y)
    return result


def atmosphere(scene, lighting):
    # The Generated coordinate on the world points from the camera to
    # the backdrop. Positive Z goes from the horizon toward the zenith.
    world = bpy.data.worlds.new("Landscape sky")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    tree = world.node_tree
    tree.nodes.clear()
    sky, horizon, beam, slope, strength = lighting
    coordinates = node(tree, "TexCoord", -820, 40)
    xyz = node(tree, "SeparateXYZ", -610, 40)
    amount = node(tree, "MapRange", -420, 40)
    amount.inputs["From Min"].default_value = -0.016
    amount.inputs["From Max"].default_value = 0.165
    mix = node(tree, "MixRGB", -175, 40)
    mix.inputs[1].default_value = (*color(horizon), 1)
    mix.inputs[2].default_value = (*color(sky), 1)
    background = node(tree, "Background", 50, 40)
    background.inputs[1].default_value = 0.86
    output = node(tree, "OutputWorld", 270, 40)
    link = tree.links.new
    link(coordinates.outputs["Generated"], xyz.inputs[0])
    link(xyz.outputs["Z"], amount.inputs[0])
    link(amount.outputs[0], mix.inputs[0])
    link(mix.outputs[0], background.inputs[0])
    link(background.outputs[0], output.inputs["Surface"])
    data = bpy.data.lights.new("Key light", "SUN")
    data.color = color(beam)
    data.angle = math.radians(1.6)
    data.energy = 4.5 * strength
    sun = bpy.data.objects.new("Key light", data)
    scene.collection.objects.link(sun)
    sun.location = (0, 0, 115)
    sun.rotation_euler = Vector((-0.61, -1, -slope)).to_track_quat("-Z", "Y").to_euler()


def water(scene, lead, surf):
    # Keep the exported water mesh at the same height. A moving bump
    # shader adds glints without changing the shoreline or camera clearance.
    mat = bpy.data.materials.new("Rippled water")
    if mat.node_tree is None:
        mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    space = node(tree, "TexCoord", -880, 0)
    noise = node(tree, "TexNoise", -620, 0)
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = 0.44
    noise.inputs["Detail"].default_value = 4
    noise.inputs["Roughness"].default_value = 0.54
    for frame in {1, scene.frame_end}:
        noise.inputs["W"].default_value = (lead + (frame - 1) / scene.render.fps) * 0.17
        if scene.frame_end > 1:
            noise.inputs["W"].keyframe_insert("default_value", frame=frame)
    waves = node(tree, "Bump", -325, 0)
    waves.inputs["Strength"].default_value = {"ripple": 0.17, "swell": 0.3, "breakers": 0.54}[surf]
    waves.inputs["Distance"].default_value = 0.38
    material = node(tree, "BsdfPrincipled", -80, 92)
    material.inputs["Base Color"].default_value = (*color("0c6672"), 1)
    material.inputs["Roughness"].default_value = 0.14
    material.inputs["IOR"].default_value = 1.333
    out = node(tree, "OutputMaterial", 260, 92)
    link = tree.links.new
    link(space.outputs["Object"], noise.inputs["Vector"])
    link(noise.outputs[0], waves.inputs["Height"])
    link(waves.outputs["Normal"], material.inputs["Normal"])
    link(material.outputs[0], out.inputs["Surface"])
    scene.objects["Water"].data.materials[0] = mat


def snow_motion(profile, seconds):
    """Integrate the same linear wind ramps as the Landscape sampler."""
    keys = profile["conditions"]["keyframes"]
    arc = profile["snow"]
    east = north = 0.0
    density = arc[0]
    for i, (left, right) in enumerate(zip(keys, keys[1:])):
        dt = min(seconds, right["at"]) - left["at"]
        if dt <= 0:
            break
        fraction = dt / (right["at"] - left["at"])
        for field in ("windEast", "windNorth"):
            distance = dt * (left[field] + (right[field] - left[field]) * fraction * 0.5)
            if field == "windEast":
                east += distance
            else:
                north += distance
        density = arc[i] + (arc[i + 1] - arc[i]) * fraction
    tail = max(0, seconds - keys[-1]["at"])
    return east + tail * keys[-1]["windEast"], north + tail * keys[-1]["windNorth"], density


def snow_mesh(seed):
    # The same fixed seeds as Landscape and Godot. Convert the field to
    # Blender's east, north, up coordinates, including the flutter axis.
    key = 9143

    def sample():
        nonlocal key
        key = (key * 1664525 + 1013904223) & 0xffffffff
        return key / 4294967296

    mesh = bpy.data.meshes.new("Snow seeds")
    points = []
    fields = {name: [] for name in ("Travel", "Phase", "Frequency", "Radius", "Threshold")}
    for _ in range(12288):
        x, y, z = (44 * sample() for _ in range(3))
        points.append((x + seed % 41, -z - seed % 31, y + seed % 37))
        phase, size, speed = sample(), sample(), sample()
        drift = 0.24 + 0.25 * size
        fields["Travel"].append((drift, drift, 0.76 + 0.91 * speed))
        fields["Phase"].append(tuple(phase * math.tau * f + offset for f, offset in
                                     ((1, 0), (1.35, math.pi / 2), (1.63, math.pi / 2))))
        fields["Frequency"].append(tuple((0.88 + 0.72 * size) * k for k in (1, 1.35, 1.63)))
        fields["Radius"].append(0.012 + 0.025 * size)
        fields["Threshold"].append(phase * 0.86)
    mesh.from_pydata(points, [], [])
    for name, values in fields.items():
        if isinstance(values[0], tuple):
            field = mesh.attributes.new(name, "FLOAT_VECTOR", "POINT")
            field.data.foreach_set("vector", [n for v in values for n in v])
        else:
            mesh.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", values)
    return mesh


def snowfall(scene, weather):
    """An editable point cloud, evaluated from the shot clock even after a cut."""
    if not weather or not weather.get("snow"):
        return
    field = bpy.data.objects.new("Snowfall", snow_mesh(weather["conditions"]["seed"]))
    scene.collection.objects.link(field)
    field.rotation_euler.z = math.radians(weather.get("bearing", 0))
    origin = Vector((weather.get("east", 0), weather.get("north", 0), weather.get("height", 0)))
    field.location = -(field.rotation_euler.to_matrix() @ origin)
    field.visible_shadow = False
    tree = bpy.data.node_groups.new("Snow on camera", "GeometryNodeTree")
    for side in ("INPUT", "OUTPUT"):
        tree.interface.new_socket(name="Geometry", in_out=side, socket_type="NodeSocketGeometry")
    for name in ("Flake size", "Amount", "Wind"):
        socket = tree.interface.new_socket(name=name, in_out="INPUT", socket_type="NodeSocketFloat")
        socket.min_value, socket.max_value, socket.default_value = 0, 4, 1

    field.modifiers.new("Snowfall", "NODES").node_group = tree

    def make(kind, column, row, label=""):
        n = tree.nodes.new(kind)
        n.location = (column * 200, row * 210)
        n.label = label
        return n

    def wire(inputs, args):
        for dst, src in zip(inputs, args):
            if isinstance(src, bpy.types.NodeSocket):
                tree.links.new(src, dst)
            else:
                dst.default_value = src

    def calc(op, column, row, *args, vector=False):
        n = make("ShaderNodeVectorMath" if vector else "ShaderNodeMath", column, row)
        n.operation = op
        wire([i for i in n.inputs if i.enabled], args)
        return next(o for o in n.outputs if o.enabled)

    def attribute(name, column, row, scalar=False):
        n = make("GeometryNodeInputNamedAttribute", column, row, name)
        n.data_type = "FLOAT" if scalar else "FLOAT_VECTOR"
        n.inputs["Name"].default_value = name
        return n.outputs["Attribute"]

    controls = make("NodeGroupInput", -1, 0).outputs
    # Regular keyframes on the weather controls, no handler or Python
    # driver needed when the creator opens or moves the saved project.
    tracks = [make("ShaderNodeValue", 0, 4 - i, name).outputs[0] for i, name in
              enumerate(("Clock", "East", "North", "Snow intensity"))]
    for frame in range(1, scene.frame_end + 1):
        time = weather["clock"] + (frame - 1) / scene.render.fps
        for out, value in zip(tracks, (time, *snow_motion(weather, time))):
            out.default_value = value
            out.keyframe_insert("default_value", frame=frame)
    clock, east, north, strength = tracks
    offset = make("ShaderNodeCombineXYZ", 2, 3, "Wind and descent")
    wire(offset.inputs, (calc("MULTIPLY", 1, 3, east, controls["Wind"]),
                         calc("MULTIPLY", 1, 2, north, controls["Wind"]),
                         calc("MULTIPLY", 1, 4, clock, -1)))
    travel = calc("MULTIPLY", 3, 3, attribute("Travel", 2, 2), offset.outputs[0], vector=True)
    speed = calc("SCALE", 2, 5, attribute("Frequency", 1, 5), clock, vector=True)
    phase = calc("ADD", 3, 5, speed, attribute("Phase", 2, 6), vector=True)
    flutter = calc("SINE", 4, 5, phase, vector=True)
    wobble = calc("MULTIPLY", 5, 5, flutter, (0.19, -0.19, 0.08), vector=True)
    start = make("GeometryNodeInputPosition", 3, 2).outputs["Position"]
    blown = calc("ADD", 4, 3, start, travel, vector=True)
    position = calc("ADD", 6, 4, blown, wobble, vector=True)
    active = make("GeometryNodeInputActiveCamera", 4, 2)
    lens = make("GeometryNodeObjectInfo", 5, 2, "Current shot")
    lens.transform_space = "RELATIVE"
    tree.links.new(active.outputs[0], lens.inputs["Object"])
    delta = calc("SUBTRACT", 7, 4, position, lens.outputs["Location"], vector=True)
    ray = calc("WRAP", 8, 4, delta, (22,) * 3, (-22,) * 3, vector=True)
    placed = calc("ADD", 9, 4, ray, lens.outputs["Location"], vector=True)
    distance = calc("LENGTH", 9, 2, ray, vector=True)

    def fade(value, low, high, column, row):
        n = make("ShaderNodeMapRange", column, row)
        n.interpolation_type = "SMOOTHSTEP"
        wire(n.inputs, (value, low, high, 0, 1))
        return n.outputs[0]

    amount = calc("MULTIPLY", 2, 0, strength, controls["Amount"])
    gate = calc("SUBTRACT", 4, 0, amount, attribute("Threshold", 3, -1, True))
    active_size = fade(gate, 0, 0.14, 5, 0)
    radius = calc("MULTIPLY", 7, -1, attribute("Radius", 6, -1, True), controls["Flake size"])
    volume = calc("MULTIPLY", 8, 0, active_size, radius)
    near = fade(distance, 0.6, 2.8, 10, 2)
    far = fade(distance, 22, 13, 10, 0)
    mask = calc("MULTIPLY", 11, 1, near, far)
    size = calc("MULTIPLY", 12, 0, volume, mask)
    points = make("GeometryNodeMeshToPoints", 13, 3, "Falling snow")
    wire(points.inputs, (controls["Geometry"], calc("GREATER_THAN", 12, 2, size, 0.0001), placed, size))
    flakes = make("GeometryNodeSetMaterial", 14, 3)
    material = bpy.data.materials.new("Fresh snow")
    material.diffuse_color = (0.86, 0.94, 1, 1)
    if material.node_tree is None:
        material.use_nodes = True
    paint = material.node_tree.nodes.get("Principled BSDF")
    paint.inputs["Base Color"].default_value = material.diffuse_color
    paint.inputs["Emission Color"].default_value = material.diffuse_color
    paint.inputs["Emission Strength"].default_value = 0.52
    wire(flakes.inputs, (points.outputs[0], True, material))
    tree.links.new(flakes.outputs[0], make("NodeGroupOutput", 15, 3).inputs[0])


def move_camera(camera, frame, mark, previous):
    yaw = math.radians(mark["heading"])
    pitch = math.radians(mark["pitch"])
    direction = Vector((math.sin(yaw) * math.cos(pitch),
                        math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
    orientation = direction.to_track_quat("-Z", "Y")
    if previous is not None and previous.dot(orientation) < 0:
        orientation.negate()
    camera.location = (mark["east"], mark["north"], mark["up"])
    camera.rotation_quaternion = orientation
    camera.data.lens = mark["lens"]
    camera.keyframe_insert("location", frame=frame)
    camera.keyframe_insert("rotation_quaternion", frame=frame)
    camera.data.keyframe_insert("lens", frame=frame)
    return orientation


def cameras(scene, tracks):
    # Markers switch whole cameras at the cut. Never interpolate between
    # the last pose of one shot and the first pose of another.
    view = next(ob for ob in scene.objects if ob.type == "CAMERA")
    view.data.sensor_fit = "HORIZONTAL"
    view.data.sensor_width = 36
    view.data.lens = tracks["overviewLens"]
    scene.camera = view
    if not tracks["frames"]:
        return
    unit = bpy.data.collections.new("Shots")
    scene.collection.children.link(unit)
    shot = 0
    for frame, mark in enumerate(tracks["frames"], start=1):
        if mark["shot"] != shot:
            shot = mark["shot"]
            title = f"Shot {shot:02}"
            camera = bpy.data.objects.new(title, view.data.copy())
            camera.data.name = title
            camera.data.clip_start = 0.075
            camera.data.clip_end = 2600
            camera.rotation_mode = "QUATERNION"
            unit.objects.link(camera)
            scene.timeline_markers.new(title, frame=frame).camera = camera
            previous = None
            if frame == 1:
                scene.camera = camera
        previous = move_camera(camera, frame, mark, previous)


def fresh_start(folder):
    # Blender 4.4 marks its bundled 3.6 startup file dirty on migration.
    # Limit the exception to the exact clean command in the extracted kit.
    args = sys.argv[1:]
    native = args[-2:] == ["--", "--studio"]
    prepare = folder / "private-scene.py"
    if native:
        # The installed Studio writer starts in a private temporary folder.
        # It supplies no file names, code or paths from the browser.
        args = args[:-2]
        prepare = folder.parents[1] / "blender" / "private-scene.py"
    clean = (
        bpy.app.background and bpy.app.factory_startup and not bpy.data.filepath
        and len(args) == 9
        and args[:6] == ["--background", "--factory-startup", "--disable-autoexec",
                         "--python-exit-code", "1", "--python"]
        and Path(args[6]).resolve() == prepare
        and args[7] == "--python" and Path(args[8]).resolve() == Path(__file__).resolve()
    )
    migrated = bpy.app.version[:2] == (4, 4) and bpy.data.version[:2] == (3, 6)
    if not clean or (bpy.data.is_dirty and not migrated):
        raise RuntimeError("Start a fresh Blender background process as described in README.md.")
    return native


def build(folder, compress=True):
    target = folder / "Landscape.blend"
    if target.exists() or target.is_symlink():
        raise FileExistsError("Landscape.blend already exists. Use a fresh export folder.")
    tracks = json.loads((folder / "cameras.json").read_text(encoding="utf-8"))
    if tracks["fps"] != 24 or len(tracks["frames"]) > 288:
        raise ValueError("Re-export the camera moves from Landscape.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Landscape"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "METERS"
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.max_bounces = 4
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
    scene.render.resolution_percentage = 100
    scene.render.fps, scene.render.fps_base = tracks["fps"], 1.0
    scene.frame_start, scene.frame_end = 1, max(1, len(tracks["frames"]))
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(folder / "Landscape.glb")):
        raise RuntimeError("The landscape geometry could not be imported.")
    cameras(scene, tracks)
    atmosphere(scene, tracks["lighting"])
    water(scene, tracks["clock"], tracks["surf"])
    snowfall(scene, tracks.get("weather"))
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
                space.shading.color_type = "VERTEX"
                space.overlay.show_overlays = False
    bpy.context.preferences.filepaths.save_version = 0
    if "FINISHED" not in bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=compress):
        raise RuntimeError("Could not save the editable Blender scene.")


if __name__ == "__main__":
    location = Path(__file__).resolve().parent
    if fresh_start(location):
        print("GameBrain Blender version:", bpy.app.version_string)
        build(Path.cwd(), compress=False)
    else:
        build(location)
