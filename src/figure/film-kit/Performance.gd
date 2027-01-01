extends Node3D

# Stage nodes and their models remain editable in the Godot scene tree.
# The director samples the saved camera only while a shot is playing.
@onready var camera: Camera3D = $Lens
var scene: Dictionary
var company: Array = []
var prop: Dictionary = {}
var rings: Array = []
var details: Array = []
var focus := 0.0
var last_time := 0.0
var plate: Sprite2D
var foreground: CanvasLayer
var fps := 24
var weather

func bind_body(node: Node3D, data: Dictionary) -> Dictionary:
    var players := node.find_children("*", "AnimationPlayer", true, false)
    var rig := {"node": node, "data": data, "player": null}
    if players.size() > 0:
        rig.player = players[0]
    if not data.external:
        for part in ["LipFrame", "Mouth", "LowerLip"]:
            rig[part] = node.find_child(part, true, false)
    if not data.shadow:
        for mesh in node.find_children("*", "MeshInstance3D", true, false):
            mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    return rig

func setup(journey) -> void:
    scene = journey.scene
    fps = int(journey.film.fps)
    for detail in scene.get("details", []):
        var target := $Location.find_child(detail.name, true, false) as Node3D
        if target:
            details.append({"node": target, "data": detail})
    for person in scene.cast:
        company.append(bind_body(get_node("Actor" + person.slot.to_upper()), person))
    if scene.has("prop"):
        prop = bind_body($Prop, scene.prop)
    background()
    for i in 2:
        var point: Vector2 = journey.goal(journey.SIDES[i])
        var color := Color("ffc36b") if i == 0 else Color("7bf6e8")
        var mark := Node3D.new()
        mark.name = "Left" if i == 0 else "Right"
        add_child(mark)
        mark.position = Vector3(point.x, 0.039, point.y)
        var ring := TorusMesh.new()
        ring.outer_radius = 0.455
        ring.inner_radius = 0.375
        marker(mark, ring, color)
        var gem := SphereMesh.new()
        gem.radius = 0.105
        gem.height = 0.27
        gem.radial_segments = 5
        gem.rings = 1
        marker(mark, gem, color)
        rings.append(mark)
    draw_frame(journey)

func marker(root: Node3D, shape: Mesh, tint: Color) -> void:
    var model := MeshInstance3D.new()
    var glow := StandardMaterial3D.new()
    glow.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    glow.albedo_color = tint
    model.mesh = shape
    model.material_override = glow
    model.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    root.add_child(model)

func background() -> void:
    if scene.has("weather"):
        weather = load("res://FilmWeather.gd").new()
        add_child(weather)
        weather.attach(scene.weather, $Location, $Key)
        return
    var env := Environment.new()
    camera.environment = env
    env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    env.ambient_light_color = Color(scene.light.sky)
    env.ambient_light_energy = float(scene.light.ambient) * 0.26
    var setting: String = scene.plan.set
    if setting == "key":
        env.background_mode = Environment.BG_COLOR
        env.background_color = Color.GREEN
        return
    if setting == "photo" and scene.plan.plate.mode == "flat":
        env.background_mode = Environment.BG_CANVAS
        env.background_canvas_max_layer = -2
        var layer := CanvasLayer.new()
        layer.layer = -2
        add_child(layer)
        plate = Sprite2D.new()
        plate.texture = load("res://" + scene.files.plate)
        layer.add_child(plate)
        if scene.plan.plate.has("front"):
            foreground = CanvasLayer.new()
            foreground.name = "Foreground"
            foreground.layer = -1
            add_child(foreground)
            var pixels := plate.texture.get_size()
            for contour in scene.plan.plate.front:
                var vertices := PackedVector2Array()
                var coords := PackedVector2Array()
                for point in contour:
                    var uv := Vector2(point[0], point[1]) * pixels / 10000.0
                    coords.append(uv)
                    vertices.append(uv - pixels * 0.5)
                var cutout := Polygon2D.new()
                cutout.texture = plate.texture
                cutout.polygon = vertices
                cutout.uv = coords
                foreground.add_child(cutout)
        get_viewport().size_changed.connect(frame_photo)
        frame_photo()
        return
    env.background_mode = Environment.BG_SKY
    env.sky = Sky.new()
    if setting == "photo":
        var panorama := PanoramaSkyMaterial.new()
        panorama.panorama = load("res://" + scene.files.plate)
        env.sky.sky_material = panorama
        env.sky_rotation = Vector3(deg_to_rad(-scene.plan.plate.tilt), deg_to_rad(scene.plan.plate.heading), 0)
        return
    var sky := ProceduralSkyMaterial.new()
    var palette := [Color("576479"), Color("a8b6cd")]
    if setting == "arcade":
        palette = [Color("7baccb"), Color("ffe5ac")]
    elif setting == "terrace":
        palette = [Color("172450"), Color("ed9176")]
    elif scene.has("night"):
        palette = [Color(scene.night.zenith), Color(scene.night.horizon)]
    sky.sun_angle_max = 0.0
    sky.sky_top_color = palette[0]
    sky.sky_horizon_color = palette[1]
    sky.ground_horizon_color = palette[1]
    sky.ground_bottom_color = Color(scene.light.ground)
    sky.sky_curve = 0.14
    env.sky.sky_material = sky
    env.fog_enabled = true
    env.fog_light_color = palette[1]
    env.fog_density = 0.006 if setting == "location" else 0.014

func frame_photo() -> void:
    var spec: Dictionary = scene.plan.plate
    var size := get_viewport().get_visible_rect().size
    var image := plate.texture.get_size()
    var factor: float = maxf(size.x/image.x, size.y/image.y) * spec.zoom / 100.0
    plate.scale = Vector2.ONE * factor
    plate.position = size * 0.5 + (image * factor - size) * Vector2(-spec.x, spec.y) * 0.005
    if foreground:
        foreground.offset = plate.position
        foreground.scale = plate.scale

func speak(rig: Dictionary, samples: Array, frame: int) -> void:
    if rig.data.external:
        return
    var pose: Array = samples[frame] if frame >= 0 and frame < samples.size() else [0, 100]
    var amount := float(pose[0]) / 100
    var width := float(pose[1]) / 100
    rig.LipFrame.scale = Vector3(width, 1, 1 + 0.13 * (1 - width))
    rig.Mouth.scale = Vector3(1 - 0.078 * amount, 0.02 + 0.98 * amount, 1)
    rig.LowerLip.position = Vector3(0, -0.073 * amount, -0.009 * amount)
    rig.LowerLip.scale = Vector3(1 - 0.195 * amount, 1, 1)

func sample_clip(rig: Dictionary, motion: String, seconds: float) -> void:
    if motion == "":
        return
    var player: AnimationPlayer = rig.player
    if player.assigned_animation != motion:
        player.play(motion)
        player.pause()
    player.seek(seconds, true)

func recorded(rig: Dictionary, frame: int) -> void:
    var data: Dictionary = rig.data
    var pose: Array = data.samples[frame]
    var node: Node3D = rig.node
    node.rotation_degrees.y = data.yaw
    node.position = Vector3(data.x, data.y, data.z) + node.basis.z * pose[1]
    sample_clip(rig, data.motion, pose[0])
    if not data.external:
        speak(rig, scene.mouths.get(data.slot, []), frame)

func acting(rig: Dictionary, state, lead: bool) -> void:
    var node: Node3D = rig.node
    var data: Dictionary = rig.data
    var point: Vector2 = state.point
    var yaw: float = state.turn if lead else atan2(point.x - data.x, point.y)
    if data.external:
        yaw += deg_to_rad(data.yaw - (data.mark if state.settings.has("talk") or scene.has("floor") else 0.0))
    node.rotation.y = yaw
    node.position = Vector3(point.x, 0, point.y) if lead else Vector3(data.x, 0, 0)
    var motion: String = state.motion if lead else state.guest
    var controls: bool = data.clips[motion].has("action")
    var duration := float(data.clips[motion].seconds)
    var seconds: float = duration * state.phase if lead else state.guest_time
    if data.external and not controls:
        motion = data.motion
        duration = data.duration
        seconds = (state.frame + floorf(fps * state.time)) / fps
        seconds = floorf(seconds * fps / scene.step) * scene.step / fps * data.speed
        if duration > 0:
            seconds = fposmod(seconds, duration)
    else:
        if not lead and seconds >= duration:
            motion = "still"
            seconds = fposmod(seconds - duration, data.clips.still.seconds)
        if scene.step > 1:
            seconds = floorf(seconds * fps / scene.step) * scene.step / fps
    if controls:
        motion = "Take" + str(int(data.clips[motion].action))
    sample_clip(rig, motion, seconds)
    var speaks: bool = state.mode == "talk" and (state.cue == "choice") == lead
    speak(rig, scene.speaking.get(state.cue, []) if speaks else [], int(state.cue_time * fps))

func direct(state) -> void:
    var tall := 1.8
    for person in scene.cast:
        tall = maxf(tall, person.top)
    var ratio: float = float(scene.width) / scene.height
    var dt := maxf(0.0, state.time - last_time)
    var speaking: bool = state.mode == "talk"
    focus = lerpf(focus, 1 if speaking else 0, minf(1, dt * 9))
    var wide := maxf(maxf(6, (tall + 1.94) * 1.35), 9.84 / ratio) + 1
    var close := maxf((tall + 0.50) * 1.52, 3.55 / ratio)
    var center := Vector3((state.point.x + state.partner) * 0.5 * focus, tall * (0.46 + 0.08 * focus), 0.25 + 0.26 * focus)
    var tilt := Vector3(signf(state.partner) * 0.2 * focus, 0.32 - 0.25 * focus, 1)
    camera.fov = 39
    camera.position = center + tilt.normalized() * lerpf(wide, close, focus)
    camera.look_at(center)

# Continue the film from the actual approach point, even if a player
# stopped short of the centre of the mark. Keep authored object cameras.
func rejoin_player(state) -> void:
    if state.chosen == "" or not scene.has("floor") or not scene.floor.routes[state.chosen].has("face"):
        return
    var player: Dictionary = company[state.actor]
    var data: Dictionary = player.data
    var node: Node3D = player.node
    var before := node.position
    node.position = Vector3(state.point.x, 0, state.point.y)
    node.rotation.y = state.turn + deg_to_rad(data.yaw - data.mark)
    for part in scene.shots:
        if state.frame >= part.end:
            continue
        var shot: Dictionary = scene.plan.shots[int(part.index)]
        if not shot.has("track") and (shot.view == data.slot or shot.view == "stage" and company.size() == 1):
            camera.position += node.position - before
        break

# The GLB keeps pivots in object space. Drive only a named part on the set
# from the same sampled curves as the Studio and the offline player.
func respond(state) -> void:
    for part in details:
        var data: Dictionary = part.data
        var progress := 0.0
        if data.event == "film":
            progress = (state.frame - int(data.cue.at)) / float(data.cue.span - 1)
        elif data.event == "control":
            if state.interactive or state.chosen != "":
                progress = state.time / float(data.seconds)
        elif state.chosen != "" and (data.event == "either" or data.event == state.chosen):
            progress = state.phase if state.interactive else 1.0
        var keys: Array = data.samples
        var x := clampf(progress, 0.0, 1.0) * (keys.size() - 1)
        var idx := mini(int(x), keys.size() - 2)
        var value := lerpf(float(keys[idx]), float(keys[idx + 1]), x - idx)
        var node: Node3D = part.node
        match data.channel:
            "position":
                node.position.z = value
            "scale":
                node.scale.y = value
            "rotation":
                if data.axis == "x":
                    node.rotation.x = value
                else:
                    node.rotation.z = value

func draw_frame(state) -> void:
    respond(state)
    if state.time < last_time or not state.interactive:
        focus = 0
    for index in company.size():
        if state.interactive and (index == state.actor or state.settings.has("talk")):
            acting(company[index], state, index == state.actor)
        else:
            recorded(company[index], state.frame)
    if not prop.is_empty():
        recorded(prop, state.frame)
    for i in 2:
        rings[i].visible = state.interactive and state.mode != "talk"
        var active: bool = state.side == state.SIDES[i]
        rings[i].get_child(0).scale = Vector3.ONE * (1.19 if active else 1.0)
        var diamond: Node3D = rings[i].get_child(1)
        diamond.visible = not active
        diamond.position.y = 0.5 + sin(state.time * 2.7) * 0.058
        diamond.rotation.y = state.time * 1.6
    if foreground:
        foreground.visible = not state.interactive
    camera.near = 0.04
    if state.interactive:
        direct(state)
        if state.mode == "react" and state.phase < 0.94:
            for part in details:
                if part.data.event != state.chosen or not part.data.has("insert"):
                    continue
                var cue: Dictionary = part.data.insert
                var origin: Array = cue.position
                var target: Array = cue.center
                camera.fov = cue.fov
                camera.near = cue.near
                camera.position = Vector3(origin[0], origin[1], origin[2])
                camera.look_at(Vector3(target[0], target[1], target[2]))
                break
    else:
        var v: Array = scene.camera[state.frame]
        camera.position = Vector3(v[0], v[1], v[2])
        camera.quaternion = Quaternion(v[3], v[4], v[5], v[6]).normalized()
        camera.fov = v[7]
        rejoin_player(state)
    if weather:
        weather.sample_at(float(state.frame) / fps + (state.time if state.interactive else 0.0), camera.global_position)
    last_time = state.time
