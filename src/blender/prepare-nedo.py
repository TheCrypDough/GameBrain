"""Sample a staged glTF collider and prepare the matching garment for NeDO."""

import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np


POINT_LIMIT = 24_000


def import_meshes(path, role):
    layer = bpy.context.view_layer
    before = set(layer.objects)
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(path), disable_bone_shape=True):
        raise ValueError(f"Blender could not open the {role} GLB.")
    meshes = sorted((obj for obj in layer.objects if obj not in before and obj.type == "MESH"), key=lambda obj: obj.name)
    if not meshes or sum(len(obj.data.vertices) for obj in meshes) > 80_000:
        raise ValueError(f"Use a {role} GLB with mesh geometry and up to 80,000 source vertices.")
    return meshes


def sample(meshes):
    vertices, triangles = [], []
    start = 0
    graph = bpy.context.evaluated_depsgraph_get()
    for obj in meshes:
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        try:
            mesh.calc_loop_triangles()
            matrix = np.array(evaluated.matrix_world, dtype=np.float64)
            if np.linalg.det(matrix[:3, :3]) <= 0:
                raise ValueError("Apply mirrored or zero scale before exporting the garment and collider.")
            data = np.empty((len(mesh.vertices), 3), dtype=np.float32)
            mesh.vertices.foreach_get("co", data.ravel())
            points = (data @ matrix[:3, :3].T + matrix[:3, 3]).astype(np.float32)
            # glTF and NeDO use Y up. Blender imports the same scene Z up.
            vertices.append(points[:, [0, 2, 1]] * np.array([1, 1, -1], dtype=np.float32))
            triangles.extend(tuple(i + start for i in tri.vertices) for tri in mesh.loop_triangles)
            start += len(points)
        finally:
            evaluated.to_mesh_clear()
    points = np.concatenate(vertices)
    faces = np.asarray(triangles, dtype=np.int64)
    if len(faces) < 1 or not np.isfinite(points).all() or np.max(np.abs(points), initial=0) > 100:
        raise ValueError("Use finite, metre-scale geometry within 100 m of the shared origin.")
    return points, faces


def weld(points, faces, role):
    _, original, inverse = np.unique(np.round(points.astype(np.float64), decimals=7), axis=0,
                                     return_index=True, return_inverse=True)
    remap = np.argsort(original)
    ranking = np.empty(len(original), dtype=np.int64)
    ranking[remap] = np.arange(len(original))
    lookup = ranking[inverse]
    keep = original[remap]
    faces = lookup[faces]
    mesh = points[keep]
    a, b, c = mesh[faces].transpose(1, 0, 2)
    if len(mesh) > POINT_LIMIT or len(mesh) < 3 or np.any(np.linalg.norm(np.cross(b - a, c - a), axis=1) < 1e-11):
        raise ValueError(f"Use a {role} with up to {POINT_LIMIT:,} welded vertices and no degenerate triangles.")
    if len(np.unique(np.sort(faces, axis=1), axis=0)) != len(faces):
        raise ValueError(f"The {role} has duplicate triangles.")
    return mesh, faces, lookup, keep


def components(faces, count):
    parents = list(range(count))

    def root(vertex):
        while parents[vertex] != vertex:
            parents[vertex] = parents[parents[vertex]]
            vertex = parents[vertex]
        return vertex

    for a, b, c in faces.tolist():
        parent = root(a)
        parents[root(b)] = parent
        parents[root(c)] = parent
    return np.unique([root(i) for i in range(count)], return_inverse=True)[1]


def collider_faces(points, faces):
    edges = np.concatenate((faces[:, :2], faces[:, 1:], faces[:, [2, 0]]))
    _, indices, counts = np.unique(np.sort(edges, axis=1), axis=0, return_inverse=True, return_counts=True)
    winding = np.bincount(indices, weights=np.where(edges[:, 0] < edges[:, 1], 1, -1))
    if np.any(counts != 2):
        raise ValueError("The collider needs a closed surface. Seal open edges and remove shared edges with more than two faces.")
    if np.any(winding):
        raise ValueError("The collider has inconsistent face winding. Recalculate its normals and export the closed proxy again.")
    if len(np.unique(components(faces, len(points)))) != 1:
        raise ValueError("Use one connected collider shell, such as a skinned body proxy without accessories.")
    a, b, c = (points - np.mean(points, axis=0))[faces].transpose(1, 0, 2)
    volume = np.sum(np.einsum("ij,ij->i", a, np.cross(b, c))) / 6
    if abs(volume) < 1e-8:
        raise ValueError("The collider needs measurable enclosed volume.")
    return faces if volume > 0 else faces[:, [0, 2, 1]]


def attachments(cloth, body, faces, percent):
    if not percent:
        return {}
    bottom, top = float(cloth[:, 1].min()), float(cloth[:, 1].max())
    height = top - bottom
    selected = np.flatnonzero(cloth[:, 1] >= top - height * percent / 100 - 1e-7)
    if height < .02 or not 3 <= len(selected) < len(cloth):
        raise ValueError("The upper band must select at least three garment vertices and leave cloth below it.")
    tree = BVHTree.FromPolygons(body.tolist(), faces.tolist(), all_triangles=True)
    body_ids, weights, offsets = [], [], []
    for vertex in selected:
        point = Vector(cloth[vertex])
        hit, _, index, distance = tree.find_nearest(point, .25)
        if index is None or distance > .25:
            raise ValueError("Place the attachment band within 25 cm of the collider in the first pose.")
        ids = faces[index]
        a, b, c = (Vector(p) for p in body[ids])
        e, f, near = b - a, c - a, hit - a
        ee, ef, ff = e.dot(e), e.dot(f), f.dot(f)
        denom = ee * ff - ef * ef
        u = (ff * near.dot(e) - ef * near.dot(f)) / denom
        v = (ee * near.dot(f) - ef * near.dot(e)) / denom
        tangent = e.normalized()
        normal = e.cross(f).normalized()
        difference = point - hit
        body_ids.append(ids)
        weights.append((1 - u - v, u, v))
        offsets.append((difference.dot(tangent), difference.dot(normal.cross(tangent)), difference.dot(normal)))
    return {"cloth_vertex_ids": selected, "body_vertex_ids": np.asarray(body_ids),
            "barycentric": np.asarray(weights, dtype=np.float32), "local_offset": np.asarray(offsets, dtype=np.float32)}


def prepare(spec_path, garment_path, collider_path, output):
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.render.fps_base = 1
    garment = import_meshes(garment_path, "garment")
    collider = import_meshes(collider_path, "collider")
    first, count = spec["firstFrame"], spec["frames"] + 1
    scene.frame_set(first)
    cloth, triangles, _, _ = weld(*sample(garment), "garment")
    reference, original_faces = sample(collider)
    body, faces, mapping, keep = weld(reference, original_faces, "collider")
    body_faces = collider_faces(body, faces)
    frames = np.empty((count, len(body), 3), dtype=np.float32)
    for index in range(count):
        scene.frame_set(first + index)
        pose, sampled_faces = sample(collider)
        if pose.shape != reference.shape or not np.array_equal(sampled_faces, original_faces):
            raise ValueError("The collider animation must preserve its vertex order and triangles.")
        frames[index] = compact = pose[keep]
        if np.max(np.abs(compact[mapping] - pose)) > .00002:
            raise ValueError("The collider animation separates welded seams. Export a proxy with continuous skin weights.")
    anchors = attachments(cloth, body, body_faces, spec["anchor"])
    np.savez(output / "garment.npz", rest=cloth, triangles=triangles, component_id=components(triangles, len(cloth)),
             cloth_positions=cloth, cloth_velocities=np.zeros_like(cloth), **anchors)
    np.savez(output / "body.npz", vertices=frames, body_triangles=body_faces, timestamps=np.arange(count) / 30)
    print("GameBrain garment: " + json.dumps({"frames": count, "garmentVertices": len(cloth), "colliderVertices": len(body),
                                            "attachments": len(anchors.get("cloth_vertex_ids", []))}), flush=True)


if __name__ == "__main__":
    try:
        prepare(*(Path(value) for value in sys.argv[sys.argv.index("--") + 1:]))
    except (ValueError, OSError) as error:
        print(f"GameBrain garment input: {error}", file=sys.stderr, flush=True)
        raise
