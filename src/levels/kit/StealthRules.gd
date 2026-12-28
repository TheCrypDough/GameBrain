extends RefCounted

const HZ = 60.0
var data: Dictionary
var width: int
var hero := {"x": 0.0, "y": 0.0, "face": 0.0}
var guards := []
var checkpoint: int
var keys := {}
var bank := {}
var tick := 0
var retries := 0
var won := false
var hidden := false
var foot := 0
var delay := 0
var heat := "Clear"
var wave := {}
var notice := ""
var last := -100
var exposed := 0
var heard := 0
var alerts := 0

func _init(settings: Dictionary) -> void:
    data = settings
    width = int(data.columns)
    checkpoint = int(data.start)
    reset()

func cell(a: Dictionary) -> int:
    return floori(a.x) + floori(a.y) * width

func center(k: int) -> Dictionary:
    return {"x": k % width + 0.5, "y": floor(k / float(width)) + 0.5}

func distance(a: Dictionary, b: Dictionary) -> float:
    var u: float = a.x - b.x
    var v: float = a.y - b.y
    return sqrt(u*u + v*v)

func reset() -> void:
    hero = center(checkpoint)
    hero.face = 0.0
    hidden = false
    wave = {}
    delay = 0
    foot = 0
    guards.clear()
    for path in data.paths:
        var g := center(int(path[0]))
        var next := center(int(path[1]))
        var end := int(path.back())
        g.merge({"face":atan2(next.y-g.y,next.x-g.x), "sees":false, "mode":"Patrol", "meter":0.0,
            "path":path, "goal":end, "end":end, "waypoint":-1, "trail":path.slice(1), "destination":end, "memory":0})
        guards.append(g)

func solid(px: int, py: int) -> bool:
    return px < 0 or px >= width or py < 0 or py >= data.height or data.map[py][px] == "#"

func ray(src: Dictionary, angle: float, limit: float) -> float:
    var dx := cos(angle)
    var dy := sin(angle)
    var x := floori(src.x)
    var y := floori(src.y)
    var sx := -1 if dx < 0 else 1
    var sy := -1 if dy < 0 else 1
    var stride_x := INF if dx == 0 else 1.0 / absf(dx)
    var stride_y := INF if dy == 0 else 1.0 / absf(dy)
    var nx := INF if dx == 0 else absf((x + int(dx > 0) - src.x) / dx)
    var ny := INF if dy == 0 else absf((y + int(dy > 0) - src.y) / dy)
    while minf(nx,ny) <= limit:
        var at := minf(nx,ny)
        if absf(nx - ny) < 0.000000001:
            if solid(x+sx,y) or solid(x,y+sy):
                return at
            x += sx
            y += sy
            nx += stride_x
            ny += stride_y
        elif nx < ny:
            x += sx
            nx += stride_x
        else:
            y += sy
            ny += stride_y
        if solid(x,y):
            return at
    return limit

func sees(g: Dictionary) -> bool:
    var d := distance(g,hero)
    var angle := atan2(hero.y-g.y,hero.x-g.x)
    return d <= data.range and cos(angle-g.face) >= cos(deg_to_rad(data.angle * 0.5)) - 0.000000001 and ray(g,angle,d) >= d

func walk(x: float, y: float) -> bool:
    for u in [-0.24, 0.24]:
        for v in [-0.24, 0.24]:
            if solid(floori(x+u),floori(y+v)):
                return false
    return true

func advance(mx: int, my: int, quiet: bool) -> bool:
    var speed := (2.35 if quiet else 4.6) / HZ / maxf(1, sqrt(mx*mx + my*my))
    if mx or my:
        hero.face = atan2(my,mx)
    var walking := false
    if mx and walk(hero.x + mx * speed,hero.y):
        hero.x += mx * speed
        walking = true
    if my and walk(hero.x,hero.y + my * speed):
        hero.y += my * speed
        walking = true
    hidden = (not walking or quiet) and data.map[floori(hero.y)][floori(hero.x)] == "~"
    if quiet or not walking:
        foot = 0
        return false
    if foot == 0:
        foot = 19
        return true
    foot -= 1
    return false

# Sound and patrols use the same ordered, four-way connections.
func costs(start: int) -> Array:
    var price := []
    price.resize(data.neighbors.size())
    price.fill(-1)
    price[start] = 0
    var queue := [start]
    var i := 0
    while i < queue.size():
        var here: int = queue[i]
        for n in data.neighbors[here]:
            var k := int(n)
            if price[k] == -1:
                price[k] = price[here] + 1
                queue.append(k)
        i += 1
    return price

func route(start: int, end: int) -> Array:
    var price := costs(end)
    var result := []
    var at := start
    if price[at] < 0:
        return result
    while at != end:
        var old := at
        for n in data.neighbors[at]:
            if price[int(n)] == price[at] - 1:
                at = int(n)
                result.append(at)
                break
        if at == old:
            return []
    return result

func cue(message: String) -> void:
    notice = message
    last = tick

func listen(k: int, radius: int, lure: bool) -> void:
    var price := costs(k)
    wave = {"at":tick, "price":price, "radius":radius}
    var audible := false
    for g in guards:
        var cost: int = price[cell(g)]
        if cost < 0 or cost > radius or g.sees or g.mode == "Alert":
            continue
        if g.mode != "Searching":
            heard += 1
        g.mode = "Searching"
        g.goal = k
        g.memory = data.memory * HZ
        audible = true
    if lure:
        cue("Decoy heard" if audible else "Decoy missed")

func decoy(target: int) -> void:
    var angle: float = hero.face
    var reach := 6.0
    if target >= 0 and target < width * data.height:
        var point := center(target)
        angle = atan2(point.y-hero.y,point.x-hero.x)
        reach = minf(6.0,distance(hero,point))
    var length := maxf(0.0,ray(hero,angle,reach)-0.01)
    var spot := {"x":hero.x+cos(angle)*length, "y":hero.y+sin(angle)*length}
    delay = 180
    listen(cell(spot),8,true)

func patrol(g: Dictionary) -> void:
    if distance(g,center(g.goal)) < 0.001:
        if g.goal == int(g.path.back()):
            g.goal = int(g.path[0])
            g.trail = g.path.slice(0,-1)
            g.trail.reverse()
        else:
            g.goal = int(g.path.back())
            g.trail = g.path.slice(1)
        g.destination = g.goal
    g.end = g.goal

func move(g: Dictionary) -> void:
    if g.destination != g.goal:
        g.trail = route(g.waypoint if g.waypoint >= 0 else cell(g), g.goal)
        g.destination = g.goal
    if g.waypoint < 0 and not g.trail.is_empty():
        g.waypoint = int(g.trail.pop_front())
    if g.waypoint < 0:
        if g.mode == "Searching":
            g.face += 0.038
        return
    var at := center(g.waypoint)
    var speed: float = (5.1 if g.mode == "Alert" else data.pace+1 if g.mode == "Searching" else data.pace) / HZ
    var heading := atan2(at.y-g.y,at.x-g.x)
    if not g.sees:
        g.face = heading
    if distance(g,at) <= speed:
        g.x = at.x
        g.y = at.y
        g.waypoint = -1
    else:
        g.x += cos(heading) * speed
        g.y += sin(heading) * speed

func guard(g: Dictionary) -> bool:
    g.sees = not hidden and sees(g)
    if g.sees:
        exposed += 1
        g.goal = cell(hero)
        g.face = atan2(hero.y-g.y,hero.x-g.x)
        g.memory = data.memory * HZ
        g.meter = minf(g.meter + 1,data.exposure * HZ)
        if g.meter >= data.exposure * HZ:
            if g.mode != "Alert":
                alerts += 1
            g.mode = "Alert"
        else:
            g.mode = "Suspicious"
    else:
        g.meter = maxf(0,g.meter - 0.55)
        if g.mode != "Patrol":
            g.mode = "Searching"
            g.memory -= 1
            if g.memory <= 0:
                g.mode = "Patrol"
                g.goal = g.end
                g.meter = 0
    if g.mode == "Patrol":
        patrol(g)
    if g.mode != "Suspicious":
        move(g)
    return distance(g,hero) < 0.56

func step(mx: int, my: int, pressed: bool, _jump: bool, quiet: bool, target: int) -> void:
    if won:
        return
    tick += 1
    delay = maxi(0,delay-1)
    if not wave.is_empty() and tick-wave.at > 28:
        wave = {}
    var noise := advance(mx,my,quiet)
    if pressed and not delay:
        decoy(target)
    elif noise:
        listen(cell(hero),int(data.noise),false)
    var next := "Clear"
    for g in guards:
        if guard(g):
            retries += 1
            heat = "Clear"
            keys = bank.duplicate()
            reset()
            cue("Caught")
            return
        if g.mode == "Alert" or (g.mode == "Suspicious" and next != "Alert") or (g.mode == "Searching" and next == "Clear"):
            next = g.mode
    if next != heat:
        heat = next
        cue(next)
    var k := cell(hero)
    if float(k) in data.tokens and not keys.has(k):
        keys[k] = true
        cue("Key collected")
    if float(k) in data.checkpoints and (k != checkpoint or bank.size() != keys.size()):
        checkpoint = k
        bank = keys.duplicate()
        cue("Saved checkpoint")
    if k == int(data.gate) and keys.size() == data.total:
        won = true
        cue("Escaped")
