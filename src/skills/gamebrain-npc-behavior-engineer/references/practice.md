# Make a porter recover when the route is blocked

A cart slides into the only doorway during a luggage delivery. Mark the last reachable point and the last useful progress. Design a transition out of repeated failed movement.

1. Try a known alternate path once within a bounded search. If none exists, keep the porter and bags at the reachable point. Let a waiting animation replace constant retries.
2. Replan when the doorway clears or the reachable path changes. Leave the cart in place for an extended trial and count attempts. A clear route should allow delivery from the current position.
