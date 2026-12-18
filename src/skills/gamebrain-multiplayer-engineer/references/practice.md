# Hear one strike on two clients

Two clients ring the same shared bell in one permitted time window. One client loses its acknowledgment and reconnects.

1. Send both requests with different delays and repeat the losing one. Log one accepted bell event and its ID, then count audible starts on each listening client. Each should hear one.
2. Reconnect after the strike with a state snapshot that already includes that event. Deliver the old event again. Listen for silence, then ring in a fresh window and expect one new strike on each client.
