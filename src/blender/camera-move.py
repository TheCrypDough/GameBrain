"""Build an editable Studio move from local numeric geometry and samples."""
import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def linear(v):
    x = v / 255.0
    return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4


def colour(rgb):
    return tuple(map(linear, rgb)) + (1,)


def geometry(scene, item):
    data = bpy.data.meshes.new(item["name"])
    data.from_pydata(item["vertices"], [], item["faces"])
    data.update()
    colours = data.color_attributes.new(name="Swatch", type='FLOAT_COLOR', domain='CORNER')
    for poly, rgb in zip(data.polygons, item["colours"]):
        value = colour(rgb)
        for i in poly.loop_indices:
            colours.data[i].color = value
    mat = bpy.data.materials.new(item["name"])
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    vertex = tree.nodes.new('ShaderNodeVertexColor')
    vertex.layer_name = "Swatch"
    vertex.location = (-350, 0)
    emission = tree.nodes.new('ShaderNodeEmission')
    output = tree.nodes.new('ShaderNodeOutputMaterial')
    output.location = (240, 0)
    tree.links.new(vertex.outputs["Color"], emission.inputs["Color"])
    tree.links.new(emission.outputs[0], output.inputs["Surface"])
    data.materials.append(mat)
    obj = bpy.data.objects.new(item["name"], data)
    scene.collection.objects.link(obj)
    return obj


def create(spec, target):
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    scene = bpy.context.scene
    scene.name = "Camera rehearsal"
    data, world = spec["data"], spec["world"]
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x, scene.render.resolution_y = spec["size"]
    scene.render.resolution_percentage = 100
    scene.render.fps, scene.render.fps_base = data["fps"], 1
    scene.frame_start, scene.frame_end = 1, len(data["samples"])
    scene.render.filepath = "//frames/guide-"
    scene.render.image_settings.file_format = 'PNG'
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.color = colour(world["sky"][1])[:3]
    scene.unit_settings.system = 'METRIC'
    objects = {item["name"]: geometry(scene, item) for item in world["objects"] if item["faces"]}
    subject = objects.get("Subject")
    aim = bpy.data.objects.new("Look at", None)
    aim.empty_display_type = 'SPHERE'
    aim.empty_display_size = .09
    scene.collection.objects.link(aim)
    lens = bpy.data.cameras.new("MoveCamera")
    lens.sensor_fit, lens.sensor_width = 'HORIZONTAL', data["sensorWidth"]
    lens.clip_start, lens.clip_end = .055, 400
    camera = bpy.data.objects.new("MoveCamera", lens)
    camera.rotation_mode = 'QUATERNION'
    scene.collection.objects.link(camera)
    scene.camera = camera
    for i, mark in enumerate(spec["marks"]):
        scene.timeline_markers.new("Key %02d" % (i + 1), frame=mark + 1)
    last = None
    for sample in data["samples"]:
        index = sample["frame"]
        frame = index + 1
        camera.location = sample["eye"]
        aim.location = sample["aim"]
        rotation = (aim.location - camera.location).to_track_quat('-Z', 'Y')
        if last and rotation.dot(last) < 0:
            rotation.negate()
        camera.rotation_quaternion = rotation
        last = rotation
        lens.lens = sample["lens"]
        aim.keyframe_insert(data_path="location", frame=frame)
        camera.keyframe_insert(data_path="location", frame=frame)
        camera.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        lens.keyframe_insert(data_path="lens", frame=frame)
        if subject:
            subject.location = sample["subject"]
            subject.rotation_euler.z = world["heading"][index]
            subject.keyframe_insert(data_path="location", frame=frame)
            subject.keyframe_insert(data_path="rotation_euler", frame=frame)
    scene.frame_set(1)
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.shading.color_type = 'VERTEX'
            space.shading.light = 'FLAT'
            space.overlay.show_overlays = False
            space.region_3d.view_perspective = 'CAMERA'
    bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=False)
    print("GameBrain Blender version: " + bpy.app.version_string)


source, target = sys.argv[sys.argv.index("--") + 1:]
create(json.loads(Path(source).read_text(encoding="utf8")), target)
