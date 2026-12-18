# Find where camera control gets stuck

Pin the engine, target and packaged build. Start the same map and sequence in the editor and package. Log the last cinematic frame and first playable frame.

1. If sequence completion differs, check the cooked sequence, its bindings and whether the end or skip event arrives.
2. If both finish, compare camera targets, possession and input mode. A returned view alone does not prove movement works.
