extends CanvasLayer

# Keep the sight line through the centre clear for the performance.
# Touch targets scale up when the game runs in a small window.
var row := GridContainer.new()
var tracking := PanelContainer.new()
var caption := VBoxContainer.new()
var hint: Label
var summary: Label
var compact := false

func surface(color: Color,stroke: Color) -> StyleBoxFlat:
	var skin := StyleBoxFlat.new()
	skin.bg_color = color
	skin.set_corner_radius_all(10)
	skin.set_border_width_all(1)
	skin.border_color = stroke
	skin.content_margin_left = 14
	skin.content_margin_right = 14
	skin.content_margin_top = 8
	skin.content_margin_bottom = 8
	return skin

func setup(status: Label,help: Label) -> void:
	summary = status
	hint = help
	add_child(tracking)
	tracking.add_theme_stylebox_override("panel",surface(Color("132324ef"),Color("6b817f99")))
	tracking.position = Vector2(19,18)
	tracking.add_child(caption)
	caption.add_child(summary)
	summary.add_theme_color_override("font_color",Color("ffda94"))
	summary.add_theme_font_size_override("font_size",20)
	caption.add_child(hint)
	hint.add_theme_font_size_override("font_size",16)
	hint.add_theme_color_override("font_color",Color("c9dedd"))
	add_child(row)
	row.add_theme_constant_override("h_separation",7)
	row.add_theme_constant_override("v_separation",7)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.minimum_size_changed.connect(place,CONNECT_DEFERRED)
	get_viewport().size_changed.connect(place)

func button(title: String,fn: Callable) -> Button:
	var node := Button.new()
	set_action(node,title)
	node.custom_minimum_size = Vector2(120,50)
	node.add_theme_font_size_override("font_size",17)
	node.add_theme_stylebox_override("normal",surface(Color("102122ef"),Color("768686bd")))
	node.add_theme_stylebox_override("hover",surface(Color("274747"),Color("9fe4cd")))
	node.add_theme_stylebox_override("pressed",surface(Color("235544"),Color("faf0c9")))
	node.add_theme_stylebox_override("disabled",surface(Color("192427af"),Color("44504f")))
	node.add_theme_color_override("font_color",Color("eef5f3"))
	node.add_theme_color_override("font_disabled_color",Color("c1c9c9"))
	node.pressed.connect(fn)
	row.add_child(node)
	return node

func set_action(node: Button,title: String) -> void:
	node.tooltip_text = title
	node.text = title.get_slice(" · ",0) if compact else title

func place() -> void:
	var size := get_viewport().get_visible_rect().size
	var window := get_window().size
	compact = size.x < size.y or window.x < 760
	var tall := size.x < size.y
	var zoom := minf((size.x-48.)/630.,2.2) if tall else 1.0
	var pixels := size.x/maxf(1.,window.x)
	var height := clampf(46.*pixels/zoom,50.,101.)
	for item in row.get_children():
		var control := item as Button
		set_action(control,control.tooltip_text)
		control.custom_minimum_size = Vector2(120,height)
		var point_size := 20 if tall else 17
		if control.get_theme_font_size("font_size") != point_size:
			control.add_theme_font_size_override("font_size",point_size)
	row.columns = clampi(row.get_child_count(),1,4) if compact else maxi(1,row.get_child_count())
	row.scale = Vector2.ONE*zoom
	row.size = row.get_combined_minimum_size()
	row.position = Vector2((size.x-row.size.x*zoom)/2.,size.y-row.size.y*zoom-18.)
	tracking.scale = row.scale
	hint.add_theme_font_size_override("font_size",20 if tall else 16)
	tracking.reset_size()
