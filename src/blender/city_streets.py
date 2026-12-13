"""Drape editable pavement on the original terrain triangles in east/north/up metres."""

from hashlib import sha256
import math

import bpy
import numpy as np


SURFACE_OFFSET = 0.055


def pavement_material():
    # Seven eighths of the atlas cover one link. The final square is the intersection.
    y, x = np.indices((128, 1024))
    pixels = np.empty((128, 1024, 4), dtype=np.float32)
    pixels[:] = (.055, .072, .093, 1)
    link = x < 896
    kerb = np.minimum(y, 127 - y)
    end = np.minimum(x, 895 - x)
    pixels[link & (kerb < 17)] = (.42, .43, .39, 1)
    pixels[link & (kerb < 17) & (x % 24 == 0)] = (.21, .24, .25, 1)
    pixels[link & (kerb == 16)] = (.78, .73, .59, 1)
    pixels[link & (kerb == 21)] = (.76, .79, .75, 1)
    pixels[link & (kerb > 61) & (end > 60) & (x % 50 < 27)] = (1, .68, .14, 1)
    pixels[link & (kerb > 24) & (end >= 9) & (end < 36) & (y % 12 < 7)] = (.92, .92, .84, 1)
    image = bpy.data.images.new("Street markings", width=1024, height=128, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    material = bpy.data.materials.new("Pavement and crossings")
    material.use_nodes = True
    texture = material.node_tree.nodes.new("ShaderNodeTexImage")
    texture.image = image
    texture.extension = "EXTEND"
    texture.location = (-550, 300)
    surface = material.node_tree.nodes.get("Principled BSDF")
    material.node_tree.links.new(texture.outputs["Color"], surface.inputs["Base Color"])
    return material


def patches(network):
    # The links stop at the junction edges. Emit each junction only once.
    r = network["width"] / 2
    for x, y in network["nodes"]:
        yield (x - r, y - r, x + r, y + r, "node")
    for a, b in network["links"]:
        x, y = network["nodes"][a]
        u, v = network["nodes"][b]
        if x == u:
            yield (x - r, y + r, x + r, v - r, "north")
        else:
            yield (x + r, y - r, u - r, y + r, "east")


def clip(points, axis, bound, sign):
    if not points:
        return []
    result = []
    a = points[-1]
    for b in points:
        da, db = a[axis] - bound, b[axis] - bound
        if da * db < 0:
            weight = da / (da - db)
            result.append(tuple(p + (q - p) * weight for p, q in zip(a, b)))
        if db * sign >= 0:
            result.append(b)
        a = b
    return result


def street_tile(surface, grid, rectangles, material, index, collection):
    # Original quad order is row-major from the northwest. Follow Blender's actual
    # triangulation so a diagonal ridge cannot poke through a flat strip.
    step = grid["metersPerSample"]
    west, north = grid["westMeters"], grid["northMeters"]
    columns = grid["columns"] - 1
    rows = grid["rows"] - 1
    vertices, faces, mapping = [], [], []
    surface.calc_loop_triangles()
    area = 0
    for left, bottom, right, top, direction in rectangles:
        if left >= grid["eastMeters"] or bottom >= north or right <= west or top <= grid["southMeters"]:
            continue
        start_x = max(0, math.floor((left - west) / step))
        end_x = min(columns, math.ceil((right - west) / step))
        start_y = max(0, math.floor((north - top) / step))
        end_y = min(rows, math.ceil((north - bottom) / step))
        used = {}

        def vertex(point):
            if point not in used:
                x, y, z = point
                used[point] = len(vertices)
                vertices.append((x, y, z + SURFACE_OFFSET))
                u, v = (x - left) / (right - left), (y - bottom) / (top - bottom)
                if direction == "north":
                    u, v = v, u
                mapping.append(((900 + u * 120) / 1024, v) if direction == "node" else ((1 + u * 893) / 1024, v))
            return used[point]

        for row in range(start_y, end_y):
            for col in range(start_x, end_x):
                face = row * columns + col
                for i in (2 * face, 2 * face + 1):
                    tri = surface.loop_triangles[i]
                    if tri.polygon_index != face:
                        raise ValueError("The selected terrain triangles no longer match the grid.")
                    points = [tuple(surface.vertices[k].co) for k in tri.vertices]
                    points = clip(clip(points, 0, left, 1), 0, right, -1)
                    points = clip(clip(points, 1, bottom, 1), 1, top, -1)
                    for j in range(1, len(points) - 1):
                        a, b, c = points[0], points[j], points[j + 1]
                        signed = (b[0]-a[0]) * (c[1]-a[1]) - (b[1]-a[1]) * (c[0]-a[0])
                        if signed > 1e-9:
                            faces.append((vertex(a), vertex(b), vertex(c)))
                            area += signed * .5
    if not faces:
        return None, 0
    mesh = bpy.data.meshes.new(f"Street surface {index}")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    mesh.materials.append(material)
    uv = mesh.uv_layers.new(name="Pavement").data
    for loop in mesh.loops:
        uv[loop.index].uv = mapping[loop.vertex_index]
    obj = bpy.data.objects.new(mesh.name, mesh)
    collection.objects.link(obj)
    return obj, area


def build_streets(scene, tiles, assets, network, directory, export):
    collection = bpy.data.collections.new("Editable Streets")
    scene.collection.children.link(collection)
    material = pavement_material()
    rectangles = list(patches(network))
    expected = sum((r-l) * (t-b) for l, b, r, t, _ in rectangles)
    area = 0
    models = []
    for index, (tile, asset) in enumerate(zip(tiles, assets), 1):
        obj, size = street_tile(tile.data, asset["grid"], rectangles, material, index, collection)
        if obj:
            area += size
            path = directory / f"streets-{index}.glb"
            export(path, [obj])
            models.append({"model": path.name, "tile": index, "triangles": len(obj.data.polygons),
                           "sha256": sha256(path.read_bytes()).hexdigest()})
    if not models or not math.isclose(area, expected, rel_tol=.002, abs_tol=.01):
        raise ValueError("Projected pavement does not cover the planned streets.")
    return {"segments": len(network["links"]), "surfaceOffsetMeters": SURFACE_OFFSET,
            "areaSquareMeters": round(area, 3), "models": models}
