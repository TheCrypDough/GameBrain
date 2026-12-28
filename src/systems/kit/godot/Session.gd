extends RefCounted

const PLAY_LIMIT := 500
const XP_LIMIT := 9999
var rules: Dictionary
var items: Array[int] = []
var xp := 0
var turn := 0
var _history: Array[Dictionary] = []

func _init(data: Dictionary) -> void:
    rules = data.duplicate(true)
    reset()

func reset() -> void:
    items.clear()
    for entry in rules.stock:
        items.append(int(entry.initial))
    xp = 0
    turn = 0
    _history.clear()

func goal_reached() -> bool:
    if xp < rules.goal.xp:
        return false
    for i in items.size():
        if items[i] < rules.goal.items[i]:
            return false
    return true

func blocked(index: int) -> String:
    if goal_reached():
        return "Goal reached"
    if turn >= PLAY_LIMIT:
        return "Turn limit"
    if index < 0 or index >= rules.moves.size():
        return "Choose an action"
    var move: Dictionary = rules.moves[index]
    if move.gate > xp:
        return "Need %d more XP" % (move.gate - xp)
    var changes: bool = move.xp > 0 and xp < XP_LIMIT
    for i in items.size():
        var stock: Dictionary = rules.stock[i]
        var rest := items[i] - int(move.pay[i])
        if rest < 0:
            return "Need %d more %s" % [-rest, stock.name]
        var after := rest + int(move.gain[i])
        if after > stock.cap:
            return "Make room for %d %s" % [after - stock.cap, stock.name]
        changes = changes or items[i] != after
    return "" if changes else "Nothing would change"

func take(index: int, expected_turn: int) -> bool:
    if turn != expected_turn or blocked(index) != "":
        return false
    _history.append({"items": items.duplicate(), "xp": xp})
    var move: Dictionary = rules.moves[index]
    for i in items.size():
        items[i] += int(move.gain[i]) - int(move.pay[i])
    xp = mini(xp + int(move.xp), XP_LIMIT)
    turn += 1
    return true

func undo() -> bool:
    if _history.is_empty():
        return false
    var last: Dictionary = _history.pop_back()
    items.assign(last.items)
    xp = last.xp
    turn -= 1
    return true
