extends Node3D

# The controller owns movement, facing and six clips. Range.gd owns the
# course. Pass a different sliding function to advance() in your own world.
const GESTURES := ["jump", "greet", "guard"]
var profile: Dictionary
var clips: Dictionary
var motion := "still"
var phase := 0.0
var distance := 0.0
var anim: AnimationPlayer

func _ready() -> void:
    profile = JSON.parse_string(FileAccess.get_file_as_string("res://movement.json"))
    clips = profile.clips
    anim = $Model.find_children("*", "AnimationPlayer", true, false)[0]
    reset()

func reset() -> void:
    motion = "still"
    phase = 0.0
    distance = 0.0
    position = Vector3.ZERO
    rotation.y = 0.0
    show_pose()

func gesture(key: String) -> bool:
    if key == "greet" and motion == key and clips.greet.get("captured", false):
        motion = "still"
        phase = 0.0
        show_pose()
        return true
    if not key in GESTURES or motion in GESTURES:
        return false
    motion = key
    phase = 0.0
    show_pose()
    return true

func show_pose() -> void:
    if anim.assigned_animation != motion:
        anim.play(motion)
        anim.pause()
    var time := phase * float(clips[motion].seconds)
    var hold := int(profile.get("poseStep", 1))
    if hold > 1:
        time = floor(time * 24.0 / hold) * hold / 24.0
    anim.seek(time, true)

func travel(delta_xz: Vector2, slide: Callable) -> float:
    var before := Vector2(position.x, position.z)
    var next: Vector2 = slide.call(before, delta_xz) if slide.is_valid() else before + delta_xz
    position = Vector3(next.x, position.y, next.y)
    var length := before.distance_to(next)
    distance += length
    return length

func advance(direction: Vector2, running: bool, dt: float, slide: Callable = Callable()) -> void:
    var axis := direction.normalized()
    var gait := "run" if running else "walk"
    var speed := float(clips[gait].speed)
    var remaining := clampf(dt, 0.0, 0.1)
    while remaining > 0.00000001:
        var step := minf(remaining, 1.0 / 120.0)
        var acting := motion in GESTURES
        var seconds := float(clips[motion].seconds)
        if acting:
            step = minf(step, maxf(0.0, 1.0 - phase) * seconds)
        remaining -= step
        if axis != Vector2.ZERO and (not acting or motion == "jump"):
            rotation.y = rotate_toward(rotation.y, atan2(axis.x, axis.y), 13.0 * step)
        if acting:
            var old := phase
            phase += step / seconds
            if motion == "jump":
                var flight := minf(phase, float(profile.airborne[1])) - maxf(old, float(profile.airborne[0]))
                if flight > 0.0:
                    travel(axis * speed * flight * seconds, slide)
            if phase >= 0.99999999:
                motion = "still"
                phase = 0.0
            continue
        var moved := travel(axis * speed * step, slide) if axis != Vector2.ZERO else 0.0
        var next := gait if moved > 0.0000001 else "still"
        if next != motion and (next == "still" or motion == "still"):
            phase = 0.0
        motion = next
        var amount := moved / float(clips[gait].stride) if motion != "still" else step / float(clips.still.seconds)
        phase = fposmod(phase + amount, 1.0)
    show_pose()
