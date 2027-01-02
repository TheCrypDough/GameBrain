# Stealth

Extract the whole folder. Play index.html offline with touch support and a route finder. To change the layout, import level.json into the stealth section of Level Studio, paint a new version and save it.

## Touch controls

Slide the left pad to move. Switch Quiet on to sneak. Tap Decoy to throw straight ahead or tap the map to aim. The ring shows when another decoy is ready. Pause to restart or use the play symbol to resume. Turn the screen to move the controls beside the board. Try T with a mouse in a wide desktop window.

## Work in Godot 4

Open godot/project.godot with the Godot Project Manager. Run Level.tscn on a desktop. Move with WASD or arrows. Hold Shift for quiet steps. Stand still or walk quietly in cover to hide. Space throws a decoy ahead. Click a tile to aim a decoy instead. Watch for the rings on the floor to see where sound travels. Collect every key and head for the exit. Touch a flag to keep the collected keys if caught.

Escape pauses, R restarts and M toggles optional warning sounds. A controller uses the stick or D-pad to move, the left shoulder for quiet steps, A for decoys, Start to pause and Y to restart.

In course.json, change angle or range to adjust the guard’s vision. Try a wider angle first. Then hold vision constant and change noise to see where footfalls trigger a search. Keep the tick rate at 60 Hz. Rules.gd handles sight, hearing and patrols. Level.gd draws the room and plays warnings. Board.gd reads controls.

The map is 24 by 14. Start and gate are zero-based tile numbers from the top left. Re-export a painted version to update the map, paths, tokens and neighbor lists together. Include *.json as non-resource files in Godot export presets. Separate Godot edits stay in Godot.
