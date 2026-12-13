"""Bake a validated GameBrain shot list and its verified scenery into an independent Blender file."""
import json
import math
from pathlib import Path
import runpy
import sys

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def helper(name):
    # Use only Studio's installed helpers. No code from an environment kit.
    return runpy.run_path(str(Path(__file__).with_name(name)))


def model(root, name):
    path = root / name
    if path.parent != root or path.suffix != ".glb" or path.name != name:
        raise ValueError("Invalid scenery model.")
    with path.open("rb") as file:
        header = file.read(20)
        length = int.from_bytes(header[12:16], "little")
        if header[:4] != b"glTF" or header[16:] != b"JSON" or length > path.stat().st_size - 20:
            raise ValueError("Expected an embedded glTF model.")
        data = json.loads(file.read(length))
        if any("uri" in item for key in ("buffers", "images") for item in data.get(key, [])):
            raise ValueError("Scenery must be self contained.")
    return path


def scenery(root, spec):
    if not (root / "geography.json").exists():
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 15.8, spec["water"] - .06))
        sand = bpy.context.object
        sand.name = "Sandbar"
        sand.dimensions = (55.8, 5, .85)
        material = bpy.data.materials.new("Sand")
        material.diffuse_color = (.32, .248, .15, 1)
        sand.data.materials.append(material)
        return
    geo = read(root / "geography.json")
    city = geo.get("city") or {}
    names = ["district.glb" if city and not city.get("chunks") else "terrain.glb"]
    for tiles in ((geo.get("landscape") or {}).get("neighbors"), city.get("chunks"),
                  (city.get("streets") or {}).get("models")):
        names.extend(t["model"] for t in tiles or [])
    for name in names:
        if bpy.ops.import_scene.gltf(filepath=str(model(root, name))) != {"FINISHED"}:
            raise ValueError("Scenery could not be opened.")
    if geo.get("foliage"):
        helper("import-foliage.py")["add_foliage"](read(root / "foliage.json"))
    if geo.get("traffic"):
        model(root, "traffic.glb")
        times = [(i, row["traffic"]) for i, row in enumerate(spec["frames"], 1)]
        helper("import-traffic.py")["add_traffic"](root, geo, times)


def cameras(scene, spec):
    crew = bpy.data.collections.new("Camera crew")
    scene.collection.children.link(crew)
    for index, start in enumerate(spec["cuts"]):
        plan = spec["sequence"]["shots"][index]["plan"]
        name = f'{index + 1:02} · {plan["move"].title()}'
        lens = bpy.data.cameras.new(name)
        lens.sensor_fit = "VERTICAL"
        lens.sensor_height = 24
        lens.lens = 12 / math.tan(math.radians(59) / 2)
        lens.clip_start, lens.clip_end = .12, 6500
        camera = bpy.data.objects.new(name, lens)
        crew.objects.link(camera)
        scene.timeline_markers.new(name, frame=start).camera = camera
        if index == 0:
            scene.camera = camera
        camera.rotation_mode = "QUATERNION"
        last = None
        for frame in range(start, start + plan["duration"] * spec["fps"]):
            row = spec["frames"][frame - 1]
            eye = Vector(row["eye"])
            rotation = (Vector(row["target"]) - eye).to_track_quat("-Z", "Y")
            if last and rotation.dot(last) < 0:
                rotation.negate()
            last = rotation
            camera.location = eye
            camera.rotation_quaternion = rotation
            camera.keyframe_insert(data_path="location", frame=frame)
            camera.keyframe_insert(data_path="rotation_quaternion", frame=frame)


def launch_buoy(spec):
    bpy.ops.mesh.primitive_cube_add(size=1)
    buoy = bpy.context.object
    buoy.name = "Launch buoy"
    buoy.data.transform(Matrix.Diagonal((1.02, 1.52, .49, 1)))
    paint = bpy.data.materials.new("Signal orange")
    paint.diffuse_color = (.72, .17, .047, 1)
    buoy.data.materials.append(paint)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=.04, depth=1.25, location=(0, 0, .74))
    bpy.context.object.parent = buoy
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=.15, location=(0, 0, 1.3))
    bpy.context.object.parent = buoy
    for i, row in enumerate(spec["frames"], 1):
        z, pitch, roll = row["buoy"]
        buoy.location = (*spec["buoy"], z)
        buoy.rotation_euler = (pitch, roll, 0)
        buoy.keyframe_insert(data_path="location", frame=i)
        buoy.keyframe_insert(data_path="rotation_euler", frame=i)


def sea_surface(spec):
    # Resolve short waves near launch. Taper displacement at the edge of the detailed grid.
    span = min(64, spec["span"])
    axis = [-13000] + [(i / 128 - .5) * span for i in range(129)] + [13000]
    n = len(axis)
    vertices = [(x, y, 0) for y in axis for x in axis]
    faces = [(i, i+1, i+n+1, i+n) for i in range(n*(n-1)) if i % n < n-1]
    mesh = bpy.data.meshes.new("Swell at launch")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    sea = bpy.data.objects.new("Water · swell and current", mesh)
    bpy.context.scene.collection.objects.link(sea)
    sea.location = (*spec["origin"], spec["water"])
    sea.shape_key_add(name="Still water")
    for band, wave in enumerate(spec["waves"]):
        for j, trig in enumerate((math.sin, math.cos)):
            key = sea.shape_key_add(name=f'Band {band + 1} · {trig.__name__}', from_mix=False)
            key.slider_min, key.slider_max = -4, 4
            for i, (x, y, _) in enumerate(vertices):
                fade = min(1, max(0, 5 - 10 * max(abs(x), abs(y)) / span))
                phase = wave["waveNumber"] * (wave["east"] * x + wave["north"] * y) + wave["phase"]
                key.data[i].co.z = fade * trig(phase)
            for frame, row in enumerate(spec["frames"], 1):
                key.value = row["swell"][band * 2 + j]
                key.keyframe_insert(data_path="value", frame=frame)
    return sea


def atmosphere(scene, spec):
    bpy.ops.object.light_add(type="SUN", rotation=(.79, -.43, -.58))
    sun = bpy.context.object.data
    sun.angle = .08
    sun.color = (1, .84, .66)
    scene.world = bpy.data.worlds.new("Forecast")
    scene.world.use_nodes = True
    sky = scene.world.node_tree.nodes.get("Background").inputs["Color"]

    sea = sea_surface(spec)
    material = bpy.data.materials.new("Inlet")
    sea.data.materials.append(material)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    surface = nodes.get("Principled BSDF")
    surface.inputs["Base Color"].default_value = (.008, .084, .116, 1)
    surface.inputs["Roughness"].default_value = .21
    surface.inputs["Metallic"].default_value = .32
    bump = nodes.new("ShaderNodeBump")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = .36
    noise.inputs["Detail"].default_value = 5
    mapping = nodes.new("ShaderNodeMapping")
    coords = nodes.new("ShaderNodeTexCoord")
    for i, node in enumerate((bump, noise, mapping, coords), 1):
        node.location = (-260 * i, 0)
    link(coords.outputs["Object"], mapping.inputs["Vector"])
    link(mapping.outputs["Vector"], noise.inputs["Vector"])
    link(noise.outputs["Fac"], bump.inputs["Height"])
    link(bump.outputs["Normal"], surface.inputs["Normal"])

    # Editable lighting and surface approximation driven by each take's forecast.
    for frame, row in enumerate(spec["frames"], 1):
        wet = min(1, row["rain"] / 46)
        haze = min(1, 450 / row["visibility"])
        sun.energy = 4.6 - 3.6 * wet
        sun.keyframe_insert(data_path="energy", frame=frame)
        sky.default_value = (.39 + .12 * haze, .59 - .09 * wet, .86 - .27 * wet, 1)
        sky.keyframe_insert(data_path="default_value", frame=frame)
        for socket, value in ((mapping.inputs["Location"], (-row["driftEast"], -row["driftNorth"], 0)),
                              (noise.inputs["W"], row["time"] * .34),
                              (bump.inputs["Distance"], min(1.7, row["waveHeight"] * .9))):
            socket.default_value = value
            socket.keyframe_insert(data_path="default_value", frame=frame)


def build(spec, root, target):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "GameBrain sequence"
    scene.unit_settings.system = "METRIC"
    scene.render.fps = spec["fps"]
    scene.render.fps_base = 1
    scene.frame_start, scene.frame_end = 1, len(spec["frames"])
    frame = spec["sequence"]["shots"][0]["plan"]["frame"]
    sizes = {"wide": (1280, 720), "tall": (720, 1280), "square": (960, 960)}
    scene.render.resolution_x, scene.render.resolution_y = sizes[frame]
    scene.render.resolution_percentage = 100
    scenery(root, spec)
    launch_buoy(spec)
    atmosphere(scene, spec)
    cameras(scene, spec)
    scene.frame_set(1)
    scene["GameBrain source"] = spec["fingerprint"]
    bpy.data.texts.new("GameBrain sequence.json").write(json.dumps(spec["sequence"], indent=2))
    notes = [spec.get("credit"), spec.get("rights")]
    if (root / "terrain-credits.txt").exists():
        notes.append((root / "terrain-credits.txt").read_text(encoding="utf-8"))
    bpy.data.texts.new("Credits.txt").write("\n".join(filter(None, notes)))
    bpy.ops.file.pack_all()
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.clip_end = 6500
            area.spaces.active.region_3d.view_perspective = "CAMERA"
            area.spaces.active.shading.color_type = "TEXTURE"
    bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=False)
    print("GameBrain Blender version: " + bpy.app.version_string)


request, directory, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
build(read(request), directory, output)
