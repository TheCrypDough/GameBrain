extends Node3D

func _ready() -> void:
	if not ProjectSettings.get_setting("xr/openxr/enabled", false):
		push_error("The packaged relay requires its OpenXR setting.")
		get_tree().quit(1)
		return
	if DisplayServer.get_name() == "headless":
		print("Frame Relay loaded the OpenXR scene.")
		return
	var openxr := XRServer.find_interface("OpenXR")
	if openxr == null or not openxr.is_initialized():
		push_error("Open the relay with an active OpenXR runtime.")
		get_tree().quit(1)
		return
	get_viewport().use_xr = true
	$Origin/RightHand.button_pressed.connect(_on_button_pressed)

func _on_button_pressed(action: String) -> void:
	if action == "trigger_click":
		$Status.text = "Relay restored"
		$Signal.scale = Vector3.ONE * 1.35
