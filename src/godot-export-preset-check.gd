extends SceneTree

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	var config := ConfigFile.new()
	if args.size() not in [3, 4] or config.load(args[0]) != OK:
		push_error("Godot could not read the export presets.")
		quit(1)
		return

	var platform := args[2]
	var version := Engine.get_version_info()
	if platform == "Web" and (version.major < 4 or (version.major == 4 and version.minor < 3)):
		push_error("Use Godot 4.3 or later for a single-threaded Web export.")
		quit(1)
		return

	var matching := PackedStringArray()
	for section in config.get_sections():
		if section.begins_with("preset.") and section.get_slice_count(".") == 2 and config.get_value(section, "name", "") == args[1]:
			matching.append(section)
	if matching.size() != 1 or config.get_value(matching[0], "platform", "") != platform:
		push_error("Choose a uniquely named Godot " + platform + " export preset.")
		quit(1)
		return

	var options := matching[0] + ".options"
	if args.size() == 4:
		if platform == "Android" and args[3] == "unsigned-apk":
			if config.get_value(options, "package/signed", true) or config.get_value(options, "gradle_build/export_format", 0) != 0:
				push_error("Choose an unsigned Android APK preset for external signing.")
				quit(1)
				return
		elif config.get_value(options, "binary_format/architecture", "x86_64") != args[3]:
			push_error("Choose an export preset that matches the Godot worker's native architecture.")
			quit(1)
			return
	if platform == "Web":
		for key in ["variant/thread_support", "variant/extensions_support", "progressive_web_app/enabled"]:
			if config.has_section_key(options, key) and config.get_value(options, key):
				push_error("Disable " + key + " for the GameBrain player.")
				quit(1)
				return
		if config.has_section_key(options, "custom_template/release") and config.get_value(options, "custom_template/release") != "":
			push_error("Use the installed standard Godot Web release template.")
			quit(1)
			return

	print("GameBrain verified the Godot export preset.")
	quit(0)
