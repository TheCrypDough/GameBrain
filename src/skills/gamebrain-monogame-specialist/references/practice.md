# Separate simulation catch-up from drawing

Record the time-step mode, elapsed game time, displacement per Update, number of updates between Draw calls and displayed position. Replay fixed input for equal game time with and without a slow frame.

1. If multiple updates lead to the expected final distance, compare the last simulated position with the drawing. The jump may be in presentation.
2. If simulation distance changes for equal game time, trace repeated input edges, motion during drawing or extra elapsed time applied in each update.
