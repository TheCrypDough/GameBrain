"""Add an editable GameBrain woodland to the current Blender scene."""

import json
import sys
from pathlib import Path

import bpy
from mathutils import Matrix


labels = ("evergreen", "broadleaf", "shrub")


def material(name, color):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1.0)
    return result


def cone(lower, upper, height, up):
    bpy.ops.mesh.primitive_cone_add(vertices=7, radius1=lower, radius2=upper,
                                   depth=height, location=(0, 0, up))
    return bpy.context.object


def crown(center, dimensions):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.5, location=center)
    result = bpy.context.object
    result.scale = dimensions
    return result


def make_prototype(kind, bark, leaves):
    height = (0.58, 0.72, 0.59)[kind]
    radius = 0.055 if kind == 1 else 0.04
    trunk = cone(radius, radius * 0.48, height, height / 2)
    trunk.data.materials.append(bark)
    if kind == 0:
        foliage = [cone(0.246, 0.007, 0.55, 0.47), cone(0.184, 0.007, 0.47, 0.66),
                   cone(0.111, 0.007, 0.39, 0.805)]
    else:
        spread = 1.4 if kind == 2 else 1.0
        foliage = [crown((0, 0, 0.69), (0.63 * spread, 0.58 * spread, 0.62)),
                   crown((-0.21 * spread, 0.03, 0.6), (0.38 * spread, 0.46, 0.35)),
                   crown((0.2 * spread, -0.11, 0.56), (0.46 * spread, 0.37, 0.42))]
    bpy.ops.object.select_all(action="DESELECT")
    for part in foliage:
        part.data.materials.append(leaves)
        part.select_set(True)
    bpy.context.view_layer.update()
    trunk.data.transform(trunk.matrix_world)
    trunk.matrix_world = Matrix.Identity(4)
    trunk.select_set(True)
    bpy.context.view_layer.objects.active = trunk
    bpy.ops.object.join()
    trunk.data.name = f"GameBrain {labels[kind]} prototype"
    return trunk


def add_foliage(record):
    if record.get("schema") != 1 or tuple(record.get("species", [])) != labels:
        raise ValueError("Open a GameBrain foliage.json file.")
    bark = material("GameBrain bark", (0.08, 0.053, 0.030))
    colors = ((0.031, 0.085, 0.041), (0.072, 0.168, 0.044), (0.136, 0.202, 0.061))
    prototypes = [make_prototype(kind, bark, material(f"GameBrain {label}", colors[kind]))
                  for kind, label in enumerate(labels)]
    woodland = bpy.data.collections.new("GameBrain Woodland")
    bpy.context.scene.collection.children.link(woodland)
    bpy.context.scene.unit_settings.system = "METRIC"
    for group in record["groups"]:
        tile = bpy.data.collections.new(f'Woodland {Path(group["model"]).stem}')
        woodland.children.link(tile)
        for kind, east, north, up, height, yaw in group["plants"]:
            plant = bpy.data.objects.new(labels[kind].capitalize(), prototypes[kind].data)
            plant.location = (east, north, up)
            plant.scale = (height,) * 3
            plant.rotation_euler.z = yaw
            tile.objects.link(plant)

    for prototype in prototypes:
        bpy.data.objects.remove(prototype, do_unlink=True)


if __name__ == "__main__":
    source, target = map(Path, sys.argv[sys.argv.index("--") + 1:])
    if target.suffix.lower() != ".blend" or target.exists():
        raise ValueError("Choose a new .blend destination.")
    record = json.loads(source.read_text(encoding="utf-8"))
    add_foliage(record)
    bpy.ops.wm.save_as_mainfile(filepath=str(target.resolve()))
