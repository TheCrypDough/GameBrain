# Listen for outcomes to react immediately. Persist only a finished play if
# revisiting the first choice must not write a partial game save.
extends Node

signal outcome(choice: Dictionary)
signal completed(choices: Array)

var routes: Dictionary
var room
var slot := 0
var history: Array = []
var last_play: Array = []
var own_cut := false
var pending := false

func _ready():
    var data = JSON.parse_string(FileAccess.get_file_as_string("res://routes.json"))
    routes = data if data is Dictionary else {}
    if not valid_routes():
        push_error("Check the story destinations in routes.json.")
        return
    begin("ready")
    print("GameBrain linked story ready.")

func valid_routes() -> bool:
    # JSON numbers are floats. Array membership requires identical variant types.
    if not routes.get("format") is String or routes.format != "gamebrain.paths.v1":
        return false
    if typeof(routes.get("rooms")) not in [TYPE_INT, TYPE_FLOAT] or (routes.rooms != 2 and routes.rooms != 3):
        return false
    if not routes.get("next") is Dictionary:
        return false
    for side in ["left", "right"]:
        if not routes.next.has(side):
            return false
        var dest = routes.next[side]
        if dest == null:
            continue
        if typeof(dest) not in [TYPE_INT, TYPE_FLOAT] or (dest != 1 and dest != 2) or dest >= routes.rooms:
            return false
    for index in range(1, int(routes.rooms)):
        if index != routes.next.left and index != routes.next.right:
            return false
    return true

func begin(kind: String):
    if kind == "replay" and last_play.is_empty():
        return
    history = []
    own_cut = kind == "replay"
    open_room(0, "film" if own_cut else kind, false)

func open_room(index: int, kind: String, held: bool):
    if is_instance_valid(room):
        remove_child(room)
        room.queue_free()
    slot = index
    var packed := load("res://room%d.tscn" % index) as PackedScene
    room = packed.instantiate()
    add_child(room)
    room.requested.connect(on_request)
    room.decided.connect(on_decision)
    room.finished.connect(on_finish)
    var prior: Dictionary = {} if history.is_empty() else history[0]
    var film_choice: String = last_play[history.size()].branch if own_cut else ""
    pending = false
    room.enter(kind, held, prior, film_choice)

func on_request(kind: String):
    if pending:
        return
    pending = true
    room.paused = true
    begin.call_deferred(kind)

func on_decision(choice: Dictionary):
    choice["index"] = slot
    choice["destination"] = routes.next[choice.branch] if slot == 0 else null
    history.append(choice)
    outcome.emit(choice.duplicate(true))

func on_finish(held: bool):
    if pending:
        return
    var choice: Dictionary = history.back()
    if choice.destination != null:
        pending = true
        open_room.call_deferred(int(choice.destination), room.mode, held)
        return
    if room.mode == "play":
        last_play = history.duplicate(true)
        completed.emit(last_play.duplicate(true))
    room.show_ending(not last_play.is_empty())
