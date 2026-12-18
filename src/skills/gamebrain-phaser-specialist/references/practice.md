# Find a listener that outlives its scene

Restart a minimal scene twice. For one input log the scene identity, emitter, listener registration, callback and sound start. Record shutdown and destruction separately.

1. If old scene IDs still respond, inspect listeners on longer-lived emitters and pair registration with removal by the same owner.
2. If only the new scene responds, count local bindings and sound starts separately. Test one cleanup change without clearing another scene’s listeners.
