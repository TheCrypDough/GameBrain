# Keep a regression test sensitive to the wrong result

A doorway opens after the second tap. A regression report says the first tap opens it instead. Write a small fixture with an observable counter, a closed initial state and an explicit reset.

1. Assert zero and closed before input. Tap once and require one and closed. Tap again and require two and open. Reopen the fixture and verify a fresh attempt begins closed.
2. Run the same assertions against a deliberately early opening on a disposable copy. Confirm the first-tap assertion fails. Restore the working behavior and verify the test passes without changing the assertions.
