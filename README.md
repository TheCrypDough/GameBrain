# GameBrain

GameBrain is a proposed multi-agent studio that helps creators build, test, improve, ship and market games, films and other content. Creators bring an idea or an existing project, work with specialists, review a specific revision, and decide where to release it. Players and viewers discover the work and its creators and can send feedback tied to the version they experienced.

The studio, evidence and release workflow should be usable with projects from any engine, platform or medium. Live editing, build, capture, rendering and test operations depend on verified integrations for the engine, editor and version in use. Supported web builds can play in a browser. Native projects can direct players to their official destination. Films and other content can supply a reviewable cut or asset package, with distribution and marketing destinations appropriate to the format.

## Project records

- [GameBrain Wayfinder](https://github.com/TheCrypDough/GameBrain/issues/1) tracks design decisions and their dependencies.
- [Reference study](docs/reference-study.md) traces GameBrain's scope to observed Marker workflows and the other source projects.
- [Proposed specialist roster](docs/specialist-roster.md) covers the studio roles, genres and review councils.
- [Glossary](CONTEXT.md) defines the terms used across the project.
- [First-release evidence matrix](docs/first-release.md) records the engine, media and platform qualifications.
- [Mission approval and YOLO](docs/adr/0001-project-execution-modes.md) records the execution authority decision.

## Development

With Node.js 24 or later, run `npm test` for the local runtime checks. Run `npm run inspect-project -- <path>` to detect supported project descriptors without opening an editor or modifying project files. The runtime also includes a client for the optional OpenBot Local scripts API. The tests exercise the documented API using a local test server. Connecting a live runner requires a separately installed OpenBot instance and a dedicated agent opted into Local scripts.

To run the Godot fixture, provide a Godot console executable on `PATH` or set `GAMEBRAIN_GODOT` to its path. Run `npm run test:godot -- fixtures/godot/weather-signal smoke.gd`. The same fixture can open and play in the editor with its main scene. From the repo root, export a resource pack with `godot --headless --path fixtures/godot/weather-signal --export-pack "Windows Desktop" weather-signal.pck` and launch it with the matching runtime using `godot --main-pack fixtures/godot/weather-signal/weather-signal.pck`.

The Three.js fixture exercises the same tuning rules in a browser. In `fixtures/three/weather-signal`, run `npm ci`, `npm run build`, and `npm run preview`. Play from the local URL printed by Vite. The production files are in `dist/`.

With `ffmpeg` and `ffprobe` available, render and verify an original picture, audio and captions fixture with `node fixtures/film/no-light-on-channel-five/render.mjs <new-output-directory>`. Use `npm run inspect-media -- <media-file>` for a local delivery manifest.

The [production-loop prototype](https://github.com/TheCrypDough/GameBrain/blob/prototype/production-loop/prototypes/production-loop.html) is a standalone HTML file. Download it and open it in a browser to simulate a game release, a short film and a native update.
