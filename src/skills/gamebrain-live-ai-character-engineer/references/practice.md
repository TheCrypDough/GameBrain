# Resolve a race between a line and a door

A generated shopkeeper reply arrives after a dialogue timeout and the player has entered a train. It offers a free map. The inventory service has no authorized grant. Trace the turn from request to arrival.

1. Close the original turn at timeout. Match the returned message to its scene visit and turn. Drop speech, actions and memory writes for the closed turn. Leave the train, player position and inventory intact.
2. Repeat with the reply just before timeout, at the same tick and after a return to the shop. The owner of the game state validates any effect at most once. Give a return visit a new identity.
