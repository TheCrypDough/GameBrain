extends Control

const Station = preload("res://station.gd")
var station = Station.new()
var status: Label

func _ready() -> void:
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(center)
	var controls := VBoxContainer.new()
	center.add_child(controls)
	var title := Label.new()
	title.text = "Weather Signal"
	title.add_theme_font_size_override("font_size", 32)
	controls.add_child(title)
	var instructions := Label.new()
	instructions.name = "TuningInstructions"
	instructions.text = "Tune to channel %d and pulse %d times to restore the station." % [station.target_channel, station.required_pulses]
	controls.add_child(instructions)
	var frequency_picker := OptionButton.new()
	frequency_picker.name = "ChannelPicker"
	for frequency in [3, 5, 7, 9]:
		frequency_picker.add_item("Channel %d" % frequency, frequency)
	frequency_picker.select(0)
	station.set_frequency(3)
	frequency_picker.item_selected.connect(func(index: int) -> void:
		station.set_frequency(frequency_picker.get_item_id(index)))
	controls.add_child(frequency_picker)
	var pulse := Button.new()
	pulse.name = "SendPulse"
	pulse.text = "Send a pulse"
	pulse.pressed.connect(func() -> void:
		station.advance()
		status.text = "Signal restored." if station.signal_restored() else "Signal charge %d / %d" % [station.charge, station.required_pulses]
		if station.signal_restored():
			print(status.text))
	controls.add_child(pulse)
	status = Label.new()
	status.name = "SignalStatus"
	status.text = "Signal charge 0 / %d" % station.required_pulses
	controls.add_child(status)
	print("Weather Signal tuning: channel %d, %d pulses." % [station.target_channel, station.required_pulses])
	print("Weather Signal station panel ready.")
