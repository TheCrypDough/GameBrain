# Move only selected lights

An artist wants to shift six marked lamps one metre east. One is locked, two share a parent, and another unselected lamp shares the rig.

1. On a disposable scene, preview stable identities and old and proposed world transforms. Exclude the locked lamp and flag its reason. Move selected children in world space while preserving the parent.
2. Compare each world position, the unselected lamp and the lock. Undo once and reopen the restored scene. Repeating the saved plan against changed transforms should ask for a new preview.
