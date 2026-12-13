extends SceneTree

const Sampler = preload("res://sampler.gd")
const Wake = preload("res://launch-wake.gd")
const Hull = preload("res://launch-physics.gd")

func _initialize() -> void:
	var inputs = JSON.parse_string(FileAccess.get_file_as_string("res://input.json"))
	var sampler := Sampler.new({"seed": 0})
	if not sampler.load_coastal_waves(inputs.patch):
		quit(1)
		return
	record(sampler, inputs.frames, "coastal")
	if not sampler.load_regional_water(inputs.basin):
		quit(1)
		return
	record(sampler, inputs.frames, "regional")
	quit()

func record(sampler: Sampler, frames: Array, label: String) -> void:
	var wake := Wake.new(sampler)
	var hull := Hull.new(0.0, {"rafts": []})
	var file := FileAccess.open("res://" + label + ".bin", FileAccess.WRITE)
	for i in frames.size():
		var frame: Dictionary = frames[i]
		hull.point = Vector2(frame.x, frame.z)
		hull.heading = frame.heading
		hull.speed = frame.speed
		wake.advance(hull, Vector2(frame.currentEast, frame.currentNorth), 1.0 / 30)
		if (i + 1) % 15 == 0:
			file.store_buffer(wake.pixels)
	file.close()
