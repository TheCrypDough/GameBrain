extends Control

@onready var island = $"../.."
var buttons := {}

func _ready() -> void:
    for pair in [
        ["left","Turn L"],["right","Turn R"],["map","Map"],["watch","Watch route"],
        ["reset","Restart"],["back","Return"],["jump","Jump"],
        ["0","↑"],["1","→"],["2","↓"],["3","←"]
    ]:
        var key: String = pair[0]
        var button := Button.new()
        button.focus_mode = Control.FOCUS_NONE
        button.name = "Input_" + key
        button.text = pair[1]
        button.add_theme_font_size_override("font_size",20)
        if key.is_valid_int():
            button.pressed.connect(func(): island.direction(int(key)))
        else:
            button.pressed.connect(func(): island.command(key))
        buttons[key] = button
        add_child(button)
    resized.connect(place)
    place()

func place() -> void:
    for i in range(4):
        var key := str(i)
        buttons[key].position = Vector2(90,size.y-95) + [Vector2(0,-67),Vector2(67,0),Vector2(0,0),Vector2(-67,0)][i]
        buttons[key].size = Vector2(63,63)
    var x := size.x-315
    var y := size.y-95
    for key in ["left","right","map","reset","back","watch"]:
        var i := ["left","right","map","reset","back","watch"].find(key)
        if key == "watch":
            buttons[key].position = Vector2(size.x-161,19)
            buttons[key].size = Vector2(145,52)
        elif i < 3:
            buttons[key].position = Vector2(x+100*i,y-65)
            buttons[key].size = Vector2(94,54)
        else:
            buttons[key].position = Vector2(x+100*(i-3),y)
            buttons[key].size = Vector2(94,54)
    buttons.jump.position = Vector2(x+200,y)
    buttons.jump.size = Vector2(94,54)

func label_at(pos: Vector2, text: String, height_px: int, color: Color) -> void:
    draw_string(ThemeDB.fallback_font,pos,text,HORIZONTAL_ALIGNMENT_LEFT,-1,height_px,color)

func _draw() -> void:
    var rules = island.rules
    if rules == null:
        return
    buttons.watch.text = "Take over" if island.demo else "Watch route"
    buttons.jump.text = "Ready" if island.jumping else "Jump"
    buttons.map.text = "Follow" if island.map else "Map"
    var prompt := "Gate reached"
    if not rules.won:
        var current = island.profile.points[rules.target]
        var rel: Vector3i = rules.spot(int(current.at)) - rules.spot(rules.at)
        prompt = "%s   %d%s  %d%s" % [current.label,absi(rel.x),"E" if rel.x>=0 else "W",absi(rel.z),"S" if rel.z>=0 else "N"]
    draw_rect(Rect2(15,15,560,84),Color(0.035,0.075,0.12,0.88))
    label_at(Vector2(31,48),prompt,23,Color("ffdf8d"))
    var info := "%d / 3 lights    %d moves    %d jumps    %d seams    %s" % [
        mini(3,rules.target-1),rules.steps,rules.jumps,rules.crossings,island.message]
    label_at(Vector2(31,82),info,18,Color.WHITE)
    draw_rect(Rect2(248,size.y-79,691,48),Color(0.035,0.075,0.12,0.82))
    label_at(Vector2(264,size.y-48),"Move · WASD / arrows    Jump · Space then direction    M · Map    V · Watch",18,Color.WHITE)
