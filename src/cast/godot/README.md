# Rehearse a performance in Godot 4.8

Extract the entire ZIP to a new folder. Import `project.godot` in the project manager. Press **F5**. You can also run `godot --path .` here without an editor import.

1. The actor starts paused. **Mark** always returns to the selected moment. Choose another moment in the list or drag the timeline. **−1** and **+1** step through neighboring frames.
2. Try **Close-up**. Gold ticks below the timeline mark frames with different mouth shapes. The bottom button jumps to the largest difference. At a closed mouth, try **Import at 30 fps**. Watch the lip corners and the space between them. Gold numbers show where the result changed. A short movement can land between samples. Switch back to **24 fps** to keep the original sampling. Some poses match at either rate.
3. **Play twice** restarts each pass at zero, then returns to the mark. If you included the recording, compare with **Voice** on and off. Does the same syllable meet the same pose on both passes?

Studio numbers are the saved animation. Godot numbers come from reading the transforms after import, rounded to whole percentages. Open measures the mouth gap. Width compares the lips with their resting width. A dash means the take has no such track. The frame clock stays at 24 frames per second throughout. Frame 1 is time zero.

## Make a copy your own

Move the Portrait camera or adjust the three lights in `main.tscn`. The actor is a stylized upper body. `actor.gd` imports the same `actor.glb` twice at runtime and seeks its AnimationPlayer. `main.gd` controls playback and reads `performance.json`. If included, `take.wav` holds up to four seconds from the recording. Changes here are local to this folder.

Run `godot --headless --path . --script smoke.gd` to check the 96 poses, neighboring frames and two passes without watching. Inspect the result yourself for expression and sound. Keep the recording private unless you have permission to distribute it.
