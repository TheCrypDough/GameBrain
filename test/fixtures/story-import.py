"""Exercise the actual Python conversion on both GLBs, before any Unreal API calls."""

import json
import math
from pathlib import Path
from runpy import run_path
import struct
import sys
from types import SimpleNamespace as Object


project = Path(sys.argv[1])
assembly = run_path(str(project / "Content/Python/AssembleStory.py"))
parts = assembly["parts"]
axes = parts["axes"]
folder = project / "Build/GameBrain/Input"
basis = ((2, 1), (0, -1), (1, 1))
yaw, scale = axes["actor_basis"](basis)
angle = math.radians(yaw)
x, y, z = [value * factor for value, factor in zip((-400, -300, 500), scale)]
assert (round(x * math.cos(angle) - y * math.sin(angle)), round(x * math.sin(angle) + y * math.cos(angle)), z) == (400, 300, 500)
assert parts["world"]((3, 5, -4)) == (400, 300, 500)


def split(raw):
    length, size = struct.unpack_from("<II", raw, 8)
    assert len(raw) == length
    return json.loads(raw[20:20 + size]), raw[20 + size:]


def mesh(token, extent, extra=0):
    def vertex(row):
        return Object(x=row[2] * 100 + extra, y=-row[0] * 100, z=row[1] * 100)
    a, b = map(vertex, extent)
    a.y, b.y = b.y, a.y
    return Object(get_name=lambda: "Imported_" + token, get_bounding_box=lambda: Object(min=a, max=b))


def rejected(run):
    try:
        run()
    except (RuntimeError, ValueError):
        return
    raise AssertionError("Invalid input accepted")


rooms = assembly["story_rooms"](project / "Content", folder)
paths = [stem + suffix + ".glb" for suffix, _, _ in rooms for stem in ("layout", "collision")]
for name in paths:
    source, baked = folder / name, project / name
    original = source.read_bytes()
    before, data = split(original)
    table = parts["prepare"](source, baked)
    after, payload = split(baked.read_bytes())
    assert data == payload and source.read_bytes() == original
    assert after["accessors"] == before["accessors"]
    assert "cameras" not in after and "animations" not in after
    assert len(table) == len(after["nodes"]) == len(before["meshes"])
    for node in after["nodes"]:
        assert set(node) == {"name", "mesh"}
        label, offset, extent = table[node["name"]]
        old = next(v for v in before["nodes"] if v.get("mesh") == node["mesh"])
        assert offset == old["translation"] and old["name"] == label
        assert before["meshes"][node["mesh"]]["primitives"] == after["meshes"][node["mesh"]]["primitives"]
    meshes = [mesh(token, pack[2]) for token, pack in table.items()]
    checks = list(parts["match"](table, reversed(meshes), basis))
    assert len(checks) == len(table)
    bad = [mesh(token, pack[2], 5) for token, pack in table.items()]
    rejected(lambda: list(parts["match"](table, bad, basis)))
    rejected(lambda: list(parts["match"](table, meshes[:-1], basis)))
    rejected(lambda: list(parts["match"](table, [*meshes, meshes[0]], basis)))
    if name == "collision.glb" and "boats" in json.loads((project / "Content/GameBrainData/story.json").read_bytes())["control"]:
        # The ferry room opens due north. Probe the centreline and adjacent window
        # with a 28 cm radius body. Opening height must clear a 180 cm player.
        boxes = []
        for _, _, offset, extent in checks:
            low, high = [parts["world"]([a + b for a, b in zip(corner, offset)]) for corner in extent]
            boxes.append(list(zip(*[sorted((a, b)) for a, b in zip(low, high)])))
        def blocked(east):
            return any(lo[0] < 28 and hi[0] > -28 and lo[1] < east + 28 and hi[1] > east - 28
                       and lo[2] < 181 and hi[2] > 1 for lo, hi in boxes)
        assert not blocked(0) and blocked(-230) and blocked(230)
    print(name, len(table))


level = Object(get_dirty_map_packages=lambda: [1])
unreal = Object(Paths=Object(convert_relative_path_to_full=str, project_dir=lambda: str(project)),
                EditorLoadingAndSavingUtils=level)
rejected(lambda: assembly["assemble"](unreal))
level.get_dirty_map_packages = lambda: []
level.load_map = lambda path: path == assembly["MAP"]
stage = Object(get_class=lambda: 1, preview_opening=lambda: False)
unreal.EditorActorSubsystem = 0
unreal.get_editor_subsystem = lambda kind: Object(get_all_level_actors=lambda: [stage])
unreal.load_class = lambda a, b: 1
unreal.log = print
saved = project / "Content/GameBrain/PlayableScene.umap"
saved.parent.mkdir()
saved.write_bytes(b"existing edits")
receipt = project / "Saved/GameBrain/StoryAssembly.json"
rejected(lambda: assembly["assemble"](unreal))
assert not receipt.exists()
stage.preview_opening = lambda: True
assembly["assemble"](unreal)
assert saved.read_bytes() == b"existing edits"
assert json.loads(receipt.read_bytes()) == {"schema": 1, "map": assembly["MAP"]}

# Mutated room counts, cycles or path-like inputs must never select new files.
route = project / "Content/GameBrainData/routes.json"
original = route.read_bytes()
try:
    for change in (dict(left=0), dict(right=-2), dict(left="other"), dict(rooms=4), dict(rooms=2, right=-1, left=-1)):
        route.write_text(json.dumps({**json.loads(original), **change}), encoding="utf-8")
        rejected(lambda: assembly["story_rooms"](project / "Content", folder))
finally:
    route.write_bytes(original)
