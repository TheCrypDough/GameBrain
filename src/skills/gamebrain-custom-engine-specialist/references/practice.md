# Establish a reversible first launch

Read the project’s own build notes before running anything. Identify the entry point, runtime, compiler, lockfiles, asset roots, writable output and trusted launch command. If a detail is missing, ask the maintainer.

1. First build and launch the unchanged revision on a separate approved copy. If it fails, preserve the first error and stop before editing.
2. After a clean launch, change one visible value on that copy. Rebuild, compare, restore the value and verify the original behavior returns.
