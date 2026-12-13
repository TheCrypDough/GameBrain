# GameBrain Unreal environment

This source project includes the exact pinned geographic models, weather timeline and optional coastal wave field and woodland. Its receipt records the selected version and input fingerprints. Terrain tiles and district meshes become editable static mesh actors. Plant placements are native mesh instances. Starter meshes and materials are provided for shoreline vegetation.

Open `GameBrainEnvironment.uproject` with the version recorded in `gamebrain-unreal.json`. Build the **GameBrainEnvironmentEditor** target when prompted. In Unreal's Output Log command field, enter:

```text
py AssemblePinnedGameBrainEnvironment.py
```

The script opens or creates **GameBrain/PinnedEnvironment**. Play the level. If a flight course is included, press **Enter** and steer with WASD, the arrows or the pad. The clock starts when you move. Reach the gold beacons in order before time runs out. Press **P** to pause, **R** to retry or **T** to switch between racing and exploring. If a second take is included, choose **Weather** from the menu to start fresh under different conditions. Each take has a separate session best.

For a rescue, choose **Start rescue**. Use WASD, arrows or the on-screen controls. Hold **S** to brake and reverse. Follow the bearing and distance to the flagged raft. Stay within the pickup radius below the indicated speed until the transfer completes. Speed is relative to the water for drifting crews and over ground for moored crews. **V** switches between chase and bow views. **P** pauses or resumes. **R** resets the run. Changing weather in the pause menu starts a new run.

Test both views, pause on focus loss, a fast pass, a full rescue and a restart. On mapped water, try reversing off a shoal. City collisions use the saved building mask within 180 metres east, west, north and south of the start. If you move buildings or reshape terrain, regenerate the chart and collision data in GameBrain. The chart is in `Content/GameBrainData/scene.json`. Run **GameBrain.Environment.SeaRescue** in Editor automation to check pickup timing and reset.

Before packaging, check that switching apps or clicking another editor panel during a race pauses it. Return to the viewport and confirm the timer and beacon count hold until you choose **Resume**. Then retry, change weather if available, finish the course and switch back to exploration.

When exploring, steer the water camera with **WASD**. Press **F** to switch to flyover, use **E/Q** to climb or descend, and use the arrow keys to look. **R** restarts the timeline. Saved edits to the level are preserved when you run assembly again.

If the environment includes a fitted operator, **WASD** steers the buoy from a trailing view, **Left/Right** turn, and **C** toggles a close inspection view. The garment follows the sampled body and contacts the deck as the buoy moves through local wind and rain. The archive carries the exact authored garment, motion and credits alongside the Unreal binding inputs. Assembly checks the saved operator after reopening the map.

For a desktop package, point the Studio project scope at this extracted folder and allow Build for the Unreal desktop build worker. The approved build compiles the Editor target, assembles or reopens the map in the staged copy, then cooks and packages the player. The original workspace stays available for editing. `GameBrain.Environment` is the included Editor automation suite.

The native visuals use a sampled procedural water surface, local wind over foliage, travelling rain, height fog, and distance-delayed thunder when enabled. The world ships as a bounded area with static terrain and district meshes. `Content/GameBrainData` retains credits and the authored weather and geographic records.

For **Extend water across connected terrain**, assembly verifies the regional depth field and builds a linear shoreline mask from it. The generated TGA in `Saved/GameBrain` is the texture import source. The procedural mesh follows the observer while depth and wave phase stay in launch coordinates. Water travel needs a hit on submerged terrain. Keep visibility collision enabled for the terrain and buildings. Test an open crossing, a dry shore and the return from flyover in the target Editor before shipping.
