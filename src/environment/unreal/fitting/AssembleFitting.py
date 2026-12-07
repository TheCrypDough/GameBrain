"""Assemble an editable Unreal scene from a saved GameBrain garment fitting."""

import json
from pathlib import Path
from runpy import run_path


MAP = "/Game/GameBrain/LiveGarment"
ACTOR = "/Script/GameBrainFitting.GameBrainFittingStage"


def assemble(unreal):
    project = Path(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()))
    inputs = project / "Build" / "GameBrain" / "Input"
    scratch = project / "Saved" / "GameBrain"
    scratch.mkdir(parents=True, exist_ok=True)
    level = unreal.EditorLoadingAndSavingUtils
    actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    assets = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
    tools = unreal.AssetToolsHelpers.get_asset_tools()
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

    world = level.new_blank_map(False)
    if not world:
        raise RuntimeError("Unreal could not create the editable fitting map.")
    assets.make_directory("/Game/GameBrain")
    helper = run_path(str(Path(__file__).with_name("PrepareGameBrainFitting.py")))
    probe = helper["import_single_mesh"](unreal, tools, inputs / "AxisProbe.glb", "/Game/GameBrain/FittingCalibration")
    stage = actors.spawn_actor_from_class(stage_class, unreal.Vector())
    if not stage:
        raise RuntimeError("Unreal could not create the fitting actor.")
    helper["prepare_fitting"](unreal, stage, probe, inputs, scratch, "/Game/GameBrain/GarmentAssets")
    stage.set_actor_label("Live Garment Fitting")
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
