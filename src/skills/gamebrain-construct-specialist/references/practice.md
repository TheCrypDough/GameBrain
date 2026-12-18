# Trace which instances the action changes

Place three distinct instances on an isolated layout. Touch just one and keep two untouched. Log the IDs picked before each condition, subevent and action, then compare all three afterward.

1. If the selection widens, find the first event or loop that loses the intended instance. Check which object the condition actually picked.
2. If exactly one ID stays picked, trace shared variables, family actions and other events that affect the remaining objects. A one-object run cannot expose this failure.
