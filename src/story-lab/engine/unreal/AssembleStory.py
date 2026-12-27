"""Build or reopen the playable scene in this extracted Unreal project."""

import json
import math
from pathlib import Path
from runpy import run_path


MAP = "/Game/GameBrain/PlayableScene"
BASE = "/Game/GameBrain"
parts = run_path(str(Path(__file__).with_name("StoryImport.py")))
axes = parts["axes"]


def material(unreal, assets, tools, name, color, rough):
    path = BASE + "/Surfaces"
    if assets.does_asset_exist(path + "/" + name):
        return assets.load_asset(path + "/" + name)
    result = tools.create_asset(name, path, unreal.Material, unreal.MaterialFactoryNew())
    if not result:
        raise RuntimeError(f"Could not create {name}.")
    edit = unreal.MaterialEditingLibrary
    tint = edit.create_material_expression(result, unreal.MaterialExpressionConstant3Vector, -350, 0)
    tint.set_editor_property("constant", unreal.LinearColor(*color, 1))
    finish = edit.create_material_expression(result, unreal.MaterialExpressionConstant, -350, 120)
    finish.set_editor_property("r", rough)
    if not (edit.connect_material_property(tint, "", unreal.MaterialProperty.MP_BASE_COLOR)
            and edit.connect_material_property(finish, "", unreal.MaterialProperty.MP_ROUGHNESS)):
        raise RuntimeError(f"Could not connect {name}.")
    edit.recompile_material(result)
    if not assets.save_loaded_asset(result):
        raise RuntimeError(f"Could not save {name}.")
    return result


def lighting(unreal, actors):
    actors.spawn_actor_from_class(unreal.SkyAtmosphere, unreal.Vector())
    sky = actors.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 320))
    ambient = sky.get_component_by_class(unreal.SkyLightComponent)
    ambient.set_mobility(unreal.ComponentMobility.MOVABLE)
    ambient.set_editor_property("real_time_capture", True)
    key = actors.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 500))
    sun = key.get_component_by_class(unreal.DirectionalLightComponent)
    sun.set_mobility(unreal.ComponentMobility.MOVABLE)
    sun.set_atmosphere_sun_light(True)
    return key


def sunlight(unreal, light):
    north, east, up = parts["world"](light["sun"])
    pitch = -math.degrees(math.atan2(up, math.hypot(north, east)))
    yaw = math.degrees(math.atan2(-east, -north))
    tint = [.55 + .45 * int(light["sky"][i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return unreal.Rotator(pitch=pitch, yaw=yaw), unreal.LinearColor(*tint, 1), float(light["intensity"])


def waterfront(unreal, actors, assets, tools, index):
    pieces = []
    cube = unreal.load_asset("/Engine/BasicShapes/Cube.Cube")
    if not cube:
        raise RuntimeError("The engine cube asset is missing.")
    for label, location, scale, color, rough in (
        ("Harbor", (105000, 0, -367), (2100, 2100, 1), (.022, .147, .204), .24),
        ("SeaWall", (1400, 0, -210), (1, 180, 4.2), (.19, .2, .19), .82),
    ):
        piece = actors.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(*location))
        piece.set_actor_label(label)
        piece.set_folder_path(f"Room {index}/Water")
        pieces.append(piece)
        piece.set_actor_scale3d(unreal.Vector(*scale))
        component = piece.static_mesh_component
        component.set_static_mesh(cube)
        component.set_material(0, material(unreal, assets, tools, label, color, rough))
        component.set_collision_profile_name("NoCollision")
    return pieces


def story_rooms(content, source):
    # Only fixed, numbered assets. Routes never select filenames or code.
    data = content / "GameBrainData"
    links = json.loads((data / "routes.json").read_text(encoding="utf-8"))
    count = links["rooms"]
    if links.get("format") != "gamebrain.unreal.paths.v1" or type(count) is not int or count not in (1, 2, 3):
        raise RuntimeError("Check the number of rooms in routes.json.")
    targets = [links["left"], links["right"]]
    if any(type(i) is not int or (i != -1 and not 0 < i < count) for i in targets):
        raise RuntimeError("Check the destinations in routes.json.")
    if set(targets) - {-1} != set(range(1, count)):
        raise RuntimeError("A room is unreachable.")
    rooms = []
    for index in range(count):
        suffix = str(index) if index else ""
        layout = json.loads((source / f"layout{suffix}.json").read_text(encoding="utf-8"))
        story = json.loads((data / f"story{suffix}.json").read_text(encoding="utf-8"))
        rooms.append((suffix, layout, story))
    return rooms


def assemble(unreal):
    project = Path(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()))
    content = project / "Content"
    source = project / "Build" / "GameBrain" / "Input"
    scratch = project / "Saved" / "GameBrain"
    level = unreal.EditorLoadingAndSavingUtils
    if level.get_dirty_map_packages():
        raise RuntimeError("Save your current map before running AssembleStory.py.")
    actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    stage_class = unreal.load_class(None, "/Script/GameBrainStory.GameBrainStoryStage")
    if not stage_class:
        raise RuntimeError("Build GameBrainStoryEditor before assembling this scene.")
    scratch.mkdir(parents=True, exist_ok=True)

    def reopen():
        if not level.load_map(MAP):
            raise RuntimeError("The playable map could not be reopened.")
        saved = [item for item in actors.get_all_level_actors() if item.get_class() == stage_class]
        if len(saved) != 1 or not saved[0].preview_opening():
            raise RuntimeError("Check the story data and the saved GameBrain stage.")
        receipt = scratch / "StoryAssembly.json"
        pending = receipt.with_suffix(".tmp")
        pending.write_text(json.dumps({"schema": 1, "map": MAP}), encoding="utf-8")
        pending.replace(receipt)
        unreal.log("GameBrain playable scene ready.")

    if (content / "GameBrain" / "PlayableScene.umap").is_file():
        reopen()
        return

    assets = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    rooms = story_rooms(content, source)
    world = level.new_blank_map(False)
    if not world:
        raise RuntimeError("Unreal could not start the playable scene.")

    def mesh(name, folder):
        loaded = axes["import_assets"](unreal, tools, source / name, BASE + "/" + folder, unreal.StaticMesh)
        if len(loaded) != 1:
            raise RuntimeError(f"Expected one complete mesh in {name}.")
        return loaded[0]

    probe = mesh("AxisProbe.glb", "Calibration")
    basis = axes["basis_from_probe"](*axes["mesh_bounds"]([probe]))
    yaw, scale = axes["actor_basis"](basis)
    stage = actors.spawn_actor_from_class(stage_class, unreal.Vector())
    stage.set_actor_label("GameBrain playable scene")
    sun = lighting(unreal, actors)
    for index, (suffix, layout, story) in enumerate(rooms):
        members = []
        for filename, group in ((f"layout{suffix}.glb", "Set"), (f"collision{suffix}.glb", "Proxies")):
            members.extend(parts["place"](unreal, tools, actors, source / filename, scratch / filename,
                                         f"{BASE}/Room{index}/{group}", basis, group == "Proxies", index))
        if story["coast"]:
            members.extend(waterfront(unreal, actors, assets, tools, index))
        if not stage.add_story_room(index, members, *sunlight(unreal, layout["light"])):
            raise RuntimeError(f"Could not bind room {index}.")
    ferry = school = cylinder = brass = None
    if any("boats" in story["control"] for _, _, story in rooms):
        def vessel(name):
            model = mesh(name + ".glb", "Boats/" + name)
            extent = axes["gltf_bounds"](source / (name + ".glb"))
            axes["require_bounds"](axes["mesh_bounds"]([model]), axes["projected_bounds"](extent, basis, (0, 0, 0)), name)
            return model
        ferry, school = vessel("ferry"), vessel("school")
        cylinder = unreal.load_asset("/Engine/BasicShapes/Cylinder.Cylinder")
        brass = material(unreal, assets, tools, "Brass", (.74, .42, .12), .34)
    start = rooms[0][2]["control"]["camera"]["eye"]
    actors.spawn_actor_from_class(unreal.PlayerStart, unreal.Vector(*parts["world"](start)))
    if not stage.prepare_stage(ferry, school, cylinder, brass, yaw, unreal.Vector(*scale), sun):
        raise RuntimeError("Could not open the story or bind the moving vessels.")
    if not level.save_map(world, MAP) or not level.new_blank_map(False):
        raise RuntimeError("Could not save and verify the playable map.")
    reopen()


if __name__ == "__main__":
    import unreal
    assemble(unreal)
