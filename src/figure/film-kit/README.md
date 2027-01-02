# Make this film your own in Godot

Extract the ZIP first. In Godot 4, import **godot/project.godot**, wait for the models to finish importing, then press **F5**. The playable film runs locally. The files include every choice, its results and the media enabled in this particular build. Check permission for every asset before sharing the project.

## Try both ways in

If the creator included story captions, compare the clue in the opening with the reminder after **Take control now**. Each choice has its own immediate reply and later payoff. The audience track is in the scene’s optional `cues` in `film.json`. Both endings can be read there.

Moving set details use the Cue nodes inside Location. Performance.gd samples them from the scene data on handoff, choice and replay. An object close-up uses the same target as the Studio. Geometry and floor collisions stay separate.

Watch the opening or press **Take control now**. Use WASD or the arrows, or tap an action to walk there. Confirm at the coloured ring. **1** and **2** walk to the two marks, **Enter** confirms, **T** approaches the other actor when a conversation is available. To open a locked path, make a promise, leave and return. Use **Esc** to pause, **M** for sound, **R** to replay.

Try a different route with **Previous choice**. The earlier decision is open again. The path you just left no longer supplies memories. Replay scene keeps earlier decisions. From the start clears the entire run.

## Edit the world

* Open **Stage01.tscn** in the 3D editor. Its children include the camera, key and rim lights, actors, and any scenery or prop. Add your own objects to the root. Later scenes use Stage02, Stage03 and so on.
* Edit the audience's lines in **film.json**. The `settings` for each scene hold the question, both replies and any conversation. If you change a spoken line, replace the matching `files` WAV and its `speaking` samples too, or remove both entries. The player never generates speech.
* **Journey.gd** controls how to reach the marks, leave, return and commit each action. **Performance.gd** controls the camera, animated models, backgrounds and speech shapes. **Controls.gd** changes what the player sees and can do. **Film.gd** brings them together.
* The pose and camera tracks control the actors and camera at runtime. Move the marks in `film.json` or change the director in **Performance.gd** to override those tracks. To compare with the browser picture, download the same revision's offline HTML in Studio.

## Bring the data to another engine

`film.json` is the gamebrain.playable-film.v1 exchange. File paths are relative to the project. The glTF models use metres, +Y up and local +Z forward for actors. Each `camera` row is position XYZ, quaternion XYZW, vertical field of view in degrees, focus distance and softness. Each actor's `samples` row gives clip time in seconds and local forward displacement in metres. `shots` count frames from zero and exclude the end frame. `at` is the last frame before the player moves. A first shot of -1 ends on the gesture.

Each pair in `targets` holds the left and right destinations. Scene zero starts the film. A destination of -1 ends that route. `compiled` contains any later line changes tied to an earlier side or visit. Saved speech uses 48 kHz mono WAV, with pairs of mouth opening and width percentages at the film frame rate.

## Picture differences

For a framed still, the optional `front` outlines in `film.json` become textured polygons. They scale with the background and move behind the performance during player control. They return for a closing shot.

Godot renders its own materials, light, sky and depth. The stage preserves shot timing, marks and lens tracks. Outdoor scenes use the same seeded weather and wave sampler with native shaders. Snow uses the original wind, location, bearing and time of each frame. The landscape, lighting, foliage, water and precipitation can look different. Browser grading and lens blur stay in the HTML. Imported avatars play the clip chosen in Studio. Only Studio performers have the six movement clips and speaking mouth rig. Test exported games on the target device before releasing them.
