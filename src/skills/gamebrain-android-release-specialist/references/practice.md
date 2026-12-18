# Trace missing sound on return

A tester hears ambience after returning to a debug build but the installed Android release stays quiet. Both use the same scene.

1. Record variant, build, OS and model. Use a clean test profile, the same speaker route and equal media volume. Compare track state, audio focus and lifecycle events before leaving and on return.
2. Repeat with process recreation. Check whether the player exists, resumes once and reaches the intended output. Request a short redacted event log. No microphone access is needed for the playback comparison.
