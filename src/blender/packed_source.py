from pathlib import Path

import bpy


def is_bundled_asset(path, datafiles):
    if datafiles is None:
        return False
    source = Path(path)
    if source.resolve().is_relative_to(datafiles):
        return True
    # Blender records weak brush references relative to the original .blend path.
    return (
        source.parts[-3:-1] == ("assets", "brushes")
        and source.name.startswith("essentials_brushes-")
        and (datafiles / "assets" / "brushes" / source.name).is_file()
    )


def open_packed_source(path):
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    # Shot rendering and model export both use the picture only. Blender
    # lists the sequencer's copy of every audio path even when the sound
    # itself is packed. Drop just those packed strips from this in-memory
    # render copy, then check all remaining paths normally. Never save it.
    if not bpy.data.libraries:
        for scene in bpy.data.scenes:
            editor = scene.sequence_editor
            if editor:
                strips = editor.strips if hasattr(editor, "strips") else editor.sequences
                for strip in list(strips):
                    if strip.type == "SOUND" and strip.sound and strip.sound.packed_file:
                        strips.remove(strip)
    bundled = bpy.utils.system_resource("DATAFILES")
    trusted = Path(bundled).resolve() if bundled else None
    external = [
        value for value in bpy.utils.blend_paths(absolute=True, packed=False, local=False)
        if value and not is_bundled_asset(value, trusted)
    ]
    if external or bpy.data.libraries:
        raise RuntimeError("Pack the external assets and make linked libraries local before importing this .blend.")
