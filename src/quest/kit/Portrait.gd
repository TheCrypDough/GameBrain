extends TextureRect

# An isolated close-up shares the actor's imported model and materials.
# Only this instance changes expression. Nothing moves on the map.
const PEAK := 13.0 / 24.0
var view := SubViewport.new()
var targets := []
var elapsed := 0.0
var steady: CheckBox
var mood: String
var opening: Node3D
var lower: Node3D
var speaker: AudioStreamPlayer
var gaps: Array = []
var widths: Array = []
var lips: Node3D

func setup(host: Node, cue: String, reduce: CheckBox) -> void:
    steady = reduce
    var role := "keeper" if host.rules.m.here == 0 else "ally"
    mood = host.rules.d.get(cue + "Face", host.profile.defaultFaces[cue])
    var amounts: Array = host.profile.expressions.get(mood,[0.0,0.0,0.0])
    custom_minimum_size = Vector2(128,128)
    expand_mode = TextureRect.EXPAND_IGNORE_SIZE
    stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
    mouse_filter = Control.MOUSE_FILTER_IGNORE
    view.size = Vector2i(280,280)
    view.own_world_3d = true
    view.msaa_3d = Viewport.MSAA_2X
    view.gui_disable_input = true
    add_child(view)
    texture = view.get_texture()
    var actor: Node3D = load("res://" + role + ".glb").instantiate()
    view.add_child(actor)
    var player: AnimationPlayer = actor.find_children("*", "AnimationPlayer", true, false)[0]
    player.play("still")
    player.pause()
    player.seek(PEAK,true)
    var head: Node3D = actor.find_child("Head",true,false)
    if not head:
        hide()
        set_process(false)
        return
    opening = head.find_child("Mouth",true,false)
    lower = head.find_child("LowerLip",true,false)
    lips = head.find_child("LipFrame",true,false)
    var bounds := AABB(head.global_position,Vector3.ZERO)
    var weights := {
        "Smile":maxf(amounts[0],0.0),"Frown":maxf(-amounts[0],0.0),
        "Furrow":maxf(amounts[1],0.0),"Worry":maxf(-amounts[1],0.0),
        "Raise":maxf(amounts[2],0.0),"Lower":maxf(-amounts[2],0.0)
    }
    for part: MeshInstance3D in head.find_children("*","MeshInstance3D",true,false):
        bounds = bounds.merge(part.global_transform * part.get_aabb())
        for key in weights:
            var index := part.find_blend_shape_by_name(key)
            if index >= 0:
                targets.append([part,index,weights[key]])
    var eye := Camera3D.new()
    view.add_child(eye)
    eye.fov = 25.0
    var center := bounds.get_center() - Vector3.UP * bounds.size.y * 0.075
    var angle := deg_to_rad(-9.0 if role == "keeper" else 9.0)
    var direction := Vector3(sin(angle),0.052,cos(angle)).normalized()
    eye.position = center + direction
    eye.look_at(center)
    var radius := 0.1
    for i in range(8):
        var delta := eye.basis.inverse() * (bounds.get_endpoint(i) - center)
        var reach := maxf(absf(delta.x),absf(delta.y))
        radius = maxf(radius,delta.z + 1.15 * reach / tan(deg_to_rad(eye.fov/2.0)))
    eye.position = center + direction * radius
    eye.current = true
    var sky := WorldEnvironment.new()
    sky.environment = Environment.new()
    sky.environment.background_mode = Environment.BG_COLOR
    sky.environment.background_color = Color("#243b35")
    sky.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    sky.environment.ambient_light_color = Color("#f1f7ff")
    sky.environment.ambient_light_energy = 0.65
    view.add_child(sky)
    light(Vector3(-36,-38,0),1.41,Color("#fff5f1"))
    light(Vector3(-18,145,0),1.85,Color("#dfeaff"))
    if steady.button_pressed or mood == "still":
        elapsed = PEAK
    _process(0.0)

func light(angles: Vector3, strength: float, color: Color) -> void:
    var lamp := DirectionalLight3D.new()
    lamp.rotation_degrees = angles
    lamp.light_energy = strength
    lamp.light_color = color
    view.add_child(lamp)

# Use the sound player's time. Late frames never make a line run longer.
func speak(voice: AudioStreamPlayer, frames: Array, width_frames: Array = []) -> void:
    if not opening or not lower or frames.is_empty():
        return
    speaker = voice
    gaps = frames
    widths = width_frames
    set_process(true)
    _process(0.0)

func _process(delta: float) -> void:
    elapsed = PEAK if steady.button_pressed else minf(PEAK,elapsed + delta)
    var k := smoothstep(0.0,PEAK,elapsed)
    for target in targets:
        target[0].set_blend_shape_value(target[1],target[2] * k)
    if speaker:
        var index := floori(speaker.get_playback_position() * 24.0)
        var moving := speaker.playing and not steady.button_pressed
        var v := clampf(float(gaps[index])/100.0,0.0,1.0) if moving and index >= 0 and index < gaps.size() else 0.0
        if lips:
            var w := clampf(float(widths[index])/100.0,0.60,1.15) if moving and index >= 0 and index < widths.size() else 1.0
            lips.scale = Vector3(w,1.0,1.0 + 0.13*(1.0 - w))
        opening.scale = Vector3(1.0 - 0.078*v,0.02 + 0.98*v,1.0)
        lower.position = Vector3(0.0,-0.073*v,-0.009*v)
        lower.scale = Vector3(1.0 - 0.195*v,1.0,1.0)
        if not moving:
            speaker = null
    view.render_target_update_mode = SubViewport.UPDATE_ONCE
    if elapsed >= PEAK and not speaker:
        set_process(false)
