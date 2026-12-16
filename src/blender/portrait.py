"""A private screen test. Only import the GLB created by the portrait worker."""
from pathlib import Path
import math
import sys

import bpy
from mathutils import Vector


def look_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def material(name, color, intensity=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    if mat.node_tree is None:
        mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = 0.72
    if intensity:
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = intensity
    return mat


def area(name, location, strength, color, size, focus=(0, 0, 2)):
    light = bpy.data.lights.new(name, "AREA")
    light.color = color
    light.energy = strength
    light.shape = "DISK"
    light.size = size
    lamp = bpy.data.objects.new(name, light)
    set_collection.objects.link(lamp)
    lamp.location = location
    look_at(lamp, focus)


def block(name, location, size, mat, angle=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    part = bpy.context.object
    part.name = name
    part.dimensions = size
    part.rotation_euler.y = angle
    part.data.materials.append(mat)
    move_to_set(part)


def move_to_set(obj):
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    set_collection.objects.link(obj)


def lens(name, location, focus, mm):
    data = bpy.data.cameras.new(name)
    data.lens = mm
    camera = bpy.data.objects.new(name, data)
    set_collection.objects.link(camera)
    camera.location = location
    look_at(camera, focus)
    data.dof.use_dof = True
    data.dof.focus_distance = (camera.location - Vector((0, -.48, 2.1))).length
    data.dof.aperture_fstop = .9
    data.dof.aperture_blades = 8
    return camera


source, dest = map(Path, sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Night watch"
scene.render.fps = 24
scene.render.fps_base = 1
scene.frame_start = 1
scene.frame_end = 96
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.engine = "CYCLES"
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.view_settings.view_transform = "AgX"
scene.world = bpy.data.worlds.new("Blue hour")
scene.world.color = (.084, .132, .24)

if bpy.ops.import_scene.gltf(filepath=str(source), import_pack_images=True) != {"FINISHED"}:
    raise RuntimeError("Could not import the portrait")
actor = bpy.data.objects.get("Portrait")
head = bpy.data.objects.get("Head")
if not actor or not head or not head.animation_data:
    raise RuntimeError("The performance tracks are missing")
# Leave "Portrait" free for the camera selector used by the shot editor.
actor.name = "Character"
# glTF starts at t=0. Put that first sample on Blender frame 1.
for action in bpy.data.actions:
    if hasattr(action, "layers") and action.layers:
        curves = [curve for layer in action.layers for strip in layer.strips
                  for bag in strip.channelbags for curve in bag.fcurves]
    else:
        curves = list(action.fcurves)
    for curve in curves:
        for key in curve.keyframe_points:
            key.co.x += 1
            key.handle_left.x += 1
            key.handle_right.x += 1
        curve.update()
scene.frame_set(1)
first = head.matrix_world.copy()
scene.frame_set(21)
if first == head.matrix_world:
    raise RuntimeError("The character did not move")
scene.frame_set(1)
set_collection = bpy.data.collections.new("Studio")
scene.collection.children.link(set_collection)
back = material("Glass", (.013, .065, .127), .64)
steel = material("Frames", (.008, .018, .044))
sea = material("Distant sea", (.019, .087, .122), .36)
gold = material("Pier lights", (1, .31, .063), 5.6)
cold = material("Mast lights", (.18, .69, .96), 4.8)
block("Sky", (0, 7, 3), (50, .2, 16), back)
block("Water", (0, 6.6, .29), (40, .25, 3.4), sea)
for i in range(-5, 6):
    block("Window", (.2 + 2.38*i, 2.4, 2), (.106, .22, 9), steel, -.16)
for z in (.35, 3.64):
    block("Beam", (0, 2.4, z), (30, .29, .162), steel)
for i in range(32):
    x = -8.6 + i*.568 + math.cos(4*i)*.16
    z = 1.73 + .09*math.sin(5*i) + (.64 if i % 5 == 0 else 0)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=.028+.013*(i % 4), location=(x, 6.34, z))
    light = bpy.context.object
    light.name = "Harbor"
    light.data.materials.append(gold if i % 3 else cold)
    move_to_set(light)
    if i % 3 == 1:
        block("Reflection", (x, 6.33, 1.33), (.022, .02, .13), gold)
# The profile lens sees the starboard side of the cabin. Extend the view
# past the last window so its leading space still reads as open water.
block("Side sky", (5.9, 0, 3), (.2, 18, 16), back)
block("Side water", (5.66, 0, .29), (.2, 18, 3.4), sea)
block("Outer frame", (3.7, -1.24, 2), (.18, .09, 8), steel)
for i, y in enumerate([.45, .79, 1.21, 1.56, 1.7, 2.45, 3.6, 3.75]):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8,
        radius=.036 if i % 3 else .06, location=(5.4, y, 1.85 + .16 * math.sin(i * 4)))
    bulb = bpy.context.object
    bulb.name = "Buoy light"
    bulb.data.materials.append(gold if i % 3 else cold)
    move_to_set(bulb)

area("Softbox", (-3.3, -4.2, 5.34), 518, (1, .728, .486), 3.4)
area("Fill", (3.6, -2.7, 3.1), 197, (.45, .67, 1), 3.3)
area("Daybreak", (-3.5, 1, 3.5), 482, (1, .393, .112), 1.53)
area("Rim", (2.4, 1.65, 3.11), 662, (.24, .81, 1), 1.64)
lens("Profile", (-7, -2.4, 2.3), (0, 0, 1.94), 78)
lens("Portrait", (2.47, -7.72, 2.54), (0, 0, 1.93), 46)
scene.camera = lens("Close", (1.81, -6.47, 2.45), (-.21, 0, 2.02), 56)
scene.frame_set(1)
bpy.ops.object.select_all(action="DESELECT")
actor.select_set(True)
bpy.context.view_layer.objects.active = actor
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(dest), compress=False)
print("GameBrain Blender version:", bpy.app.version_string)
