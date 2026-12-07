"""Export the simulated surface as a glTF morph clip with exact sample times."""

import json
from pathlib import Path
import struct
import sys

import bpy
import numpy as np


def add_timeline(path, times, max_bytes):
    if path.stat().st_size > max_bytes:
        return
    glb = path.read_bytes()
    magic, version, size, json_size, json_type = struct.unpack_from("<4s4I", glb)
    binary_at = 20 + json_size
    bin_size, bin_type = struct.unpack_from("<2I", glb, binary_at)
    if (magic, version, size, json_type, bin_type) != (b"glTF", 2, len(glb), 0x4E4F534A, 0x004E4942):
        raise ValueError("Expected a Blender glTF 2.0 binary model.")
    if binary_at + 8 + bin_size != len(glb):
        raise ValueError("The Blender glTF buffer is incomplete.")
    model = json.loads(glb[20:binary_at])
    if len(model["meshes"]) != 1 or model.get("animations") or model.get("skins"):
        raise ValueError("Expected one unskinned deforming mesh.")
    nodes = [i for i, node in enumerate(model["nodes"]) if node.get("mesh") == 0]
    if len(nodes) != 1:
        raise ValueError("Expected one node for the deforming mesh.")
    target_count = len(times) - 1
    for primitive in model["meshes"][0]["primitives"]:
        if len(primitive.get("targets", ())) != target_count or any("POSITION" not in t for t in primitive["targets"]):
            raise ValueError("Blender did not export every deformation sample as a position target.")

    binary = glb[binary_at + 8:]
    weights = np.zeros((len(times), target_count), dtype="<f4")
    weights[1:] = np.eye(target_count, dtype="<f4")
    time_accessor = len(model["accessors"])
    for at, values in ((len(binary), times), (len(binary) + times.nbytes, weights)):
        view = len(model["bufferViews"])
        model["bufferViews"].append({"buffer": 0, "byteOffset": at, "byteLength": values.nbytes})
        model["accessors"].append({"bufferView": view, "componentType": 5126, "count": values.size, "type": "SCALAR"})
    model["accessors"][time_accessor].update(min=[float(times[0])], max=[float(times[-1])])
    model["animations"] = [{
        "name": "Deformation",
        "channels": [{"sampler": 0, "target": {"node": nodes[0], "path": "weights"}}],
        "samplers": [{"input": time_accessor, "output": time_accessor + 1, "interpolation": "LINEAR"}],
    }]
    model["meshes"][0]["weights"] = [0.0] * target_count
    model["buffers"][0]["byteLength"] = len(binary) + times.nbytes + weights.nbytes
    encoded = json.dumps(model, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
    encoded += b" " * (-len(encoded) % 4)
    length = 28 + len(encoded) + model["buffers"][0]["byteLength"]
    with path.open("wb") as stream:
        stream.write(struct.pack("<4s4I", b"glTF", 2, length, len(encoded), json_type))
        stream.write(encoded)
        stream.write(struct.pack("<2I", model["buffers"][0]["byteLength"], bin_type))
        stream.write(binary)
        stream.write(times.tobytes())
        stream.write(weights.tobytes())


def export():
    rollout, output, max_bytes = sys.argv[sys.argv.index("--") + 1:]
    with np.load(rollout, allow_pickle=False) as source:
        times = np.ascontiguousarray(source["times"], dtype="<f4")
    if len(times) < 2 or times[0] != 0 or not np.isfinite(times).all() or np.any(np.diff(times) <= 0):
        raise ValueError("Deformation times cannot be represented as increasing glTF timestamps.")
    scene = bpy.context.scene
    obj = bpy.data.objects["Deforming_Surface"]
    scene.frame_set(scene.frame_start)
    samples = []
    for key in obj.data.shape_keys.key_blocks:
        sample = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
        key.points.foreach_get("co", sample)
        samples.append(sample)
    if len(samples) != len(times):
        raise ValueError("The editable deformation scene and recorded sample counts differ.")

    # The saved Blender bake uses absolute keys. Relative keys represent glTF position deltas.
    obj.shape_key_clear()
    obj.shape_key_add(name="Basis").points.foreach_set("co", samples[0])
    obj.data.shape_keys.use_relative = True
    for index, sample in enumerate(samples[1:], 1):
        key = obj.shape_key_add(name=f"Sample_{index:03d}", from_mix=False)
        key.points.foreach_set("co", sample)

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    result = bpy.ops.export_scene.gltf(
        filepath=output, export_format="GLB", use_selection=True, export_animations=False,
        export_morph=True, export_morph_normal=True, export_all_vertex_colors=True,
    )
    if "FINISHED" not in result:
        raise ValueError("Blender could not export the deforming surface.")
    add_timeline(Path(output), times, int(max_bytes))


export()
