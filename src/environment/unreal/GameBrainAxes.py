"""Shared glTF import axes and origin checks for GameBrain Unreal projects."""

from itertools import permutations
import json
import math
import struct


# Source glTF is (east, up, -north) in metres. Unreal stage is (north, east, up) in cm.
TARGET = ((2, -1), (0, 1), (1, 1))


def basis_from_probe(low, high):
    center = tuple((a + b) / 2 for a, b in zip(low, high))
    half = tuple((b - a) / 2 for a, b in zip(low, high))
    reference, radii = (11, 23, -37), (1, 2, 3)
    for order in permutations(range(3)):
        signs = tuple(1 if a * reference[i] > 0 else -1 for a, i in zip(center, order))
        if all(abs(center[j] - signs[j] * reference[i] * 100) < 1 and abs(half[j] - radii[i] * 100) < 1
               for j, i in enumerate(order)):
            return tuple(zip(order, signs))
    raise ValueError("The Unreal glTF importer changed the scale or origin of the calibration model.")


def actor_basis(imported):
    desired = {source: (axis, sign) for axis, (source, sign) in enumerate(TARGET)}
    rotations = (
        (0, ((0, 1), (1, 1), (2, 1))),
        (90, ((1, 1), (0, -1), (2, 1))),
        (180, ((0, -1), (1, -1), (2, 1))),
        (-90, ((1, -1), (0, 1), (2, 1))),
    )
    for yaw, rotated in rotations:
        if all(rotated[local][0] == desired[source][0] for local, (source, _) in enumerate(imported)):
            scale = tuple(rotated[local][1] * desired[source][1] * sign for local, (source, sign) in enumerate(imported))
            return yaw, scale
    raise ValueError("The Unreal glTF importer did not map the vertical axis to Z.")


def gltf_bounds(path):
    with path.open("rb") as source:
        magic, version, length, size, kind = struct.unpack("<4sIII4s", source.read(20))
        if magic != b"glTF" or version != 2 or length != path.stat().st_size or kind != b"JSON" or size > 16 * 1024 * 1024:
            raise ValueError(f"Invalid GLB: {path.name}")
        document = json.loads(source.read(size))
    positions = [document["accessors"][primitive["attributes"]["POSITION"]]
                 for mesh in document["meshes"] for primitive in mesh["primitives"]]
    if not positions:
        raise ValueError(f"No geometry in {path.name}")
    return (
        tuple(min(accessor["min"][i] for accessor in positions) for i in range(3)),
        tuple(max(accessor["max"][i] for accessor in positions) for i in range(3)),
    )


def projected_bounds(bounds, target, origin):
    low, high = bounds
    return tuple(tuple(v[source] * sign * 100 - origin[axis] * 100
                       for axis, (source, sign) in enumerate(target))
                 for v in (low, high))


def require_bounds(actual, expected, name):
    for axis in range(3):
        low, high = sorted(bound[axis] for bound in expected)
        for value, limit in zip((actual[0][axis], actual[1][axis]), (low, high)):
            if not math.isclose(value, limit, rel_tol=2e-6, abs_tol=1.5):
                raise ValueError(f"Imported geometry does not match the pinned world bounds of {name} on axis {axis}.")


def import_assets(unreal, tools, path, dest, asset_type):
    task = unreal.AssetImportTask()
    for name, value in (
        ("filename", str(path)), ("destination_path", dest), ("automated", True),
        ("async_", False), ("replace_existing", True), ("save", True)
    ):
        task.set_editor_property(name, value)
    tools.import_asset_tasks([task])
    result = [asset for asset in task.get_objects() if isinstance(asset, asset_type)]
    if not result:
        raise RuntimeError(f"Unreal did not import {path.name}.")
    return result


def vec(value):
    return (value.x, value.y, value.z)


def mesh_bounds(meshes):
    boxes = [mesh.get_bounding_box() for mesh in meshes]
    return (tuple(min(vec(box.min)[i] for box in boxes) for i in range(3)),
            tuple(max(vec(box.max)[i] for box in boxes) for i in range(3)))
