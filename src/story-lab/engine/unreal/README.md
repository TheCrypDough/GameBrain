# Play and edit your scene

Open **Play.html** in a browser first. Watch the film, try each action, then try Skip. This reference includes optional sound. **Film.vtt** follows the complete authored film. The editable Unreal project is silent.

## First import

1. Extract the entire ZIP into a short, new path. Use Unreal Engine **EDITOR_VERSION** with a C++ toolchain. Generate project files for **project/GameBrainStory.uproject** and build **GameBrainStoryEditor** in the Development Editor configuration for Windows or Linux.
2. Open that project. Leave the Python Editor Script, Editor Scripting Utilities and Interchange Editor plugins enabled. Save any other edits. Use **File → Execute Python Script** to run **project/Content/Python/AssembleStory.py** inside Unreal. Follow the Output Log. Keep the imported static meshes separate. The script checks scale, pivots and bounds before saving the map.
3. Open **Content/GameBrain/PlayableScene** on return. The first assembly creates it. Later runs reopen the map with its edits. Use a fresh folder for a different take.
4. In **Session Frontend → Automation**, run **GameBrain.Story** to check the timing and saved data. Then play the map in landscape. Compare a door, a wall and both endings to the reference. Check materials, light, collision and any moving boats. Automation alone cannot confirm the rendered scene.

## Try a change

- **F** restarts the film. **P** plays. **K** skips the opening in Play. **Space** pauses. **N** advances a beat.
- At the choice, use **WASD** to walk and **Q / E** to turn. Look with the up and down arrows or right drag. **R** returns to the mark. Press **Enter** nearby or click a choice. **1** and **2** work anywhere at the decision.
- In **Content/GameBrainData/story.json** edit `rightLater`, then play again and press 2. To change the film ending, set `film` to `left` or `right`. Record new timing in Studio so every camera track keeps its frame count.
- In the Outliner, each numbered room has **Set** and **Collision** folders. Move visible pieces with their matching collision actors. Original GLBs and plans are in **Build/GameBrain/Input**. X is north, Y east and Z up in centimetres. The walk stays on one level. Harbor water is a starting surface for editing.

## Try another ending

For connected rooms, **Content/GameBrainData/routes.json** names the destinations from room 0. **-1** ends the story. Room 1 reads **story1.json** and room 2 reads **story2.json**. Take one route, press **K** during the second opening and look for the previous payoff beside the new clue. Press **C** at the second choice or the end to decide again. **W** at the end replays your last completed play. **F** always follows the original film.

Each set occupies the same coordinates. Use the Outliner eye icons to inspect one room at a time. The **GameBrain playable scene** actor stores each room’s membership and sunlight under **Rooms**. When adding an actor to a set, add it to that room’s **Members** as well. During play only the current room should be visible and block movement. Check that the previous room’s walls have disappeared. Compare the result with **Play.html**.

In the Level Blueprint, bind **Decided** to react immediately. It also runs during the film and replay. **Completed** sends the ordered choices once per finished interactive play. Use that event for a game save. Each entry records the room, destination, branch, action, value, later consequence and whether the opening was skipped. Changing an unfinished route never commits it. The example itself stores the last play in memory.

Select the **project** folder in GameBrain for desktop testing or packaging. The worker builds a copy, runs the assembly script for shipping and checks for the reopened map before accepting a package. Test the actual player before release. Edits stay in this project. Check the set before sharing. A layout without an address can still identify a place.
