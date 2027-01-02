extends Node2D

# This layer sits outside the moving board and below the movie controls.
# A finger may stay on the stick while a second finger jumps or throws.
const NIGHT = Color("09151f")
const PANEL = Color("163347")
const EDGE = Color("326079")
const PRIMARY = Color("71e4c2")
const LIGHT = Color("f3fafb")
const SUB = Color("afc7d3")
const ALERT = Color("ffbc70")
var board
var sneaking := false
var quiet := false
var touch := false
var manual := false
var tall := false
var screen := Vector2.ZERO
var field := Rect2()
var stick := Vector2.ZERO
var delta_stick := Vector2.ZERO
var button := Vector2.ZERO
var radius := 0.0
var action_size := 0.0
var toggle := Rect2()
var pause_box := Rect2()
var retry_box := Rect2()
var stick_id := -1
var action_id := -1

func _init(game):
    board = game
    sneaking = game.data.has("tokens")

func _ready() -> void:
    get_viewport().size_changed.connect(arrange)
    arrange()

func arrange() -> void:
    cancel()
    screen = get_viewport_rect().size
    if screen.x <= 0 or screen.y <= 0:
        return
    var w := screen.x
    var h := screen.y
    tall = h >= w * 0.92
    touch = manual or tall or DisplayServer.is_touchscreen_available()
    visible = touch
    var zoom := minf(w / 1200, h / 800)
    var at := (screen - Vector2(1200, 800) * zoom) * 0.5
    if touch:
        if tall:
            zoom = minf(w / 1200, h * 0.425 / 700)
            at = Vector2((w - 1200 * zoom) * 0.5, minf(h * 0.14, 380.0))
            radius = minf(w * 0.216, h * 0.14)
            stick = Vector2(0.265 * w, 0.76 * h)
            button = Vector2(0.755 * w, 0.76 * h)
            action_size = radius * 0.76
            var height := minf(150, h * 0.095)
            toggle = Rect2(button.x - 195, button.y + action_size + height * 0.28, 390, height)
            pause_box = Rect2(w - height - 40, (at.y - height) * 0.5, height, height)
        else:
            zoom = minf(w * 0.594 / 1200, h * 0.72 / 700)
            at = (screen - Vector2(1200, 700) * zoom) * 0.5
            radius = minf(at.x * 0.90 / 2, h * 0.23)
            action_size = radius * 0.82
            stick = Vector2(at.x * 0.5, h * 0.60)
            button = Vector2(w - stick.x, stick.y)
            var span := minf(at.x * 0.84, 320)
            toggle = Rect2(button.x - span * 0.5, h * 0.19, span, 108)
            pause_box = Rect2(14, 20, 112, 100)
    field = Rect2(at, Vector2(1200, 700) * zoom)
    retry_box = Rect2(field.get_center() + Vector2(-160, 14), Vector2(320, 116))
    board.position = at
    board.scale = Vector2.ONE * zoom
    var grade = board.get_node_or_null("LevelColors")
    if grade:
        grade.fit_board(field)
    board.queue_redraw()
    queue_redraw()

func reset() -> void:
    quiet = false
    cancel()

# Drop fingers on an interruption. Quiet is a chosen movement mode,
# so only a new game or an explicit toggle changes it.
func cancel() -> void:
    board.pressed = false
    board.target = -1
    stick_id = -1
    action_id = -1
    delta_stick = Vector2.ZERO
    queue_redraw()

func _notification(what: int) -> void:
    if what == NOTIFICATION_PAUSED or what == NOTIFICATION_APPLICATION_FOCUS_OUT:
        cancel()

func axis() -> Vector2i:
    if delta_stick.length() < 0.19:
        return Vector2i.ZERO
    var d := delta_stick.normalized()
    return Vector2i(roundi(d.x), roundi(d.y) if sneaking else 0)

func _input(event: InputEvent) -> void:
    if get_tree().paused:
        return
    if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_T:
        manual = not manual
        arrange()
        get_viewport().set_input_as_handled()
        return
    if not touch:
        return
    if event is InputEventScreenTouch:
        if event.canceled:
            cancel()
        elif event.pressed:
            start(event.index, event.position)
        else:
            finish(event.index)
    elif event is InputEventScreenDrag:
        slide(event.index, event.position)
    elif event is InputEventMouseButton or event is InputEventMouseMotion:
        if event.device != InputEvent.DEVICE_ID_EMULATION:
            if event is InputEventMouseMotion:
                slide(-2, event.position)
            elif event.button_index == MOUSE_BUTTON_LEFT:
                if event.pressed:
                    start(-2, event.position)
                else:
                    finish(-2)
    else:
        return
    get_viewport().set_input_as_handled()
    queue_redraw()

func start(id: int, point: Vector2) -> void:
    if board.held or board.rules.won:
        if retry_box.has_point(point):
            board.restart()
        elif pause_box.has_point(point) and not board.rules.won:
            board.hold(false)
        return
    if pause_box.has_point(point):
        board.hold(true)
    elif sneaking and toggle.has_point(point):
        quiet = not quiet
    elif stick_id == -1 and point.distance_to(stick) < radius * 1.16:
        stick_id = id
        slide(id, point)
    elif action_id == -1 and point.distance_to(button) < action_size * 1.12:
        action_id = id
        board.pressed = true
        board.target = -1
    elif sneaking and field.has_point(point):
        var tile := ((point - field.position) / field.size * Vector2(board.data.columns, board.data.height)).floor()
        board.target = int(tile.x) + int(tile.y) * int(board.data.columns)
        board.pressed = true

func slide(id: int, point: Vector2) -> void:
    if id == stick_id:
        delta_stick = ((point - stick) / (radius * 0.69)).limit_length()
        if not sneaking:
            delta_stick.y = 0
    if id == action_id and point.distance_to(button) > action_size * 1.55:
        finish(id)

func finish(id: int) -> void:
    if id == stick_id:
        stick_id = -1
        delta_stick = Vector2.ZERO
    if id == action_id:
        action_id = -1

func words(c: Vector2, value: String, px: int, color: Color, span: float) -> void:
    var face := ThemeDB.fallback_font
    var n := value.length()
    while n > 0 and face.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x > span:
        n -= 1
        value = value.left(n) + "…"
    var at := Vector2(c.x - span * 0.5, c.y + (face.get_ascent(px) - face.get_descent(px)) * 0.5)
    draw_string(face, at, value, HORIZONTAL_ALIGNMENT_CENTER, span, px, color)

func panel(box: Rect2, fill: Color) -> void:
    var style := StyleBoxFlat.new()
    style.bg_color = fill
    style.set_corner_radius_all(26)
    draw_style_box(style, box)

func ring(c: Vector2, size: float, color: Color, weight: float) -> void:
    draw_arc(c, size, 0, TAU, 96, color, weight, true)

func _draw() -> void:
    if not touch or not board.rules:
        return
    var rules = board.rules
    var w := screen.x
    var h := screen.y
    var elapsed := "%.1f s" % (rules.tick / 60.0)
    var summary: String
    var status: String
    if sneaking:
        summary = "Keys  %d / %d" % [rules.keys.size(), board.data.total]
        status = "Hidden" if rules.hidden and rules.heat == "Clear" else rules.heat
    else:
        summary = "Sparks  %d / %d" % [rules.stars.size(), board.data.total]
        status = "%d%% across" % floori(100 * rules.x / board.data.columns)
    var tint := ALERT if sneaking and status not in ["Clear", "Hidden"] else PRIMARY
    var small := tall and h < 1740
    var center := field.get_center()
    var top := field.position.y
    var y := field.end.y
    var gap := mini(80, roundi((stick.y - radius - y) * 0.36))
    if tall:
        var col := w * 0.5
        var start := 48.0
        var available := pause_box.position.x - start * 2
        if not small:
            draw_string(ThemeDB.fallback_font, Vector2(start, top * 0.38), "STEALTH" if sneaking else "PLATFORM", HORIZONTAL_ALIGNMENT_LEFT, -1, 36, PRIMARY)
        var name_y := top * (0.5 if small else 0.63)
        var title := "Find the keys" if sneaking and rules.keys.size() < board.data.total else "Reach the gate"
        var face := ThemeDB.fallback_font
        draw_string(face, Vector2(start,name_y + 19), title, HORIZONTAL_ALIGNMENT_LEFT, available, 60, LIGHT)
        var stats := y + gap
        words(Vector2(w*0.185,stats), summary, 43, LIGHT, w*0.34)
        words(Vector2(col,stats),status,43,tint,w*0.29)
        words(Vector2(w*0.84,stats),elapsed,43,SUB,w*0.28)
        if not small:
            var cue := "Tap the map to aim a decoy." if sneaking else "Hold Jump to go higher."
            if sneaking:
                if rules.tick - rules.last < 72 and not rules.notice.is_empty() and rules.notice != status:
                    cue = rules.notice
                elif status == "Searching":
                    cue = "Keep out of the light."
                elif quiet:
                    cue = "Move quietly through cover to hide."
                elif rules.delay > 0:
                    cue = "The decoy is recharging."
            words(Vector2(col, stats + 121), cue, 44, SUB, w - 80)
        if h > w * 1.70:
            words(Vector2(stick.x,stick.y+radius+100), "Slide to move", 41, SUB, w*0.5)
    else:
        words(Vector2(w*0.33,top/2),summary,30,LIGHT,w*0.29)
        words(Vector2(w*0.56,top/2),status,30,tint,w*0.22)
        words(Vector2(w*0.77,top/2),elapsed,30,SUB,w*0.19)
        words(Vector2(center.x, (y+h)*0.5),"Tap the map to aim a decoy" if sneaking else "Hold Jump to go higher",29,SUB,field.size.x)
    if not rules.won:
        panel(pause_box,PANEL)
        var icon := pause_box.get_center()
        if board.held:
            draw_colored_polygon(PackedVector2Array([icon+Vector2(-16,-24),icon+Vector2(24,0),icon+Vector2(-16,24)]),PRIMARY)
        else:
            for dx in [-12,12]:
                draw_line(icon+Vector2(dx,-19),icon+Vector2(dx,19),LIGHT,10,true)
    if board.held or rules.won:
        draw_rect(field, Color("081629d9"))
        words(center - Vector2(0,60),"You made it" if rules.won else "Paused",60,LIGHT,field.size.x)
        panel(retry_box,PRIMARY)
        words(retry_box.get_center(),"Restart",44,NIGHT,310)
        return
    draw_circle(stick,radius,PANEL,true,-1,true)
    ring(stick,radius,EDGE,5)
    for d in [Vector2.LEFT,Vector2.RIGHT,Vector2.UP,Vector2.DOWN]:
        if not sneaking and d.y:
            continue
        var p: Vector2 = stick + d * radius * 0.845
        var v: Vector2 = radius * d * 0.105
        draw_polyline(PackedVector2Array([p-v-v.orthogonal(),p,p-v+v.orthogonal()]),LIGHT,radius*0.048,true)
    var grip := stick + delta_stick*radius*0.49
    draw_circle(grip,radius*0.43,PRIMARY if stick_id!=-1 else EDGE,true,-1,true)
    ring(grip,radius*0.43,PRIMARY,4)
    var busy: bool = sneaking and rules.delay > 0
    var fill := ALERT if action_id!=-1 else PANEL if busy else PRIMARY
    ring(button,action_size+10,EDGE,4)
    draw_circle(button,action_size,fill,true,-1,true)
    var label := "Decoy" if sneaking else "Jump"
    if busy:
        label = "%.1f s" % (rules.delay/60.0)
        draw_arc(button,action_size,-PI/2,TAU*(1.0-rules.delay/180.0)-PI/2,96,PRIMARY,10,true)
    words(button,label,roundi(action_size*0.42),LIGHT if busy else NIGHT,action_size*1.85)
    if sneaking:
        panel(toggle,PRIMARY if quiet else PANEL)
        words(toggle.get_center(),"Quiet on" if quiet else "Quiet off",44 if tall else 28,NIGHT if quiet else LIGHT,toggle.size.x-20)
