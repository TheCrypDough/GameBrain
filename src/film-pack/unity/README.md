# Return to play in Unity

This editable desktop project targets Unity EDITOR_VERSION. It carries the events, converted movies, caption text and return hints from one saved selection. Review them before sharing.

## Try it first

1. Extract the ZIP. In Unity Hub add the `project` folder. Let the video and audio imports finish.
2. Choose **GameBrain → Open Film Player**. The command checks imports, offers to save existing work and creates the demo scene once. You can also run **GameBrain → Check Film Assets** on its own.
3. Press Play. Pick a scene, watch the ending and press **Take a step**. Try again with **Skip**. The marker should advance after either exit. Listen for the cue, try mute and check the text alone.
4. Use the controls on screen or press P to pause, M to mute, C for captions and Escape to skip. Check the actual desktop build as well as the Editor. The demo scene is in `Assets/Demo`.

## Hook up your own game

Copy just `project/Assets/GameBrainFilm` into the game's Assets directory. Keep one copy of its Resources folder and one active `GameBrainCinema` component. The demo, editor commands and project settings are separate. Keep the built-in video, audio, IMGUI and JSON serialization modules enabled. Use a camera with a single active AudioListener.

Choose an exact, case-sensitive event name from `Resources/GameBrainFilm/events.json`. Commit the game action **once** before triggering the film. Both exits continue from that committed state. For example, assign the cinema in the Inspector on your existing component and replace the example event with a name from the file.

```csharp
[SerializeField] GameBrain.Film.GameBrainCinema cinema;
bool waiting;

void AfterDoorOpened()
{
    if (waiting || cinema.BlocksInput) return;
    waiting = true;
    var start = cinema.TryPlay("Door.Opened", exit => {
        waiting = false;
        Debug.Log("Control returned after " + exit);
    });
    if (start != GameBrain.Film.FilmStart.Accepted) waiting = false;
}
```

- Only an accepted call invokes the callback. It runs once on Ended, Skipped or Error, possibly before TryPlay returns on a missing clip. Busy, Unbound and Unavailable leave playback alone. Do not queue another event until the next frame.
- Gate your own action handlers and movement with `if (cinema.BlocksInput) return;`, including Update and FixedUpdate. Suspend local AI, simulation, competing HUD and input actions in your game as appropriate. The overlay restores the prior cursor state and blocks through the release frame. It does not change global time, stop physics or pause a network server.
- Call `cinema.SetMute(true)` to start muted and `cinema.ClearCue()` to hide a hint after the first move. `cinema.Skip()` and `cinema.TogglePause()` are available to your own input system. The unscaled player releases a failed or stalled load after 12 seconds without progress. Disabling it during playback also returns Error.
- Clips share one numbered file per saved source. Captions are plain text in milliseconds. Use fonts that cover the language of the text. The local FFmpeg export uses VP8 with Vorbis for clips with audio. Verify codecs, caption layout and first input on your target. This kit targets desktop, with no mobile or Web build settings.

[Unity video file compatibility](https://docs.unity3d.com/6000.0/Documentation/Manual/VideoSources-FileCompatibility.html) · [VideoPlayer](https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/video/videoplayer)
