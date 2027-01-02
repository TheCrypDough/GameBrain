extends CanvasLayer

# A display pass over the game world only. The settings in course.json or movement.json are
# independent of the original studio project. Press G to check legibility.
const EFFECT := preload("res://LevelColors.gdshader")
var settings: Dictionary
var board: bool
var panel := ColorRect.new()

func _init(values: Dictionary, board_game := false) -> void:
    settings = values
    board = board_game
    name = "LevelColors"
    layer = 1

func _ready() -> void:
    var hud := get_parent().get_node_or_null("HUD") as CanvasLayer
    if hud:
        hud.layer = maxi(hud.layer, layer + 1)
    panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
    add_child(panel)
    if not board:
        panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    var effect := ShaderMaterial.new()
    effect.shader = EFFECT
    for i in range(5):
        var stop := Color.from_string(settings.palette[i], Color.BLACK)
        effect.set_shader_parameter("shade%d" % i, Vector3(stop.r, stop.g, stop.b))
    effect.set_shader_parameter("strength", settings.mix / 100.0)
    effect.set_shader_parameter("exposure_gain", pow(2.0, settings.light / 50.0))
    effect.set_shader_parameter("contrast_gain", 1.0 + settings.contrast * 0.012)
    effect.set_shader_parameter("saturation", settings.color / 100.0)
    effect.set_shader_parameter("warmth", settings.warmth * 0.72 / 255.0)
    effect.set_shader_parameter("tint_amount", settings.tint / 100.0)
    effect.set_shader_parameter("steps_amount", settings.bands / 100.0)
    if settings.has("texture"):
        var kinds := ["clean", "halftone", "hatch", "rim", "fiber"]
        effect.set_shader_parameter("finish_enabled", true)
        effect.set_shader_parameter("surface_kind", maxi(0, kinds.find(settings.texture)))
        effect.set_shader_parameter("block_px", clampf(settings.get("grid", 1.0), 1.0, 16.0))
        effect.set_shader_parameter("contour_amount", clampf(settings.get("ink", 0.0), 0.0, 100.0) / 100.0)
        effect.set_shader_parameter("grain_amount", clampf(settings.get("grain", 0.0), 0.0, 60.0) / 100.0)
        effect.set_shader_parameter("glow_amount", clampf(settings.get("glow", 0.0), 0.0, 100.0) / 100.0)
    panel.material = effect

# The board reports its actual bounds after rotation or changing controls.
# Keep the status and touch areas outside this pass.
func fit_board(bounds: Rect2) -> void:
    panel.position = bounds.position
    panel.size = bounds.size

func _unhandled_key_input(event: InputEvent) -> void:
    if event is InputEventKey and event.keycode == KEY_G and event.pressed and not event.echo:
        if event.alt_pressed or event.ctrl_pressed or event.meta_pressed:
            return
        visible = not visible
        get_viewport().set_input_as_handled()
