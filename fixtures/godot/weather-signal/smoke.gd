extends SceneTree

const Station = preload("res://station.gd")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var station = Station.new()
	var channel: int = station.target_channel
	var pulses: int = station.required_pulses
	station.set_frequency(channel)
	for tick in range(pulses - 1):
		station.advance()
	if station.signal_restored():
		push_error("Signal restored before the configured pulse count.")
		quit(1)
		return
	station.set_frequency(5 if channel == 3 else 3)
	station.advance()
	station.set_frequency(channel)
	for tick in range(pulses):
		if station.signal_restored():
			push_error("Wrong frequency failed to reset progress.")
			quit(1)
			return
		station.advance()
	if not station.signal_restored():
		push_error("The configured pulses failed to restore the signal.")
		quit(1)
		return
	print("Weather Signal passed: incorrect tuning resets charge; channel %d and %d correct pulses restore the signal." % [channel, pulses])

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
	var instructions := panel.find_child("TuningInstructions", true, false) as Label
	if not picker or not pulse or not status or not instructions:
		push_error("The station panel is missing a gameplay control.")
		quit(1)
		return
	if instructions.text != "Tune to channel %d and pulse %d times to restore the station." % [channel, pulses]:
		push_error("The station instructions do not match the configured tuning.")
		quit(1)
		return
	var choice := picker.get_item_index(channel)
	if choice < 0:
		push_error("The channel picker does not offer the required frequency.")
		quit(1)
		return
	picker.select(choice)
	picker.item_selected.emit(choice)
	for count in range(1, pulses + 1):
		pulse.pressed.emit()
		var expected := "Signal restored." if count == pulses else "Signal charge %d / %d" % [count, pulses]
		if status.text != expected:
			push_error("The station panel reported '%s' after pulse %d. Expected '%s'." % [status.text, count, expected])
			quit(1)
			return
	print("Weather Signal scene passed: the configured scene and its connected controls restored the signal.")
	quit(0)
