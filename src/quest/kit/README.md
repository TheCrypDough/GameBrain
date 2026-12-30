# Branching RPG quest

Open `index.html` in a browser for the illustrated game or choose **Explore in 3D** to walk the roads. Import `godot/project.godot` in Godot 4.8 and run the main scene to play on the 3D tabletop. Neither needs an account. The two versions have the same rules and story.

## Play

Select a class. Follow the labeled roads. Gather supplies for a tool or an ally, recover the relic, then spend it on a cause. Return to the keeper, earn the XP you still need and leave through the pass. Undo a turn, revisit your decision or start again. A second visit never pays out the same reward twice.

Under **Journal & play saves** in the browser choose **Save progress**. Use **Load progress** in Godot to continue from those turns. You can also go back the other way. The release already contains the public locations, names, buttons, both endings and other story lines. The play save adds your actions. Use it with the same quest version. Use a new filename when exporting progress to protect your project files.

If this quest has an opening, reaching the decision site with the relic starts a short scene. Watch for the clue or use **Skip to choice**. Both routes wait for you. Choose an action to see its immediate reaction, visit home for the consequence and cross the pass for the payoff. **Replay opening** spends no turns.

## Edit

- All four roles carry their game appearance into the Godot kit. Unassigned roles wear the default outfits. Look for `godot/maker.glb`, `godot/envoy.glb`, `godot/ally.glb` and `godot/keeper.glb`. The keeper waits in town while the party travels. The quest JSON and play saves leave these models out. Check rights before sharing them.
- `godot/Portrait.gd` frames a separate instance of the speaker in the dialogue panel. Its editable lip and brow shapes use the expression for this turn. Reduce motion jumps to the held expression. Change the names in `defaultFaces` or the three values in `expressions` in `godot/course.json` to direct the performance. The values move the mouth corners, tilt the brows and raise them.
- Assigned voices play when you reach a reply with sound enabled. Hear a line again without spending a turn. This enables sound if it is off. Use J in Godot to mute. Returning to a play save does not speak for you.
- The close-up follows the volume and pauses in the recording. Reduce motion keeps the mouth still. Each entry under `speech` in `godot/course.json` is a 24 fps mouth opening curve from 0 to 100 for that WAV. Edit a frame to fine-tune the performance or rebuild after replacing a recording.
- Import `level.json` in GameBrain under **Level Studio → New RPG quest → Import quest**. Save a private version to export a fresh pair of games.
- In the native version `godot/Rules.gd` controls actions, inventory, choice memory, XP and saving. `godot/course.json` supplies the public world. Keep that file when exporting a native build.
- `godot/Quest.tscn` lays out the lights, camera, traveler and `Scenery.glb`. The model contains the places and roads at export. Changes to the graph require a new model. `Quest.gd` handles the traveler and the visible consequence. `Hud.gd` draws the controls.
- Native script changes do not update the standalone browser game. Changing rules or data can invalidate prior play saves. Keep the editable original before experimenting.
