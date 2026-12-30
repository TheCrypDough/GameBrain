# GameBrain scenes

Extract this ZIP with its folders intact. Open `index.html` locally. Pick an event, watch the scene and press **Try the next input**. Play again, press **Skip** and try the next input again. The preview records a check only when you act. These checks cover the preview on this device. Repeat both paths in your game. The source game and Studio discussion are separate.

## Use in a browser game

Copy the whole `GameBrainFilm` directory alongside your page. Add `<script defer src="GameBrainFilm/player.js"></script>` before the game script. The player uses the page's dialog, video and text track support. Keep styles for the player's buttons and overlay available. Do not load two copies of the player in one page.

Call the player from your game after committing an action. Pass the exact event name displayed in the preview. In a Three.js game, check `inScene` before handling input or advancing physics. Reset elapsed time on return so the world does not jump.

```js
let inScene = false;
async function showScene(eventName) {
  if (inScene) return 'busy';
  inScene = true;
  try {
    return await window.GameBrainCinematics.play(eventName);
  } finally {
    inScene = false;
  }
}
```

Handle `ended` and `skipped` with the same return state. On `error` show the fallback information and return control. A missing event yields `unbound`. Concurrent calls for the same playing event share a promise. A different event during playback yields `busy`. Await each result in order if several events occur on one turn. Never use playback to apply the action a second time.

## Use in another engine

Read `GameBrainFilm/events.json` as UTF-8. Version 1 has an ordered `events` array. Paths are relative to that folder.

* Look up `event` with case preserved. Play `file` once. `sha256` identifies the saved video bytes. Multiple events may reference the same video.
* For subtitles use the optional `captions.file` WebVTT or `captions.lines` with plain `text` from `startMs` inclusive to `endMs` exclusive. Use the video clock and clear all lines on return. `language` belongs to the track.
* After either successful return show the optional `returnCue.label`. A landmark gives its `anchor` as row and column. A sound gives a local WAV `file`. Keep showing the label if sound is muted.
* Handle a missing clip, decoder error or canceled load without trapping the player. Restore focus and test the next action. Verify codecs, text, input and timing on every target. A native game must connect its own event handlers and player.

These are the saved media bytes. Review embedded metadata, visible event names, credits and sharing rights before distributing. Editing the JSON alone does not update the prebuilt browser player. Re-export a saved revision to update both.
