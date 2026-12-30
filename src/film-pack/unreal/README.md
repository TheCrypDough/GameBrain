# Try your film events in Unreal

This source kit targets desktop Unreal Engine EDITOR_VERSION and the WebM Media player. The example and the reusable runtime plugin are separate. Use the example first. Film, caption text, event names and hints are visible to anyone with the package.

## Run the demo

1. Extract to a short path. Generate project files for `project/FilmDemo.uproject` with the matching C++ tools installed. Build `FilmDemoEditor` in Development Editor for your desktop target.
2. Open the project with **GameBrain Film** and **WebM Media Player** enabled. The default map is Engine Entry. Press Play. The demo uses a local HUD with a visible mouse cursor.
3. Pick an event. Check the picture, sound and caption timing. Watch through the last frame, then click **Take a step**. Try it again using **Skip**. Compare the marker and step count. Try mute, pause and captions.
4. Repeat in a packaged game. Confirm the plugin's `Resources/Scenes` files are staged loose. Check **Ended** or **Skipped** in the report. **Playback error** returns control too, and indicates a failed media check.

## Add it to an existing game

Copy just `project/Plugins/GameBrainFilm` to `Plugins/GameBrainFilm` directly inside your project root. Keep the folder name. Enable both plugins and rebuild with your C++ toolchain. No global game mode, map or input bindings are supplied by the plugin.

1. Add a **Game Brain Cinema** component to your local HUD or player controller. Read **Film Names** for a list of exact, case-sensitive event names. A native example is in `Source/FilmDemo/FilmDemo.cpp`.
2. From the HUD's **Receive Draw HUD** call **Draw Film** last with the HUD and the supplied width and height. Pass **Receive Hit Box Click** to **Film Click** and stop routing that click if it returns true. Enable cursor and clicks while using these controls. Alternatively bind **Skip**, **Toggle Pause**, **Show Captions** and **Set Muted** to your game controls.
3. Bind **On Film Returned** once before playing. Commit the gameplay change first. Call **Try Play** with the saved name. Only **Accepted** sends a return, once per presentation. It can arrive before the call returns if opening a movie fails. Busy, Unbound and Unavailable leave the current presentation alone.
4. Gate local input, your competing HUD and simulation while **Blocks Input** is true. It includes the frame that ends the film. Resume on the next frame. Use **Clear Cue** on the first action to dismiss the hint early. The host controls cursor capture, physics, AI, pause policy and multiplayer synchronization.
5. Keep the component active and ticking. Normal completion, Skip, a decoder error, a 12-second stall and EndPlay all release an accepted presentation. The film uses its own pause control. The plugin never replays a quest action.

`Resources/Scenes/events.json` contains a numbered clip per source and caption timings in milliseconds. Movies are VP8 WebM, with Vorbis when the original has audio. A sound hint includes a readable label and a short 24 kHz mono signed 16-bit little-endian PCM file. Runtime dependencies keep the resources outside the pak for the desktop decoder. A movie, a hint and the first input after both exits need a real Editor and packaged target check. Test language fonts and long lines in your game.

[Media playback and platform choices](https://dev.epicgames.com/documentation/unreal-engine/media-asset-reference-for-unreal-engine) · [OpenFile](https://dev.epicgames.com/documentation/unreal-engine/API/Runtime/MediaAssets/UMediaPlayer/OpenFile)
