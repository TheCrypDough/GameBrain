extends Node3D

# Import twice from exactly the same bytes. Keep both copies still until the
# editor chooses a source frame. Don't let an editor import preset choose it.
const RATES = [24, 30]
var copies = []

func prepare(needs_width):
    var bytes = FileAccess.get_file_as_bytes("res://actor.glb")
    if bytes.is_empty():
        return false
    var extension = GLTFDocumentExtensionConvertImporterMesh.new()
    GLTFDocument.register_gltf_document_extension(extension)
    for rate in RATES:
        var copy = load_copy(bytes, rate, needs_width)
        if copy.is_empty():
            break
        copies.append(copy)
    GLTFDocument.unregister_gltf_document_extension(extension)
    return copies.size() == RATES.size()

func load_copy(bytes, rate, needs_width):
    var doc = GLTFDocument.new()
    var state = GLTFState.new()
    if doc.append_from_buffer(bytes, "res://", state) != OK:
        return {}
    var actor = doc.generate_scene(state, float(rate))
    if actor == null:
        return {}
    add_child(actor)
    var mouth = actor.find_child("Mouth", true, false)
    var lips = actor.find_child("LipFrame", true, false)
    var head = actor.find_child("Head", true, false)
    var player = actor.find_child("AnimationPlayer", true, false)
    if not mouth or not head or (needs_width and not lips) or not player:
        return {}
    var clips = player.get_animation_list()
    if clips.size() != 1 or not is_equal_approx(player.get_animation(clips[0]).length, 4.0):
        return {}
    player.play(clips[0])
    player.pause()
    return {"actor": actor, "mouth": mouth, "lips": lips, "head": head, "player": player}

func pose(frame, which):
    var copy = copies[which]
    for i in copies.size():
        copies[i].actor.visible = i == which
    copy.player.seek((frame - 1) / 24.0, true)
    # Undo the small rest gap around the mouth. Read the resulting transforms,
    # not the source curves. Missing or smoothed keys should be visible here.
    return {
        "opening": roundi(100.0 * (copy.mouth.scale.y - 0.02) / 0.98),
        "width": roundi(100.0 * copy.lips.scale.x) if copy.lips else 100,
        "turn": rad_to_deg(copy.head.rotation.y),
        "tilt": rad_to_deg(copy.head.rotation.x)
    }

func compare():
    var differences = []
    var largest = 0
    var peak = 0
    for n in range(1, 97):
        var source = pose(n, 0)
        var second = pose(n, 1)
        var distance = maxi(absi(source.opening - second.opening), absi(source.width - second.width))
        if distance:
            differences.append(n)
        if distance > largest:
            largest = distance
            peak = n
    return {"frames": differences, "peak": peak}
