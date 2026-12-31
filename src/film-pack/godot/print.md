# Play a moving print in Godot

Import `project.godot` and play the scene. Press **Play movie**. Pause with **P**. Tap a painted area or use the action button, **F** or gamepad X while ink is visible. A transparent hole, covered paint or a missing frame cannot be used. The example resumes the game on a different path after each outcome. Take a step to check that control is back.

## Use this scene in your game

Copy the whole **GameBrainFilm** folder, including the OGV clips and `events.json`. Include JSON files in your export filters. Add the player once to the active scene.

```gdscript
var films := preload("res://GameBrainFilm/PrintedChoice.gd").new()

func _ready() -> void:
    add_child(films)

func enter_scene() -> void:
    var result := await films.play_choice()
    if result.reason in ["ended", "skipped"]:
        follow_path(result.choice)  # Your game applies the result once.
```

**S** passes during the opening and skips the ending once a path is chosen. The result is **found** with event **Found** or **missed** with event **Passed**. An ending without footage shows the outcome over a five-second silent background. **Exit movie**, Escape or gamepad B cancels without committing. Check the files for **error**. A second call while running or paused returns **busy**.

The original frame clock and the fitted screen rectangle map taps to the visible ink. Rebuild in Studio if you edit the timing or framing. The folder contains audience-facing footage, any sound, the question, both results and touch areas. Check all of them before sharing.

The following notes cover individual film events.
