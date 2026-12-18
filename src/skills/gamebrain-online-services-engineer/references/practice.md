# Recover a reward after a timeout

A player completes a route, sees a spinner and loses connection. The server may have recorded the reward before the reply was lost.

1. On a test account, give the completion a durable operation ID. Interrupt before the write and again after commit but before acknowledgment. Retry each attempt with its original ID.
2. Read back completion and balance from the authoritative record after reconnect. Both cases must end with one reward. Verify a separate legitimate completion receives a new ID and still works.
