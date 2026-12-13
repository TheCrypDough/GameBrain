import json
import math
import os
import re
import sys
from collections import Counter
from contextlib import redirect_stdout
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from city_streets import build_streets


class OutsideTerrain(ValueError):
    pass


def align_projection(ground, radius):
    def locate(point):
        gx, gy = point
        radial_ground_z = math.sqrt(radius * radius - gx * gx - gy * gy)
        x, y = gx, gy
        for _ in range(8):
            height, _ = ground(x, y, clamp_edges=True)
            scale = (radius + height) / radial_ground_z
            next_x, next_y = gx * scale, gy * scale
            if max(abs(next_x - x), abs(next_y - y)) <= 0.001:
                return next_x, next_y, *ground(next_x, next_y)
            x, y = next_x, next_y
        raise OutsideTerrain("Footprint height did not converge on the terrain.")

    return locate


def terrain_sampler(tile, grid, radius):
    mesh = BVHTree.FromObject(tile, bpy.context.evaluated_depsgraph_get())
    west, east = grid["westMeters"], grid["eastMeters"]
    south, north = grid["southMeters"], grid["northMeters"]
    margin = min(0.01, grid["metersPerSample"] / 8)
    lower = min(point[2] for point in tile.bound_box) - 10
    upper = max(point[2] for point in tile.bound_box) + 10

    def ground(x, y, clamp_edges=False):
        if not clamp_edges and (x < west - 0.001 or x > east + 0.001 or y < south - 0.001 or y > north + 0.001):
            raise OutsideTerrain("Footprint extends beyond the terrain tile.")
        point = Vector((min(east - margin, max(west + margin, x)),
                        min(north - margin, max(south + margin, y)), upper))
        position, _, _, _ = mesh.ray_cast(point, Vector((0, 0, -1)), upper - lower)
        if position is None:
            raise OutsideTerrain("Terrain surface is missing under a footprint vertex.")
        return float(position.z), 0

    return align_projection(ground, radius)


def regional_sampler(tiles, assets):
    sources = [(asset["grid"], BVHTree.FromObject(tile, bpy.context.evaluated_depsgraph_get()))
               for tile, asset in zip(tiles, assets)]
    west = min(grid["westMeters"] for grid, _ in sources)
    east = max(grid["eastMeters"] for grid, _ in sources)
    south = min(grid["southMeters"] for grid, _ in sources)
    north = max(grid["northMeters"] for grid, _ in sources)
    lower = min(point[2] for tile in tiles for point in tile.bound_box) - 10
    upper = max(point[2] for tile in tiles for point in tile.bound_box) + 10
    radius = assets[0]["anchor"]["radius"]

    def ground(x, y, clamp_edges=False):
        if not clamp_edges and (x < west - 0.001 or x > east + 0.001 or y < south - 0.001 or y > north + 0.001):
            raise OutsideTerrain("Footprint extends beyond the terrain region.")
        x, y = min(east, max(west, x)), min(north, max(south, y))
        for index, (grid, mesh) in enumerate(sources):
            w, e, s, n = (grid[key] for key in ("westMeters", "eastMeters", "southMeters", "northMeters"))
            if w - 1e-7 <= x <= e + 1e-7 and s - 1e-7 <= y <= n + 1e-7:
                point = Vector((x, y, upper))
                direction = Vector((0, 0, -1))
                position, _, _, _ = mesh.ray_cast(point, direction, upper - lower)
                if position is None:
                    # A float32 terrain edge may sit just inside its receipt's decimal edge.
                    margin = min(0.01, grid["metersPerSample"] / 8)
                    point.x, point.y = min(e - margin, max(w + margin, x)), min(n - margin, max(s + margin, y))
                    position, _, _, _ = mesh.ray_cast(point, direction, upper - lower)
                if position is not None:
                    return float(position.z), index
        raise OutsideTerrain("Terrain surface is missing under a footprint vertex.")

    return align_projection(ground, radius)


def extrude(building, locate):
    parts = [(part, [locate(point) for point in part["points"]]) for part in building["parts"]]
    highest = max(point[2] for _, points in parts for point in points)
    bottom = highest + building["baseOffset"]
    top = bottom + building["height"]
    vertices, polygons = [], []
    triangles = 0
    for part, points in parts:
        start = len(vertices)
        count = len(points)
        vertices.extend((x, y, bottom if building["baseOffset"] else z) for x, y, z, _ in points)
        vertices.extend((x, y, top) for x, y, _, _ in points)
        for a, b, c in part["roof"]:
            polygons.append((start + c, start + b, start + a))
            polygons.append((start + count + a, start + count + b, start + count + c))
            triangles += 2
        for ring in part["rings"]:
            for a, b in zip(ring, ring[1:] + ring[:1]):
                polygons.append((start + a, start + b, start + count + b, start + count + a))
                triangles += 2
    return vertices, polygons, top, triangles, parts[0][1][0][3]


def terrain_object(scene, asset):
    dataset = json.loads(scene["Terrain geographic reference"])
    if dataset["schema"] != 1 or dataset["anchor"] != asset["anchor"] or dataset["grid"] != asset["grid"]:
        raise ValueError("The pinned Blender scene does not match the terrain receipt.")
    collections = [child for child in scene.collection.children if re.fullmatch(r"Editable Terrain(?:\.\d+)?", child.name)]
    if len(collections) != 1 or len(collections[0].objects) != 1:
        raise ValueError("Expected a single generated terrain tile.")
    tile = collections[0].objects[0]
    if tile.type != "MESH" or tile.matrix_world != Matrix.Identity(4):
        raise ValueError("Expected the original terrain mesh in its saved coordinate frame.")
    return tile


def export_meshes(path, objects):
    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    # Exporting thousands of objects can exhaust the worker's log buffer.
    with open(os.devnull, "w") as quiet, redirect_stdout(quiet):
        result = bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                                         export_cameras=False, export_lights=False, export_yup=True)
    if "FINISHED" not in result:
        raise ValueError("Blender could not export the city district.")


def facade_material(label, wall, glass, trim, opening):
    """One packed, repeating four-storey texture per style. No external image paths."""
    image = bpy.data.images.new(label, width=128, height=128, alpha=False)
    pixels = []
    for y in range(128):
        for x in range(128):
            u, v = x % 32, y % 32
            color = trim if v < 3 or v > 29 else wall
            if opening <= u < 32 - opening and 6 <= v < 28:
                color = glass
                if (x // 32, y // 32) in ((1, 2), (3, 1), (0, 0)):
                    color = (1.0, .66, .26)
                if u in (15, 16) or v == 25:
                    color = trim
                elif v < 11:
                    color = tuple(c * .65 for c in color)
            pixels.extend((*color, 1))
    image.pixels.foreach_set(pixels)
    image.pack()
    material = bpy.data.materials.new(label)
    material.diffuse_color = (*wall, 1)
    material.use_nodes = True
    texture = material.node_tree.nodes.new("ShaderNodeTexImage")
    texture.image = image
    texture.location = (-550, 300)
    surface = material.node_tree.nodes.get("Principled BSDF")
    material.node_tree.links.new(texture.outputs["Color"], surface.inputs["Base Color"])
    return material


def apply_facade(mesh, top, floor_height, floors, materials):
    # Keep the original roof triangles and a single glTF primitive per building for collision.
    mesh.materials.append(materials[2 if floors > 10 else 1 if floors > 3 else 0])
    uv = mesh.uv_layers.new(name="Facade").data
    for polygon in mesh.polygons:
        if polygon.loop_total == 3:
            for index in polygon.loop_indices:
                uv[index].uv = (0.01, 0.14)
            continue
        a, b, c, d = polygon.loop_indices
        left = mesh.vertices[mesh.loops[a].vertex_index].co
        right = mesh.vertices[mesh.loops[b].vertex_index].co
        span = max(1, round((left - right).xy.length / 3.6)) / 4
        uv[a].uv = (0, (left.z - top) / (4 * floor_height))
        uv[b].uv = (span, (right.z - top) / (4 * floor_height))
        uv[c].uv = (span, 0)
        uv[d].uv = (0, 0)


def build(terrain_path, plan_path, settings_path, scene_path, model_path, output):
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    options = json.loads(settings_path.read_text(encoding="utf-8"))
    asset = options["terrain"]
    companions = options.get("companions", [])
    bpy.ops.wm.open_mainfile(filepath=str(terrain_path), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    tile = terrain_object(scene, asset)
    tiles = [tile]
    terrain_collection = scene.collection.children["Editable Terrain"]
    for index, reference in enumerate(companions, start=2):
        path = terrain_path.with_name(f"source-scene-{index}.blend")
        with bpy.data.libraries.load(str(path), link=False) as (source, target):
            target.scenes = source.scenes
        if len(target.scenes) != 1 or target.scenes[0] is None:
            raise ValueError("A companion Blender scene is missing its original terrain.")
        companion_scene = target.scenes[0]
        companion = terrain_object(companion_scene, reference)
        terrain_collection.objects.link(companion)
        tiles.append(companion)
        bpy.data.scenes.remove(companion_scene)
    bpy.context.view_layer.update()
    assets = [asset, *companions]
    locate = regional_sampler(tiles, assets) if companions else terrain_sampler(tile, asset["grid"], asset["anchor"]["radius"])

    scene.name = "Geographic City District"
    collection = bpy.data.collections.new("Editable Buildings")
    scene.collection.children.link(collection)
    style = {"reported": (0.63, 0.68, 0.72, 1), "floors": (0.71, 0.62, 0.46, 1), "fallback": (0.65, 0.47, 0.35, 1)}
    materials = {}
    for label, color in style.items():
        material = bpy.data.materials.new(f"Building height · {label}")
        material.diffuse_color = color
        materials[label] = material

    facades = None
    if options["source"].get("generation"):
        facades = [
            facade_material("Limestone", (.94, .77, .52), (.04, .13, .18), (.49, .18, .09), 8),
            facade_material("Terracotta", (.73, .27, .13), (.04, .11, .16), (.95, .57, .28), 5),
            facade_material("Harbor glass", (.12, .28, .39), (.045, .19, .29), (.43, .67, .72), 2),
        ]
    totals, built, skipped = Counter(), [], plan["skipped"]
    faces = 0 if companions else 2 * (asset["grid"]["rows"] - 1) * (asset["grid"]["columns"] - 1)
    chunks = [[] for _ in tiles]
    for building in plan["buildings"]:
        try:
            vertices, polygons, top, triangles, owner = extrude(building, locate)
        except OutsideTerrain:
            skipped.append({"id": building["id"], "reason": "outside"})
            continue
        label = building["name"].replace("\0", "").strip() or "Building"
        mesh = bpy.data.meshes.new(label)
        mesh.from_pydata(vertices, [], polygons)
        mesh.update()
        origin = building["heightSource"]
        if facades:
            apply_facade(mesh, top, options["floorHeight"], round(building["height"] / options["floorHeight"]), facades)
        else:
            mesh.materials.append(materials[origin])
        obj = bpy.data.objects.new(label, mesh)
        collection.objects.link(obj)
        obj["Footprint ID"] = building["id"]
        obj["Building height (m)"] = building["height"]
        obj["Building base offset (m)"] = building["baseOffset"]
        obj["Height source"] = origin
        obj["Roof elevation (m)"] = top
        totals[origin] += 1
        faces += triangles
        chunks[owner].append(obj)
        built.append({"id": building["id"], "heightMeters": building["height"], "heightSource": origin,
                      "baseOffsetMeters": building["baseOffset"], "roofElevationMeters": top})
    if not built:
        raise ValueError("No usable above-ground footprints are fully covered by the selected terrain.")

    summary = {"placed": len(built), "reported": totals["reported"], "floors": totals["floors"],
               "fallback": totals["fallback"], "skipped": len(skipped), "triangles": faces}
    receipt = {**options, "blender": bpy.app.version_string, "summary": summary, "buildings": built, "skipped": skipped}
    if companions:
        receipt["chunks"] = []
        for index, objects in enumerate(chunks):
            if objects:
                name = f"buildings-{index + 1}.glb"
                export_meshes(model_path.with_name(name), objects)
                receipt["chunks"].append({"model": name, "terrain": assets[index]["sceneVersion"], "buildings": len(objects)})
    else:
        export_meshes(model_path, [tile, *chunks[0]])
    streets = options["source"].get("generation", {}).get("streets")
    if streets and streets["links"]:
        receipt["streets"] = build_streets(scene, tiles, assets, streets, model_path.parent, export_meshes)
    scene["City geographic reference"] = json.dumps(receipt)
    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    tile.select_set(True)
    bpy.context.view_layer.objects.active = tile
    bpy.ops.wm.save_as_mainfile(filepath=str(scene_path), compress=False)
    output.write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    print("GameBrain Blender version: " + bpy.app.version_string, flush=True)


if __name__ == "__main__":
    try:
        build(*(Path(path) for path in sys.argv[sys.argv.index("--") + 1:]))
    except (ValueError, KeyError) as error:
        print(f"GameBrain City: {error}", file=sys.stderr)
        raise
