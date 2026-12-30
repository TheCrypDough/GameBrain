extends Node3D

const Rules = preload("res://Rules.gd")
var profile: Dictionary
var rules: Rules
var walker := Node3D.new()
var legs: Array[MeshInstance3D] = []
var lights: Array[MeshInstance3D] = []
var terrain: Array[MeshInstance3D] = []
var turn := 0
var map := false
var jumping := false
var demo := false
var cursor := 0
var last := Vector3.ZERO
var travel := 0.0
var duration := 0.18
var leap := false
var pending := -1
var message := ""
var clock := 0.0

func part(parent: Node3D, pos: Vector3, size: Vector3, color: Color, glow := false) -> MeshInstance3D:
    var obj := MeshInstance3D.new()
    var mesh := BoxMesh.new()
    mesh.size = size
    var finish := StandardMaterial3D.new()
    finish.albedo_color = color
    finish.emission_enabled = glow
    finish.emission = color
    mesh.material = finish
    obj.mesh = mesh
    obj.position = pos
    parent.add_child(obj)
    return obj

var sounds

func _ready() -> void:
    profile = JSON.parse_string(FileAccess.get_file_as_string("res://course.json"))
    if profile.has("levelColors"):
        add_child(load("res://LevelColors.gd").new(profile.levelColors))
    if profile.has("sounds") or profile.has("playHints") or profile.has("films"):
        sounds = load("res://ActionSounds.gd").new()
        sounds.kind = "voxel"
        add_child(sounds)
    var sky := Environment.new()
    sky.background_mode = Environment.BG_COLOR
    sky.background_color = Color("a8d7e6")
    sky.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    sky.ambient_light_color = Color("ffeada")
    sky.ambient_light_energy = 0.65
    $Sky.environment = sky
    for piece in $Scenery.find_children("*","MeshInstance3D",true,false):
        terrain.append(piece)
    for pos in [Vector3(-32,1.8,0),Vector3(32,1.8,0),Vector3(0,1.8,-32),Vector3(0,1.8,32)]:
        part(self,pos,Vector3(40,0.08,104) if pos.x else Vector3(24,0.08,40),Color("438da6"))
    walker.name = "Explorer"
    add_child(walker)
    part(walker,Vector3(0,0.71,0),Vector3(0.43,0.44,0.39),Color("e65231"))
    part(walker,Vector3(0,0.7,-0.19),Vector3(0.33,0.23,0.12),Color("ffebbd"))
    part(walker,Vector3(0,0.38,0),Vector3(0.32,0.34,0.26),Color("bc3725"))
    part(walker,Vector3(0,0.41,0.18),Vector3(0.24,0.25,0.16),Color("237979"))
    for sign in [-1,1]:
        part(walker,Vector3(sign*0.08,0.71,-0.26),Vector3(0.04,0.085,0.03),Color("202136"))
        legs.append(part(walker,Vector3(sign*0.08,0.115,0),Vector3(0.12,0.23,0.15),Color("192a46")))
    for i in range(1,profile.points.size()):
        var gem := part(self,Vector3.ZERO,Vector3.ONE*0.35,Color("ffe089"),true)
        gem.rotation.z = PI/4.0
        lights.append(gem)
    restart()

func restart() -> void:
    if sounds and rules:
        sounds.silence()
    rules = Rules.new(profile)
    cursor = 0
    demo = false
    jumping = false
    travel = 0.0
    pending = -1
    message = ""
    walker.rotation.y = 0
    walker.position = rules.to_stage(rules.at)
    sync_view()

func command(id: String) -> void:
    match id:
        "reset":
            restart()
        "watch":
            if demo:
                demo = false
            else:
                restart()
                demo = true
        "jump":
            demo = false
            jumping = not jumping
        "back":
            demo = false
            pending = -1
            jumping = false
            travel = 0.0
            message = ""
            if sounds:
                sounds.silence()
            rules.recover()
            walker.position = rules.to_stage(rules.at)
        "left", "right":
            turn = posmod(turn + (1 if id == "right" else -1),4)
            map = false
        "map":
            map = not map
    sync_view()

func direction(id: int) -> void:
    demo = false
    pending = posmod(id - (0 if map else turn),4) + (4 if jumping else 0)
    jumping = false

func _unhandled_input(event: InputEvent) -> void:
    if event is InputEventKey and event.pressed:
        var code = event.keycode
        var keys := {KEY_UP:0, KEY_RIGHT:1, KEY_DOWN:2, KEY_LEFT:3, KEY_W:0, KEY_D:1, KEY_S:2, KEY_A:3}
        if keys.has(code):
            direction(keys[code])
        elif not event.echo:
            var actions := {KEY_SPACE:"jump",KEY_R:"reset",KEY_B:"back",KEY_Q:"left",KEY_E:"right",KEY_M:"map",KEY_V:"watch"}
            if actions.has(code):
                command(actions[code])
    if event is InputEventJoypadButton and event.pressed:
        var pad := {JOY_BUTTON_DPAD_UP:0,JOY_BUTTON_DPAD_RIGHT:1,JOY_BUTTON_DPAD_DOWN:2,JOY_BUTTON_DPAD_LEFT:3}
        if pad.has(event.button_index):
            direction(pad[event.button_index])
        elif event.button_index == JOY_BUTTON_A:
            command("jump")
        elif event.button_index == JOY_BUTTON_B:
            command("back")

func begin_move(action: int) -> void:
    if rules.won:
        return
    last = walker.position
    if sounds:
        sounds.watch(rules)
    if rules.move(action):
        if sounds:
            sounds.finish(rules)
        leap = action >= 4
        duration = 0.32 if leap else 0.18
        travel = duration
        walker.rotation.y = -float(action % 4) * PI / 2.0
        message = ""
    else:
        message = "Blocked"
        demo = false

func _physics_process(delta: float) -> void:
    clock += delta
    if travel > 0:
        travel = maxf(0.0,travel-delta)
        var t := 1.0 - travel/duration
        var dest := rules.to_stage(rules.at)
        walker.position = last.lerp(dest,smoothstep(0.0,1.0,t))
        if leap:
            var peak := last.y + float(profile.rise)*float(profile.metres)
            var end_y := last.y if t < 0.5 else dest.y
            walker.position.y = peak - (peak-end_y)*pow(2*t-1,2)
        else:
            walker.position.y += 0.07*sin(t*PI)
        var amount := 0.45*sin(t*PI)*(1.0 if rules.steps%2 else -1.0)
        legs[0].rotation.x = amount
        legs[1].rotation.x = -amount
    if travel <= 0:
        if pending >= 0:
            begin_move(pending)
            pending = -1
        elif demo and cursor < profile.route.size():
            begin_move(int(profile.route[cursor]))
            cursor += 1
        else:
            demo = false
    sync_view()

func sync_view() -> void:
    var aim := walker.position + Vector3.UP * 0.4
    var yaw := turn * PI/2.0 + 0.28
    var dir := Vector3(sin(yaw),1.15,cos(yaw))
    if map:
        aim = Vector3(0,3.5,0)
        dir = Vector3(0,1,0.0001)
    $Camera.position = aim + dir.normalized() * 62
    $Camera.look_at(aim,Vector3.UP)
    $Camera.size = 30.0 if map else 7.4
    var budget := int(profile.budget)
    var far := 10.0 if profile.horizon == "Near" else 18.0
    var pos := rules.spot(rules.at)
    for mesh in terrain:
        var c := mesh.get_aabb().get_center()
        var mid := Vector2(floorf((c.x+12.0)/8.0)*16.0+8.0,floorf((c.z+12.0)/8.0)*16.0+8.0)
        var gap := ((mid-Vector2(pos.x,pos.z)).abs()-Vector2(8,8)).max(Vector2.ZERO).length()
        if map or profile.horizon == "Whole island":
            mesh.visible = true
        elif gap > far:
            mesh.visible = false
        elif not mesh.visible and budget > 0:
            mesh.visible = true
            budget -= 1
    for i in range(lights.size()):
        var gem := lights[i]
        var spot = profile.points[i+1]
        gem.visible = i+1 >= rules.target
        gem.scale = Vector3.ONE * (1.4 if i+1 == rules.target else 0.65)
        gem.position = rules.to_stage(int(spot.at)) + Vector3.UP * ((2.5 if i==3 else 0.9) + 0.09*sin(clock*3+i))
        gem.rotation.y = clock
    $HUD/Panel.queue_redraw()
