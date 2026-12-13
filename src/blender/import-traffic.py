"""Animate the matching GameBrain city on a new copy. Arguments: geography.json, output.blend, optional start and duration in seconds."""
import bisect
import hashlib
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def clock(keys, seconds):
    elapsed = 0
    for a, b in zip(keys, keys[1:]):
        dt = min(seconds, b["at"]) - a["at"]
        end = a["rain"] + (b["rain"] - a["rain"]) * dt / (b["at"] - a["at"])
        low, high = sorted((a["rain"] / 46, end / 46))
        wet = (low + high) / 2 if high <= 1 else 1 if low >= 1 else 1 - (1-low)**2 / (2*(high-low))
        elapsed += dt * (1 - .38 * wet)
        if seconds <= b["at"]:
            return elapsed
    return elapsed + (seconds - keys[-1]["at"]) * (1 - .38 * min(1, keys[-1]["rain"] / 46))


def animate(obj, points, phase, offset, frames):
    times = points[::4]
    coords = [Vector((x, -z, y)) + offset for x, y, z in zip(points[1::4], points[2::4], points[3::4])]

    def at(seconds):
        t = seconds % times[-1]
        i = bisect.bisect_right(times, t) - 1
        return coords[i].lerp(coords[i+1], (t - times[i]) / (times[i+1] - times[i]))

    obj.rotation_mode = "QUATERNION"
    last = None
    for frame, elapsed in frames:
        seconds = elapsed + phase * times[-1]
        obj.location = at(seconds)
        rotation = (at(seconds + .1) - at(seconds - .1)).to_track_quat("-Y", "Z")
        if last and rotation.dot(last) < 0:
            rotation.negate()
        last = rotation
        obj.rotation_quaternion = rotation
        obj.keyframe_insert(data_path="location", frame=frame)
        obj.keyframe_insert(data_path="rotation_quaternion", frame=frame)


def build(source, target, start=0, duration=None):
    if target.suffix.lower() != ".blend" or target.exists():
        raise ValueError("Choose a new .blend destination.")
    scene = bpy.context.scene
    if "City geographic reference" not in scene or bpy.data.collections.get("Editable Traffic"):
        raise ValueError("Open the original GameBrain city scene before adding traffic.")
    root = source.parent
    if (root / "environment-kit.json").is_file():
        receipt = read(root / "environment-kit.json")
        expected = {**receipt["runtimeSha256"], "environment.json": receipt["profileSha256"]}
    else:
        expected = read(root / "flight-build.json")["files"]
    for path in [source, root / "environment.json", root / "traffic.glb"]:
        if hashlib.sha256(path.read_bytes()).hexdigest() != expected[path.name]:
            raise ValueError(f"Restore the original {path.name} from the project.")
    geo = read(source)
    city = json.loads(scene["City geographic reference"])
    if (city["terrain"]["sceneVersion"] != geo["terrain"]["sceneVersion"]
            or city.get("streets", {}).get("models") != geo["city"]["streets"]["models"]
            or city["source"]["generation"]["streets"]["links"] != geo["city"]["streets"]["links"]):
        raise ValueError("The source city and its street models do not match this environment.")
    keys = read(root / "environment.json")["keyframes"]
    if duration is None:
        duration = min(120, keys[-1]["at"] - start)
    if not (0 <= start < keys[-1]["at"] and 0 < duration <= 120 and start + duration <= keys[-1]["at"] + 1e-6):
        raise ValueError("Choose up to 120 seconds within the saved weather timeline.")
    # Bake ten poses per second. The output is independent of external drivers and scripts.
    fps = scene.render.fps / scene.render.fps_base
    steps = math.ceil(duration * 10)
    frames = [(1 + duration * i / steps * fps, clock(keys, start + duration * i / steps)) for i in range(steps + 1)]
    count = add_traffic(root, geo, frames)
    scene.frame_start = 1
    scene.frame_end = math.ceil(frames[-1][0])
    scene.frame_set(1)
    scene["Traffic start (seconds)"] = start
    bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=True)
    print(f"GameBrain traffic saved {count} vehicles over {duration:g} seconds.")


def add_traffic(root, geo, frames):
    scene = bpy.context.scene
    plan = geo["traffic"]
    origin = geo["placement"]
    offset = Vector((origin["east"], origin["north"], origin["up"]))
    if bpy.ops.import_scene.gltf(filepath=str(root / "traffic.glb")) != {"FINISHED"}:
        raise ValueError("The vehicle models could not be opened.")
    originals = list(bpy.context.selected_objects)
    bodies = {obj.name.split(".")[0]: obj.data for obj in originals if obj.type == "MESH"}
    for obj in originals:
        bpy.data.objects.remove(obj, do_unlink=True)
    collection = bpy.data.collections.new("Editable Traffic")
    scene.collection.children.link(collection)
    count = 0
    for loop, route in enumerate(plan["routes"], 1):
        for slot in range(plan["perRoute"]):
            name = ("Taxi", "Van", "Coupe")[count % 3]
            obj = bpy.data.objects.new(f"{name} {count + 1:03}", bodies[name])
            collection.objects.link(obj)
            obj["Street loop"] = loop
            obj.scale = (plan["scale"],) * 3
            animate(obj, route["points"], route["phase"] + slot / plan["perRoute"], offset, frames)
            count += 1
    return count


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    build(Path(args[0]), Path(args[1]), *map(float, args[2:]))
