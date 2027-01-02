# Give your agent a first session in GameBrain

[GameBrain](https://github.com/TheCrypDough/GameBrain) is a local creative studio in development. Start with a game, a film, an ad or a story the audience can play. You can try the examples with a browser and Node.js. A GitHub account, paid model and the original creator’s files are unnecessary.

## Copy this into your agent

Use an agent that can open a public repository, run local commands and operate a browser on your machine. The example projects stay on the computer running Studio.

```text
Act as my creative producer, director and hands-on technical partner. Use https://github.com/TheCrypDough/GameBrain and read docs/agent-quickstart.md. Work in a fresh local checkout. Tell me which commit you ran.

GameBrain is a local alpha for making games, films, ads and playable stories with specialist teams. Our aim is to take any original idea from a first sketch through production, testing, improvement, release and marketing. Think a tiny platformer, an AR experience, a feature film, or a vast photorealistic online RPG. Preserve my full ambition. Check what this build can actually do on my machine.

Check Node 24+ and npm. Install the locked dependencies with npm ci. Run npm run tour, adding -- --media if FFmpeg and ffprobe are available. Give me the local Studio address. Keep the key on this machine. Open A Borrowed Hour. Compare a chapter with the filmed decision and both playable endings. Direct the opening separately. Also help me try The Second Bell, steer the rescue boat and direct Wick. Show me something I can play, something I can watch and one change I can make.

Then ask what I want someone to feel or do. Try my own idea with Explore this idea. Show me the first pass when available. Let me play it or take a video and an interactive copy away. Open Production plan from my private idea or project. Keep my whole vision, give each piece a first test and save the version. Show me the proposed crew question. Recommend a creative direction, name the leads and specialists, and show the handoff between two of them. Propose the smallest test that proves the idea and a path from there to my full scope, including engine, devices, channels and any missing tools. Build a private first version with me, test it, make one improvement and compare. Explain each decision in plain language. Distinguish your work, actual Studio agent replies, and plans.

Leave me a way to reopen the result and a short list of what worked, what failed and what to try next. Use only my own authorized tools and assets. Ask before using accounts, spending money, changing access or publishing.
```

## Pick a first session

From the project home, try **[Walk me through a project](first-release.md#walk-me-through-a-project)**. Open Guide again as you change tools. It can point to a control or prepare a question for a specialist. Choose when to move on. No model is needed for the walkthrough.

Choose one route. [What you can try today](studio-direction.md#what-you-can-try-today) separates working tools from the next production checks.

* **Game** · Open an idea, pick a [genre team](first-release.md#try-a-genre-team) and ask what a player should be able to do in the first minute. Play it and capture one point of friction.
* **Film or ad** · [Start a film](first-release.md#start-a-film-or-video), choose a shot and test the opening without sound. Ask the Editor and Sound Effects Designer what changes when the cue returns.
* **A film you can play** · In Studio try “A playable film. Snow flurries over the peaks at sunset. Track left.” Choose **Explore this idea → Playable landscape → Guide me**. [Try the opening](first-release.md#watch-a-landscape-and-take-control) and choose the frame where you would give control to a player. Keep both shots editable. You can preview locally without running a model.
* **A place you can play** · Open **Content Studio → Splat camera** and use The Orrery. Pause a shot, [walk from here](first-release.md#walk-out-of-the-shot), mark the reverse angle and return it to the editor. Or approve a saved camera pass and [turn it into an offline game](first-release.md#find-the-shot). No personal media or model account needed.
* **A book or story** · Start with your own prose or use the example below. Keep proposals and approvals separate.

On a new project with a text model, open [Live Canvas → Set up team chat](first-release.md#canvas-specialist-questions). Choose **Mission approval** to review the first request. **Suggest a crew** invites just the Project Lead. **Field guide** gives you an editable question. Pick the recipients before sending. You can [combine selected replies](first-release.md#combine-replies) for another opinion. Without a provider, use the local examples and the Guide.

## Try one story three ways

In the private tour choose **A Borrowed Hour → Read, watch and play**. The four ways into the story share one example project.

1. **Read** the passage from chapter two. Look for the paper crown. Scroll to **Watch this moment** or choose **Watch** to see the 3D rehearsal. Whose place is at risk?
2. In **Watch**, choose **Take control here**. Try winding the clock. When you see the consequence, **Try this cut again** and walk away. **Back to film** returns to your frame. For a separate run choose **Play** and **Skip opening**. The comparison lasts for this visit.
3. Go back to **Studio → Direct the opening → Watch**. In [One turn](../src/tide-clock/README.md), jump to shot 3. Compare F183, F199 and F204. Does the key move before Mara grasps it? **Show directions here** keeps your place. With Blender enabled, **Get Blender set** lets you move the camera or change the grip. With media enabled, try **Rehearsal MP4 → Try the miniature film → Use all three shots**. Mute just the first shot, [save your cut](first-release.md#screen-a-chapter-rehearsal) and listen for the key at the end. Use **Add from this device** to try a still or a movie you have permission to edit.
4. **Studio → Rehearse a playable cut** opens a different three-shot board from chapter two. In **Watch** try the choice on the paper crown. Jump to shot 3 and step seven frames forward to F127. Can you see the water through the shoes? Choose **Take control here** and try the other ending. The [miniature film](../src/pier/README.md) plays without Blender or FFmpeg. **Show directions here** works even if your browser cannot play the file.
   After a choice, **Keep this frame** holds F127 while you review the take and make the opening in separate tabs. With media enabled, open **Make rehearsal MP4 → Try the miniature film → Use all three shots**. Listen for the cut to silence at F120. Choose **Jump to save**, then **Make rehearsal MP4**. Return to the original tab and choose **Check again** to [keep that moment in a playable movie](first-release.md#keep-a-film-opening-and-let-the-player-choose-the-ending). From **Review playable cut**, ask the crew about that exact frame. Read the draft and name one thing to check after Skip. Posting a direction note keeps it with that moment.
5. **Read the whole chapter** opens Manuscript. Open the third chapter or make a [reading copy](first-release.md#make-a-private-reading-copy). The example has two source approvals and a third draft. You decide whether to approve a scene. Trying the example again preserves your later edits.

The isolated tour uses authored material and keeps automatic missions off. Your normal Studio and your own writing stay separate. This is a local preview. It needs no subscription, external generation or publishing.

In your own Studio choose **Start a book** to begin with [your own chapter](first-release.md#manuscript). You can write, paste or choose text from a local file. Saving a draft leaves the separate decision to approve it for adaptations with you.

From the saved chapter, **Plan with the team** starts a separate pitch in this same project. Pick the book, film and game opening, or write your own. Describe one decision and its cost. **Save private pitch** lets you review the proposed formats before you ask the leads. The chapter stays out of the discussion.

After the leads reply, choose **Try both openings** in the idea room. Start on the page or in play. **Frame the shot** shows the proposed camera direction. Try **Skip film** and name what the player might lose before you uncover the line the Project Lead picked from your pitch. Compare your answer with the team’s test. This is a paper rehearsal. No new models run and no media is created.

**Make a private note** keeps your reaction in the open page. **Add to my direction** adds only what you wrote to the unsaved field. You can take either suggestion into Manuscript or Story Lab in a new tab. Keep the idea tab open until you’ve saved what you want.

## Follow a decision between specialists

In your project open **Workspace** and browse all workflows. Search for a craft like animation. Choose **Crew** beside a workflow. Read the assignment, then select a person under **Receives from** or **Passes to** to follow a decision. On a phone use **Crew member** to switch roles. Try **Individual assignment** to work with one person in a new tab, or **Use workflow** to edit the team and choose the fields you want them to share. [See an example with animation and sound](specialist-roster.md#studio-organization).

## Try an edit with several specialists

In **Workspace**, choose **Direct an anime cut**. Save the assignment and open **Budget an anime cut**. Choose **Ask for an edit**. Give the Anime Episode Director, Animator and Editor the same goal. One example is to hold a glance long enough to read before a quick reaction. Keep the duration and frame rate fixed. Set a different focus for each person, such as the opening hold, motion burst and drawing budget. Leaving the focus open lets them recommend the same change.

Check the shared text and recipients. A prepared assignment waits for you in **Canvas**. A mission needs an available model and project permissions. Review the model for each person before sending. A role can ask for input, and an unconstrained role can recommend the original. Return to the assignment to try one suggestion, compare two, or combine compatible changes. The editor checks the combined result against your chosen requirement. A correction can go to a single person. The original stays available.

In a comparison, use **View both** or drag the slider under **Wipe A / B**. Motion’s **First picture change** checks rendered images at matching frame numbers within the shared length. Different playback rates can show the same pictures. In Rule Lab, **See both steps** follows the selected version’s step. The other side holds its last step when it ends sooner. The active side receives your inputs and supplies saves and exports. You can also start a comparison yourself without a model.

## Try your own story first

Try [Play or watch the first pass](first-release.md#play-or-watch-the-first-pass) first if you want a quick picture of an idea. Pick a film, an animation or a game. Open the Guide, follow **Show me where** and take a copy offline. You can try both paths through **Step inside** and compare the endings before committing to a plan.

Once Studio is open, start with **Explore this idea**. Open **Rehearse your idea** beside the team conversation. Enter a moment, one clue, two actions and their consequences. **Watch cut** follows the ending you pick. **Play choices** lets you skip the opening and try either ending. **Save as a proposal** opens your take in Story lab. To use an approved book passage, start with **Manuscript**.

With a text model configured, open [Ask the scene crew](first-release.md#ask-the-scene-crew-before-writing-a-chapter). Try one decision from your idea. Compare **Outcome check** with **Full scene**. After Skip, do you know what you would lose? Check the ending against what changed. Filling keeps your existing lines. Review the result together before saving it.

Need a writing desk away from the host? **Get blank offline desk** downloads a self-contained HTML file. Open it in a browser. Use **Save draft file** and bring the JSON back through **Open draft** in Studio. Drafts contain your writing and any character notes in plain text. Keep them private.

**Make one ending a film.** In a Story lab movie, follow **Note this path** after watching your ending, or select it in **Review outcomes**. Expand **Save ending A as a movie** or **Save ending B as a movie**. With local FFmpeg, download a clean MP4 or a ZIP with the movie and a WebVTT track of on-screen lines and clues. Set the final pause in frames. A button starts with a straight cut and the timer starts with its original hold. Each 24 frames adds one second of still picture and silence. The first clip sets the screen shape. A differently shaped ending gets black bars to keep the whole picture. Neither download includes the other ending or publishes the film.

## Run the tour yourself

Use a fresh folder, Git, Node.js 24 or later and npm. If you already have a checkout with your work in it, leave it intact.

```sh
git clone https://github.com/TheCrypDough/GameBrain.git
cd GameBrain
npm ci
npm run tour
```

For the sign-in page to open on this computer, run `npm run tour -- --open`. The terminal prints a private key. Enter it in Studio. Keep the terminal open, then press Ctrl+C there when you finish. If your system cannot open a desktop browser, use the printed local address.

Have FFmpeg and ffprobe on your PATH? Use `npm run tour -- --media --open` for the editing and sound exercises. A working H.264 encoder is required for extraction. If the tools are missing, the tour opens the sprite exercise. The regular game and playable film work without these media tools. Use a WebGL 2 browser with hardware acceleration.

**Try a costume effect** in the media tour with local Bloodshot enabled. Choose **The pass at dawn → Pin artwork to a cloak**. The first visit simulates and saves a silent shot. Leave the square over the stitches and choose **Track the surface**. Try **Swift**, press Play and switch on **Show grid**. Look at how its wings move relative to the embroidery. Compare **Original**, then choose **Make printed MP4 → Download MP4** for a finished shot. To play it, choose **Make the print playable**, give the crest an action and try both outcomes before downloading the interactive HTML.

**Write on a shot** in the media tour with Bloodshot. Choose **Special delivery → Title the opening → Render and write**. Type your own title. Try **Rise**, then **Replay line**. Choose **Make captioned MP4** for visible lettering, or **Subtitle the full cut** for a new cut with editable captions. The same project opens when you return. Save a ZIP before leaving to keep motion and placement.

**Compare two openings** with no uploads. In the media tour choose **Special delivery → Try another order → B · Open on shot 2**. The last shot stays in place for the return to gameplay. Is the goal still clear when you see the courier in motion first? With a local Bloodshot renderer, choose **Keep extras and hear both cuts**. Play A and B. The music and effects stay on the original clock. Listen for the letter box as you watch the landing. **Save B as a new cut** keeps both edits. Without a renderer, compare the silent picture passes and use **Take both edits to Bloodshot** for a private ZIP. Choose **Keep extras at their original times** before export to include the music and effects.

**Play the last light** in a tour with local media and Chromium. Open **Thread of Hope → Try both endings**. The first visit prepares two sound mixes and two endings. Choose **Stitch the moon back**. Watch the boat. Start over and let the five seconds pass. What did it cost to bring the pilot home? You can give yourself unlimited time. **Revise this take** keeps both films in place as you change the dialogue or the outcome of waiting. Reopening this tour returns to the latest take. The Studio never approves it for you. To keep a copy outside Studio, finish **Author review → Review playable cut → Make private playable cut → Download offline movie**.

**Mix a short film** in a tour with local media and Chromium. Open **Thread of Hope → Mix the short film**. The Studio prepares two private Full HD movies. Open **Compare sound**, play A and B from the start, then close the comparison. Choose **See the snip** to check the blades on frame 72. **Try a softer thread** puts 28% in the draft. **Make rehearsal MP4** saves the change as a third movie. Reopen the tour exercise to find both originals and a link to the latest mix. The [Blender scene and audio recipes](../src/moon/README.md) explain how to rebuild the source.

**Review one sound decision.** In any three-shot rehearsal, keep the pictures and print size fixed and change only a sound. In **Compare sound**, pause or open a returned note and go to its frame. **Discuss this frame** opens Canvas in another tab. Leave a private direction there or, in a Studio with planning enabled, choose **Draft and choose crew**. Review the questions before sending. The standard draft shares timing and settings only. A **Mix notes** link returns to the same pair, side and frame. Try a replay beside a specialist’s reply. Switch back to the original tab to continue editing.

**Hand the film to a player.** Pause a standalone rehearsal and open **Let the player choose**. Try stepping one frame earlier. Select a scene you approved in this project or use **Draft a choice** in another tab. Replay the last two seconds up to your frame. **Use a shot direction** copies only the words you highlight. Write two actions, give them different consequences and save the proposal. **Author review** is for the scene. After approval choose **Review playable cut** on that page, or go back to your film and choose **Check again**. Compare the held frame with the trial, skip the opening and play each ending. **Make private playable cut** saves a separate revision. A film adapted from a book uses **Compare this rehearsal** and a choice approved for that exact passage.

You can rehearse three complete films before approving a take. Hold the last frame of your opening when you draft the choice. Once you have two more rehearsals, use **Author review → Rehearse with two films**. Play, skip, choose and wait using the same player the audience will get. The rehearsal creates no revision. Return to revise or review with all three movies still selected. For an earlier handoff, use the exact frame in the playable cut after approval.

On the held frame, choose **Place choices on the picture**. Select A and tap a detail. Select B and tap another, or use the arrow keys. **Try on picture** puts the marks over the movie. Try skipping the opening and finding the same targets again. Use **Move choices → Buttons only** to remove them. This first rehearsal stays in the tab. The ordinary buttons work even when the picture is too small for two separate targets.

In the opening’s playable cut, open **Choose filmed endings**. Try **Direct A**. A separate tab starts with just that action, reaction and consequence. Rewrite the pictures as shots. To involve six specialists, open **Ask the film crew → Prepare this ending for the crew**. Check the two pictures, direction and last image before asking. Your approved take stays unchanged. **Save storyboard → Make a rehearsal** opens the editor in another tab. Print the film, return to the saved desk and use **Find my A rehearsal** to return to the original cut. The only pinned rehearsal for that board is preselected. If you printed several, choose one. Repeat for B, or use films you already made. Assign a different film to A and B, then **Review in a new tab**. Try each choice and press Play on its film. Shots 1 and 2 carry the reaction. Shot 3 reveals the consequence. Each film keeps its own timing and sound. **Make private playable cut** saves this selection. Swapping A and B starts another review. The original notes, films and saved cuts stay where they were.

Play a newly saved movie and try **Note this path**. It follows what actually played. A button and the timer can reach the same picture by different routes. **All paths** remembers your tries until you reload. **Return to frame…** reopens the exact opening, held frame and ordered endings. **Open take** takes you to the writing when you made the whole movie from the take. If the approval changed or a source was unpinned, you can still watch the saved movie and inspect its original take. These links stay in your private Studio. Older movies without an editing link keep playing as before.

To revise just one ending of a standalone cut, save an outcome note. **Direct ending A with this note** or **Direct ending B with this note** opens the chosen path beside your observation. You can ask the team from the note first. Once the discussion finishes, open the link again to compare their suggestions. If you had a filmed ending, the new draft keeps its aspect ratio and shot lengths. **Edit the original footage and sound** opens that exact rehearsal separately. The note and replies stay outside the new storyboard and film brief. Make a rehearsal, review it with the original opening and the other ending, then return to the note to compare the two saved movies.

**Listen to the team’s two options.** On the saved outcome note for a filmed ending, choose Sound and ask the Main Studio Agent for two proposals. Enter a delay that fits inside shot 1. After the discussion finishes, choose **Direct ending A with this note** or **Direct ending B with this note**. Expand **Hear both timings**. Choose a pinned sound, then **Prepare both mixes**, then **Compare sound**. Keep writing or stop the render while you wait. A finished mix stays available even if you stop the other one. Studio reuses matching rehearsals or adds up to two private prints of this ending. In the listening room, A and B refer to the two mixes of that one ending. A plays the cue immediately. B starts it on the nearest frame to the requested delay. Try 0.200 seconds for a five-frame wait at 24 fps. Listen for how the pause changes the meaning of the action. Nothing replaces the approved ending.

In **Compare sound**, expand **Try either mix on ending A** or **ending B**. Open a timing in its own tab and play the choice, including the other ending. Save a new private playable cut if you want to keep the test. Reopen the listening link or refresh that page to find **Compare saved cuts**. It returns to the original note with your second movie and the matching path selected. A timer stays a timer even if pressing the button leads to the same footage. Check both paths, choose a comparison question and listen again before keeping a version.

**To try a 3D set**, choose **Walk The Tide Room**. You can play it, plan an edit with your crew or export a Godot project without another editor. For the linked Blender files, include the Blender flag.

Pick any of these optional local editors and renderers. Run one tour at a time.

| On this computer | Start from the repository folder |
| --- | --- |
| Blender on PATH | `npm run tour -- --blender` |
| Blender and media tools on PATH | `npm run tour -- --media --blender` |
| Bloodshot on Linux or macOS | `npm run tour -- --media --bloodshot=/absolute/path/to/bloodshot` |
| Windows with Bloodshot in Ubuntu WSL | `npm.cmd run tour -- --media --bloodshot=/home/artist/bin/bloodshot --bloodshot-wsl=Ubuntu --bloodshot-user=artist` |
| Chromium outside the standard installation folders | `npm run tour -- --media --render-browser="/absolute/path/to/chromium"` |
| PowerShell with Blender in its standard 5.3 folder | `npm.cmd run tour -- "--blender=$env:ProgramFiles\Blender Foundation\Blender 5.3\blender.exe"` |
| A Blender binary elsewhere | `npm run tour -- "--blender=/absolute/path/to/blender"` |

**New Linux renderer.** Follow [Set up Bloodshot](first-release.md#set-up-bloodshot-on-omarchy-or-linux). Use the tour command it prints. Your existing projects and service settings stay where they are.

**Check before opening Studio.** For either Bloodshot tour above, replace `tour -- --media` with `check:bloodshot --`. Keep the executable and any WSL options. [The check](first-release.md#check-a-preview-without-a-project) renders a tiny test movie with sound and removes the files.

Supply your own trusted paths and a non-root Linux account on Windows. The tour ignores inherited Studio settings, including Bloodshot. It runs the selected Bloodshot binary when requested and keeps automatic missions off. See [local preview setup](first-release.md#edit-in-bloodshot).

The tour checks the selected Blender version on startup, then enables Blender for layout exports and the [editable miniature film](../src/pier/README.md#take-the-set-home). In **Rehearse a playable cut → Watch**, choose **Get Blender set** under the example film. Compare the shoes at frames 121 and 127. If Blender cannot start, the tour still opens and you can still watch the example. The tour ignores inherited Studio settings. Stopping and restarting in the same checkout keeps your examples.

For a movie file from **The night signal**, use media mode with a local Chromium browser and H.264 and AAC encoders. Save a proposal and review the two outcomes. After you approve the take, **Render film to Library** makes a 720p MP4 on the Studio host. Try **Reaction** and **Payoff** under the movie, then take the four shots to the storyboard. [Film render requirements and controls](first-release.md#render-the-film).

For a short ad, choose [**Make a launch clip**](first-release.md#make-a-launch-clip). Check the three numbered shots on a phone. Try the score, then change just the number in a separate revision. The sample brand is fictional. An approved render saves the MP4 and reusable silent shots in the private Library.

To try a shorter cut, open **Edit recording** below that film. Save the edit and choose [**Review shots**](first-release.md#review-shots-in-a-recording). Compare the planned cuts with picture analysis. Try removing six frames before the reaction. Check the frames on the host, save the separate edit and render both. Replay A and B at the join. Which version gives you time to read the signal?

Choose [**Draw a frame note**](first-release.md#frame-notes) on a render. Circle the moment that needs work, replay the cue and save a correction. Draft a question for Editing and Sound, then follow **Open the marked frame** back to that exact pass. Try the same steps on a pinned playtest in **Content Studio → Frame notes**.

With local FFmpeg, pause the film on the warning and choose [**Try as cover**](first-release.md#save-a-cover-still). Save the clean picture, then try the reaction. **Compare covers** opens both. Shuffle them and decide which one makes you curious at phone size. Your choice stays private.

Open [**Review cover notes**](first-release.md#review-cover-notes) and choose **Write cover notes**. Pick the reaction, circle a detail that disappears on a phone and suggest one change. Choose **Add to review**, check the draft and **Save review**. Use **Draft a crew question** to ask Concept Art, Store Copy and Audience Research for three ways to test your idea. Review who gets the question before sending it.

Open the address printed by Studio on this computer. Choose **Studio** and enter the key shown in that terminal. Leave the terminal running. Keep the key out of chat, screenshots and Git. A remote agent’s loopback address belongs to its own machine. Run the tour on the computer where you want to use it.

| Try | What to do | What to look for |
| --- | --- | --- |
| **The Second Bell** | Choose **Watch film**, then **Watch & play**. Wait for **Turn now** before pressing it. Try turning earlier on the next pass. | The same shot gives control to the audience. Compare the frame of the handoff with the moment you acted. |
| **Lantern Lane** | Choose **Explore Lantern Lane**. Drag a bend, then walk the street and collect three stars. | Watch the same location in four shots. [Save a copy](first-release.md#street-set) and compare the two maps. Try [the editable Godot project and 3D scene](first-release.md#street-engine-kit) or [render a movie](first-release.md#street-film) in media mode. |
| **Breakwater** | Choose **Play the rescue**. Steer toward a raft and slow down next to it. Open **Test and edit rescue** and move one raft. | Check whether your change helps the player. Save a new revision and try the offline HTML export. |
| **The sunken observatory** | Choose **Try a two-boat game**, **Save game** and **Start voyage**. Take Kite. Open a second signed-in window for Petrel, or finish alone. | Light both beacons and recover the chart. Replay a turn while the other boat moves. Make a solo build for offline play. |
| **The last chime** | In media mode, choose **Hear two cuts**. Use **Replay cue** below each picture. Watch the yellow letter box and listen for the first chime. | Which timing makes the box feel alive? Close the pair to [keep a note or ask the crew](first-release.md#hear-two-cuts). |
| **Teach the crew** | In the chime comparison, choose **Review this change**. Pick a timing and keep a private review at source frame 44. | Is it a one-time fix? If it should guide the project, [write your own rule](first-release.md#decide-what-to-teach-the-crew). Replay both edits from the decision. Try a [label](first-release.md#on-screen-labels) on a new version. |
| **Special delivery** | Choose **Animate Wick**. Switch actions, inspect the pivot and pause at a frame. In media mode, choose **Edit the four shots**, save the layout, confirm rights and extract. Review and keep all four in order. Choose **Make a film cut**. | The courier’s game poses also drive a short film. The 12-second cut has separate music and effects. Change their balance. |
| **The night signal** | Choose **Write a playable scene**. Watch the film. Choose Play, skip the opening and answer through the glass. Try lifting the bar instead. | Count the boats at dawn. Change the character’s motive and save two takes. Which lines and consequences should you revisit? [Story lab walkthrough](first-release.md#story-lab) |
| **The last tram** | Choose **Test two characters**. Light the lamp and interrupt the operator. Try again and wait for green, then ring for departure. | Give Ada a call sign. Can Kit recall it? Try leaving the platform while someone speaks. Save the pair for a [private character test](first-release.md#test-two-characters) and a playable offline copy. |
| **Reconstruct from photos** | With the host’s permission, [set up the optional local tools](first-release.md#reconstruct-from-photos). In **Build a place**, name a private photo set and make the Tide Room practice views. | Check cameras, inspect coverage and [test a new angle](first-release.md#test-a-new-angle) between photos 11 and 12. Train a draft on a compatible GPU and compare that extra view. Choose [Mark a floor & walk](first-release.md#mark-a-floor-and-walk), try the lamp marks and check the layout. For an interior, [trace furniture](first-release.md#trace-furniture-in-an-interior). In Walk, compare the camera and eye level. Keep the photo lens and tilt to try a move down to the player. Switch between Geometry and Photo model. Pause Film and walk from that frame. |
| **Catch a bad camera match** | With the original practice set in order, [compare a measurement](first-release.md#check-a-distance) before training. Try the lamp bases. | Ask how close the two lengths need to be. Nudge one mark and see what changes. Save a private check and review what the crew will receive. |
| **Photo to 3D** | With the host's permission, [set up photo depth](first-release.md#make-a-splat-from-one-photograph), then open **Splat camera → Make from a photo**. | Bring in a cleared photo, compare the depth map and check an edge during the eight-second move. Keep the Gaussian PLY and list what another angle must show. |
| **The Orrery** | Open [Splat camera](first-release.md#splat-camera) in a project's Content Studio. Preview the 12-second move. Look for the moon passing across the sun. | Save a pass, pin a note on frame 127 and change the camera in a copy. Which version keeps the clearest silhouette? Approve the picture and [listen to the camera walk](first-release.md#listen-to-the-camera-walk). |
| **Build a place** | Use [Build a place](first-release.md#build-a-place) to enter a position locally. With permission, scout in Earth or Street View and search independently licensed photos by location or subject. | Collect the street view you own, both sides of an entrance and a room. Identify missing measurements and keep their sources private. |
| **The Tide Room** | Choose **Walk The Tide Room**. At frame 38 [tap the bench through the left window](first-release.md#direct-a-move-in-the-shot). Try a move and turn. Compare the close-ups. Play the shot and choose **Walk from here**. | In [Layout & walk](first-release.md#layout-and-walk) try [a 20% wider door](first-release.md#compare-one-width-change). Ask the crew and compare the original, changed and restored revisions. |
| **Lantern court** | [Match the front door](first-release.md#connect-two-spaces) of The Tide Room to the practice court. Cross from court to reading room in Film, take control before the entrance and walk the last few metres. Undo or save the new version. |
| **Step into a saved movie** | In The Tide Room or Lantern court choose **Film → Make a movie** in media mode. Include footsteps, render and stop just inside the door. | [Open the same frame](first-release.md#film-a-walk-and-review-one-frame) and walk the rest. Draft a question for the handoff crew. Keep the MP4 and credits together. |
| **Build the set together** | Choose [Linked set · Blender](first-release.md#build-a-linked-blender-set) in The Tide Room. Draft a question for the four specialists. With Blender configured, open the downloaded `native/Inspect.html` and find bench-1 in the shot. | Move one bench in a copy of Props.blend, check the wire shape and reopen Stage.blend. The game still uses the original plan. |
| **Return a prop** | [Move and turn the bench](first-release.md#bring-a-prop-back-from-blender) in a fresh copy of the linked set. Choose **Bring back a prop**. Compare frame 38 through the left window. | Mark a detail. Check the route, keep the placement, export the new version and walk it. Restore the original as another revision. The GLB stays on your device. |
| **Look behind you** | In a fitted photo layout with a camera move, [check both directions](first-release.md#check-both-directions). Compare Film and Look back at the weakest frame. | Turn around in Walk. Save a private shot list and draft a crew question. Explain what another angle could reveal and what the counts cannot prove. |
| **A photographic crossing** | [Match two trained models](first-release.md#line-up-two-photo-models) with measured floors. Check the door from both sides, the view behind you and the geometry that stops the player. Include a model only after checking permissions and credits. |
| **Bell Hill** | From any project's Content Studio, open [Location scout](first-release.md#location-scout). Preview the route, choose stop 3, then **Walk here**. | Drag to look up. Set the camera here and save a version. Ask the location team how to test both the shot and the walk. Then [step into the film](first-release.md#walkable-shot) and resume it. |
| **Keep a block take** | Open **Block workshop** in Layout & walk. Cut a passage, try it in Walk and compare both rebuilds in **Test speed**. | Save to the project in **Studio**. [Ask the crew or render a movie](first-release.md#save-a-block-take-ask-the-crew-and-render-a-movie) in media mode. Reopen the take from the layout. |
| **Rehearse a demo** | In a game, choose **Marketing → Steam review** and try the fictional example. Inspect the two kinds of player-facing generation. | Save a [private review](first-release.md#steam-review). Open the crew draft and identify a claim a tester must still prove. No Steam account is needed for planning. |
| **Meet your crew** | Explore departments. Open a project’s Canvas, Library and Content Studio. Open **Guide** and try **Show me where**. | Find who would own a change, who checks it and what the creator will see. |

Stop the server with Ctrl+C. Rerunning the same tour in the same checkout reopens its projects with a new local address and key. It uses its own ignored `.gamebrain-tour` folder. Automatic mission dispatch is held. The built-in examples are local exercises. They do not demonstrate that a live model answered.

After opening a few examples, try [**Studio floor**](first-release.md#studio-floor). Pick Breakwater’s room to play its latest local build. A name below a room opens that task. Select **Team** to meet a new specialist or **Canvas** to continue a conversation. **List view** returns to search.

## Start your own production

For a multi-team production, use the [Producer room and production sheets](first-release.md#coordinate-departments). Keep the creator’s directions distinct from references. Check the saved version before forwarding a field.

If the creator supplies a roster, open **Team → Assemble a crew**. Check the matched lines and exclusions. Offer related specialists for distinct needs and name their deliverables. Put only the intended shared request in the brief. Save privately before opening a Producer room. A saved council preference records an intention to review selected work later.

Ask for a specific outcome in **Team lineups**. In **Team match**, inspect the proposed specialists and combine the relevant teams. Preserve the creator’s target platforms and any excluded roles. For a disagreement, [compare selected fields in Crew replies](first-release.md#compare-work-across-departments) and nominate exactly one editable detail. Check the proposed correction with the creator and keep the original.

Keep the tour for experiments. For a separate working Studio follow [Development](../README.md#development). A regular `npm start` uses your configured Studio state or the default `.gamebrain` folder. Never point a fresh demo at someone else’s database or credentials. Back up your working database and managed Library together.

1. **Pitch one experience.** In Studio, write what the audience should feel, see or do. Choose **Explore this idea**. Keep the full vision in the brief. Choose a film, a game or an interactive version.
2. **Give one decision to the crew.** Start with a concrete question. “Can the audience spot the last rescue flare without an arrow?” Ask the Lighting Artist for an approach, the Gameplay Designer for a fair test and QA to watch the first attempt. Separate a requested task from a completed handoff. Review the evidence.
3. **Confirm the tools.** Check [the integration record](production-connections.md) against the actual host. Use [provider instructions](production-connections.md#specialist-accounts) with your own signed-in clients if you want live specialists. A listed model or detected client does not prove a working subscription. Confirm one small authorized reply. Keep new projects in mission approval mode while learning.
4. **Finish a private version.** Save a build, cut or campaign draft. Compare one variable, record what changed, keep the earlier revision and reopen the result. Plan a private test, an export and a release decision separately. Never put private notes, keys or unpublished work in a public issue.

Try [**Crew responsibilities**](first-release.md#crew-responsibilities) on the project. Give the Game Systems Lead a local file check on Breakwater and decide how you will test the first rescue yourself. Use the confirmed build link. Checks and mission execution have separate controls.

Then [brief two leads](first-release.md#brief-two-leads) using one thing you saw and one correction. Rehearse both roles without signing in. If you request real agent replies later, inspect their destinations and compare each proposal against the same check.

To try a hands-on improvement, use [Revision rounds](first-release.md#revision-rounds) in Workbench. Pick a strength you want to keep. Make a separate version, try the same actions on both and compare what happened before choosing a favorite.

With `--media`, turn a private [playtest into a trailer](first-release.md#make-a-playtest-trailer). Record one decisive moment or upload a short clip. Try a hook, a cutaway and the local score. Review the trailer team’s draft question and download the result. Keep it private.

## What exists and what we’re working toward

The current studio includes private projects, Canvas discussions, a [department and specialist directory](specialist-roster.md), mission review, reusable Library assets, storyboards, 3D camera rehearsals, recording edits, playable builds, revision checks, release preparation and a discovery catalog. Read the [production walkthroughs](first-release.md) to see which steps require local tools, approved workers or external services.

The goal is a single game and film studio for any engine, platform, style or scale. That includes PC, Steam, phones, consoles, AR, large online worlds, cinematic stories and advertising. An engine export is one step. A native launch, real-device performance, online capacity and a store release each need their own evidence. [Studio direction](studio-direction.md) explains how the teams should work and how the filmmaking tools fit together.

If you are testing for the team, send the commit, operating system, browser, the first action you expected, what actually happened and a short reproduction. Note the point where an explanation helped or a control got in the way. Omit credentials and personal project material.

For a hands-on build in the tour, [change one rescue setting](first-release.md#build-and-test-a-copy). Show both playable versions and explain what the automated pilots measured. Let the person playing make the final call.

When the same approach improves two distinct original projects, [teach the specialist](first-release.md#teach-a-specialist-a-technique). Keep the guide general. Review the text and model destination with the creator before assigning it.
