# Capture a first-flash hitch

A storm runs smoothly after the first bolt. An average frame rate over a minute hides the pause.

1. Mark the trigger time and record individual frame times for five fresh launches and five repeats on the same build and device. Keep scene, camera and power mode fixed. Mark peak delay relative to the trigger.
2. Inspect CPU work, GPU timing and loads around the worst frame. Compare cold and repeated traces. Preload only one suspected resource on a copy and measure again before assigning a cause.
