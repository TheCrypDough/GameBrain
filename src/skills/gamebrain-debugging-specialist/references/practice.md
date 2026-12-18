# Catch the first action after a menu

On the first skip after closing a menu a caption vanishes. A second skip works. A tester keeps starting from the next line.

1. Load the same saved line twice. Skip once in the first run. In the second open and close the menu, then skip once at the same caption time. Record input, focus owner, line ID and clear events.
2. Two skip events in the second run point to a repeated input route. One event followed by an old line’s late clear points to the caption lifecycle. Keep both initial attempts even if later skips all pass.
