extends ScrollContainer

const RuleSession = preload("res://Session.gd")
const Source = preload("res://rules.json")
var game = RuleSession.new(Source.data)
var information: Label
var stock: Label
var actions: Array[Button] = []
var back: Button

func _words(column: VBoxContainer, size: int, color: Color) -> Label:
    var line := Label.new()
    line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    line.add_theme_font_size_override("font_size", size)
    line.modulate = color
    column.add_child(line)
    return line

func _description(values: Array, amount: int) -> String:
    var parts := PackedStringArray()
    for i in values.size():
        if values[i]:
            parts.append("%d %s" % [values[i], game.rules.stock[i].name])
    if amount:
        parts.append("%d XP" % amount)
    return " + ".join(parts)

func _control(parent: Container, title: String, action: Callable) -> Button:
    var item := Button.new()
    item.text = title
    item.custom_minimum_size.y = 54
    item.add_theme_font_size_override("font_size", 21)
    item.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    item.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    item.pressed.connect(action)
    parent.add_child(item)
    return item

func _ready() -> void:
    var padding := MarginContainer.new()
    padding.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    for side in ["top", "bottom", "left", "right"]:
        padding.add_theme_constant_override("margin_" + side, 28)
    add_child(padding)
    var column := VBoxContainer.new()
    column.add_theme_constant_override("separation", 16)
    padding.add_child(column)
    _words(column, 35, Color("faf9e8")).text = game.rules.title
    _words(column, 23, Color("ffce82")).text = "Goal   " + _description(game.rules.goal.items, int(game.rules.goal.xp))
    stock = _words(column, 22, Color("d0e0d1"))
    information = _words(column, 24, Color("aee6ce"))
    for i in game.rules.moves.size():
        actions.append(_control(column, "", _play.bind(i)))
    var bar := HBoxContainer.new()
    bar.add_theme_constant_override("separation", 12)
    column.add_child(bar)
    back = _control(bar, "Undo", _undo)
    _control(bar, "Restart", _restart)
    _refresh()

func _play(index: int) -> void:
    if game.take(index, game.turn):
        _refresh()

func _undo() -> void:
    game.undo()
    _refresh()

func _restart() -> void:
    game.reset()
    _refresh()

func _refresh() -> void:
    var bag := PackedStringArray()
    for i in game.items.size():
        var item: Dictionary = game.rules.stock[i]
        bag.append("%s   %d / %d" % [item.name, game.items[i], item.cap])
    stock.text = "\n".join(bag)
    var headline := "Goal reached" if game.goal_reached() else "Choose an action"
    information.text = "%s    ·    Turn %d    ·    %d XP" % [headline, game.turn, game.xp]
    for i in actions.size():
        var move: Dictionary = game.rules.moves[i]
        var reason: String = game.blocked(i)
        var cost := _description(move.pay, 0)
        var result := _description(move.gain, int(move.xp))
        var terms := (cost if cost else "Free") + "  →  " + (result if result else "Spend")
        actions[i].disabled = not reason.is_empty()
        actions[i].text = move.name + "\n" + terms + ("\n" + reason if reason else "")
    back.disabled = game.turn == 0
