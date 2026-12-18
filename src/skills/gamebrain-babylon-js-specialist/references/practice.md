# Count camera handlers before and after reload

Use identical input over the same time span before and after two scene reloads. Count active camera IDs, attached input handlers and render observers. Record the distance moved.

1. If a former camera still processes input, follow detachment and disposal during scene replacement.
2. If only one camera receives the event, count update callbacks and movement per frame. Isolate repeated observers from a sensitivity change.
