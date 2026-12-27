# Your playable story

**Play.html** is the original offline rehearsal. Open it directly, play to an ending, then try **Watch my choices**. Compare that route with **Watch film**. **Film.vtt** contains the original film captions, including the second opening if the film reaches it. These files stay unchanged when you edit the project.

## Change one consequence

1. From the **project** folder, run `npm test` with Node.js 24. It checks the written film and every ending with and without Skip. It needs no dependencies.
2. Open **story.json**. Slot 0 is the opening. Find `next.left` and `next.right`. A number selects a scene slot after the action. A null value ends the story there. Both actions can lead to the same scene.
3. Choose a destination. Rewrite just its `rightLater` line. What can the player see or hear now that they could not before their second action? Save and run `npm test` again.
4. Run `npm ci --ignore-scripts` and `npm run dev`. Follow the local address, choose the route you changed and try Skip. Does the clue still make sense? Compare the ending against **Play.html**.
5. Run `npm run build` and `npm run preview` to check the built game. Host **dist** through a web server. GameBrain can build the **project** folder as a Vite workspace with its dependencies installed.

## Use an action in your game

`game.mjs` reports one action when it takes effect. `decisions.mjs` gathers a whole playthrough and starts fresh when you return to the first choice. The event names are defined in `main.mjs`. Add a listener there before the player starts.

```js
window.addEventListener('gamebrain:outcome', ({detail}) => {
  if (detail.mode !== 'play') return;
  console.log(detail.index, detail.action, detail.value, detail.destination);
});
window.addEventListener('gamebrain:complete', ({detail}) => {
  console.log(detail.route, detail.choices.map(choice => choice.later));
});
```

An outcome also contains `branch`, `skipped` and `later`. Watching a film or replaying a route produces outcomes in film mode. Only a finished play sends the completion event. Keep changes that must survive replays in your own save system.

The scene and set arrays have matching slots. Keep those slots paired. **sets.json** contains the cameras, collision geometry, lighting and marks for walkable scenes. A null slot uses the written scene style. The scene index and number of stages match **index.html**. To add more scenes, extend the stage markup and player logic together.

Review every path before you share. Even without an address, a layout can identify a place. Keep the Three.js license with your distribution.
