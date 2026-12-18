# Separate a delayed command from a late camera

Pin the crate versions. Trace the same entity ID through spawn, query, transform propagation and camera read. Record the schedule, set, run conditions and tick at each step.

1. If the entity is absent from the query, locate where deferred commands become visible relative to that system.
2. If it is present with stale coordinates, compare local and global transforms at the camera read. Retest with one explicit ordering change on a copy.
