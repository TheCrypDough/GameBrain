# Separate cloth collision from animation timing

A long coat cuts through a knee when its wearer turns sharply. Record one fixed pose sequence on a copy. Keep the unmodified mesh and cache.

1. Start with a collision proxy for the thigh and knee. Inspect rest clearance, pinned vertices and movement between samples. Play the same turn slowly and at the intended speed.
2. Compare one extra solver step against one revised collision shape in separate runs. Inspect crossing, snagging and time to settle at the hem. Check that the garment remains free at the ankle.
