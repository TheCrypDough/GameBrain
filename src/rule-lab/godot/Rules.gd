extends RefCounted

# GameBrain's six discrete games. Everything that Undo must restore lives
# in state. The action count and the lap clock deliberately stay outside.
const LIMIT := 128
const Settings = preload("Settings.gd")
const LETTERS := "ABCDEFGHIJKL"

var mode: String
var config: Dictionary
var state: Dictionary
var past: Array[Dictionary] = []
var count := 0

func start(game: Variant) -> bool:
    if not Settings.valid(game):
        return false
    mode = game.key
    config = game.settings.duplicate(true)
    for field in config:
        if typeof(config[field]) == TYPE_FLOAT:
            config[field] = int(config[field])
    reset()
    return true

func reset():
    count = 0
    past.clear()
    state = {"heading":"", "line":"", "signal":"", "moves":{}}
    _advance("")

func can_undo() -> bool:
    return past.size() > 0 and count < LIMIT

func apply(move: String) -> bool:
    if move == "undo":
        if not can_undo():
            return false
        state = past.pop_back()
    elif not state.moves.has(move) or count >= LIMIT:
        return false
    else:
        past.append(state.duplicate(true))
        _advance(move)
    count += 1
    if count == LIMIT and state.signal.is_empty():
        state.moves.clear()
        state.line = "Move history full. Start over for another attempt."
    return true

func _advance(move):
    state.moves = {}
    match mode:
        "puzzle": _puzzle(move, config)
        "tactics": _tactics(move, config)
        "survival": _trip(move, config)
        "squad": _squad(move, config)
        "runmap": _run(move, config)
        "racing": _race(move, config)

func _finish(win, title, line):
    state.signal = "won" if win else "lost"
    state.heading = title
    state.line = line
    state.moves.clear()

func _puzzle(move, s):
    var masks = s.wiring.split(" ", false)
    if move == "":
        state.value = s.initial
    else:
        var mask = masks[LETTERS.find(move)]
        for i in mask.length():
            if mask[i] == "1":
                state.value[i] = "0" if state.value[i] == "1" else "1"
    state.heading = "Light the pattern"
    state.line = "A switch flips every lamp on its label. Match the top row."
    state.hint = "Find the first mismatch. Pressing a switch twice reverses the effect."
    var matches := 0
    for i in s.target.length():
        matches += int(state.value[i] == s.target[i])
    state.measure = "%d / %d matched" % [matches, s.target.length()]
    for i in masks.size():
        var lamps := []
        for j in masks[i].length():
            if masks[i][j] == "1":
                lamps.append(str(j + 1))
        state.moves[LETTERS[i]] = LETTERS[i] + ("\n" if lamps.size() > 6 else "    ") + " ".join(lamps)
    if state.value == s.target:
        _finish(true, "Pattern matched", "Every lamp matches its goal.")

# Right, down, left, up matches the tie breaker in the Studio board.
func _path(s, end) -> Array:
    var walls = s.blocked.split(" ", false)
    var queue = [[s.start]]
    var seen = {s.start:true}
    while queue.size():
        var route = queue.pop_front()
        var cell = route.back()
        if cell == end:
            return route
        var here = Vector2i(LETTERS.find(cell[0]), int(cell[1]) - 1)
        for step in [Vector2i.RIGHT, Vector2i.DOWN, Vector2i.LEFT, Vector2i.UP]:
            var pos = here + step
            if pos.x < 0 or pos.x >= s.width or pos.y < 0 or pos.y >= s.height:
                continue
            var next = LETTERS[pos.x] + str(pos.y + 1)
            if not seen.has(next) and not walls.has(next):
                seen[next] = true
                queue.append(route + [next])
    return []

func _tactics(move, s):
    var pick = state.get("preview", "") if move == "confirm" else move
    state.at = s.start
    state.preview = ""
    state.route = [s.start]
    state.exposed = false
    state.measure = str(s.budget) + " points left"
    state.hint = "Each step costs one point. Danger only counts at the end of your turn."
    if pick in ["", "back"]:
        state.heading = "Reach a marked exit"
        state.line = "Preview a route. The storm strikes " + s.warning + " at turn end."
        for cell in [s.route, s.other]:
            state.moves[cell] = "Move to " + cell
        state.moves.wait = "Wait"
        return
    var wait_here = pick == "wait"
    var cell = s.start if wait_here else pick
    var route = _path(s, cell)
    var cost = route.size() - 1
    if cost >= 0:
        state.route = route
    if move == "confirm":
        state.at = cell
        state.exposed = cell == s.warning
        state.measure = str(s.budget - cost) + " points left"
        if state.exposed:
            _finish(false, "Caught in the storm", cell + " was exposed at turn end.")
        elif wait_here:
            _finish(false, "The courier waited", "You stayed safe but did not reach an exit.")
        else:
            _finish(true, "Clear of the storm", "You made it safely to " + cell + ".")
        return
    state.preview = pick
    state.heading = ("Wait at " if wait_here else "Move to ") + cell
    if cost < 0:
        state.line = "No open path. Choose a different move."
    elif cost > s.budget:
        state.line = "%d steps. Out of reach this turn." % cost
    else:
        state.line = "%d steps. " % cost + ("Exposed at turn end." if cell == s.warning else "Safe at turn end.")
        state.moves.confirm = "End turn" if wait_here else "Take this route"
    state.moves.back = "Change plan"

func _trip(move, s):
    if move == "":
        state.leg = 0
        state.amount = s.stock
        state.costs = []
        for cost in s.costs.split(" ", false):
            state.costs.append(int(cost))
        state.chosen = false
        state.paid = false
    elif move == "go":
        state.amount -= state.costs[state.leg]
        state.leg += 1
    else:
        state.chosen = true
        if move == "buy":
            state.amount -= s.price
            state.paid = true
    state.hint = "You can reach home with zero. A pickup cannot cover an earlier shortage."
    state.measure = str(state.amount) + " supplies"
    if state.amount < 0:
        _finish(false, "Out of supplies", "You were short by %d." % -state.amount)
    elif state.leg == state.costs.size():
        _finish(true, "Home with the item" if state.paid else "Home safe", "You made the return trip.")
    elif not state.chosen and state.leg == s.stop:
        state.heading = "The optional item"
        state.line = "Spend %d supplies before the next leg?" % s.price
        state.moves = {"buy":"Buy item", "save":"Keep supplies"}
    else:
        var cost = state.costs[state.leg]
        state.heading = "Keep enough for home"
        state.line = ("Pick up" if cost < 0 else "Spend") + " %d on leg %d." % [abs(cost), state.leg + 1]
        state.moves.go = "Travel"

func _squad(move, s):
    if move == "":
        state.waiting = range(1, s.units + 1)
        state.home = []
        state.past = []
        state.delay = false
        state.line = "The units are queued in order."
    elif state.home.is_empty() and state.past.size() == s.crossed:
        if move != "recall-" + str(s.recall):
            _finish(false, "Order missed", "Recall unit %d now." % s.recall)
            return
        state.waiting.erase(s.recall)
        state.home = [s.recall]
        state.delay = s.delay > 0
        state.line = "Unit %d returns home." % s.recall
    elif move != "advance":
        _finish(false, "Order missed", "Wait until %d have crossed." % s.crossed)
        return
    elif state.delay:
        state.delay = false
        state.line = "The gate reopened after %d ticks." % s.delay
    else:
        var left = s.crossed - state.past.size() if state.home.is_empty() else state.waiting.size()
        for i in mini(left, s.lanes):
            state.past.append(state.waiting.pop_front())
        state.line = "%d across. %d waiting." % [state.past.size(), state.waiting.size()]
    state.measure = "%d / %d across" % [state.past.size(), s.units - 1]
    state.hint = "Advance until the requested number arrive, then recall exactly the named unit."
    state.heading = "Recall %d after %d cross" % [s.recall, s.crossed] if state.home.is_empty() else "Finish the crossing"
    if state.home.is_empty() and not s.crossed:
        state.heading = "Recall %d before anyone crosses" % s.recall
    state.moves.advance = "Wait %d ticks" % s.delay if state.delay else "Advance"
    if state.home.is_empty():
        for n in state.waiting:
            state.moves["recall-" + str(n)] = "Recall " + str(n)
    if state.waiting.is_empty():
        _finish(true, "Everyone accounted for", "Unit %d is home. The others arrived in order." % s.recall)

# The same unsigned 32-bit recipe as Studio. No engine RNG or system time.
var _seed: int
func _pick(n: int) -> int:
    _seed = (_seed * 1664525 + 1013904223) & 0xffffffff
    return (_seed * n) >> 32

func _rooms(s):
    _seed = s.seed
    var gate = 3 + _pick(s.rooms - 2)
    var key = 1 + _pick(gate - 1)
    var empty = range(1, s.rooms + 1)
    empty.erase(key)
    empty.erase(gate)
    var cache = empty[_pick(empty.size())]
    var layout := []
    for pos in range(1, s.rooms + 1):
        if pos == gate:
            layout.append("Lock")
        elif pos == key:
            layout.append("Key")
        elif pos == cache:
            layout.append("Optional")
        else:
            layout.append(LETTERS[_pick(6)])
    return layout

func _run(move, s):
    if move in ["", "restart"]:
        state.at = 0
        state.layout = _rooms(s)
        state.key = false
        state.pickup = false
        state.prize = move == "restart"
        state.save = {}
        state.decided = false
        state.line = "Find the key and open the lock."
    elif move == "go":
        state.at += 1
        state.decided = false
        match state.layout[state.at - 1]:
            "Key":
                state.key = true
                state.save = {"at":state.at, "pickup":state.pickup}
                state.line = "Key claimed. A checkpoint saved your bag."
            "Lock": state.line = "A lock blocks the way."
            "Optional": state.line = "A side path offers " + s.reward + "."
            _: state.line = "The passage continues."
    elif move == "resume":
        state.at = state.save.at
        state.pickup = state.save.pickup
        state.key = true
        state.decided = false
        state.line = "Checkpoint restored. One key in your bag."
    elif move == "unlock":
        state.key = false
        state.prize = true
        state.decided = true
        state.line = "Key spent. Earned " + s.keeps + "."
    else:
        state.decided = true
        state.pickup = move == "claim"
        state.line = "Took " + s.reward + "." if state.pickup else "Skipped the side path."
    state.measure = "Seed %d" % s.seed
    state.heading = "Room %d of %d" % [state.at, s.rooms] if state.at else "Follow the key"
    state.hint = "The side path is optional. Start another run to see what you keep."
    var room = state.layout[state.at - 1] if state.at else ""
    state.pack = []
    if state.key:
        state.pack.append("Key")
    if state.pickup:
        state.pack.append(s.reward)
    if state.prize:
        state.pack.append(s.keeps)
    if move == "restart":
        _finish(true, "A lasting unlock", "Your next run starts with " + s.keeps + ".")
        return
    if room == "Optional" and not state.decided:
        state.moves = {"claim":"Take " + s.reward, "skip":"Pass by"}
        return
    if room == "Lock" and not state.prize:
        state.moves.unlock = "Use key"
    elif state.at == s.rooms:
        state.moves.restart = "Start next run"
    else:
        state.moves.go = "Enter" if not state.at else "Next room"
    if not state.save.is_empty() and not state.prize and move != "resume":
        state.moves.resume = "Reload"

func _race(move, s):
    if move == "":
        state.progress = {"index":0, "laps":0, "ignored":0, "resets":0}
        state.reverse = false
        state.line = "Cross the gates in order. Choose a lane."
    state.miss = false
    var p = state.progress
    if move == "gear":
        state.reverse = not state.reverse
        state.line = "Reverse engaged." if state.reverse else "Forward engaged."
    elif move == "reset":
        p.resets += 1
        state.reverse = false
        state.line = "Return before " + LETTERS[p.index] + ". The clock continues."
    elif move != "":
        if state.reverse or LETTERS[p.index] != move:
            p.ignored += 1
            state.miss = true
            state.line = "Missed " + LETTERS[p.index] + ". Get back on track."
        elif p.index + 1 == s.gates:
            p.laps += 1
            p.index = 0
        else:
            p.index += 1
            state.line = "Gate counted. Next is " + LETTERS[p.index] + "."
    state.heading = "Off course" if state.miss else "In reverse" if state.reverse else "Aim for " + LETTERS[p.index]
    state.measure = "%d / %d gates" % [s.gates if p.laps else p.index, s.gates]
    state.hint = "Reverse crossings earn no credit. Recovering after a miss keeps the clock running."
    var lanes = mini(s.gates, 3)
    var target = (p.index * 7 + p.resets + 1) % lanes
    state.options = []
    for n in lanes:
        var gate = LETTERS[(p.index + n - target + s.gates) % s.gates]
        state.options.append(gate)
        state.moves[gate] = (["Left", "Right"] if lanes == 2 else ["Left", "Middle", "Right"])[n] + "    " + gate
    state.moves.gear = "Drive forward" if state.reverse else "Reverse"
    if state.miss:
        state.moves = {"reset":"Return to track"}
    if p.laps:
        _finish(true, "Lap complete", "Track resets: %d. Try to beat your time." % p.resets)

# Called after a move has committed. Never roll state back on a skip.
# Keep the order of these events aligned with Rule Lab's browser game.
func film_events(move: String) -> Array:
    if move in ["", "undo"]:
        return []
    var won = state.signal == "won"
    var lost = state.signal == "lost"
    var cues = []
    match mode:
        "puzzle":
            if past.size() == 1:
                cues.append("first-switch")
            if won:
                cues.append("solved")
        "tactics":
            if move == "confirm":
                if state.at == config.start:
                    cues.append("wait")
                if state.exposed:
                    cues.append("exposed")
                elif state.at != config.start:
                    cues.append("safe")
        "squad":
            if lost:
                return ["missed-order"]
            if move.begins_with("recall-"):
                cues.append("recall")
            if won:
                cues.append("across")
        "survival":
            if lost:
                return ["shortage"]
            if move in ["buy","save"]:
                return [move]
            if won:
                cues.append("home")
        "runmap":
            if move == "go" and state.layout[state.at - 1] == "Key":
                return ["key"]
            if move in ["claim","skip","unlock","restart","resume"]:
                return [move]
        "racing":
            if move == "reset":
                return ["rejoin"]
            if move == "gear":
                return []
            if state.miss:
                return ["missed-gate"]
            if won:
                return ["lap"]
            if state.progress.index == 1:
                return ["first-gate"]
    return cues
