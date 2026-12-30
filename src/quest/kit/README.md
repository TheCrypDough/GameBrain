# Branching RPG quest

Open `index.html` in a browser for the illustrated game or choose **Explore in 3D** to walk the roads. Import `godot/project.godot` in Godot 4.8 and run the main scene to play on the 3D tabletop. Neither needs an account. The two versions have the same rules and story.

## Play

Select a class. Follow the labeled roads. Gather supplies for a tool or an ally, recover the relic, then spend it on a cause. Return to the keeper, earn the XP you still need and leave through the pass. Undo a turn, revisit your decision or start again. A second visit never pays out the same reward twice.

Under **Journal & play saves** in the browser choose **Save progress**. Use **Load progress** in Godot to continue from those turns. You can also go back the other way. The release already contains the public locations, names, buttons, both endings and other story lines. The play save adds your actions. Use it with the same quest version. Use a new filename when exporting progress to protect your project files.

If this quest has an opening, reaching the decision site with the relic starts a short scene. Watch for the clue or use **Skip to choice**. Both routes wait for you. Choose an action to see its immediate reaction, visit home for the consequence and cross the pass for the payoff. **Replay opening** spends no turns.

## Edit

- A custom cast travels with the 3D browser game and as editable models in the Godot kit. Look for `godot/maker.glb`, `godot/envoy.glb`, `godot/ally.glb` or `godot/keeper.glb` for assigned roles. The keeper waits in town while the party travels. The quest JSON and play saves leave these models out. Check rights before sharing them.
- Import `level.json` in GameBrain under **Level Studio → New RPG quest → Import quest**. Save a private version to export a fresh pair of games.
- In the native version `godot/Rules.gd` controls actions, inventory, choice memory, XP and saving. `godot/course.json` supplies the public world. Keep that file when exporting a native build.
- `godot/Quest.tscn` lays out the lights, camera, traveler and `Scenery.glb`. The model contains the places and roads at export. Changes to the graph require a new model. `Quest.gd` handles the traveler and the visible consequence. `Hud.gd` draws the controls.
- Native script changes do not update the standalone browser game. Changing rules or data can invalidate prior play saves. Keep the editable original before experimenting.
