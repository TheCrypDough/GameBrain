import json
from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from packed_source import open_packed_source
from retarget_motion import bake_soma_motion


def export_model():
    request = Path(sys.argv[sys.argv.index("--") + 1])
    spec = json.loads(request.read_text(encoding="utf-8"))
    work = request.parent
    open_packed_source(work / "source.blend")

    scene = bpy.data.scenes.get(spec["scene"]) if spec["scene"] else bpy.context.scene
    if scene is None:
        raise RuntimeError("The requested scene is unavailable in the pinned Blender file.")
    collection = next((item for item in scene.collection.children_recursive if item.name == spec["collection"]), None)
    if collection is None:
        raise RuntimeError("Choose an existing named collection in the requested Blender scene.")
    bpy.context.window.scene = scene

    selected = {obj for obj in collection.all_objects if obj.type in {"MESH", "EMPTY", "ARMATURE"}}
    meshes = [obj for obj in selected if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError("This collection contains no mesh objects to export.")
    for obj in selected:
        if obj.name not in bpy.context.view_layer.objects or not obj.visible_get() or obj.hide_select:
            raise RuntimeError("Make the collection objects visible and selectable in the saved Blender view layer.")
        rigs = [modifier.object for modifier in obj.modifiers if modifier.type == "ARMATURE" and modifier.object]
        if (obj.parent and obj.parent not in selected) or any(rig not in selected for rig in rigs):
            raise RuntimeError("Include the selected objects' parents and armatures in the same collection.")
    motion = spec.get("motion")
    bake = bake_soma_motion(scene, selected, motion, work / "motion.blend") if motion else None
    bpy.ops.object.select_all(action="DESELECT")
    for obj in selected:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = min(meshes, key=lambda obj: obj.name)

    animation_options = {}
    if bake:
        # Blender's glTF exporter divides frames by fps * fps_base rather than fps / fps_base.
        # This scene is an unsaved export copy. Feed the exporter the original BVH sample rate.
        scene.render.fps_base = 1 / (scene.render.fps * motion["source"]["frameTime"])
        animation_options = {"export_animation_mode": "ACTIVE_ACTIONS", "export_force_sampling": True,
                             "export_nla_strips_merged_animation_name": bake["name"], "export_frame_range": True,
                             "export_anim_slide_to_zero": True}
    outcome = bpy.ops.export_scene.gltf(filepath=str(work / "model.glb"), export_format="GLB", use_selection=True, use_active_scene=True,
        export_cameras=False, export_lights=False, export_animations=spec["animations"], **animation_options)
    if "FINISHED" not in outcome:
        raise RuntimeError("Blender did not finish exporting the model collection.")
    (work / "model.json").write_text(json.dumps({
        "scene": scene.name, "collection": collection.name, "version": bpy.app.version_string,
        **({"motion": bake} if bake else {})
    }), encoding="utf-8")


export_model()
