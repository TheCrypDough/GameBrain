# Landscape Walk

Unzip the folder and import project.godot in Godot 4.8. Let the first mesh import finish, then press F5 to play World.tscn. This project runs locally. No Studio server, account or model is required.

## Play as a performer

When exported with a player, Player.glb holds the actor and six in-place
animations. Traveller.gd follows the collision body and reads the selected
motion and stride from world.json. Press C to cycle through Follow,
Portrait and First person. Drag or turn the view to see the character.
Press X to perform the saved action or move to end it. In the air the
character glides, and in deep water the character swims. The buttons on
the display work with touch. The opening shows the unoccupied landscape.

## Find the three stops

- Move with WASD. Click the world for mouse look or use the arrow keys. Esc releases the cursor.
- Shift moves faster. Swimming starts automatically in deep water. The current affects your route.
- Press G to face the next stop. Get within 11 horizontal metres, on foot or in flight.
- F switches flight on or off. Look up or down as you move or use E and Q to climb and descend. Move away from a trunk before landing.
- V switches between the player and your Studio camera. R starts again at the original time and starting point.
- An optional 24 fps opening plays through the shots chosen in Studio. Space or the Skip button gives you control early, at the same in-world time as watching to the end. Press P to replay and return to your current camera, route and time.
- On a touch screen, drag on the left to move and on the right to turn. The buttons offer the same route, flight, camera and restart commands.

## Make the world your own

Landscape.glb holds the scene. One unit is a metre. East is +X, up is +Y and north is −Z. Reopen recipe.json in GameBrain Landscape to change the seed, plant cover, surface, orbit and weather. The recipe omits team conversations, the project grade and private identifiers. Only an explicitly included opening carries camera marks. The player reads the resulting per-frame camera positions and lenses from world.json.

World.gd adds terrain and trunk collisions and checks the route. Explorer.gd controls the player. Conditions.gd reuses the GameBrain water shader and weather sampler. The weather evolves from the exported frame and holds its final settings as the waves continue. Snow.gd and Snow.gdshader place flakes from the camera time and the integrated wind. You can replay or skip a snowy opening without waiting for a particle simulation to fill. Lighting is an engine interpretation. Vegetation stays still.

Edit world.json to change spawn, stops, trunk cylinders or weather. Reposition matching cylinders if you move trees in a 3D editor. Keep the Terrain and Water mesh names and one camera when replacing the GLB. Include world.json in custom export presets.
