"""Editable, original clockwork miniatures for the A Borrowed Hour storyboard.

Run explicitly in a fresh Blender background session. Packs the sound from the
original tour movie or an explicitly supplied mix. Geometry, motion and light
are built here. No project, renderer, extension or network is needed to edit.
"""

import argparse
from hashlib import sha256
from shutil import copyfile
from tempfile import TemporaryDirectory
import wave
import math
from math import cos, sin, pi, sqrt, radians
from pathlib import Path
from random import Random
import sys

import bpy
from mathutils import Vector, Quaternion

TAU = pi * 2
rng = Random(71)
SCENE = None
LAYER = None
UNIT = {}


def linear(code):
    def channel(x):
        v = int(x, 16) / 255
        return v / 12.92 if v < 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    return tuple(channel(code[i : i + 2]) for i in (0, 2, 4))


def surface(name, code, rough=0.5, metal=0, emission=0, grain=0, relief=0.01):
    mat = bpy.data.materials.new(name)
    color = linear(code)
    mat.diffuse_color = (*color, 1)
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*color, 1)
        bsdf.inputs["Emission Strength"].default_value = emission
    if grain:
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.location = (-720, 240)
        noise.inputs["Scale"].default_value = grain
        noise.inputs["Detail"].default_value = 3.2
        coords = tree.nodes.new("ShaderNodeTexCoord")
        coords.location = (-960, 260)
        tree.links.new(coords.outputs["Object"], noise.inputs["Vector"])
        bump = tree.nodes.new("ShaderNodeBump")
        bump.location = (-335, -260)
        bump.inputs["Strength"].default_value = 0.46
        bump.inputs["Distance"].default_value = relief
        tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        tree.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        tint = tree.nodes.new("ShaderNodeValToRGB")
        tint.location = (-350, 220)
        for stop, gain, pos in zip(tint.color_ramp.elements, (0.52, 1.16), (0.22, 0.7)):
            stop.position = pos
            stop.color = (*(c * gain for c in color), 1)
        tree.links.new(noise.outputs["Fac"], tint.inputs["Fac"])
        tree.links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def layer(name):
    global LAYER
    LAYER = bpy.data.collections.new(name)
    SCENE.collection.children.link(LAYER)


def obj(name, data, pos, parent=None, paint=None, rot=(0, 0, 0)):
    item = bpy.data.objects.new(name, data)
    LAYER.objects.link(item)
    item.parent = parent
    item.location = pos
    item.rotation_euler = rot
    if paint:
        data.materials.append(paint)
    elif not data:
        item.empty_display_size = 0.1
    return item


def mesh(name, points, faces, paint, pos=(0, 0, 0), parent=None, rot=(0, 0, 0), smooth=False, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    data.update()
    if smooth:
        for face in data.polygons:
            face.use_smooth = True
    value = obj(name, data, pos, parent, paint, rot)
    if bevel:
        edge = value.modifiers.new("Worn edge", "BEVEL")
        edge.width = bevel
        edge.segments = 3
        edge.harden_normals = True
    return value


def box(name, pos, size, paint, parent=None, bevel=0.012, rot=(0, 0, 0)):
    x, y, z = [c / 2 for c in size]
    points = [(a, b, c) for c in (-z, z) for a, b in ((-x, -y), (x, -y), (x, y), (-x, y))]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7)] + [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]
    return mesh(name, points, faces, paint, pos, parent, rot, bevel=min(bevel, min(size) * 0.47))


def cylinder(name, pos, radius, height, paint, parent=None, rot=(0, 0, 0), n=32, bevel=0.009, top=None):
    points = [
        (r * cos(a * TAU / n), r * sin(a * TAU / n), z)
        for r, z in ((radius, -height / 2), (radius if top is None else top, height / 2))
        for a in range(n)
    ]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    faces.extend((tuple(reversed(range(n))), tuple(range(n, 2 * n))))
    value = mesh(name, points, faces, paint, pos, parent, rot, bevel=min(bevel, height * 0.4, radius * 0.3))
    for i in range(n):
        value.data.polygons[i].use_smooth = True
    return value


def ellipsoid(name, pos, radii, paint, parent=None, rot=(0, 0, 0), n=24):
    key = (tuple(radii), paint.name, n)
    if key in UNIT:
        return obj(name, UNIT[key], pos, parent, rot=rot)
    x, y, z = radii
    steps = n // 2
    points = [(0, 0, -z)]
    for j in range(1, steps):
        b = pi * j / steps - pi / 2
        points.extend((x * cos(b) * cos(i * TAU / n), y * cos(b) * sin(i * TAU / n), z * sin(b)) for i in range(n))
    points.append((0, 0, z))
    faces = [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
    for j in range(steps - 2):
        first = j * n + 1
        faces.extend((first + i, first + (i + 1) % n, first + n + (i + 1) % n, first + n + i) for i in range(n))
    faces.extend((len(points) - n - 1 + i, len(points) - n - 1 + (i + 1) % n, len(points) - 1) for i in range(n))
    result = mesh(name, points, faces, paint, pos, parent, rot, True)
    UNIT[key] = result.data
    return result


def line(name, points, width, paint, parent=None, loop=False, round=False):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = width
    data.bevel_resolution = 2
    data.resolution_u = 6
    data.use_fill_caps = True
    curve = data.splines.new("BEZIER" if round else "POLY")
    knots = curve.bezier_points if round else curve.points
    knots.add(len(points) - 1)
    for p, v in zip(knots, points):
        if round:
            p.co = v
            p.handle_left_type = p.handle_right_type = "AUTO"
        else:
            p.co = (*v, 1)
    curve.use_cyclic_u = loop
    return obj(name, data, (0, 0, 0), parent, paint)


def ring(name, pos, radius, width, paint, parent=None, rot=(0, 0, 0)):
    value = line(
        name,
        [(radius * cos(i * TAU / 64), radius * sin(i * TAU / 64), 0) for i in range(64)],
        width,
        paint,
        parent,
        True,
    )
    value.location = pos
    value.rotation_euler = rot
    return value


# Timing sheets use drawing numbers 1..156. Blender and the Studio both
# expose zero-based frames 0..155, so F127 is drawing 128 on this sheet.
def animate(item, frame, pos=None, rot=None, scale=None):
    for key, value in (("location", pos), ("rotation_euler", rot), ("scale", scale)):
        if value is not None:
            setattr(item, key, value)
            item.keyframe_insert(data_path=key, frame=frame - 1)


def point_at(item, pos, target, roll=0):
    item.location = pos
    q = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y")
    item.rotation_euler = (q @ Quaternion((0, 0, 1), roll)).to_euler("XYZ", item.rotation_euler)


def camera(name, lens, aperture, keys):
    data = bpy.data.cameras.new(name)
    data.lens = lens
    data.clip_start = 0.025
    data.clip_end = 48
    data.dof.use_dof = True
    data.dof.aperture_fstop = aperture
    data.dof.aperture_blades = 8
    cam = obj(name, data, (0, 0, 0))
    for frame, pos, target, focus, roll in keys:
        point_at(cam, pos, target, roll)
        animate(cam, frame, pos, cam.rotation_euler.copy())
        data.dof.focus_distance = (Vector(focus) - Vector(pos)).length
        data.dof.keyframe_insert(data_path="focus_distance", frame=frame - 1)
    marker = SCENE.timeline_markers.new(name, frame=keys[0][0] - 1)
    marker.camera = cam
    return cam


def light(name, pos, target, code, power, size, ratio=1):
    data = bpy.data.lights.new(name, "AREA")
    data.color = linear(code)
    data.shape = "RECTANGLE"
    data.size = size
    data.size_y = size * ratio
    data.energy = power
    value = obj(name, data, pos)
    point_at(value, pos, target)
    return value


def palette():
    global brass, blue, ink, red, cream, saffron, warm, teal, black, pale, seam
    brass = surface("Weathered gold", "dc9a48", 0.28, 0.83, grain=8, relief=0.003)
    blue = surface("Night enamel", "10324a", 0.32, 0.21, grain=4)
    ink = surface("Soft Prussian blue", "172032", 0.83, grain=32)
    red = surface("Oxide red", "bc3425", 0.41, 0.22, grain=19)
    cream = surface("Painted ivory", "f5dcb2", 0.5, grain=14)
    saffron = surface("Launch yellow", "e99822", 0.37, 0.13, grain=9)
    warm = surface("Cabin lamps", "ffad47", 0.21, 0, 5)
    teal = surface("Deep water paint", "17636b", 0.31, 0.25, grain=14)
    black = surface("Blackened iron", "0a1724", 0.46, 0.55)
    pale = surface("Blue hour", "75b8c9", 0.36, 0, 1.25)
    seam = surface("Stitched cotton", "ffc977", 0.73)


# The lettering is drawn on both sides of the folded paper. The crossbar
# of the A and the lopsided loops are deliberate marks from an eight-year-old.
LETTERS = {
    "A": [[(0, 0), (0.39, 0.97), (0.53, 1.04), (0.97, -0.04)], [(0.13, 0.36), (0.82, 0.43)]],
    "B": [
        [(-0.02, -0.02), (0, 0.99), (0.61, 0.96), (0.83, 0.78), (0.79, 0.62), (0.44, 0.5), (0.06, 0.51)],
        [(0.38, 0.5), (0.84, 0.45), (0.99, 0.24), (0.75, 0.04), (0, 0)],
    ],
    "D": [
        [
            (0.03, 0),
            (-0.03, 0.97),
            (0.22, 1),
            (0.67, 0.92),
            (0.9, 0.73),
            (1, 0.45),
            (0.87, 0.23),
            (0.6, 0.07),
            (0.1, 0),
            (-0.025, 0.02),
        ]
    ],
    "H": [[(0, 0.01), (0.03, 0.97)], [(0.91, 0.98), (1, -0.03)], [(-0.05, 0.47), (1, 0.55)]],
    "I": [[(0, 1), (0.95, 0.94)], [(0.43, 0.97), (0.5, -0.015)], [(0, 0.02), (1, 0)]],
    "P": [[(0, 0.01), (0, 1), (0.57, 1), (0.86, 0.92), (1, 0.76), (0.87, 0.61), (0.6, 0.52), (0.01, 0.49)]],
    "R": [
        [(0, 0.01), (0, 1), (0.57, 1), (0.86, 0.92), (1, 0.76), (0.87, 0.61), (0.6, 0.52), (0.05, 0.49)],
        [(0.38, 0.49), (0.93, -0.03)],
    ],
    "T": [[(-0.08, 0.99), (1.05, 1.05)], [(0.45, 1), (0.52, 0.02)]],
    "Y": [[(0, 0.97), (0.47, 0.52), (1, 1.01)], [(0.47, 0.52), (0.49, -0.02)]],
}


def crown():
    layer("01  •  The paper crown")
    ochre = surface("Marigold birthday paper", "ffbd38", 0.74, grain=45, relief=0.01)
    vermilion = surface("Red wax crayon", "d82a23", 0.62, grain=63, relief=0.004)
    crayon = surface("Blue wax crayon", "132754", 0.63, grain=80, relief=0.004)
    glaze = surface("Sapphire glass", "074055", 0.18, 0.43)
    base = obj("Ferry clock • axle", None, (0, 0, 1.64))
    for f, rx, ry, rz, dx, dz in [
        (1, -4, -1.6, -7, -0.04, 1.64),
        (9, -5, -2.2, -1, 0, 1.65),
        (15, -3, -1, 3, 0.008, 1.646),
        (25, 6, 1, 92, 0.04, 1.71),
        (33, 3, 2, 176, 0.005, 1.67),
        (38, -1, -1, 183, -0.018, 1.65),
        (48, -1, 0, 177, 0, 1.655),
    ]:
        animate(base, f, (dx, 0, dz), tuple(map(radians, (rx, ry, rz))))

    def paper(side, x, z, d=0.0):
        depth = sqrt(max(0, 1 - (x / 1.67) ** 2))
        waviness = 0.018 * sin(5 * x + z) + 0.01 * sin(x * 17 - 0.3 * z) + 0.018 * cos(3 * x - 2 * z)
        return (x * side, -side * ((0.493 + waviness) * depth + d), z + 0.022 * cos(3 * x) + 0.016 * sin(4 * x + z))

    def wax(name, side, points, width, paint):
        path = []
        depth = 0.021 if paint == cream else 0.009
        for (x, z), (a, b) in zip(points, points[1:]):
            steps = max(1, int(math.hypot(x - a, z - b) / 0.033) + 1)
            for i in range(steps):
                t = i / steps
                path.append(paper(side, x + t * (a - x) + rng.uniform(-0.002, 0.002), z + t * (b - z), depth))
        path.append(paper(side, *points[-1], depth))
        line(name, path, width, paint, base)

    def word(side, letters, center, z, w, h, space, width):
        left = center - (len(letters) * (w + space) - space) * 0.5
        for i, c in enumerate(letters):
            if c == " ":
                continue
            dz = rng.uniform(-0.028, 0.028)
            slant = rng.uniform(-0.08, 0.085) * w
            for path in LETTERS[c]:
                marks = [(left + i * (w + space) + x * w + slant * y, z + dz + y * h) for x, y in path]
                wax("Letter " + c, side, marks, width, crayon)
                if width > 0.03:
                    for j in (-1, 1):
                        wax("Rough edge", side, [(x + j * width, z + 0.008) for x, z in marks], 0.006, crayon)

    for side in (-1, 1):
        points = []
        faces = []
        columns, rows = 168, 16
        for i in range(columns + 1):
            x = 3.34 * i / columns - 1.67
            tooth = 1 - abs((i * 6 / columns) % 1 - 0.5) * 2
            h = 0.403 + tooth * (0.47 - 0.06 * cos(x * 6)) + 0.026 * sin(4 * x)
            for j in range(rows + 1):
                points.append(paper(side, x, -0.62 + (h + 0.62) * j / rows))
                if i < columns and j < rows:
                    k = i * (rows + 1) + j
                    faces.append((k, k + rows + 1, k + rows + 2, k + 1))
        strip = mesh("Ragged paper", points, faces, ochre, parent=base, smooth=True)
        strip.modifiers.new("Folded stock", "SOLIDIFY").thickness = 0.009
        wax(
            "Hand drawn border",
            side,
            [(-1.655 + 0.0331 * i, -0.52 + 0.007 * sin(i * 0.73)) for i in range(101)],
            0.016,
            vermilion,
        )
        for i in range(6):
            x = (i + 0.5) * 3.34 / 6 - 1.67
            star = [
                (
                    x + (0.1 if j % 2 == 0 else 0.043) * sin(TAU * j / 10),
                    0.62 + (0.117 if j % 2 == 0 else 0.05) * cos(TAU * j / 10),
                )
                for j in range(11)
            ]
            wax("A little star", side, star, 0.012, vermilion if i % 2 == 0 else crayon)
        for sign in (-1, 1):
            for h in (-0.36, -0.08, 0.22):
                if side < 0 and sign < 0 and h < 0.1:
                    continue
                x = sign * 1.44
                wax("Confetti", side, [(x - 0.043, h), (x + 0.035, h + 0.08)], 0.026, vermilion)
    word(1, "HAPPY", -0.025, 0.054, 0.276, 0.31, 0.105, 0.027)
    word(1, "BIRTHDAY D", 0, -0.365, 0.163, 0.292, 0.079, 0.022)
    word(-1, "AD", -0.14, -0.36, 0.65, 0.727, 0.178, 0.052)
    heart = [
        (
            0.984 + 0.217 * sin(i * TAU / 44) ** 3,
            0.058
            + 0.014
            * (13 * cos(i * TAU / 44) - 5 * cos(i * TAU / 22) - 2 * cos(i * TAU * 3 / 44) - cos(i * TAU / 11)),
        )
        for i in range(45)
    ]
    wax("The part she could fit", -1, heart, 0.022, vermilion)
    for i in range(12):
        h = -0.088 + 0.019 * i
        w = 0.055 + 0.011 * i
        wax("Crayon hatching", -1, [(0.99 - w, h - 0.05), (0.99 + w, h + 0.05)], 0.009, vermilion)
    # A postage stamp keeps the seam together.
    stamp = surface("Ferry post", "285487", 0.76, grain=51, relief=0.003)
    for i in range(26):
        h = 0.012 * i - 0.412
        x = -1.509 + 0.007 * (i % 2)
        wax("Blue stamp", -1, [(x, h), (x + 0.257, h + 0.031)], 0.011, stamp)
    wax("Cancelled", -1, [(-1.464, -0.31), (-1.259, -0.283)], 0.009, cream)
    wax("Mast", -1, [(-1.367, -0.211), (-1.37, -0.322)], 0.011, cream)
    wax("Sail", -1, [(-1.362, -0.196), (-1.307, -0.26), (-1.361, -0.269)], 0.009, cream)
    for sign in (-1, 1):
        x = sign * 1.22
        box("Crown clip", (x, 0, -0.64), (0.092, 0.796, 0.085), brass, base, 0.018)
        for side in (-1, 1):
            ellipsoid("Clip finial", (x, side * 0.383, -0.588), (0.055, 0.04, 0.079), brass, base)
    cylinder("Spindle", (0, 0, -0.79), 0.093, 0.357, brass, base)
    cylinder("Gimbal", (0, 0, -0.70), 1.27, 0.085, glaze, base, n=96)
    ring("Gilded rim", (0, 0, -0.663), 1.254, 0.021, brass, base)
    cylinder("Clock dial", (0, 0, 0.638), 1.81, 0.24, blue, n=96, bevel=0.08)
    cylinder("Mirrored sea", (0, 0, 0.767), 1.72, 0.035, glaze, n=96)
    ring("Bezel", (0, 0, 0.752), 1.758, 0.033, brass)
    for i in range(60):
        a = i * TAU / 60
        box(
            "Minute mark",
            (1.557 * sin(a), 1.557 * cos(a), 0.793),
            (0.028 if i % 5 else 0.055, 0.10 if i % 5 else 0.26, 0.015),
            brass,
            None,
            0.003,
            (0, 0, -a),
        )
    # An old pilothouse window and the lights reflected behind the dial.
    panel = surface("Twilight", "81b2cb", 0.59, 0, 0.56)
    box("Evening", (0, 8, 2), (27, 0.18, 16), panel)
    box("Far shore", (0, 6, 0.24), (24, 0.15, 2.36), blue)
    for i in range(-8, 9):
        x = i * 0.83 + rng.uniform(-0.09, 0.09)
        ellipsoid("Harbour lights", (x, 5.4, rng.uniform(1.33, 1.92)), (0.058, 0.058, 0.066), warm if i % 4 else pale)
    for x in (-3.7, -2.63, 1.86, 3.42):
        box("Window rib", (x, 3.2, 1.8), (0.19, 0.28, 8), blue)
        cylinder("Brass trim", (x - 0.116, 3, 1.8), 0.036, 7, brass)
    for z in (0.65, 1.23, 3.16):
        cylinder("Handrail", (0, 2.7, z), 0.074, 16, brass, None, (0, pi / 2, 0))
    for side in (-1, 1):
        x = side * 2.34
        for j in range(3):
            z = 2.448 - 0.121 * j
            ellipsoid("Signal lamps", (x, 1.73, z), (0.115, 0.134, 0.085), warm)
        cylinder("Lamp cap", (x, 1.73, 2.56), 0.21, 0.12, blue)
        cylinder("Lamp cap", (x, 1.73, 2.09), 0.19, 0.08, blue)
    light("Last sun", (-3.8, 0.45, 4.45), (0, 0, 1.5), "ffbc66", 760, 2.4)
    light("Shaft of sky", (3.55, -2.8, 4), (0, 0, 1.3), "b0e5ff", 350, 3)
    light("Softbox on the bow", (-1, -4.2, 1.86), (0, 0, 1.4), "ffdcaa", 215, 3.2, 0.5)
    light("Rim", (1.7, 2.4, 3.67), (0, 0.12, 1.46), "ff9438", 470, 1.8)
    camera(
        "01   •   Two letters",
        60,
        0.86,
        [
            (1, (-0.42, -7.83, 2.9), (0, 0, 1.71), (0, -0.504, 1.65), 0.014),
            (17, (-0.26, -7.58, 2.71), (0, 0, 1.71), (0, -0.5, 1.65), 0.007),
            (25, (-0.19, -7.41, 2.63), (0, 0, 1.68), (0, -0.85, 1.65), -0.008),
            (36, (-0.04, -7.09, 2.47), (0, 0, 1.735), (0, -0.5, 1.65), -0.021),
            (48, (0.08, -6.72, 2.38), (0, 0, 1.70), (0, -0.5, 1.65), -0.014),
        ],
    )


def tide(origin, z, first, last, length=26, pitch=0.11):
    water = surface("Tide • indigo glass", "13334f", 0.15, 0.52, grain=3.05, relief=0.034)
    n = int(length / pitch)

    def wave(i, j, t):
        x, y = (i - n / 2) * pitch, (j - n / 2) * pitch
        hump = 0.055 * sin(x * 1.54 + y * 3.47 - t) + 0.041 * sin(y * 5.53 + x * 0.37 + t * 0.74)
        fine = 0.011 * cos(x * 2 - y * 11 - t * 2.1) + 0.009 * sin(x * 4.25 + y * 14.52 - t * 2.48)
        return x, y, hump + fine

    vertices = [(i, j) for i in range(n + 1) for j in range(n + 1)]
    quads = [(k, k + n + 1, k + n + 2, k + 1) for i in range(n) for j in range(n) for k in [i * (n + 1) + j]]
    sea = mesh("Sea swell", [wave(i, j, 0) for i, j in vertices], quads, water, (origin, 0, z), smooth=True)
    sea.shape_key_add(name="Slack water")
    count = 7
    for i in range(1, count + 1):
        key = sea.shape_key_add(name="Swell %d" % i)
        for point, (a, b) in zip(key.data, vertices):
            point.co = wave(a, b, i * 0.48)
        for mark in (i - 1, i, i + 1):
            key.value = 1 if mark == i else 0
            key.keyframe_insert(data_path="value", frame=first - 1 + round((last - first) * mark / count))
    for i in range(-11, 12):
        x = origin + i * length * 0.038
        y = length * 0.43
        paint = warm if i % 3 else pale
        ellipsoid("Offshore glint", (x, y, 0.95 + 0.31 * sin(i * 1.7)), (0.058, 0.046, 0.074), paint)
    box("Horizon", (origin, length * 0.48, 0), (length, 0.12, 1.93), blue)


def passenger(launch, seat, x, y, z, wear, hat, wood, hair, bagpaint):
    child = obj("Passenger %02d" % (seat + 1), None, (x, y, z), launch, rot=(0, 0, rng.uniform(-0.11, 0.11)))
    height = rng.uniform(0.89, 1.05)
    child.scale = (height, height, height)
    torso = obj("Bend from seat", None, (0, 0, 0.52), child)
    bag = obj("School bag", None, (0, -0.473, 0.342), child)
    turn = (-1 if seat % 2 else 1) * 0.19
    frame = 56 + int((x + 5) * 1.88) + rng.randint(-3, 4)
    for dt, deg, tilt in [
        (-8, 5, turn),
        (0, 3, turn * 0.74),
        (12, 28, turn * 0.2),
        (17, 31, 0),
        (25, 19, -turn * 0.12),
        (33, 11, 0),
        (48, 14, -turn),
    ]:
        animate(torso, frame + dt, rot=(radians(deg), tilt * 0.13, tilt))
    for dt, h, away, angle in [
        (0, 0, 0, 0),
        (15, 0, 0, 0),
        (18, 0.036, 0.015, 0.087),
        (26, 0.244, 0.106, 0.083),
        (34, 0.299, 0.126, 0),
    ]:
        animate(bag, frame + dt, (0, -0.473 + away, 0.342 + h), (angle, 0, turn * (1 - dt / 35)))
    box("Book bag", (0, 0, 0), (0.362, 0.133, 0.29), bagpaint, bag, 0.045)
    box("Satchel flap", (0, -0.072, 0.069), (0.35, 0.028, 0.151), wear, bag, 0.013)
    line(
        "Carry loop",
        [(-0.09, 0, 0.136), (-0.068, 0, 0.189), (0.064, 0, 0.189), (0.09, 0, 0.136)],
        0.016,
        bagpaint,
        bag,
        round=True,
    )
    for side in (-1, 1):
        box("Strap", (side * 0.1, -0.085, 0), (0.041, 0.019, 0.176), bagpaint, bag)
        box("Buckle", (side * 0.1, -0.101, -0.016), (0.056, 0.012, 0.046), brass, bag)
        ellipsoid("Breeches", (side * 0.103, -0.144, 0.481), (0.087, 0.211, 0.091), ink, child)
        cylinder("Stocking", (side * 0.108, -0.282, 0.302), 0.057, 0.34, cream, child)
        ellipsoid("Shoe", (side * 0.116, -0.343, 0.087), (0.093, 0.167, 0.084), red if seat % 3 == 0 else blue, child)
    cylinder("Wool coat", (0, 0, 0.2), 0.216, 0.494, wear, torso, n=24, bevel=0.037, top=0.179)
    for i in range(3):
        ellipsoid("Toggle", (0, -0.196 + 0.012 * i, 0.098 + 0.098 * i), (0.038, 0.02, 0.018), brass, torso, n=12)
    for side in (-1, 1):
        shoulder = obj("Shoulder", None, (side * 0.18, 0, 0.37), torso)
        for dt, angle in [(0, -0.45), (14, -0.88), (18, -0.91), (27, -1.13), (34, -1.15)]:
            animate(shoulder, frame + dt, rot=(angle, side * -0.05, -side * 0.075))
        ellipsoid("Sleeve", (0, 0, -0.18), (0.078, 0.082, 0.233), wear, shoulder)
        cylinder("Cuff", (0, 0, -0.328), 0.078, 0.053, hat, shoulder)
        ellipsoid("Mitten", (0, -0.055, -0.423), (0.075, 0.097, 0.074), hat, shoulder)
    ellipsoid("Scarf", (0, 0, 0.455), (0.205, 0.185, 0.088), hat, torso)
    box("Scarf tail", (0.106, -0.193, 0.363), (0.079, 0.033, 0.234), hat, torso, 0.015, (0.07, -0.21, 0))
    head = obj("Look", None, (0, 0, 0.465), torso)
    for dt, angle, glance in [
        (-9, -9, turn * 1.35),
        (1, 11, 0),
        (16, 16, -turn * 0.5),
        (27, 7, 0),
        (38, -12, -turn * 0.21),
        (57, 1, turn),
    ]:
        animate(head, frame + dt, rot=(radians(angle), 0, glance))
    ellipsoid("Turned beech", (0, 0, 0.227), (0.218, 0.21, 0.237), wood, head, n=32)
    ellipsoid("Hair", (0, 0.069, 0.257), (0.228, 0.181, 0.245), hair, head)
    for side in (-1, 1):
        ellipsoid("Ear", (side * 0.212, 0.002, 0.19), (0.036, 0.038, 0.049), wood, head, n=16)
        ellipsoid("Eye", (side * 0.088, -0.193, 0.215), (0.019, 0.015, 0.033), ink, head, n=16)
        ellipsoid("Catchlight", (side * 0.088 - 0.004, -0.207, 0.223), (0.005, 0.005, 0.006), cream, head, n=12)
        if seat % 3:
            ellipsoid(
                "Curl", (side * 0.174, -0.088, 0.294), (0.055, 0.055, 0.111), hair, head, rot=(0, -side * 0.22, 0)
            )
    ellipsoid("Nose", (0, -0.207, 0.163), (0.035, 0.034, 0.032), wood, head)
    line(
        "Painted mouth",
        [(-0.046, -0.17, 0.108), (0, -0.17, 0.094), (0.047, -0.17, 0.106)],
        0.007,
        hair,
        head,
        round=True,
    )
    ellipsoid("Bonnet", (0, 0.029, 0.385), (0.252, 0.244, 0.193), hat, head)
    cylinder("Knitted brim", (0, 0, 0.356), 0.257, 0.093, hat, head, n=32, bevel=0.033)
    ring("Hat stripe", (0, 0, 0.37), 0.255, 0.012, cream if seat % 3 else saffron, head)
    ellipsoid("Pom-pom", (0.013, 0.056, 0.576), (0.083, 0.083, 0.086), cream if seat % 2 else hat, head)


def quayside():
    sky = surface("Blue dusk", "5d8ba4", 0.69, 0, 0.82)
    haze = surface("Distant roofs", "204361", 0.94, 0, 0.56)
    tower = surface("Near roofs", "112f44", 0.83, 0, 0.24)
    for depth in (0, 1):
        for n in range(-13, 14):
            x, y = 60 + n * 1.77, 13.052 + depth * 1.26 + rng.random() * 0.32
            h = 1.55 + 1.47 * depth + 0.31 * cos(n * 0.71) + rng.random() * 0.86
            paint = haze if depth else tower
            box("Wharf", (x, y, h / 2), (1.764, 1, h), paint)
            box("Eaves", (x, y, h), (1.806, 1.1, 0.18), paint)
            box("Chimney", (x + 0.41, y, h + 0.25), (0.264, 0.319, 0.759), paint)
            for k in range(-1, 2):
                if rng.random() > 0.37:
                    box(
                        "Window", (x + k * 0.467, y - 0.514, h - 0.451), (0.24, 0.034, 0.315), warm if n % 3 else pale
                    )
    box("Far bank", (60, 13.33, 0.04), (67, 0.614, 1.849), tower)
    box("Summer haze", (60, 17, 6), (79, 0.49, 25), sky)
    cylinder("Lighthouse", (53.084, 10, 2.221), 0.677, 4.442, cream, top=0.392)
    for z, r in ((2.293, 0.543), (3.59, 0.457), (4.39, 0.652), (5.16, 0.592)):
        cylinder("Band", (53.084, 10, z), r, 0.396 if z < 4 else 0.089, red if z < 4 else blue)
    cylinder("Lantern", (53.084, 10, 4.752), 0.337, 0.717, warm)
    cylinder("Lantern room", (53.084, 10, 5.329), 0.563, 0.357, blue, top=0.088)
    cylinder("Finial", (53.084, 10, 5.731), 0.038, 0.49, brass)
    for i in range(6):
        a = TAU * i / 6
        cylinder("Lamp iron", (53.084 + 0.343 * cos(a), 10 + 0.343 * sin(a), 4.758), 0.026, 0.763, blue)
    light("Lantern glow", (53.084, 9.619, 4.618), (53.07, 7.3, 0.4), "ffb466", 69, 0.74)
    for i in range(3):
        x = 65.976 + i * 1.12
        cylinder("Mast", (x, 8, 3.25 - i * 0.1), 0.046, 6.52 - i * 0.25, tower)
        line("Rigging", [(x - 1.64, 8, 0.5), (x, 8, 6.3 - i * 0.25), (x + 1.73, 8, 0.55)], 0.014, tower)


def steam(launch):
    # Draw the six-legged cat into the misted centre pane.
    frost = surface("Mist", "d7eee8", 0.91, 0, 0.28)
    tree = frost.node_tree
    output = tree.nodes.get("Material Output")
    mix = tree.nodes.new("ShaderNodeMixShader")
    transparent = tree.nodes.new("ShaderNodeBsdfTransparent")
    coords = tree.nodes.new("ShaderNodeTexCoord")
    delta = tree.nodes.new("ShaderNodeVectorMath")
    delta.operation = "DISTANCE"
    delta.inputs[1].default_value = (0.5, 0.5, 0.5)
    fade = tree.nodes.new("ShaderNodeValToRGB")
    for stop, position, amount in zip(fade.color_ramp.elements, (0.562, 0.82), (0.002, 0.059)):
        stop.position = position
        stop.color = (amount, amount, amount, 1)
    tree.links.new(coords.outputs["Generated"], delta.inputs[0])
    tree.links.new(delta.outputs["Value"], fade.inputs["Fac"])
    tree.links.new(fade.outputs["Color"], mix.inputs[0])
    tree.links.new(transparent.outputs[0], mix.inputs[1])
    tree.links.new(tree.nodes.get("Principled BSDF").outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], output.inputs["Surface"])
    for i in range(-2, 3):
        x = i * 2.388
        box("Misted window", (x, -0.869, 1.337), (2.183, 0.001, 1.773), frost, launch, 0)
        for j in range(17):
            side = rng.choice((-1, 1))
            dx = 0.988 * side + rng.uniform(-0.084, 0.068)
            dz = rng.uniform(0.61, 2.06)
            ellipsoid(
                "Rain drop", (x + dx, -0.873, dz), (0.009, 0.006, rng.uniform(0.011, 0.035)), cream, launch, n=8
            )

    def draw(points):
        return line("Drawn in steam", [(x + 0.006, -0.878, z + 1.278) for x, z in points], 0.009, cream, launch)

    draw(
        [
            (-0.076, 0.044),
            (-0.136, 0.131),
            (-0.12, 0.21),
            (-0.08, 0.187),
            (-0.016, 0.202),
            (0.022, 0.234),
            (0.033, 0.156),
            (0.001, 0.092),
            (-0.076, 0.044),
            (0.136, 0.061),
            (0.194, 0.015),
            (0.181, -0.070),
            (-0.079, -0.064),
            (-0.087, 0.045),
        ]
    )
    draw([(0.192, 0.006), (0.232, 0.049), (0.244, 0.153), (0.293, 0.185)])
    for i in (-0.098, -0.044):
        draw([(i, 0.14), (i + 0.008, 0.142)])
    for i in range(6):
        x = -0.064 + 0.046 * i
        draw([(x, -0.066), (x - 0.007, -0.127), (x - 0.026, -0.127)])


def boat():
    layer("02  •  The school boat")
    tide(60, -0.12, 49, 120)
    launch = obj("School launch", None, (60, 0, 0))
    for f, z, tilt in [(49, 0.44, 1.7), (66, 0.39, -0.36), (88, 0.487, -2.1), (108, 0.416, 0.66), (120, 0.429, 1.19)]:
        animate(launch, f, (60 - 0.006 * (f - 49), 0, z), (radians(tilt), radians(cos(f / 11) * 0.48), -0.009))
    deck = surface("Varnished teak", "904c2d", 0.38, grain=12)
    wood = [
        surface("Doll • " + tone, tone, 0.48, grain=15, relief=0.004)
        for tone in ("d58048", "eca067", "fed4a4", "9a5434", "efbe88", "934931")
    ]
    wool = [
        surface("Wool • " + c, c, 0.76, grain=42, relief=0.014)
        for c in ("c64022", "d49d26", "115f64", "467068", "8c2c37", "386797", "c56529")
    ]
    hair = [ink, deck, black, brass]
    # Hull, rubbing strakes and a row of square windows.
    box("Hull", (0, 0.16, -0.394), (13.79, 3.54, 0.893), teal, launch, 0.344)
    box("Gunwale", (0, 0.16, -0.033), (13.88, 3.59, 0.184), blue, launch, 0.084)
    box("Coachline", (0, 0.16, -0.13), (13.732, 3.586, 0.046), brass, launch)
    box("Teak sole", (0, 0.16, 0.07), (13.43, 3.28, 0.096), deck, launch)
    box("Cabin sill", (0, 0.61, 0.224), (12.195, 2.985, 0.324), saffron, launch, 0.076)
    for i in range(2):
        box("Toehold", (0, 0.06 + i * 1.195, 0.115 + i * 0.43), (11.95, 0.985, 0.109), blue, launch)
        box("Bench", (0, 0.29 + i * 1.195, 0.56 + i * 0.43), (11.92, 0.412, 0.12), deck, launch)
    glass = surface("Cabin shadows", "266080", 0.51, 0, 0.59)
    box("Cabin back", (0, 1.98, 1.278), (11.93, 0.143, 2.376), deck, launch, 0.059)
    box("Back windows", (0, 1.892, 1.61), (11.78, 0.049, 1.243), glass, launch, 0.023)
    box("Roof", (0, 0.397, 2.456), (12.68, 3.343, 0.25), saffron, launch, 0.117)
    box("Drip rail", (0, 0.397, 2.332), (12.713, 3.39, 0.064), brass, launch, 0.024)
    for j in range(6):
        x = j * 2.388 - 5.97
        box("Stanchion", (x, -0.771, 1.368), (0.207, 0.25, 2.289), saffron, launch, 0.043)
        box("Pilaster", (x, -0.904, 1.35), (0.068, 0.03, 2.071), brass, launch)
        box("Rear post", (x, 1.838, 1.387), (0.16, 0.14, 1.972), blue, launch)
        for z in (0.52, 1.182, 2.195):
            ellipsoid("Stud", (x, -0.93, z), (0.031, 0.016, 0.031), brass, launch, n=12)
    box("Rainguard", (0, -0.767, 2.266), (12.21, 0.29, 0.13), saffron, launch)
    box("Railing", (0, -0.923, 0.398), (12.29, 0.161, 0.107), brass, launch, 0.047)
    for i in range(-2, 3):
        x = i * 2.388
        for side in (-1, 1):
            box(
                "Round corner",
                (x + side * 1.031, -0.771, 2.134),
                (0.281, 0.189, 0.196),
                saffron,
                launch,
                0.057,
                (0, side * -0.753, 0),
            )
        box("Warm strip", (x, -0.444, 2.302), (1.75, 0.14, 0.058), warm, launch)
        box("Window ledge", (x, -0.775, 0.399), (2.207, 0.295, 0.113), saffron, launch, 0.038)
        for seat in range(4):
            j = (i + 2) * 4 + seat
            passenger(
                launch,
                j,
                x + (-0.534 if j % 2 == 0 else 0.534) + (0 if seat < 2 else 0.125),
                0.115 + 1.102 * (seat // 2),
                0.162 + 0.417 * (seat // 2),
                wool[j * 3 % 7],
                wool[(j * 5 + 1) % 7],
                wood[(j * 7 + j // 3) % 6],
                hair[j % 4],
                red if j % 2 else teal,
            )
        lamp = light("Window light", (0, 0, 0), (0, 0.667, -0.51), "ffb45d", 26, 1.81, 0.31)
        lamp.parent = launch
        lamp.location = (x, -0.621, 2.201)
    for side in (-1, 1):
        x = side * 5.758
        ring("Rescue ring", (x, -1.542, 0.296), 0.411, 0.092, red, launch, (pi / 2, 0, 0))
        for j in range(4):
            t = TAU * j / 4 + 0.785
            line(
                "Safety tape",
                [(x + 0.413 * cos(t + a), -1.542, 0.296 + 0.413 * sin(t + a)) for a in (-0.12, 0.0, 0.12)],
                0.094,
                cream,
                launch,
                round=True,
            )
        cylinder("Cleat", (side * 6.48, -1.245, 0.314), 0.118, 0.424, brass, launch)
        line(
            "Mooring line",
            [
                (side * 6.489, -1.26, 0.352),
                (side * 6.3, -1.622, 0.186),
                (side * 5.041, -1.723, 0.108),
                (side * 4.16, -1.558, 0.31),
            ],
            0.035,
            cream,
            launch,
            round=True,
        )
        for j in range(4):
            cylinder("Vent", (x * 0.819 + side * 0.068 * j, 0, 2.632 + j * 0.025), 0.16, 0.152, blue, launch)
    for i in range(-16, 17):
        ellipsoid("Rivet", (i * 0.357, -1.627, -0.028), (0.026, 0.022, 0.026), brass, launch, n=12)
    quayside()
    steam(launch)
    light("Low sun", (52, -4, 6), (59, 0.1, 1.75), "ffb16b", 1121, 6)
    light("Deck sky", (64, -6, 4.4), (60, -0.8, 1.1), "b9dcff", 850, 5, 0.68)
    light("From the quay", (60, -5, 1.418), (60, 0, 1.6), "ffe8cc", 393, 9, 0.24)
    light("Distant reflection", (61, 5, 6), (60, 0, 0.88), "ff8653", 1485, 5)
    camera(
        "02   •   The other boat",
        42,
        0.67,
        [
            (49, (53.92, -16.119, 3.7), (59.63, 0, 1.696), (60, 0, 1.72), 0.015),
            (75, (57.97, -10.707, 2.921), (59.81, 0, 1.651), (59.83, -0.196, 1.553), -0.007),
            (101, (60.23, -6.779, 2.018), (60.075, 0, 1.602), (60.33, -0.22, 1.747), -0.018),
            (120, (60.49, -4.92, 1.825), (60.062, 0, 1.469), (60.33, -0.18, 1.693), -0.013),
        ],
    )


def fading(paint):
    mat = paint.copy()
    mat.name = "Ebb • " + paint.name
    tree = mat.node_tree

    def add(kind, x, y):
        node = tree.nodes.new("ShaderNode" + kind)
        node.location = x, y
        return node

    geometry = add("NewGeometry", -1050, -525)
    axis = add("SeparateXYZ", -835, -525)
    noise = add("TexNoise", -835, -735)
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = 2.31
    noise.inputs["Detail"].default_value = 2.5
    for f, pos in ((121, 0.046), (129, 0.424), (144, 1.03), (156, 1.81)):
        noise.inputs["W"].default_value = pos
        noise.inputs["W"].keyframe_insert("default_value", frame=f - 1)
    height = add("Math", -599, -525)
    height.operation = "MULTIPLY_ADD"
    height.inputs[1].default_value = 0.43
    offset = add("Math", -366, -525)
    offset.operation = "SUBTRACT"
    offset.label = "Tide level"
    for frame, level in [
        (121, 0.795),
        (123, 0.948),
        (128, 1.351),
        (133, 1.344),
        (138, 1.187),
        (147, 1.385),
        (156, 1.508),
    ]:
        offset.inputs[1].default_value = level
        offset.inputs[1].keyframe_insert("default_value", frame=frame - 1)
    fade = add("MapRange", -164, -525)
    fade.interpolation_type = "SMOOTHSTEP"
    for label, value in (("From Min", -0.066), ("From Max", 0.069), ("To Min", 0.062), ("To Max", 1)):
        fade.inputs[label].default_value = value
    ghost = add("BsdfTransparent", 199, -402)
    mix = add("MixShader", 444, -220)
    output = tree.nodes.get("Material Output")
    output.location = 702, 0
    connect = tree.links.new
    connect(geometry.outputs["Position"], axis.inputs[0])
    connect(geometry.outputs["Position"], noise.inputs["Vector"])
    connect(noise.outputs["Fac"], height.inputs[0])
    connect(axis.outputs["Z"], height.inputs[2])
    connect(height.outputs[0], offset.inputs[0])
    connect(offset.outputs[0], fade.inputs[0])
    connect(fade.outputs[0], mix.inputs[0])
    connect(ghost.outputs[0], mix.inputs[1])
    connect(tree.nodes.get("Principled BSDF").outputs[0], mix.inputs[2])
    connect(mix.outputs[0], output.inputs["Surface"])
    return mat


def shoes():
    layer("03  •  The waterline")
    tide(120, -0.048, 121, 156, 13, 0.054)
    frame = obj("The long bench", None, (120, 0, 0))
    for f, z, tilt in ((121, 0, 0.014), (129, 0.026, -0.011), (141, -0.033, -0.026), (156, 0.015, 0.018)):
        animate(frame, f, (120, 0, z), (tilt, tilt * 0.74, 0))
    boards = surface("Cabin timber", "763a23", 0.46, grain=5)
    thread, button, ivory, sole, stocking, leather, cuff = map(
        fading,
        (
            seam,
            brass,
            cream,
            ink,
            surface("Woollen socks", "f8d8ac", 0.68, grain=76, relief=0.005),
            surface("Cherry red", "b12919", 0.28, 0.12, grain=43, relief=0.002),
            blue,
        ),
    )
    for x in (-1.61, 1.61):
        box("Bench leg", (x, 0.604, 1.005), (0.192, 0.214, 1.967), teal, frame, 0.04)
        for z in (0.634, 1.751):
            cylinder("Socket", (x, 0.487, z), 0.049, 0.051, brass, frame, (pi / 2, 0, 0))
    for i in range(4):
        box("Slat", (0, 0.242 + i * 0.237, 1.945), (7.582, 0.212, 0.127), boards, frame, 0.017)
    box("Brass edging", (0, 0.114, 1.933), (7.577, 0.048, 0.075), brass, frame, 0.016)
    for side in (-1, 1):
        pivot = obj("Rocking heel", None, (side * 0.349, 0, 2.152), frame)
        for f, angle in ((121, 0.071), (127, -0.069), (137, 0.045), (147, -0.104), (156, 0.064)):
            animate(pivot, f, rot=(angle * side - 0.153, side * -0.035, side * 0.14))
        cylinder("Wool stocking", (0, 0, -0.506), 0.149, 1.048, stocking, pivot, n=40, top=0.179)
        cylinder("Folded sock", (0, 0, -0.379), 0.19, 0.274, stocking, pivot, bevel=0.041)
        for i in range(3):
            ring("Red piping", (0, 0, -0.442 + 0.056 * i), 0.189, 0.014, leather if i != 1 else cuff, pivot)
        for i in range(18):
            a = TAU * i / 18
            line(
                "Ribbing",
                [(0.165 * sin(a), 0.165 * cos(a), -0.515), (0.154 * sin(a), 0.154 * cos(a), -0.886)],
                0.005,
                ivory,
                pivot,
            )
        cylinder("Trouser cuff", (0, 0, -0.013), 0.239, 0.466, cuff, pivot, bevel=0.046)
        cylinder("Collar", (0, 0, -1.015), 0.214, 0.337, leather, pivot, bevel=0.04)
        ring("Edge piping", (0, 0, -0.867), 0.207, 0.018, thread, pivot)
        ellipsoid("Ankle", (0, -0.069, -1.18), (0.234, 0.303, 0.212), leather, pivot)
        ellipsoid("Toe box", (0, -0.289, -1.219), (0.253, 0.4, 0.183), leather, pivot)
        ellipsoid("Sole", (0, -0.245, -1.341), (0.259, 0.452, 0.089), sole, pivot)
        ellipsoid("Heel", (0, 0.049, -1.343), (0.208, 0.184, 0.089), sole, pivot)
        for i in range(28):
            a = i * TAU / 28
            line(
                "Welt",
                [(0.256 * sin(a + d), -0.247 + 0.45 * cos(a + d), -1.31) for d in (0, 0.132)],
                0.007,
                thread,
                pivot,
            )
        for i in range(3):
            z = -0.939 - 0.054 * i
            y = -0.18 - i * 0.068
            for sign in (-1, 1):
                ellipsoid("Eyelet", (sign * 0.118, y, z), (0.034, 0.03, 0.033), button, pivot)
                line(
                    "Lace",
                    [(sign * 0.12, y, z), (0.0, y - 0.071, z + 0.011), (-sign * 0.114, y - 0.067, z - 0.05)],
                    0.014,
                    ivory,
                    pivot,
                    round=True,
                )
        for sign in (-1, 1):
            line(
                "Bow",
                [
                    (0, -0.262, -0.962),
                    (sign * 0.15, -0.318, -0.909),
                    (sign * 0.169, -0.341, -0.942),
                    (0, -0.262, -0.962),
                    (sign * 0.192, -0.316, -1.03),
                ],
                0.013,
                ivory,
                pivot,
                round=True,
            )
    for n in range(-7, 8):
        ellipsoid(
            "Golden reflection",
            (120 + 0.526 * n, 2.995, 0.724 + 0.112 * cos(n)),
            (0.047, 0.042, 0.062),
            warm if n % 4 == 0 else pale,
        )
    box("Sky", (120, 6.526, 4), (28, 0.12, 12), pale)
    light("Cabin light", (118.04, -1.232, 3.11), (120, 0, 0.793), "ffba72", 143, 1.91, 0.39)
    light("Reflection", (121.424, 2.34, 1.587), (119.97, 0, -0.06), "93e6ff", 146, 1.937, 0.47)
    light("Sliver", (119.633, 2.015, 1.768), (120, 0, 0.094), "ec9b44", 62, 0.41, 0.187)
    light("Cool fill", (121.535, -1.635, 1.615), (120, 0, 0.954), "c0e2ff", 48, 2.411)
    camera(
        "03   •   One place",
        61,
        1.12,
        [
            (121, (118.858, -4.371, 2.85), (120, -0.281, 1.148), (120, -0.461, 1.081), 0.013),
            (128, (119.113, -4.019, 2.777), (120, -0.292, 1.078), (120, -0.481, 1.059), 0.001),
            (144, (119.729, -3.467, 2.37), (120, -0.307, 1.018), (120, -0.39, 0.979), -0.009),
            (156, (120.018, -3.351, 2.061), (120, -0.326, 0.961), (120, -0.06, 0.766), -0.014),
        ],
    )


def save_with_sound(scene, out, master, *, title, label, wav, movie, size, digest):
    """Save a 24 fps tour set with a packed soundtrack and no external references."""
    if (scene.frame_start, scene.render.fps, scene.render.fps_base) != (0, 24, 1):
        raise ValueError("The sound strip starts on frame zero at 24 frames a second")
    frames = scene.frame_end + 1
    # Resolve the relative strip against an empty working file, never a
    # workstation path. A renamed absolute path can leave a suffix in DNA.
    with TemporaryDirectory(dir=out) as staging:
        work = Path(staging)
        bpy.context.preferences.filepaths.save_version = 0
        if "FINISHED" not in bpy.ops.wm.save_as_mainfile(
            filepath=str(work / "Stage.blend"), compress=False, relative_remap=False
        ):
            raise RuntimeError("Could not prepare the stage")
        if master:
            validate_mix(master, frames)
            name = wav
            copyfile(master, work / name)
        else:
            name = "miniature.mp4"
            if not movie.is_file() or movie.is_symlink() or movie.stat().st_size != size:
                raise RuntimeError("Use the original tour movie beside this script.")
            payload = movie.read_bytes()
            if sha256(payload).hexdigest() != digest:
                raise RuntimeError("Check the tour movie")
            (work / name).write_bytes(payload)
        editor = scene.sequence_editor_create()
        strips = editor.strips if hasattr(editor, "strips") else editor.sequences
        track = strips.new_sound(label, "//" + name, 1, 0)
        duration = track.duration if hasattr(track, "duration") else track.frame_final_duration
        if duration != frames:
            raise ValueError(f"The film needs exactly {frames} frames of sound.")
        bpy.ops.file.pack_all()
        if not track.sound.packed_file or set(bpy.utils.blend_paths(absolute=False, packed=True)) != {"//" + name}:
            raise RuntimeError("Check the packed sound")
        if sha256(track.sound.packed_file.data).digest() != sha256((work / name).read_bytes()).digest():
            raise RuntimeError("The soundtrack changed while packing")
        scene.render.use_sequencer = False
        scene.sync_mode = "AUDIO_SYNC"
        scene.audio_volume = 1
        scene.frame_set(0)
        path = out / (title + ".blend")
        if "FINISHED" not in bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=False, relative_remap=False):
            raise RuntimeError("Could not save the editable set")


def validate_mix(path, frames):
    samples = frames * 2000
    if not path.is_file() or path.is_symlink() or path.stat().st_size > samples * 4 + 65536:
        raise ValueError("Choose the fresh stereo WAV mix")
    with wave.open(str(path), "rb") as sound:
        if sound.getparams()[:4] != (2, 2, 48000, samples):
            raise ValueError(f"Expected exactly {samples} stereo sample frames, 16-bit PCM at 48 kHz")


def reading_room(scene):
    note = bpy.data.texts.new("Start here")
    note.write("""A Borrowed Hour
One place at the pier

A miniature on the clock dial. One turn could bring a missing ferry back,
but there is room for only one boat at the pier.

Press Space to rehearse. F12 renders the current picture.
Start in the camera view, then orbit to see each of the three sets.
On a slow computer, drag the timeline playhead from mark to mark.

  F0–47      The paper crown turns. The last two letters fit on the back.
  F48–119    Follow the school boat. Who is making their way home?
  F120–155   Sound stops. Watch the reflections pass through the shoes.

The frame counter here matches GameBrain. For the playable version,
stop at F127, seven frames into shot three. Compare it with F121.
Which frame shows what could be lost before the audience chooses?

The cameras, geometry, materials and keyframes can all be edited.
The material group with names beginning Ebb controls the waterline.
Save a copy before making changes.
""")
    scene["Studio frame"] = 127
    scene["Comparison frame"] = 121


def require_fresh_studio(parser, script):
    # Blender 4.4 upgrades its bundled 3.6 startup file in memory. Even
    # before the first script runs, is_dirty is true. Admit only our exact
    # two-script factory launch, never a loaded project or earlier edits.
    args = sys.argv[1:sys.argv.index("--")] if "--" in sys.argv else []
    prepare = Path(__file__).resolve().parents[1] / "blender" / "private-scene.py"
    fresh = (
        bpy.app.background
        and bpy.app.factory_startup
        and not bpy.data.filepath
        and len(args) == 9
        and args[:6] == ["--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python"]
        and Path(args[6]).resolve() == prepare
        and args[7] == "--python"
        and Path(args[8]).resolve() == Path(script).resolve()
    )
    migrated = bpy.app.version[:2] == (4, 4) and bpy.data.version[:2] == (3, 6)
    if not fresh or (bpy.data.is_dirty and not migrated):
        parser.error("Use the documented fresh Blender background command with --factory-startup.")


def main():
    global SCENE
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="New directory for the .blend and any frame renders")
    parser.add_argument("--mix", type=Path, help="Use the optional 6.5-second stereo WAV from the local recipe")
    parser.add_argument(
        "--optix", action="store_true", help="Use an available NVIDIA OptiX device for this render only"
    )
    parser.add_argument("--draft", action="store_true", help="Render previews at half width and height")
    parser.add_argument("--samples", type=int, default=32, choices=range(1, 513), metavar="1-512")
    frames = parser.add_mutually_exclusive_group()
    frames.add_argument("--frames", type=int, choices=range(156), nargs="+", metavar="0-155")
    frames.add_argument("--render", action="store_true", help="Render all 156 pictures")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    require_fresh_studio(parser, __file__)
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if not any(h.__name__ == "private_scene" for h in bpy.app.handlers.save_pre):
        parser.error("Run src/blender/private-scene.py before this script to clear saved folder history.")
    SCENE = bpy.context.scene
    SCENE.name = "A Borrowed Hour • One place at the pier"
    SCENE.frame_start = 0
    SCENE.frame_end = 155
    SCENE.render.engine = "CYCLES"
    SCENE.render.resolution_x = 1280
    SCENE.render.resolution_y = 720
    SCENE.render.resolution_percentage = 100
    SCENE.render.fps = 24
    SCENE.render.fps_base = 1
    SCENE.render.image_settings.file_format = "PNG"
    SCENE.render.filepath = "//frames/"
    SCENE.render.image_settings.color_mode = "RGB"
    SCENE.render.use_motion_blur = True
    SCENE.render.motion_blur_shutter = 0.33
    SCENE.cycles.samples = args.samples
    SCENE.cycles.use_denoising = True
    SCENE.cycles.max_bounces = 5
    SCENE.cycles.diffuse_bounces = 2
    SCENE.cycles.glossy_bounces = 3
    SCENE.cycles.transparent_max_bounces = 16
    SCENE.cycles.sample_clamp_indirect = 3
    SCENE.cycles.seed = 14
    world = bpy.data.worlds.new("Quayside • blue hour")
    SCENE.world = world
    world.color = linear("456282")
    SCENE.view_settings.view_transform = "AgX"
    SCENE.view_settings.look = "AgX - Medium High Contrast"
    palette()
    crown()
    boat()
    shoes()
    cuts = sorted((m.frame, m.camera) for m in SCENE.timeline_markers if m.camera)
    if [start for start, _ in cuts] != [0, 48, 120]:
        raise RuntimeError("Wrong camera marks")
    SCENE.frame_set(0)
    SCENE.camera = cuts[0][1]
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"
            area.spaces.active.overlay.show_overlays = False
            area.spaces.active.shading.color_type = "MATERIAL"
    reading_room(SCENE)
    save_with_sound(
        SCENE, out, args.mix,
        title="One place at the pier", label="Pier • paper, launch and bags", wav="Pier.wav",
        movie=Path(__file__).with_name("miniature.mp4"), size=1361345,
        digest="c6e8d83d495b6dc865e67e8faa486c1b421403b5bfbc6bb57573983497864d72",
    )
    print("GameBrain Blender version: " + bpy.app.version_string)
    if args.optix:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        if not any(device.type == "OPTIX" for device in prefs.devices):
            raise RuntimeError("No OptiX device found. Omit --optix for CPU rendering.")
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        SCENE.cycles.device = "GPU"
    SCENE.render.resolution_percentage = 50 if args.draft else 100
    SCENE.render.use_persistent_data = True
    for f in range(156) if args.render else dict.fromkeys(args.frames or []):
        SCENE.frame_set(f)
        if SCENE.camera != next(c for start, c in reversed(cuts) if start <= f):
            raise RuntimeError("Wrong camera at F%d" % f)
        SCENE.render.filepath = str(out / ("F%03d.png" % f))
        if "FINISHED" not in bpy.ops.render.render(write_still=True):
            raise RuntimeError("Missing picture F%d" % f)


if __name__ == "__main__":
    main()
