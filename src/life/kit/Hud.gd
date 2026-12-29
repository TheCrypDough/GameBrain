extends Control

var home
var choices_ui: Array[OptionButton] = []
var cards: Array[Label] = []
var note: Label
var status: Label
var message: Label
var buttons := {}
var picker: FileDialog
var saving := false

func text_at(x: float,y: float,w: float,h: float,font_px: int,ink := Color.WHITE) -> Label:
    var label := Label.new()
    label.position = Vector2(x,y)
    label.size = Vector2(w,h)
    label.add_theme_font_size_override("font_size",font_px)
    label.add_theme_color_override("font_color",ink)
    label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    label.clip_text = true
    label.max_lines_visible = maxi(1,floori(h/(font_px*1.25)))
    add_child(label)
    return label

func tint(x: int,y: int,w: int,h: int) -> void:
    var panel := ColorRect.new()
    panel.position = Vector2(x,y)
    panel.size = Vector2(w,h)
    panel.color = Color(0.04,0.066,0.092,0.93)
    add_child(panel)

func button(id: String, label: String, x: float,y: float,w: float) -> void:
    var control := Button.new()
    control.position = Vector2(x,y)
    control.size = Vector2(w,49)
    control.text = label
    control.add_theme_font_size_override("font_size",17)
    control.pressed.connect(func(): use(id))
    add_child(control)
    buttons[id] = control

func options(items: Array,x: int,y: int,w: int) -> OptionButton:
    var menu := OptionButton.new()
    menu.position = Vector2(x,y)
    menu.size = Vector2(w,43)
    menu.add_theme_font_size_override("font_size",18)
    for item in items:
        menu.add_item(str(item))
    add_child(menu)
    return menu

func setup(host: Node) -> void:
    home = host
    var sun := Color("ffdf8d")
    tint(0,0,918,66)
    tint(918,0,362,760)
    tint(0,638,918,122)
    status = text_at(20,19,708,41,22,sun)
    var camera := options(["Home","Overhead","Follow A","Follow B"],728,10,176)
    camera.item_selected.connect(func(i): home.view = i)
    text_at(940,18,318,40,24,sun).text = "Direct the day"
    note = text_at(940,61,318,80,17)
    for i in range(2):
        var y := 153+189*i
        var title := text_at(940,y,318,32,19,Color("8cddd1"))
        title.text = ("A · " if i == 0 else "B · ") + home.rules.name_of(i)
        title.tooltip_text = title.text
        var menu := options(home.profile.choices,940,y+32,317)
        menu.focus_entered.connect(pause_for_choice)
        menu.get_popup().about_to_popup.connect(pause_for_choice)
        menu.item_selected.connect(func(_i):
            home.running = false
            update_day())
        choices_ui.append(menu)
        cards.append(text_at(940,y+82,317,98,16))
    button("advance","Next hour",938,535,155)
    button("run","Run day",1102,535,157)
    button("undo","Undo",938,597,94)
    button("redo","Redo",1040,597,94)
    button("rewind","Rewind",1142,597,117)
    button("start","Restart",938,658,104)
    button("save","Save",1050,658,92)
    button("load","Load",1150,658,108)
    message = text_at(18,651,885,91,18)
    picker = FileDialog.new()
    picker.access = FileDialog.ACCESS_FILESYSTEM
    picker.filters = PackedStringArray(["*.json ; Household play save"])
    picker.file_selected.connect(chosen)
    add_child(picker)

func pause_for_choice() -> void:
    if home.running:
        home.running = false
        update_day()

func choices() -> Array:
    var pair := []
    for menu in choices_ui:
        pair.append(menu.get_item_text(menu.selected))
    return pair

func reset_choices() -> void:
    for menu in choices_ui:
        menu.select(0)

func use(id: String) -> void:
    var rules = home.rules
    var resume: bool = not home.running
    home.running = false
    match id:
        "advance":
            home.advance(choices())
        "run":
            home.running = resume and rules.status == "playing"
            home.countdown = 0.0
            update_day()
        "undo":
            home.seek(rules.cursor-1)
        "redo":
            home.seek(rules.cursor+1)
        "rewind":
            home.seek(rules.previous())
        "start":
            home.seek(0)
        "save", "load":
            update_day()
            saving = id == "save"
            picker.file_mode = FileDialog.FILE_MODE_SAVE_FILE if saving else FileDialog.FILE_MODE_OPEN_FILE
            picker.title = "Save household progress" if saving else "Load household progress"
            picker.current_file = "GameBrain-day-%d.json" % rules.hour if saving else ""
            picker.popup_centered_ratio(0.78)

func chosen(path: String) -> void:
    if saving and path.get_extension().to_lower() != "json":
        message.text = "Save as a JSON file."
        return
    if saving:
        var file := FileAccess.open(path,FileAccess.WRITE)
        if file:
            var result := file.store_string(JSON.stringify(home.rules.checkpoint()))
            file.flush()
            if result and file.get_error() == OK:
                file.close()
                message.text = "Saved the day. Open this JSON in the matching web game or this project."
                return
        message.text = "Could not save this file. Pick a writable folder."
    else:
        var file := FileAccess.open(path,FileAccess.READ)
        if file and file.get_length() <= 16384 and home.rules.restore(JSON.parse_string(file.get_as_text())):
            if home.sounds:
                home.sounds.silence()
            reset_choices()
            home.refresh()
            message.text = "Restored both schedules at %02d:00." % home.rules.hour
        else:
            message.text = "Load a play save from the same household. The current day is unchanged."

func update_day() -> void:
    var r = home.rules
    var done: bool = r.status != "playing"
    var when := "Met" if r.met else ("Meet at %02d:00" % int(r.meet) if r.meet != null else "Choose Meet together")
    status.text = "%02d:00    Supplies %d    Made %d / %d    Trust %d / 6    %s" % [
        r.hour,r.stock,r.made,r.data.goal,r.trust,when]
    note.text = "By 20:00 finish the order and meet once. Keep trust at 3 or higher and everyone fed and rested."
    var rows: Array = [] if done else r.plan(choices()).hours
    for i in range(2):
        var p: Dictionary = r.people[i]
        var first := "%s · %s · Food %d · Energy %d" % [p.job,p.where,p.food,p.energy]
        var why := ""
        if not done:
            var turn: Dictionary = rows[i]
            why = turn.act+" · "+(turn.delay if turn.delay else turn.why)
        choices_ui[i].disabled = done
        cards[i].text = first+"\n"+why
    buttons.advance.disabled = done
    buttons.run.disabled = done
    buttons.run.text = "Pause" if home.running else "Run day"
    buttons.undo.disabled = r.cursor == 0
    buttons.start.disabled = r.cursor == 0
    buttons.rewind.disabled = r.cursor == 0
    buttons.redo.disabled = r.history.size() <= r.cursor
    var lines: String = " ".join(r.news)
    if done:
        lines = ("Order complete. " if r.status == "complete" else "Try another day or rewind. ") + lines
    if lines.is_empty():
        lines = "Leave both on Auto or give a direction for one hour. Grow adds two supplies. Make spends one. Cook and Rest restore needs. Talk builds trust. Meet at the same time to keep an appointment."
    message.text = lines
