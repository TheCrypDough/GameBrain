"""One portable video edit made from local 3D scenes on their own clocks."""

import json
from pathlib import Path

import bpy
from mathutils import Vector


def caption(strips, index, shot, face):
    begin = shot["start"] + 1
    length = shot["end"] - shot["start"]
    parameters = strips.bl_rna.functions["new_effect"].parameters
    args = {"length": length} if "length" in parameters else {"frame_end": begin + length}
    item = strips.new_effect(f"Caption {index}", type="TEXT", channel=2, frame_start=begin, **args)
    item.text = shot["text"]
    if item.text != shot["text"]:
        raise ValueError("The caption does not fit this Blender text strip.")
    item.font = face
    item.font_size = 34 if len(item.text) <= 170 else 27
    item.wrap_width = .81
    item.anchor_y = "BOTTOM"
    item.location = (.5, .073)
    item.color = (1, .974, .911, 1)
    item.use_box = True
    item.box_color = (.003, .011, .017, .88)
    item.box_margin = .013
    if hasattr(item, "box_roundness"):
        item.box_roundness = .32
    item.select = False


def fill_at_mark(scene, kit, index):
    # A broad, editable bounce just above the control mark lets the
    # audience read details that would be lost inside a backlit room.
    cut = json.loads(Path("cut.json" if index == 1 else "cut2.json").read_text(encoding="utf8"))
    if cut["coast"]:
        return
    pose = kit["film"]["frames"][cut["starts"][2] - 1]
    x, y, z = pose["eye"]
    u, v, w = pose["forward"]
    light = bpy.data.lights.new("Soft fill", "AREA")
    light.energy = 315
    light.size = 3.8
    light.color = (1, .90, .79)
    obj = bpy.data.objects.new("Soft fill", light)
    scene.collection.objects.link(obj)
    obj.location = (x, -z, y + .93)
    obj.rotation_euler = Vector((u, -w, v - .26)).to_track_quat("-Z", "Y").to_euler()


def edit(make_set):
    plan = json.loads(Path("edit.json").read_text(encoding="utf8"))
    master = bpy.context.scene
    rooms = []
    for index, duration in enumerate(plan["durations"], 1):
        bpy.context.window.scene = bpy.data.scenes.new("Set")
        scene, kit = make_set(["sequence"], "" if index == 1 else "2")
        fill_at_mark(scene, kit, index)
        if (scene.frame_start, scene.frame_end, scene.render.fps) != (1, duration, 24):
            raise ValueError("Check the duration of the 3D scene.")
        scene.name = f"{index:02d} · Set"
        scene.render.filepath = f"//Set {index} renders/Frame-"
        # Names such as Sun, Ferry and Walkthrough are import anchors for
        # each new rig. Keep those names available to the next set.
        for obj in list(scene.objects):
            obj.name = f"{index:02d} · {obj.name}"
        for layer in list(scene.collection.children):
            layer.name = f"{index:02d} · {layer.name}"
        if glass := bpy.data.materials.get("glass"):
            glass.name = f"{index:02d} · glass"
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = scene.camera
        rooms.append(scene)

    bpy.context.window.scene = master
    master.name = "Film"
    master.frame_start = 1
    master.frame_end = sum(plan["durations"])
    master.render.fps, master.render.fps_base = 24, 1
    master.render.resolution_x, master.render.resolution_y = 1280, 720
    master.render.resolution_percentage = 100
    master.render.filepath = "//Film renders/Frame-"
    master.render.use_sequencer = True
    master.render.sequencer_gl_preview = "SOLID"
    master.display.shading.color_type = "TEXTURE"
    master.view_settings.view_transform = "Standard"
    editor = master.sequence_editor_create()
    name = "AtkinsonHyperlegible-Regular.ttf"
    face = bpy.data.fonts.load(str(Path(name).resolve()))
    face.pack()
    face.filepath = "/" * len(face.filepath.encode("utf8"))
    face.filepath = "//" + name
    bpy.data.texts.new("OFL.txt").write(Path("OFL.txt").read_text(encoding="utf8"))
    strips = editor.strips if hasattr(editor, "strips") else editor.sequences
    offset = 0
    for index, scene in enumerate(rooms, 1):
        item = strips.new_scene(scene.name, scene, 1, offset + 1)
        item.scene_input = "CAMERA"
        item.select = False
        for marker in scene.timeline_markers:
            master.timeline_markers.new(f"{index} · {marker.name}", frame=offset + marker.frame)
        offset += scene.frame_end
    for index, shot in enumerate(plan["captions"], 1):
        caption(strips, index, shot, face)
    master.frame_set(1)

    # Keep the Animation workspace for moving a camera in either numbered set.
    area = max((a for a in bpy.context.screen.areas if a.type == "VIEW_3D"), key=lambda a: a.width)
    area.type = "SEQUENCE_EDITOR"
    space = area.spaces.active
    space.view_type = "SEQUENCER_PREVIEW"
    if hasattr(space, "use_zoom_to_fit"):
        space.use_zoom_to_fit = True
    bpy.context.workspace.name = "Film edit"
    region = next((r for r in area.regions if r.type == "WINDOW"), None)
    if region:
        with bpy.context.temp_override(area=area, region=region):
            if bpy.ops.sequencer.view_all.poll():
                bpy.ops.sequencer.view_all()
    return master
