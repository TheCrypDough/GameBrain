# Walk the whole story in Godot 4.8

Extract the ZIP. Import `project.godot`, wait for the meshes to load and press F5. Keep the files together. No GameBrain server or sign-in is needed.

- **Watch film** (F) follows the authored choices. **Play story** (P) lets you decide. The camera stops on the clue and waits for you.
- Drag to look. Walk with the pad or WASD. Press Enter near a mark or choose either action with a button or 1 and 2.
- Press K to skip an opening. The next decision keeps what happened before and shows the new clue. Space pauses. N advances one beat and holds, even on a change of location.
- Use **Change first choice** (C) at the second decision. At the end, **Choose again** (C) starts at the first decision. **Watch my choices** (W at the end) shows your last completed play as a film. R returns to the start. Closing the game clears that history.

## Make one change

Open `routes.json`. Follow `next.left`. A number selects the next room and `null` ends the story. Room 0 uses `story.json` and `layout.json`. Room 1 uses `story1.json` and `layout1.json`, and so on. Two choices can lead to the same room.

In the matching story file, edit one `scene.leftLater` line and keep the JSON quotes. Run the game, take that route and see how the line reads beside the first decision. Compare it with the other ending. This edits your exported copy only. The files contain camera and movement samples at 24 fps. To change timing, re-stage and approve in Studio before exporting a fresh copy.

Open `room0.tscn` or a later room to add your own objects under the root. Each set has a visible layout mesh and a separate collision mesh. Moving one does not move the other. Add collision for new obstacles and keep the decision marks clear.

## Connect your own game

Connect the Story root's `outcome` signal in `layout.tscn` for an immediate reaction. The dictionary carries `index`, `destination`, `branch`, `mode`, `skipped`, `action`, `value` and `later`. Film and replay also emit outcomes. Use `completed` to save progress. It supplies the whole ordered play once, even if the player skipped both openings. A film, a replay or an abandoned route does not save. The sample keeps choices in memory.

After importing, run `godot --headless --path . --script res://smoke.gd` from the project directory. This exercises the film and every path, with and without Skip, then replays each finish. For packaged games, install matching export templates. The presets include each scene's JSON. Review all visible text and geometry before sharing.
