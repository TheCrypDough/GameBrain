"""Turn a finished NeDO rollout into editable Blender animation and Alembic."""

import hashlib
import json
import math
import re
import sys
import zipfile
from pathlib import Path

import bpy
import numpy as np
from numpy.lib import format as npy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from nedo_surface import transfer_surface


FIELDS = {
    "positions": ("f", 3), "body_positions": ("f", 3),
    "faces": ("iu", 2), "body_faces": ("iu", 2), "component_id": ("iu", 1),
    "saved_steps": ("iu", 1), "times": ("f", 1), "dt": ("f", 0),
    "metadata_json": ("U", 0), "face_component_id": ("iu", 1),
}
MAX_POINTS = 8_000_000
MAX_FRAMES = 600


def archive_arrays(path):
    with zipfile.ZipFile(path) as archive:
        members = archive.infolist()
        names = [entry.filename for entry in members]
        expected = {field + ".npy" for field in FIELDS}
        if (len(names) != len(set(names)) or set(names) - expected
                or expected - set(names) - {"face_component_id.npy"}
                or sum(entry.file_size for entry in members) > 112 * 1024 * 1024):
            raise ValueError("The NeDO archive has missing, unexpected, duplicate or oversized arrays.")
        for entry in members:
            kind, dimensions = FIELDS[entry.filename[:-4]]
            with archive.open(entry) as stream:
                version = npy.read_magic(stream)
                if version != (1, 0):
                    raise ValueError("Expected standard NumPy v1 arrays from the NeDO recorder.")
                shape, _, dtype = npy.read_array_header_1_0(stream)
                size = math.prod(shape) * dtype.itemsize
                if (len(shape) != dimensions or dtype.kind not in kind
                        or size != entry.file_size - stream.tell()
                        or (dtype.kind == "U" and dtype.itemsize > 16_384)
                        or (dtype.kind != "U" and not 1 <= dtype.itemsize <= 8)):
                    raise ValueError("The NeDO archive contains an invalid numeric array or recorder receipt.")
    with np.load(path, allow_pickle=False) as archive:
        return {name: archive[name] for name in archive.files}


def mesh_samples(positions, triangles, frames, label, allow_empty=False):
    vertices = positions.shape[1]
    if (positions.shape != (frames, vertices, 3) or vertices > 200_000
            or triangles.shape[1] != 3 or len(triangles) > 400_000):
        raise ValueError(f"The {label} sample counts or triangle layout are invalid.")
    if allow_empty and vertices == 0 and len(triangles) == 0:
        return
    if (vertices < 3 or not len(triangles) or triangles.min() < 0 or triangles.max() >= vertices
            or np.any(triangles == np.roll(triangles, 1, axis=1))
            or not np.isfinite(positions).all() or np.max(np.abs(positions)) > 10_000):
        raise ValueError(f"The {label} contains invalid vertices or triangle indices.")


def source_step_time(data, total):
    steps, times, interval = data["saved_steps"], data["times"], float(data["dt"])
    frames = len(times)
    if (not 2 <= frames <= MAX_FRAMES or len(steps) != frames or int(steps[0]) != 0
            or int(steps[-1]) != total or not np.isfinite(times).all() or times[0] != 0
            or not 1 / 240 <= interval <= 1 or np.any(steps[1:] <= steps[:-1])
            or np.any(times[1:] <= times[:-1])):
        raise ValueError("The rollout must contain 2 to 600 ordered samples with a complete final step.")
    step_time = float(times[-1]) / total
    if (not np.allclose(times, steps * step_time, rtol=1e-6, atol=1e-8)
            or not np.allclose(np.diff(times)[:-1], interval, rtol=1e-6, atol=1e-8)
            or times[-1] - times[-2] > interval + 1e-7):
        raise ValueError("The NeDO sample times do not match the recorded interval.")
    grid = math.gcd(*(int(step) for step in np.diff(steps)))
    return times, interval, steps // grid + 1, step_time * grid


METRICS = {
    "edge_p99": "edgeStretchP99", "edge_max": "edgeStretchMax", "body_max_depth_mm": "bodyMaxDepthMm",
    "vt_dropped_last_query": "vertexTriangleCandidatesDropped", "ee_dropped_last_query": "edgeEdgeCandidatesDropped",
}


def measured_checkpoints(path, total, duration):
    maximum = {}
    previous = 0
    count = 0
    for line in path.read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        if not isinstance(row, dict):
            raise ValueError("NeDO measurements must be JSON objects on separate lines.")
        step = row.get("step")
        timestamp = row.get("time")
        if (type(step) is not int or not previous < step <= total
                or type(timestamp) not in (int, float) or not math.isfinite(timestamp)
                or not math.isclose(timestamp, duration * step / total, rel_tol=1e-6, abs_tol=1e-8)):
            raise ValueError("The measurements do not match the steps and timing in the rollout.")
        for key, label in METRICS.items():
            if key in row:
                value = row[key]
                if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
                    raise ValueError("A reported collision or stretch measurement is invalid.")
                maximum[label] = max(value, maximum.get(label, 0))
        if "edge_max" not in row or "edge_p99" not in row:
            raise ValueError("The NeDO measurements are missing edge stretch.")
        previous = step
        count += 1
    if previous != total:
        raise ValueError("Use the metrics.jsonl from the completed rollout, including its final step.")
    return {"checkpoints": count, **maximum}


def coordinates(samples):
    # NeDO is Y-up. Rotate to Blender Z-up without reflecting triangle winding.
    result = np.ascontiguousarray(samples[:, (0, 2, 1)], dtype=np.float32)
    result[:, 1] *= -1
    return result


def bake_mesh(collection, name, samples, triangles, frame_positions):
    from bpy_extras.anim_utils import action_get_channelbag_for_slot

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(coordinates(samples[0]), [], triangles.tolist())
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.select_set(True)
    obj.shape_key_add(name="Basis")
    keys = obj.data.shape_keys
    keys.use_relative = False
    for index, sample in enumerate(samples[1:], 1):
        key = obj.shape_key_add(name=f"Sample {index:03d}", from_mix=False)
        key.points.foreach_set("co", coordinates(sample).ravel())
    for key, frame in zip(keys.key_blocks, frame_positions):
        key.interpolation = "KEY_LINEAR"
        keys.eval_time = key.frame
        if not keys.keyframe_insert("eval_time", frame=int(frame)):
            raise ValueError(f"Blender could not key the {name} sample at frame {frame}.")
    animation = keys.animation_data
    channels = action_get_channelbag_for_slot(animation.action, animation.action_slot)
    timing = channels.fcurves.find("eval_time")
    for point in timing.keyframe_points:
        point.interpolation = "LINEAR"
    return obj


def build(rollout, metrics_path, scene_path, alembic, receipt_path, garment=None):
    if bpy.app.version < (4, 4, 0):
        raise ValueError("NeDO imports require Blender 4.4 or later with Alembic.")
    data = archive_arrays(rollout)
    source = json.loads(str(data["metadata_json"].item()))
    if not isinstance(source, dict):
        raise ValueError("Expected a NeDO recorder receipt.")
    total = source.get("total_steps")
    if (source.get("status") != "complete" or source.get("failure") is not None
            or type(total) is not int or not 1 <= total <= 10_000_000 or source.get("steps") != total):
        raise ValueError("Choose a completed NeDO rollout with its final step intact.")
    times, interval, frame_positions, export_interval = source_step_time(data, total)
    positions, bodies = data["positions"], data["body_positions"]
    faces, body_faces = data["faces"], data["body_faces"]
    frames = len(times)
    if frames * (positions.shape[1] + bodies.shape[1]) > MAX_POINTS:
        raise ValueError("Use a clip with at most eight million sampled garment and collider vertices.")
    export_frames = int(frame_positions[-1])
    if (export_frames > 3600 or export_frames * (positions.shape[1] + bodies.shape[1]) > MAX_POINTS
            or export_interval < 1 / 2400):
        raise ValueError("The exact Alembic time grid exceeds the bake limit. Use an evenly sampled NeDO rollout.")
    mesh_samples(positions, faces, frames, "deforming mesh")
    mesh_samples(bodies, body_faces, frames, "collider", allow_empty=True)
    components = data["component_id"]
    face_components = data.get("face_component_id")
    for labels, count in [(components, positions.shape[1]), (face_components, len(faces))]:
        if labels is not None and (len(labels) != count or labels.min() < 0 or labels.max() >= 2**31):
            raise ValueError("The NeDO component identifiers do not match the mesh.")
    duration = float(times[-1])
    metrics = measured_checkpoints(metrics_path, total, duration)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.render.fps = round(1 / export_interval)
    scene.render.fps_base = scene.render.fps * export_interval
    scene.frame_start = 1
    scene.frame_end = export_frames
    collection = bpy.data.collections.new("NeDO deformation")
    scene.collection.children.link(collection)
    obj = bake_mesh(collection, "Deforming_Surface", positions, faces, frame_positions)
    layer = obj.data.attributes.new("nedo_component", "INT", "POINT")
    layer.data.foreach_set("value", components.astype(np.int32))
    if face_components is not None:
        layer = obj.data.attributes.new("nedo_face_component", "INT", "FACE")
        layer.data.foreach_set("value", face_components.astype(np.int32))
    surface = None
    if garment is not None:
        surface = {"sha256": digest(garment), **transfer_surface(obj.data, garment)}
        obj.select_set(True)
    if bodies.shape[1]:
        bake_mesh(collection, "Collider", bodies, body_faces, frame_positions)
    bpy.context.view_layer.objects.active = obj
    scene.frame_set(1)
    original_names = [(material, material.name) for material in obj.data.materials] if surface else []
    try:
        if surface:
            # Alembic normalizes names. Use distinct aliases so two authored names cannot collapse to one set.
            surface["faceSets"] = []
            for index, (material, name) in enumerate(original_names, 1):
                suffix = re.sub(r"[^a-zA-Z0-9_]", "_", name)[:40]
                alias = f"cloth_{index:04d}_{suffix}"
                serial = 0
                while bpy.data.materials.get(alias) is not None:
                    serial += 1
                    alias = f"cloth_{index:04d}_{serial}_{suffix}"
                material.name = alias
                surface["faceSets"].append(material.name)
        result = bpy.ops.wm.alembic_export(filepath=str(alembic), selected=True, start=1, end=scene.frame_end,
                                          flatten=True, as_background_job=False, global_scale=1.0,
                                          uvs=True, face_sets=surface is not None, vcolors=surface is not None)
    finally:
        for material, name in original_names:
            material.name = name
    if "FINISHED" not in result or not alembic.is_file() or not alembic.stat().st_size:
        raise ValueError("Blender did not export the Alembic deformation cache.")
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(scene_path), compress=False)
    receipt_path.write_text(json.dumps({
        "schema": 1, "blender": bpy.app.version_string, "sourceFrames": frames,
        "durationSeconds": duration, "sourceIntervalSeconds": interval, "alembicFrames": export_frames,
        "alembicFrameIntervalSeconds": export_interval,
        "vertices": positions.shape[1], "triangles": len(faces), "components": len(np.unique(components)),
        "colliderVertices": bodies.shape[1], "colliderTriangles": len(body_faces), "finalStep": total,
        "measurements": metrics,
        "rolloutSha256": digest(rollout), "metricsSha256": digest(metrics_path),
        **({"surface": surface} if surface is not None else {}),
    }, allow_nan=False), encoding="utf-8")
    print("GameBrain Blender version: " + bpy.app.version_string)


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


if __name__ == "__main__":
    try:
        build(*(Path(argument) for argument in sys.argv[sys.argv.index("--") + 1:]))
    except (ValueError, TypeError, OSError, EOFError, zipfile.BadZipFile, OverflowError) as error:
        print(f"GameBrain NeDO: {error}", file=sys.stderr)
        raise SystemExit(2)
