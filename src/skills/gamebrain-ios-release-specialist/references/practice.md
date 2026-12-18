# Interrupt a real phone during a save

An iPhone test build saves a checkpoint containing a scene, ticket count and chosen route. The simulator resumed normally. A real write may be interrupted.

1. On an authorized phone with disposable data record the old checkpoint, intended next state and write boundaries. Capture the model, OS and build. Arrange an interruption after the first write and before commit.
2. Cold launch offline. Verify a complete allowed checkpoint and exercise its next action. A new route with the old ticket count fails. If the interruption happened outside the measured window, repeat and keep the in-flight case open.
