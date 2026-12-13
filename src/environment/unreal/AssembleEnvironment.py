"""Assemble the pinned scene in the Unreal Editor, including during staged desktop builds."""

from itertools import permutations
import hashlib
import json
import math
from pathlib import Path
import struct
from runpy import run_path


MAP = "/Game/GameBrain/PinnedEnvironment"
BASE = "/Game/GameBrain"
# Source glTF is (east, up, -north) in metres. Unreal stage is (north, east, up) in cm.
TARGET = ((2, -1), (0, 1), (1, 1))


def basis_from_probe(low, high):
    center = tuple((a + b) / 2 for a, b in zip(low, high))
    half = tuple((b - a) / 2 for a, b in zip(low, high))
    reference, radii = (11, 23, -37), (1, 2, 3)
    for order in permutations(range(3)):
        signs = tuple(1 if a * reference[i] > 0 else -1 for a, i in zip(center, order))
        if all(abs(center[j] - signs[j] * reference[i] * 100) < 1 and abs(half[j] - radii[i] * 100) < 1
               for j, i in enumerate(order)):
            return tuple(zip(order, signs))
    raise ValueError("The Unreal glTF importer changed the scale or origin of the calibration model.")


def actor_basis(imported):
    desired = {source: (axis, sign) for axis, (source, sign) in enumerate(TARGET)}
    rotations = (
        (0, ((0, 1), (1, 1), (2, 1))),
        (90, ((1, 1), (0, -1), (2, 1))),
        (180, ((0, -1), (1, -1), (2, 1))),
        (-90, ((1, -1), (0, 1), (2, 1))),
    )
    for yaw, rotated in rotations:
        if all(rotated[local][0] == desired[source][0] for local, (source, _) in enumerate(imported)):
            scale = tuple(rotated[local][1] * desired[source][1] * sign for local, (source, sign) in enumerate(imported))
            return yaw, scale
    raise ValueError("The Unreal glTF importer did not map the vertical axis to Z.")


def gltf_bounds(path):
    with path.open("rb") as source:
        magic, version, length, size, kind = struct.unpack("<4sIII4s", source.read(20))
        if magic != b"glTF" or version != 2 or length != path.stat().st_size or kind != b"JSON" or size > 16 * 1024 * 1024:
            raise ValueError(f"Invalid GLB: {path.name}")
        document = json.loads(source.read(size))
    positions = [document["accessors"][primitive["attributes"]["POSITION"]]
                 for mesh in document["meshes"] for primitive in mesh["primitives"]]
    if not positions:
        raise ValueError(f"No geometry in {path.name}")
    return (
        tuple(min(accessor["min"][i] for accessor in positions) for i in range(3)),
        tuple(max(accessor["max"][i] for accessor in positions) for i in range(3)),
    )


def projected_bounds(bounds, target, origin):
    low, high = bounds
    return tuple(tuple(v[source] * sign * 100 - origin[axis] * 100
                       for axis, (source, sign) in enumerate(target))
                 for v in (low, high))


def require_bounds(actual, expected, name):
    for axis in range(3):
        low, high = sorted(bound[axis] for bound in expected)
        for value, limit in zip((actual[0][axis], actual[1][axis]), (low, high)):
            if not math.isclose(value, limit, rel_tol=2e-6, abs_tol=1.5):
                raise ValueError(f"Imported geometry does not match the pinned world bounds of {name} on axis {axis}.")


def regional_bytes(data, layout):
    columns, rows = layout.get("regionalColumns", 0), layout.get("regionalRows", 0)
    if not columns and not rows:
        return None
    if not (isinstance(columns, int) and 2 <= columns <= 2048 and isinstance(rows, int) and 2 <= rows <= 2048):
        raise ValueError("Invalid regional water dimensions.")
    path = data / "regional-water.bin"
    if path.stat().st_size != columns * rows * 4:
        raise ValueError("Incomplete regional water field.")
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != layout["regionalSha256"]:
        raise ValueError("Regional water differs from the pinned terrain.")
    return raw


DEPTH_WEIGHTS = tuple(n / 65793 for n in (65536, 256, 1))


def write_regional_mask(path, layout, raw):
    # Top-origin TGA. Row zero is the southern edge and the first UV row.
    # Retain the sign of every sample, including exactly zero in isolated basins.
    columns, rows = layout["regionalColumns"], layout["regionalRows"]
    header = struct.pack("<BBB9xHHBB", 0, 0, 2, columns, rows, 24, 0x20)
    # A single linear scale for the entire field preserves zero crossings
    # between steep banks and deep water. RGB decoding commutes with filtering.
    extent = 1.0
    for (depth,) in struct.iter_unpack("<f", raw):
        if not math.isfinite(depth):
            raise ValueError("Invalid regional water sample.")
        extent = max(extent, abs(depth))
    rgb = bytearray(columns * rows * 3)
    for index, (depth,) in enumerate(struct.iter_unpack("<f", raw)):
        code = round(0xffffff * (.5 + .5 * depth / extent))
        # Allow for single-precision rounding near the cutout threshold.
        code = max(code, 0x800003) if depth > 0 else min(code, 0x7ffffc)
        struct.pack_into("BBB", rgb, 3 * index, code & 255, (code >> 8) & 255, code >> 16)
    with path.open("wb") as output:
        output.write(header)
        output.write(rgb)


def assemble(unreal):
    project = Path(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()))
    content = project / "Content"
    data = content / "GameBrainData"
    source = project / "Build" / "GameBrain" / "Input"
    level = unreal.EditorLoadingAndSavingUtils
    actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    assets = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    mat = unreal.MaterialEditingLibrary
    stage_class = unreal.load_class(None, "/Script/GameBrainEnvironment.GameBrainStage")
    if not stage_class:
        raise RuntimeError("Build the GameBrainEnvironmentEditor target before assembling the environment.")

    layout = json.loads((data / "scene.json").read_text(encoding="utf-8"))
    regional = regional_bytes(data, layout)
    marker = json.loads((project / "Config" / "GameBrainEnvironmentBuild.json").read_text(encoding="utf-8"))
    fitting_hash = marker.get("fittingSha256")
    motion_hash = marker.get("motionSha256")
    if bool(layout.get("fittedOperator")) != bool(fitting_hash) or bool(fitting_hash) != bool(motion_hash):
        raise RuntimeError("The build recipe does not match the saved environment fitting.")
    if fitting_hash:
        for filename, expected in (("Fitting.bin", fitting_hash), ("BodyMotion.bin", motion_hash)):
            with (data / filename).open("rb") as stream:
                digest = hashlib.sha256()
                for chunk in iter(lambda: stream.read(65536), b""):
                    digest.update(chunk)
                if digest.hexdigest() != expected:
                    raise RuntimeError(f"{filename} differs from the saved fitting.")

    def reopen():
        if not level.load_map(MAP):
            raise RuntimeError("Unreal could not reopen the assembled environment map.")
        stage = next((actor for actor in actors.get_all_level_actors() if actor.get_class() == stage_class), None)
        if not stage:
            raise RuntimeError("The existing environment does not open with its GameBrain stage.")
        if ("flight" in layout or "rescue" in layout) and not stage.get_editor_property("flight_material"):
            raise RuntimeError("The saved game is missing the vehicle and target material.")
        if fitting_hash and not stage.has_fitted_operator():
            raise RuntimeError("The saved environment is missing its prepared fitted buoy operator.")

    def finish():
        receipt = project / "Saved" / "GameBrain" / "EnvironmentAssembly.json"
        receipt.parent.mkdir(parents=True, exist_ok=True)
        pending = receipt.with_suffix(".tmp")
        result = {"schema": 1, "map": MAP}
        if fitting_hash:
            result["fittingSha256"] = fitting_hash
            result["motionSha256"] = motion_hash
        pending.write_text(json.dumps(result), encoding="utf-8")
        pending.replace(receipt)
        unreal.log("GameBrain environment map ready.")

    if (content / "GameBrain" / "PinnedEnvironment.umap").is_file():
        reopen()
        finish()
        return

    def import_assets(path, dest, asset_type):
        task = unreal.AssetImportTask()
        for name, value in (
            ("filename", str(path)), ("destination_path", dest), ("automated", True),
            ("async_", False), ("replace_existing", True), ("save", True)
        ):
            task.set_editor_property(name, value)
        tools.import_asset_tasks([task])
        result = [asset for asset in task.get_objects() if isinstance(asset, asset_type)]
        if not result:
            raise RuntimeError(f"Unreal did not import {path.name}.")
        return result

    def vec(value):
        return (value.x, value.y, value.z)

    def mesh_bounds(meshes):
        boxes = [mesh.get_bounding_box() for mesh in meshes]
        return (tuple(min(vec(box.min)[i] for box in boxes) for i in range(3)),
                tuple(max(vec(box.max)[i] for box in boxes) for i in range(3)))

    def bind_shoreline(entry):
        mask = project / "Saved" / "GameBrain" / "RegionalDepth.tga"
        mask.parent.mkdir(parents=True, exist_ok=True)
        write_regional_mask(mask, layout, regional)
        texture = import_assets(mask, BASE + "/Materials", unreal.Texture2D)[0]
        for key, value in (
            ("compression_settings", unreal.TextureCompressionSettings.TC_VECTOR_DISPLACEMENTMAP),
            ("srgb", False), ("mip_gen_settings", unreal.TextureMipGenSettings.TMGS_NO_MIPMAPS),
            ("filter", unreal.TextureFilter.TF_BILINEAR),
            ("address_x", unreal.TextureAddress.TA_CLAMP), ("address_y", unreal.TextureAddress.TA_CLAMP)
        ):
            texture.set_editor_property(key, value)
        if not assets.save_loaded_asset(texture):
            raise RuntimeError("Could not save the connected water mask.")
        entry.set_editor_property("blend_mode", unreal.BlendMode.BLEND_MASKED)
        entry.set_editor_property("opacity_mask_clip_value", .5)
        sample = mat.create_material_expression(entry, unreal.MaterialExpressionTextureSample, -820, -540)
        sample.set_editor_property("texture", texture)
        sample.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR)
        weights = mat.create_material_expression(entry, unreal.MaterialExpressionConstant3Vector, -820, -230)
        weights.set_editor_property("constant", unreal.LinearColor(*DEPTH_WEIGHTS, 1))
        decoded = mat.create_material_expression(entry, unreal.MaterialExpressionDotProduct, -410, -330)
        if not (mat.connect_material_expressions(sample, "", decoded, "A")
                and mat.connect_material_expressions(weights, "", decoded, "B")
                and mat.connect_material_property(decoded, "", unreal.MaterialProperty.MP_OPACITY_MASK)):
            raise RuntimeError("Could not bind the connected water mask.")

    def material(name, color=None, *, roughness=.86, metallic=0, rain=False):
        path = BASE + "/Materials"
        loaded = assets.load_asset(path + "/" + name) if assets.does_asset_exist(path + "/" + name) else None
        if loaded:
            return loaded
        entry = tools.create_asset(name, path, unreal.Material, unreal.MaterialFactoryNew())
        if not entry:
            raise RuntimeError(f"Could not create {name}.")
        entry.set_editor_property("two_sided", name in ("Water", "Rain", "Flight"))
        if name == "Water" and regional is not None:
            bind_shoreline(entry)
        if color:
            tint = mat.create_material_expression(entry, unreal.MaterialExpressionConstant3Vector, -350, 0)
            tint.set_editor_property("constant", unreal.LinearColor(*color, 1))
        else:
            tint = mat.create_material_expression(entry, unreal.MaterialExpressionVertexColor, -350, 0)
        if rain:
            entry.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
        if rain or name == "Flight":
            entry.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
            mat.connect_material_property(tint, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
        else:
            mat.connect_material_property(tint, "", unreal.MaterialProperty.MP_BASE_COLOR)
        settings = [(unreal.MaterialProperty.MP_OPACITY, .38)] if rain else [
            (unreal.MaterialProperty.MP_ROUGHNESS, roughness), (unreal.MaterialProperty.MP_METALLIC, metallic)
        ]
        for index, (field, amount) in enumerate(settings):
            constant = mat.create_material_expression(entry, unreal.MaterialExpressionConstant, -350, 130 + 100 * index)
            constant.set_editor_property("r", amount)
            mat.connect_material_property(constant, "", field)
        mat.recompile_material(entry)
        if not assets.save_loaded_asset(entry):
            raise RuntimeError(f"Could not save {name}.")
        return entry

    world = level.new_blank_map(False)
    if not world:
        raise RuntimeError("Unreal was unable to create the environment map.")
    stage = actors.spawn_actor_from_class(stage_class, unreal.Vector())
    stage.set_actor_label("GameBrain · Weather, water and foliage")
    stage.set_editor_property("water_material", material("Water", roughness=.23, metallic=.48))
    stage.set_editor_property("rain_material", material("Rain", rain=True))
    if "flight" in layout or "rescue" in layout:
        stage.set_editor_property("flight_material", material("Flight"))
    if (source / "Thunder.wav").is_file():
        sounds = import_assets(source / "Thunder.wav", BASE + "/Audio", unreal.SoundWave)
        stage.set_editor_property("thunder_audio", sounds[0])
    credit = [line for line in (layout["credit"], layout["rights"]) if line]
    if (data / "terrain-credits.txt").is_file():
        credit = (data / "terrain-credits.txt").read_text(encoding="utf-8").strip().splitlines()
    stage.set_editor_property("source_credit", "\n".join(credit))
    cylinder = unreal.load_asset("/Engine/BasicShapes/Cylinder.Cylinder")
    cone = unreal.load_asset("/Engine/BasicShapes/Cone.Cone")
    cube = unreal.load_asset("/Engine/BasicShapes/Cube.Cube")
    if not all((cylinder, cone, cube)):
        raise RuntimeError("The Unreal engine basic meshes are unavailable.")
    if fitting_hash:
        fitting_folder = BASE + "/FittingCalibration"
        fitting_class = unreal.load_class(None, "/Script/GameBrainEnvironment.GameBrainFittingStage")
        if not fitting_class:
            raise RuntimeError("Build GameBrainEnvironmentEditor before assembling the fitted operator.")
        operator = actors.spawn_actor_from_class(fitting_class, unreal.Vector())
        if not operator:
            raise RuntimeError("Unreal could not create the buoy operator.")
        operator.set_actor_label("Fitted Buoy Operator")
        operator.set_editor_property("preview_controls", False)
        helper = run_path(str(Path(__file__).with_name("PrepareGameBrainFitting.py")))
        probe = helper["import_single_mesh"](unreal, tools, source / "AxisProbe.glb", fitting_folder)
        helper["prepare_fitting"](unreal, operator, probe, source, project / "Saved" / "GameBrain", BASE + "/GarmentAssets")
        stage.set_fitted_operator(operator, cube, material("Buoy", (.88, .34, .15)))
        assets.delete_directory(fitting_folder)
    stage.set_plant_assets(cylinder, cone, material("Bark", (.16, .086, .048)), material("Woodland", (.084, .235, .102)))
    for plant in layout["plants"]:
        stage.add_plant(plant["kind"], plant["east"], plant["north"], plant["up"], plant["height"], plant["yaw"])
    for cls in (unreal.PlayerStart, unreal.SkyAtmosphere, unreal.SkyLight):
        actor = actors.spawn_actor_from_class(cls, unreal.Vector(0, 0, 220))
        if cls == unreal.SkyLight:
            light = actor.get_component_by_class(unreal.SkyLightComponent)
            light.set_mobility(unreal.ComponentMobility.MOVABLE)
            light.set_editor_property("real_time_capture", True)
    if layout["mapped"]:
        calibration = BASE + "/Calibration"
        probe = import_assets(source / "AxisProbe.glb", calibration, unreal.StaticMesh)
        imported = basis_from_probe(*mesh_bounds(probe))
        yaw, scale = actor_basis(imported)
        if layout.get("traffic"):
            fleet = import_assets(source / "traffic.glb", BASE + "/Traffic", unreal.StaticMesh)
            def vehicle(label):
                matches = [mesh for mesh in fleet if label.lower() in mesh.get_name().lower()]
                if len(matches) != 1:
                    raise RuntimeError(f"Expected one {label} mesh in the traffic fleet.")
                return matches[0]
            size = layout["traffic"]["scale"]
            stage.set_traffic_assets(vehicle("Taxi"), vehicle("Van"), vehicle("Coupe"),
                                     yaw, unreal.Vector(*(value * size for value in scale)))
        origin = (layout["north"], layout["east"], layout["up"])
        offset = unreal.Vector(*(-100 * value for value in origin))
        for tile in layout["tiles"]:
            name = tile["model"]
            path = source / name
            parent = BASE + "/Geography/" + path.stem.replace("-", "_")
            meshes = import_assets(path, parent, unreal.StaticMesh)
            bounds = gltf_bounds(path)
            require_bounds(mesh_bounds(meshes), projected_bounds(bounds, imported, (0, 0, 0)), name)
            placed = []
            for mesh in meshes:
                actor = actors.spawn_actor_from_class(unreal.StaticMeshActor, offset, unreal.Rotator(yaw=yaw))
                actor.set_actor_scale3d(unreal.Vector(*scale))
                actor.static_mesh_component.set_static_mesh(mesh)
                if tile.get("visualOnly"):
                    actor.static_mesh_component.set_collision_profile_name("NoCollision")
                elif regional is not None:
                    actor.static_mesh_component.set_collision_profile_name("BlockAll")
                actor.set_actor_label(mesh.get_name())
                actor.set_folder_path("Pinned geography/" + path.stem)
                placed.append(actor.get_actor_bounds(False))
            actual = (tuple(min(vec(point - half)[i] for point, half in placed) for i in range(3)),
                      tuple(max(vec(point + half)[i] for point, half in placed) for i in range(3)))
            require_bounds(actual, projected_bounds(bounds, TARGET, origin), name)
        assets.delete_directory(calibration)
    elif "rescue" not in layout:
        sand = material("Shore", (.23, .19, .11))
        for north in (-19, 19):
            bank = actors.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(north * 100, 0, -120))
            bank.set_actor_label("Shore bank")
            bank.set_actor_scale3d(unreal.Vector(5, 64, 2.8))
            bank.static_mesh_component.set_static_mesh(cube)
            bank.static_mesh_component.set_material(0, sand)
    if not level.save_map(world, MAP):
        raise RuntimeError("Unreal could not save the assembled environment map.")
    if fitting_hash or "flight" in layout or "rescue" in layout:
        if not level.new_blank_map(False):
            raise RuntimeError("Unreal could not leave the generated environment before verifying it.")
        reopen()
    finish()


if __name__ == "__main__":
    import unreal
    assemble(unreal)
