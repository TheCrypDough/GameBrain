extends "res://Board.gd"

const COLORS = {
    "Harbor":["144559","20556b","347891","7ee7d2"],
    "Ember":["4f2730","673338","9b4b37","ffce79"],
    "Orchid":["302e5c","423577","7453a5","e2b1ff"]
}
var audio: AudioStreamPlayer
var sound := false

func _ready() -> void:
    super()
    audio = AudioStreamPlayer.new()
    add_child(audio)

func _unhandled_input(event: InputEvent) -> void:
    super(event)
    if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_M:
        sound = not sound
        if sound:
            effect("Key collected")
        else:
            audio.stop()
        queue_redraw()

func _physics_process(delta: float) -> void:
    var at := rules.last
    super(delta)
    if sound and rules.last != at:
        effect(rules.notice)

# Short non-musical noises. All events have a visual cue as well.
func effect(message: String) -> void:
    var duration := 0.24 if message in ["Alert","Caught"] else 0.16 if message == "Clear" else 0.095
    var weight := 0.17 if message in ["Key collected","Saved checkpoint"] else 1.0 if data.signal == "Static" else 0.47 if data.signal == "Click" else 0.065
    var clip := AudioStreamWAV.new()
    clip.mix_rate = 22050
    clip.format = AudioStreamWAV.FORMAT_16_BITS
    var count := floori(duration * clip.mix_rate)
    var samples := PackedByteArray()
    samples.resize(count * 2)
    var sample := 0.0
    for i in count:
        sample += weight * (randf() * 2 - 1 - sample)
        samples.encode_s16(i*2,roundi(sample * 12450 * exp(-4.8 * i / count)))
    clip.data = samples
    audio.stream = clip
    audio.play()

func cone(g: Dictionary) -> void:
    var start := Vector2(g.x,g.y) * CELL
    var tone := PEACH if g.mode in ["Alert","Suspicious"] else GOLD
    var span := deg_to_rad(data.angle)
    var point := start
    for i in 61:
        var angle: float = g.face - span * 0.5 + span * i / 60
        var next := start + Vector2.from_angle(angle) * CELL * rules.ray(g,angle,data.range)
        if i > 0:
            draw_colored_polygon(PackedVector2Array([start,point,next]),Color(tone,0.25))
            draw_line(point,next,Color(tone,0.68),1.5)
        point = next
    draw_circle(start,18,INK)
    draw_circle(start,12,tone)
    draw_line(start,start + Vector2.from_angle(g.face) * 22,PAPER,4)
    if g.meter > 0:
        draw_arc(start,22,-PI/2,TAU*g.meter/(data.exposure*60)-PI/2,32,PEACH,4,true)

func _draw() -> void:
    if rules == null:
        return
    var p: Array = COLORS[data.theme]
    draw_rect(Rect2(0,0,1200,700),Color(p[0]))
    var wave := rules.wave
    for y in int(data.height):
        for x in int(data.columns):
            var top := Vector2(x,y)*CELL
            var at := top + Vector2(25,25)
            var k := x + y * int(data.columns)
            var rect := Rect2(top + Vector2.ONE, Vector2(48,48))
            draw_rect(rect,Color(p[1]))
            match data.map[y][x]:
                "#":
                    draw_rect(rect, INK)
                    draw_rect(Rect2(top + Vector2(3,3), Vector2(44,39)),Color(p[2]))
                    draw_line(top + Vector2(7,8), top + Vector2(43,37), Color(p[1]),4)
                    draw_line(top + Vector2(7,37), top + Vector2(43,8), Color(p[1]),4)
                "~":
                    for i in 4:
                        var stem := top + Vector2(8+11*i,41)
                        draw_line(stem,stem + Vector2(7,-30+(i%2)*8),MINT,5)
                "F":
                    flag(at,k == rules.checkpoint)
                "*":
                    if not rules.keys.has(k):
                        draw_circle(at,18,INK)
                        draw_arc(at+Vector2(-6,0),7,0,TAU,24,GOLD,4)
                        draw_line(at,at+Vector2(13,0),GOLD,4)
                        draw_line(at+Vector2(11,0),at+Vector2(11,7),GOLD,4)
            if k == int(data.gate):
                gate(at,rules.keys.size() == data.total)
            if not wave.is_empty() and wave.price[k] >= 0 and wave.price[k] <= wave.radius:
                if wave.price[k] <= (rules.tick-wave.at) * 0.48:
                    draw_rect(rect, Color(Color(p[3]),0.59), false, 2.5)
    for g in rules.guards:
        cone(g)
    var hero := Vector2(rules.hero.x,rules.hero.y) * CELL
    draw_circle(hero,17,INK)
    draw_circle(hero,11,MINT if rules.hidden else PAPER)
    draw_line(hero, hero+Vector2.from_angle(rules.hero.face)*20,Color(p[2]), 5)
    var state: String = "Hidden" if rules.hidden and rules.heat == "Clear" else rules.heat
    var cue: String = rules.notice if rules.tick - rules.last < 72 else ""
    var charge := "Ready" if rules.delay == 0 else "%.1fs" % (rules.delay/60.0)
    var summary := "Keys  %d/%d      %s      Decoy  %s      %s" % [rules.keys.size(),data.total,state,charge,cue]
    var help := "WASD or arrows  Move     Shift  Quiet     Space or click  Decoy     M  Sound %s" % ("on" if sound else "off")
    banner(summary,help,"Escaped")
