extends Node3D

const Rules = preload("res://Rules.gd")
var profile: Dictionary
var rules: Rules
var clothing: StandardMaterial3D
var cast_members := {}
var pending_arrival := ""
var from := Vector3.ZERO
var elapsed := 1.0

var sounds

func _ready() -> void:
    profile = JSON.parse_string(FileAccess.get_file_as_string("res://course.json"))
    if profile.has("levelColors"):
        add_child(load("res://LevelColors.gd").new(profile.levelColors))
    if profile.has("sounds") or profile.has("playHints") or profile.has("films"):
        sounds = load("res://ActionSounds.gd").new()
        sounds.kind = "quest"
        add_child(sounds)
    rules = Rules.new(profile.quest)
    $Sky.environment = Environment.new()
    $Sky.environment.background_mode = Environment.BG_COLOR
    $Sky.environment.background_color = Color("#132321")
    $Sky.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    $Sky.environment.ambient_light_color = Color("#fff2d9")
    $Sky.environment.ambient_light_energy = 0.29
    $Camera.position = Vector3(2.85,16,10)
    $Camera.look_at(Vector3(2.85,0,0))
    $Sun.light_energy = 0.36
    $Sun.shadow_opacity = 0.50
    make_traveler()
    dress_cast()
    make_change()
    $HUD/Panel.setup(self)
    refresh()

func mark(index: int) -> Vector3:
    var point: Array = rules.d.points[index]
    return Vector3((point[0]-10.0)*0.55,0.08,(point[1]-6.0)*0.55)

func prop(holder: Node3D,where: Vector3,size: Vector3,ink: Color,kind := "") -> StandardMaterial3D:
    var piece := MeshInstance3D.new()
    if kind == "cone":
        var cone := CylinderMesh.new()
        cone.height = 1.0
        cone.top_radius = 0.16
        piece.mesh = cone
    elif kind == "box":
        piece.mesh = BoxMesh.new()
    else:
        piece.mesh = SphereMesh.new()
    piece.position = where
    piece.scale = size
    var color := StandardMaterial3D.new()
    color.albedo_color = ink
    color.roughness = 0.8
    piece.material_override = color
    holder.add_child(piece)
    return color

func make_traveler() -> void:
    var navy := Color("#192947")
    var yellow := Color("#ffad28")
    prop($Traveler,Vector3(0,0.07,0),Vector3(0.48,0.13,0.43),navy)
    prop($Traveler,Vector3(0,0.28,0),Vector3(0.45,0.38,0.44),navy,"cone")
    clothing = prop($Traveler,Vector3(0,0.54,0),Vector3(0.42,0.43,0.41),yellow)
    prop($Traveler,Vector3(0,0.60,0.13),Vector3(0.31,0.31,0.28),navy)
    for x in [-0.055,0.055]:
        prop($Traveler,Vector3(x,0.67,0.235),Vector3(0.045,0.068,0.04),Color.WHITE)

func dress_cast() -> void:
    for role in ["maker","envoy","ally","keeper"]:
        if not role in profile.get("cast", []):
            continue
        var scene: PackedScene = load("res://" + role + ".glb")
        var actor: Node3D = scene.instantiate()
        actor.name = role
        actor.visible = false
        actor.scale = Vector3.ONE * (0.31 if role == "ally" else 0.38)
        var holder := Node3D.new()
        holder.add_child(actor)
        add_child(holder)
        var animation: AnimationPlayer = actor.find_children("*", "AnimationPlayer", true, false)[0]
        cast_members[role] = {"model":actor,"carrier":holder,"animation":animation}

func pose_cast(k: float) -> void:
    for role in cast_members:
        var person: Dictionary = cast_members[role]
        var actor: Node3D = person.model
        var carrier: Node3D = person.carrier
        var host: bool = role == "keeper"
        actor.visible = rules.m.friend if role == "ally" else host or rules.m.hero == role
        if not actor.visible:
            continue
        var point: Vector3 = $Traveler.position
        if host:
            point = mark(0) + Vector3(0.40,-0.03,0.59)
            carrier.rotation.y = -0.9 if rules.m.here == 0 else -0.16
        elif role == "ally":
            point += Vector3(-0.33,0.0,0.09)
        carrier.position = point
        var player: AnimationPlayer = person.animation
        var running := not host and k < 1.0
        var clip := "run" if running else "still"
        if player.assigned_animation != clip:
            player.play(clip)
            player.pause()
        var phase := fmod(k * 2.0, 1.0) if running else 0.25
        player.seek(phase * player.current_animation_length, true)

func make_change() -> void:
    match rules.d.memory:
        "Bloom":
            for i in range(7):
                var a := TAU*i/7
                prop($Change,Vector3(cos(a)*0.47,0.25,sin(a)*0.47),Vector3(0.25,0.27,0.25),Color("#ff69b6"))
        "Beacon":
            var color := prop($Change,Vector3(0,1.15,0),Vector3(0.5,0.62,0.5),Color("#ffe776"))
            color.emission_enabled = true
            color.emission = Color("#ffcc44")
        _:
            prop($Change,Vector3(0.22,0.6,0),Vector3(0.035,1.2,0.035),Color("#3b2924"),"box")
            prop($Change,Vector3(0.44,1,0),Vector3(0.45,0.34,0.055),Color("#fff177"),"box")

func refresh(animate := false) -> void:
    elapsed = 0.0 if animate else 1.0
    from = $Traveler.position
    $Traveler.visible = rules.m.hero != "" and not cast_members.has(rules.m.hero)
    clothing.albedo_color = Color("#47ffe1") if rules.m.hero == "envoy" else Color("#ffad28")
    $Change.visible = rules.m.end != ""
    $Change.position = mark(0 if rules.m.end == "first" else 3)
    update_traveler()
    $HUD/Panel.display()

func update_traveler() -> void:
    var to := mark(rules.m.here) + Vector3(0.0,-0.03,0.66)
    var k := smoothstep(0.0,0.49,elapsed)
    $Traveler.position = from.lerp(to,k) + Vector3.UP*sin(k*PI)*0.86
    pose_cast(k)

func _process(delta: float) -> void:
    if elapsed < 0.5:
        elapsed += delta
        update_traveler()

# Cues follow committed travel, never a restored save or a replay.
func arrival() -> String:
    var m: Dictionary = rules.m
    match m.here:
        0:
            if m.end != "" and not m.paid:
                return "arrive-town"
        1,2,3:
            if m.visits[m.here] == 1:
                return ["","arrive-mine","arrive-shop","arrive-camp"][m.here]
        4:
            if m.route == "" and (m.friend or m.key):
                return "arrive-vault"
        5:
            if m.route != "" and m.end == "":
                return "arrive-tower"
        6:
            if m.paid and m.xp >= rules.d.gateXP:
                return "arrive-gate"
    return ""

func landed() -> void:
    if sounds and pending_arrival != "":
        sounds.fire([pending_arrival])
    pending_arrival = ""

func hear(manual := true) -> void:
    var cue: String = rules.reply_cue()
    if not sounds or cue == "" or not sounds.entries.has("say-" + cue):
        return
    if manual:
        if not sounds.ready_to_play:
            sounds.announce("Sound unavailable. Read the line instead.",2.0)
            return
        sounds.enabled = true
    sounds.stop_line()
    var event := "say-" + cue
    sounds.fire([event])
    var player: AudioStreamPlayer = sounds.active.get(event)
    var face = $HUD/Panel.portrait
    if face and player and player.playing:
        var file: String = sounds.entries[event].file
        face.speak(player,profile.get("speech",{}).get(file,[]),profile.get("widths",{}).get(file,[]))

func screen(event: String) -> bool:
    return event != "" and sounds != null and sounds.cinema != null and sounds.cinema.screen([event])

func advance(key: String) -> void:
    var old: int = rules.m.here
    var before: String = rules.reply_cue()
    if rules.press(key):
        if sounds:
            sounds.stop_line()
        if sounds and old == rules.m.here:
            sounds.fire([key])
        refresh(old != rules.m.here and not $HUD/Panel.steady.button_pressed)
        if old != rules.m.here:
            pending_arrival = arrival()
        if screen(pending_arrival if old != rules.m.here else key):
            var skipped: bool = await sounds.cinema.returned
            $HUD/Panel.after_film(skipped)
        elif key == "go5":
            $HUD/Panel.play_opening()
        if not $HUD/Panel.cut_active:
            landed()
            if key in ["maker","envoy"] or old != rules.m.here or rules.reply_cue() != before:
                hear(false)

func seek(index: int) -> void:
    pending_arrival = ""
    if sounds:
        sounds.silence()
    rules.seek(index)
    refresh()
