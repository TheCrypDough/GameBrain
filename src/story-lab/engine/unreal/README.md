# Play and edit your scene

Open **Play.html** in a browser first. Watch the film, try both actions, then try Skip. This reference includes sound. **Film.vtt** follows the chosen film ending. The editable Unreal project is silent.

## First import

1. Extract the entire ZIP into a short, new path. Use Unreal Engine **EDITOR_VERSION** with a C++ toolchain. Generate project files for **project/GameBrainStory.uproject** and build **GameBrainStoryEditor** in the Development Editor configuration for Windows or Linux.
2. Open that project. Leave the Python Editor Script, Editor Scripting Utilities and Interchange Editor plugins enabled. Save any other edits. Use **File → Execute Python Script** to run **project/Content/Python/AssembleStory.py** inside Unreal. Follow the Output Log. Keep the imported static meshes separate. The script checks scale, pivots and bounds before saving the map.
3. Open **Content/GameBrain/PlayableScene** on return. The first assembly creates it. Later runs reopen the map with its edits. Use a fresh folder for a different take.
4. In **Session Frontend → Automation**, run **GameBrain.Story** to check the timing and saved data. Then play the map in landscape. Compare a door, a wall and both endings to the reference. Check materials, light, collision and any moving boats. Automation alone cannot confirm the rendered scene.

## Try a change

- **F** restarts the film. **P** plays. **K** skips the opening in Play. **Space** pauses. **N** advances a beat.
- At the choice, use **WASD** to walk and **Q / E** to turn. Look with the up and down arrows or right drag. **R** returns to the mark. Press **Enter** nearby or click a choice. **1** and **2** work anywhere at the decision.
- In **Content/GameBrainData/story.json** edit `rightLater`, then play again and press 2. To change the film ending, set `film` to `left` or `right`. Record new timing in Studio so every camera track keeps its frame count.
- Select the **GameBrain playable scene** actor. In the Level Blueprint bind to **Decided**. Branch on **Interactive** before saving **Value** for another level. **Branch**, **Action**, **Later** and **Skipped** tell you what happened. The event also fires once for the film path.
- In the Outliner move each piece in **Story set** with its matching **Story collision** actor. Original GLBs and the plan are in **Build/GameBrain/Input**. X is north, Y east and Z up in centimetres. The walk stays on one level. Harbor water is a starting surface for editing.

Select the **project** folder in GameBrain for desktop testing or packaging. The worker builds a copy, runs the assembly script for shipping and checks for the reopened map before accepting a package. Test the actual player before release. Edits stay in this project. Check the set before sharing. A layout without an address can still identify a place.
