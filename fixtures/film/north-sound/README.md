# North Sound

Three boats, two lights. Can the audience work out which boat is in trouble before Mina finishes her radio call?

[harbor.py](harbor.py) makes an original, editable Blender scene for [Weather Signal](../../three/). The trawlers ride a shared wave field. A 41 mm camera moves past a dock post, revealing a dark mast. Everything is built inside Blender, including the rain, lamps and coastline.

## Make the scene

Run from the repository root with Blender 5.3.1 on the path. Use a fresh destination inside your configured Library source directory. The script refuses to replace an existing file.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python fixtures/film/north-sound/harbor.py -- "North Sound.blend"
```

1. Import and pin the .blend in your Studio project. In **Content Studio → Blender shots**, render frames 1–72 in landscape. Leave the default camera selected. The full 720p CPU render can take tens of minutes. For a quick look, request only frame 72.
2. Open **Direct this shot** on the full render. Describe the three trawlers and the storm. For the opening picture, write “Two warm lamps flank a black post. Behind it the red trawler’s mast is hidden.” For the final picture, write “The post reaches the left edge. A dark mast stands between two warm lamps.”
3. Rehearse four seconds with a hold at the end. Scrub to frame 37. The post covers the left lamp even though it stays lit. On frame 72 the mast is between the two lit lamps. Count the lights here. The final 24 frames give the audience one second to decide.
4. Pin the silent rehearsal, add it to a four-second cut and choose 24 fps. Try [a voice audition](../../../docs/first-release.md#voice-takes-and-narration) with “Three boats out. I count two lights.” Use the take you prefer for narration. Layer four seconds of rain under the line, then ring a single bell at 2.791 seconds. For a game, let the bell signal the moment to act.

5. Add a caption for the spoken line and render the cut. Choose **Use in game → Make a playable clue**. Ask “Which trawler has lost its mast light?” Describe the lit lamps at either end and the red boat between them. Put the right answer, “Red · middle”, on channel 7. Try two wrong answers before you send the three pulses that guide everyone home. [Radio game guide](../../../docs/first-release.md#make-a-playable-clue)

The checked exercise used local eSpeak NG for a scratch reading and Earshot for the rain and bell. The choice of voice, lighting and timing is a creative starting point. No account or paid generation is needed. [Shot direction guide](../../../docs/first-release.md#direct-a-blender-shot)
