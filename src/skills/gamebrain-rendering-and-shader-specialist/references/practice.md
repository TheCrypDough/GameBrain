# Separate glitter from missed frames

A polished roof sparkles while a handheld camera pans past it. Loop one short path at fixed output dimensions. Warm each variant, then save matching frames and timing samples.

1. Replace the reflectance mask with a constant on a copy. Restore it and separately flatten the normal detail. Mark which change alters the moving pinpoints on the roof while nearby edges stay stable.
2. If neither isolates the sparkle, compare texture filtering and temporal sampling individually. Log the cost and the visible difference. A smoother timing graph alone cannot identify a highlight problem.
