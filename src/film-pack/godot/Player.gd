extends "Cutscenes.gd"

# Add one instance to the scene. Event IDs are case sensitive. This script
# reads clips from its own folder even when moved under another game.
func _init() -> void:
    var folder: String = get_script().resource_path.get_base_dir()
    var rows: Array = []
    var path := folder.path_join("events.json")
    if FileAccess.file_exists(path):
        var book = JSON.parse_string(FileAccess.get_file_as_string(path))
        if book is Dictionary and book.get("version") == 1 and book.get("events") is Array:
            rows = book.events
    super(rows, folder)

func play(event_name: String) -> String:
    if not is_inside_tree() or not is_node_ready() or is_queued_for_deletion():
        return "error"
    if not bindings.has(event_name):
        return "unbound"
    if playing or get_tree().paused:
        return "busy"
    if not screen([event_name]):
        return "error"
    return await resolved
