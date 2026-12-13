# GameBrain illustrated story

This private Godot 4.7 project is a snapshot of one saved game. Open `project.godot` and press F5. Choose with touch, mouse or A and B. Press R to restart. Enable sound to hear any included cues.

## Edit and test

- Edit the layout in `story.tscn` and the animated art in `illustration.gd`. The player in `story.gd` reads `story.json` as data.
- Change the title, objective and ending in the JSON. Use the harbor, garden, ridge or orbit theme. Keep three to six decisions and two chances.
- Each turn has a scene, two actions and a setback. `advanceButton` places `advance` on A or B. The other button shows `mistake`. Winning advances immediately. Losing costs a chance and repeats the scene. The second mistake ends the game.
- Optional `sound` and `endingSound` entries refer to WAV files in `sounds/`. Use `none` for silence. Only the selected cues ship with this project.
- From the project folder run `godot --headless --script res://smoke.gd`. Studio's Godot worker can also use `gamebrain-godot.json`. The checks cover both endings, button order, every setback, recovery, restart, keyboard play and available sound cues.
- Install matching Godot export templates for the Windows Desktop or Linux Desktop preset. Import the project in the editor before packaging. Retest a packaged copy on its destination before release.

## Use in another engine

The same `story.json` is available separately in Studio. The schema 1 document uses UTF-8. Read the turns in order and preserve each explicit button assignment. The WAV files are mono 16-bit PCM at 24 kHz. `story-build.json` records the original browser fingerprint and file hashes before edits.

This project contains the correct moves. Keep the source private if you want to preserve the puzzle. Review rights and credits before sharing any build. Local changes stay in the extracted project.
