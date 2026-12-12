# GameBrain Unity environment

Open the extracted project in Unity 6.6 `6000.6.12f1` with the Built-in Render Pipeline. Unity Package Manager installs the pinned glTFast importer and Test Framework on first open. Choose **GameBrain → Assemble or Open Environment** to create an editable scene from the pinned terrain, city and foliage. Running that menu again opens the existing scene and keeps your edits.

If the project includes a flight course, press Play and choose **Start flight**. Steer with WASD, the arrows or the pad. The timer starts when you move. Reach the gold beacons in order before time runs out. Press **P** to pause, **R** to retry or **T** to switch between racing and exploring. Choosing **Use alternate** on the menu starts a fresh run in the second weather take when one is included. Each take has its own session best. Explore to open the credits.

When exploring, steer with WASD, use **F** to fly over the terrain, or use the on-screen controls. **R** restarts the weather. The authored timeline supplies waves, wind, precipitation, cloud settings and timed lightning. The GPU foliage uses the same field while allowing individual plants to be edited in the scene.

If the saved environment uses a fitted operator, the garment and sampled body move with the buoy. Wind at the buoy, boat motion and rain drive live cloth against the body and deck. Press **C** or use **Inspect garment** for a close view. The source fitting, garment GLB, motion and credits are included alongside the converted Unity fitting data. The **FittedMeshes** folder holds readable mesh assets created during assembly.

Multi-tile projects include a distant terrain overview. The scene pairs its visual meshes with the detailed terrain so the original terrain and collision take over as the camera approaches. The overview uses the original terrain samples along every shared edge.

When **Extend water across connected terrain** is enabled, assembly checks the pinned depth field. The water mesh follows the camera or buoy while the shader samples the fixed shoreline. Steer across an open tile edge, try a dry bank and press **F** twice to return to the buoy. A missing terrain hit or a building stops travel. Use the Built-in Render Pipeline and a device that supports single-channel floating-point textures. Verify import, collision and playback in the target Editor before shipping.

For GameBrain desktop work, extract this ZIP into a project workspace and select that workspace for the existing Unity **Test then build** workflow. The supplied Edit Mode suite checks the timeline, mesh importer and shader assets. For flight projects it also checks the imported course, idle clock and checkpoint scoring. Test steering and focus changes in Play Mode before shipping. The desktop build recipe assembles the scene when needed and respects an existing edited scene. The worker builds on its approved source copy and returns a private player candidate for review.

The JSON receipt at the project root records the original Library timeline and kit, portable input hashes, converted scene data hash, editor version and glTF importer version. Source attribution is available from **Credits** in the player and from the included environment records.
