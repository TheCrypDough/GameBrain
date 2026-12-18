# Follow a single press across two rooms

In a copy, log the step, room, instance IDs, press edge, held state and chosen exit. Compare a tap released before arrival with a press held across the transition.

1. If the second exit fires while held, check whether it needs a fresh press and where the original input was consumed.
2. If a released tap still travels twice, compare persistent and newly created instances and destination overlap. Avoid masking either result with a delay.
