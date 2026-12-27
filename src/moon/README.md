# Thread of Hope

This original 6.875-second miniature is the sound exercise in the [private tour](../../docs/agent-quickstart.md#run-the-tour-yourself). Use **Mix the short film**. You can keep the camera cut and make a third mix. The tour never needs a model, an Earshot installation or Blender to play these shots.

## Take your saved mix into Blender

Start the tour with media and Blender enabled. Choose a saved rehearsal, then **Get Blender set**. The ZIP contains the editable set with the two original sounds packed into it and a short guide. The chosen cue positions and levels travel with the film. An omitted effect becomes a muted strip you can bring back. Changes in the browser draft stay there until you make a rehearsal.

This works for the original picture at its three original cuts. Use the first effect in shot 1, the snip in shot 2 and leave shot 3 quiet. Both HD and Full HD prints are eligible. Other footage, sound edits or personal media stay in the Studio.

## Why these three files travel together

| Source | What it supplies | Placement in the first mix |
| --- | --- | --- |
| `moon.mp4` · 3,540,721 bytes | Silent H.264, 1080 × 1920, 24 fps | Cuts at 0, 30 and 105. End at 165. |
| `thread.wav` · 159,106 bytes | Cotton and paper, stereo 48 kHz PCM | Shot 1, frame 4 at 56% |
| `scissors.wav` · 29,478 bytes | Closing blades, stereo 48 kHz PCM | Shot 2, frame 41 at 85%. The peak lands on film frame 72. |

The alternative leaves out the first sound. Both hold the last shot in silence. [Study](study.mjs) pins file sizes and digests. The Studio prints both versions from these sources, verifies them, then keeps edits separately. Leave the large frame sequence, .blend file and rendered movies out of Git.

A six-specialist OpenBot run with local Qwen2.5 7B proposed the title, intent, shots, timing, cues and comparison. The brief supplied the ending. Codex staged the scene with original models, materials, camera moves and lights in Blender. The sounds were synthesized locally. No third-party footage, music, original manuscript or account data is part of this example.

## Rebuild the scene

Run the command below in a fresh Blender process from the checkout. Keep the startup flags and the two scripts in this order. Choose a **new** output directory each time. Tested with Blender 5.3.1 and 4.4.3. The saved files use the version you build them with.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python src/blender/private-scene.py --python src/moon/scene.py -- --out new-window --frames 29 72 144
```

Open `Thread of Hope.blend` in the new folder. The camera markers use Studio frames starting at zero. The Video Sequencer has two packed sound strips. The builder accepts `--thread 4 28` and `--snip 41 85` in shot-relative frames and percent. A level of zero mutes that track. Use `--render` in place of `--frames 29 72 144` for all 165 PNGs. `--draft` halves the resolution. The original used 40 Cycles samples and `--optix` on a compatible host. An exact pixel match across renderers is not guaranteed.

For a silent tour print, run in the new output folder.

```sh
ffmpeg -nostdin -v error -n -framerate 24 -start_number 0 -i F%03d.png -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -frames:v 165 -an -map_metadata -1 -c:v libx264 -crf 19 -threads 3 -preset slow -color_primaries bt709 -color_trc bt709 -colorspace bt709 -movflags +faststart moon.mp4
```

## Follow the last light

[The two endings](endings.py) extend the original movie. In one, a child stitches the moon back in place. The windows stay bright and the mail boat turns away. In the other, the child lets the moon light a way home for the boat. The town goes dark.

Choose **Thread of Hope → Try both endings** in the [local tour](../../docs/agent-quickstart.md#run-the-tour-yourself) with media enabled. Blender is optional. Nothing is sent to a model. The tour uses a draft from [lantern.mjs](lantern.mjs). Six local specialists proposed the two actions, their consequences and what happens if time runs out. The wording and staging are editable. Try both paths, use **Revise this take** to change the child's last line, then replay it. On your return the tour uses the latest take and the three original films.

Each movie is 1080 × 1920 at 24 fps. Both ending clips below are silent originals. Studio keeps one pin for the picture and three more for the effects, then makes a rehearsal with sound. **Mix the short film** can still be used separately. Returning to either exercise resumes after an interruption. A missing pin or a changed file needs attention before playback.

| Source | Duration | What changes |
| --- | --- | --- |
| `stitch.mp4` | 144 frames | The thread catches the moon and the boat turns. |
| `sky.mp4` | 144 frames | The last light guides the pilot home. |

The exact sizes and digests are in [lantern.mjs](lantern.mjs). To reproduce the silent pictures, render all frames with [endings.py](endings.py). Use the folder for that ending and a new output filename. This example encodes `stitch`. The released frames were rendered with Blender 5.3.1 and OptiX. File bytes can vary by renderer and encoder.

```sh
ffmpeg -n -framerate 24 -start_number 0 -i return/F%03d.png -map 0:v -an -map_metadata -1 -map_chapters -1 -c:v libx264 -threads 3 -preset slow -crf 19 -pix_fmt yuv420p -vf "scale=out_color_matrix=bt709:out_range=tv,setsar=1" -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart stitch.mp4
```

Choose **Edit the three films** and open a saved rehearsal of either ending to get its Blender set. Change an original effect's level or start, or leave the effect out, and print a new rehearsal. **Get Blender set** follows the saved mix. A replacement clip, another sound or a different edit is its own film and cannot use this set shortcut.

### Direct an ending in Blender

The first 24 frames belong to the star. At frame 24 the camera widens to the window. At frame 60 the harbor takes over. The last frame is 143. The pilot, boat, houses, letters, water and both paths are editable geometry and motion. All three sound strips are packed. A zero level mutes a strip without discarding it. The blades and sound controls in the original opening stay independent.

From the source checkout, use a fresh output directory for each set. To check the arrival at the dock, try the last command in place of the second.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python src/blender/private-scene.py --python src/moon/endings.py -- --ending stitch --out return
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python src/blender/private-scene.py --python src/moon/endings.py -- --ending sky --out arrival
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python src/blender/private-scene.py --python src/moon/endings.py -- --ending sky --out arrival-test --draft --frames 60 108 143 --boat 0 65
```

Use `--render` in place of `--draft --frames …` for a full sequence. `--eye`, `--window` and `--boat` each take a frame relative to the shot and an integer level from 0 to 100. OptiX is optional. The default uses the CPU.

| Cue | First frame in ending | What to listen for |
| --- | ---: | --- |
| `stitch-1.wav` and `sky-1.wav` | 0 | The reflection catches on the glass. |
| `stitch-2.wav` and `sky-2.wav` | 24 | Thread tightens, or air enters as the windows go dark. |
| `stitch-3.wav` and `sky-3.wav` | 60 | A receding horn, or the fender touching the dock. |

The six original WAVs are stereo 48 kHz PCM. They total exactly 288,000 samples per channel in each ending. To rebuild them, copy [harbor.json](harbor.json) and [foley.mjs](foley.mjs) into a fresh directory. Use the Earshot revision below with FFmpeg and Node. Keep generated source effects, frame folders, render logs and .blend files out of Git.

```sh
earshot make --spec harbor.json -o . --threads 1
node foley.mjs
```

## Rebuild the two effects

Use [Earshot](https://github.com/Leonxlnx/earshot/tree/7a7f7c5c70d4a763a1eca4b3666af7c77e313f97) and FFmpeg in a fresh folder. Copy [sounds.json](sounds.json) there first. The WAV files are sufficient for normal use.

```sh
earshot make --spec sounds.json -o . --threads 1
ffmpeg -v error -nostdin -n -i turn.wav -i cloth.wav -filter_complex_threads 1 -filter_complex "[0:a]atrim=start_sample=2880:end_sample=30600,asetpts=N/SR/TB,highpass=f=270,lowpass=f=7100,volume=-5dB,afade=d=0.055,afade=t=out:st=0.454:d=0.121[paper];[1:a]highpass=f=170,lowpass=f=4100,volume=-1dB,afade=d=0.045,afade=t=out:st=0.535:d=0.137,adelay=6240S:all=1[cotton];[paper][cotton]amix=inputs=2:normalize=0[out]" -map "[out]" -ar 48000 -ac 2 -c:a pcm_s16le thread.wav
ffmpeg -v error -nostdin -n -i snip3.wav -af "highpass=f=128,lowpass=f=14800,atrim=end_sample=7350,afade=t=in:d=0.042,afade=t=out:st=0.098:d=0.054" -ar 48000 -ac 2 -c:a pcm_s16le scissors.wav
```

If changing a source, compare the result and update the expected sizes and digests in the Studio study and Blender builder together. Keep a copy of earlier project versions and their pinned Library files.
