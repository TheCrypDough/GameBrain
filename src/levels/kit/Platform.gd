extends "res://Board.gd"

const COLORS = {
    "Apricot": ["feab74","f27762","b45456","743d51","ffdf8d","41314c"],
    "Moonrise": ["6666c2","b292d9","694796","453464","c3dafb","242849"],
    "Rainforest": ["6fcdae","42a7ad","257882","155269","99f3aa","183750"]
}

var sheets: Array[Texture2D] = []

func player(feet: Vector2) -> void:
    if sheets.is_empty():
        for action in data.actor.actions:
            sheets.append(load("res://" + str(action.file)))
    var index := int(data.actor.slots[rules.action])
    var item: Dictionary = data.actor.actions[index]
    var frame := floori((rules.tick - rules.action_at) * item.fps / 60.0)
    if rules.action in ["idle", "run"]:
        frame %= int(item.frames)
    else:
        frame = mini(frame, int(item.frames) - 1)
    var pose := 0
    for duration in item.holds:
        if frame < duration:
            break
        frame -= int(duration)
        pose += 1
    var cell := Vector2(pose % int(item.cols), floori(pose / float(item.cols)))
    var source := Rect2(cell * float(item.edge), Vector2.ONE * float(item.edge))
    var size := CELL * 1.32
    var tint := Color(1,1,1,0.55 if rules.flash % 5 >= 3 else 1.0)
    draw_set_transform(feet,0,Vector2(rules.facing,1))
    draw_texture_rect_region(sheets[index],Rect2(-size/2,-size,size,size),source,tint)
    draw_set_transform(Vector2.ZERO)

func landscape(p: Array) -> void:
    draw_rect(Rect2(0,0,1200,700),Color(p[0]))
    draw_circle(Vector2(900 - rules.camera * 3,195),104,PAPER)
    for layer in 3:
        var delay := fmod(rules.camera * (3 + 6 * layer) + 82 * layer, 320.0)
        var line := 275.0 + layer * 122.0
        draw_rect(Rect2(0,line,1200,700-line),Color(p[1+layer]))
        for k in range(-1,6):
            var at := 320.0 * k - delay
            var points := PackedVector2Array([Vector2(at-90,line+1),Vector2(at+98,line-109-27*layer),
                Vector2(at+148,line-87), Vector2(at+237,line-155), Vector2(at+430,line+1)])
            draw_colored_polygon(points,Color(p[1+layer]))

func _draw() -> void:
    if rules == null:
        return
    var p: Array = COLORS[data.theme]
    landscape(p)
    var scroll := rules.camera * CELL
    for y in int(data.height):
        for x in range(maxi(0,floori(rules.camera)-3),mini(int(data.columns),ceili(rules.camera + data.visible))):
            var tile := rules.tile(x,y)
            if tile == ".":
                continue
            var at := Vector2(x * CELL - scroll,y * CELL)
            var pos := at + Vector2(25,25)
            var key := y * int(data.columns) + x
            match tile:
                "#":
                    draw_rect(Rect2(at, Vector2(50,50)),Color(p[5]))
                    draw_rect(Rect2(at + Vector2(3,3), Vector2(44,44)),Color(p[3]).lerp(Color(p[5]),0.5))
                    if rules.tile(x,y-1) != "#":
                        draw_rect(Rect2(at, Vector2(50,9)), Color(p[4]))
                "=", "~":
                    if tile == "~":
                        at.x = rules.ferry(x,rules.tick) * CELL - scroll
                    draw_rect(Rect2(at, Vector2(50,15)),INK)
                    draw_rect(Rect2(at, Vector2(50,6)), MINT if tile == "~" else PAPER)
                "!":
                    for shift in [0,23]:
                        var o := at + Vector2(shift,0)
                        draw_colored_polygon(PackedVector2Array([o+Vector2(1,50),o+Vector2(13,9),o+Vector2(25,50)]),PEACH)
                        draw_line(o+Vector2(1,50),o+Vector2(13,9),PAPER,3)
                "+":
                    draw_rect(Rect2(at, Vector2(50,9)), MINT)
                    draw_polyline(PackedVector2Array([pos+Vector2(-16,-11),pos+Vector2(14,-3),pos+Vector2(-14,6),pos+Vector2(16,14)]),MINT,5)
                "*":
                    if not rules.stars.has(key):
                        pos.y += 4 * sin(0.064 * rules.tick + x)
                        draw_circle(pos, 16, INK)
                        draw_colored_polygon(PackedVector2Array([pos+Vector2(0,-14),pos+Vector2(11,0),pos+Vector2(0,14),pos+Vector2(-11,0)]),GOLD)
                "F":
                    flag(pos,key == rules.checkpoint)
    var goal := Vector2(int(data.gate) % int(data.columns), floor(data.gate / data.columns))
    gate(goal * CELL + Vector2(25-scroll,25), true)
    if data.has("actor"):
        player(Vector2(rules.x * CELL - scroll, rules.y * CELL))
    else:
        var hero := Vector2(rules.x * CELL - scroll, rules.y * CELL - 23)
        draw_circle(hero,21,INK)
        draw_circle(hero,16,PEACH if rules.flash else MINT)
        draw_rect(Rect2(hero + Vector2(7*rules.facing-7,-9),Vector2(14,8)),INK)
        var stride := sin(0.4 * rules.tick) * 4.0 if rules.grounded else 0.0
        for i in [-1,1]:
            draw_circle(hero + Vector2(i*9,15+i*stride),5,PAPER)
    banner("Sparks   %d / %d      •      %d%%  across" % [rules.stars.size(),data.total,floori(100 * rules.x / data.columns)],
        "A D or arrows  Move      Space  Jump      Hold for height      Collect sparks or race to the gate","Across the finish")
