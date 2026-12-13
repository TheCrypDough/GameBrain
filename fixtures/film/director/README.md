# Director sequence rehearsal

These synthetic examples from the two development teams exercise the [integration Wayfinder](https://github.com/TheCrypDough/GameBrain/issues/341). They contain no footage, credentials or project data. Run `node --test test/director-exchange.test.mjs` from the repository root.

The 24 fps sequence in `sequence.json` uses the same wide shot twice. An insert separates the two placements. The note in `return.json` belongs seven frames into the last placement, at frame 127 counting from zero. The digest covers the exact UTF-8 bytes of the sequence, including LF line endings.

The rehearsal uses an in-memory Studio, synthetic Library metadata for the wide shot and no footage for the insert. It tests identity, timing, resuming between two assignments in the same process, repeated imports, a conflicting cue and a return note. It stops for review on the newer sequence. The exchange records live only in the test. Applying a merge, recovering after a process exit, production import, media transfer, rendering and migration still need their own proof.
