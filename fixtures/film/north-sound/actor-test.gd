extends SceneTree

func _initialize():
    run.call_deferred()

func run():
    GLTFDocument.register_gltf_document_extension(GLTFDocumentExtensionConvertImporterMesh.new())
    var doc = GLTFDocument.new()
    var state = GLTFState.new()
    var result = doc.append_from_file(OS.get_cmdline_user_args()[0], state)
    if result != OK:
        print("Import failed ", result)
        quit(1)
        return
    # Match the source clock. Re-sampling at 30 fps can miss a one-frame closure.
    var actor = doc.generate_scene(state, 24.0)
    root.add_child(actor)
    var actor_head = actor.find_child("Head", true, false)
    var mouth = actor.find_child("Mouth", true, false)
    var player = actor.find_child("AnimationPlayer", true, false)
    if not actor_head or not mouth or not player:
        print("Missing joint or player")
        quit(2)
        return
    var take = player.get_animation_list()[0]
    var animation = player.get_animation(take)
    player.play(take)
    player.seek(9.0/24.0, true)
    var before = actor_head.transform
    var speaking = mouth.scale.y
    player.seek(27.0/24.0, true)
    var quiet = mouth.scale.y
    var turn = before != actor_head.transform
    if OS.get_cmdline_user_args().has("shapes"):
        var lips = actor.find_child("LipFrame", true, false)
        player.seek(3.0/24.0, true)
        var shut = mouth.scale.y < 0.17
        player.seek(5.0/24.0, true)
        var round_lips = lips.scale.x < 0.72 and lips.scale.z > 1.03
        player.seek(12.0/24.0, true)
        if not (shut and round_lips and lips.scale.x > 1.08):
            print("Missing timed lips ", shut, " ", round_lips, " ", lips.scale)
            quit(4)
            return
    var count = actor.find_children("*", "MeshInstance3D", true, false).size()
    print("GameBrain actor ", take, " ", animation.length, " s / ", animation.get_track_count(), " tracks / ", count, " meshes. speaking ", speaking, " quiet ", quiet, " head moves ", turn)
    quit(0 if is_equal_approx(animation.length, 4.0) and speaking > 0.65 and quiet < 0.1 and turn and count > 50 else 3)
