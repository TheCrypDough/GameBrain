extends SceneTree

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	var config := ConfigFile.new()
	if args.size() not in [3, 4, 5] or (args.size() == 5 and (args[2] != "iOS" or args[3] != "project-only")) or config.load(args[0]) != OK:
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
	if platform == "iOS" and args.size() >= 4 and args[3] == "project-only":
		var bundle = config.get_value(options, "application/bundle_identifier", "")
		var team = config.get_value(options, "application/app_store_team_id", "")
		if not config.get_value(options, "application/export_project_only", false) or not config.get_value(options, "architectures/arm64", true) or \
			config.get_value(options, "custom_template/release", "") != "" or not team is String or team.length() != 10 or not bundle is String:
			push_error("Use an arm64 iOS project-only preset with a team ID and the worker's iOS template.")
			quit(1)
			return
		var project := ConfigFile.new()
		if project.load(args[0].get_base_dir().path_join("project.godot")) != OK:
			push_error("Godot could not read the iOS game's project settings.")
			quit(1)
			return
		if args.size() == 5:
			config.set_value(options, "custom_template/release", args[4])
			if config.save(args[0]) != OK:
				push_error("Godot could not set the reviewed iOS template in the staged preset.")
				quit(1)
				return
		print("GameBrain iOS export identity: " + JSON.stringify({"bundleId": bundle, "title": project.get_value("application", "config/name", "")}))
	elif args.size() == 4:
		if platform == "Android" and args[3] == "unsigned-apk":
			if config.get_value(options, "package/signed", true) or config.get_value(options, "gradle_build/export_format", 0) != 0:
				push_error("Choose an unsigned Android APK preset for external signing.")
				quit(1)
				return
		elif platform == "Android" and args[3] == "unsigned-aab":
			if config.get_value(options, "package/signed", true) or config.get_value(options, "gradle_build/export_format", 0) != 1 or not config.get_value(options, "gradle_build/use_gradle_build", false):
				push_error("Choose an unsigned Android App Bundle preset with Gradle Build enabled.")
				quit(1)
				return
			var build_directory: String = config.get_value(options, "gradle_build/gradle_build_directory", "")
			var source_template: String = config.get_value(options, "gradle_build/android_source_template", "")
			if not _project_resource(build_directory) or not _project_resource(source_template):
				push_error("Keep the Gradle build directory and any custom Android source template inside the Godot project.")
				quit(1)
				return
			var project_directory := args[0].get_base_dir()
			var android_directory := "android" if build_directory.is_empty() else build_directory.trim_prefix("res://")
			if not DirAccess.dir_exists_absolute(project_directory.path_join(android_directory).path_join("build")):
				print("GameBrain needs to install the Android build template.")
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

func _project_resource(path: String) -> bool:
	if path.is_empty():
		return true
	var relative := path.trim_prefix("res://")
	return path.begins_with("res://") and not relative.is_empty() and not relative.begins_with("/") and not relative.contains(":") and not relative.contains("\\") and ".." not in relative.split("/")
