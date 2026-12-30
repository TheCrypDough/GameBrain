extends Node3D

const Rules = preload("res://Rules.gd")
var profile: Dictionary
var rules: Rules
var walkers: Array[Node3D] = []
var animation: Array[AnimationPlayer] = []
var time := 1.6
var from := []
var view := 0
var running := false
var countdown := 0.0

var sounds

func _ready() -> void:
    profile = JSON.parse_string(FileAccess.get_file_as_string("res://course.json"))
    if profile.has("levelColors"):
        add_child(load("res://LevelColors.gd").new(profile.levelColors))
    if profile.has("sounds") or profile.has("playHints") or profile.has("films"):
        sounds = load("res://ActionSounds.gd").new()
        sounds.kind = "life"
        add_child(sounds)
    rules = Rules.new(profile)
    $Sky.environment = Environment.new()
    $Sky.environment.background_mode = Environment.BG_COLOR
    $Sky.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    for child in [$A,$B]:
        walkers.append(child)
        animation.append(child.find_children("*","AnimationPlayer",true,false)[0])
    $HUD/Panel.setup(self)
    refresh()

func refresh(previous := []) -> void:
    from = previous
    time = 1.6 if previous.is_empty() else 0.0
    var day := maxf(0.08,sin(PI*(rules.hour-6)/14.0))
    $Sun.light_energy = 0.2+0.62*day
    $Sun.rotation_degrees = Vector3(-38.0-day*19.0,(rules.hour-14.0)*8.0,0.0)
    var sky: Environment = $Sky.environment
    sky.background_color = Color("18264b").lerp(Color("587a82") if profile.household.level.home != "Skyline" else Color("4e668e"),day)
    sky.ambient_light_color = Color("bdc6ff").lerp(Color("fffae4"),day)
    sky.ambient_light_energy = 0.36+day*0.29
    $Lamp.light_energy = 1.5+(1.0-day)*4.0
    if rules.status != "playing":
        running = false
    sync_view()
    $HUD/Panel.update_day()

func advance(inputs: Array) -> void:
    if rules.status != "playing":
        return
    var previous := [rules.people[0].where,rules.people[1].where]
    if sounds:
        sounds.watch(rules)
    rules.step(inputs)
    if sounds:
        sounds.finish(rules)
    $HUD/Panel.reset_choices()
    countdown = 1.8
    refresh(previous)

func seek(n: int) -> void:
    running = false
    if sounds:
        sounds.silence()
    rules.seek(n)
    $HUD/Panel.reset_choices()
    refresh()

func _process(delta: float) -> void:
    time += delta
    if running:
        countdown -= delta
        if countdown <= 0:
            advance($HUD/Panel.choices())
    sync_view()

func _notification(what: int) -> void:
    if what == NOTIFICATION_APPLICATION_FOCUS_OUT and running:
        running = false
        $HUD/Panel.update_day()

func sync_view() -> void:
    for i in range(walkers.size()):
        var loc: String = rules.people[i].where
        var mark: Array = profile.marks[loc][i]
        var old: String = loc if from.is_empty() else from[i]
        var point := Vector3(mark[0],0.034,mark[1])
        var yaw := float(mark[2])
        var pose := "greet" if loc in ["Meet","Talk"] else "still"
        if time < 1.25 and old != loc:
            var before: Array = profile.marks[old][i]
            var lane := -0.274 if i == 0 else 0.274
            var path := PackedVector3Array([Vector3(before[0],0.034,before[1]),Vector3(before[0],0.034,lane),
                Vector3(mark[0],0.034,lane),point])
            var length := 0.0
            for j in range(3):
                length += path[j].distance_to(path[j+1])
            var left := length*time/1.25
            for j in range(3):
                var diff := path[j+1] - path[j]
                if left < diff.length():
                    point = path[j] + diff.normalized()*left
                    yaw = atan2(diff.x,diff.z)
                    pose = "walk"
                    break
                left -= diff.length()
        walkers[i].position = point
        walkers[i].rotation.y = yaw
        var play := animation[i]
        if play.assigned_animation != pose:
            play.play(pose)
            play.pause()
        play.seek(fmod(time+0.17*i,play.current_animation_length),true)
    var follow := view >= 2
    var aim := walkers[view-2].position + Vector3.UP*0.94 if follow else Vector3(0,0.53,0)
    var eye := Vector3(2.5,14,15) if view == 0 else (Vector3(0,20,2) if view == 1 else Vector3(4,5,10))
    $Camera.position = aim+eye
    $Camera.look_at(aim,Vector3.UP)
    $Camera.size = 4.1 if follow else 12.2
    $Camera.h_offset = 1.0 if follow else 3.0
