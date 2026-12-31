# Return to play in Unity

This editable desktop project targets Unity EDITOR_VERSION. It carries the events, converted movies, caption text and return hints from one saved selection. Review them before sharing.

## Try it first

1. Extract the ZIP. In Unity Hub add the `project` folder. Let the video and audio imports finish.
2. Choose **GameBrain → Open Film Player**. The command checks imports, offers to save existing work and creates the demo scene once. You can also run **GameBrain → Check Film Assets** on its own.
3. Press Play. Pick a scene, watch the ending and press **Take a step**. Try again with **Skip**. The marker should advance after either exit. Listen for the cue, try mute and check the text alone.
4. Use the controls on screen or press P to pause, M to mute, C for captions and Escape to skip. Check the actual desktop build as well as the Editor. The demo scene is in `Assets/Demo`.

## If your movie has a moving choice

The demo shows **Play movie** with two paths. Tap the visible ring or printed ink. You can press F while the target is visible. Use P to pause. Wait or choose **Let it pass** for the other path. S passes or skips the selected ending. X exits without committing. Invoke **Take a step** after returning. The active row shows where your input went.

When `cinema.Catalog.HasChoice` is true use one call for the entire sequence. Gate input and your simulation while `cinema.BlocksInput` is true. A selected ending never releases control in between the two clips.

```csharp
var status = cinema.TryPlayChoice(result => {
    if (result.Committed) FollowPath(result.Choice);  // Supply your game action.
});
if (status != GameBrain.Film.FilmStart.Accepted) Debug.Log(status);
```

- Read `Choice` for `found` or `missed` and `EventName` for `Found` or `Passed`. Only commit on `Ended` or `Skipped`. Keep your previous story state on `Cancelled` or `Error`, even if the return includes a selection. An exit before the choice leaves both strings null.
- Bind your own inputs to `CatchDetail()`, `Skip()` or `CancelChoice()`. `TargetVisible` allows a controller prompt. Retain the clip order and original timing. Negative coordinates in a path mark frames with no ring.
- A printed choice uses a frame of ink instead of a ring. Use the action above the picture or click a painted pixel. For a custom pointer, call `cinema.Catalog.choice.OnInk(seconds, u, v)` with the time and normalized position inside the displayed picture, measured from the top left. Missing frames, transparent holes and hidden paint stay inactive. A text-only ending displays over a silent background for five seconds.
- The following calls play individual films. Use just one presentation at a time. Follow the same pause, input and error rules.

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
