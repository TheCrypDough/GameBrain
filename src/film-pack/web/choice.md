# Play a moving choice

Extract the folder and open `index.html`. Try both endings, then confirm input works again. Choose **Let it pass** to move directly to the second path. You can pause the opening and scrub to a frame with a target. Tab to the ring and press Enter. Escape closes the film. If your browser limits local files, serve the extracted folder from your usual development server.

## Browser and Three.js

Copy the entire `GameBrainFilm` folder into your build. Include `<script src="GameBrainFilm/choice.js"></script>` in your page, then call from a player action.

```js
async function playCrossing() {
  if (window.GameBrainChoice.active) return;
  pauseGame();
  try {
    const {choice, event, reason} = await window.GameBrainChoice.play();
    if (reason === 'ended' || reason === 'skipped') {
      applyStoryChoice(choice, event);
    }
  } finally {
    resumeGame();
  }
}
```

Supply your own pause, branch and resume functions. Release pointer lock before the movie. Ignore held inputs and suspend your own input listeners while it is open. Resume control on every exit. A repeated call while active returns the same promise, so let one owner apply the decision.

- `choice` is `found` for a tap, `missed` for waiting or passing. The corresponding events are `Found` and `Passed`.
- `reason` is `ended` when the viewer continues after the ending, `skipped` when they skip the chosen film, `cancelled` on exit or `error` on a playback failure. Cancellation or failure before a decision returns a null choice and event.
- `choice.json` describes the audience lines, timing and target centers in pixels from the upper left. Positions run from the first frame of the opening. Null hides the target. Use `scenes.html` to inspect individual clips.

Treat the entire folder as audience material, including the two outcomes and media metadata. Share it only with permission. The separate scene API below plays each clip on demand.
