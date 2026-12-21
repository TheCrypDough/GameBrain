"""Build an editable scene from a Studio-generated Street set only."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def local(point):
    return Vector((point[0], -point[2], point[1]))


def color(hex_color):
    def linear(c):
        return c / 12.92 if c < 0.04045 else ((c + .055) / 1.055) ** 2.4

    return tuple(linear(int(hex_color[i:i + 2], 16) / 255) for i in (1, 3, 5))


def light(scene, preset):
    world = bpy.data.worlds.new("Harbor sky")
    scene.world = world
    if bpy.app.version < (5, 0, 0):
        world.use_nodes = True
    nodes = world.node_tree.nodes
    link = world.node_tree.links.new
    bg = nodes.get("Background")
    # Preserve the warm horizon and the cool bounce from the upper sky.
    coords = nodes.new("ShaderNodeTexCoord")
    separate = nodes.new("ShaderNodeSeparateXYZ")
    height = nodes.new("ShaderNodeMath")
    height.operation = "MULTIPLY"
    height.inputs[1].default_value = 1.68
    link(coords.outputs["Generated"], separate.inputs[0])
    link(separate.outputs["Z"], height.inputs[0])
    sky = nodes.new("ShaderNodeValToRGB")
    sky.color_ramp.elements[0].color = (*color(preset["horizon"]), 1)
    sky.color_ramp.elements[1].color = (*color(preset["zenith"]), 1)
    link(height.outputs[0], sky.inputs[0])
    link(sky.outputs[0], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = preset["fill"] * .83
    for mat in bpy.data.materials:
        if mat.name.startswith("Lantern") and mat.node_tree:
            for node in mat.node_tree.nodes:
                if node.type == "EMISSION":
                    node.inputs["Strength"].default_value = 3.9
    bpy.ops.object.light_add(type="SUN", location=(-42, 24, 54))
    sun = bpy.context.object
    sun.name = "Sun over the harbor"
    sun.data.energy = preset["strength"] * 1.62
    sun.data.angle = .08
    sun.data.color = color(preset["sun"])
    sun.rotation_euler = (-sun.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.mesh.primitive_plane_add(size=665, location=(0, 0, -2.6))
    sea = bpy.context.object
    sea.name = "Sea"
    mat = bpy.data.materials.new("Bay water")
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True
    mat.diffuse_color = (*color(preset["water"]), 1)
    tree = mat.node_tree
    surf = tree.nodes.get("Principled BSDF")
    surf.inputs["Base Color"].default_value = mat.diffuse_color
    surf.inputs["Roughness"].default_value = .28
    tex = tree.nodes.new("ShaderNodeTexCoord")
    scale = tree.nodes.new("ShaderNodeVectorMath")
    scale.operation = "MULTIPLY"
    scale.inputs[1].default_value = (.12, .97, 1)
    tree.links.new(tex.outputs["Object"], scale.inputs[0])
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = 1.2
    noise.inputs["Detail"].default_value = 2.5
    for frame, value in [(1, .1), (288, 1.7)]:
        noise.inputs["W"].default_value = value
        noise.inputs["W"].keyframe_insert("default_value", frame=frame)
    tree.links.new(scale.outputs[0], noise.inputs[0])
    ripple = tree.nodes.new("ShaderNodeBump")
    ripple.inputs["Strength"].default_value = .58
    ripple.inputs["Distance"].default_value = .23
    tree.links.new(noise.outputs["Fac"], ripple.inputs["Height"])
    tree.links.new(ripple.outputs["Normal"], surf.inputs["Normal"])
    sea.data.materials.append(mat)


def lanterns(plan):
    if plan["settings"]["time"] == "morning":
        return
    night = plan["settings"]["time"] == "blue"
    points = [(local(p), 89 if night else 14) for p in plan["geometry"]["lanterns"]]
    points.append((Vector((0, 36.92, plan["beacon"]["y"] + 13)), 205 if night else 94))
    collection = bpy.data.collections.new("Practical lights")
    bpy.context.scene.collection.children.link(collection)
    for position, watts in points:
        bulb = bpy.data.lights.new("Glow", type="POINT")
        bulb.energy = watts
        bulb.color = color("#ffb259")
        bulb.shadow_soft_size = .41
        obj = bpy.data.objects.new("Lamp", bulb)
        collection.objects.link(obj)
        obj.location = position - Vector((0, 0, .42))


def cameras(scene, film):
    # Re-key the imported cameras from exact frame centres. Blender frame
    # one is Studio frame zero. Use the explicit vertical angle at 16:9.
    for index, shot in enumerate(film["shots"]):
        camera = scene.objects["Camera_0" + str(index + 1)]
        camera.animation_data_clear()
        camera.rotation_mode = 'QUATERNION'
        camera.data.sensor_fit = "VERTICAL"
        camera.data.sensor_height = 24
        camera.data.angle_y = math.radians(film["frames"][shot["start"]]["fov"])
        scene.timeline_markers.new(shot["name"], frame=shot["start"] + 1).camera = camera
        if index == 0:
            scene.camera = camera
        last = None
        for i in range(shot["start"], shot["end"]):
            pose = film["frames"][i]
            camera.location = local(pose["eye"])
            q = (local(pose["look"]) - camera.location).to_track_quat('-Z', 'Y')
            if last and last.dot(q) < 0:
                q.negate()
            camera.rotation_quaternion = q
            last = q
            camera.keyframe_insert(data_path="location", frame=i + 1)
            camera.keyframe_insert(data_path="rotation_quaternion", frame=i + 1)


def build(target):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Market street"
    scene.unit_settings.system = "METRIC"
    scene.render.engine = "CYCLES"
    scene.render.use_sequencer = False
    scene.render.filepath = "//Street renders/Frame-"
    scene.cycles.max_bounces = 5
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.resolution_percentage = 100
    scene.render.fps, scene.render.fps_base = 24, 1
    scene.frame_start, scene.frame_end = 1, 288
    source = Path("street.json").read_text(encoding="utf8")
    plan = json.loads(source)
    bpy.ops.import_scene.gltf(filepath=str(Path("street.glb").resolve()), import_pack_images=True)
    light(scene, plan["lighting"])
    lanterns(plan)
    cameras(scene, plan["film"])
    bpy.data.texts.new("street.json").write(source)
    # Establish // before a strip can remember its initial directory.
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=False, relative_remap=False)
    editor = scene.sequence_editor_create()
    tracks = editor.strips if hasattr(editor, "strips") else editor.sequences
    strip = tracks.new_sound("Market score", "//music.wav", 1, 1)
    strip.sound.pack()
    if not strip.sound.packed_file or strip.sound.packed_file.data != Path("music.wav").read_bytes():
        raise RuntimeError("The score must travel inside the scene.")
    scene.sync_mode = "AUDIO_SYNC"
    scene.frame_set(1)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = scene.camera
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.overlay.show_overlays = False
            space.region_3d.view_perspective = "CAMERA"
            space.shading.color_type = "TEXTURE"
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=False, relative_remap=False)
    print("GameBrain Blender version: " + bpy.app.version_string)


build(sys.argv[sys.argv.index("--") + 1])
