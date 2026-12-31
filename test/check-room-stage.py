"""Read the exported files with OpenUSD, then the host's independent Blender importer."""

import json
import math
from array import array
from pathlib import Path

import bpy
from mathutils import Vector
from pxr import Usd, UsdGeom, UsdPhysics, UsdUtils, UsdValidation


def world(v):
    return Vector((-v[2], -v[0], v[1]))


def check_stage(path, kind, camera, validators, kit):
    stage = Usd.Stage.Open(str(path))
    assert not UsdUtils.ComputeAllDependencies(str(path))[-1]
    errors = validators.Validate(stage)
    assert not errors, [e.GetErrorAsString() for e in errors[:3]]
    assert UsdGeom.GetStageUpAxis(stage) == "Z" and UsdGeom.GetStageMetersPerUnit(stage) == .01
    assert stage.GetTimeCodesPerSecond() == 24
    meshes = [UsdGeom.Mesh(p) for p in stage.Traverse() if p.IsA(UsdGeom.Mesh)]
    assert len(meshes) == kit[kind]["primitives"]
    assert sum(len(m.GetFaceVertexCountsAttr().Get()) for m in meshes) == kit[kind]["triangles"]
    for mesh in meshes:
        prim = mesh.GetPrim()
        assert prim.GetParent().GetAttribute("gamebrain:owner").Get()
        if kind == "collision":
            assert UsdPhysics.CollisionAPI(prim).GetCollisionEnabledAttr().Get()
            assert UsdPhysics.MeshCollisionAPI(prim).GetApproximationAttr().Get() == "none"
    cam = UsdGeom.Camera.Get(stage, camera)
    if kit["light"]["time"] == "measured":
        stops = math.log2(kit["light"]["exposure"])
        assert math.isclose(cam.GetExposureAttr().Get(), stops, abs_tol=1e-6)
        print("Checked measured exposure", stops)
    frames = kit["film"]["frames"] or [kit["film"]["start"]]
    for i, frame in enumerate(frames):
        view = cam.GetCamera(i)
        p = Vector(view.transform.ExtractTranslation()) / 100
        assert (p - world(frame["eye"])).length < .0001
        assert abs(view.GetFieldOfView(view.FOVHorizontal) - frame["horizontalFov"]) < .0001


def import_layer(path, kind, kit):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    assert "FINISHED" in bpy.ops.wm.usd_import(filepath=str(path))
    scene = bpy.context.scene
    frames = kit["film"]["frames"] or [kit["film"]["start"]]
    assert (scene.frame_start, scene.frame_end, scene.render.fps) == (0, len(frames) - 1, 24)
    assert len(bpy.data.meshes) == kit[kind]["primitives"]
    camera = bpy.data.objects["Walkthrough"]
    error = 0.
    for i, shot in enumerate(frames):
        scene.frame_set(i)
        matrix = camera.matrix_world
        direction = matrix.to_quaternion() @ Vector((0, 0, -1))
        error = max(error, (matrix.translation - world(shot["eye"])).length,
                    (direction - world(shot["forward"])).length,
                    abs(camera.data.angle_x - math.radians(shot["horizontalFov"])))
    assert error < .0001, error
    if kind == "geometry":
        assert sum(len(m.polygons) for m in bpy.data.meshes) == kit[kind]["triangles"]
        assert all(len(m.materials) > 0 and m.uv_layers for m in bpy.data.meshes)
        assert len(bpy.data.images) == len(kit["geometry"]["maps"])
        assert all(im.size[0] > 0 for im in bpy.data.images)
    print("Checked", kind, len(frames), "frames", len(bpy.data.meshes), "parts. Max error", error)


def stone_frame(usd):
    # Independently loaded GLB and USD finish in the same UV convention.
    # Compare corners, full tangent basis and actual normal-map values.
    def xyz(v):
        return tuple(v) if usd else (v.y, -v.x, v.z)

    corners = []
    for obj in bpy.data.objects:
        if obj.type != "MESH" or not any(m.name.startswith("stone") for m in obj.data.materials):
            continue
        mesh = obj.data
        mesh.calc_tangents()
        mat = obj.matrix_world
        for polygon in mesh.polygons:
            if not mesh.materials[polygon.material_index].name.startswith("stone"):
                continue
            for i in polygon.loop_indices:
                loop = mesh.loops[i]
                p = mat @ mesh.vertices[loop.vertex_index].co
                values = [*xyz(p), *mesh.uv_layers[0].data[i].uv]
                for v in (loop.normal, loop.tangent, loop.bitangent):
                    values.extend(xyz((mat.to_3x3() @ v).normalized()))
                corners.append(tuple(round(x, 4) for x in values))
    assert len(corners) == 36
    stone = next(m for m in bpy.data.materials if m.name.startswith("stone"))
    normal = next(n.image for n in stone.node_tree.nodes if n.type == "TEX_IMAGE"
                  and n.image.colorspace_settings.name == "Non-Color")
    pixels = array('f', [0]) * len(normal.pixels)
    normal.pixels.foreach_get(pixels)
    green = pixels[1::4]
    assert max(green) - min(green) > .25
    return sorted(corners), green


def check_interior():
    # An otherwise valid exchange can leave lights trapped inside opaque bulbs.
    scene = bpy.context.scene
    scene.frame_set(170)
    scene.camera = bpy.data.objects["Walkthrough"]
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.render.resolution_x, scene.render.resolution_y = 160, 90
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(Path("inside.png").resolve())
    bpy.ops.render.render(write_still=True)
    plate = bpy.data.images.load(scene.render.filepath)
    pixels = plate.pixels[:]
    red = sorted(pixels[::4])
    mid = red[len(red) // 2]
    assert .14 < mid < .91, mid
    print("Inside red channel median", mid)


kit = json.loads(Path("layout.json").read_text(encoding="utf8"))
metadata = UsdValidation.ValidationRegistry().GetAllValidatorMetadata()
assert metadata
validators = UsdValidation.ValidationContext(metadata=metadata)
for name, kind in [("Walkthrough", "geometry"), ("Collision", "collision")]:
    layer = (Path("Unreal/Stage") / (name + ".usda")).resolve()
    check_stage(layer, kind, "/Studio/Walkthrough", validators, kit)
    import_layer(layer, kind, kit)
    if kind == "geometry" and len(kit["film"]["frames"]) == 288 and kit["quality"] == "full":
        check_interior()
        usd_surface = stone_frame(True)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(Path("layout.glb").resolve()))
        bpy.context.view_layer.update()
        assert stone_frame(False) == usd_surface, "stone texture or tangent basis changed"
        print("Stone tangent frames and normal pixels match")
print("Checked both layers with", len(metadata), "OpenUSD validators")
