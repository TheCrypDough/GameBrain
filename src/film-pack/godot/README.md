# Saved scenes in Godot

Import `project.godot` in the desktop Godot 4 editor. Run the project. Select an event, play its movie, then press **Take a step**. The marker moves when the game receives input. Do this once after watching and once after Skip. The two checks reset when you close this demo.

## Bring the player into a game

Copy the complete `GameBrainFilm` folder to your project root. The demo and its project settings stay behind. Use a single instance in your game scene. The player pauses the local scene tree while the movie runs. This suits a single-player scene. In multiplayer, server time and other players need their own plan.

```gdscript
var films := preload("res://GameBrainFilm/Player.gd").new()

func _ready() -> void:
    add_child(films)

func after_action(event_name: String) -> String:
    var outcome: String = await films.play(event_name)
    return outcome
```

1. Use the exact name from `GameBrainFilm/events.json`. Commit the game action once before calling `await after_action(event_name)`. Wait for one event before starting another.
2. On `ended` or `skipped`, allow the same next action. A missing event gives `unbound`. A paused tree or another movie gives `busy`. If a clip cannot open, `error` lets the game offer a fallback. Keep this player in the tree until it returns. Use `queue_free()` for disposal so the current input callback can finish.
3. Keep gameplay nodes pausable. Block your own always-running input handlers while `films.playing` is true. If you normally capture the mouse, the player releases it during the movie and restores capture unless the window lost focus.
4. Use P to pause, M to mute film and return sound, C to show or hide timed text and Escape to skip. The B button on a gamepad also skips. Add a font with the right glyphs for your audience.
5. Include the scene folder, every OGV and WAV, and `GameBrainFilm/events.json` in your build. For the JSON, set the non-resource inclusion filter to `GameBrainFilm/events.json` or mark the file to be kept. Test the exported build on the target. [Godot export settings](https://docs.godotengine.org/en/stable/tutorials/export/exporting_projects.html)

The Ogg Theora clips are local playback copies. Caption arrays give start and end in milliseconds followed by plain text. Test timing again after replacing a clip. Check sharing rights and credits. [Godot video playback](https://docs.godotengine.org/en/stable/tutorials/animation/playing_videos.html)
