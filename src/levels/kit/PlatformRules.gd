extends RefCounted

const HALF = 0.32
const TALL = 0.91
const E = 0.0000001
var data: Dictionary
var x: float
var y: float
var camera: float
var vy: float
var gravity: float
var launch: float
var facing := 1
var edge := 0
var press := 0
var boost := false
var grounded := true
var ride := -1
var checkpoint := 0
var tick := 0
var jump_tick := -1
var retries := 0
var won := false
var flash := 0
var stars := {}
var action := "idle"
var action_at := 0

func _init(settings: Dictionary) -> void:
    data = settings
    gravity = 2.0 * data.rise / (data.apex * data.apex)
    launch = gravity * data.apex
    checkpoint = int(data.start)
    respawn()

func respawn() -> void:
    x = checkpoint % int(data.columns) + 0.5
    y = floor(checkpoint / data.columns) + 1
    vy = 0.0
    camera = clampf(x - data.visible * 0.4, 0, data.columns - data.visible)
    facing = 1
    edge = 0
    press = 0
    boost = false
    grounded = true
    ride = -1
    flash = 0

func retry() -> void:
    respawn()
    retries += 1
    flash = 18

func tile(i: int, j: int) -> String:
    return data.map[j][i] if i >= 0 and i < data.columns and j >= 0 and j < data.height else ""

func ferry(start: float, time: int) -> float:
    return start + 2.0 - 2.0 * absf((time % 180) / 90.0 - 1.0)

func horizontal(amount: float) -> void:
    x = clampf(x + amount, HALF, data.columns - HALF)
    if not amount:
        return
    var i := floori(x + HALF - E) if amount > 0 else floori(x - HALF + E)
    for j in range(floori(y - TALL + E), floori(y - E) + 1):
        if tile(i, j) == "#":
            x = i - HALF if amount > 0 else i + 1 + HALF
            return

func land(row: float, on := -1) -> void:
    y = row
    vy = 0
    grounded = true
    ride = on
    boost = false

func spring() -> void:
    vy = -launch * sqrt(1.5)
    boost = true
    ride = -1
    grounded = false
    edge = 0

func vertical() -> void:
    var old := y
    y += vy + gravity * 0.5
    vy = minf(0.5, vy + gravity)
    grounded = false
    ride = -1
    var row := floori(y - TALL + E) if y < old else floori(y - E)
    for col in range(floori(x - HALF + E), floori(x + HALF - E) + 1):
        var block := tile(col,row)
        if y < old:
            if row < 0 or block == "#":
                y = row + 1 + TALL
                vy = 0
                return
        elif old <= row + E:
            if block in ["#", "="]:
                land(row)
                return
            if block == "+":
                y = row
                spring()
                return
    if y < old:
        return
    for f in data.ferries:
        var deck := ferry(f.x,tick)
        if old <= f.y + E and y >= f.y and x + HALF > deck and x - HALF < deck + 1:
            land(f.y,int(f.x))
            return

func touches(i: int, j: int, pad := 0.1) -> bool:
    return x + HALF > i + pad and x - HALF < i + 1 - pad and y - TALL < j + 1 and y > j + pad

func collect() -> void:
    if y >= data.height + 0.1:
        retry()
        return
    for j in range(floori(y - TALL + E), floori(y - E) + 1):
        for i in range(floori(x - HALF + E), floori(x + HALF - E) + 1):
            var block := tile(i,j)
            var key := j * int(data.columns) + i
            if block == "!" and touches(i,j,0.27):
                retry()
                return
            if block == "+" and grounded and touches(i,j):
                spring()
            if block == "*" and touches(i,j):
                stars[key] = true
            if block == "F" and grounded and touches(i,j) and tile(i,j+1) in ["#", "="]:
                checkpoint = key
    won = touches(int(data.gate) % int(data.columns),floori(data.gate / data.columns))

func step(axis: int, _vertical: int, pushed: bool, down: bool, _quiet: bool, _target: int) -> void:
    if won:
        return
    tick += 1
    flash = maxi(0, flash - 1)
    if pushed:
        press = int(data.buffer) + 1
    if grounded:
        edge = int(data.edge) + 1
    if press and edge:
        jump_tick = tick
        vy = -launch
        press = 0
        edge = 0
        grounded = false
        ride = -1
    press = maxi(0, press - 1)
    edge = maxi(0, edge - 1)
    if not down and not boost:
        vy = maxf(vy, -launch * 0.45)
    if axis:
        facing = signi(axis)
    if ride >= 0:
        horizontal(ferry(ride,tick) - ferry(ride,tick-1))
    horizontal(data.pace / 60.0 * signi(axis))
    vertical()
    var before := retries
    collect()
    if data.has("actor"):
        var slots: Dictionary = data.actor.slots
        var next := "idle"
        if grounded:
            if axis and before == retries and slots.run >= 0:
                next = "run"
        elif vy >= 0 and slots.fall >= 0:
            next = "fall"
        elif slots.jump >= 0:
            next = "jump"
        if next != action or before != retries:
            action = next
            action_at = tick
    var aim := clampf(x - data.visible * 0.5 + facing * data.lead, 0, data.columns - data.visible)
    camera += (aim - camera) * 0.09
