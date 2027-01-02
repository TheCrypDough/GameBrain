extends Node

# This check is part of the playable project, not a success message from
# the export tool. Keep an invalid or missing configuration visible.
const MARKER = "@@MARKER@@"
const GAME = "@@GAME@@"
const FILM = "@@FILM@@"

func _ready():
    call_deferred("_check_boot")

func _check_boot():
    await get_tree().process_frame
    var game = get_tree().current_scene
    # A standalone smoke script handles its own tree below.
    if game != null:
        if is_playable(game):
            print(MARKER)
        else:
            push_error("The main game scene did not open its saved rules.")

static func has_scenes() -> bool:
    if FILM.is_empty():
        return true
    var data = JSON.parse_string(FileAccess.get_file_as_string("res://" + FILM))
    var rows = data.get("films") if data is Dictionary else data
    if not rows is Array or rows.is_empty():
        return false
    for row in rows:
        if not row is Dictionary or not row.get("file") is String:
            return false
        if not ResourceLoader.exists("res://" + row.file):
            return false
    return true

static func is_playable(game) -> bool:
    if not is_instance_valid(game) or not game.is_node_ready():
        return false
    if not has_scenes():
        push_error("A saved film is missing. Restore the clip and its scene list before building.")
        return false
    if GAME in ["puzzle","tactics","squad","survival","runmap","racing"]:
        return game.get("valid") == true and game.play.mode == GAME and not game.play.state.moves.is_empty()
    var rules = game.get("rules")
    if not is_instance_valid(rules):
        return false
    match GAME:
        "scroll":
            return rules.launch > 0 and not rules.data.map.is_empty()
        "stealth":
            return rules.width > 0 and not rules.guards.is_empty()
        "voxel":
            return rules.side > 0 and rules.blocks.size() == rules.side * rules.side * rules.height
        "shooter":
            return not rules.data.beacons.is_empty() and is_finite(rules.yaw)
        "quest":
            return rules.m.has("here") and not rules.d.is_empty()
        "life":
            return not rules.people.is_empty() and rules.hour >= rules.FIRST
    return false
