# Rule Lab

Extract the ZIP. Open `index.html` to play the original in a browser. Import `godot/project.godot` in Godot 4.8, open `Game.tscn` and press F5 for the native version. Only the browser needs the HTML. Each game starts fresh and runs offline.

## Try it

Tap an action, use a pointer or move focus and accept with the keyboard. In portrait, the actions and toolbar use taller buttons. Try Tab and Enter. The toolbar lets you undo, start over or show a hint. Z goes back one move, R starts over and F1 toggles the hint. In Relay, A through L operate the corresponding switches. Reversing a completed lap with Undo also resumes the running clock. Each move and undo counts toward the 128-action limit.

## Make it yours

1. Save a copy of `godot/rules.json`. Change one value and press F5 again. Keep the game key and JSON field types the same. Restore the original if the rules fail validation. Some valid challenges deliberately have no winning route.
2. Edit the colors on the Game node in the Inspector. The drawing lives in Board.gd. Change the behavior in Rules.gd. Settings.gd checks the editable fields.
3. Test the same first move in the original and your edit. Try a mistake and use Undo. Check the result after Start over.
4. Include `*.json` in the export preset’s non-resource file filter. Run the exported copy on its target. This folder contains source. Publishing and signing are separate steps.

| Game | First experiment |
| --- | --- |
| Relay | Change one bit in `target`. Leave a solution and keep all lamp strings the same length. |
| Last courier | Move `warning` to another open cell. Preview both exits before choosing. |
| Gate shift | Change `delay` from 0 to 2 or back. Recall before the chosen unit crosses. |
| The return | Lower `price`. Check for an early shortage before a pickup. |
| Afterlight | Change `seed`. Compare Reload at the key with the next run after the lock. |
| Overpass | Set `gates` between 2 and 10. Miss a gate and recover without stopping the clock. |

This kit includes the game settings and any custom reward names. It leaves out creator notes, test sequences, consultations, saved progress and attached film scenes. Project edits stay here. They do not update the original browser game or Studio.
