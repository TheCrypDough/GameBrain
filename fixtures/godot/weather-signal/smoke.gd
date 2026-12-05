extends SceneTree

const Station = preload("res://station.gd")

func _initialize() -> void:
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
	quit(0)
