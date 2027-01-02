extends RefCounted

# Bounds keep a mistyped project edit from creating a huge board or queue.
const FIELDS = {
    "puzzle":{"initial":12, "target":12, "wiring":155},
    "tactics":{"width":[2,8], "height":[2,8], "start":2, "route":2, "other":2, "budget":[1,16], "warning":2, "blocked":120},
    "squad":{"units":[2,12], "lanes":[1,4], "recall":[1,12], "crossed":[0,11], "delay":[0,24]},
    "survival":{"stock":[0,99], "costs":47, "price":[1,99], "stop":[0,11]},
    "runmap":{"rooms":[4,12], "seed":[1,999999], "reward":18, "keeps":18},
    "racing":{"gates":[2,10]}
}

static func valid(game: Variant) -> bool:
    if not game is Dictionary or not FIELDS.has(game.get("key")) or not game.get("settings") is Dictionary:
        return false
    var fields = FIELDS[game.key]
    var s = game.settings
    if s.size() != fields.size():
        return false
    for name in fields:
        var bound = fields[name]
        var value = s.get(name)
        if bound is Array:
            if not typeof(value) in [TYPE_FLOAT, TYPE_INT] or value < bound[0] or value > bound[1] or value != int(value):
                return false
        elif not value is String or value.length() > bound or (value.strip_edges() == "" and name != "blocked"):
            return false
    match game.key:
        "puzzle":
            var n = s.initial.length()
            var masks = s.wiring.split(" ", false)
            if n < 2 or masks.size() > 12 or masks.is_empty() or s.initial == s.target:
                return false
            for word in [s.initial, s.target] + Array(masks):
                if word.length() != n or word.replace("0","").replace("1","") != "":
                    return false
            var reachable = {s.initial.bin_to_int():true}
            for mask in masks:
                if not mask.contains("1"):
                    return false
                for value in reachable.keys():
                    reachable[value ^ mask.bin_to_int()] = true
            return reachable.has(s.target.bin_to_int())
        "tactics":
            var walls = s.blocked.split(" ", false)
            var points = [s.start, s.route, s.other]
            if points.count(s.start) != 1 or s.route == s.other:
                return false
            for cell in points + [s.warning] + Array(walls):
                if cell.length() != 2 or not "ABCDEFGH".left(int(s.width)).contains(cell[0]) or not "12345678".left(int(s.height)).contains(cell[1]):
                    return false
            for cell in points + [s.warning]:
                if walls.has(cell):
                    return false
        "squad":
            return s.lanes <= s.units and s.recall <= s.units and s.crossed < s.recall
        "survival":
            var legs = s.costs.split(" ", false)
            if legs.size() > 12 or s.stop >= legs.size():
                return false
            for leg in legs:
                if leg.length() > 3 or not leg.is_valid_int() or absi(int(leg)) > 99:
                    return false
    return true
