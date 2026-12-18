# Stop a looping sprite from drifting

A walking messenger shifts sideways each time the loop repeats. A colored line from the next frame appears at small scales. Isolate the two faults on a copy of the sheet.

1. Overlay each planted foot on a common grid. Compare the pivot, original untrimmed bounds and per-frame trim offset. Align the contact point while keeping intended body motion.
2. Inspect a reduced-size export against a contrasting background. Compare gutter width, edge padding and sampling with the isolated sprite. Replay the wrap from last frame to first.
