extends Control

const INK = Color("07142fee")
const ICE = Color("b4fffa")
const GOLD = Color("ffcb86")
const EXIT = Color("74fcbc")

func tag(where: Vector2, message: String, tint: Color, px := 20) -> void:
    var font := ThemeDB.fallback_font
    var wide := font.get_string_size(message, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
    draw_rect(Rect2(where - Vector2(10, px + 6), Vector2(wide + 20, px + 16)), INK)
    draw_string(font, where, message, HORIZONTAL_ALIGNMENT_LEFT, -1, px, tint)

func _draw() -> void:
    var stage = get_node("../..")
    var r = stage.rules
    if r == null:
        return
    var d: Dictionary = r.data
    var middle := size * 0.5
    var remaining: int = d.beacons.size() - r.lit.size()
    var pct := 0 if not r.shots else roundi(100.0 * r.lit.size() / r.shots)
    var count := "%d / %d   BEACONS" % [r.lit.size(), d.beacons.size()]
    tag(Vector2(32, 46), count, ICE)
    if d.feedback == "Detailed" or r.won:
        tag(Vector2(32, 94), "%.1f s    %d pulses    %d%%" % [r.tick / 60.0, r.shots, pct], Color.WHITE)
    if r.won or stage.held:
        tag(middle - Vector2(178, 0), "COURSE CLEAR    R   Restart" if r.won else "PAUSED    Esc   Resume", EXIT, 26)
        return
    if d.feedback == "Detailed" or not remaining:
        var goal := Vector2(int(d.gate) % int(d.columns) + 0.5, floor(d.gate / d.columns) + 0.5)
        var here := Vector2(r.x, r.y)
        var distance := INF
        for b in d.beacons:
            var spot := Vector2(b.x, b.y)
            if not r.lit.has(int(b.k)) and here.distance_to(spot) < distance:
                goal = spot
                distance = here.distance_to(spot)
        var dir: float = wrapf((goal - here).angle() - r.yaw, -PI, PI)
        var label := "AHEAD" if absf(dir) < 0.16 else "RIGHT" if dir > 0 else "LEFT"
        tag(Vector2(size.x - 285, 46), "%s   %s   %.1f m" % ["Beacon" if remaining else "Exit", label, here.distance_to(goal) * d.metres], GOLD if remaining else EXIT)
    if r.tick < 360:
        tag(Vector2(32, size.y - 36), "WASD  Move     Mouse or arrows  Aim     Space  Pulse     Shift  Fine     Esc  Pause", Color.WHITE)
    var color := ICE if not r.cool else GOLD
    for width in [5.0, 2.0]:
        var pen := INK if width > 2 else color
        if d.reticle == "Circle":
            draw_arc(middle, 10, 0, TAU, 40, pen, width, true)
        elif d.reticle == "Cross":
            for v in [Vector2.LEFT, Vector2.RIGHT, Vector2.UP, Vector2.DOWN]:
                draw_line(middle + v * 5, middle + v * 16, pen, width)
        else:
            for i in [-1,1]:
                for j in [-1,1]:
                    var a := middle + Vector2(i,j) * 13
                    draw_line(a, a - Vector2(7*i,0), pen, width)
                    draw_line(a, a - Vector2(0,7*j), pen, width)
    draw_circle(middle, 2, Color.WHITE)
    if r.cool:
        draw_arc(middle, 21, -PI / 2, -PI / 2 + TAU * (1.0 - r.cool / (60 * d.recharge)), 48, GOLD, 3, true)
    if r.flash:
        tag(middle + Vector2(-20, 60), "Hit" if r.hit else "Miss", EXIT if r.hit else GOLD, 17)
