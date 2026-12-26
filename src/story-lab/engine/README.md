# A playable scene from GameBrain

Unzip into a new folder. Import **project.godot** in Godot 4.8, let the assets import and press **F5**. No sign-in or online services are used. This is a private, editable copy. Changing it does not change your Studio take.

1. **Watch film** or **F** plays the chosen cut at 24 fps. Use **Space** to pause and **N** for the next beat.
2. **Play scene** or **P** stops at the decision. Press **K** in the opening to test the recovery line after Skip. Compare the clue before making a choice.
3. Use WASD, arrow keys or the pad to walk. Drag to look or turn with Q and E. Follow the distances. Press Enter within 0.65 m of a mark or use either choice button. The number keys 1 and 2 also choose A and B. Each action returns to its directed camera move.
4. Play again and try the other route. **R** resets. The captions and consequences are on screen. This project is silent.

The **Set** child in `layout.tscn` contains the imported layout. The collision shapes come from `collision.glb`. Keep them aligned when moving the set. `layout.json` contains the lighting, dimensions and directed film path. `story.json` stores both paths, the shot clock and the on-screen words. You can edit the words there. Use Studio to change the timing and rebuild the camera tracks together. The optional ships and miniatures use the same two meshes. Lighting, atmospheric details and materials vary by renderer.

After import, use the extracted folder as a Godot workspace in GameBrain. Run the included `smoke.gd` to check the film and all four play routes. The Windows, Linux, Web and Android presets include the two JSON files. Install matching Godot templates to export a build. Android also needs an SDK and signing configuration. This folder includes no templates, keys or store credentials. Review the layout, both outcomes and all on-screen text before sharing. Even a floor plan without an address can identify its location.
