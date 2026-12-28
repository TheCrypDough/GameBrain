extends RefCounted

const FIRST := 8
const LAST := 20
var profile: Dictionary
var data: Dictionary
var people: Array
var hour: int
var trust: int
var stock: int
var made: int
var last: int
var meet
var met: int
var missed: int
var status: String
var news: Array = []
var history: Array = []
var cursor := 0

func _init(source: Dictionary) -> void:
    profile = source
    data = source.household.level
    reset_state()

func actor(job: String, mood: String) -> Dictionary:
    return {"job":job,"mood":mood,"food":5,"energy":5,"where":"Rest","blocked":"","react":false}

func reset_state() -> void:
    hour = FIRST
    trust = 2
    stock = int(data.supply)
    made = 0
    last = 1
    meet = int(data.hour)
    met = 0
    missed = 0
    people = [actor(data.first,data.moodA),actor(data.second,data.moodB)]
    news = []
    status = "playing"

func decide(p: Dictionary) -> Array:
    if hour == meet:
        return ["Meet","Appointment"]
    if p.food <= 1 and p.food <= p.energy:
        return ["Cook","Hungry"]
    if p.energy <= 1:
        return ["Rest","Tired"]
    if p.react:
        match p.mood:
            "Talking":
                return ["Talk","Wants to reconnect"]
            "Taking space":
                return ["Rest","Needs time alone"]
            _:
                return ["Grow","Offers to help"]
    if p.blocked and not (p.blocked == "Make" and not stock):
        return [p.blocked,"Waiting for a room"]
    if p.job == "Host" and hour % 3 == 0 and trust < 5:
        return ["Talk","Checks in"]
    if not stock or (p.job == "Grower" and stock < 3):
        return ["Grow","Stock the shelves"]
    return ["Make","Finish the order"]

func winner(request: String) -> int:
    if data.priority == "Most tired" and people[0].energy != people[1].energy:
        return 0 if people[0].energy < people[1].energy else 1
    if data.priority == "Earlier request":
        return 1 if people[1].blocked == request and people[0].blocked != request else 0
    return 1-last

func name_of(i: int) -> String:
    return data.nameA if i == 0 else data.nameB

func plan(inputs: Array) -> Dictionary:
    var rows := []
    var closed := ""
    if data.outage.ends_with(" at " + str(hour)):
        closed = data.outage.get_slice(" ",0)
    for i in range(2):
        var desire: Array = decide(people[i]) if inputs[i] == "Auto" else [inputs[i],"Your direction"]
        var row := {"want":desire[0],"act":desire[0],"why":desire[1],"delay":""}
        if profile.rooms[row.want] == closed:
            row.delay = closed+" closed"
        elif row.want == "Make" and not stock:
            row.delay = "No supplies"
        rows.append(row)
    var request: String = rows[0].want
    var assigned := -1
    if not rows[0].delay and rows[1].want == request and not request in ["Meet","Rest"]:
        assigned = winner(request)
        rows[1-assigned].delay = profile.rooms[request]+" reserved for "+name_of(assigned)
    var taken := []
    for row in rows:
        if not row.delay:
            taken.append(row.act)
    for row in rows:
        if not row.delay:
            continue
        for action in ["Grow","Cook","Rest"]:
            if action == "Rest" or (profile.rooms[action] != closed and not action in taken):
                row.act = action
                taken.append(action)
                break
    return {"hours":rows,"assigned":assigned}

# Look at one shared state before committing either person's action.
func commit(inputs: Array) -> void:
    var turn := plan(inputs)
    if turn.assigned >= 0:
        last = turn.assigned
    var together: bool = turn.hours[0].act == "Meet" and turn.hours[1].act == "Meet"
    var miss: bool = not together and meet == hour
    news = []
    for i in range(2):
        var p: Dictionary = people[i]
        var row: Dictionary = turn.hours[i]
        var action: String = row.act
        p.where = action
        p.blocked = row.want if row.delay else ""
        p.react = miss
        p.energy = clampi(p.energy+(4 if action == "Rest" else (-1 if action in ["Grow","Make"] else 0)),0,6)
        p.food = clampi(p.food+(4 if action == "Cook" else (-1 if hour%2 == 0 else 0)),0,6)
        match action:
            "Make":
                stock -= 1
                made += 1
            "Grow":
                stock += 2
            "Talk":
                trust = mini(trust+1,6)
        if row.delay:
            news.append(row.delay+". "+name_of(i)+" switched to "+action+".")
    if together:
        trust = mini(trust+2,6)
        met += 1
        meet = null
        news.append("Met at the table. Trust increased.")
    elif miss:
        trust = maxi(0,trust-1)
        missed += 1
        var next_time := hour+int(data.retry)
        meet = next_time if next_time < LAST else null
        news.append("Missed the meeting. "+("Try again at %02d:00." % int(meet) if meet != null else "Choose Meet together before closing."))
    elif turn.hours[0].act == "Meet" or turn.hours[1].act == "Meet":
        news.append("Only one person reached the table.")
    if not healthy():
        trust = maxi(0,trust-1)
        news.append("An unmet need cost one trust point.")
    hour += 1
    if hour == LAST:
        status = "complete" if made >= int(data.goal) and met > 0 and trust >= 3 and healthy() else "review"

func healthy() -> bool:
    for p in people:
        if not p.food or not p.energy:
            return false
    return true

func valid(pair) -> bool:
    if not pair is Array or pair.size() != 2:
        return false
    for value in pair:
        if not value is String or not value in profile.choices:
            return false
    return true

func step(inputs: Array) -> void:
    if status != "playing" or not valid(inputs):
        return
    history.resize(cursor)
    history.append(inputs.duplicate())
    commit(inputs)
    cursor += 1

func seek(index: int) -> void:
    cursor = clampi(index,0,history.size())
    reset_state()
    for i in range(cursor):
        commit(history[i])

func previous() -> int:
    var interval := int(data.interval)
    return maxi(0,floori(float(cursor-1)/interval)*interval)

func checkpoint() -> Dictionary:
    return {"format":"gamebrain.day","version":1,"household":profile.household,"moves":history.slice(0,cursor)}

func restore(save) -> bool:
    if not save is Dictionary or save.size() != 4 or save.get("format") != "gamebrain.day" or save.get("version") != 1:
        return false
    if save.get("household") != profile.household or not save.get("moves") is Array or save.moves.size() > LAST-FIRST:
        return false
    for row in save.moves:
        if not valid(row):
            return false
    history = save.moves.duplicate(true)
    seek(history.size())
    return true
