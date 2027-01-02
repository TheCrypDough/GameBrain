# Open a Film stage performance in Blender

The kit contains the saved performance, its GLB models, and any approved mix or background. Look in Scenery for objects named Cue_01, Cue_02 and so on. A set movement timed in Film stage has editable keys on the moving part, starting on the same numbered frame. A movement triggered only by a player stays still in a linear film. Keep the contents together. Run the builder only from a kit you trust. It runs locally in a new Blender process. It refuses to replace an existing Performance.blend.

If you traced a foreground on a still, the **Foreground** compositor group overlays the packed cutout at the original output framing. Check that layer if you change resolution or reframe the source. Adjust the outlines in Film stage and build a new kit to replace it.

Extract the ZIP. Open a terminal in the extracted folder and run this command with Blender 4.4 or 5.3.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python private-scene.py --python performance.py
```

On Windows, use PowerShell and replace `blender` with `& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"` if needed. On a Studio host with Blender connected you can download the built scene directly.

## Direct another take

Open **Performance.blend**. Press Space to play. Switch to camera view with Numpad 0. The first Blender frame corresponds to Studio frame zero. The Timeline markers switch cameras at the start of each shot. Look through a camera to adjust its lens or edit its motion in the Graph Editor.

For a snowy location, select **Snowfall**. Adjust **Flake size**, **Amount** and **Wind** in Modifiers. Move a camera or scrub across a cut and render a frame to check the effect. The field follows the active camera and retains the location’s original bearing. The returned camera file contains camera settings only.

Move an actor’s **mark** to change where they perform. The **entrance** controls travel. The NLA Editor keeps the motion clips and keys the selected strip’s action time to match the cuts, loops and held poses. Studio faces also use mouth keys when a line was recorded. Imported characters use their chosen GLB animation.

The Video Sequencer holds the packed mixed audio when present. Use **Render Image** to see the lighting, material and background. Use the saved Studio movie to compare. The scene preserves framing and timing, with a Blender interpretation of the look and water. Studio filters, rain and gameplay are separate.

**performance.json** lists the audience-facing stage settings, zero-based frames and assets. The source kit contains no editable book, private revision labels, crew chat or individual raw recordings. The models include their geometry, embedded textures and animations. Confirm rights before sharing.

## Bring camera changes back from Blender

1. Open the .blend from **Edit in Blender**. Move a camera or animate its lens or focus. Keep the 24 fps timeline, picture dimensions and camera markers. Use perspective cameras with no lens shift. Save your work.
2. In Blender’s **Scripting** workspace, choose **Return cameras to GameBrain.py** in the Text Editor and press **Run Script**. Only run it in a file you trust. The text never runs automatically. It writes `Cameras.json` beside your .blend or uses a numbered name to keep earlier files.
3. Open the **same saved scene** in Studio. In **Edit in Blender** choose that JSON. The browser checks the source and shot lengths before previewing the cameras. Play or scrub. **Compare saved** switches to the original at this frame. Choose **Clear selection**, jump to a shot and try just that camera, or keep several together.
4. Use the selected cameras, then **Save as new**. Each camera follows its shot when you cut, move, duplicate or retime it. **Use Studio camera** restores the shot’s preset camera. The new scene can become a movie or a playable encounter. Earlier versions, review notes and published builds stay on their original scenes.

The return contains a scene match code, timing and numbers for each frame. Focus uses the Studio blur levels and key backgrounds remain sharp. Keep outdoor cameras at least 12 cm above the stage. Changes to actors, cuts, light and sound remain in Blender. A Studio performance exported before camera return became available needs a fresh export from its saved scene.
