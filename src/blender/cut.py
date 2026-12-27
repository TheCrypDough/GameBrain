"""Rebuild one approved Story lab film as editable, script-free Blender keys."""
import math
from pathlib import Path

import bpy
from mathutils import Matrix, Vector


def material(name, rgb, glow=0):
    paint = bpy.data.materials.new(name)
    paint.diffuse_color = (*rgb, 1)
    if bpy.app.version < (5, 0, 0):
        paint.use_nodes = True
    bsdf = paint.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    if glow:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1)
        bsdf.inputs["Emission Strength"].default_value = glow
    return paint


def shape(name, layer, move, paint, parent=None):
    obj = bpy.context.object
    obj.name, obj.parent = name, parent
    obj.data.materials.append(paint)
    move(obj, layer)
    return obj


def horizon(scene, time):
    # At shallow camera angles the sky and its reflection must stay distinct.
    low, middle, high = {
        "sunset": ((2.10, 1.17, .64), (.80, .55, .68), (.11, .29, .53)),
        "afternoon": ((1.65, 1.86, 2.06), (.68, 1.05, 1.45), (.10, .37, .72)),
        "blue": ((.61, .59, .88), (.23, .31, .62), (.052, .078, .23)),
    }[time]
    nodes, links = scene.world.node_tree.nodes, scene.world.node_tree.links
    bg = nodes.get("Background")
    bg.inputs["Strength"].default_value = .61
    tex = nodes.new("ShaderNodeTexCoord")
    axes = nodes.new("ShaderNodeSeparateXYZ")
    sky = nodes.new("ShaderNodeValToRGB")
    sky.color_ramp.elements[0].color = (*low, 1)
    sky.color_ramp.elements[1].color = (*high, 1)
    sky.color_ramp.elements[1].position = .45
    sky.color_ramp.elements.new(.158).color = (*middle, 1)
    tex.location, axes.location, sky.location = (-920, 0), (-705, 0), (-505, 0)
    links.new(tex.outputs["Generated"], axes.inputs[0])
    links.new(axes.outputs["Z"], sky.inputs[0])
    links.new(sky.outputs[0], bg.inputs[0])
    scene.objects["Sun"].data.angle = .051
    # Reduce the opacity of these particular windows to read the boat action.
    glass = bpy.data.materials.get("glass")
    if glass:
        opacity = glass.node_tree.nodes.get("Math")
        if opacity and opacity.operation == "MULTIPLY":
            opacity.inputs[1].default_value = .05
    scene.view_settings.exposure = .39
    scene.view_settings.look = "AgX - Medium High Contrast"


def water(scene, layer, move):
    # The Tide Room terrace ends 14 metres north of the entrance.
    scene.objects["Practice ground"].location.y = -1036
    scene.camera.data.clip_end = 2200
    bpy.ops.mesh.primitive_plane_add(size=2100, location=(0, 1050, -3.17))
    sea = material("Deep water", (.027, .126, .166))
    shape("Sea", layer, move, sea)
    nodes, links = sea.node_tree.nodes, sea.node_tree.links
    surf = nodes.get("Principled BSDF")
    surf.inputs["Roughness"].default_value = .17
    surf.inputs["Metallic"].default_value = .16
    surf.inputs["IOR"].default_value = 1.27
    tex = nodes.new("ShaderNodeTexCoord")
    stretch = nodes.new("ShaderNodeVectorMath")
    stretch.operation = "MULTIPLY"
    stretch.inputs[1].default_value = (.21, .98, 1)
    noise = nodes.new("ShaderNodeTexNoise")
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = .36
    wave = noise.inputs["W"]
    wave.default_value = 0
    wave.keyframe_insert(data_path="default_value", frame=1)
    wave.default_value = scene.frame_end / scene.render.fps * .29
    wave.keyframe_insert(data_path="default_value", frame=scene.frame_end)
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = .68
    bump.inputs["Distance"].default_value = .27
    tint = nodes.new("ShaderNodeValToRGB")
    tint.color_ramp.elements[0].position = .28
    tint.color_ramp.elements[0].color = (.013, .069, .115, 1)
    tint.color_ramp.elements[1].position = .72
    tint.color_ramp.elements[1].color = (.34, .58, .64, 1)
    tint.location = (-490, 160)
    for idx, node in enumerate((bump, noise, stretch, tex)):
        node.location = (-475 - 205 * idx, -250)
    links.new(tex.outputs["Object"], stretch.inputs[0])
    links.new(stretch.outputs[0], noise.inputs["Vector"])
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    links.new(noise.outputs["Fac"], tint.inputs["Fac"])
    links.new(tint.outputs["Color"], surf.inputs["Base Color"])
    links.new(bump.outputs["Normal"], surf.inputs["Normal"])


def islands(layer, move):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 14, -2.03))
    edge = shape("Quay", layer, move, material("Slate", (.05, .061, .055)))
    edge.scale = (2100, .1, 4)
    distant = material("Far bank", (.195, .188, .243), .34)
    near = material("Near bank", (.255, .20, .19), .32)
    for i in range(23):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8,
                                             location=(math.sin(i * 2.6) * 248, 107 + (i % 5) * 34, -6))
        island = shape("Island", layer, move, distant if i % 3 else near)
        island.scale = (33 + i % 4 * 17, 18, (8 + i % 7 * 1.5) * .76)
        for v in island.data.vertices:
            v.co.z *= .89 + .17 * math.sin(v.co.x * 9 + v.co.y + island.location.x)


def angle(x, y, z):
    # Three uses YXZ about east, up and south. Blender uses east, north, up.
    return (Matrix.Rotation(y, 3, "Z") @ Matrix.Rotation(x, 3, "X") @ Matrix.Rotation(-z, 3, "Y")).to_quaternion()


def pose(obj, frame, pos, rotation, scale):
    obj.location, obj.scale = pos, scale
    if obj.rotation_quaternion.dot(rotation) < 0:
        rotation.negate()
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = rotation
    for prop in ("location", "rotation_quaternion", "scale"):
        obj.keyframe_insert(data_path=prop, frame=frame)


def visible(obj, frame, on):
    if frame == 1 or obj.hide_render == on:
        obj.hide_render = obj.hide_viewport = not on
        for prop in ("hide_render", "hide_viewport"):
            obj.keyframe_insert(data_path=prop, frame=frame)


def rig(ship, key, frames, layer, move, xyz, bronze, light):
    name = ship.name
    base = bpy.data.objects.new(name + " platform", None)
    base.empty_display_size = .32
    layer.objects.link(base)
    model = bpy.data.objects.new(name + " model", ship.data)
    layer.objects.link(model)
    model.parent = base
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=.285, radius2=.335, depth=.045, location=(0, 0, -.03))
    seat = shape(name + " brass", layer, move, bronze, base)
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=.31, depth=.015, location=(0, 0, -.006))
    dial = shape(name + " dial", layer, move, light, base)
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=.018, radius2=.009, depth=1)
    stem = shape(name + " arm", layer, move, bronze)
    pivot = Vector((0, 8.8, 1.49))
    for i, pair in enumerate(frames, 1):
        p = pair[key]
        visible(ship, i, p["size"] > .001)
        if p["size"] > .001:
            pose(ship, i, xyz(p["position"]), angle(*p["rotation"]), (p["size"],) * 3)
        for part in (base, stem, model, seat, dial):
            visible(part, i, p["stemSize"] > .001)
        if p["stemSize"] <= .001:
            continue
        end = xyz(p["platform"])
        arm = end - pivot
        base.location, base.scale = end, (p["scale"],) * 3
        base.keyframe_insert(data_path="location", frame=i)
        base.keyframe_insert(data_path="scale", frame=i)
        pose(stem, i, pivot + arm * .5, arm.to_track_quat("Z", "Y"), (p["stemSize"], p["stemSize"], arm.length))
        pose(model, i, (0, 0, .022), angle(0, p["turn"], p["rotation"][2]), (.063,) * 3)


def add_cut(scene, cut, time, group, move, xyz):
    scene.name = "Film"
    scene.render.filepath = "//Film renders/Frame-"
    for start, name in zip(cut["starts"], ("Opening", "Clue", "Reaction", "Payoff"), strict=True):
        scene.timeline_markers.new(name, frame=start + 1)
    if "Film.vtt" not in bpy.data.texts:
        bpy.data.texts.new("Film.vtt").write(Path("Film.vtt").read_text(encoding="utf8"))
    if cut["coast"]:
        layer = group(scene, "Coast")
        horizon(scene, time)
        water(scene, layer, move)
        islands(layer, move)
    if cut.get("boats"):
        layer = group(scene, "Clock")
        bronze = material("Polished brass", (.80, .38, .063))
        bronze.node_tree.nodes.get("Principled BSDF").inputs["Metallic"].default_value = .44
        rig(scene.objects["Ferry"], "left", cut["boats"], layer, move, xyz, bronze,
            material("Amber", (1, .774, .256), 1.2))
        rig(scene.objects["School"], "right", cut["boats"], layer, move, xyz, bronze,
            material("Turquoise", (.084, .73, .663), 1.2))
    scene.frame_set(1)
