# Your playable scene

Open **Play.html** in a browser to watch or play the approved take offline. **Film.vtt** has the captions for the chosen film ending. These two files stay as they were when you downloaded them.

In **Play the scene**, watch for the clue or skip to the decision. Drag to look. Walk with the pad or WASD, turn with Q and E, and press Enter near a mark. You can also pick either button. Try the other ending. Sound starts off. A browser without WebGL shows a floor plan.

## Make your first change

1. Unzip somewhere new. Open the **project** folder in an editor and a terminal. Use Node.js 24 with npm.
2. Run `npm test` to check the film, both choices and both skips. This works before installing dependencies.
3. Run `npm ci --ignore-scripts` to install the locked packages, then `npm run dev`. Open the local address it prints.
4. Edit `rightLater` in **scene.json** and save. Try the second choice. Compare its last line with **Play.html**.
5. Run `npm test` again. Run `npm run build` to make **dist** and `npm run preview` to serve it locally. Use a web server for **dist**. For a GameBrain Vite build, select the **project** folder with its dependencies installed.

## Continue the story

**scene.json** holds both paths. `film` picks the film path, `left` or `right`. At 24 frames per second, `reveal` and `handoff` are frame positions. `reaction` and `payoff` are durations. **set.json** holds the lights, floor plan and numbered marks. Distances are in metres. **runtime/story-path.mjs** connects the camera marks and **runtime/navigation.mjs** handles collisions.

**game.mjs** passes one result per decision to **main.mjs**. Try this in your code before starting a scene.

```js
const story = {};
window.addEventListener('gamebrain:outcome', ({detail}) => {
  if (detail.mode !== 'play') return;
  story.route = detail.branch;
  story.changed = detail.value;
  console.log(story.route, story.changed, detail.skipped);
});
```

Watch film produces a result with `mode` set to `film`. Both routes include `action` and `later`. Replays can send another result. This example only remembers the last choice until you reload.

Your edits stay in this copy. Review the text of **both** paths and the layout before sharing. Even without an address the set can identify a place. Keep the Three.js notice with the built game.
