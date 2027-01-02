extends Control

# Pure presentation. All decisions live in Rules.gd.
const TILE = Color("#173341")
const INK = Color("#09222b")
const BODY = Color("#102635")
var play
var pale: Color
var mint: Color
var amber: Color
var coral: Color
var muted: Color

func present(game, accent, gold, danger, light, quiet):
    play = game
    pale = light
    mint = accent
    amber = gold
    coral = danger
    muted = quiet
    queue_redraw()

func _box(r: Rect2, color: Color, radius: int = 8):
    var box = StyleBoxFlat.new()
    box.bg_color = color
    box.set_corner_radius_all(radius)
    draw_style_box(box, r)

func _words(p: Vector2, label: String, px: int, color: Color, limit: float = -1):
    var font = ThemeDB.fallback_font
    if limit > 0:
        px = mini(px, floori(px * limit / maxf(font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x, 1)))
    px = maxi(9, px)
    var w = font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
    draw_string(font, (p + Vector2(-w / 2, px * 0.35)).round(), label, HORIZONTAL_ALIGNMENT_LEFT, -1, px, color)

func _draw():
    if play == null or size.x < 80 or size.y < 80:
        return
    _box(Rect2(Vector2.ZERO, size), BODY, 14)
    for row in range(20, int(size.y) - 10, 24):
        for col in range(20, int(size.x) - 10, 24):
            draw_circle(Vector2(col, row), 1.0, Color(muted, 0.14))
    match play.mode:
        "puzzle": _lamps(play.config, play.state)
        "tactics": _route(play.config, play.state)
        "survival": _trail(play.state)
        "squad": _gate(play.config, play.state)
        "runmap": _rooms(play.config, play.state)
        "racing": _lanes(play.config, play.state)

func _lamps(s, v):
    var total = s.target.length()
    var spacing = minf(92, (size.x - 118) / total)
    var radius = minf(size.y / 10, spacing * 0.32)
    var start = (size.x - spacing * total + 84) / 2
    for i in total:
        var x = start + spacing * (i + 0.5)
        _words(Vector2(x,size.y * 0.5), str(i + 1), 16, muted)
        for row in 2:
            var p = Vector2(x, size.y * (0.25 + row * 0.5))
            if i == 0:
                _words(Vector2(start - 42,p.y), ["TARGET","YOU"][row], 15, muted)
            var lit = [s.target, v.value][row][i] == "1"
            var color = [mint, amber][row]
            if lit:
                draw_circle(p, radius * 1.35, Color(color, 0.09))
                draw_circle(p, radius * 1.15, Color(color, 0.20))
            draw_circle(p, radius, color if lit else INK)
            draw_arc(p, radius, 0, TAU, 48, color if lit else muted, 1.8, true)
            _words(p, "1" if lit else "0", 21, INK if lit else muted, radius * 1.2)

func _route(s, v):
    var pitch = minf((size.x - 24) / s.width, (size.y - 48) / s.height)
    var offset = (size - Vector2(pitch * s.width, pitch * s.height + 22)) * 0.5
    var walls = s.blocked.split(" ", false)
    for row in s.height:
        for col in s.width:
            var id = play.LETTERS[col] + str(row + 1)
            var p = offset + Vector2(col + 0.5, row + 0.5) * pitch
            var color = INK if walls.has(id) else coral if id == s.warning else mint if id in [s.route,s.other] else TILE
            var here = id == v.at
            var label = "×" if walls.has(id) else id
            if pitch > 42:
                label += " !" if id == s.warning else ""
            var r = Rect2(p - Vector2.ONE * pitch / 2, Vector2.ONE * pitch).grow(-2)
            _box(r, color, 4)
            if v.route.has(id) or here:
                draw_rect(r.grow(-1), amber if here else pale, false, 2)
            if here and pitch > 42:
                draw_circle(r.position + Vector2(9, 9), 4, INK if color == mint or color == coral else amber)
            _words(p, label, 20, INK if color == mint or color == coral else pale, pitch - 9)
    _words(Vector2(size.x / 2, size.y - 17), "You  " + v.at + "     /     Exits  " + s.route + "  " + s.other + "     /     Danger  " + s.warning, 16, muted)

func _gate(s, v):
    var step = minf((size.x - 44) / s.units, 76)
    var here = size.y * 0.47
    for i in s.units:
        var n = i + 1
        var color = mint if v.past.has(n) else amber if v.home.has(n) else pale
        var center = Vector2(size.x / 2 + (i - (s.units - 1) / 2.0) * step, here)
        var box = Rect2(center - Vector2.ONE * step * 0.4, Vector2.ONE * step * 0.8)
        _box(box, color)
        _words(center, str(n), 23, INK)
        var status = "Across" if v.past.has(n) else "Home" if v.home.has(n) else "Wait"
        _words(center + Vector2(0, step / 2 + 12), status, 16, color, step - 4)
    var goal = "Gate closed" if v.delay and v.waiting.size() else "%d lanes   /   %d in line   /   %d home" % [s.lanes,v.waiting.size(),v.home.size()]
    _words(Vector2(size.x / 2, here - step / 2 - 22), goal, 18, muted)

func _trail(v):
    var n = v.costs.size()
    var gap = minf((size.x - 32) / n, 95.0)
    var h = size.y * 0.45
    var p = Vector2(size.x / 2 - gap * (n - 1) / 2, h)
    draw_line(p, p + Vector2(gap * (n-1), 0), muted, 2)
    for i in n:
        var point = p + Vector2(gap * i, 0)
        var color = mint if i < v.leg else amber if i == v.leg else muted
        var label = ("+" if v.costs[i] < 0 else "") + str(-v.costs[i])
        if i + 1 == v.leg and v.amount < 0 and not (v.paid and v.leg == play.config.stop):
            color = coral
        _words(point - Vector2(0, 39), str(i + 1), 16, color)
        var circle = minf(gap * 0.36,24)
        draw_circle(point, circle, color)
        _words(point, label, 19, INK, circle * 1.64)
    _words(Vector2(size.x / 2, h + 60), ("Item packed" if v.paid else "No item") + "     /     %d of %d legs" % [v.leg,n], 19, pale)

func room_label(v, i):
    if i + 1 <= v.at or (v.prize and v.at == 0):
        return v.layout[i]
    return "?"

func _rooms(s, v):
    var gap = minf(96.0, (size.x - 24) / s.rooms)
    var floor_y = size.y * 0.62
    var gate_h = minf(size.y * 0.36, gap * 2.0)
    for layer in 2:
        for j in 20:
            var x = size.x * j / 20
            var rise = size.y * (0.22 + 0.07 * sin(j * 17.0 + layer * 5) + 0.17 * (1 - layer))
            draw_rect(Rect2(x, floor_y - rise, size.x / 20 + (1 if j < 19 else 0), rise), Color("#23304a") if layer == 0 else Color("#2c3853"))
    draw_line(Vector2(0,floor_y), Vector2(size.x, floor_y), muted,2)
    for i in s.rooms:
        var x = size.x / 2 + (i - (s.rooms - 1) / 2.0) * gap
        var label = room_label(v, i)
        var color = amber if i+1 == v.at else mint if label != "?" else muted
        var radius = minf(gap * 0.39,gate_h * 0.38)
        var p = Vector2(x, floor_y - gate_h + radius)
        var h = floor_y - p.y
        draw_circle(p, radius, INK)
        draw_rect(Rect2(p.x - radius, p.y, 2 * radius, h), INK)
        draw_arc(p, radius, PI, TAU, 32, color, 2, true)
        for side in [-1,1]:
            draw_line(p + Vector2(radius * side,0), p + Vector2(radius * side, h), color, 2)
        var icon = Vector2(x, floor_y - gate_h * 0.56)
        var r = radius * 0.32
        if label == "Optional":
            draw_colored_polygon(PackedVector2Array([icon + Vector2.UP*r*1.7,icon+Vector2.RIGHT*r,icon+Vector2.DOWN*r*1.7,icon+Vector2.LEFT*r]),coral)
        elif label == "Key":
            draw_arc(icon - Vector2(0,r),r*0.85,0,TAU,24,color,2,true)
            draw_line(icon, icon+Vector2(0,r*1.7),color,2)
            draw_line(icon+Vector2(0,r*1.6),icon+Vector2(r,r*1.6),color,2)
        elif label == "Lock":
            draw_arc(icon, r * 0.85, PI, TAU, 20, color, 2, true)
            _box(Rect2(icon.x - r * 1.2, icon.y, r * 2.4, r * 1.9),coral,2)
        else:
            _words(icon, label, 22, color, gap * 0.68)
        if i+1 == v.at:
            draw_circle(Vector2(x, floor_y-10),6,amber)
        _words(Vector2(x,floor_y + 15), str(i+1), 15, color)
    _words(Vector2(size.x / 2, size.y * 0.88), "Bag    /    " + ("Empty" if v.pack.is_empty() else "   +   ".join(v.pack)), 19, pale, size.x - 38)

func _lanes(_s, v):
    var horizon = size.y * 0.34
    var n = v.options.size()
    var pitch = minf(size.x / (n + 1.0), 215.0)
    var center = size.x / 2
    var y = size.y - 14
    var tint = coral if v.miss or v.reverse else mint
    draw_circle(Vector2(size.x * 0.76, horizon*0.65), horizon * 0.27, amber)
    for i in 46:
        var left = i * size.x / 46.0
        var h = horizon * (0.1 + ((i*73)%17)/71.0)
        draw_rect(Rect2(left,horizon-h,size.x/46.0 + (1 if i < 45 else 0),h),Color("#344961"))
        draw_rect(Rect2(left+5,horizon-h+5,4,2),amber if i%3 else mint)
    var w = pitch * n / 2
    draw_colored_polygon(PackedVector2Array([Vector2(center-w*0.2,horizon),Vector2(center+w*0.2,horizon),Vector2(center+w*1.44,y),Vector2(center-w*1.44,y)]),Color("#273040"))
    for i in 7:
        var band = (y - horizon) * pow(i / 7.0, 2)
        draw_line(Vector2(0,horizon + band),Vector2(size.x,horizon + band), Color(muted, 0.27), 2)
    for i in n + 1:
        var dx = (i - n / 2.0) * pitch
        var a = Vector2(center + dx * 0.2,horizon)
        var b = Vector2(center + dx * 1.44,y)
        if i == 0 or i == n:
            draw_line(a,b,tint,3,true)
        else:
            draw_dashed_line(a,b,muted,2,12)
    if not v.miss and not v.progress.laps:
        for i in n:
            var x = center + (i - (n-1) / 2.0) * pitch
            var p = Vector2(x, size.y * 0.58)
            var r = Rect2(p - Vector2(pitch * 0.3,30), Vector2(pitch * 0.6,60))
            draw_line(Vector2(x,r.end.y),Vector2(x,size.y*0.78),tint,4)
            _box(r.grow(4), tint)
            _box(r, INK)
            _words(p, v.options[i], 32, pale)
    else:
        _words(Vector2(center, size.y * 0.55),"FINISH" if v.progress.laps else "OFF COURSE",32,tint)
    var car = Vector2(center, size.y * 0.85)
    _box(Rect2(car-Vector2(39,11), Vector2(78,28)), INK,5)
    _box(Rect2(car-Vector2(28,22), Vector2(56,24)), tint,6)
    _box(Rect2(car-Vector2(22,18), Vector2(44,12)), INK,4)
    _box(Rect2(car-Vector2(37,6), Vector2(74,17)), tint,4)
    for side in [-1,1]:
        _box(Rect2(car+Vector2(side*24-7,-2), Vector2(14,6)), pale,2)
    var row = "Finish" if v.progress.laps else "Next    /    " + play.LETTERS[v.progress.index]
    _words(Vector2(center,horizon * 0.38),row + "       ·       %d resets" % v.progress.resets,18,mint)
