# Open your playable scene

Open **Play.html** in a browser for the approved reference. Watch the film and try both actions. **Film.vtt** follows just the selected film path.

1. Extract the entire ZIP to a new folder. Add **project** in Unity Hub using Unity EDITOR_VERSION. The first import needs access to Unity's package registry for glTFast and the test framework.
2. Wait for import to finish. Use the Built-in Render Pipeline and the classic Input Manager. Choose **GameBrain → Open Playable Scene**. This assembles **Assets/GameBrain/Story.unity** once and opens your saved edits on later visits.
3. Press Play for the film. Press **P** to play, **K** to skip to the choice and **1** or **2** to decide. **F** restarts the film, **Space** pauses and **N** advances to the next beat.
4. At the choice, walk with WASD, turn with Q and E or drag, press Enter at a mark or click a choice. Press **R** to return to the handoff. Check a wall and doorway against the browser copy.
5. In the Test Runner run **EditMode → GameBrain.Story.Tests**. Check the 3D view as well. A passing clock test alone cannot establish correct import, lighting or collisions.

## Change what happens

In **Assets/GameBrain/SceneData/story.json**, edit `rightLater` and try the second action. `rightValue` is what changed in the game and `rightLater` shows its cost. `film` picks the path for the linear cut. Keep the frame counts in sync with the three camera tracks. To change timing, stage and approve another take in Studio and extract it separately.

Subscribe to `StoryPlayer.Decided` to carry a decision into another scene. Filter for `outcome.Mode == "play"` before updating a game save. The event also supplies `Branch`, `Action`, `Value`, `Later` and `Skipped`. Each restart allows another decision.

The camera follows recorded 24 fps poses. Layout positions are in metres with X east and Z north in Unity. Move visible pieces with their matching invisible collision meshes. The walk stays on one level. If a model is missing check the Console and the import of the GLB files first. Use landscape view. This Unity project is silent. Lighting and water are native starting points for editing.

For the GameBrain desktop worker select the **project** folder. Build with the matching editor and a Linux or Windows x64 player module. Check an actual player on the target machine before release. Changes in Unity stay in this folder. Check both paths and all geometry before sharing. Even a layout with no address can identify a place.
