extends SceneTree

func _initialize() -> void:
	var scene := preload("res://relay.tscn").instantiate()
	var ready: bool = ProjectSettings.get_setting("xr/openxr/enabled", false) == true
	ready = ready and scene.get_node("Origin/Camera") is XRCamera3D
	ready = ready and scene.get_node("Origin/RightHand") is XRController3D
	scene.free()
	if not ready:
		push_error("The relay is missing its OpenXR settings or rig.")
		quit(1)
		return
	print("Frame Relay passed its OpenXR scene smoke test.")
	quit()
