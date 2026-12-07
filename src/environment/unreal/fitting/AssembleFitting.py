"""Assemble an editable Unreal scene from a saved GameBrain garment fitting."""

import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory


MAP = "/Game/GameBrain/LiveGarment"
ACTOR = "/Script/GameBrainFitting.GameBrainFittingStage"


def prepare_render_source(original, document, appended, destination):
    source = original.read_bytes()
    magic, version, total, json_size, json_kind = struct.unpack_from("<4sIII4s", source)
    if magic != b"glTF" or version != 2 or total != len(source) or json_kind != b"JSON":
        raise ValueError("The original garment GLB is incomplete.")
    at = 20 + json_size
    length, kind = struct.unpack_from("<I4s", source, at)
    if kind != b"BIN\0" or at + 8 + length != len(source):
        raise ValueError("The original garment textures and geometry must be embedded.")
    override = appended.read_bytes()
    metadata = json.loads(document.read_text(encoding="utf-8"))
    if metadata["buffers"][0]["byteLength"] != length + len(override):
        raise ValueError("The prepared Unreal render geometry is incomplete.")
    text = json.dumps(metadata, separators=(",", ":")).encode("utf-8")
    text += b" " * (-len(text) % 4)
    size = 28 + len(text) + length + len(override)
    with destination.open("wb") as output:
        output.write(struct.pack("<4sIII4s", b"glTF", 2, size, len(text), b"JSON"))
        output.write(text)
        output.write(struct.pack("<I4s", length + len(override), b"BIN\0"))
        output.write(source[at + 8:])
        output.write(override)


def assemble(unreal):
    project = Path(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()))
    inputs = project / "Build" / "GameBrain" / "Input"
    scratch = project / "Saved" / "GameBrain"
    scratch.mkdir(parents=True, exist_ok=True)
    level = unreal.EditorLoadingAndSavingUtils
    actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    assets = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    mesh_editor = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem)
    stage_class = unreal.load_class(None, ACTOR)
    if not stage_class:
        raise RuntimeError("Build GameBrainFittingEditor before assembling the fitting.")

    def reopen():
        if not level.load_map(MAP) or not any(actor.get_class() == stage_class and actor.has_prepared_garment()
                                              for actor in actors.get_all_level_actors()):
            raise RuntimeError("The saved fitting map does not contain a prepared garment.")

    def finish():
        pending = scratch / "FittingAssembly.tmp"
        pending.write_text(json.dumps({"schema": 1, "map": MAP}), encoding="utf-8")
        pending.replace(scratch / "FittingAssembly.json")
        unreal.log("GameBrain Unreal fitting map ready.")

    if (project / "Content" / "GameBrain" / "LiveGarment.umap").is_file():
        reopen()
        finish()
        return

    def import_mesh(path, output):
        task = unreal.AssetImportTask()
        for key, value in (("filename", str(path)), ("destination_path", output), ("automated", True),
                           ("async_", False), ("replace_existing", True), ("save", True)):
            task.set_editor_property(key, value)
        tools.import_asset_tasks([task])
        meshes = [obj for obj in task.get_objects() if isinstance(obj, unreal.StaticMesh)]
        if len(meshes) != 1:
            raise RuntimeError(f"Unreal did not import one static mesh from {path.name}.")
        return meshes[0]

    world = level.new_blank_map(False)
    if not world:
        raise RuntimeError("Unreal could not create the editable fitting map.")
    assets.make_directory("/Game/GameBrain")
    with TemporaryDirectory(prefix="fitting-import-", dir=scratch) as directory:
        surface_path = Path(directory) / "GarmentSurface.glb"
        prepare_render_source(inputs / "Garment.glb", inputs / "GarmentSurface.json",
                              inputs / "GarmentSurface.bin", surface_path)
        surface = import_mesh(surface_path, "/Game/GameBrain/GarmentAssets")
        mesh_editor.set_allow_cpu_access(surface, True)
        nanite = mesh_editor.get_nanite_settings(surface)
        nanite.set_editor_property("enabled", False)
        mesh_editor.set_nanite_settings(surface, nanite, True)
    probe = import_mesh(inputs / "AxisProbe.glb", "/Game/GameBrain/FittingCalibration")
    stage = actors.spawn_actor_from_class(stage_class, unreal.Vector())
    if not stage or not stage.prepare_garment(surface, probe):
        raise RuntimeError("Unreal's imported surface did not match the saved garment and axis probe.")
    stage.set_actor_label("Live Garment Fitting")
    receipt = json.loads((inputs / "FittingReceipt.json").read_text(encoding="utf-8"))
    stage.set_editor_property("source_credit", "\n".join(
        f"{credit['role']} | {credit['title']} | {credit['credit']} | {credit['rights']}" for credit in receipt["credits"]))
    for angle, intensity in ((-35, 3.0), (155, 1.4)):
        light = actors.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(), unreal.Rotator(pitch=-38, yaw=angle))
        light.get_component_by_class(unreal.DirectionalLightComponent).set_editor_property("intensity", intensity)
    sky = actors.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 300))
    sky.get_component_by_class(unreal.SkyLightComponent).set_editor_property("real_time_capture", True)
    if not level.save_map(world, MAP):
        raise RuntimeError("Unreal could not save the editable fitting map.")
    # Leave the generated world so reopening checks the serialized garment bindings.
    if not level.new_blank_map(False):
        raise RuntimeError("Unreal could not leave the generated fitting map before verifying it.")
    reopen()
    finish()


if __name__ == "__main__":
    import unreal
    assemble(unreal)
