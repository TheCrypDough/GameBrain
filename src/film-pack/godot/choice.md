# Play your choice in Godot

Import `project.godot` and run the scene. Press **Play movie**. Tap the ring or press **F** while it is visible. **P** pauses on a moment so you can take your time. Watch or skip the ending and take a step on the path that opens. This time wait or choose **Let it pass**. Try **Exit movie** halfway through either path. The last committed position should stay put.

## Put the choice in your game

Copy `GameBrainFilm` as one folder. Use the choice player for this sequence. You can still call `play("Found")` to watch a single scene.

```gdscript
var films := preload("res://GameBrainFilm/Choice.gd").new()

func _ready() -> void:
    add_child(films)

func enter_scene() -> void:
    var result := await films.play_choice()
    if result.reason in ["ended", "skipped"]:
        follow_path(result.choice)  # Your game decides what changes.
```

- An accepted result is `found` with event `Found` or `missed` with event `Passed`. Only commit on `ended` or `skipped`. Exiting gives `cancelled`. A paused game or a second call gives `busy`. Check the clips and `events.json` for `error`.
- Use **S** to pass during the opening or skip the chosen ending. Escape or gamepad B exits the whole movie. Gamepad X catches a visible ring. Keep focus and input in the movie while it runs. The normal game tree pauses once and resumes after the sequence.
- Keep `events.json`, all OGV files and all three scripts together. The choice uses the frame rate and coordinates of the original opening. After changing its timing or framing, rebuild the path in Studio.

The following instructions apply to individual film events. The interactive demo above replaces the event picker.
