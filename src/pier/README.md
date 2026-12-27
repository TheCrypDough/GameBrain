# One place at the pier

This is the original three-shot miniature for [the private tour](../../docs/agent-quickstart.md#try-one-story-three-ways). It adapts the second chapter of [A Borrowed Hour](../manuscript/short-story.mjs). No external footage, music, voices or personal writing are in the file.

| Frames at 24 fps | Picture | Listen for |
| --- | --- | --- |
| 0–47 | A paper crown turns. The last two letters fit on the back. | The clock and paper |
| 48–119 | Twenty children collect their bags. Look for the six-legged cat on the glass. | A motor, a zipper and a bag dropping |
| 120–155 | Water shows through the red shoes. | Silence |

The only binary here is `miniature.mp4`. It is a 960 × 540, 6.5-second H.264 screening copy with 48 kHz AAC sound, about 1.3 MiB. Its size and digest in [miniature.mjs](miniature.mjs) pin the exact movie served to the signed-in tour. Keep the large frame sequence and the workstation file out of the checkout.

Made for GameBrain in Blender 5.3.1. Sound effects were synthesized locally with [Earshot](https://github.com/Leonxlnx/earshot/tree/7a7f7c5c70d4a763a1eca4b3666af7c77e313f97) and mixed in FFmpeg. [First visit checks](../../test/first-session.test.mjs) cover the approval, byte ranges, captions, stepping, the player’s choice, reload and the written fallback.

## Take the set home

Start the [tour with Blender](../../docs/agent-quickstart.md#run-the-tour-yourself). Choose **Rehearse a playable cut → Watch**. Under the example movie choose **Get Blender set**. The Studio host builds the editable miniature on demand. This needs a local Blender installation on the host. It does not render all 156 frames, start a model, or modify a chapter or Library item.

Unzip into a new folder. **One place at the pier.blend** contains the three sets, the keyed characters and props, the lights, cameras, animated water and packed sound. **Sound.vtt** describes the effects. **Start here.md** is a short lesson.

In Blender, scrub to 121 and then 127. Select camera 03. Move it closer and press F12. Which picture makes the stakes clear? Use **Image → Save As** to keep a PNG. With media enabled in Studio, open **Rehearsal MP4 → Add from this device** to try the picture in shot 3.

## Rebuild from source

The tour uses the [same builder](scene.py). Run these from the repository root with Blender on PATH. Tested on Blender 5.3.1 and 4.4.3. Start a fresh process with the startup flags and both scripts in the order shown. Each command needs a new output directory. The private save hook clears factory workspace paths before saving.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python src/blender/private-scene.py --python src/pier/scene.py -- --out Pier
```

To check a still from each shot, add `--draft --samples 8 --frames 37 76 127` after the output folder. For a full image sequence use `--render` instead. Rendering all 156 pictures takes time and disk space. Keep renders outside the checkout by choosing an output path there. `--optix` is optional on a compatible workstation. The saved project remains CPU-compatible.

### Edit the effects

The default set packs the screening copy as a sound strip. For the original separate effects, use the pinned Earshot version above and FFmpeg on PATH. Set `GAMEBRAIN_EARSHOT` to an absolute executable if needed. No Python packages are installed by these commands.

```sh
node src/pier/mix.mjs Pier-sound
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python src/blender/private-scene.py --python src/pier/scene.py -- --out Pier-remix --mix Pier-sound/Pier.wav
```

[Seven source effects](sounds.json) become eight cues. The [edit](mix.mjs) uses the clock twice and leaves room before frame 120 for the AAC encoder. Listen to the bag drop, then the silence. The WAV has 312,000 stereo sample frames at 48 kHz. The screening copy uses H.264 at 24 fps with 144 kb/s AAC. Native [reopen checks](../../test/pier.test.mjs) use a relocated copy with nothing beside it.
