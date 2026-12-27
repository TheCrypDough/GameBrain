# One approved cut, with a choice that can carry into another room.
extends "res://scene.gd"

signal requested(kind: String)
signal decided(choice: Dictionary)
signal finished(held: bool)

var managed := false
var notified := false
var ended_once := false
var previous := {}
var context := Label.new()
var endings := HBoxContainer.new()
var replay: Button
var again: Button

func controls():
    super.controls()
    label_in(panel, context, 15, Color("b9e7df"))
    panel.move_child(context, 0)
    context.visible = false
    panel.add_child(endings)
    endings.alignment = BoxContainer.ALIGNMENT_CENTER
    endings.add_theme_constant_override("separation", 8)
    replay = action("Watch my choices", endings)
    again = action("Choose again", endings)
    style_button(replay, true)
    style_button(again, false)
    replay.pressed.connect(start.bind("replay"))
    again.pressed.connect(start.bind("choose"))
    endings.visible = false

func arrange():
    if not is_inside_tree():
        return
    super.arrange()
    context.add_theme_font_size_override("font_size", 14 if compact else 16)
    if replay:
        replay.add_theme_font_size_override("font_size", 14 if compact else 16)
        again.add_theme_font_size_override("font_size", 14 if compact else 16)
        bar.get_child(1).text = "Play" if compact else "Play story"

func start(kind: String):
    if managed:
        requested.emit(kind)
    else:
        super.start(kind)

func enter(kind: String, held: bool, prior: Dictionary, film_choice: String):
    managed = true
    previous = prior
    arrange()
    if not film_choice.is_empty():
        story.film = film_choice
    super.start("play" if kind == "choose" else kind)
    if kind == "choose":
        go_to(int(story.handoff))
    elif held and kind != "ready":
        toggle_pause()

func go_to(requested_frame: int):
    var held := paused
    super.go_to(requested_frame)
    if not managed:
        return
    if not previous.is_empty():
        context.visible = frame < story.handoff or walking
        context.text = previous.action + " · " + previous.value
        if walking and skipped:
            context.text = previous.later
        endings.visible = walking
        replay.visible = false
        again.text = "Change first choice"
        if web_canvas:
            var help_text := "F for film. P to play. K to skip. N for next beat. Space to pause. R to reset."
            web_canvas.setAttribute("aria-description", (context.text + " " if context.visible else "") + help_text + (" C to change the first choice." if walking else ""))
    if not branch.is_empty() and not notified:
        notified = true
        decided.emit({"mode":mode, "branch":branch, "action":story[branch], "skipped":skipped,
            "value":consequence, "later":story[branch + "Later"]})
    if frame == duration() and not ended_once:
        ended_once = true
        finished.emit(held)

func show_ending(can_replay: bool):
    again.text = "Choose again"
    replay.visible = can_replay
    endings.visible = true
    if web_canvas:
        web_canvas.setAttribute("aria-description", "C to choose again. F for film. P to play." + (" W to watch my choices." if can_replay else ""))

func _unhandled_input(event):
    if event is InputEventKey and event.pressed and not event.echo and endings.visible:
        if event.keycode == KEY_C:
            start("choose")
            return
        if event.keycode == KEY_W and replay.visible:
            start("replay")
            return
    super._unhandled_input(event)
