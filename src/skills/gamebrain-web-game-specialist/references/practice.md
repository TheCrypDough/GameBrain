# Trace the first input on resume

On the affected phone compare the same tap before leaving and after returning. Record visibility and focus changes, pointer cancellation, active controls and the first resumed frame time.

1. If the tap never reaches the game, inspect the topmost element, event bindings, focus and any old pointer capture.
2. If the event arrives, compare held input state, the first time delta and whether the update loop actually resumes. Try returning with no finger held.
