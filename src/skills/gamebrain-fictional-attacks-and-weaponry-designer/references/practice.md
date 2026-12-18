# Telegraph a fictional echo ring

Design a toy ability that sends ripples across floating tiles. A ripple flips only tiles in its current band. The player must read the next change without hearing it.

1. Show an expanding outline for anticipation. Fill the active band for one transition and leave a dim trail during recovery. Keep the center safe and make the next affected tile readable.
2. Try a tile at either edge, a second activation during recovery and a paused frame. Count one flip per eligible tile. Verify reduced motion still communicates the next band.
