extends RefCounted

var frequency := 0
var charge := 0
var target_channel := 7
var required_pulses := 3

func _init() -> void:
	var tuning: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://tuning.json"))
	if tuning is Dictionary and tuning.has("channel") and tuning.has("pulses"):
		target_channel = int(tuning.channel)
		required_pulses = int(tuning.pulses)
	else:
		push_error("The station needs tuning.json with channel and pulses.")

func set_frequency(value: int) -> void:
	frequency = value

func advance() -> void:
	charge = mini(charge + 1, required_pulses) if frequency == target_channel else 0

func signal_restored() -> bool:
	return charge == required_pulses
