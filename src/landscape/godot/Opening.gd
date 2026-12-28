extends Camera3D
# Each frame uses the same lifted, aimed camera and clock as the Studio print.
# Do not interpolate across a cut or advance the explorer during playback.
const Conditions = preload("res://Conditions.gd")
var running := false
var frames: Array = []
var fps := 24
var index := -1
var elapsed := 0.0
var resume_at := 0.0
var weather: Conditions

func setup(data: Dictionary,climate: Conditions) -> void:
	weather = climate
	if data.has("opening"):
		fps = int(data.opening.fps)
		frames = data.opening.frames
	near = .075
	far = 2600
	keep_aspect = Camera3D.KEEP_HEIGHT

func play(first_run: bool) -> void:
	if frames.is_empty():
		return
	elapsed = 0
	running = true
	resume_at = float(frames[0].time)+float(frames.size())/fps if first_run else weather.clock
	index = -1
	seek(0)
	make_current()

func seek(next: int) -> void:
	if next == index:
		return
	index = next
	var item: Dictionary = frames[index]
	position = Vector3(item.east,item.up,-item.north)
	rotation = Vector3(deg_to_rad(item.pitch),-deg_to_rad(item.heading),0)
	fov = rad_to_deg(2.*atan(10.125/item.lens))
	weather.update(item.time-weather.clock,position)

func advance(delta: float) -> bool:
	elapsed += delta
	var next := floori(elapsed*fps+.000001)
	if next >= frames.size():
		return true
	seek(next)
	return false

func finish(return_camera: Camera3D) -> void:
	if not running:
		return
	running = false
	weather.update(resume_at-weather.clock,return_camera.global_position)
	return_camera.make_current()
