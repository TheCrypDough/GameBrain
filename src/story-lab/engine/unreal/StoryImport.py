"""Turn only GameBrain's baked GLBs into editable, independently placed Unreal parts."""

import json
import math
from pathlib import Path
import re
from runpy import run_path
import struct


axes = run_path(str(Path(__file__).with_name("GameBrainAxes.py")))
target = axes["TARGET"]


def world(point):
    return tuple(100 * sign * point[axis] for axis, sign in target)


def bounds(model, mesh):
    vertices = [model["accessors"][primitive["attributes"]["POSITION"]] for primitive in mesh["primitives"]]
    return (tuple(min(v["min"][i] for v in vertices) for i in range(3)),
            tuple(max(v["max"][i] for v in vertices) for i in range(3)))


def prepare(source, destination):
    # Some importers bake node offsets and others drop them. Import every
    # mesh at zero and place the actor once, with a checked pivot.
    raw = source.read_bytes()
    magic, version, length, size, kind = struct.unpack_from("<4sIII4s", raw)
    if (magic, version, length, kind) != (b"glTF", 2, len(raw), b"JSON") or size > 16 * 1024 * 1024:
        raise ValueError("Expected a GameBrain layout GLB.")
    model = json.loads(raw[20:20 + size])
    if any("uri" in item for key in ("buffers", "images") for item in model.get(key, [])):
        raise ValueError("The staged set must contain all its own buffers and images.")
    parts = {}
    nodes = []
    for node in model["nodes"]:
        if "camera" in node:
            continue
        if "mesh" not in node or any(key in node for key in ("children", "matrix", "rotation", "scale")):
            raise ValueError("Re-export the baked, single-level set in Studio.")
        mesh = model["meshes"][node["mesh"]]
        token = f"GBPart{node['mesh']:05d}"
        if token in parts:
            raise ValueError("Each staged part must have its own baked mesh.")
        translation = node["translation"]
        if len(translation) != 3 or not all(map(math.isfinite, translation)):
            raise ValueError("A set piece has an invalid pivot.")
        mesh["name"] = token
        parts[token] = (node["name"], translation, bounds(model, mesh))
        nodes.append({"name": token, "mesh": node["mesh"]})
    if not parts or len(parts) != len(model["meshes"]):
        raise ValueError("The set has no geometry or a mesh has no placement.")
    model["nodes"] = nodes
    model["scenes"] = [{"nodes": list(range(len(nodes)))}]
    model["scene"] = 0
    model.pop("cameras", None)
    model.pop("animations", None)
    header = json.dumps(model, separators=(",", ":")).encode("utf-8")
    header += b" " * (-len(header) % 4)
    data = raw[20 + size:]
    destination.write_bytes(struct.pack("<4sIII4s", magic, version, 20 + len(header) + len(data), len(header), kind)
                            + header + data)
    return parts


def match(parts, meshes, basis):
    pending = dict(parts)
    for mesh in meshes:
        matches = set(re.findall(r"gbpart\d{5}", mesh.get_name().lower()))
        if len(parts) == 1 and not matches:
            token = next(iter(parts))
        elif len(matches) == 1:
            token = next(iter(matches)).replace("gbpart", "GBPart")
        else:
            raise ValueError("Import each baked set mesh separately with its original name.")
        if token not in pending:
            raise ValueError(f"Unexpected or repeated set mesh {token}.")
        label, translation, extent = pending.pop(token)
        axes["require_bounds"](axes["mesh_bounds"]([mesh]),
                               axes["projected_bounds"](extent, basis, (0, 0, 0)), label)
        yield mesh, label, translation, extent
    if pending:
        raise ValueError("Missing set meshes. Turn off combined static meshes and reimport in a fresh project.")


def place(unreal, tools, actors, source, baked, folder, basis, collision, room):
    parts = prepare(source, baked)
    placed = []
    meshes = axes["import_assets"](unreal, tools, baked, folder, unreal.StaticMesh)
    yaw, scale = axes["actor_basis"](basis)
    for mesh, name, offset, extent in match(parts, meshes, basis):
        pivot = world(offset)
        item = actors.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(*pivot), unreal.Rotator(yaw=yaw))
        item.set_actor_scale3d(unreal.Vector(*scale))
        component = item.static_mesh_component
        component.set_static_mesh(mesh)
        component.set_collision_profile_name("BlockAll" if collision else "NoCollision")
        item.set_actor_label(name)
        item.set_folder_path(f"Room {room}/" + ("Collision" if collision else "Set"))
        placed.append(item)
        center, half = item.get_actor_bounds(False)
        observed = (axes["vec"](center - half), axes["vec"](center + half))
        expected = axes["projected_bounds"](extent, target, tuple(-v / 100 for v in pivot))
        axes["require_bounds"](observed, expected, name)
        if collision:
            component.set_visibility(False)
            component.set_hidden_in_game(True)
            component.set_cast_shadow(False)
    return placed
