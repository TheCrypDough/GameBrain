"""Clear factory folder history before saving a Studio-generated Blender file."""

import bpy
from bpy.app.handlers import persistent


@persistent
def private_scene(_path):
    # The default Shading workspace starts in the host's Documents folder.
    # Assigning just '//' leaves the old suffix in the serialized byte array.
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == "FILE_BROWSER" and space.params:
                    old = bytes(space.params.directory)
                    if old:
                        space.params.directory = b"/" * len(old)
                    space.params.directory = b"//"
    for scene in bpy.data.scenes:
        scene.render.use_stamp_filename = False
    print("GameBrain prepared scene for save")


bpy.app.handlers.save_pre.append(private_scene)
