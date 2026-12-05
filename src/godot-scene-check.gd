extends SceneTree


func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 3:
		_fail("Provide a scene, node path and position.")
		return
	var position: Variant = JSON.parse_string(args[2])
	if not position is Array or position.size() not in [2, 3]:
		_fail("Provide two or three position coordinates.")
		return

	var scene := ResourceLoader.load(args[0], "PackedScene", ResourceLoader.CACHE_MODE_IGNORE) as PackedScene
	if scene == null:
		_fail("Godot could not load the scene.")
		return
	var state := scene.get_state()
	for index in state.get_node_count():
		if str(state.get_node_path(index)).trim_prefix("./") != args[1]:
			continue
		if not _matches_position(state, index, position):
			_fail("Godot reported a different node type or stored position.")
			return
		print("GameBrain verified the saved local position.")
		quit(0)
		return
	_fail("Godot could not locate the scene node.")


func _matches_position(state: SceneState, index: int, position: Array) -> bool:
	var is_2d := position.size() == 2
	var native_type := &"Node2D" if is_2d else &"Node3D"
	var node_type := state.get_node_type(index)
	if not ClassDB.is_parent_class(node_type, native_type):
		return false
	var key := &"position" if is_2d else &"transform"
	var saved: Variant = Vector2.ZERO if is_2d else Transform3D.IDENTITY
	for property in state.get_node_property_count(index):
		var name := state.get_node_property_name(index, property)
		if not is_2d and name == &"position":
			return false
		if name == key:
			saved = state.get_node_property_value(index, property)
	if is_2d:
		return saved is Vector2 and saved == Vector2(position[0], position[1])
	return saved is Transform3D and saved.origin == Vector3(position[0], position[1], position[2])


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
