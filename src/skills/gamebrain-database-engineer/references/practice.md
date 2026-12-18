# Rename a take without changing a cut

A saved scene points to take 7. The migration renames that take and a new performance gets the old display name. A render is on hold.

1. Record the scene revision, take ID, attachment hash and held job. Migrate a consistent copy. Open the old cut offline and verify it resolves to the original bytes by identity despite the name collision.
2. Stop the test writer. Restore the original database and media in a separate directory with the previous reader. Reopen the cut, compare the audio digest and confirm the render is still on hold. Preserve new edits for reconciliation.
