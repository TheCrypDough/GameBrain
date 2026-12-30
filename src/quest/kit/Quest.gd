extends Node3D

const Rules = preload("res://Rules.gd")
var profile: Dictionary
var rules: Rules
var clothing: StandardMaterial3D
var from := Vector3.ZERO
var elapsed := 1.0

var sounds

func _ready() -> void:
    profile = JSON.parse_string(FileAccess.get_file_as_string("res://course.json"))
    if profile.has("sounds") or profile.has("playHints"):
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
    $Traveler.visible = rules.m.hero != ""
    clothing.albedo_color = Color("#47ffe1") if rules.m.hero == "envoy" else Color("#ffad28")
    $Change.visible = rules.m.end != ""
    $Change.position = mark(0 if rules.m.end == "first" else 3)
    update_traveler()
    $HUD/Panel.display()

func update_traveler() -> void:
    var to := mark(rules.m.here) + Vector3(-0.43,0.05,0.05)
    var k := smoothstep(0.0,0.49,elapsed)
    $Traveler.position = from.lerp(to,k) + Vector3.UP*sin(k*PI)*0.86

func _process(delta: float) -> void:
    if elapsed < 0.5:
        elapsed += delta
        update_traveler()

func advance(key: String) -> void:
    var old: int = rules.m.here
    if rules.press(key):
        if sounds:
            sounds.fire([key])
        refresh(old != rules.m.here and not $HUD/Panel.steady.button_pressed)
        if key == "go5":
            $HUD/Panel.play_opening()

func seek(index: int) -> void:
    if sounds:
        sounds.silence()
    rules.seek(index)
    refresh()
