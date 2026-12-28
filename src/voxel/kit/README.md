# Island trail

Open **index.html** in a browser to play offline. Use **Walk to gate** to see a route. Take over and move with WASD, the arrow keys or touch. Import **level.json** into a voxel island in GameBrain to edit the layout. **island.vox** contains the solid grid, including the water blocks.

## Godot project

Import **godot/project.godot** into Godot 4 and run the main scene. This editable project uses local GDScript, its saved terrain and a fixed collision grid. It needs no plugin, network or project login.

Follow the west, north and east lights in order, then pass through the gate. The readout gives compass distances to the next light. The map always faces north.

- Move with the arrows, WASD, controller D-pad or on-screen buttons.
- Choose **Jump** or Space or the bottom controller button before a direction to leap two columns.
- Press **M** for the overhead map, **Q** or **E** to turn the camera.
- Press **V** to replay the saved route from camp. Press again or steer to take over.
- Press **B** to return to your last light, **R** to restart.

**Scenery.glb** is the editable mesh. **course.json** has the exact block IDs, rules, stations and verified action sequence used by this version. Keep it in the project and include JSON files in any Godot export preset. Mesh-only edits in Godot do not change the grid. To regenerate both, edit the island in Level Studio and export again.

The desktop project and web player share collision and objectives. Their camera, rendering and navigation aids differ. Godot holds the mesh in memory and uses the crew’s visibility range and show budget while following the explorer. The web game rebuilds nearby chunks. This package contains source for a finite island. Shipping to a device still requires an export preset and the usual platform tools.
