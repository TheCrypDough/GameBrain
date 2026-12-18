# Trace the first press after loading

Record collection load, initialization, enable and teardown messages. For one input, log who acquires and releases input focus and which script receives or consumes the action.

1. If the old menu still receives input, follow its focus release and any late reacquisition during the switch.
2. If the menu has released focus, check when the new receiver becomes ready and whether another focused listener consumes the action first.
