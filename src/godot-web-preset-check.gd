extends SceneTree

func _initialize() -> void:
	var version := Engine.get_version_info()
	if version.major < 4 or (version.major == 4 and version.minor < 3):
		push_error("Use Godot 4.3 or later for a single-threaded Web export.")
		quit(1)
		return

	var args := OS.get_cmdline_user_args()
	var config := ConfigFile.new()
	if args.size() != 2 or config.load(args[0]) != OK:
		push_error("Godot could not read the staged export presets.")
		quit(1)
		return

	var matching := PackedStringArray()
	for section in config.get_sections():
		if section.begins_with("preset.") and section.get_slice_count(".") == 2 and config.get_value(section, "name", "") == args[1]:
			matching.append(section)
	if matching.size() != 1 or config.get_value(matching[0], "platform", "") != "Web":
		push_error("Choose a uniquely named Godot Web export preset.")
		quit(1)
		return

	var options := matching[0] + ".options"
	for key in ["variant/thread_support", "variant/extensions_support", "progressive_web_app/enabled"]:
		if config.has_section_key(options, key) and config.get_value(options, key):
			push_error("Disable " + key + " for the GameBrain player.")
			quit(1)
			return
	if config.has_section_key(options, "custom_template/release") and config.get_value(options, "custom_template/release") != "":
		push_error("Use the installed standard Godot Web release template.")
		quit(1)
		return

	print("GameBrain verified the Godot Web preset.")
	quit(0)
