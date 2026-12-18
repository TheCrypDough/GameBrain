# Trace a pale fringe on a transparent PNG

A rope symbol reads well on white and grows a pale edge over blue. Keep the actual display size and compare the source layer, exported PNG and in-engine sample.

1. Inspect RGB at partly transparent edge pixels for a white matte. Check the colors under fully transparent neighbors separately. Those neighbors can affect filtered edges even though they are invisible in isolation.
2. Try nearest and filtered sampling at the same scale. Match the export convention to the blend mode. Verify on black, white and blue, with the hole in the rope still open.
