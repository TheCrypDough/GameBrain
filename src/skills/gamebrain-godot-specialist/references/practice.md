# Follow a signal across scene visits

Record the Godot build, node paths and instance IDs on a small copy. Enter, perform one action, leave and repeat. Count emissions and callbacks separately.

1. If two emitters survive, follow tree entry and exit for both instances. Include any persistent owner in the trace.
2. If one emission reaches multiple receivers, compare the connected callables before and after re-entry. Log before changing connections.
