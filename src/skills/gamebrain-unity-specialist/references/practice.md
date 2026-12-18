# Separate extra objects from extra listeners

Pin the editor and input package. Compare a fresh player with a second scene visit and a second Play Mode run. Record the actual scene and domain reload settings.

1. If two object IDs receive one input, trace creation, persistence and destruction across each scene change.
2. If one ID receives two calls, pair every subscription with its removal. On a copy, change only domain reload and retest static listeners.
