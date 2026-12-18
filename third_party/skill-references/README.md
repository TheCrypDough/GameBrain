# Specialist references

GameBrain ships nine reviewed, text-only reference packages. Each retains its original files and the accompanying license or notice. Read them in the assigned specialist’s **Installed skill** panel. These local reference copies provide no tool access, install hooks or model instructions. GameBrain supplies its own methods in [src/skills](../../src/skills).

| Pinned repository | Local directory | Included packages |
| --- | --- | --- |
| [Blender Skills](https://github.com/arjun988/blender-skills/tree/7b6c2b12b00c9774d4e504f785db32ce9761f250/.claude/skills) · [MIT](blender-skills/LICENSE) | blender-skills | animation, camera-cinematography, cloth-sim, lighting, physics-sim, vegetation-artist, voxel-style |
| [GameDev Skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/tree/70affc740b0922045f13f673e582c9605b3e7069/skills) · [Apache 2.0](awesome-gamedev-agent-skills/LICENSE) · [Notice](awesome-gamedev-agent-skills/NOTICE) | awesome-gamedev-agent-skills | disciplines/game-feel, genres/rpg |

The checks in [role-skills.test.mjs](../../test/role-skills.test.mjs) cover the reviewed files, attribution and assignments. For an update, compare the complete pinned folders and notices, review every change and run the checks again before changing the expected hashes. Treat sample settings, accessibility guidance and code as starting points. Check them against the project’s tool versions and intended audience.
