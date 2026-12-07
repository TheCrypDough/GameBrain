"""Prepare shared garment surfaces for Unreal fitting actors."""

import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory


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


def prepare_fitting(unreal, stage, probe, inputs, scratch, destination):
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    mesh_editor = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem)
    scratch.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="fitting-import-", dir=scratch) as directory:
        surface_path = Path(directory) / "GarmentSurface.glb"
        prepare_render_source(inputs / "Garment.glb", inputs / "GarmentSurface.json", inputs / "GarmentSurface.bin", surface_path)
        surface = import_single_mesh(unreal, tools, surface_path, destination)
        mesh_editor.set_allow_cpu_access(surface, True)
        nanite = mesh_editor.get_nanite_settings(surface)
        nanite.set_editor_property("enabled", False)
        mesh_editor.set_nanite_settings(surface, nanite, True)
    if not stage.prepare_garment(surface, probe):
        raise RuntimeError("Unreal's imported surface did not match the saved garment and axis probe.")
    receipt = json.loads((inputs / "FittingReceipt.json").read_text(encoding="utf-8"))
    stage.set_editor_property("source_credit", "\n".join(
        f"{credit['role']} | {credit['title']} | {credit['credit']} | {credit['rights']}" for credit in receipt["credits"]))


def import_single_mesh(unreal, tools, path, destination):
    task = unreal.AssetImportTask()
    for key, value in (("filename", str(path)), ("destination_path", destination), ("automated", True),
                       ("async_", False), ("replace_existing", True), ("save", True)):
        task.set_editor_property(key, value)
    tools.import_asset_tasks([task])
    meshes = [obj for obj in task.get_objects() if isinstance(obj, unreal.StaticMesh)]
    if len(meshes) != 1:
        raise RuntimeError(f"Unreal did not import one static mesh from {path.name}.")
    return meshes[0]
