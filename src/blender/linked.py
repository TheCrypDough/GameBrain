"""Separate an original, host-built layout into three linked art files."""
import json
import runpy
from pathlib import Path

import bpy
from mathutils import Vector

DEPARTMENTS = ("Ground", "Architecture", "Props")


def member(name):
    if name == "Practice ground" or name.startswith("floor-"):
        return "Ground"
    if name.startswith(("wall-", "door-", "window-", "ceiling-")):
        return "Architecture"
    return "Props"


def attach(obj, parent):
    original = obj.matrix_world.copy()
    obj.parent = parent
    obj.matrix_parent_inverse = parent.matrix_world.inverted()
    obj.matrix_world = original


def move(obj, target):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    target.objects.link(obj)


def department(stage, name):
    scene = bpy.data.scenes.new(name)
    scene.unit_settings.system = "METRIC"
    scene.render.fps = stage.render.fps
    scene.frame_end = stage.frame_end
    scene.world = stage.world.copy()
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.resolution_percentage = 100
    scene.render.filepath = "//" + name + " previews/Frame-"
    # Only the named collection links back into the assembly. The copy
    # of the lens track and sun here is a reference for the artist.
    scene.collection.objects.link(stage.camera)
    scene.camera = stage.camera
    scene.collection.objects.link(stage.objects["Sun"])
    art = bpy.data.collections.new(name)
    scene.collection.children.link(art)
    bounds = bpy.data.collections.new(name + " · Collision")
    art.children.link(bounds)
    bounds.hide_render = True
    return scene, art, bounds


def hide_proxies(parent, name):
    # Use the local view layer eye. A global viewport disable would be
    # read-only on a linked collection and can suppress transform updates.
    parent.children[name].children[name + " · Collision"].hide_viewport = True


def edit_view(name):
    mesh = [obj for obj in bpy.data.collections[name].objects
            if obj.type == "MESH" and obj.name != "Practice ground"]
    if mesh:
        coords = [obj.matrix_world @ Vector(v) for obj in mesh for v in obj.bound_box]
        low = Vector([min(p[j] for p in coords) for j in range(3)])
        high = Vector([max(p[j] for p in coords) for j in range(3)])
        centre, radius = .5 * (low + high), max(2.0, (high - low).length)
    else:
        centre, radius = Vector((0, 0, 0)), 8.0
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.region_3d.view_perspective = "PERSP"
            space.region_3d.view_location = centre
            space.region_3d.view_distance = radius
            space.clip_end = 3000
            space.overlay.show_overlays = True
            space.shading.type = "SOLID"
            space.shading.color_type = "TEXTURE"


def save(target):
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=False, relative_remap=False)


def describe(layer, report):
    art = bpy.data.collections[layer]
    bounds = art.children[layer + " · Collision"]
    proxies = {}
    for item in bounds.objects:
        if not item.parent or item.parent.name not in art.objects:
            raise ValueError("Unattached proxy")
        proxies.setdefault(item.parent.name, []).append(item.name)
    file = layer + ".blend"
    images = {}
    for obj in sorted(art.objects, key=lambda v: v.name):
        if obj.type != "MESH" or obj.name == "Practice ground":
            continue
        points = [obj.matrix_world @ Vector(p) for p in obj.bound_box]
        slots = []
        for slot in obj.material_slots:
            mat = slot.material
            maps = []
            for node in mat.node_tree.nodes if mat.node_tree else []:
                if node.type != "TEX_IMAGE" or not node.image:
                    continue
                image = node.image
                if not image.packed_file:
                    raise ValueError("Missing packed texture")
                maps.append(image.name)
                images[image.name] = dict(file=file, name=image.name, width=image.size[0],
                                          height=image.size[1], packedBytes=image.packed_file.size)
            slots.append(dict(name=mat.name, maps=sorted(set(maps))))
        report["parts"].append(dict(
            name=obj.name, file=file, parent=obj.parent.name if obj.parent else None,
            pivot=list(obj.matrix_world.translation),
            min=[min(p[i] for p in points) for i in range(3)],
            max=[max(p[i] for p in points) for i in range(3)],
            triangles=len(obj.data.loop_triangles), slots=slots,
            proxies=sorted(proxies.get(obj.name, []))))
    report["images"].extend(images[key] for key in sorted(images))


def write_set(target, stage, kit):
    target = Path(target)
    files = {name: target.with_name(name + ".blend") for name in DEPARTMENTS}
    layers = {name: department(stage, name) for name in DEPARTMENTS}
    geometry = bpy.data.collections["Geometry"]
    collision = bpy.data.collections["Collision"]
    visible = {o.name: o for o in geometry.objects}
    # The tag binds the anonymized prop to the exported revision. It carries
    # no original object identifier, project ID, path or project title.
    tags = json.loads(target.with_name("prop-tags.json").read_text(encoding="utf8"))
    if set(tags) != {p["id"] for p in kit["plan"]["props"]}:
        raise ValueError("Incomplete prop tags")
    for key, value in tags.items():
        visible[key]["gamebrain_set"] = value
        visible[key]["gamebrain_part"] = key
    walls = {p["id"]: w["id"] for w in kit["plan"]["walls"] for p in w["openings"]}
    bpy.context.view_layer.update()
    for obj in list(geometry.objects):
        name = obj.name
        if obj.type == "LIGHT":
            if obj.data.type == "SUN":
                continue
            name = name.removeprefix("Light ")
            if name in visible:
                attach(obj, visible[name])
        elif name in walls and walls[name] in visible:
            attach(obj, visible[walls[name]])
        move(obj, layers[member(name)][1])
    for obj in list(collision.objects):
        name = obj["owner"]
        # A plain opening may have no visible trim in a blockout.
        parent = visible.get(name) or visible.get(walls.get(name))
        if parent:
            attach(obj, parent)
        move(obj, layers[member(name)][2])
    bpy.data.collections.remove(collision)

    for name, (scene, art, bounds) in layers.items():
        bpy.data.libraries.write(str(files[name]), {scene}, path_remap="RELATIVE_ALL", compress=False)
        bpy.data.scenes.remove(scene)
        bpy.data.collections.remove(art)
        bpy.data.collections.remove(bounds)
    bpy.data.orphans_purge(do_recursive=True)
    save(target)
    for name, file in files.items():
        with bpy.data.libraries.load(str(file), link=True, relative=True) as (_, into):
            into.collections = [name]
        geometry.children.link(into.collections[0])
    bpy.context.view_layer.update()
    links = {lib.filepath for lib in bpy.data.libraries}
    if links != {"//" + path.name for path in files.values()}:
        raise ValueError("Check relative department links.")
    # Blender can keep the old absolute path after the string terminator.
    # Clear that suffix after loading the last link and before writing.
    for lib in bpy.data.libraries:
        relative = lib.filepath
        lib.filepath = "//" + "x" * 1000
        lib.filepath = relative
    for name in files:
        hide_proxies(bpy.context.view_layer.layer_collection.children["Geometry"], name)
    save(target)
    report = dict(format="gamebrain.set.v1", axes=["east", "north", "up"], metres=True,
                  visual=kit["files"]["layout.glb"]["sha256"],
                  collision=kit["files"]["collision.glb"]["sha256"],
                  frames=stage.frame_end, fps=stage.render.fps, parts=[], images=[])
    # Give each artist a complete editable document with a working viewport.
    # These are the three files just generated above, never a submitted blend.
    for name, file in files.items():
        bpy.ops.wm.open_mainfile(filepath=str(file), load_ui=False, use_scripts=False)
        if bpy.context.scene.name != name or bpy.data.libraries:
            raise ValueError("The department is not self contained.")
        bpy.context.scene.frame_set(1)
        # Deselect on each object. Blender's select_all operator can leave
        # hidden collision selected in a later Selected Objects export.
        for obj in bpy.context.scene.objects:
            obj.select_set(False)
        hide_proxies(bpy.context.view_layer.layer_collection, name)
        describe(name, report)
        edit_view(name)
        save(file)
    bpy.ops.wm.open_mainfile(filepath=str(target), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    if (not scene.camera or scene.camera.name != "Walkthrough" or
            {lib.filepath for lib in bpy.data.libraries} != links or
            any(c.is_missing for c in bpy.data.collections)):
        raise ValueError("Check the assembled scene.")

    # Nothing is saved to the scene after this point. The locator only looks
    # at the generated geometry, even if a separate scan is present.
    bpy.data.collections["Geometry"].hide_viewport = False
    bpy.context.view_layer.update()
    sample = runpy.run_path(str(Path(__file__).with_name("set-gate.py")))["matte"]
    sample(scene, report, target.with_name("frames.bin"))
    target.with_name("parts.json").write_text(json.dumps(report, allow_nan=False, indent=2) + "\n", encoding="utf8")
