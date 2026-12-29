extends Control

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
        tag.position = host.get_node("Camera").unproject_position(host.mark(i)) + Vector2(-58,22)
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

func display() -> void:
    var rules = host.rules
    var m: Dictionary = rules.m
    var d: Dictionary = rules.d
    var available: Dictionary = rules.actions()
    for child in story.get_children():
        story.remove_child(child)
        child.queue_free()
    scroll.scroll_vertical = 0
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
    var line: Array = rules.dialogue()
    caption(story,"Turn %d    ·    %d XP    /    Pass needs %d" % [m.steps,m.xp,d.gateXP],17,MINT)
    caption(story,line[0],26,INK)
    caption(story,line[1],20,INK)
    caption(story,rules.guidance(),18,AMBER)
    for id in available:
        if not id.begins_with("go"):
            choice(available[id],id,true)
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
    if picker.visible:
        return
    var rules = host.rules
    match id:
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
