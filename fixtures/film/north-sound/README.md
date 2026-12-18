# North Sound

Three boats, two lights. Can the audience work out which boat is in trouble before Mina finishes her radio call?

[harbor.py](harbor.py) makes an original, editable Blender scene for [Weather Signal](../../three/). The trawlers ride a shared wave field. A 41 mm camera moves past a dock post, revealing a dark mast. Everything is built inside Blender, including the rain, lamps and coastline.

## Make the scene

Run from the repository root with Blender 5.3.1 on the path. Use a fresh destination inside your configured Library source directory. The script refuses to replace an existing file.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python src/blender/private-scene.py --python fixtures/film/north-sound/harbor.py -- "North Sound.blend"
```

1. Import and pin the .blend in your Studio project. In **Content Studio → Blender shots**, render frames 1–72 in landscape. Leave the default camera selected. The full 720p CPU render can take tens of minutes. For a quick look, request only frame 72.
2. Open **Direct this shot** on the full render. Describe the three trawlers and the storm. For the opening picture, write “Two warm lamps flank a black post. Behind it the red trawler’s mast is hidden.” For the final picture, write “The post reaches the left edge. A dark mast stands between two warm lamps.”
3. Rehearse four seconds with a hold at the end. Scrub to frame 37. The post covers the left lamp even though it stays lit. On frame 72 the mast is between the two lit lamps. Count the lights here. The final 24 frames give the audience one second to decide.
4. Pin the silent rehearsal, add it to a four-second cut and choose 24 fps. Try [a voice audition](../../../docs/first-release.md#voice-takes-and-narration) with “Three boats out. I count two lights.” Use the take you prefer for narration. Layer four seconds of rain under the line, then ring a single bell at 2.791 seconds. For a game, let the bell signal the moment to act.

5. Add a caption for the spoken line and render the cut. Choose **Use in game → Make a playable clue**. Ask “Which trawler has lost its mast light?” Describe the lit lamps at either end and the red boat between them. Put the right answer, “Red · middle”, on channel 7. Try two wrong answers before you send the three pulses that guide everyone home. [Radio game guide](../../../docs/first-release.md#make-a-playable-clue)

The checked exercise used local eSpeak NG for a scratch reading and Earshot for the rain and bell. The choice of voice, lighting and timing is a creative starting point. No account or paid generation is needed. [Shot direction guide](../../../docs/first-release.md#direct-a-blender-shot)

## Show the person behind the call

Give Mina a character card, use the line above as her greeting and open [Character studio](../../../docs/first-release.md#character-studio). Start with the storm jacket, side braid and radio headset. Choose **Listen** and the isolated voice. Save the animated GLB and the Blender scene. Check her silhouette from the three saved cameras. Try cutting from her face to the harbor in the pause after “out”. Keep the sound going over the edit.

The [Godot probe](actor-test.gd) checks the known test recording in the automated character suite. It expects a burst of sound at frame 10 and silence at frame 28. A different reading may hit different frames. The timing test also checks a one-frame closure, a rounded vowel and a spread vowel in an eight-track GLB. In Godot, use [generate_scene(state, 24.0)](https://docs.godotengine.org/en/stable/classes/class_gltfdocument.html#class-gltfdocument-method-generate-scene) to keep the original keys. The default 30 fps softened the closure in this test.

## The Third Ring

Try the same harbor as a conversation. Mina and her brother used to answer each other across the inlet. Then he disappeared.

1. Give Mina a navy bridge coat and her radio headset. Rehearse a listening gesture, then a searching glance. In [Character studio](../../../docs/first-release.md#character-studio) choose **Write my own replies**, or direct the [Casting room](../../../docs/first-release.md#casting-room) and revise the proposed script.
2. Let the player ask, “How many times did it ring?” Mina listens. “Three. My brother and I always stopped at two.” Now try “I’ll ring once more.” She looks around. “Elias, don’t. That bell is under water.”
3. Save the design. For the optional opening film, cut from three seconds of her close-up to three seconds of the harbor. Put her greeting over the close-up. Leave rain under the cut and ring the bell twice in quick succession. Wait just long enough for the listener to think the signal is over. Ring it once more. Caption all three sounds.
4. Choose [Make this conversation playable](../../../docs/first-release.md#playable-conversation). Set the harbor at dusk. Try the opening once with sound and once using the caption text. Can someone who reads the opening still tell why the last ring matters?

### Recreate the bell cue

In [Sound effects](../../../docs/first-release.md#local-sound-effects-with-earshot), try **Distant signal** with seed 72, then **The water answers** with seed 127. The local Earshot 1.0.0 takes ran for 3.035 and 3.023 seconds, longer than the 2.4 seconds requested. Pin both and use just the start of each. In the six-second cut, keep the bright note louder for the first two rings. Reverse that balance on the third. Compare the result with an even rhythm.

| Sound | Start on timeline (s) | Length (s) | Level | Fade out (s) |
| --- | ---: | ---: | ---: | ---: |
| Distant signal | 2.950 | 0.720 | 44% | 0.232 |
| The water answers | 2.960 | 0.745 | 17% | 0.295 |
| Distant signal | 3.540 | 0.860 | 51% | 0.275 |
| The water answers | 3.550 | 0.875 | 20% | 0.342 |
| Distant signal | 4.710 | 1.170 | 28% | 0.460 |
| The water answers | 4.720 | 1.280 | 55% | 0.500 |

Caption the first pair together from 2.950 to 4.220 seconds. Leave a gap before the answer at 4.710 seconds. The remaining two cue slots can carry rain with a short crossfade under the edit.

## Test a camera cut in Godot

A player jumps from the first dock to the second. The camera should keep its normal tracking on a walk and cut instantly on a teleport. Which node needs the reset?

The [small test scene](pier/camera.gd) measures three real Camera3D positions. Each camera follows a Node3D using its interpolated transform. The camera itself has automatic interpolation disabled. The target moves one meter on a walk, then 40 meters in a single teleport. At ten physics ticks per second and 60 display samples per second we get six samples per tick.

From the repository root with Godot 4.8 on the path, run

```sh
godot --headless --fixed-fps 60 --path fixtures/film/north-sound/pier --script res://camera.gd
```

Read the `PIER` line in order. Each `walk` row should have five intermediate positions and end at 1. In the first two `cut` rows five samples cross the gap. In the third all six positions should equal 41. Remove the reset after moving the target to bring back the sweep. Resetting the camera alone has no effect here because it reads the same interpolated target each frame.

This measures transforms on a synthetic rig. Rendered pixels, other camera hierarchies and your game need their own checks. See the [Godot 4.8 interpolation guide](https://docs.godotengine.org/en/4.8/tutorials/physics/interpolation/physics_interpolation_quick_start_guide.html) and [interpolated transforms](https://docs.godotengine.org/en/4.8/classes/class_node3d.html#class-node3d-method-get-global-transform-interpolated).

## Watch and play The Spare Set

In a private project's team, open **Film Director** and choose **The Spare Set · Watch or play**. Watch once. Play it again, turn around and describe what changed. Try staying at the window. Do the two sounds tell a different story when you see their source? Try with captions and the sound off. At the end, **Review with the crew** offers eight different practice questions. These describe your settings. You supply what you actually noticed.

The Watch version holds on the desk for 336 frames at 24 fps. Play accepts one choice on frames 96 through 191. The radio speaks at frame 60 and the answer starts at 254 in both. **No time limit** holds at 191. A timeout and choosing to stay have different records even though they show the same view. A reduced-motion turn cuts instead of panning.

**Download offline scene** saves one HTML file containing the performance, player and questions. Use a browser with WebGL 2. To also make a 720p film and matching WebVTT captions, run the following from the repository root with dependencies installed, FFmpeg on the path and `GAMEBRAIN_TEST_CHROMIUM` pointing to Chrome or Chromium. Choose a new output directory.

```sh
node fixtures/film/north-sound/spare-set.mjs north-sound-export
```

The [radio performance](../../../src/cast/spare-wait.wav) is the one retained source recording. It is the original synthetic line “Wait.” in a 24 kHz mono PCM WAV. It keeps the offline player and the film in sync. To audition it again, use the [local Kokoro setup](../../../docs/first-release.md#local-kokoro-cast) with `af_bella` at speed `0.80`, including the full stop. The exact take is pinned in the scene test. See the [Apache 2.0 model card](https://huggingface.co/hexgrad/Kokoro-82M). The rain, score, set, lighting and camera are built in [the scene modules](../../../src/cast/spare-stage.mjs). No external artwork, project data or account goes into the export.
