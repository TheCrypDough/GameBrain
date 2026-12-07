import json
import sys
from pathlib import Path

import bpy
import numpy as np


work, target, glb, camera = sys.argv[sys.argv.index("--") + 1:]
work = Path(work)
terrain = json.loads((work / "terrain.json").read_text(encoding="utf-8"))
grid = terrain["grid"]
size = grid["rows"]
values = np.fromfile(work / "heights.bin", dtype="<f4").reshape((size, size))
if camera:
    bpy.ops.wm.open_mainfile(filepath=camera, load_ui=False, use_scripts=False)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Geographic Terrain"
scene.unit_settings.system = "METRIC"
scene.unit_settings.length_unit = "METERS"
scene["Terrain geographic reference"] = json.dumps(terrain)

east = np.linspace(grid["westMeters"], grid["eastMeters"], size)
north = np.linspace(grid["northMeters"], grid["southMeters"], size)
x, y = np.meshgrid(east, north)
vertices = np.column_stack((x.ravel(), y.ravel(), values.ravel()))
quads = [(i, i + size, i + size + 1, i + 1)
         for i in range(size * (size - 1)) if i % size < size - 1]
mesh = bpy.data.meshes.new("Elevation grid")
mesh.from_pydata(vertices, [], quads)
mesh.update()
for face in mesh.polygons:
    face.use_smooth = True

material = bpy.data.materials.new("Terrain surface")
material.diffuse_color = (0.20, 0.31, 0.17, 1)
mesh.materials.append(material)
collection = bpy.data.collections.new("Editable Terrain")
scene.collection.children.link(collection)
tile = bpy.data.objects.new(terrain["title"], mesh)
collection.objects.link(tile)
tile["Terrain minimum Z (m)"] = terrain["heightmap"]["elevationMinimumMeters"]
tile["Terrain maximum Z (m)"] = terrain["heightmap"]["elevationMaximumMeters"]
has_credits = "geocells" in terrain["source"] or "subsets" in terrain["source"]
if has_credits:
    tile["Terrain credit"] = terrain["source"]["credit"]
    tile["Terrain usage rights"] = terrain["source"]["rights"]
for obj in bpy.context.selected_objects:
    obj.select_set(False)
tile.select_set(True)
bpy.context.view_layer.objects.active = tile
if len(mesh.vertices) != size * size or len(mesh.polygons) != (size - 1) ** 2:
    raise ValueError("The Blender mesh did not preserve the elevation grid.")

result = bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True,
                                 export_cameras=False, export_lights=False, export_yup=True, export_extras=has_credits)
if "FINISHED" not in result:
    raise ValueError("Blender could not create the terrain GLB.")
bpy.ops.wm.save_as_mainfile(filepath=target, compress=False)
print("GameBrain Blender version: " + bpy.app.version_string, flush=True)
