# Last Train · The bell

A three-second editing exercise for a filmmaker or a game designer. A suitcase sits on the platform as the train leaves. Do we notice the bag because a bell rings, or hear the bell after we have spotted it?

## Make the picture

1. Start a private film project. Follow [Practice framing with Last Train](../../../docs/first-release.md#practice-framing-with-last-train) to create the editable [station](../../../src/blender/station.py) and a four-frame study.
2. In **Blender shots**, select the same pinned scene. Set the scene to `Scene` and the camera to `Platform camera`. Choose landscape, first frame 1 and last frame 72. Draft the render mission and approve it. This longer render can take several minutes on the CPU.
3. Pin the resulting MP4 to Library. Put the full clip in a landscape cut, from 0 through 3 seconds. Select 24 fps. Blender starts numbering at 1 in this scene. The first picture on the listening room clock is frame 0.

## Make a mix

Use [Sound effects](../../../docs/first-release.md#local-sound-effects-with-earshot) to make these two local takes. Listen and pin each one. In the cut, add them as sound effects. The source trim, cue start and fades below are in seconds.

| Sound description | Seed | Request | Source trim | Cue start | Level | Fade in | Fade out |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| rain on a tin roof | 8 | 4 | 0–3 | 0 | 24% | 0.12 | 0.25 |
| a small brass bell | 21 | 2.5 | 0–1.875 | 0.25 | 72% | 0 | 0.09 |

Use the actual length of each recording. The example bell rings for about 1.879 seconds. If your recording is shorter, trim it to fit. Render the cut once.

## Direct the comparison

Open **Listening room → Try a different cue time**. Choose the bell and enter `1` second for B. Leave the rain and the picture alone. Play both. Pause at the moment your eye reaches the suitcase, switch takes there and write down what changed. For example, “I noticed the bag before the bell. Did the pause give me enough time?”

Ask the crew and try the lead’s check. Then watch on mute. If you can still pick out the same moment, the image itself may be doing some of the work. An earlier sound can direct attention. A later one can confirm what the viewer has already noticed.

Use the timing you prefer, return to the cut and render it. To try it in a game, choose **Use in game** on the finished movie. The private comparison keeps both choices available. [Listening room guide](../../../docs/first-release.md#compare-sound-timing) · [Timing and handoff tests](../../../test/listening-room.test.mjs)

## Turn a film prop into a control

Open the [Icon workshop](../../../docs/first-release.md#transparent-icons). Ask for “A brass suitcase to open inventory at a dark station.” At 24 px, compare the Bold and Detailed versions. Have someone who hasn't seen the film try **Open inventory**. Ask what made them choose a symbol. Next, select the map pin and repeat for **Mark a location**.

A familiar prop can remind a viewer of the story. The control still needs to communicate an action to a player who missed the clue. Keep the text label and test the PNG against the actual scene.
