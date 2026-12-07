# GameBrain Unreal environment

This source project includes the exact pinned geographic models, weather timeline and optional coastal wave field and woodland. Its receipt records the selected version and input fingerprints. Terrain tiles and district meshes become editable static mesh actors. Plant placements are native mesh instances. Starter meshes and materials are provided for shoreline vegetation.

Open `GameBrainEnvironment.uproject` with the version recorded in `gamebrain-unreal.json`. Build the **GameBrainEnvironmentEditor** target when prompted. In Unreal's Output Log command field, enter:

```text
py AssemblePinnedGameBrainEnvironment.py
```

The script opens or creates **GameBrain/PinnedEnvironment**. Play the level to steer the water camera with **WASD**. Press **F** to switch to flyover, use **E/Q** to climb or descend, and use the arrow keys to look. **R** restarts the timeline. Saved edits to the level are preserved when you run assembly again.

For a desktop package, point the Studio project scope at this extracted folder and allow Build for the Unreal desktop build worker. The approved build compiles the Editor target, assembles or reopens the map in the staged copy, then cooks and packages the player. The original workspace stays available for editing. `GameBrain.Environment` is the included Editor automation suite.

The native visuals use a sampled procedural water surface, local wind over foliage, travelling rain, height fog, and distance-delayed thunder when enabled. The world ships as a bounded area with static terrain and district meshes. `Content/GameBrainData` retains credits and the authored weather and geographic records.
