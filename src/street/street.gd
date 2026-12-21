# Open the whole folder as a Godot 4 project. The editable street and the
# four cameras live in street.glb. JSON specifies the playable lane in metres.
extends Node3D

const STAGE = preload("res://street.glb")
const MUSIC = preload("res://music.wav")
# Disable this after editing camera keys in your 3D editor.
@export var use_original_poses := true
var recipe: Dictionary
var scenery: Node3D
var walker: Camera3D
var cameras: Array[Camera3D] = []
var animation: AnimationPlayer
var music: AudioStreamPlayer
var gems: Array[MeshInstance3D] = []
var counter: Label
var watch: Button
var moves: Array[Button] = []
var east := 0.0
var north := 0.0
var picked := 0
var finished := false
var elapsed := 0.0
var film := -1.0
var meters := 0.0
var ids := 0

func _ready():
    recipe = JSON.parse_string(FileAccess.get_file_as_string("res://street.json"))
    scenery = STAGE.instantiate()
    add_child(scenery)
    for i in range(4):
        var path := "Camera_0%d" % (i+1)
        var lens: Camera3D = scenery.find_child(path, true, false)
        cameras.append(lens)
    animation = scenery.find_children("*", "AnimationPlayer", true, false)[0]
    animation.play("MarketFilm")
    animation.pause()
    walker = Camera3D.new()
    walker.fov = 67
    walker.far = 710
    add_child(walker)
    music = AudioStreamPlayer.new()
    music.stream = MUSIC
    add_child(music)
    setup_world()
    build_controls()
    reset()

func setup_world():
    var light = recipe.lighting
    var sun := DirectionalLight3D.new()
    sun.light_color = Color.from_string(light.sun, Color.WHITE)
    sun.light_energy = float(light.strength)*0.66
    sun.shadow_enabled = true
    sun.directional_shadow_max_distance = 72
    add_child(sun)
    sun.position = Vector3(-42,54,-24)
    sun.look_at(Vector3.ZERO)
    var sky := WorldEnvironment.new()
    var atmosphere := Environment.new()
    atmosphere.background_mode = Environment.BG_COLOR
    atmosphere.background_color = Color.from_string(light.horizon, Color.SKY_BLUE)
    atmosphere.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    atmosphere.ambient_light_color = Color.from_string(light.sky, Color.SKY_BLUE)
    atmosphere.ambient_light_energy = float(light.fill)*0.53
    atmosphere.fog_enabled = true
    atmosphere.fog_density = 0.008
    atmosphere.fog_light_color = atmosphere.background_color
    sky.environment = atmosphere
    add_child(sky)
    var sea := MeshInstance3D.new()
    var plane := PlaneMesh.new()
    plane.size = Vector2(640,640)
    sea.mesh = plane
    sea.position.y = -2.6
    sea.material_override = paint(light.water)
    add_child(sea)
    for lot in recipe.lots:
        var box := BoxShape3D.new()
        var h: float = 4.95 + (lot.floors-1)*2.92
        box.size = Vector3(lot.depth+0.30,h,lot.size)
        solid("Wall_"+lot.id,box,Vector3(lot.x,lot.y-1.5+h/2,32-lot.d))
    for item in recipe.fixtures:
        var cylinder := CylinderShape3D.new()
        cylinder.height = 1.4
        cylinder.radius = item.radius
        solid("Prop_"+item.lot,cylinder,Vector3(item.x,level(item.d)+0.7,32-item.d))
    for star in recipe.stars:
        var gem := MeshInstance3D.new()
        var sphere := SphereMesh.new()
        sphere.height = 1.18
        sphere.radius = 0.42
        sphere.radial_segments = 5
        sphere.rings = 2
        gem.mesh = sphere
        gem.material_override = paint("#fff069")
        gem.position = Vector3(star.x,level(star.d)+1.4,32-star.d)
        add_child(gem)
        gems.append(gem)

func paint(tone) -> StandardMaterial3D:
    var mat := StandardMaterial3D.new()
    mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    mat.albedo_color = Color.from_string(tone,Color.WHITE)
    return mat

func solid(label: String, shape: Shape3D, at: Vector3):
    var body := StaticBody3D.new()
    var collider := CollisionShape3D.new()
    body.name = label
    body.position = at
    collider.shape = shape
    body.add_child(collider)
    add_child(body)

func build_controls():
    var layer := CanvasLayer.new()
    add_child(layer)
    var bar := HBoxContainer.new()
    layer.add_child(bar)
    bar.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
    bar.grow_horizontal = Control.GROW_DIRECTION_BOTH
    bar.grow_vertical = Control.GROW_DIRECTION_BEGIN
    bar.offset_bottom = -12
    for title in ["Left","Up","Down","Right","Film","Reset"]:
        var key := Button.new()
        key.text = title
        key.focus_mode = Control.FOCUS_NONE
        key.custom_minimum_size = Vector2(74,54)
        bar.add_child(key)
        if title == "Film":
            watch = key
            key.pressed.connect(toggle_film)
        elif title == "Reset":
            key.pressed.connect(reset)
        else:
            moves.append(key)
    var panel := PanelContainer.new()
    layer.add_child(panel)
    panel.position = Vector2(14,14)
    counter = Label.new()
    counter.add_theme_font_size_override("font_size",19)
    panel.add_child(counter)

func _unhandled_key_input(event: InputEvent):
    if not event.pressed or event.echo: return
    if event.keycode == KEY_F: toggle_film()
    if event.keycode == KEY_R: reset()

func sample(d: float, column: int) -> float:
    var f := clampf(d*2,0,128)
    var index := int(f)
    return lerpf(recipe.road[index][column],recipe.road[mini(128,index+1)][column],f-index)

func road(d: float) -> float: return sample(d,0)
func level(d: float) -> float: return sample(d,1)

func blocked(x: float,d: float) -> bool:
    if d<0 or d>66 or absf(x-road(d))>recipe.settings.width/2.0+3.4: return true
    for item in recipe.fixtures:
        if Vector2(x-item.x,d-item.d).length()<item.radius+0.32: return true
    for lot in recipe.lots:
        if absf(lot.x-x)<lot.depth/2.0+0.47 and absf(lot.d-d)<lot.size/2.0+0.32: return true
    return false

func travel(forward: float, side: float, dt: float):
    if finished or film>=0: return
    var left := clampf(dt,0,0.08)
    while left>0.000001:
        var step := minf(left,1.0/90)
        left -= step
        var d := clampf(north+forward*step*5.8,0,66)
        var x := east+road(d)-road(north)
        if not blocked(x,d):
            meters+=absf(north-d)
            north = d
            east = x
        if not blocked(east+side*step*4.4,north): east+=side*step*4.4
        for star in recipe.stars:
            var i := int(star.id)
            if gems[i].visible and Vector2(east-star.x,north-star.d).length()<1.05:
                gems[i].visible=false
                picked+=1
                ids |= 1 << i
        if picked==3 and north>=63 and absf(east)<2.5:
            finished=true
            break

func reset():
    north=0
    east=0
    meters=0
    picked=0
    ids=0
    finished=false
    resume_walk()

func resume_walk():
    film = -1
    music.stop()
    watch.text="Film"
    for i in range(3): gems[i].visible = (ids & (1 << i)) == 0
    walker.current=true
    update_walk()

func update_walk():
    var aim := atan2(road(north+5)-road(north),5)
    var lift := atan2(level(north+6)-level(north)+0.23,6)
    walker.position = Vector3(east,level(north)+1.65+sin(meters*2.68)*0.033,32-north)
    walker.look_at(walker.position+Vector3(sin(aim),tan(lift),-cos(aim)))
    var cue := "Light the beacon"
    for star in recipe.stars:
        if not gems[int(star.id)].visible: continue
        var across: float = (star.x-road(star.d))-(east-road(north))
        cue = "Back" if star.d<north-0.65 else "Forward"
        if absf(across)>0.58: cue+=" + Left" if across<0 else " + Right"
        cue += "   %d m" % round(absf(north-star.d))
        break
    if picked==3 and absf(east)>2.2: cue = "Step left" if east>0 else "Step right"
    if finished: cue = "Beacon lit!   R to play again"
    counter.text="  %d / 3 stars    %s     F for film  " % [picked,cue]

func toggle_film():
    if film>=0: resume_walk()
    else:
        for g in gems: g.visible=false
        watch.text="Walk"
        film=0
        music.play()
        frame(0)

func frame(i: int):
    var pose = recipe.film.frames[i]
    var shot: int = pose.index
    var active := cameras[shot]
    active.current = true
    animation.seek(i/24.0,true)
    # Importers may resample glTF keys. Retain the original 24 fps framing.
    if use_original_poses:
        active.global_position = Vector3(pose.eye[0],pose.eye[1],pose.eye[2])
        active.look_at(Vector3(pose.look[0],pose.look[1],pose.look[2]))
        active.fov = pose.fov
    counter.text="  %s    %d / 288    F to walk  " % [recipe.film.shots[shot].name,i+1]

func _process(dt: float):
    elapsed+=dt
    if film>=0:
        film+=dt
        if film>=12: resume_walk()
        else: frame(int(film*24))
        return
    if not DisplayServer.window_is_focused(): return
    for i in range(3):
        gems[i].rotation.y=elapsed
        gems[i].position.y=level(recipe.stars[i].d)+1.38+sin(elapsed*2+i)*0.11
    var f:=Input.get_axis("ui_down","ui_up")+float(Input.is_key_pressed(KEY_W))-float(Input.is_key_pressed(KEY_S))
    var x:=Input.get_axis("ui_left","ui_right")+float(Input.is_key_pressed(KEY_D))-float(Input.is_key_pressed(KEY_A))
    f+=float(moves[1].button_pressed)-float(moves[2].button_pressed)
    x+=float(moves[3].button_pressed)-float(moves[0].button_pressed)
    travel(clampf(f,-1,1),clampf(x,-1,1),dt)
    update_walk()
