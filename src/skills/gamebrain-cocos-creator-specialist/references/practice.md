# Trace an event on a reused node

Tag one instance and compare its first use, return to the pool and next activation. Log listener registration, removal, animation start and callback count for the same action.

1. If listeners accumulate, match each registration to a removal with the same event, callback and target.
2. If one listener receives multiple events, inspect clip markers, simultaneous animation states and playback reset on reuse. Compare with a newly created instance.
