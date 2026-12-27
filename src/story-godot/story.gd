extends Control

const SOUNDS := ["none", "bell", "whistle", "knock", "radio", "wave", "wind", "bird", "chime", "two-bells"]
const THEMES := ["harbor", "garden", "ridge", "orbit"]
var game: Dictionary
var turns: Array
var index := 0
var lives := 2
var moves := 0
var cue := "none"
var sounds: Dictionary
var sound_on := false
var ready_to_play := false
var cinematics: JavaScriptObject
var canvas: JavaScriptObject
var in_scene := false
@onready var stack: VBoxContainer = $Page/Choices
@onready var first: Button = $Page/Choices/First
@onready var second: Button = $Page/Choices/Second
@onready var restart: Button = $Page/Choices/Footer/Restart
@onready var enable: Button = $Page/Choices/Sound/Enable
@onready var replay: Button = $Page/Choices/Sound/Replay

func _ready() -> void:
	set_process(false)
	if OS.has_feature("web"):
		cinematics = JavaScriptBridge.get_interface("GameBrainCinematics")
		canvas = JavaScriptBridge.get_interface("document").getElementById("canvas")
		$Sky/Title.minimum_size_changed.connect(_cue_space)
	resized.connect(_layout)
	stack.minimum_size_changed.connect(_center_page)
	for button in [first, second, restart, enable, replay]:
		_style(button, button == first or button == second)
	if not _read_game():
		stack.get_node("Scene").text = "Check story.json and the sounds folder."
		for button in [first, second, restart, enable, replay]:
			button.hide()
		push_error("Could not load this illustrated story.")
		_layout()
		return
	$Sky/Title.text = game.title
	get_window().title = game.title
	stack.get_node("Goal").text = game.objective
	first.pressed.connect(choose.bind("A"))
	second.pressed.connect(choose.bind("B"))
	restart.pressed.connect(reset)
	enable.pressed.connect(_toggle)
	replay.pressed.connect(_play)
	stack.get_node("Sound").visible = not sounds.is_empty()
	ready_to_play = true
	reset()
	_layout()
	print("GameBrain story ready.")

func _read_game() -> bool:
	var data = JSON.parse_string(FileAccess.get_file_as_string("res://story.json"))
	if not data is Dictionary or data.get("schema") != 1 or data.get("chances") != 2 or not data.get("theme") in THEMES:
		return false
	for key in ["title", "objective", "ending"]:
		if not data.get(key) is String or data[key].strip_edges().is_empty():
			return false
	if not data.get("turns") is Array or data.turns.size() < 3 or data.turns.size() > 6:
		return false
	game = data
	turns = game.turns
	for item in turns:
		if not item is Dictionary or not item.get("advanceButton") in ["A", "B"]:
			return false
		for key in ["scene", "advance", "mistake", "setback"]:
			if not item.get(key) is String or item[key].strip_edges().is_empty():
				return false
		if item.advance.to_lower() == item.mistake.to_lower() or not _load_cue(item.get("sound", "none")):
			return false
	return _load_cue(game.get("endingSound", "none"))

func _load_cue(id) -> bool:
	if not id in SOUNDS:
		return false
	if id == "none" or sounds.has(id):
		return true
	var path := "res://sounds/%s.wav" % id
	# Raw files are available before editor import. A desktop build uses imported resources.
	var sound: AudioStreamWAV
	if FileAccess.file_exists(path):
		sound = AudioStreamWAV.load_from_buffer(FileAccess.get_file_as_bytes(path))
	elif ResourceLoader.exists(path):
		sound = load(path) as AudioStreamWAV
	if not sound or sound.get_length() <= 0:
		return false
	sounds[id] = sound
	return true

func _style(button: Button, choice: bool) -> void:
	button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if choice else TextServer.AUTOWRAP_OFF
	button.alignment = HORIZONTAL_ALIGNMENT_LEFT
	button.custom_minimum_size.y = 52 if choice else 44
	button.add_theme_font_size_override("font_size", 17 if choice else 14)
	button.add_theme_color_override("font_color", Color("fff3d6"))
	for state in ["normal", "hover", "focus", "pressed"]:
		var box := StyleBoxFlat.new()
		box.set_corner_radius_all(9)
		box.set_border_width_all(1)
		box.set_content_margin_all(13 if choice else 10)
		box.border_color = Color("49677b") if state == "normal" else Color("f6c278")
		box.bg_color = Color("10253a") if state == "normal" else Color("24465d")
		box.draw_center = state != "focus"
		button.add_theme_stylebox_override(state, box)

func _layout() -> void:
	var wide := size.x >= 790 and size.x > size.y
	var art := Vector2(size.x * 0.52, size.y) if wide else Vector2(size.x, minf(size.y * 0.37, 420.0))
	var pad := 36.0 if wide else 20.0
	$Sky.size = art
	$Sky/Title.position = Vector2(pad, pad)
	$Sky/Title.size.x = art.x - 2.0 * pad
	var font_size := 48 if wide else 32
	if $Sky/Title.text.length() > 32:
		font_size = 28 if wide else 20
	$Sky/Title.add_theme_font_size_override("font_size", font_size)
	$Page.position = Vector2(art.x + pad, pad) if wide else Vector2(pad, art.y + 8.0)
	$Page.size = size - $Page.position - Vector2(pad, pad)
	stack.get_node("Scene").add_theme_font_size_override("font_size", 26 if wide else 21)
	stack.add_theme_constant_override("separation", 15 if wide else 10)
	_center_page()
	_cue_space()

func _cue_space() -> void:
	if canvas and size.x > 0 and size.y > 0:
		# Give the browser the artwork bounds below the title in canvas fractions.
		# The label control can retain its original height after text reflows.
		var top: float = $Sky/Title.position.y + $Sky/Title.get_combined_minimum_size().y
		canvas.setAttribute("data-gb-story-art", "%f,%f,%f" % [$Sky.size.x / size.x, top / size.y, $Sky.size.y / size.y])

func _center_page() -> void:
	if size.x >= 790 and size.x > size.y:
		var margin := maxf(36.0, (size.y - stack.get_combined_minimum_size().y) / 2.0)
		$Page.position.y = margin
		$Page.size.y = size.y - margin - 36.0

func reset() -> void:
	if _scene_active():
		return
	if cinematics and moves > 0:
		cinematics.reportMove("Restart", "Back at start")
	index = 0
	moves = 0
	lives = 2
	_show_turn("")

func choose(side: String) -> void:
	if _scene_active() or not ready_to_play or lives == 0 or index >= turns.size() or not side in ["A", "B"]:
		return
	var current: Dictionary = turns[index]
	var advances: bool = current.advanceButton == side
	moves += 1
	if advances:
		index += 1
	else:
		lives -= 1
	if cinematics:
		# Report the previous scene's first accepted move before starting the next.
		if index == turns.size():
			_transition(current.advance, "Won", "won")
		elif lives == 0:
			_transition(current.mistake, "Lost", "lost")
		elif advances:
			_transition(current.advance, "Decision %d" % (index + 1), "advance-%d" % index)
		else:
			_transition(current.mistake, "Lost a chance", "setback")
	_show_turn("" if advances else current.setback)

func _transition(action: String, outcome: String, event: String) -> void:
	cinematics.reportMove(action, outcome)
	cinematics.play(event)
	in_scene = cinematics.active
	set_process(in_scene)

# A browser can return focus and deliver a key before Godot's next frame.
# Check at input time too, so the first action after the clip isn't lost.
func _process(_delta: float) -> void:
	_scene_active()

func _scene_active() -> bool:
	if in_scene and not cinematics.active:
		set_process(false)
		in_scene = false
		_play()
	return in_scene

func _show_turn(feedback: String) -> void:
	var won := index == turns.size()
	var ended := won or lives == 0
	var state := "COMPLETE" if won else "GAME OVER" if ended else "DECISION  %d / %d" % [index + 1, turns.size()]
	stack.get_node("Track/Step").text = state
	stack.get_node("Track/Lives").text = "%d / 2  CHANCES" % lives
	stack.get_node("Footer/Moves").text = "MOVES  %d" % moves
	stack.get_node("Feedback").text = feedback
	stack.get_node("Feedback").visible = not feedback.is_empty()
	first.visible = not ended
	second.visible = not ended
	if ended:
		stack.get_node("Scene").text = game.ending if won else "Out of chances. Try a different route."
		cue = game.get("endingSound", "none") if won else "none"
	else:
		var item: Dictionary = turns[index]
		stack.get_node("Scene").text = item.scene
		first.text = "A     " + (item.advance if item.advanceButton == "A" else item.mistake)
		second.text = "B     " + (item.advance if item.advanceButton == "B" else item.mistake)
		cue = item.get("sound", "none")
	$Sky.set_progress(game.theme, float(index) / turns.size(), lives)
	if canvas:
		var chances := "1 chance" if lives == 1 else "%d chances" % lives
		var description := "%s. %s. %s. %s" % [game.title, state, chances, stack.get_node("Scene").text]
		if feedback:
			description += ". " + feedback
		if not ended:
			description += ". %s. %s" % [first.text, second.text]
		canvas.setAttribute("aria-label", description + ". R to restart.")
	$Page.scroll_vertical = 0
	_play()

func _toggle() -> void:
	if _scene_active():
		return
	sound_on = not sound_on
	enable.text = "Sound on" if sound_on else "Sound off"
	_play()

func _play() -> void:
	$Audio.stop()
	replay.visible = not in_scene and sound_on and sounds.has(cue)
	if replay.visible:
		$Audio.stream = sounds[cue]
		$Audio.play()

func _unhandled_key_input(event: InputEvent) -> void:
	if _scene_active() or not ready_to_play or not event is InputEventKey or not event.pressed or event.echo or event.alt_pressed or event.ctrl_pressed or event.meta_pressed:
		return
	match event.keycode:
		KEY_A: choose("A")
		KEY_B: choose("B")
		KEY_R: reset()
		_: return
	get_viewport().set_input_as_handled()
