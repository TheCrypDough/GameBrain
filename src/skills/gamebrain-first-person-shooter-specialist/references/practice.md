# Find a mismatch between reticle and paint

In a toy paint game, the reticle covers a signal lamp while the colored splash lands on a nearby rail. Freeze the scene with the character standing next to the rail.

1. Draw a temporary center-of-view line and another from the simulated paint origin to the target. Mark the first in-game collider touched by each. Keep the camera pose and collision shapes unchanged.
2. Repeat in the open. If only the paint line meets the rail up close, preview a blocked indicator. If both paths agree, inspect where the splash animation is drawn.
