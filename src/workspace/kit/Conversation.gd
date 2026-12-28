extends ScrollContainer

const GRAPH = preload("res://dialogue.json")
var graph: Dictionary = GRAPH.data
var current: Dictionary
var beat: Label
var words: Label
var choices: VBoxContainer

func _label(size: int, tone: Color, column: VBoxContainer) -> Label:
    var label := Label.new()
    label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    label.add_theme_font_size_override("font_size", size)
    label.modulate = tone
    column.add_child(label)
    return label

func _ready() -> void:
    var page := MarginContainer.new()
    page.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    for side in ["left", "right", "top", "bottom"]:
        page.add_theme_constant_override("margin_" + side, 28)
    add_child(page)
    var column := VBoxContainer.new()
    column.add_theme_constant_override("separation", 14)
    page.add_child(column)
    var who := _label(28, Color("b5eadb"), column)
    who.text = graph["name"]
    beat = _label(18, Color("ccdacb"), column)
    words = _label(27, Color("fff5dd"), column)
    choices = VBoxContainer.new()
    choices.add_theme_constant_override("separation", 10)
    column.add_child(choices)
    var reset := Button.new()
    reset.text = "Start over"
    reset.custom_minimum_size.y = 50
    reset.pressed.connect(show_beat.bind(graph["start"]))
    column.add_child(reset)
    show_beat(graph["start"])

func show_beat(id: String) -> void:
    for node in graph["nodes"]:
        if node["id"] == id:
            current = node
            beat.text = node["beat"] + ("  ·  Choice kept" if node["memory"] else "  ·  No choice kept")
            words.text = node["line"]
            for child in choices.get_children():
                choices.remove_child(child)
                child.queue_free()
            for item in node["options"]:
                var button := Button.new()
                button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
                button.custom_minimum_size.y = 52
                button.text = item["label"]
                button.pressed.connect(choose.bind(item["id"]))
                choices.add_child(button)
            choices.get_child(0).grab_focus()
            scroll_vertical = 0
            return

func choose(id: String) -> bool:
    for item in current["options"]:
        if item["id"] == id:
            show_beat(item["to"])
            return true
    return false
