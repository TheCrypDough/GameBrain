# Beacon course

Open index.html in a WebGL 2 browser to play offline with touch controls, rebinding and a practice run. Import level.json in GameBrain’s first-person Level Studio to paint a new version. Keep the original file to recover your starting point.

## Work in Godot 4

1. Unzip the whole folder. In Godot’s Project Manager import godot/project.godot. Open Course.tscn and run the project.
2. Move with WASD, aim with the arrows or click once to capture the mouse. Click or hold Space to pulse. Hold Shift to aim slowly. Light every beacon and walk to the green exit.
3. Escape pauses and releases the pointer. R restarts. Q suppresses head movement, I inverts vertical aim and X swaps sticks. A controller uses the two sticks, right trigger, Start to pause and Y to restart.

## Change it

Edit pace, turn, fov, motion and recharge in course.json. Try changing motion to "Still" before adjusting your aim. Rules.gd runs at 60 ticks per second. Course.gd places the camera and live beacons. Hud.gd draws the reticle and directions.

Scenery.glb holds the static set. Each grid tile spans 2.5 metres. The origin lies at the floor centre, east points along X, south along Z and Y points up. The JSON map and block list control collision independently of the mesh. Re-export a painted version to change both together. Separate Godot edits stay in Godot.

Use a desktop target for this project. Include *.json as non-resource files in the Godot export preset. The Godot scene uses its own sky, controls and HUD. The web game keeps the full browser interface and touch support. Neither build needs the studio, a login or a model to play.
