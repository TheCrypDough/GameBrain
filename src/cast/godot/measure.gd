extends "res://smoke.gd"

# The host runs the same smoke test the creator gets, on a silent model.
# Report the numerical samples only. The Studio rechecks them independently.
func check(game):
    var issue = super.check(game)
    if not issue.is_empty():
        return issue
    var samples = []
    for n in range(1, 97):
        var source = game.actor.pose(n, 0)
        var second = game.actor.pose(n, 1)
        samples.append([source.opening, source.width, second.opening, second.width])
    print("GameBrain comparison ", JSON.stringify([game.frame, samples]))
    return ""
