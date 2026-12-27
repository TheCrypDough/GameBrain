# Open your playable scene

Open **Play.html** in a browser for the approved reference. Watch the film and try each action. **Film.vtt** follows the full authored film path.

1. Extract the entire ZIP to a new folder. Add **project** in Unity Hub using Unity EDITOR_VERSION. The first import needs access to Unity's package registry for glTFast and the test framework.
2. Wait for import to finish. Use the Built-in Render Pipeline and the classic Input Manager. Choose **GameBrain → Open Playable Scene**. This assembles **Assets/GameBrain/Story.unity** once and opens your saved edits on later visits.
3. Press Play for the film. Press **P** to play, **K** to skip to the choice and **1** or **2** to decide. **F** restarts the film, **Space** pauses and **N** advances to the next beat.
4. At the choice, walk with WASD, turn with Q and E or drag, press Enter at a mark or click a choice. Press **R** to return to the handoff. Check a wall and doorway against the browser copy.
5. In the Test Runner run **EditMode → GameBrain.Story.Tests**. Check the 3D view as well. A passing clock test alone cannot establish correct import, lighting or collisions.

## Follow a decision between sets

For a connected story, play the first decision and look for its consequence in the next room. Try **K** there to see the reminder beside the earlier payoff. Use **Change first choice** (C) at the second decision or **Choose again** (C) at the end. After finishing, **Watch my choices** (W) plays your route as a film. F always plays the authored version.

Open **Assets/GameBrain/SceneData/routes.json**. In this Unity copy, `left` and `right` name the rooms reached from room 0. A destination of `-1` ends the story. The rooms in **Story.unity** each have their own set, collision mesh, lighting, walker and camera. Only one is active while playing. In Edit Mode, turn off the current room and enable the room you want to inspect. For room 1, open **story1.json** to change the writing. An unnumbered **story.json** holds room 0.

## Change what happens

In **Assets/GameBrain/SceneData/story.json**, edit `rightLater` and try the second action. `rightValue` is what changed in the game and `rightLater` shows its cost. `film` picks the path for the linear cut. Keep the frame counts in sync with the three camera tracks. To change timing, stage and approve another take in Studio and extract it separately.

Use `StoryPlayer.Decided` for immediate reactions. It supplies `Mode`, `Index`, `Destination`, `Branch`, `Action`, `Value`, `Later` and `Skipped`. It also runs during films. Use `StoryPlayer.Completed` for a game save. It sends the ordered outcomes once at the end of an interactive play. Restarting midway, watching the original film or replaying never replaces the last completed play. History lasts until you exit Play Mode or close the game.

The camera follows recorded 24 fps poses. Layout positions are in metres with X east and Z north in Unity. Move visible pieces with their matching invisible collision meshes. The walk stays on one level. If a model is missing check the Console and the import of the GLB files first. Use landscape view. This Unity project is silent. Lighting and water are native starting points for editing.

For the GameBrain desktop worker select the **project** folder. Build with the matching editor and a Linux or Windows x64 player module. Check an actual player on the target machine before release. Changes in Unity stay in this folder. Check both paths and all geometry before sharing. Even a layout with no address can identify a place.
