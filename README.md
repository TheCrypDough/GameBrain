# GameBrain

GameBrain is a multi-agent studio in development for building, testing, improving, shipping and marketing games, films and other content. The local Studio records projects, reviews and release decisions. The discovery catalog gives players and viewers a link to the published revision and collects feedback for its creator.

The studio, evidence and release workflow should be usable with projects from any engine, platform or medium. Live editing, build, capture, rendering and test operations depend on verified integrations for the engine, editor and version in use. Supported web builds can play in a browser. Native projects can direct players to their official destination. Films and other content can supply a reviewable cut or asset package, with distribution and marketing destinations appropriate to the format.

## Project records

- [GameBrain Wayfinder](https://github.com/TheCrypDough/GameBrain/issues/1) tracks design decisions and their dependencies.
- [Studio direction](docs/studio-direction.md) records the founder decisions for projects, teams, the personal host and the release workflow.
- [Reference study](docs/reference-study.md) traces GameBrain's scope to observed Marker workflows and the other source projects.
- [Proposed specialist roster](docs/specialist-roster.md) covers the studio roles, genres and review councils.
- [Glossary](CONTEXT.md) defines the terms used across the project.
- [First-release evidence matrix](docs/first-release.md) records the engine, media and platform qualifications.
- [Mission approval and YOLO](docs/adr/0001-project-execution-modes.md) records the execution authority decision.

## Development

Run `npm start` from the repo with Node.js 24 or later. Open the printed local address and select **Studio**. Paste the access key printed in the terminal to open the single-operator workspace. Supply a key of 20–256 characters via `GAMEBRAIN_STUDIO_KEY` or point `GAMEBRAIN_STUDIO_KEY_FILE` to an owner-only file containing the key. Project data is saved in `.gamebrain/studio.sqlite`. Set `GAMEBRAIN_DATA_DIR` to use a different folder.

The native Omarchy host acceptance target is the 4.6 release line. As of 2026-12-05, 4.5.0 is stable and 4.6.0 RC3 is available for testing. Build and rendering jobs use the toolchain available on the assigned worker. [Omarchy 4.5.0](https://github.com/omacom/omarchy/releases/tag/v4.5.0) · [Omarchy 4.6.0 RC3](https://github.com/omacom/omarchy/releases/tag/v4.6.0-rc3)

### Run Studio as an Omarchy user service

From a GameBrain checkout on Omarchy, run `npm run setup:omarchy` as your regular user with native Node.js 24 or later. Setup prepares `gamebrain.service` and prints the settings and key file paths. It keeps an existing key and settings on reinstall. Add the host paths and worker settings you use to `studio.env`, then run `systemctl --user enable --now gamebrain.service` to start Studio and enable it for future logins. Use `npm run setup:omarchy -- --start` for a fresh setup with defaults. [systemd user units](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html)

Open `http://127.0.0.1:4390/studio` and sign in using the key from `~/.config/gamebrain/studio.key` or its location under your XDG config directory. The service reads that owner-only file through systemd credentials. Use `journalctl --user -u gamebrain.service -n 50` to check startup and `systemctl --user restart gamebrain.service` after changing the configuration or key. Rerun setup from the intended checkout with the new Node.js binary when either path moves. [systemd credentials](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#Credentials)

The default state directory is `~/.local/state/gamebrain` or `$XDG_STATE_HOME/gamebrain`. To continue using an existing Studio, stop its old process and set `GAMEBRAIN_DATA_DIR` in `studio.env` to that data directory before starting the service. Back up the whole data directory together to retain projects, Library versions, previews and builds. The user service binds to loopback. Use the private HTTPS relay configuration below when you are ready to connect devices on your private network. [systemd state directories](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#RuntimeDirectory=)

### Studio workflows

Create a project, add an identified revision with a destination URL, record its review, and use **Publish** to add the accepted revision to Discover. Add an updated revision without taking the current one offline. Each published revision has a direct page and a JSON release export. Earlier release feedback remains tied to the version a visitor saw. Withdrawing a listing takes its release pages offline and keeps the Studio records available.

Open **Marketing** in a project to save its audience, positioning and campaign goal. Use the brief to draft a scoped mission, then open a completed **Prepare marketing assets** task to start a draft from its report. You can also write release copy directly in Marketing. Choose its revision and channel, save edits, then approve the saved copy. Once that revision is published, export its approved text as a share kit or JSON. **Remove from share kit** retires approved copy from future downloads. Publishing on an external channel is a separate creator action.

Open a project to work on its **Canvas**. Post a brief or direction in the project conversation, then choose **Draft a mission from this brief** to carry it into the goal and acceptance criteria. The original post stays linked to the draft. Authorize missions through the existing execution controls. Completed handoff reports appear in the conversation alongside the owner’s posts, and Canvas shows the current mission progress and latest revision.

Open **Library** to import assets from `GAMEBRAIN_LIBRARY_SOURCE_DIR`, an absolute path on the Studio host. Enter each file’s path relative to that folder and record its version label, credit, usage rights, and source when available. Signed-in browsers can preview common image, audio and video formats or download the original file, including 3D and engine project assets. Pin an exact version from the asset page to make it appear in **Project assets**. Importing a new version preserves earlier pins. Back up `library` with the Studio database to retain the asset files.

For **Content Studio**, install native FFmpeg and ffprobe with H.264 (`libx264`) and AAC encoding and launch with `GAMEBRAIN_LOCAL_FFMPEG=1`. Use `GAMEBRAIN_FFMPEG` and `GAMEBRAIN_FFPROBE` to point to specific binaries. In **Missions**, allow **Render** for `gamebrain-local-ffmpeg` in the project scope. Pin MP4 or WebM footage, create a landscape or portrait cut, then trim and order the clips. **Draft render mission** captures the current clip order, trim times and source versions for review. Approve the draft or mark it ready under scoped YOLO. The cut page plays the finished private MP4. Select it under **Finished video render** when adding a revision. The worker supports up to 32 clips, 20 minutes and 512 MiB of source footage per cut. Back up `library` and `review-media` with the Studio database to keep source versions and renders. [FFmpeg format documentation](https://ffmpeg.org/ffmpeg-formats.html#concat)

Open **Missions** in a project to set its execution scope and create a draft. Use **Check available specialists** to find IDs. Configure dedicated agents with workspace-limited permissions in OpenBot before adding those IDs to the scope. Queue an approved mission in **Mission approval** mode or mark it ready with **Scoped YOLO**. Tasks run in order and pass a completed specialist's report to the next task. Different missions can run concurrently with distinct agents and separate workspace directories.

To use a local Ollama model, set `GAMEBRAIN_OLLAMA_MODEL` to an installed GGUF text model tag, such as `qwen2.5:7b`. The default Ollama address is `http://127.0.0.1:11434`. Use `GAMEBRAIN_OLLAMA_ORIGIN` for a different loopback port. **Check available specialists** lists the local Producer and Game and Story Designer for **Plan**, and the Marketing Specialist for **Prepare marketing assets**. Scope and authorize them in a mission to generate text handoffs. Studio sends the mission goal, task instructions and prior report to the local model. It displays the model and digest with the task result. [Ollama API](https://docs.ollama.com/api/chat)

To have the leads propose the next mission, allow **Plan** for `gamebrain-ollama-producer`, `gamebrain-ollama-creative-director` and `gamebrain-ollama-studio-lead`. Also allow the specialists and actions you want the leads to consider for production. On a Canvas brief, click **Ask studio leads**. Mission approval shows the three assignments before running them. Scoped YOLO starts the lead review from that click. The Producer and Creative Director report in the project conversation, then the Main Studio Agent presents two options. Open **Compare mission options** and choose **Draft this mission** to carry the exact tasks into a separate draft with the original brief and source review. Authorize that draft through the same mission controls when you are ready to run it. [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs)

Open **Team** to find specialists under their department leads. To ask for planning or craft advice, enable local Ollama and allow **Plan** for `gamebrain-ollama-specialist` in the project scope. In Mission approval mode, review and authorize the question from its thread. In Scoped YOLO, **Ask specialist** queues it directly. The role receives the project description, the latest Canvas brief at the time you asked, and up to three completed exchanges from its own thread. Use **Share reply to Canvas** when the project should see that specific reply. [Specialist roster](docs/specialist-roster.md)

Use **Refresh progress** to see deliveries and any pending agent requests. Answer those requests in OpenBot. **Pause dispatch** holds new assignments and keeps already-sent deliveries visible. Saving a different scope requires a new mission for remaining work. If a delivery receipt cannot be confirmed, inspect OpenBot before using the option to close it. When all tasks have reports, select the completed mission on the revision form. Review and Publish then follow the same explicit creator workflow.

The local service listens on loopback. Its access key grants access to one operator. Give each browser an optional device name when you sign in. **Signed-in devices** in Studio shows the active sessions and lets you sign out an individual browser. Sessions expire after 12 hours or when Studio restarts. Rotate the access key and restart Studio if the key is shared or lost.

For an existing private HTTPS relay, set `GAMEBRAIN_PRIVATE_ORIGIN` to the relay's exact HTTPS origin, such as `https://studio.example.com`. Configure the relay to pass that host and the browser's `Origin` header to `http://127.0.0.1:4390`, and restrict its audience to authorized devices. Studio sets a Secure cookie for this address and continues to serve the local loopback address. The relay handles TLS and network access. Leave the origin unset for local use only.

To review a video stored on the Studio host, set `GAMEBRAIN_REVIEW_SOURCE_DIR` to an absolute path for your review exports. In **Add a revision**, attach an MP4 or WebM file of up to 512 MiB using its path relative to that folder, such as `cuts/rough-cut.mp4`. The **Watch private preview** link opens the imported cut in any signed-in browser. Back up `review-media` with the Studio database to keep the saved previews. You can record a review before adding a release destination, and publication still requires both a destination and acceptance.

To play a hosted web export, set `GAMEBRAIN_WEB_SOURCE_DIR` to an absolute path for your static builds. In **Add a revision**, choose **Play in browser**, leave the destination URL empty, and use **Attach a playable web build**. Enter a relative folder such as `weather-signal/dist` containing `index.html` and its assets. Use relative asset links and bundle resources locally. The hosted profile uses sandboxed static exports and supports packages up to 512 MiB. **Play web build** opens a private preview in Studio. After review and publication, Discover opens the saved version in the same player. Back up `web-builds` with the Studio database.

Releases with external destinations open builds and media at the creator's supplied address. A browser on another device needs access to that address. Public deployment, organization accounts, file uploads and store integration have separate qualification in the evidence matrix.

With Node.js 24 or later, run `npm test` for the local runtime checks. Run `npm run inspect-project -- <path>` to detect supported project descriptors without opening an editor or modifying project files. The tests exercise OpenBot's Local scripts API using a local test server. Connecting a live runner requires a separately installed OpenBot instance and dedicated agents opted into Local scripts.

Run `npm run inspect:codex -- <workspace>` to check whether GameBrain's OpenBot-derived transport can open an ephemeral, read-only thread in a local Codex App Server. Put `codex` on `PATH` or set `GAMEBRAIN_CODEX` to its executable path. The probe stops before sending a prompt or job. [OpenBot source and license](third_party/openbot-v0.1.11/README.md)

To run the Godot fixture, provide a Godot console executable on `PATH` or set `GAMEBRAIN_GODOT` to its path. Run `npm run test:godot -- fixtures/godot/weather-signal smoke.gd` to check the tuning rules and the controls of the configured main scene. From the repo root, export a resource pack with `godot --headless --path fixtures/godot/weather-signal --export-pack "Windows Desktop" weather-signal.pck` and launch it with the matching runtime using `godot --main-pack fixtures/godot/weather-signal/weather-signal.pck`.

To run Godot work from Studio, set `GAMEBRAIN_LOCAL_GODOT=1` on a Linux or Windows host with Godot installed. Add `gamebrain-godot` to the project's execution scope and allow **Test**, **Build**, or both. Authorize tasks for that worker against a trusted Godot workspace containing [gamebrain-godot.json](fixtures/godot/weather-signal/gamebrain-godot.json). Test runs the configured smoke script. Build also needs the matching export templates and the native desktop preset. It verifies packaged startup against the configured marker. The **Completed Godot build** selector attaches a verified output and its mission to a revision. Review then follows the usual Studio workflow. Back up `godot-builds` alongside the Studio database to retain the packages.

For model-assisted tuning, declare the workspace's numeric settings and their permitted values in `gamebrain-godot.json`, as in the linked fixture. Enable both the local Godot worker and a local Ollama model. Scope **Plan** for `gamebrain-ollama-tuning` and **Improve** for `gamebrain-godot`. After the tuning specialist proposes values, use **Draft tuning edit** to see the exact changes and authorize the edit. The worker checks that the source and settings still match the proposal, applies the edit, and runs the configured smoke test. If the smoke test fails and the file still matches the applied edit, the worker restores the original bytes. Add a **Build** task to the edit mission when you want a verified package for review.

To run a project’s Unity tests from Studio, set `GAMEBRAIN_UNITY_EDITOR` to the absolute path of the installed editor. Add `gamebrain-unity.json` at the project root with a `testSuite` containing the full test name or namespace and an optional `testPlatform` of `EditMode` or `PlayMode`. The worker checks the installed editor against `ProjectVersion.txt` and reads the NUnit result. [Unity Test Framework command line](https://docs.unity3d.com/Packages/com.unity.test-framework@1.4/manual/reference-command-line.html)

For Unreal, set `GAMEBRAIN_UNREAL_EDITOR` to the absolute path of the installed editor or command-line editor. Add `gamebrain-unreal.json` with the root `.uproject` filename as `project`, the full `editorVersion` from the installation's `Build.version`, and one named automation `testSuite`. The worker records the editor’s JSON report. [Unreal Automation command line](https://dev.epicgames.com/documentation/en-us/unreal-engine/run-automation-tests-in-unreal-engine)

Scope **Test** for `gamebrain-unity` or `gamebrain-unreal` and authorize a mission. Select a completed result under **Editor test evidence** when adding a revision. Studio checks the report hash again and keeps the evidence private. Back up `editor-tests` with the Studio database to retain the original reports and logs. The adapters have passed subprocess contract tests. Live validation still needs installed editors and project test suites.

For a standalone Windows build, install the export templates for your Godot editor version. Create a separate output directory, then run `godot --headless --path fixtures/godot/weather-signal --export-release "Windows Desktop" <absolute-output-path>/weather-signal.exe`. Keep the executable and its accompanying `.pck` together. [Godot Windows exports](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_windows.html)

On Windows, GameBrain can run the project smoke test, export the release, and verify the packaged scene in one command. Use a new output directory outside the project with an existing parent. The startup marker is a line your main scene prints after it initializes. Supply a preset name as the final argument to override `Windows Desktop`.

```powershell
npm run build:godot-windows -- fixtures/godot/weather-signal smoke.gd ../weather-signal-windows "Weather Signal station panel ready."
```

On Omarchy or another Linux host, install the Linux export templates for your Godot editor version and run the Linux command with the native editor. It uses the `Linux Desktop` preset by default. You can supply another Linux preset as the final argument.

```sh
npm run build:godot-linux -- fixtures/godot/weather-signal smoke.gd ../weather-signal-linux "Weather Signal station panel ready."
```

Both desktop commands write `gamebrain-release.json` after the packaged startup passes. It identifies the editor version, platform, package architecture, checks, and SHA-256 hashes of the exported files. Failed attempts may leave files in the new output directory for inspection. Use a new directory when retrying. [Godot Linux exports](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_linux.html)

To attach the package to a Studio revision, open **Attach local build evidence** on the revision form and enter the absolute path to the export folder on the machine running Studio. Studio checks the folder against the manifest and saves the result with the revision. The local package evidence is private and the revision still requires review. The destination URL has its own release review.

The Three.js fixture exercises the same tuning rules in a browser. In `fixtures/three/weather-signal`, run `npm ci`, `npm run build`, and `npm run preview`. Play from the local URL printed by Vite. The production files are in `dist/`.

With `ffmpeg` and `ffprobe` available, render and verify an original picture, audio and captions fixture with `node fixtures/film/no-light-on-channel-five/render.mjs <new-output-directory>`. Use `npm run inspect-media -- <media-file>` for a local delivery manifest.

The [production-loop prototype](https://github.com/TheCrypDough/GameBrain/blob/prototype/production-loop/prototypes/production-loop.html) is a standalone HTML file. Download it and open it in a browser to simulate a game release, a short film and a native update.
