extends SceneTree

const Station = preload("res://station.gd")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var station = Station.new()
	station.set_frequency(7)
	station.advance()
	station.advance()
	if station.signal_restored():
		push_error("Signal restored before three consecutive correct ticks.")
		quit(1)
		return
	station.set_frequency(3)
	station.advance()
	station.set_frequency(7)
	for tick in range(3):
		if station.signal_restored():
			push_error("Wrong frequency failed to reset progress.")
			quit(1)
			return
		station.advance()
	if not station.signal_restored():
		push_error("Three correct ticks failed to restore the signal.")
		quit(1)
		return
	print("Weather Signal passed: incorrect tuning resets charge and three correct ticks restore the signal.")

	var scene_path: String = ProjectSettings.get_setting("application/run/main_scene", "")
	if change_scene_to_file(scene_path) != OK:
		push_error("Could not load the game's configured main scene.")
		quit(1)
		return
	await scene_changed
	var panel := current_scene as Control
	if not panel or not panel.is_visible_in_tree():
		push_error("The station panel must be visible in the main scene.")
		quit(1)
		return
	var picker := panel.find_child("ChannelPicker", true, false) as OptionButton
	var pulse := panel.find_child("SendPulse", true, false) as Button
	var status := panel.find_child("SignalStatus", true, false) as Label
	if not picker or not pulse or not status:
		push_error("The station panel is missing a gameplay control.")
		quit(1)
		return
	var channel := picker.get_item_index(7)
	if channel < 0:
		push_error("The channel picker does not offer the required frequency.")
		quit(1)
		return
	picker.select(channel)
	picker.item_selected.emit(channel)
	for count in range(1, 4):
		pulse.pressed.emit()
		var expected := "Signal restored." if count == 3 else "Signal charge %d / 3" % count
		if status.text != expected:
			push_error("The station panel reported '%s' after pulse %d. Expected '%s'." % [status.text, count, expected])
			quit(1)
			return
	print("Weather Signal scene passed: the configured scene and its connected controls restored the signal.")
	quit(0)
