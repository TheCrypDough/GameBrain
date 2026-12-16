"""Create North Sound, a three-second original shot for Weather Signal.

Run in Blender with factory startup and an unused .blend destination after --.
The waves and the three hulls share one field. No external data or drivers.
"""
from math import atan2, cos, pi, sin, sqrt
from pathlib import Path
from random import Random
import sys

import bpy
from mathutils import Vector

path = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
if path.suffix != ".blend" or path.exists():
    raise ValueError("Supply a new .blend destination.")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "North Sound"
scene.frame_start, scene.frame_end, scene.render.fps = 1, 72, 24
scene.world = bpy.data.worlds.new("Blue hour")
scene.world.color = (.08, .155, .26)
rng = Random(8757)


def paint(name, rgb, glow=0, metal=0, rough=.39):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    p = mat.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if glow:
        p.inputs["Emission Color"].default_value = (*rgb, 1)
        p.inputs["Emission Strength"].default_value = glow
    return mat


def put(name, data, p, parent=None):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = p
    return obj


def mesh(name, p, vertices, faces, color, parent=None, edge=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.materials.append(color)
    obj = put(name, data, p, parent)
    if edge:
        bevel = obj.modifiers.new("Worn edges", "BEVEL")
        bevel.width, bevel.segments = edge, 2
    return obj


def block(name, p, size, color, parent=None, edge=.012):
    x, y, z = (v / 2 for v in size)
    return mesh(name, p, [(a, b, c) for c in (-z, z) for b in (-y, y) for a in (-x, x)],
                [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (2, 0, 4, 6)],
                color, parent, edge)


def spool(name, p, radius, top, h, color, parent=None, n=16):
    verts = [(r * cos(pi * 2 * i/n), r * sin(pi * 2 * i/n), z)
             for z, r in [(-h/2, radius), (h/2, top)] for i in range(n)]
    sides = [(i, (i+1) % n, n + (i+1) % n, n + i) for i in range(n)]
    return mesh(name, p, verts, [tuple(reversed(range(n))), tuple(range(n, n*2)), *sides], color, parent)


def cable(p, q, radius, color, parent=None):
    axis = Vector(q) - Vector(p)
    rod = spool("Rigging", (Vector(q) + Vector(p))/2, radius, radius, axis.length, color, parent, 8)
    rod.rotation_euler = axis.to_track_quat("Z", "Y").to_euler()
    return rod


def point(name, p, power, color, parent=None):
    light = bpy.data.lights.new(name, "POINT")
    light.color, light.energy, light.shadow_soft_size = color, power, .38
    return put(name, light, p, parent)


def soft(name, p, target, size, energy, color):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.color, data.shape, data.size = energy, color, "DISK", size
    obj = put(name, data, p)
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


iron = paint("Cast iron", (.018, .033, .058), metal=.48)
hull = paint("Coast red", (.69, .043, .012))
pine = paint("Pine green", (.018, .23, .24))
ivory = paint("Old ivory", (.85, .72, .54))
honey = paint("Ochre", (.97, .31, .026))
brass = paint("Polished brass", (.82, .385, .083), metal=.73)
rope = paint("Salt rope", (.41, .249, .163))
unlit = paint("Cold glass", (.014, .072, .105), metal=.35, rough=.21)
flame = paint("Amber lamp", (1., .43, .076), glow=14)
warm = paint("Cabin", (1., .39, .073), glow=3.5)
flags = paint("Signal red", (.85, .05, .015), glow=.23)
water = paint("Petrol blue", (.014, .175, .21), metal=.32, rough=.235)


def turbulence(material, scale, wind):
    """Stretch the small ripples and cloud banks across the wind."""
    nodes, link = material.node_tree.nodes, material.node_tree.links.new
    geometry = nodes.new("ShaderNodeNewGeometry")
    coords = nodes.new("ShaderNodeVectorMath")
    coords.operation = "MULTIPLY"
    coords.inputs[1].default_value = scale
    noise = nodes.new("ShaderNodeTexNoise")
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = 1
    noise.inputs["Detail"].default_value = 4
    noise.inputs["Roughness"].default_value = .52
    for frame, value in [(1, 0), (72, wind)]:
        noise.inputs["W"].default_value = value
        noise.inputs["W"].keyframe_insert(data_path="default_value", frame=frame)
    link(geometry.outputs["Position"], coords.inputs[0])
    link(coords.outputs[0], noise.inputs["Vector"])
    return noise.outputs["Fac"]

# A scaled version of fixtures/three/weather-signal/coast.mjs. Preserve
# steepness and derive the new angular frequency from the wavelength.
scale = 3.3
waves = [(x, y, k/scale, a*scale) for x, y, k, a in [
    (.8, .6, 2.5, .05), (-.28, .96, 4.4, .022), (.6, -.8, 6.9, .014)
]]


def height(x, y, time):
    return sum(a*sin(k*(x*dx + y*dy) - sqrt(9.81*k)*time) for dx, dy, k, a in waves)


def water_mesh():
    nx, ny = 166, 162
    surface = [(-24 + i*.224, -16 + j*.231, 0) for j in range(ny) for i in range(nx)]
    faces = [(i, i+1, i+nx+1, i+nx) for i in range(nx*(ny-1)) if i % nx < nx-1]
    sea = mesh("Swell", (0, 0, 0), surface, faces, water)
    sea.shape_key_add(name="Still water")
    for index, (dx, dy, k, a) in enumerate(waves):
        # sin(x-t) = sin(x) cos(t) - cos(x) sin(t). Two morph weights
        # per component avoid 72 full copies of the surface.
        for name, space, phase in [("in phase", sin, cos), ("quadrature", cos, lambda t: -sin(t))]:
            key = sea.shape_key_add(name=f"Sea {index+1} {name}", from_mix=False)
            key.slider_min = -1
            key.data.foreach_set("co", [c for x, y, _ in surface for c in (x, y, a*space(k*(x*dx+y*dy)))])
            for frame in range(1, 73):
                key.value = phase(sqrt(9.81*k)*(frame-1)/24)
                key.keyframe_insert(data_path="value", frame=frame)
    nodes = water.node_tree.nodes
    link = water.node_tree.links.new
    geometry = nodes.new("ShaderNodeNewGeometry")
    split = nodes.new("ShaderNodeSeparateXYZ")
    remap = nodes.new("ShaderNodeMapRange")
    remap.inputs["From Min"].default_value = -.27
    remap.inputs["From Max"].default_value = .3
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (.004, .017, .05, 1)
    ramp.color_ramp.elements[1].color = (.56, .85, .86, 1)
    ramp.color_ramp.elements.new(.55).color = (.004, .072, .14, 1)
    ramp.color_ramp.elements.new(.86).color = (.032, .28, .33, 1)
    ramp.color_ramp.elements.new(.887).color = (.29, .63, .67, 1)
    ripples = turbulence(water, (1.7, 5.7, .6), .82)
    relief = nodes.new("ShaderNodeBump")
    relief.inputs["Strength"].default_value = .65
    relief.inputs["Distance"].default_value = .11
    link(ripples, relief.inputs["Height"])
    link(relief.outputs[0], nodes.get("Principled BSDF").inputs["Normal"])
    variation = nodes.new("ShaderNodeMapRange")
    variation.inputs["To Min"].default_value = -.53
    variation.inputs["To Max"].default_value = .53
    tint = nodes.new("ShaderNodeMath")
    tint.operation = "ADD"
    link(ripples, variation.inputs[0])
    link(variation.outputs[0], tint.inputs[1])
    link(geometry.outputs["Position"], split.inputs[0])
    link(split.outputs["Z"], remap.inputs[0])
    link(remap.outputs[0], tint.inputs[0])
    link(tint.outputs[0], ramp.inputs[0])
    link(ramp.outputs[0], nodes.get("Principled BSDF").inputs["Base Color"])


water_mesh()
# Distant layers of cut-paper hills and a glowing slit between squalls.
haze = paint("Rose horizon", (.07, .09, .15), glow=1.18)
clouds = turbulence(haze, (.108, .04, .62), .175)
nodes, link = haze.node_tree.nodes, haze.node_tree.links.new
vertical = nodes.new("ShaderNodeSeparateXYZ")
link(nodes.new("ShaderNodeNewGeometry").outputs["Position"], vertical.inputs[0])
gradient = nodes.new("ShaderNodeMapRange")
gradient.inputs["From Min"].default_value = -2
gradient.inputs["From Max"].default_value = 14
gradient.inputs["To Min"].default_value = -.35
gradient.inputs["To Max"].default_value = .69
link(vertical.outputs["Z"], gradient.inputs[0])
shade = nodes.new("ShaderNodeMath")
shade.operation = "ADD"
link(gradient.outputs[0], shade.inputs[0])
link(clouds, shade.inputs[1])
sky = nodes.new("ShaderNodeValToRGB")
sky.color_ramp.elements[0].color = (1.7, .68, .19, 1)
sky.color_ramp.elements[1].color = (.017, .059, .14, 1)
sky.color_ramp.elements.new(.39).color = (1., .32, .15, 1)
sky.color_ramp.elements.new(.53).color = (.31, .17, .24, 1)
sky.color_ramp.elements.new(.64).color = (.08, .13, .24, 1)
link(shade.outputs[0], sky.inputs[0])
link(sky.outputs[0], nodes.get("Principled BSDF").inputs["Emission Color"])
block("Sky", (0, 34, 8), (100, .1, 28), haze, edge=0)
for j, (depth, color) in enumerate([(24, (.17, .19, .34)), (18, (.07, .13, .24)), (13, (.021, .069, .106))]):
    ridge = paint(f"Headland {j+1}", color, glow=.82)
    for i in range(34):
        x = -26 + 1.28*i
        h = (1 + .4*sin(x*.6+j) + .28*sin(x*.83-j) + rng.random()*.46) * (4.1-j)
        rock = spool("Distant rock", (x, depth+rng.random(), 0), rng.uniform(2, 5), .22, h, ridge, n=7)
        rock.rotation_euler.y = rng.uniform(-.6, .6)
        if j == 2 and abs(x+4) > 4:
            for k in [-1, 0, 1]:
                spool("Spruce", (x+.26*k, depth, .42*h), .34, .01, rng.uniform(.7, 2.5), ridge, n=6)


def trawler(name, x, y, heading, color, lit):
    boat = put(name, None, (x, y, 0))
    # Keel, waterline, flared bow, high-contrast trim and cap rail.
    outline = [(-1.45, -.46), (-.57, -.61), (.7, -.53), (1.22, -.33), (1.7, 0),
               (1.22, .33), (.7, .53), (-.57, .61), (-1.45, .46)]
    def band(lo, hi, a, b, paint_color):
        verts = [(i*s, j*s, z+max(i-.45, 0)**2*.126) for z, s in [(lo, a), (hi, b)] for i, j in outline]
        faces = [(i, (i+1) % 9, 9 + (i+1) % 9, 9+i) for i in range(9)]
        mesh("Hull band", (0, 0, 0), verts, [*faces, tuple(reversed(range(9))), tuple(range(9, 18))], paint_color, boat, .012)

    band(-.49, .11, .68, .95, iron)
    band(.11, .48, .95, 1, color)
    band(.48, .536, 1, 1.01, ivory)
    band(.536, .596, 1.015, 1.02, iron)
    block("Wheelhouse", (-.24, 0, .83), (1.43, .95, .55), ivory, boat, .045)
    block("Windshield", (-.22, 0, 1.225), (1.35, .895, .46), warm if lit else unlit, boat, .025)
    for i in [-.883, -.46, -.02, .43]:
        for side in [-.45, .45]:
            block("Window post", (i, side, 1.225), (.052, .057, .5), ivory, boat)
    for side in [-1, 1]:
        cable((.4, .51*side, .85), (1.5, .14*side, .96), .018, ivory, boat)
        cable((1, .318*side, .63), (1, .318*side, .91), .018, ivory, boat)
        cable((-.21, 0, 2.42), (-1.34, .456*side, .61), .011, iron, boat)
        for i in [-1.15, .49]:
            fender = spool("Fender", (i, side*.596, .51), .089, .096, .44, iron, boat)
            fender.rotation_euler.y = -.16
        for i in [-.73, -.46]:
            spool("Port", (i, side*.48, .846), .078, .078, .02, unlit, boat).rotation_euler.x = pi/2
        # A striped life ring stays readable even on the dark wheelhouse.
        for step in range(16):
            def ring(a):
                return (.11+.18*cos(a), side*.52, .85+.18*sin(a))
            cable(ring(step*pi/8), ring((step+1)*pi/8), .046, ivory if step % 4 == 0 else hull, boat)
    block("Brow", (-.22, 0, 1.465), (1.58, 1.11, .12), color, boat, .036)
    spool("Vent", (-.715, .13, 1.79), .127, .163, .54, iron, boat)
    spool("Stack stripe", (-.715, .13, 1.88), .163, .17, .125, flags, boat)
    spool("Mast", (-.21, 0, 2.09), .047, .031, 1.2, brass, boat)
    cable((-.65, 0, 2.31), (.34, 0, 2.31), .032, iron, boat)
    mesh("Pennant", (-.21, 0, 2.49), [(0, 0, 0), (-.63, -.18, .09), (0, 0, .186)], [(0, 1, 2)], flags, boat)
    spool("Signal lantern", (-.21, 0, 2.789), .134, .134, .254, flame if lit else iron, boat)
    spool("Hood", (-.21, 0, 2.946), .178, .13, .08, iron, boat)
    if lit:
        point("Lamp glow", (-.2, -.17, 2.78), 54, (1., .38, .064), boat)
        point("Window spill", (-.18, -.59, 1.175), 21, (1., .34, .045), boat)
    for frame in range(1, 73):
        t = (frame-1)/24
        xx, yy = x+.11*sin(t*1.1+y), y+.078*sin(2*t+x)
        def sample(u, v):
            return height(xx + u*cos(heading) - v*sin(heading), yy + u*sin(heading) + v*cos(heading), t)
        bow, stern, left, right = sample(1.21, 0), sample(-1.21, 0), sample(0, .52), sample(0, -.52)
        boat.location = (xx, yy, (bow+stern+left+right+2*sample(0, 0))/6)
        boat.rotation_euler = (atan2(left-right, 1.04), -atan2(bow-stern, 2.42), heading)
        for prop in ["location", "rotation_euler"]:
            boat.keyframe_insert(data_path=prop, frame=frame)


trawler("East Light", -5.27, 1.36, .21, pine, True)
trawler("West Light", 4.03, 1.67, 2.86, honey, True)
trawler("Missing Light", -.36, -2.6, -.36, hull, False)


# At frame 1 the post hides part of the dark boat. Sideways camera travel
# clears it without a cut or a focal length change.
post = 1.605
spool("Station post", (post, -11.3, 2.3), .282, .23, 6.8, iron, n=22)
for z in [1.08, 1.24, 3.23, 3.38, 4.4]:
    spool("Collar", (post, -11.3, z), .298, .298, .09, brass, n=22)
for i in range(8):
    spool("Lashing", (post, -11.3, 1.64 + .062*i), .278, .29, .06, rope, n=28)
cable((post, -11.3, 1.96), (-4, -10, -.1), .046, rope)
soft("Cool fill", (4, -7, 10), (0, 1, .6), 9, 840, (.52, .75, 1))
soft("Last light", (-8, 8, 7), (0, 0, .44), 6, 2150, (1, .43, .23))
soft("Sky", (2, 5, 11), (0, 0, .14), 11, 1440, (.4, .69, 1))
soft("Keeper's window", (3, -13.6, 4.8), (post, -11.3, 3), 3, 126, (1., .42, .087))

# Rain in world space, with a prevailing crosswind and parallax.
rain = paint("Shower", (.29, .55, .72), glow=.38)
verts, faces = [], []
for i in range(2200):
    x, y, z = rng.uniform(-12, 19), rng.uniform(-10, 10), rng.uniform(.1, 32)
    length = rng.uniform(.08, .21)
    verts.extend([(x-.007, y, z), (x+.007, y, z), (x+length*.34, y, z+length)])
    faces.append((3*i, 3*i+1, 3*i+2))
shower = mesh("Shower", (0, 0, 0), verts, faces, rain)
for frame in range(1, 73):
    shower.location = Vector((-7.6, 0, -22.4)) * ((frame-1)/71)
    shower.keyframe_insert(data_path="location", frame=frame)
camera = put("Gantry", bpy.data.cameras.new("Keeper lens"), (0, 0, 0))
scene.camera = camera
camera.data.lens = 41
for frame, location, aim in [
        (1, (3, -17, 3.2), (.16, .8, 1.33)),
        (61, (5.35, -15.2, 3.85), (-.41, .43, 1.11)),
        (72, (5.35, -15.2, 3.85), (-.41, .43, 1.11))]:
    camera.location = location
    camera.rotation_euler = (Vector(aim) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    camera.keyframe_insert(data_path="location", frame=frame)
    camera.keyframe_insert(data_path="rotation_euler", frame=frame)
scene.view_settings.look = "AgX - Medium High Contrast"
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=False)
print("GameBrain Blender version:", bpy.app.version_string)
