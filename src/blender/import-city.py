import json
import math
import os
import sys
from collections import Counter
from contextlib import redirect_stdout
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


class OutsideTerrain(ValueError):
    pass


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
        return float(position.z)

    def locate(point):
        gx, gy = point
        radial_ground_z = math.sqrt(radius * radius - gx * gx - gy * gy)
        x, y = gx, gy
        for _ in range(8):
            height = ground(x, y, clamp_edges=True)
            scale = (radius + height) / radial_ground_z
            next_x, next_y = gx * scale, gy * scale
            if max(abs(next_x - x), abs(next_y - y)) <= 0.001:
                return next_x, next_y, ground(next_x, next_y)
            x, y = next_x, next_y
        raise OutsideTerrain("Footprint height did not converge on the terrain tile.")

    return locate


def extrude(building, locate):
    parts = [(part, [locate(point) for point in part["points"]]) for part in building["parts"]]
    highest = max(z for _, points in parts for _, _, z in points)
    bottom = highest + building["baseOffset"]
    top = bottom + building["height"]
    vertices, polygons = [], []
    triangles = 0
    for part, points in parts:
        start = len(vertices)
        count = len(points)
        vertices.extend((x, y, bottom if building["baseOffset"] else z) for x, y, z in points)
        vertices.extend((x, y, top) for x, y, z in points)
        for a, b, c in part["roof"]:
            polygons.append((start + c, start + b, start + a))
            polygons.append((start + count + a, start + count + b, start + count + c))
            triangles += 2
        for ring in part["rings"]:
            for a, b in zip(ring, ring[1:] + ring[:1]):
                polygons.append((start + a, start + b, start + count + b, start + count + a))
                triangles += 2
    return vertices, polygons, top, triangles


def build(terrain_path, plan_path, settings_path, scene_path, model_path, output):
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    options = json.loads(settings_path.read_text(encoding="utf-8"))
    asset = options["terrain"]
    bpy.ops.wm.open_mainfile(filepath=str(terrain_path), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    dataset = json.loads(scene["Terrain geographic reference"])
    if dataset["schema"] != 1 or dataset["anchor"] != asset["anchor"] or dataset["grid"] != asset["grid"]:
        raise ValueError("The pinned Blender scene does not match the terrain receipt.")
    tile_collection = scene.collection.children.get("Editable Terrain")
    if tile_collection is None or len(tile_collection.objects) != 1:
        raise ValueError("Expected a single generated terrain tile.")
    tile = tile_collection.objects[0]
    if tile.type != "MESH" or tile.matrix_world != Matrix.Identity(4):
        raise ValueError("Expected the original terrain mesh in its saved coordinate frame.")
    locate = terrain_sampler(tile, asset["grid"], asset["anchor"]["radius"])

    scene.name = "Geographic City District"
    collection = bpy.data.collections.new("Editable Buildings")
    scene.collection.children.link(collection)
    style = {"reported": (0.63, 0.68, 0.72, 1), "floors": (0.71, 0.62, 0.46, 1), "fallback": (0.65, 0.47, 0.35, 1)}
    materials = {}
    for label, color in style.items():
        material = bpy.data.materials.new(f"Building height · {label}")
        material.diffuse_color = color
        materials[label] = material

    totals, built, skipped = Counter(), [], plan["skipped"]
    faces = 2 * (asset["grid"]["rows"] - 1) * (asset["grid"]["columns"] - 1)
    for building in plan["buildings"]:
        try:
            vertices, polygons, top, triangles = extrude(building, locate)
        except OutsideTerrain:
            skipped.append({"id": building["id"], "reason": "outside"})
            continue
        label = building["name"].replace("\0", "").strip() or "Building"
        mesh = bpy.data.meshes.new(label)
        mesh.from_pydata(vertices, [], polygons)
        mesh.update()
        origin = building["heightSource"]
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
        built.append({"id": building["id"], "heightMeters": building["height"], "heightSource": origin,
                      "baseOffsetMeters": building["baseOffset"], "roofElevationMeters": top})
    if not built:
        raise ValueError("No usable above-ground footprints are fully covered by the selected terrain tile.")

    summary = {"placed": len(built), "reported": totals["reported"], "floors": totals["floors"],
               "fallback": totals["fallback"], "skipped": len(skipped), "triangles": faces}
    receipt = {**options, "blender": bpy.app.version_string, "summary": summary, "buildings": built, "skipped": skipped}
    scene["City geographic reference"] = json.dumps(receipt)
    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    tile.select_set(True)
    for obj in collection.objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = tile
    # The exporter logs each building separately, which can exhaust the worker's log buffer.
    with open(os.devnull, "w") as quiet, redirect_stdout(quiet):
        result = bpy.ops.export_scene.gltf(filepath=str(model_path), export_format="GLB", use_selection=True,
                                         export_cameras=False, export_lights=False, export_yup=True)
    if "FINISHED" not in result:
        raise ValueError("Blender could not export the city district.")
    bpy.ops.wm.save_as_mainfile(filepath=str(scene_path), compress=False)
    output.write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    print("GameBrain Blender version: " + bpy.app.version_string, flush=True)


if __name__ == "__main__":
    try:
        build(*(Path(path) for path in sys.argv[sys.argv.index("--") + 1:]))
    except (ValueError, KeyError) as error:
        print(f"GameBrain City: {error}", file=sys.stderr)
        raise
