# One turn

An original short for the [private tour](../../docs/agent-quickstart.md#try-one-story-three-ways), adapted from the first chapter of [A Borrowed Hour](../manuscript/short-story.mjs). Mara has spent twenty years winding a tide clock to bring her father's ferry home. This time someone turns the key from the other side.

## Watch once, then direct

Choose **Direct the opening → Watch**. In shot 3 compare F183, F199 and F204. Who moves first? **Show directions here** pauses on the exact frame. Listen again without looking. Can you tell what happened?

| Frames at 24 fps | Shot | Sound |
| --- | --- | --- |
| 0–71 | The last tick | Clocks fall silent. The red hand fails twice. |
| 72–167 | How tall she got | The ferry bell rings at F114. |
| 168–227 | The other hand | The key turns, then scrapes a ring. |

Playback, frame stepping, captions and **Save example film** need only the Studio host and your browser. With media enabled use **Rehearsal MP4 → Try the miniature film → Use all three shots**. This pins one copy in your tour Library. Undo restores the previous draft. Keep sound on shot 3 to hear the key. Compare that with the [second chapter](../pier/README.md), where the cut to silence is intentional.

## Open the room in Blender

Run `npm run tour -- --media --blender` on a host with FFmpeg, ffprobe and Blender. Under the example film choose **Get Blender set**. The host builds the room on demand from [scene.py](scene.py) and the shared [miniature tools](../pier/scene.py). A phone can request the ZIP. Editing and rendering need the workstation.

Extract into a new folder. Open **One turn.blend**. Make changes in a copy. **Start here.md** explains how to reframe the third shot, move a wrist or a finger, and try the result as a still or a movie in Studio. **Sound.vtt** lists the cues. The movie is packed only as the sound strip. The picture comes from editable geometry, lights and three animated cameras in one room.

## Reproduce the cut

The only binary in this directory, `miniature.mp4`, is the 1280 × 720 H.264 screening copy with stereo 48 kHz AAC. [miniature.mjs](miniature.mjs) pins all 5,631,283 bytes and their SHA-256. The [tour](../../test/first-session.test.mjs) and [set](../../test/pier.test.mjs) tests cover private access, editing, recovery and opening the project away from the source.

Blender 5.3.1 rendered the original 1920 × 1080 frames. GameBrain generated the effects locally with [Earshot](https://github.com/Leonxlnx/earshot/tree/7a7f7c5c70d4a763a1eca4b3666af7c77e313f97) and mixed them in FFmpeg. No outside footage, voices, music or personal writing are part of this example.

From the checkout, choose new output folders outside it. This builds the editable set and three half-size stills. Use both scripts in the order shown. The first clears workstation folder history before saving.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python src/blender/private-scene.py --python src/tide-clock/scene.py -- --out ../Clock --draft --samples 8 --frames 38 114 199
```

For a new mix, put Earshot and FFmpeg on PATH or set `GAMEBRAIN_EARSHOT` to the absolute Earshot executable. [sounds.json](sounds.json) names nine effects and their seeds. [mix.mjs](mix.mjs) keeps the stems and times each cue in whole frames. The resulting WAV has 456,000 stereo frames at 48 kHz. Use `--mix` only with that format. This full render can take a while and requires space for 228 PNGs. Add `--optix` on a compatible host to render with the GPU.

```sh
node src/tide-clock/mix.mjs ../Foley
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python src/blender/private-scene.py --python src/tide-clock/scene.py -- --out ../Cut --mix "../Foley/One turn.wav" --render
ffmpeg -n -framerate 24 -start_number 0 -i ../Cut/F%03d.png -i "../Foley/One turn.wav" -map 0:v -map 1:a -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -video_track_timescale 24000 -force_key_frames 0,3,7 -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart -map_metadata -1 "../One turn.mp4"
```

Check for cuts at 3 and 7 seconds and a total runtime of 9.5 seconds. Renders can differ across devices. Keep new work in separate files so the built-in film and its original timing stay intact.
