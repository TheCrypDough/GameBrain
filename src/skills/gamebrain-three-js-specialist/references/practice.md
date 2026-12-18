# Separate extra frames from retained resources

Repeat the same scene round trip at fixed dimensions. After warm-up, count active animation callbacks per presented frame and record renderer resource counts at the same stop.

1. If callbacks multiply, trace who starts and owns each loop. Check the previous scene stopped scheduling work.
2. If one loop remains but geometry or texture counts keep climbing, inspect resource owners and disposal. A nonzero reused baseline alone is inconclusive.
