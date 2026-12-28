"""One turn • three original shots from A Borrowed Hour at 24 fps.

The set is one continuous room. Blender and the manuscript both use frames
0..227. Each shot has its own camera and focus marks. Distances are metres.
"""

import argparse
import importlib.util
from math import sin, cos, pi, radians
from pathlib import Path
from random import Random
import sys

import bpy
from mathutils import Vector

# Shared miniature tools. The workshop takes one-based drawing numbers.
kit = importlib.util.spec_from_file_location(
    "miniature", Path(__file__).resolve().parents[1] / "pier" / "scene.py"
)
rig = importlib.util.module_from_spec(kit)
keep = sys.dont_write_bytecode
sys.dont_write_bytecode = True
try:
    kit.loader.exec_module(rig)
finally:
    sys.dont_write_bytecode = keep

obj, mesh, box, oval = rig.obj, rig.mesh, rig.box, rig.ellipsoid
tube, line, hoop = rig.cylinder, rig.line, rig.ring
layer, light, surface = rig.layer, rig.light, rig.surface
rng = Random(802)
TAU = pi * 2
FACE = (pi / 2, 0, 0)
ORIGIN = (0.20, 0, 2.19)
WIND = (0.325, 0, -0.351)
TURN = Vector(ORIGIN) + Vector(WIND) + Vector((0, -0.435, 0))
END = 228


def key(item, frame, pos=None, rot=None, scale=None):
    rig.animate(item, frame + 1, pos, rot, scale)


def camera(name, lens, aperture, keys):
    return rig.camera(name, lens, aperture, [(frame + 1, *values) for frame, *values in keys])


def pin(name, pos, parent=None, rot=(0, 0, 0)):
    return obj(name, None, pos, parent, rot=rot)


def axle(name, pos, radius, depth, mat, parent=None, edge=0.003, sides=64):
    return tube(name, pos, radius, depth, mat, parent, FACE, sides, edge)


def ring(name, pos, radius, width, mat, parent=None):
    return hoop(name, pos, radius, width, mat, parent, FACE)


def beam(name, a, b, radius, mat, parent=None, top=None, sides=16):
    a, b = Vector(a), Vector(b)
    return tube(
        name,
        (a + b) * 0.5,
        radius,
        (a - b).length,
        mat,
        parent,
        (b - a).to_track_quat("Z", "Y").to_euler(),
        sides,
        radius * 0.12,
        top,
    )


def relief(name, outline, depth, mat, parent, pos=(0, 0, 0), edge=0.002):
    """Solid outline in the face of a clock, counterclockwise from camera."""
    n = len(outline)
    if sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(outline, outline[1:] + outline[:1])) < 0:
        outline = list(reversed(outline))
    points = [(x, y, z) for y in (-depth / 2, depth / 2) for x, z in outline]
    faces = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))]
    faces += [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    return mesh(name, points, faces, mat, pos, parent, bevel=edge)


def dial_pos(a, r, y=0):
    return sin(a) * r, y, cos(a) * r


def palette():
    global oak, ebony, blue, ink, deep, lightblue, gold, gilt, brass, bronze, copper, steel
    global rust, cream, glass, wax, red, jade, wall, trim, port, amber
    oak = surface("Oiled walnut", "6a3724", grain=12, relief=0.004)
    ebony = surface("Waxed cherry", "391f1c", 0.3, grain=24, relief=0.002)
    blue = surface("Harbour • enamel", "115466", 0.32, 0.18, grain=16, relief=0.0018)
    ink = surface("Midnight • blued steel", "122838", 0.26, 0.53, grain=74, relief=0.00065)
    deep = surface("Atlantic • enamel", "102d44", 0.32, 0.17, grain=8, relief=0.0024)
    lightblue = surface("Verdigris", "478d90", 0.46, 0.34, grain=45, relief=0.002)
    gold = surface("Old brass", "d59a42", 0.31, 0.81, grain=42, relief=0.0018)
    gilt = surface("Burnished edge", "f6cb79", 0.22, 0.74, grain=95, relief=0.0005)
    brass = surface("Satin brass", "bd8539", 0.38, 0.7, grain=42, relief=0.0011)
    bronze = surface("Shadows • bronze", "603623", 0.36, 0.71, grain=22, relief=0.003)
    copper = surface("Copper", "b56742", 0.28, 0.83, grain=32, relief=0.0014)
    steel = surface("Screw steel", "778489", 0.33, 0.84)
    rust = surface("Second hand • lacquer", "d4412a", 0.23, 0.34, grain=80, relief=0.0005)
    cream = surface("Bone inlay", "efd899", 0.48, 0.08, grain=41, relief=0.0012)
    glass = surface("Port • glimmer", "94e9ef", 0.2, 0.23, 1.6)
    wax = surface("Flood gauge", "fce7b0", 0.42, 0.04, 0.18)
    red = surface("Burgundy", "722134", 0.66)
    jade = surface("Mended paint", "175453", 0.51, grain=22, relief=0.002)
    wall = surface("Soundless green", "1a3a40", 0.62, grain=8, relief=0.008)
    trim = surface("Rail • blue", "162833", 0.5, grain=25, relief=0.002)
    port = surface("Potter's clay", "b35237", 0.66, grain=49, relief=0.006)
    amber = surface("Storm lamp", "ff9a40", 0.38, 0.08, 3)


def gear(parent, name, centre, teeth, pitch, start, speed, metal):
    """Interlocking spur wheels on the same plane, with a recessed web."""
    wheel = pin(name, centre, parent)
    r = teeth * pitch / TAU
    outline = [
        dial_pos((t + f) * TAU / teeth, r + b * pitch)[::2]
        for t in range(teeth)
        for f, b in ((-0.43, -0.32), (-0.31, -0.26), (-0.16, 0.25), (0.16, 0.25), (0.31, -0.26))
    ]
    relief("Teeth", outline, 0.017, metal, wheel, edge=0.0011)
    axle("Recess", (0, -0.010, 0), r - 0.0145, 0.003, bronze, wheel, 0.0007)
    ring("Spun rim", (0, -0.013, 0), r - 0.015, 0.002, gilt, wheel)
    for i in range(6):
        a = TAU * i / 6
        box("Spoke", dial_pos(a, r * 0.47, -0.0145), (0.009, 0.006, r * 0.82), metal, wheel, 0.002, (0, a, 0))
    axle("Hub", (0, -0.017, 0), r * 0.28, 0.016, gold, wheel)
    axle("Stem", (0, -0.025, 0), 0.012, 0.019, steel, wheel)
    box("Slot", (0, -0.035, 0), (0.014, 0.002, 0.0032), ink, wheel)
    for frame, phase in (
        (0, 0),
        (16, 0.5),
        (31, 1.15),
        (35, 1.08),
        (50, 1.48),
        (54, 1.10),
        (65, 1.15),
        (72, 1.13),
        (185, 1.13),
        (192, 1.41),
        (198, 1.41),
        (205, 2.21),
        (213, 2.14),
        (227, 2.13),
    ):
        key(wheel, frame, rot=(0, (start + speed * phase) * TAU / teeth, 0))


def numerals(parent):
    # Raised, cut strokes. The fourth hour uses the clockmaker's IIII.
    for hour, roman in enumerate(("XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI")):
        a = hour * TAU / 12
        p = pin("Hour " + roman, dial_pos(a, 0.689, -0.059), parent, (0, a, 0))
        sizes = [0.039 if c == "I" else 0.079 for c in roman]
        start = -sum(sizes) / 2
        for c, w in zip(roman, sizes):
            x = start + w / 2
            start += w
            size = 0.033 if c == "I" else 0.076
            if c == "I":
                box("Stroke", (x, 0, 0), (0.014, 0.009, 0.108), wax, p, 0.002)
            else:
                for side in (-1, 1):
                    box(
                        "Stroke",
                        (x + (side * 0.016 if c == "V" else 0), 0, 0),
                        (0.009 if side > 0 else 0.015, 0.009, 0.117 if c == "V" else 0.129),
                        wax,
                        p,
                        0.002,
                        (0, side * (0.30 if c == "V" else 0.507), 0),
                    )
            for z in (-0.055, 0.055):
                if c != "V" or z > 0:
                    box("Serif", (x, 0, z), (size, 0.01, 0.006), wax, p, 0.0015)


def wave(parent, y, z, span, height, mat, offset=0):
    profile = [
        (span * t / 60, z + height * (sin(t * 0.202 + offset) + 0.25 * sin(t * 0.404 + 0.75 + offset)))
        for t in range(-60, 61)
    ]
    low = min(v for _, v in profile) - 0.022
    relief("Crests", profile + [(span, low), (-span, low)], 0.012, mat, parent, (0, y, 0), 0.0018)
    line("Foam", [(x, y - 0.007, v) for x, v in profile], 0.0027, cream, parent)


def tide_face():
    layer("01 • The tide clock")
    clock = pin("Flood and ebb", ORIGIN)
    for r, y, d, mat in (
        (0.97, 0.138, 0.29, ebony),
        (0.935, 0.034, 0.134, bronze),
        (0.894, 0.014, 0.106, brass),
        (0.866, -0.017, 0.045, ink),
        (0.851, -0.031, 0.023, blue),
        (0.79, -0.047, 0.010, deep),
        (0.616, -0.05, 0.014, ink),
        (0.57, -0.052, 0.022, blue),
        (0.538, -0.058, 0.012, deep),
    ):
        axle("Lathe", (0, y, 0), r, d, mat, clock, 0.006, 128)
    for r, y, w, mat in (
        (0.961, -0.007, 0.009, brass),
        (0.925, -0.043, 0.019, gold),
        (0.901, -0.057, 0.007, gilt),
        (0.886, -0.05, 0.012, copper),
        (0.862, -0.05, 0.004, gilt),
        (0.786, -0.052, 0.0035, gold),
        (0.61, -0.058, 0.004, gilt),
        (0.595, -0.056, 0.009, brass),
        (0.536, -0.064, 0.003, gold),
    ):
        ring("Inlay", (0, y, 0), r, w, mat, clock)
    for i in range(60):
        a = i * TAU / 60
        major = i % 5 == 0
        box(
            "Minute",
            dial_pos(a, 0.822, -0.05),
            (0.018 if major else 0.0075, 0.012, 0.064 if major else 0.034),
            gilt if major else cream,
            clock,
            0.002,
            (0, a, 0),
        )
        if major:
            oval("Pearl", dial_pos(a, 0.577, -0.063), (0.012, 0.005, 0.012), cream, clock)
        if i % 3 == 0:
            axle("Rivet", dial_pos(a, 0.925, -0.06), 0.011, 0.008, bronze, clock)
            box("Slot", dial_pos(a, 0.925, -0.064), (0.014, 0.002, 0.003), gold, clock, 0.0006, (0, a * 3, 0))
    numerals(clock)
    # A little ship under a waxing moon, with the same wheel of tide as the key.
    for i in range(61):
        a = rng.uniform(-1.23, 1.23)
        s = rng.uniform(0.0017, 0.0045)
        oval(
            "Star",
            dial_pos(a, rng.uniform(0.176, 0.506), -0.070),
            (s, s, s),
            gilt if i % 3 else wax,
            clock,
            n=10,
        )
    axle("Moon", (-0.205, -0.068, 0.338), 0.097, 0.01, gilt, clock, 0.002)
    axle("Dark moon", (-0.168, -0.075, 0.363), 0.088, 0.008, deep, clock, 0.002)
    ship = pin("The lost ferry", (0.10, -0.076, 0.195), clock)
    relief(
        "Hull",
        [(-0.159, 0), (-0.11, -0.049), (0.122, -0.049), (0.18, 0.011), (0.141, 0.003)],
        0.012,
        brass,
        ship,
    )
    box("Cabin", (0, 0, 0.024), (0.218, 0.014, 0.057), cream, ship, 0.008)
    box("Promenade", (0, 0, 0.06), (0.273, 0.013, 0.012), gilt, ship)
    for i in range(6):
        box("Window", (-0.083 + i * 0.033, -0.008, 0.026), (0.02, 0.003, 0.028), ink, ship, 0.002)
    box("Funnel", (-0.038, 0, 0.095), (0.045, 0.015, 0.07), copper, ship, 0.002, (0, -0.1, 0))
    box("Stack cap", (-0.042, 0, 0.126), (0.052, 0.015, 0.016), gilt, ship, 0.002, (0, -0.1, 0))
    line("Foremast", [(0.073, 0, 0.048), (0.073, 0, 0.178)], 0.004, gilt, ship)
    relief("Signal", [(0.073, 0.178), (0.073, 0.145), (0.018, 0.16)], 0.008, rust, ship)
    for f, s in ((0, -1), (38, 1), (72, -1), (149, 0), (220, 1)):
        key(ship, f, (0.10, -0.076, 0.195 + s * 0.007), (0, 0.06 * s, 0))
    for i, mat in enumerate((lightblue, blue, deep)):
        wave(clock, -0.093 - i * 0.006, 0.161 - i * 0.034, 0.341 + i * 0.04, 0.013, mat, i * 0.8)
    # Meshing pitch circles meet at three consecutive centres.
    r = 0.038 / TAU
    gear(clock, "Going wheel", (-0.225, -0.084, -0.224), 29, 0.038, 0.3, 1, brass)
    gear(clock, "Third wheel", (-0.225 + 47 * r, -0.084, -0.224), 18, 0.038, 0.45, -1, copper)
    gear(clock, "Pinion", (-0.225 + 47 * r, -0.084, -0.224 - 33 * r), 15, 0.038, 0, 1, gold)
    for i in range(68):
        a = i * TAU / 68
        oval("Pearling", dial_pos(a, 0.554, -0.065), (0.005, 0.003, 0.005), gold, clock, n=10)
    for angle, size, name, y in ((-1.142, 0.424, "Hour", -0.130), (1.20, 0.601, "Minute hand", -0.154)):
        hand = pin(name, (0, y, 0), clock, (0, angle, 0))
        relief(
            "Needle",
            [
                (-0.022, -0.105),
                (-0.016, size - 0.17),
                (-0.041, size - 0.108),
                (0, size),
                (0.041, size - 0.108),
                (0.016, size - 0.17),
                (0.022, -0.105),
                (0, -0.16),
            ],
            0.018,
            gilt,
            hand,
        )
        line("Blue stripe", [(0, -0.01, 0.08), (0, -0.01, size - 0.117)], 0.004, ink, hand)
        oval("Rivet", (0, -0.010, size - 0.102), (0.012, 0.007, 0.020), copper, hand)
    second = pin("01 • Second hand", (0, -0.181, 0), clock)
    relief(
        "The red hand",
        [
            (-0.009, -0.14),
            (-0.007, 0.72),
            (-0.017, 0.748),
            (0, 0.836),
            (0.017, 0.748),
            (0.007, 0.72),
            (0.009, -0.14),
        ],
        0.013,
        rust,
        second,
    )
    ring("Counterweight", (0, 0, -0.177), 0.041, 0.0095, rust, second)
    for y, r, mat in (
        (-0.164, 0.071, gold),
        (-0.186, 0.053, bronze),
        (-0.20, 0.041, gilt),
        (-0.21, 0.022, steel),
    ):
        axle("Arbor", (0, y, 0), r, 0.02, mat, clock)
    box("Slot", (0, -0.221, 0), (0.031, 0.002, 0.005), ink, clock, 0.001, (0, 0.8, 0))
    # The spring tries to advance and falls back to the same notch twice.
    for f, tick in (
        (0, -3),
        (7, -3),
        (9, -1.94),
        (11, -2),
        (24, -2),
        (26, -0.93),
        (29, -1),
        (36, -1),
        (38, -0.30),
        (41, -1.10),
        (44, -1),
        (53, -1),
        (55, -0.24),
        (58, -1.07),
        (61, -1),
        (68, -1.03),
    ):
        key(second, f, rot=(0, tick * TAU / 60, 0))
    return clock


def winding_key(clock):
    layer("02 • The winding key")
    x, _, z = WIND
    for y, r, d, m in (
        (-0.083, 0.117, 0.028, bronze),
        (-0.107, 0.10, 0.023, brass),
        (-0.134, 0.075, 0.048, ink),
        (-0.168, 0.065, 0.040, gold),
        (-0.201, 0.050, 0.054, bronze),
    ):
        axle("Keyhole", (x, y, z), r, d, m, clock)
    for i in range(6):
        a = i * TAU / 6
        axle("Rivet", (x + 0.087 * cos(a), -0.121, z + 0.087 * sin(a)), 0.0065, 0.008, gilt, clock)
    handle = pin("03 • Winding key", TURN)
    axle("Tapered spindle", (0, 0.108, 0), 0.037, 0.236, brass, handle)
    for y, r, mat in (
        (0.202, 0.041, gilt),
        (0.167, 0.050, gold),
        (0.157, 0.043, bronze),
        (0.043, 0.046, gold),
        (0.030, 0.045, gilt),
        (0.013, 0.038, bronze),
        (-0.015, 0.043, gilt),
    ):
        axle("Collar", (0, y, 0), r, 0.016, mat, handle)
    for i in range(12):
        a = TAU * i / 12
        line(
            "Flute",
            [(0.037 * cos(a), 0.045, 0.037 * sin(a)), (0.037 * cos(a), 0.16, 0.037 * sin(a))],
            0.002,
            gilt,
            handle,
        )
    box("Bow", (0, 0, 0), (0.067, 0.042, 0.114), gold, handle, 0.015)
    for j in (-1, 1):
        ring("Bow", (0, 0, j * 0.102), 0.069, 0.017, gold, handle)
        ring("Engraving", (0, -0.015, j * 0.102), 0.069, 0.0025, gilt, handle)
    axle("Boss", (0, -0.029, 0), 0.028, 0.018, gold, handle)
    oval("Enamel", (0, -0.040, 0), (0.019, 0.009, 0.019), blue, handle)
    return handle


def daylight():
    layer("06 • Light")
    light("High window", (-2.7, -2.4, 4), (0.1, -0.04, 2.5), "ffcc8e", 176, 1.36, 1.72)
    light("From the sea", (2.4, -1.65, 3.65), (0.2, -0.17, 2.22), "96cfff", 105, 1.56, 0.53)
    light("Reflector", (0, -3.4, 1.65), (0, 0, 2.32), "dce3ff", 16, 2.8, 0.22)
    light("Last sun", (-1.48, -0.60, 3.62), (0.26, -0.2, 1.82), "ff973c", 69, 0.66, 0.125)
    light("Bounce", (0.25, -0.68, 0.64), (0.35, 0, 2), "ed7c3d", 13, 0.58, 0.49)


def photography():
    layer("07 • Cameras")
    camera(
        "01 • The last tick",
        58,
        2.4,
        [
            (0, (1.18, -3.67, 3.01), (0.145, 0, 2.43), (0.18, -0.19, 2.59), -0.085),
            (32, (0.85, -2.48, 2.91), (0.155, 0, 2.62), (0.14, -0.19, 2.77), -0.047),
            (71, (0.72, -1.99, 2.96), (0.167, 0, 2.77), (0.133, -0.19, 2.92), -0.028),
        ],
    )
    camera(
        "02 • How tall she got",
        46,
        2.4,
        [
            (72, (-1.98, -2.79, 0.48), (-0.71, -0.76, 0.409), (-0.84, -0.65, 0.69), 0),
            (121, (-1.51, -3.99, 1.44), (-0.48, -0.27, 1.36), (-0.79, -0.57, 1.27), -0.016),
            (167, (-0.68, -5.02, 1.851), (-0.087, -0.18, 2.153), TURN, 0),
        ],
    )
    camera(
        "03 • The other hand",
        62,
        3.6,
        [
            (168, (0.34, -2.731, 2.083), (0.668, -0.34, 1.916), TURN, -0.058),
            (227, (0.18, -2.18, 1.976), (0.606, -0.4, 1.853), TURN, -0.019),
        ],
    )


def glitter():
    layer("09 • Passing light")
    site = (0.507, -0.435, 1.829)
    gleam = light("Glint on metal", (-1.43, -1.18, 2.59), site, "fff3c1", 58, 0.37, 0.19)
    for f, power in (
        (0, 10),
        (42, 82),
        (60, 15),
        (130, 12),
        (148, 164),
        (168, 31),
        (189, 9),
        (202, 47),
        (205, 125),
        (214, 19),
        (227, 23),
    ):
        gleam.data.energy = power
        gleam.data.keyframe_insert(data_path="energy", frame=f)
    light("Ramp • flowers", (-1.77, -1.51, 2.42), (-0.623, -0.799, 1.34), "ffb379", 25, 0.76, 0.35)
    sparkle = surface("Air • sunlit lint", "ffce90", 0.69, 0, 0.98)
    dust = Random(24)
    for j in range(89):
        r = dust.uniform(0.00073, 0.0026)
        x = dust.uniform(-2.1, 1.7)
        z = dust.uniform(0.24, 3.49)
        y = dust.uniform(-1.8, -0.843)
        drift = dust.uniform(0.0011, 0.0034)
        speck = oval("Lint", (x, y, z), (r, r, r), sparkle, n=8)
        for f in (0, 66, 110, 172, 227):
            key(
                speck,
                f,
                (
                    x + drift * f * 0.43 + 0.044 * cos(j + f * 0.053),
                    y + 0.04 * cos(j + f * 0.09),
                    z + drift * f,
                ),
            )


def post(name, x, y, z, parts, mat, base=None):
    for (lo, r), (hi, s) in zip(parts, parts[1:]):
        tube(name, (x, y, z + (lo + hi) / 2), r, hi - lo, mat, base, n=18, bevel=0.002, top=s)


def pocket(name, x, y, z, r, body, angle):
    p = pin(name, (x, y, z), rot=(0, 0, angle))
    axle("Case", (0, 0, 0), r, r * 0.63, body, p, 0.014)
    axle("Enamel", (0, -r * 0.333, 0), r * 0.89, r * 0.044, cream, p)
    ring("Bezel", (0, -r * 0.356, 0), r * 0.92, r * 0.049, gold, p)
    for i in range(12):
        a = TAU * i / 12
        box("Number", dial_pos(a, r * 0.74, -r * 0.37), (0.011, 0.006, r * 0.16), ink, p, 0.001, (0, a, 0))
    for a, length in ((1, 0.64), (-0.5, 0.48)):
        box(
            "Pointer",
            dial_pos(a, r * length * 0.5, -r * 0.39),
            (0.01, 0.008, r * length),
            ink,
            p,
            0.002,
            (0, a, 0),
        )
    axle("Tick", (0, -0.42 * r, 0), 0.012, 0.014, rust, p)
    for side in (-1, 1):
        oval("Foot", (side * r * 0.49, 0, -r * 0.97), (r * 0.16, r * 0.23, r * 0.16), gold, p)


def harbour_window():
    layer("05 • Window at the harbour")
    # Sky and water beyond the back wall. A low ferry passes the crossing.
    sky = surface("First light", "739cb3", 0.8, emission=0.73)
    horizon = surface("Morning air", "ffc17c", 0.8, emission=0.85)
    water = surface("Frosted water", "2a6273", 0.21, 0.18, 0.33, grain=4, relief=0.08)
    # Let a little dawn show through the traced glass.
    nodes = sky.node_tree.nodes
    pos = nodes.new("ShaderNodeNewGeometry")
    xyz = nodes.new("ShaderNodeSeparateXYZ")
    ramp = nodes.new("ShaderNodeValToRGB")
    span = nodes.new("ShaderNodeMapRange")
    span.inputs["From Min"].default_value = 1.76
    span.inputs["From Max"].default_value = 6.6
    ramp.color_ramp.elements[0].color = (*rig.linear("ffc784"), 1)
    ramp.color_ramp.elements[1].color = (*rig.linear("307592"), 1)
    ramp.color_ramp.elements.new(0.36).color = (*rig.linear("98cbd3"), 1)
    pos.location, xyz.location, span.location, ramp.location = (-1250, 0), (-1050, 0), (-880, 0), (-660, 0)
    link = sky.node_tree.links.new
    link(pos.outputs["Position"], xyz.inputs[0])
    link(xyz.outputs["Z"], span.inputs["Value"])
    link(span.outputs[0], ramp.inputs[0])
    link(ramp.outputs[0], nodes["Principled BSDF"].inputs["Emission Color"])
    box("Sky", (-2, 9, 4), (28, 0.1, 10), sky)
    box("Horizon", (-2, 8.4, 1.39), (25, 0.1, 0.9), horizon)
    box("Channel", (-3, 6, 0.96), (20, 10, 0.06), water)
    for j in range(2):
        profile = [(-8 + i * 0.45, 1.25 + rng.random() * 0.35 + 0.22 * sin(i * 0.57 + j)) for i in range(33)]
        relief(
            "Headland",
            profile + [(6.4, 0.92), (-8, 0.92)],
            0.11,
            lightblue if not j else blue,
            None,
            (0, 7 - j * 1.35, 0),
        )
    for _ in range(37):
        box(
            "Reflected sky",
            (rng.uniform(-5, 0.7), rng.uniform(2.4, 6), 0.997),
            (0.11 + rng.random() * 0.62, 0.02, 0.009),
            rng.choice((sky, horizon, lightblue)),
        )
    boat = pin("Ferry", (-2.2, 4.8, 1.08))
    relief("Hull", [(-1.1, 0.13), (-0.83, -0.11), (0.82, -0.11), (1.14, 0.19)], 0.31, ink, boat)
    box("Lower deck", (0, 0, 0.24), (1.51, 0.31, 0.2), deep, boat, 0.025)
    box("Upper deck", (0, 0, 0.421), (0.81, 0.26, 0.15), cream, boat)
    for i in range(11):
        box("Amber window", ((i - 5) * 0.122, -0.16, 0.247), (0.086, 0.016, 0.104), amber, boat)
    for i in range(6):
        box("Blue window", ((i - 2.5) * 0.119, -0.134, 0.424), (0.085, 0.016, 0.076), ink, boat)
    for z, w in ((0.343, 1.7), (0.51, 1)):
        box("Deck", (0, 0, z), (w, 0.38, 0.038), gold, boat)
    tube("Funnel", (-0.24, 0, 0.648), 0.105, 0.28, rust, boat)
    tube("Cowl", (-0.24, 0, 0.805), 0.112, 0.08, ink, boat)
    tube("Mast", (0.54, 0, 0.647), 0.014, 0.64, ink, boat)
    oval("Light", (0.54, 0, 0.96), (0.043, 0.043, 0.043), amber, boat)
    for f in range(0, 240, 24):
        key(boat, f, (-2.4 + f * 0.0019, 4.19, 1.045 + 0.026 * sin(f / 39)), (0, 0.024 * cos(f / 45), 0))
    plume = surface("Smoke • linen", "c9e0e5", 0.98, 0, 0.47)
    for phase in (0, 1, 2):
        wisp = pin("Wisp", (-0.245, 0.023 + 0.02 * phase, 0.867), boat)
        path = [
            (0, 0, 0),
            (-0.028, 0, 0.086),
            (-0.279 - 0.064 * phase, 0, 0.248),
            (-0.42 - 0.067 * phase, 0, 0.394),
            (-0.38 - 0.065 * phase, 0, 0.484),
            (-0.284 - 0.07 * phase, 0, 0.519),
            (-0.229 - 0.064 * phase, 0, 0.426),
            (-0.292 - 0.065 * phase, 0, 0.359),
            (-0.53 - 0.058 * phase, 0, 0.408),
            (-0.826, 0, 0.65 + 0.05 * phase),
        ]
        line("Kettle steam", path, 0.013 + 0.007 * phase, plume, wisp, round=True)
        for f in range(0, 249, 31):
            key(wisp, f, scale=(1 + 0.077 * sin(0.06 * f + phase), 1, 1 + 0.1 * cos(0.07 * f + phase)))
    for x in (-3.5, -2.34, -1.27):
        box("Mullion", (x, 1.27, 2.38), (0.078, 0.19, 3.43), ebony)
        box("Glint", (x, 1.16, 2.38), (0.02, 0.046, 3.43), brass)
    for z in (0.72, 1.55, 2.58, 3.61):
        box("Transom", (-2.38, 1.27, z), (2.26, 0.18, 0.08), oak)
    box("Sill", (-2.38, 1.21, 0.75), (2.5, 0.46, 0.082), oak)
    for i in range(2):
        x = -2.90 + i * 1.12
        for j in (-1, 1):
            line(
                "Leaded glass",
                [(x + j * 0.53, 1.28, 2.62), (x + j * 0.33, 1.28, 2.99), (x, 1.28, 3.05)],
                0.016,
                bronze,
                round=True,
            )
        ring("Compass", (x, 1.25, 3.05), 0.19, 0.015, gold)
    light("Cold window", (-2.52, 0.91, 2.66), (-0.72, -0.5, 1.1), "a4e1ff", 225, 1.96, 1.5)


def observatory():
    layer("04 • The keeper's room")
    board = [
        surface("Floor • " + str(i), c, 0.55, grain=9, relief=0.012)
        for i, c in enumerate(("503023", "694332", "512d21", "633622"))
    ]
    for i in range(30):
        x = 0.16 + (i - 15) * 0.317
        box("Floorboard", (x, -0.58, -0.04), (0.315, 5.46, 0.079), rng.choice(board), bevel=0.008)
        for y in (-0.42, -2.01):
            tube("Tack", (x + 0.07, y, -0.0006), 0.009, 0.005, bronze)
    box("Wall", (1.48, 1.39, 2), (5.38, 0.12, 5), wall)
    box("Panelling", (0, 1.33, 0.36), (9, 0.15, 0.72), jade)
    for i in range(38):
        box("Joint", (-4 + i * 0.22, 1.24, 0.36), (0.02, 0.02, 0.668), trim, bevel=0.006)
    for z in (0.124, 0.722, 0.775):
        box("Moulding", (0, 1.28, z), (9, 0.29, 0.06), oak)
    for i in range(17):
        box("Beading", (-1.1 + i * 0.34, 1.31, 2.58), (0.023, 0.027, 3.6), jade)
    # The turned wood case and pendulum.
    box("Stand", (0.20, 0.48, 0.761), (1.34, 0.72, 1.52), ebony, bevel=0.064)
    for z, w, h, m in (
        (0.108, 1.67, 0.21, oak),
        (0.23, 1.5, 0.074, brass),
        (0.29, 1.48, 0.043, oak),
        (1.25, 1.7, 0.14, oak),
        (1.34, 1.91, 0.063, gold),
        (1.42, 1.985, 0.10, ebony),
    ):
        box("Base", (0.20, 0.557, z), (w, 0.962, h), m, bevel=0.028)
    box("Pendulum case", (0.2, 0.10, 0.77), (0.91, 0.07, 0.845), ink, bevel=0.024)
    for j in (-1, 1):
        post(
            "Column",
            0.20 + 0.557 * j,
            0.073,
            0.29,
            [
                (0, 0.11),
                (0.10, 0.12),
                (0.15, 0.086),
                (0.22, 0.09),
                (0.68, 0.074),
                (0.74, 0.104),
                (0.82, 0.074),
                (0.89, 0.11),
                (0.97, 0.11),
            ],
            oak,
        )
        for z in (0.456, 1.04):
            tube("Fillet", (0.2 + 0.557 * j, 0.073, z), 0.109, 0.053, brass)
    arm = pin("Pendulum", (0.20, -0.014, 1.345))
    box("Rod", (0, 0, -0.37), (0.028, 0.022, 0.776), brass, arm)
    axle("Bob", (0, -0.008, -0.71), 0.207, 0.043, gold, arm)
    ring("Slow tide", (0, -0.033, -0.71), 0.163, 0.01, bronze, arm)
    axle("Spindle", (0, -0.046, -0.71), 0.044, 0.026, gilt, arm)
    for f, a in ((0, 0.22), (15, -0.105), (26, 0.04), (38, -0.01), (54, 0.001)):
        key(arm, f, rot=(0, a, 0))
    # Amber gauges on the shelf and small clocks behind the winding chair.
    for side in (-1, 1):
        x = 0.20 + 1.41 * side
        box("Writing chest", (x, 0.95, 0.74), (0.84, 0.78, 0.72), ebony)
        box("Tally shelf", (x, 0.66, 1.105), (0.907, 1, 0.09), oak)
        for z in (0.55, 0.72, 0.9):
            box("Drawer", (x, 0.72, z), (0.75, 0.73, 0.16), ebony)
            oval("Knob", (x, 0.34, z), (0.032, 0.028, 0.032), gold)
        box("Skirting", (x, 0.94, 0.233), (0.77, 0.63, 0.46), oak)
        pocket("Clock", (x - 0.165 * side), 0.52, 1.4, 0.222, bronze, 0.18 * side)
        pocket("Alarm", (x + 0.19 * side), 0.378, 1.31, 0.139, jade, -0.097 * side)
    box("Old map", (1.78, 1.25, 2.43), (1.38, 0.054, 1.03), brass)
    box("Chart", (1.78, 1.216, 2.43), (1.31, 0.02, 0.953), cream)
    for r in (0.14, 0.19, 0.258, 0.367):
        ring("Wind rose", (1.715, 1.196, 2.433), r, 0.003, bronze)
    for i in range(18):
        a = rng.random() * TAU
        r = rng.uniform(0.32, 0.63)
        line(
            "Bearings",
            [(1.715, 1.196, 2.433), (1.715 + r * cos(a), 1.196, 2.433 + sin(a) * 0.407)],
            0.002,
            copper,
        )
    for i in range(6):
        tube(
            "Map rolls",
            (1.37 + i * 0.074, 0.92, 0.86),
            0.075,
            rng.uniform(0.89, 1.22),
            cream,
            rot=(0, 0.06 * i, 0),
        )
    harbour_window()


def geranium(chair):
    layer("03b • Geraniums")
    pot = pin("Kept alive", (0.074, -0.052, 0.589), chair)
    tube("Saucer", (0, 0, 0.018), 0.189, 0.036, port, pot, bevel=0.007, top=0.199)
    tube("Terracotta", (0, 0, 0.176), 0.122, 0.29, port, pot, bevel=0.005, top=0.185)
    tube("Glaze", (0, 0, 0.298), 0.196, 0.063, port, pot, bevel=0.009)
    tube("Earth", (0, 0, 0.329), 0.177, 0.009, ebony, pot)
    for z, r, w, mat in (
        (0.259, 0.173, 0.006, cream),
        (0.185, 0.153, 0.005, gold),
        (0.096, 0.138, 0.005, cream),
        (0.039, 0.173, 0.008, port),
        (0.33, 0.191, 0.0045, cream),
    ):
        hoop("Lip", (0, 0, z), r, w, mat, pot)
    for i in range(19):
        a = TAU * i / 19
        oval(
            "Painted tear",
            (0.158 * sin(a), -0.158 * cos(a), 0.214),
            (0.011, 0.008, 0.027),
            cream,
            pot,
            (0.21, 0, a),
            12,
        )
    for j in range(28):
        a = rng.random() * TAU
        r = rng.uniform(0.06, 0.16)
        oval(
            "Gravel",
            (r * sin(a), r * cos(a), 0.338),
            (0.014, 0.012, 0.009),
            rng.choice((oak, ebony)),
            pot,
            n=10,
        )
    leaves = [
        surface("Sage " + str(i), c, 0.55, grain=51, relief=0.002)
        for i, c in enumerate(("36572e", "597332", "526d2e", "386538"))
    ]
    petals = [
        surface("Carmine " + str(i), c, 0.5, grain=65, relief=0.002)
        for i, c in enumerate(("c21e32", "e62933", "f04a3c", "ae1231"))
    ]
    goldheart = surface("Pollen", "e69a29", 0.62)
    # Scalloped discs with a seam down the spine. Each leaf meets its own stem.
    for i in range(20):
        a = TAU * i / 20 + rng.uniform(-0.17, 0.17)
        r = rng.uniform(0.13, 0.227)
        z = 0.411 + 0.038 * (i % 5) + rng.random() * 0.055
        centre = (r * cos(a), r * sin(a), z)
        blade = pin("Shield leaf", centre, pot, (0, rng.uniform(-0.2, 0.42), a))
        size = rng.uniform(0.082, 0.131)
        line(
            "Stalk",
            [(0.018, 0, 0.334), (0.35 * centre[0], 0.35 * centre[1], 0.448), centre],
            0.0055,
            leaves[i % 4],
            pot,
            round=True,
        )
        points = [(0, 0, 0)]
        n = 32
        for j in range(n):
            t = TAU * j / n
            s = size * (0.925 + 0.08 * cos(8 * t))
            points.append(
                (s * cos(t) + 0.028, s * sin(t), 0.02 + 0.006 * cos(t * 6) - 0.040 * max(0, cos(t)) ** 2)
            )
        mesh(
            "Fan",
            points,
            [(0, j + 1, (j + 1) % n + 1) for j in range(n)],
            leaves[(i + 1) % 4],
            parent=blade,
            smooth=True,
        )
        for j in range(0, n, 4):
            line(
                "Vein",
                [(0, 0, 0.002), Vector(points[j + 1]) * 0.71 + Vector((0, 0, 0.001))],
                0.0016,
                leaves[1],
                blade,
            )
    for x, y, z, size in (
        (-0.19, -0.074, 0.771, 1),
        (0.012, 0.075, 0.91, 1.19),
        (0.162, -0.011, 0.741, 0.99),
        (-0.01, -0.161, 0.677, 0.71),
        (-0.11, 0.12, 0.686, 0.82),
        (0.21, 0.16, 0.62, 0.69),
    ):
        line("Stem", [(0, 0, 0.33), (x * 0.22, y * 0.11, 0.513), (x, y, z)], 0.008, leaves[1], pot, round=True)
        hot = pin("Fire", (x, y, z), pot)
        hot.scale = (size,) * 3
        for j in range(12):
            a = 2.39996 * j
            u = rng.uniform(-0.32, 0.04) + (j / 12) * 1.5
            axis = Vector((cos(a) * cos(u), sin(a) * cos(u), sin(u)))
            flower = pin("Floret", axis * 0.082, hot, axis.to_track_quat("Z", "Y").to_euler())
            beam("Neck", (0, 0, -0.08), (0, 0, 0), 0.0041, leaves[1], flower, sides=7)
            for k in range(5):
                t = k * TAU / 5 + 0.1 * rng.random()
                oval(
                    "Petal",
                    (0.023 * cos(t), 0.023 * sin(t), 0.007),
                    (0.032, 0.023, 0.009),
                    rng.choice(petals),
                    flower,
                    (0.15, -0.27, t),
                    12,
                )
            oval("Eye", (0, 0, 0.008), (0.008, 0.008, 0.008), goldheart, flower, n=10)
        base = Vector(hot.location)
        for frame, d in ((0, 0.01), (93, 0.007), (144, -0.012), (198, 0.005), (227, 0)):
            key(hot, frame, base + Vector((d * z, 0, 0)), (d, d * 3, 0))


def chair():
    layer("03a • A chair for winding")
    seat = pin("The keeper's chair", (-0.77, -0.84, 0), rot=(0, 0, -0.37))
    paint = surface("A coat of old paint", "285657", 0.58, grain=22, relief=0.011)
    worn = surface("Exposed wood", "b28050", 0.44, grain=14, relief=0.009)
    box("Seat", (0, 0, 0.528), (0.758, 0.703, 0.096), paint, seat, 0.034)
    for i in range(4):
        box("Rib", (i * 0.178 - 0.266, 0, 0.572), (0.176, 0.65, 0.029), oak, seat, 0.021)
    for x in (-0.303, 0.303):
        for y in (-0.266, 0.266):
            post(
                "Turned leg",
                x,
                y,
                0,
                [
                    (0, 0.041),
                    (0.025, 0.049),
                    (0.068, 0.042),
                    (0.11, 0.031),
                    (0.17, 0.04),
                    (0.289, 0.043),
                    (0.317, 0.049),
                    (0.36, 0.037),
                    (0.434, 0.056),
                    (0.525, 0.052),
                ],
                paint,
                seat,
            )
            tube("Foot", (x, y, 0.058), 0.047, 0.016, brass, seat, bevel=0.002)
        beam("Join", (x, -0.263, 0.22), (x, 0.263, 0.22), 0.025, paint, seat)
        post(
            "Ladder",
            x,
            0.263,
            0.563,
            [(0, 0.044), (0.18, 0.03), (0.43, 0.031), (0.584, 0.041), (0.783, 0.032), (0.801, 0.04)],
            paint,
            seat,
        )
        oval("Finial", (x, 0.263, 1.391), (0.058, 0.058, 0.061), worn, seat)
    for h in (0.17, 0.392):
        beam("Step", (-0.295, -0.267, h), (0.295, -0.267, h), 0.029, paint, seat)
        beam("Step", (-0.20, -0.271, h + 0.006), (0.183, -0.271, h + 0.006), 0.027, worn, seat)
    for h in (0.196, 0.39):
        beam("Dowel", (-0.295, 0.267, h), (0.295, 0.267, h), 0.029, paint, seat)
    for h in (0.917, 1.19, 1.298):
        box("Back", (0, 0.263, h), (0.60, 0.051, 0.066 if h < 1 else 0.088), paint, seat, 0.019)
    for i in range(7):
        box(
            "Scraped paint",
            (rng.uniform(-0.29, 0.21), -0.352, 0.535 + rng.uniform(-0.019, 0.015)),
            (rng.uniform(0.015, 0.159), 0.004, 0.005),
            worn,
            seat,
            0.001,
            (0, rng.uniform(-0.074, 0.074), 0),
        )
    for i in range(3):
        x = -0.201 + 0.034 * i
        line("Counting", [(x, -0.353, 0.51), (x + 0.011, -0.353, 0.545)], 0.0034, cream, seat)
    for x in (-0.30, 0.30):
        beam("Plug", (x, -0.347, 0.527), (x, -0.36, 0.527), 0.016, brass, seat)
    geranium(seat)


def loaf(name, sections, mat, parent, n=32):
    """Loft elliptical sections along a wrist or phalanx."""
    points = []
    for x, y, z, w, h in sections:
        points.extend((x, y + w * cos(i * TAU / n), z + h * sin(i * TAU / n)) for i in range(n))
    faces = []
    for j in range(len(sections) - 1):
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    faces.extend([tuple(reversed(range(n))), tuple(range(len(points) - n, len(points)))])
    skin = mesh(name, points, faces, mat, parent=parent, smooth=True)
    return skin


def glove_part(root, points, radii, hand, opening, name, band=False, thumb=False):
    # Joint origins are relative to their parent. Flexion never stretches
    # a digit or separates the segments. Each row describes a rest pose.
    parent = root
    for i, (a, b, r, t) in enumerate(zip(points, points[1:], radii, radii[1:])):
        bone = pin(name + " • " + str(i + 1), Vector(a) - (Vector(points[i - 1]) if i else Vector()), parent)
        delta = Vector(b) - Vector(a)
        length = delta.length
        axis = delta.normalized()
        q = axis.to_track_quat("X", "Z")
        phal = pin(name + " • shell", (0, 0, 0), bone, q.to_euler())
        kind = i == len(points) - 2
        sections = [
            (0, 0, 0, r * 0.84, r * 0.83),
            (r * 0.30, 0, 0, r * 0.948, r * 0.937),
            (r * 0.50, 0, 0, r * 0.99, r * 0.979),
            (length * 0.55, 0, 0, (r + t) * 0.495, (r + t) * 0.49),
        ]
        if not kind:
            sections.extend(
                [
                    (length - t * 0.52, 0, 0, t * 0.995, t * 0.975),
                    (length - t * 0.32, 0, 0, t * 0.957, t * 0.937),
                    (length, 0, 0, t * 0.835, t * 0.82),
                ]
            )
        else:
            sections.extend([(length * 0.85, 0, 0, t * 1.01, t * 1.00), (length, 0, 0, t, t * 0.989)])
        if kind:
            sections.extend(
                [
                    (length + t * k, 0, 0, t * w, t * w * 0.986)
                    for k, w in ((0.39, 0.92), (0.73, 0.68), (0.94, 0.33), (0.992, 0.067))
                ]
            )
        loaf(name, sections, hand, phal, 20)
        oval("Knuckle", (0, 0, 0), (r * 0.985,) * 3, hand, bone, n=32)
        if i:
            # These are lacquered wooden puppets, like the school boat.
            axle("Hinge", (0, -r * 0.978, 0), r * 0.285, 0.005, bronze, bone, 0.0008, 12)
            axle("Pin", (0, -r * 1.03, 0), r * 0.185, 0.005, gold, bone, 0.0009, 12)
        if kind:
            if thumb:
                oval(
                    "Thumbnail",
                    Vector(delta) * 0.87 + Vector((-0.001, -t * 0.91, 0.004)),
                    (0.026, 0.006, 0.017),
                    shell,
                    bone,
                    (0.12, -0.39, -0.17),
                )
            else:
                oval(
                    "Nail",
                    Vector(delta) * 0.87 + Vector((-t * 0.87, 0, 0.004)),
                    (0.005, 0.015, 0.018),
                    shell,
                    bone,
                    (0.12, 0.26, 0.16),
                )
        if band and i == 0:
            tube(
                "Her father's ring",
                (length * 0.317, 0, 0),
                r * 1.13,
                0.035,
                gold,
                phal,
                (0, pi / 2, 0),
                40,
                0.0034,
            )
            for j in (-1, 1):
                hoop("Edge", (length * 0.317 + 0.012 * j, 0, 0), r * 1.113, 0.002, gilt, phal, (0, pi / 2, 0))
            hoop("Sea glass", (length * 0.317, 0, 0), r * 1.134, 0.0023, blue, phal, (0, pi / 2, 0))
        for f, u in (
            (168, 1),
            (179, 0.81),
            (186, 0.445),
            (193, 0.02),
            (196, 0),
            (202, 0),
            (207, 0.06),
            (212, 0.26),
            (220, 0.2),
            (227, 0.17),
        ):
            key(bone, f, rot=(0, radians(opening[i]) * u, radians(5 if thumb else 2) * u))
        parent = bone


def sweater(hand):
    yarn = surface("Her father's blue jersey", "154975", 0.83, grain=339, relief=0.0025)
    rib = surface("Rib stitch", "23577f", 0.84, grain=290, relief=0.0018)
    binding = surface("Faded wool", "49748e", 0.89, grain=360, relief=0.0018)
    roll = pin("Cuff", (0.355, 0.057, 0.12), hand, (0, 0.14, -0.019))
    loaf(
        "Sleeve",
        [
            (x, 0, 0, r, r * 0.93)
            for x, r in (
                (0, 0.114),
                (0.06, 0.118),
                (0.120, 0.127),
                (0.158, 0.15),
                (0.195, 0.156),
                (0.227, 0.141),
                (0.266, 0.159),
                (0.318, 0.152),
                (0.49, 0.167),
                (0.64, 0.154),
                (1.43, 0.173),
            )
        ],
        yarn,
        roll,
    )
    for i in range(63):
        a = i * TAU / 63
        line(
            "Rib",
            [
                (x, r * cos(a), r * 0.93 * sin(a))
                for x, r in ((0.001, 0.114), (0.03, 0.116), (0.096, 0.123), (0.13, 0.131))
            ],
            0.0056,
            rib,
            roll,
            round=True,
        )
    for x, r, w, mat in (
        (0.004, 0.113, 0.0095, yarn),
        (0.026, 0.117, 0.003, binding),
        (0.038, 0.119, 0.003, binding),
        (0.132, 0.132, 0.007, yarn),
        (0.186, 0.155, 0.005, binding),
    ):
        line(
            "Hem",
            [(x, r * cos(i * TAU / 64), r * 0.93 * sin(i * TAU / 64)) for i in range(64)],
            w,
            mat,
            roll,
            loop=True,
        )


def reach(handle):
    global shell
    layer("08 • Mara")
    hand = surface("Pearwood", "b87550", 0.54, grain=81, relief=0.00042)
    # The grain follows each carved section. Keep it quiet at macro scale.
    nodes = hand.node_tree.nodes
    wood = rig.linear("ba7953")
    ramp = next(n for n in nodes if n.type == "VALTORGB").color_ramp
    for stop, strength in zip(ramp.elements, (0.79, 1.09)):
        stop.color = (*(x * strength for x in wood), 1)
    fiber = nodes.new("ShaderNodeVectorMath")
    fiber.operation = "MULTIPLY"
    fiber.location = (-1020, 250)
    fiber.inputs[1].default_value = (0.14, 1.07, 1.33)
    coords = next(n for n in nodes if n.type == "TEX_COORD")
    coords.location = (-1250, 350)
    hand.node_tree.links.new(coords.outputs["Object"], fiber.inputs[0])
    hand.node_tree.links.new(fiber.outputs[0], next(n for n in nodes if n.type == "TEX_NOISE").inputs["Vector"])
    shell = surface("Shellac", "dfa17b", 0.43, grain=72, relief=0.00076)
    wrist = pin("03 • A hand on the key", TURN)
    # A right hand seen from the side of the thumb. The index finger hooks
    # over the upper loop. The remaining fingers curl on the far side.
    loaf(
        "Palm",
        [
            (0.108, 0.041, 0.136, 0.051, 0.035),
            (0.126, 0.054, 0.129, 0.082, 0.05),
            (0.155, 0.064, 0.117, 0.105, 0.063),
            (0.197, 0.062, 0.11, 0.119, 0.064),
            (0.249, 0.059, 0.104, 0.111, 0.064),
            (0.283, 0.05, 0.101, 0.108, 0.077),
            (0.326, 0.057, 0.105, 0.093, 0.074),
            (0.378, 0.053, 0.116, 0.092, 0.069),
            (0.441, 0.058, 0.118, 0.097, 0.083),
        ],
        hand,
        wrist,
    )
    oval("Thenar cushion", (0.245, -0.012, 0.075), (0.095, 0.061, 0.069), hand, wrist, (0.018, -0.21, 0.14))
    glove_part(
        wrist,
        [(0.144, -0.010, 0.160), (0.014, -0.004, 0.230), (-0.090, 0.016, 0.193), (-0.115, 0.028, 0.122)],
        (0.036, 0.032, 0.028, 0.026),
        hand,
        (0, 37, 38),
        "Index",
        band=True,
    )
    glove_part(
        wrist,
        [(0.156, 0.049, 0.148), (0.033, 0.069, 0.187), (-0.026, 0.092, 0.125), (-0.012, 0.089, 0.074)],
        (0.034, 0.032, 0.026, 0.024),
        hand,
        (4, 23, 41),
        "Middle",
    )
    glove_part(
        wrist,
        [(0.168, 0.107, 0.136), (0.072, 0.128, 0.151), (0.036, 0.152, 0.099), (0.068, 0.139, 0.057)],
        (0.032, 0.029, 0.025, 0.022),
        hand,
        (6, 27, 38),
        "Ring",
    )
    glove_part(
        wrist,
        [(0.197, 0.158, 0.12), (0.125, 0.169, 0.113), (0.106, 0.172, 0.059), (0.141, 0.157, 0.032)],
        (0.028, 0.025, 0.022, 0.02),
        hand,
        (9, 24, 37),
        "Little finger",
    )
    glove_part(
        wrist,
        [(0.275, -0.015, 0.085), (0.195, -0.068, 0.023), (0.116, -0.070, 0.026), (0.046, -0.049, 0.056)],
        (0.054, 0.047, 0.038, 0.033),
        hand,
        (-6, -15, -27),
        "Thumb",
        thumb=True,
    )
    sweater(wrist)
    # The key moves first. Her grip follows, then gives a little.
    for frame, deg in (
        (0, -14),
        (183, -14),
        (188, -1.6),
        (191, 0),
        (198, 0),
        (201, 4),
        (204, 28),
        (206, 25),
        (214, 25),
        (219, 23),
        (227, 23),
    ):
        key(handle, frame, rot=(0, radians(deg), 0))
    for f, x, y, z, deg in (
        (165, 1.26, -0.16, -0.11, 13),
        (171, 0.892, -0.14, 0.036, 10),
        (179, 0.328, -0.044, 0.123, 5),
        (185, 0.061, -0.015, 0.072, 2),
        (191, 0.007, -0.003, 0.006, 0),
        (195, 0, 0, 0, 0),
        (199, 0, 0, 0, 0),
        (201, 0.0031, 0, 0, 2),
        (204, 0.0041, -0.001, 0, 25.6),
        (206, 0, -0.003, 0, 26),
        (211, 0.004, -0.005, 0.017, 27),
        (216, 0.006, -0.009, 0.011, 24),
        (221, 0.005, -0.007, 0.008, 23),
        (227, 0.004, -0.007, 0.005, 23),
    ):
        key(wrist, f, TURN + Vector((x, y, z)), (0, radians(deg), 0))


def read_me(scene):
    note = bpy.data.texts.new("Start here")
    note.write("""A Borrowed Hour
One turn • 24 frames per second

F0     The last tick. Watch the red hand miss the notch twice.
F72    How tall she got. Begin at the chair. The ferry bell rings at F114.
F168   The other hand. The brass starts moving before her fingers close.

Try F183, F199 and F204. Who makes the first move?
To change the shot, edit the camera in collection 07. To change the
response, key the wrist (03 • A hand on the key) or one finger in 08.
Press F12 for a still. The sound strip is packed. Save a new copy.
""")
    scene["Source"] = "A Borrowed Hour • The good blue jersey"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument(
        "--mix", type=Path, help="Pack a 9.5s, 48 kHz stereo PCM WAV in place of the bundled soundtrack."
    )
    parser.add_argument("--samples", type=int, choices=range(1, 513), default=48, metavar="1-512")
    parser.add_argument("--draft", action="store_true", help="Half size previews")
    parser.add_argument("--optix", action="store_true", help="Use NVIDIA OptiX for this process")
    frames = parser.add_mutually_exclusive_group()
    frames.add_argument("--frames", nargs="+", type=int, choices=range(END), metavar="0-227")
    frames.add_argument("--render", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    rig.require_fresh_studio(parser, __file__)
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if not any(h.__name__ == "private_scene" for h in bpy.app.handlers.save_pre):
        parser.error("Start with src/blender/private-scene.py")
    s = rig.SCENE = bpy.context.scene
    s.name = "A Borrowed Hour • One turn"
    s.render.engine = "CYCLES"
    s.render.resolution_x = 1920
    s.render.resolution_y = 1080
    s.render.resolution_percentage = 100
    s.render.fps, s.render.fps_base = 24, 1
    s.frame_start, s.frame_end = 0, END - 1
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGB"
    s.render.filepath = "//frames/"
    s.render.use_motion_blur = True
    s.render.motion_blur_shutter = 0.31
    s.cycles.samples = args.samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.cycles.diffuse_bounces = 2
    s.cycles.glossy_bounces = 3
    s.cycles.transparent_max_bounces = 12
    s.cycles.sample_clamp_indirect = 5
    s.cycles.seed = 24
    s.world = bpy.data.worlds.new("Before sunrise")
    s.world.color = rig.linear("476484")
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    palette()
    clock = tide_face()
    handle = winding_key(clock)
    observatory()
    chair()
    reach(handle)
    daylight()
    glitter()
    photography()
    cuts = sorted((m.frame, m.camera) for m in s.timeline_markers if m.camera)
    if [start for start, _ in cuts] != [0, 72, 168]:
        raise RuntimeError("Check the three camera cuts")
    s.frame_set(0)
    s.camera = cuts[0][1]
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"
            area.spaces.active.overlay.show_overlays = False
            area.spaces.active.shading.color_type = "MATERIAL"
    read_me(s)
    rig.save_with_sound(
        s,
        out,
        args.mix,
        title="One turn",
        label="Clock • spring, ferry bell and key",
        wav="One turn.wav",
        movie=Path(__file__).with_name("miniature.mp4"),
        size=5631283,
        digest="642d5500061f6ce6a11d1e9b1cd5c00db6f61fcc32051bb6f2012763ee388d6a",
    )
    print("GameBrain Blender version: " + bpy.app.version_string)
    if args.optix:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        if not any(d.type == "OPTIX" for d in prefs.devices):
            raise RuntimeError("No OptiX device available")
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        s.cycles.device = "GPU"
    s.render.resolution_percentage = 50 if args.draft else 100
    s.render.use_persistent_data = True
    for f in range(END) if args.render else dict.fromkeys(args.frames or []):
        s.frame_set(f)
        if s.camera != next(c for start, c in reversed(cuts) if start <= f):
            raise RuntimeError("Wrong camera at F%d" % f)
        s.render.filepath = str(out / ("F%03d.png" % f))
        if "FINISHED" not in bpy.ops.render.render(write_still=True):
            raise RuntimeError("Missing picture F%d" % f)


if __name__ == "__main__":
    main()
