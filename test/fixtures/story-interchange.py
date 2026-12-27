"""Read the original and prepared GLBs with an independent importer."""

import sys
from pathlib import Path
from runpy import run_path

import bpy
from mathutils import Vector


folder = Path(sys.argv[-1])
part = run_path(str(folder / "Content/Python/StoryImport.py"))


def inspect(path, table=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    assert "FINISHED" in bpy.ops.import_scene.gltf(filepath=str(path))
    results = {}
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH":
            continue
        offset = Vector((0, 0, 0))
        label = ob.name
        if table is not None:
            label, position, _ = table[ob.name]
            east, up, south = position
            offset = Vector((east, -south, up))
        assert label not in results
        verts = [(ob.matrix_world @ vertex.co) + offset for vertex in ob.data.vertices]
        results[label] = verts, len(ob.data.polygons), len(ob.data.materials), len(ob.data.uv_layers)
    return results


rooms = run_path(str(folder / "Content/Python/AssembleStory.py"))["story_rooms"](folder / "Content", folder / "Build/GameBrain/Input")
for name in [stem + suffix + ".glb" for suffix, _, _ in rooms for stem in ("layout", "collision")]:
    original = folder / "Build/GameBrain/Input" / name
    baked = folder / ("import-" + name)
    table = part["prepare"](original, baked)
    before, after = inspect(original), inspect(baked, table)
    assert set(before) == set(after) == {val[0] for val in table.values()}
    for label, (positions, *meta) in before.items():
        now, *counts = after[label]
        assert meta == counts and len(positions) == len(now)
        assert max((v - w).length for v, w in zip(positions, now)) < .0002
    print("Checked every vertex of", name, len(before))
