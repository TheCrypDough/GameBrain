# GameBrain illustrated story

This private Godot 4.7 project is a snapshot of one saved game. Open `project.godot` and press F5. Choose with touch, mouse or A and B. Press R to restart. Enable sound to hear any included cues.

## Edit and test

- Edit the layout in `story.tscn` and the animated art in `illustration.gd`. The player in `story.gd` reads `story.json` as data.
- Change the title, objective and ending in the JSON. Use the harbor, garden, ridge or orbit theme. Keep three to six decisions and two chances.
- Each turn has a scene, two actions and a setback. `advanceButton` places `advance` on A or B. The other button shows `mistake`. Winning advances immediately. Losing costs a chance and repeats the scene. The second mistake ends the game.
- Optional `sound` and `endingSound` entries refer to WAV files in `sounds/`. Use `none` for silence. Only the selected cues ship with this project.
- From the project folder run `godot --headless --script res://smoke.gd`. Studio's Godot worker can also use `gamebrain-godot.json`. The checks cover both endings, button order, every setback, recovery, restart, keyboard play and available sound cues.
- Install matching Godot export templates for the Windows Desktop or Linux Desktop preset. Import the project in the editor before packaging. Retest a packaged copy on its destination before release.

## Add a film scene in GameBrain

1. Install the matching Godot export templates. In GameBrain, choose this extracted project as the Godot workspace and build with the **Web** preset. The preset is single-threaded. Keep the entry name `index.html` if exporting manually. Serve all the files together over HTTP.
2. On that Web build in Canvas choose **Add cinematics**. Pick a pinned clip and **Decision 1 · Reach decision 2**. Or start from a finished Studio cut, select the Web build and choose **Pin and choose event**. Choose **Save and play**.
3. Make the first correct choice. Watch once, then restart and skip the same scene. In both cases, check that the next choice is clear even on mute. Use **Compare gameplay cues** to try a marker and a sound with a caption. The first move is a suggestion for your private review.

The last correct choice triggers a win. The first mistake triggers a setback and the second triggers a loss. If you change the number of turns, update the number in the Web preset's **Head Include** (`gamebrain-story-v1`) and rerun the checks. Keep the tag when editing the header.

Studio attaches the film to a new Web revision. This source project and standalone builds still play without the film. Keep using the original Web build for new edits. Retest after changing the engine or templates.

## Use in another engine

The same `story.json` is available separately in Studio. The schema 1 document uses UTF-8. Read the turns in order and preserve each explicit button assignment. The WAV files are mono 16-bit PCM at 24 kHz. `story-build.json` records the original browser fingerprint and file hashes before edits.

This project contains the correct moves. Keep the source private if you want to preserve the puzzle. Review rights and credits before sharing any build. Local changes stay in the extracted project.
