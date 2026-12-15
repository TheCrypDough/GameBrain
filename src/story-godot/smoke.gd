extends SceneTree

const Stage = preload("res://story.tscn")
var checks := 0
var failed := false

func _initialize() -> void:
	_run.call_deferred()

func expect(ok: bool, label: String) -> void:
	checks += 1
	if not ok:
		failed = true
		printerr("Story check failed: " + label)

func _run() -> void:
	var stage = Stage.instantiate()
	root.add_child(stage)
	await process_frame
	if not stage.ready_to_play:
		quit(1)
		return
	var turns: Array = stage.turns
	var count := turns.size()
	var presets := ConfigFile.new()
	if presets.load("res://export_presets.cfg") == OK:
		for section in presets.get_sections():
			if presets.get_value(section, "platform", "") == "Web":
				var head: String = presets.get_value(section + ".options", "html/head_include", "")
				expect(head.contains("<meta name='gamebrain-story-v1' content='%d'>" % count), "update the Web preset Head Include decision count")
	expect(not stage.sound_on and stage.lives == 2, "silent start with two chances")
	if not stage.sounds.is_empty():
		stage.enable.pressed.emit()
		expect(stage.sound_on, "enable sound")
	for i in count:
		var item: Dictionary = turns[i]
		var wrong = stage.second if item.advanceButton == "A" else stage.first
		var right = stage.first if item.advanceButton == "A" else stage.second
		expect(stage.index == i and stage.stack.get_node("Scene").text == item.scene, "scene order")
		expect(right.text.ends_with(item.advance) and wrong.text.ends_with(item.mistake), "button order")
		expect(stage.cue == item.get("sound", "none"), "decision sound")
		if stage.cue != "none":
			stage.replay.pressed.emit()
			expect(stage.get_node("Audio").stream == stage.sounds[stage.cue], "replay")
		wrong.pressed.emit()
		expect(stage.index == i and stage.lives == 1 and stage.moves == i + 1, "first mistake")
		expect(stage.stack.get_node("Feedback").text == item.setback, "setback")
		right.pressed.emit()
		expect(stage.index == i + 1 and stage.lives == 1 and stage.moves == i + 2, "recovery")
		stage.restart.pressed.emit()
		expect(stage.index == 0 and stage.lives == 2 and stage.moves == 0, "restart")
		for j in i + 1:
			stage.choose(turns[j].advanceButton)
	expect(stage.stack.get_node("Scene").text == stage.game.ending and stage.moves == count, "victory")
	expect(stage.cue == stage.game.get("endingSound", "none"), "ending sound")
	expect(not stage.first.visible and not stage.second.visible, "no moves after victory")
	stage.choose("A")
	expect(stage.moves == count, "victory locked")
	stage.restart.pressed.emit()
	var lose = stage.second if turns[0].advanceButton == "A" else stage.first
	lose.pressed.emit()
	lose.pressed.emit()
	expect(stage.lives == 0 and stage.moves == 2 and not stage.first.visible and not stage.second.visible, "defeat")
	expect(stage.cue == "none" and not stage.get_node("Audio").playing, "defeat silence")
	stage.choose(turns[0].advanceButton)
	expect(stage.index == 0 and stage.moves == 2, "defeat locked")
	var key := InputEventKey.new()
	key.pressed = true
	key.keycode = KEY_R
	stage._unhandled_key_input(key)
	expect(stage.lives == 2 and stage.moves == 0, "keyboard restart")
	for item in turns:
		key.keycode = KEY_A if item.advanceButton == "A" else KEY_B
		stage._unhandled_key_input(key)
	expect(stage.index == count and stage.moves == count, "keyboard route")
	if stage.sound_on:
		stage.enable.pressed.emit()
		expect(not stage.get_node("Audio").playing, "mute")
	# The mixer runs in real time. A fixed-rate or slow frame can advance
	# the simulation timer before the WAV playbacks are actually released.
	stage.get_node("Audio").stream = null
	if not stage.sounds.is_empty():
		var drain_until := Time.get_ticks_msec() + 250
		while Time.get_ticks_msec() < drain_until:
			OS.delay_msec(5)
			await process_frame
	if not failed:
		print("Story checks passed: %d checks, %d decisions, %s." % [checks, count, stage.game.theme])
	quit(1 if failed else 0)
