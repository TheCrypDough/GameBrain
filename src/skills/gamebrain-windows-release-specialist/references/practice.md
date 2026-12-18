# Find a save that only works elevated

A Windows build launches from its installed directory for a standard user. Progress disappears after exit. An administrator reported a successful save.

1. On a clean test account, record the exact executable, working directory and resolved per-user save location. Trigger one known checkpoint and inspect the first write failure. Keep personal paths out of the report.
2. Run again from a shortcut with another starting directory. Reopen under the same user, then a second test account. Verify the program never needs a write beside the executable and the other account cannot inherit the checkpoint.
