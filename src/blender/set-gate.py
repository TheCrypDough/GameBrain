"""Sample the first opaque layout surface at fixed positions on the film gate."""
import math
import sys
from array import array

from mathutils import Vector
from mathutils.bvhtree import BVHTree


def surfaces(scene, parts):
    vertices, faces, labels = [], [], array("H")
    key = Vector((-.36, -.52, .77)).normalized()
    for i, part in enumerate(parts):
        obj = scene.objects[part["name"]]
        if not obj.library or obj.library.filepath != "//" + part["file"]:
            raise ValueError("Unexpected source of linked geometry")
        mesh = obj.data
        start = len(vertices)
        matrix = obj.matrix_world
        vertices.extend(matrix @ v.co for v in mesh.vertices)
        normal = matrix.to_3x3().inverted().transposed()
        glass = {slot for slot, m in enumerate(mesh.materials) if m.name == "glass"}
        for tri in mesh.loop_triangles:
            if tri.material_index in glass:
                continue
            a, b, c = tri.vertices
            faces.append((start + a, start + b, start + c))
            shade = min(15, max(0, round(7 + 8 * (normal @ tri.normal).dot(key))))
            labels.append((shade << 10) + i + 1)
    return BVHTree.FromPolygons(vertices, faces, all_triangles=True), labels


def matte(scene, report, target):
    if len(report["parts"]) > 1023:
        raise ValueError("Too many labels")
    # Keep the temporary mesh and tree bounded even on dense layouts.
    if sum(p["triangles"] for p in report["parts"]) > 320000:
        return
    tree, labels = surfaces(scene, report["parts"])
    w, h = 96, 54
    report["gate"] = dict(width=w, height=h)
    with target.open("xb") as f:
        for i in range(report["frames"]):
            scene.frame_set(i + 1)
            camera = scene.camera
            matrix = camera.matrix_world
            eye = matrix.translation
            rot = matrix.to_quaternion()
            pitch = 2 * math.tan(camera.data.angle_x * .5) / w
            step = rot @ Vector((pitch, 0, 0))
            down = rot @ Vector((0, -pitch, 0))
            corner = rot @ Vector((0, 0, -1)) - step * ((w - 1) / 2) - down * ((h - 1) / 2)
            pixels = array("H")
            near = camera.data.clip_start
            for y in range(h):
                origin = corner + down * y
                for x in range(w):
                    ray = origin + step * x
                    hit = tree.ray_cast(eye + ray * near, ray, 2200)[2]
                    pixels.append(labels[hit] if hit is not None else 0)
            if sys.byteorder != 'little':
                pixels.byteswap()
            f.write(pixels.tobytes())
