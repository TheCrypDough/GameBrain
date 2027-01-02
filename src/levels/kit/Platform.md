# Platformer

Extract the whole folder. Open index.html to play in a browser. To change the level, import level.json in the platformer section of Level Studio, paint a new version and save it.

## Touch controls

On a phone, slide the left pad and hold Jump with another finger. Release early for a short hop. Pause shows Restart. Use the play symbol to resume. Turn the screen to put the controls beside the level. T lets you try the pad with a mouse in a wide desktop window.

## Play as your drawings

If you chose a player in Level Studio, the browser and Godot share the same visible Ink and Color. Edit the player PNG sheets in Godot's project folder. Each cell is 96 pixels square. Read across, then down. The actor section of course.json maps idle, run, jump and fall to zero-based action numbers. A value of -1 uses the fallback. Set each hold in drawing frames and keep frames equal to their sum. The layout file level.json keeps map and movement only.

## Work in Godot 4

Import godot/project.godot with the Godot Project Manager. Run Level.tscn on a desktop. A and D or the arrows move. Tap Space to hop or hold it to clear a gap. Green springs lift you higher. Ride a ferry, touch a flag for a checkpoint and reach the exit. Sparks are optional. R restarts and Escape pauses. Use the stick or D-pad, A to jump, Y to restart and Start to pause on a controller.

Try editing rise in course.json. A higher number gives a taller jump with the same time to peak. Compare the longest gap before and after the change. Set edge and buffer to zero to feel how much the late jump and early button press help a player. Keep the tick rate at 60 Hz.

Rules.gd owns movement and collision. Board.gd reads controls. Level.gd draws the world and follows the player. The camera lead is measured in tiles. The map is 64 by 14. Start and gate are zero-based tile numbers, starting at the top left. Re-export a painted version to update the map and its ferry list together. Include *.json as non-resource files in Godot export presets. Separate Godot edits stay in Godot.
