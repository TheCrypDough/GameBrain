extends SceneTree

# This control consumes the skip gesture. It deliberately shares a binding
# with the next scene so that a held key can be compared with a fresh one.
class FilmOverlay extends Control:
    var skips := 0

    func _gui_input(event):
        if event.is_action_pressed(&"second_bell"):
            skips += 1
            accept_event()
            hide()


class PlayScene extends Node:
    var presses := 0

    func _unhandled_input(event):
        if event.is_action_pressed(&"second_bell"):
            presses += 1


const ACTION := &"second_bell"
var overlay := FilmOverlay.new()
var game := PlayScene.new()


func _initialize():
    call_deferred("run")


func binding(device: String, down: bool):
    if device == "keyboard":
        var key := InputEventKey.new()
        key.keycode = KEY_SPACE
        key.physical_keycode = KEY_SPACE
        key.pressed = down
        return key
    var pad := InputEventJoypadButton.new()
    pad.device = 0
    pad.button_index = JOY_BUTTON_A
    pad.pressed = down
    return pad


func trial(device: String, rapid: bool):
    overlay.show()
    overlay.grab_focus()
    overlay.skips = 0
    game.presses = 0
    await process_frame
    var state := []
    var routed := []
    var turns := []
    var guarded := []
    var armed := false
    var continuous := false
    var fresh := false
    var steps := ["skip", "hold", "retap", "hold", "lift"] if rapid else ["skip", "hold", "release", "press", "lift"]
    for step in steps:
        if step == "retap":
            # Two simulated event deliveries between samples of the global state.
            Input.parse_input_event(binding(device, false))
            Input.parse_input_event(binding(device, true))
            Input.flush_buffered_events()
        elif step != "hold":
            Input.parse_input_event(binding(device, step in ["skip", "press"]))
            Input.flush_buffered_events()
        await process_frame
        var down := Input.is_action_pressed(ACTION)
        if not overlay.visible:
            if not down:
                armed = true
            if down and not continuous:
                turns.append(step)
                continuous = true
            if down and armed and not fresh:
                guarded.append(step)
                fresh = true
        state.append(down)
        routed.append(game.presses)
    return {"device": device, "rapid": rapid, "skips": overlay.skips, "global": state, "unhandled": routed, "poll": turns, "wait": guarded}


func run():
    InputMap.add_action(ACTION)
    InputMap.action_add_event(ACTION, binding("keyboard", false))
    InputMap.action_add_event(ACTION, binding("gamepad", false))
    root.add_child(game)
    root.add_child(overlay)
    overlay.focus_mode = Control.FOCUS_ALL
    overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    var trials := []
    for device in ["keyboard", "gamepad"]:
        for rapid in [false, true]:
            trials.append(await trial(device, rapid))
    InputMap.erase_action(ACTION)
    print("GAMEBRAIN_HANDOFF ", JSON.stringify(trials))
    quit()
