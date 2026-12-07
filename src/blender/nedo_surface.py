"""Transfer a posed glTF garment's corner attributes onto the simulated mesh."""

import bpy
import numpy as np
from mathutils.kdtree import KDTree


def oriented_face(vertices):
    vertices = tuple(vertices)
    start = vertices.index(min(vertices))
    return vertices[start:] + vertices[:start]


def transfer_surface(mesh, path):
    if not mesh.polygons:
        raise ValueError("The rollout contains no cloth faces for the authored garment.")
    lookup = {}
    for face in mesh.polygons:
        key = oriented_face(face.vertices)
        if key in lookup:
            raise ValueError("The rollout repeats a garment triangle. Use unique oriented triangles for surface transfer.")
        lookup[key] = face.index

    points = KDTree(len(mesh.vertices))
    for vertex in mesh.vertices:
        points.insert(vertex.co, vertex.index)
    points.balance()
    previous_objects = set(bpy.data.objects)
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(path)):
        raise ValueError("Blender could not open the textured garment GLB.")
    imported = [obj for obj in bpy.data.objects if obj not in previous_objects]
    sources = [obj for obj in imported if obj.type == "MESH"]
    if sum(len(obj.data.polygons) for obj in sources) != len(mesh.polygons):
        raise ValueError("The textured garment GLB must cover every rollout triangle in the first pose.")

    materials = {}
    face_material = np.empty(len(mesh.polygons), dtype=np.int32)
    face_smooth = np.empty(len(mesh.polygons), dtype=np.bool_)
    uv_data = {}
    color_data = {}
    for obj in sources:
        source = obj.data
        if source.shape_keys or obj.modifiers:
            raise ValueError("Apply the garment pose before exporting its static GLB.")
        if not source.uv_layers or obj.matrix_world.to_3x3().determinant() <= 0:
            raise ValueError("Use a posed garment GLB with UVs and a non-mirrored transform.")
        mapping = []
        for vertex in source.vertices:
            co = obj.matrix_world @ vertex.co
            if not all(np.isfinite(co)):
                raise ValueError("The textured garment GLB contains an invalid vertex.")
            candidates = points.find_range(co, 0.00001)
            if len(candidates) != 1:
                raise ValueError("The textured garment GLB must match the rollout’s first pose with unambiguous vertex positions.")
            mapping.append(candidates[0][1])

        layers = []
        for layer in source.uv_layers:
            if layer.name not in uv_data:
                uv_data[layer.name] = np.zeros((len(mesh.loops), 2), dtype=np.float32)
            layers.append((layer.uv, uv_data[layer.name]))
        colors = []
        for attribute in source.color_attributes:
            if attribute.name not in color_data:
                color_data[attribute.name] = np.ones((len(mesh.loops), 4), dtype=np.float32)
            colors.append((attribute.data, attribute.domain == "CORNER", color_data[attribute.name]))
        for face in source.polygons:
            verts = [mapping[index] for index in face.vertices]
            if len(verts) != 3 or len(set(verts)) != 3:
                raise ValueError("The textured garment GLB must use the rollout’s oriented triangle topology.")
            destination = lookup.pop(oriented_face(verts), None)
            if destination is None:
                raise ValueError("The textured garment GLB must use the rollout’s oriented triangle topology.")
            material = source.materials[face.material_index] if face.material_index < len(source.materials) else None
            if material is None:
                raise ValueError("Assign a material to every face in the textured garment GLB.")
            if material not in materials:
                materials[material] = len(mesh.materials)
                mesh.materials.append(material)
            face_material[destination] = materials[material]
            face_smooth[destination] = face.use_smooth
            corners = {mesh.loops[index].vertex_index: index for index in mesh.polygons[destination].loop_indices}
            for source_corner, vertex in zip(face.loop_indices, verts):
                target = corners[vertex]
                for values, uv in layers:
                    uv[target] = values[source_corner].vector
                for values, per_corner, rgba in colors:
                    index = source_corner if per_corner else source.loops[source_corner].vertex_index
                    rgba[target] = values[index].color

    if lookup:
        raise ValueError("The textured garment GLB must cover every rollout triangle in the first pose.")
    if any(not np.isfinite(values).all() for values in uv_data.values()):
        raise ValueError("The textured garment GLB contains invalid UV coordinates.")
    if any(not np.isfinite(values).all() for values in color_data.values()):
        raise ValueError("The textured garment GLB contains invalid vertex colors.")
    mesh.polygons.foreach_set("material_index", face_material)
    mesh.polygons.foreach_set("use_smooth", face_smooth)
    for name, values in uv_data.items():
        mesh.uv_layers.new(name=name, do_init=False).uv.foreach_set("vector", values.ravel())
    for name, values in color_data.items():
        # Blender 4.4 only writes byte colors to Alembic.
        mesh.color_attributes.new(name=name, type="BYTE_COLOR", domain="CORNER").data.foreach_set("color", values.ravel())
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.file.pack_all()
    images = {node.image for mat in mesh.materials if mat.node_tree
              for node in mat.node_tree.nodes if node.type == "TEX_IMAGE"}
    if any(image is None or image.packed_file is None for image in images):
        raise ValueError("The textured garment GLB did not pack every material image into Blender.")
    return {"materials": [mat.name for mat in mesh.materials], "uvLayers": list(uv_data),
            "colorLayers": list(color_data), "packedImages": len(images)}
