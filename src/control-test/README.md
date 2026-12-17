# Give control back after the cut

This is a tiny Godot 4 input test. It has no project code, assets, network calls or plug-ins. Run it from this folder with a Godot 4 executable.

```sh
godot --headless --fixed-fps 60 --path . --script res://handoff.gd
```

The same button ends the film and turns the character. The intended behavior is one skip and no turn until the next press. A focused Control handles Skip with `accept_event()`. The receiving Node counts fresh presses in `_unhandled_input`. A poll of global input and an alternate poll that waits for a release run beside it.

Read the JSON line starting with `GAMEBRAIN_HANDOFF`. It covers simulated Space and gamepad A. Each trial samples five times.

| Sample | Regular press | Fast press |
| --- | --- | --- |
| 1 | Press to skip | Press to skip |
| 2 | Keep holding | Keep holding |
| 3 | Release | Release and press between samples |
| 4 | Press again | Keep holding |
| 5 | Let go | Let go |

- `skips` counts accepted presses on the film overlay.
- `global` records Input.is_action_pressed() at each sample.
- `poll` and `wait` name the first turn for each polling method. An empty list means no turn.
- `unhandled` gives the cumulative press count after GUI handling. A correct trace reaches 1 on the fresh press and stays there.

Try a change in a copy. Repeat the original test, then check the real overlay, remapping and physical devices on the target. The fixed simulation step is not a latency benchmark.

[Input](https://docs.godotengine.org/en/4.8/classes/class_input.html) · [GUI event handling](https://docs.godotengine.org/en/4.8/classes/class_control.html)
