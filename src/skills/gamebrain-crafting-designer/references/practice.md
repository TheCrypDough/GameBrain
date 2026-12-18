# Catch an accidental crafting surplus

A lamp consumes two panes and a coil. Dismantling should return one pane and the coil. Start with four panes and one coil. Try building twice, then dismantling the first lamp.

1. The first build leaves two panes and no coil. The second must refuse without consuming either pane. Dismantling returns one pane and the coil, leaving three panes and one coil.
2. Replay a canceled build and a repeated dismantle request. Neither can return an extra coil. Check both the visible inventory and the stored counts after reopening.
