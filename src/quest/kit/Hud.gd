extends Control

const Portrait = preload("res://Portrait.gd")
var portrait
var host
var steady: CheckBox
var labels := []
var keys := {}
var message: Label
var header: Label
var stats: Label
var story: VBoxContainer
var scroll: ScrollContainer
var picker: FileDialog
var saving := false
const INK := Color("#fff9e9")
const MINT := Color("#9ce3c7")
const AMBER := Color("#ffcb69")

func caption(parent: Node, content: String, font_size: int, color := INK) -> Label:
    var label := Label.new()
    label.text = content
    label.add_theme_font_size_override("font_size",font_size)
    label.add_theme_color_override("font_color",color)
    label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    label.mouse_filter = Control.MOUSE_FILTER_IGNORE
    parent.add_child(label)
    return label

func fixed(words: String,at: Vector2,area: Vector2,size_px: int,color := INK) -> Label:
    var label := caption(self,words,size_px,color)
    label.position = at
    label.size = area
    return label

func fill(x: int,y: int,w: int,h: int,c: Color) -> void:
    var box := ColorRect.new()
    box.color = c
    box.position = Vector2(x,y)
    box.size = Vector2(w,h)
    box.mouse_filter = Control.MOUSE_FILTER_IGNORE
    add_child(box)

func button(parent: Node, caption_text: String, key: String, accent := false) -> Button:
    var item := Button.new()
    item.text = caption_text
    item.add_theme_font_size_override("font_size",17)
    item.custom_minimum_size = Vector2(0,45)
    item.clip_text = true
    var style := StyleBoxFlat.new()
    style.bg_color = Color("#a8ebcc") if accent else Color("#344742")
    style.set_corner_radius_all(8)
    style.content_margin_left = 9
    style.content_margin_right = 9
    item.add_theme_stylebox_override("normal",style)
    var muted := style.duplicate()
    muted.bg_color = Color("#202f30")
    item.add_theme_stylebox_override("disabled",muted)
    item.add_theme_color_override("font_color",Color("#172623") if accent else INK)
    item.add_theme_color_override("font_focus_color",Color("#172623") if accent else INK)
    var hover := style.duplicate()
    hover.bg_color = Color("#58746a")
    item.add_theme_stylebox_override("hover",hover)
    item.pressed.connect(use.bind(key))
    parent.add_child(item)
    return item

func setup(scene: Node) -> void:
    host = scene
    auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
    fill(835,0,445,760,Color("#101d1d"))
    fill(835,0,2,760,Color("#39564c"))
    header = fixed("",Vector2(30,22),Vector2(778,65),28)
    stats = fixed("",Vector2(30,81),Vector2(760,65),18,MINT)
    var actions := ["Undo turn","Revisit choice","Restart","Save progress","Load progress"]
    var xpos := 27
    for i in range(actions.size()):
        var id := str(["undo","branch","restart","save","load"][i])
        var control := button(self,actions[i],id)
        keys[id] = control
        control.position = Vector2(xpos,651)
        control.size = Vector2(148,48)
        xpos += 155
    steady = CheckBox.new()
    steady.position = Vector2(627,16)
    steady.size = Vector2(180,47)
    steady.text = "Reduce motion"
    add_child(steady)
    for i in range(7):
        var tag := button(self,host.rules.d[host.rules.PLACES[i]],"go"+str(i))
        var size_px := 15
        while size_px > 12 and tag.get_theme_font("font").get_string_size(tag.text,HORIZONTAL_ALIGNMENT_LEFT,-1,size_px).x > 98:
            size_px -= 1
        tag.add_theme_font_size_override("font_size",size_px)
        tag.custom_minimum_size = Vector2(0,36)
        tag.size = Vector2(116,36)
        tag.tooltip_text = tag.text
        tag.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
        # Keep the south entrance, the party and the keeper above the label.
        tag.position = host.get_node("Camera").unproject_position(host.mark(i)) + Vector2(-58,54)
        tag.add_theme_color_override("font_disabled_color",Color("#bdccc5"))
        labels.append(tag)
    message = fixed("",Vector2(30,707),Vector2(776,52),16,AMBER)
    scroll = ScrollContainer.new()
    scroll.position = Vector2(857,24)
    scroll.size = Vector2(409,714)
    scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
    add_child(scroll)
    story = VBoxContainer.new()
    story.custom_minimum_size.x = 377
    story.add_theme_constant_override("separation",12)
    scroll.add_child(story)
    picker = FileDialog.new()
    picker.access = FileDialog.ACCESS_FILESYSTEM
    picker.filters = PackedStringArray(["*.json ; Quest play save"])
    picker.file_selected.connect(chosen)
    add_child(picker)

# A screening never calls rules.press. The camera returns to the exact
# overview before the player can spend an action or travel again.
var cut_active := false
var cut_paused := false
var cut_seconds := 0.0
var cut_line: Label
var cut_clue: Label
var cut_pause: Button
var cut_meter: ProgressBar
var start_size := 0.0
var start_camera: Vector3

func play_opening() -> void:
    var rules = host.rules
    if cut_active or not rules.d.has("interlude") or not rules.actions().has("first"):
        return
    if host.screen("arrive-tower"):
        var skipped: bool = await host.sounds.cinema.returned
        after_film(skipped)
        return
    cut_active = true
    cut_paused = false
    cut_seconds = 0.0
    var camera: Camera3D = host.get_node("Camera")
    start_size = camera.size
    start_camera = camera.position
    for tag in labels:
        tag.visible = false
    for key in keys:
        keys[key].disabled = true
    clear_story()
    var c: Dictionary = rules.d.interlude
    caption(story,rules.d.tower,26,MINT)
    cut_meter = ProgressBar.new()
    cut_meter.max_value = c.handoff
    cut_meter.show_percentage = false
    cut_meter.custom_minimum_size = Vector2(370,7)
    story.add_child(cut_meter)
    var skip_button := button(story,"Skip to choice","skip",true)
    cut_pause = button(story,"Pause","pause")
    cut_line = caption(story,c.opening,22,INK)
    cut_clue = caption(story,c.clue,19,AMBER)
    cut_clue.visible = false
    message.text = "Watch for the clue. Skipping keeps your turn."
    skip_button.grab_focus()

func _process(delta: float) -> void:
    if not cut_active or cut_paused:
        return
    var c: Dictionary = host.rules.d.interlude
    cut_seconds += delta
    var frame := floori(cut_seconds * 24)
    if frame >= c.handoff:
        end_opening(false)
        return
    cut_meter.value = frame
    if frame >= c.reveal:
        cut_line.text = c.line
        cut_clue.visible = true
    var t := smoothstep(0.0,float(c.handoff),float(frame))
    if steady.button_pressed:
        t = 0.0
    var camera: Camera3D = host.get_node("Camera")
    camera.size = lerpf(start_size,start_size*0.41,t)
    var center: Vector3 = host.mark(5) - Vector3(1.68,0.08,0.0)
    camera.position = start_camera + center*t

func end_opening(skipped: bool) -> void:
    if not cut_active:
        return
    cut_active = false
    var camera: Camera3D = host.get_node("Camera")
    camera.position = start_camera
    camera.size = start_size
    for tag in labels:
        tag.visible = true
    for key in keys:
        keys[key].disabled = false
    after_film(skipped)

func after_film(skipped: bool) -> void:
    display(skipped)
    host.landed()
    for child in story.get_children():
        if child is Button:
            child.grab_focus()
            break

func clear_story() -> void:
    portrait = null
    for child in story.get_children():
        story.remove_child(child)
        child.queue_free()
    scroll.scroll_vertical = 0

func display(skipped := false) -> void:
    var rules = host.rules
    var m: Dictionary = rules.m
    var d: Dictionary = rules.d
    var available: Dictionary = rules.actions()
    clear_story()
    for i in range(7):
        var tag: Button = labels[i]
        tag.disabled = not available.has("go"+str(i))
        tag.add_theme_color_override("font_disabled_color", AMBER if i == m.here else Color("#c5d1cb"))
    keys.undo.disabled = m.steps == 0
    keys.branch.disabled = m.end == ""
    keys.restart.disabled = m.steps == 0
    header.text = d[rules.PLACES[m.here]]
    header.size.x = 575
    var bag := ["Choose a class" if m.hero == "" else d[m.hero],"%s × %d" % [d.supply,m.stock]]
    if m.key:
        bag.append(d.tool)
    if m.friend:
        bag.append(d.ally)
    if m.route != "" and m.end == "":
        bag.append(d.item)
    if m.paid:
        bag.append("Reward collected")
    stats.text = "   /   ".join(bag)
    message.text = "Choose a highlighted place or use the travel actions." if m.hero != "" and not m.finished else ""
    var line: Array = rules.dialogue(skipped)
    caption(story,"Turn %d    ·    %d XP    /    Pass needs %d" % [m.steps,m.xp,d.gateXP],17,MINT)
    var cue: String = rules.reply_cue()
    if cue == "":
        caption(story,line[0],26,INK)
    else:
        var greeting := HBoxContainer.new()
        greeting.add_theme_constant_override("separation",16)
        story.add_child(greeting)
        portrait = Portrait.new()
        greeting.add_child(portrait)
        portrait.setup(host,cue,steady)
        var speaker := caption(greeting,line[0],26,INK)
        speaker.size_flags_horizontal = Control.SIZE_EXPAND_FILL
        speaker.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
    caption(story,line[1],20,INK)
    if d.has("inviteLine") and m.here == 3 and not m.friend and rules.gift() > 0:
        caption(story,"Gift · %d %s" % [rules.gift(),d.supply],17,MINT)
    if cue != "" and host.sounds and host.sounds.entries.has("say-" + cue):
        choice("Hear line · enable sound if off","hear",false)
    caption(story,rules.guidance(),18,AMBER)
    for id in available:
        if not id.begins_with("go"):
            choice(available[id],id,true)
    if available.has("first") and d.has("interlude"):
        choice("Replay opening","replay",false)
    if m.hero != "" and not m.finished and not available.is_empty():
        caption(story,"Travel to",17,MINT)
        for id in available:
            if id.begins_with("go"):
                choice(available[id],id,false)
    if m.end != "":
        caption(story,"Decision · "+d[m.end],17,MINT)
    elif m.hero != "":
        caption(story,"Offer · "+m.pledge,17,MINT)

func choice(text: String,id: String,primary: bool) -> void:
    var item := button(story,text,id,primary)
    item.tooltip_text = text
    item.custom_minimum_size.x = 370
    var font := item.get_theme_font("font")
    var lines := PackedStringArray()
    var current := ""
    for letter in text:
        if font.get_string_size(current+letter,HORIZONTAL_ALIGNMENT_LEFT,-1,17).x > 342:
            var space := current.rfind(" ")
            if space > 12:
                lines.append(current.left(space))
                current = current.substr(space+1)
            else:
                lines.append(current)
                current = ""
        current += letter
    lines.append(current)
    item.text = "\n".join(lines)
    item.custom_minimum_size.y = maxf(45,lines.size()*26+12)

func use(id: String) -> void:
    if cut_active:
        if id == "skip":
            end_opening(true)
        elif id == "pause":
            cut_paused = not cut_paused
            cut_pause.text = "Continue" if cut_paused else "Pause"
        return
    if picker.visible:
        return
    var rules = host.rules
    match id:
        "hear":
            host.hear()
        "replay":
            play_opening()
        "restart":
            host.seek(0)
        "undo":
            host.seek(rules.m.steps-1)
        "branch":
            if rules.m.end != "":
                host.seek(rules.history.find(rules.m.end))
        "save","load":
            saving = id == "save"
            picker.file_mode = FileDialog.FILE_MODE_SAVE_FILE if saving else FileDialog.FILE_MODE_OPEN_FILE
            picker.title = "Save quest progress" if saving else "Continue quest"
            picker.current_file = "GameBrain-journey-%d.json" % rules.m.steps if saving else ""
            picker.popup_centered_ratio(0.78)
        _:
            host.advance(id)

func chosen(path: String) -> void:
    if saving:
        if path.get_extension().to_lower() != "json":
            message.text = "Save as a JSON file."
            return
        var file := FileAccess.open(path,FileAccess.WRITE)
        if file:
            var ok := file.store_string(JSON.stringify(host.rules.checkpoint()))
            file.flush()
            if ok and file.get_error() == OK:
                file.close()
                message.text = "Saved. You can open this play save in the matching browser game."
                return
        message.text = "Save failed. Choose a writable folder."
    else:
        var file := FileAccess.open(path,FileAccess.READ)
        if file and file.get_length() <= 65536 and host.rules.restore(JSON.parse_string(file.get_as_text())):
            if host.sounds:
                host.sounds.silence()
            host.refresh()
            message.text = "Restored turn %d." % host.rules.m.steps
            return
        message.text = "Choose a valid play save for this quest. This turn is unchanged."
