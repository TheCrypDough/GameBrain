extends RefCounted

const PLACES := ["town","mine","shop","camp","vault","tower","gate"]
const LIMIT := 2048
var quest: Dictionary
var d: Dictionary
var m: Dictionary
var history := []

func _init(data: Dictionary) -> void:
    quest = data
    d = quest.level
    reset()

func reset() -> void:
    history = []
    m = {"here":0, "hero":"", "pledge":"open", "stock":0, "key":false, "friend":false,
        "route":"", "end":"", "paid":false, "finished":false, "xp":0,
        "visits":[1,0,0,0,0,0,0], "steps":0}

func neighbors() -> Array:
    var options := []
    for dest in range(PLACES.size()):
        var road := str(mini(m.here,dest)) + str(maxi(m.here,dest))
        if d.roads.has(road):
            options.append(dest)
    return options

func cost() -> int:
    return int(d.cost) - int(m.hero == "maker")

func gift() -> int:
    return int(d.favor) - int(m.hero == "envoy")

func reward() -> int:
    return int(d.xpA if m.end == "first" else d.xpB)

func actions() -> Dictionary:
    var choices := {}
    if m.finished or m.steps >= LIMIT:
        return choices
    if m.hero == "":
        choices.maker = "%s · craft for %d" % [d.maker,d.cost-1]
        choices.envoy = "%s · recruit for %d" % [d.envoy,d.favor-1]
        return choices
    match m.here:
        0:
            if m.end != "" and not m.paid:
                choices.claim = "Collect %d XP" % reward()
            if m.end == "" and m.pledge != "accepted":
                choices.accept = "Reconsider" if m.pledge == "refused" else "Accept"
            if m.end == "" and m.pledge == "open":
                choices.decline = "Decline for now"
        1:
            if m.stock < 12:
                choices.gather = "Gather %d %s" % [mini(int(d["yield"]),12-m.stock),d.supply]
        2:
            if not m.key and m.stock >= cost():
                choices.craft = "Craft %s · +2 XP" % d.tool
        3:
            if not m.friend and m.stock >= gift():
                var price := " · %d %s" % [gift(),d.supply] if d.has("inviteLine") and gift() > 0 else ""
                choices.recruit = "Recruit %s%s · +2 XP" % [d.ally,price]
        4:
            if m.route == "":
                if m.key:
                    choices.unlock = "Use " + d.tool
                if m.friend:
                    choices.guide = "Follow " + d.ally
        5:
            if m.route != "" and m.end == "":
                choices.first = d.first
                choices.second = d.second
        6:
            if m.paid and m.xp >= d.gateXP:
                choices.leave = "Cross the pass"
    for dest in neighbors():
        choices["go"+str(dest)] = d[PLACES[dest]]
    return choices

func press(key: String) -> bool:
    if not actions().has(key):
        return false
    match key:
        "maker", "envoy":
            m.hero = key
        "accept":
            m.pledge = "accepted"
        "decline":
            m.pledge = "refused"
        "gather":
            m.stock = mini(12,m.stock+int(d["yield"]))
        "craft":
            m.stock -= cost()
            m.key = true
            m.xp += 2
        "recruit":
            m.stock -= gift()
            m.friend = true
            m.xp += 2
        "unlock", "guide":
            m.route = key
        "first", "second":
            m.end = key
        "claim":
            m.paid = true
            m.xp += reward()
        "leave":
            m.finished = true
        _:
            m.here = int(key.right(1))
            m.visits[m.here] += 1
    m.steps += 1
    history.append(key)
    return true

func seek(n: int) -> void:
    var moves := history.slice(0,clampi(n,0,history.size()))
    reset()
    for key in moves:
        press(key)

func checkpoint() -> Dictionary:
    return {"version":1,"format":"gamebrain.quest-run","quest":quest.duplicate(true),"moves":history.duplicate()}

func restore(save) -> bool:
    if not save is Dictionary or save.size() != 4 or save.get("format") != "gamebrain.quest-run" or save.get("version") != 1:
        return false
    if save.get("quest") != quest or not save.get("moves") is Array or save.moves.size() > LIMIT:
        return false
    var old_state := m
    var old_history := history
    reset()
    for key in save.moves:
        if not key is String or not press(key):
            m = old_state
            history = old_history
            return false
    return true

func guidance() -> String:
    if m.finished:
        return "Journey complete"
    if m.steps >= LIMIT:
        return "Turn limit reached. Undo a turn or restart."
    if m.hero == "":
        return "Choose how you travel"
    if m.paid and m.xp >= d.gateXP:
        return "The pass is open" if m.here == 6 else "Leave by " + d.gate
    if m.end != "" and not m.paid:
        if m.here == 0:
            return "Collect your reward"
        return "Return to %s at %s" % [d.keeper,d.town]
    if m.route != "" and m.end == "":
        if m.here == 5:
            return "Choose what happens next"
        return "Carry %s to %s" % [d.item,d.tower]
    if not m.paid and (m.key or m.friend):
        return "Recover " + d.item if m.here == 4 else "Visit " + d.vault
    var paths := []
    if not m.key:
        paths.append("%s · %d %s" % [d.shop,cost(),d.supply])
    if not m.friend:
        paths.append("%s · %d %s" % [d.camp,gift(),d.supply])
    return "Gather at %s. Try %s." % [d.mine," or ".join(paths)]

func reply_cue() -> String:
    if m.finished:
        return ""
    if m.here == 0:
        if m.end != "":
            return m.end
        if m.route != "":
            return "relic"
        return "offer" if m.pledge == "open" else m.pledge
    if m.here == 3:
        if m.friend:
            return "joined"
        return "welcome" if gift() == 0 else "invite"
    return ""

func dialogue(skipped := false) -> Array:
    var place: String = d[PLACES[m.here]]
    if m.finished:
        return [place,d.echoA if m.end == "first" else d.echoB]
    match m.here:
        0:
            if m.end != "":
                return [d.keeper,d.aLine if m.end == "first" else d.bLine]
            if m.route != "":
                return [d.keeper,d.get("routeLine","Take %s to %s. The decision is yours." % [d.item,d.tower])]
            if m.pledge == "refused":
                return [d.keeper,d.refusal]
            if m.pledge == "accepted":
                return [d.keeper,d.get("acceptLine","Open %s with %s or ask %s to help." % [d.vault,d.tool,d.ally])]
            return [d.keeper,d.offer]
        1:
            return [place,"Gather %s to trade at %s or %s. Carry up to 12." % [d.supply,d.shop,d.camp]]
        2:
            if m.key:
                return [place,"You have %s." % d.tool]
            return [place,"Make %s with %d %s and earn 2 XP." % [d.tool,cost(),d.supply]]
        3:
            if m.friend:
                return [d.ally,d.get("joinedLine","I’ll walk with you. You keep the promise.")]
            if gift() == 0:
                return [d.ally,d.get("welcomeLine","I know your people. Come with me.")]
            return [d.ally,d.get("inviteLine","Bring me %d %s. I’ll show you the way." % [gift(),d.supply])]
        4:
            if m.route != "":
                return [place,"The relic has been taken."]
            if m.friend or m.key:
                return [place,"Choose how to take %s." % d.item]
            return [place,"Bring %s or recruit %s at %s." % [d.tool,d.ally,d.camp]]
        5:
            if m.end != "":
                if d.has("interlude"):
                    var after: Dictionary = d.interlude
                    return [place,(after.replyA if m.end == "first" else after.replyB)+" "+after.echo]
                return [place,"You chose “%s”. This choice will be remembered." % d[m.end]]
            if m.route != "":
                if d.has("interlude"):
                    var c: Dictionary = d.interlude
                    return [place,(c.reminder if skipped else c.line)+" "+c.clue]
                return [place,"Use %s once. Return to %s to see what changed." % [d.item,d.keeper]]
            return [place,"Find %s in %s." % [d.item,d.vault]]
        6:
            if not m.paid:
                return [place,"You need a reward from %s and %d XP to pass." % [d.keeper,d.gateXP]]
            if m.xp >= d.gateXP:
                return [place,"The way is open."]
            return [place,"You need %d more XP. Earn it on the other route." % (d.gateXP - m.xp)]
    return [place,""]
