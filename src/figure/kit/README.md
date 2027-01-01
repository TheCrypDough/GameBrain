# GameBrain movement kit

Open `index.html` in a browser with WebGL 2. It works offline with keyboard or touch. Reach all five gold markers. No account or hosting is required.

## Open in Godot 4

Unzip into an empty directory. Import `godot/project.godot` and let Godot import the six animations. Press F5. Use arrows or WASD to move. Hold Shift to run, or use T to toggle. Space jumps, E waves and Q guards. Press 1, 2 or 3 to change view, or R to start again. Both players use the same courtyard layout. Godot uses keyboard controls. The sky, plant shapes, light and shadows can differ.

- `Player.glb` contains the model and six actions. The character faces +Z. One unit is one metre.
- `movement.json` lists each clip's name, frame count, duration in seconds, speed in metres per second, stride in metres and loop setting. For a Godot export include `*.json` in the non-resource file filter.
- `Controller.gd` moves the actor and poses the imported animation. To use it in a new scene, copy the Actor node with its Model child, preserve the resource paths and call `advance(direction, running, delta)` every physics step. Supply a slide callback that accepts XZ position and offset and returns a safe XZ position. Without one, the actor can walk through walls.
- `Garden.gd` draws the courtyard in groups. Change a row under `items` in `garden.json` to adjust a prop. Values in order are hex color, X Y Z position in metres, X Y Z scale and rotation around Y in radians. The layer `near` hides in side view. If you move planters, update the matching collision circles under `course.islands` in `movement.json`.
- `Range.gd` handles the example collision circles, movement limits, cameras and markers. It is separate from the actor, so you can replace the practice space.

## Use in another engine

Import the GLB with animations enabled. Play `still`, `walk` or `run` on a loop. Move the parent at the matching speed. The feet move relative to the model, with no second translation from the animation. Play `jump`, `greet` and `guard` once. While jumping, apply horizontal input during the normalized time interval in `airborne`. The clip contains the vertical lift. Account for any axis conversion, gravity and collisions in your controller. The kit includes no network connection or automatic updates to the original take.
