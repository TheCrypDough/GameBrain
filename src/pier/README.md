# One place at the pier

This is the original three-shot miniature for [the private tour](../../docs/agent-quickstart.md#try-one-story-three-ways). It adapts the second chapter of [A Borrowed Hour](../manuscript/short-story.mjs). No external footage, music, voices or personal writing are in the file.

| Frames at 24 fps | Picture | Listen for |
| --- | --- | --- |
| 0–47 | A paper crown turns. The last two letters fit on the back. | The clock and paper |
| 48–119 | Twenty children collect their bags. Look for the six-legged cat on the glass. | A motor, a zipper and a bag dropping |
| 120–155 | Water shows through the red shoes. | Silence |

The only binary here is `miniature.mp4`. It is a 960 × 540, 6.5-second H.264 screening copy with 48 kHz AAC sound, about 1.3 MiB. Its size and digest in [miniature.mjs](miniature.mjs) pin the exact movie served to the signed-in tour. Keep the large frame sequence and the workstation file out of the checkout.

Made for GameBrain in Blender 5.3.1. Sound effects were synthesized locally with [Earshot](https://github.com/Leonxlnx/earshot/tree/7a7f7c5c70d4a763a1eca4b3666af7c77e313f97) and mixed in FFmpeg. [First visit checks](../../test/first-session.test.mjs) cover the approval, byte ranges, captions, stepping, the player’s choice, reload and the written fallback.
