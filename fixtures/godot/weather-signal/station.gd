extends RefCounted

var frequency := 0
var charge := 0

func set_frequency(value: int) -> void:
	frequency = value

func advance() -> void:
	charge = mini(charge + 1, 3) if frequency == 7 else 0

func signal_restored() -> bool:
	return charge == 3
