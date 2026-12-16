"""Build Last Train, an original camera and staging exercise for GameBrain.

Use Blender in background mode with factory startup. Supply a new .blend
destination after --. The clock, suitcase and train need no external assets.
"""

from math import cos, pi, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def finish(name, rgb, glow=0, metal=0):
    material = bpy.data.materials.new(name)
    if not material.node_tree:
        material.use_nodes = True
    node = material.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = (*rgb, 1)
    node.inputs["Roughness"].default_value = 0.39
    node.inputs["Metallic"].default_value = metal
    if glow:
        node.inputs["Emission Color"].default_value = (*rgb, 1)
        node.inputs["Emission Strength"].default_value = glow
    return material


def part(name, mesh, xyz, material, edge=0):
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.location = xyz
    if edge:
        bevel = obj.modifiers.new("Painted edge", "BEVEL")
        bevel.width = edge
        bevel.segments = 3
    return obj


def box(name, xyz, size, material, edge=0):
    mesh = bpy.data.meshes.new(name)
    x, y, z = (s / 2 for s in size)
    mesh.from_pydata([(a, b, c) for c in (-z, z) for a in (-x, x) for b in (-y, y)], [],
                     [(0, 1, 3, 2), (4, 6, 7, 5), (0, 2, 6, 4), (2, 3, 7, 6), (3, 1, 5, 7), (1, 0, 4, 5)])
    return part(name, mesh, xyz, material, edge)


def disk(name, xyz, radius, depth, material):
    mesh = bpy.data.meshes.new(name)
    ring = [(radius * cos(i * pi / 32), radius * sin(i * pi / 32)) for i in range(64)]
    sides = [(i, i + 64, (i + 1) % 64 + 64, (i + 1) % 64) for i in range(64)]
    mesh.from_pydata([(x, y, z) for y in (-depth / 2, depth / 2) for x, z in ring], [],
                     [tuple(range(64)), tuple(reversed(range(64, 128))), *sides])
    return part(name, mesh, xyz, material, 0.008)


def sign(text, xyz, size, material):
    font = bpy.data.curves.new(text, "FONT")
    font.body = text
    font.size = size
    font.align_x = font.align_y = "CENTER"
    obj = part(text, font, xyz, material)
    obj.rotation_euler.x = pi / 2
    return obj


def light(name, xyz, target, size, power, tint):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.color, data.shape, data.size = power, tint, "DISK", size
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = xyz
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


path = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
if path.suffix != ".blend" or path.exists():
    raise ValueError("Supply a new .blend destination.")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Scene"
scene.frame_start, scene.frame_end = 1, 72
scene.render.fps = 24
scene.world = bpy.data.worlds.new("Dawn")
scene.world.color = (0.09, 0.17, 0.28)

ink = finish("Black enamel", (0.009, 0.018, 0.032), metal=0.25)
blue = finish("Night train", (0.02, 0.18, 0.22), metal=0.35)
iron = finish("Steel", (0.05, 0.09, 0.12), metal=0.52)
brass = finish("Brass", (0.75, 0.39, 0.09), metal=0.62)
amber = finish("Warm glass", (1, 0.49, 0.12), 2.4)
ivory = finish("Opal glass", (1, 0.78, 0.46), 2.6)
cream = finish("Old paper", (0.95, 0.78, 0.48))
red = finish("Vermilion", (0.66, 0.023, 0.012))
leather = finish("Leather", (0.13, 0.025, 0.009))
paving = finish("Wet basalt", (0.045, 0.088, 0.12), metal=0.12)
sun = finish("Platform line", (0.97, 0.48, 0.035))

# Tiles and a continuous safety line lead the eye to the clock.
box("Platform", (0, -2, -0.2), (24, 9, 0.29), ink)
for x in range(-5, 6):
    for y in range(-6, 3):
        box("Tile", (x * 1.6, y - 0.05, -0.045), (1.59, 0.99, 0.09), paving, 0.008)
box("Edge", (0, 1.76, 0.008), (19, 0.15, 0.016), sun)
for i in range(-20, 22):
    box("Mark", (i * 0.4, 2.12, 0.008), (0.16, 0.10, 0.015), cream)

# The last carriage departs. The short camera exercise catches the start.
carriage = bpy.data.objects.new("The last carriage", None)
scene.collection.objects.link(carriage)
box("Wall across tracks", (0, 8.3, 1.6), (40, 0.4, 12), blue)
for i in range(-5, 8):
    box("Arch", (i * 2.5, 8, 2), (0.18, 0.36, 8), iron)
    box("Station light", (i * 2.5 + 1.15, 7.92, 2.6), (1.68, 0.07, 0.06), ivory)
car = [box("Carriage", (-6.3, 4.5, 1.46), (15.7, 3.2, 4.6), blue, 0.28),
       box("Roof", (-6.3, 4.5, 3.77), (15.8, 3.23, 0.33), ink, 0.15),
       box("Trim", (-6.3, 2.888, 0.9), (15.25, 0.05, 0.075), cream),
       box("Trim", (-6.3, 2.888, 0.76), (15.25, 0.05, 0.03), brass)]
for i in range(8):
    x = 0.54 - 1.89 * i
    car.append(box("Window ring", (x, 2.86, 2.05), (1.56, 0.2, 1.62), ink, 0.097))
    car.append(box("Sleeping car", (x, 2.76, 2.05), (1.36, 0.08, 1.41), amber, 0.04))
    car.append(box("Blind", (x, 2.69, 2.62), (1.39, 0.05, 0.28 + 0.2 * (i % 3)), leather, 0.015))
    car.append(box("Window rail", (x, 2.69, 1.76), (1.42, 0.06, 0.05), brass))
for obj in car:
    obj.parent = carriage
for frame, x in [(1, 0), (72, -13)]:
    carriage.location.x = x
    carriage.keyframe_insert(data_path="location", frame=frame)

# The single red case and torn ticket are the foreground subject.
case = -0.95
box("Lost luggage", (case, -0.64, 0.64), (1.78, 0.67, 1.25), red, 0.12)
for x in (case - 0.57, case + 0.57):
    box("Luggage strap", (x, -0.64, 0.64), (0.135, 0.70, 1.285), leather, 0.035)
    box("Buckle", (x, -1.006, 0.87), (0.19, 0.055, 0.18), brass, 0.018)
    disk("Catch", (x, -1.045, 0.87), 0.035, 0.018, leather)
for x in (case - 0.23, case + 0.23):
    box("Grip", (x, -0.64, 1.35), (0.065, 0.11, 0.19), brass, 0.015)
box("Handle", (case, -0.64, 1.45), (0.52, 0.115, 0.10), leather, 0.04)
box("Ticket", (case + 0.21, -1.025, 0.99), (0.29, 0.022, 0.49), cream, 0.008).rotation_euler.y = -0.31
box("Stripe", (case + 0.25, -1.04, 0.87), (0.29, 0.013, 0.061), blue).rotation_euler.y = -0.31

# Place the station clock close to the right edge of the original shot.
cx, cz = 3.62, 2.88
box("Clock post", (cx, 0.62, 1.44), (0.22, 0.24, 3.08), iron, 0.04)
box("Foot", (cx, 0.62, 0.22), (0.45, 0.48, 0.44), ink, 0.04)
disk("Clock rim", (cx, 0.38, cz), 0.82, 0.35, ink)
disk("Gold rim", (cx, 0.18, cz), 0.75, 0.07, brass)
disk("Face", (cx, 0.13, cz), 0.71, 0.06, ivory)
for i in range(12):
    a = pi * i / 6
    box("Tick", (cx + 0.58 * sin(a), 0.09, cz + 0.58 * cos(a)),
        (0.046, 0.04, 0.15 if i % 3 == 0 else 0.10), ink).rotation_euler.y = a
for a, length in [(0.21, 0.53), (-1.04, 0.37)]:
    box("Hand", (cx + length * sin(a) / 2, 0.055, cz + length * cos(a) / 2),
        (0.06, 0.035, length), ink).rotation_euler.y = a
disk("Pin", (cx, 0.02, cz), 0.068, 0.05, red)
box("Post", (-4.26, 0.89, 3), (0.28, 0.34, 6), iron, 0.04)
box("Wayfinding", (-3.21, 0.44, 3.13), (2.76, 0.16, 0.75), ink, 0.06)
sign("NORTH   /   7", (-3.21, 0.34, 3.13), 0.36, ivory)

light("Skylight", (0, -1.1, 6.6), (0, 0, 0), 7, 820, (0.49, 0.74, 1))
light("Cabin", (-1.65, 2.53, 2.23), (-1, -0.6, 0.3), 2.3, 410, (1, 0.40, 0.1))
light("Station lamp", (-3.3, -3.0, 3.5), (case, -0.5, 0.5), 2.3, 340, (1, 0.72, 0.45))
light("Clock light", (5.1, -1.7, 4), (cx, 0, 2), 2.7, 275, (0.4, 0.83, 1))
camera = bpy.data.objects.new("Platform camera", bpy.data.cameras.new("Lens"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.location = (2.0, -9.25, 2.98)
camera.rotation_euler = (Vector((0, 0, 1.55)) - camera.location).to_track_quat("-Z", "Y").to_euler()
for frame, mm in [(1, 50), (6, 32), (72, 32)]:
    camera.data.lens = mm
    camera.data.keyframe_insert(data_path="lens", frame=frame)
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=False)
print("GameBrain Blender version:", bpy.app.version_string)
