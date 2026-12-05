# GameBrain first-release evidence matrix

Founder scope confirmed 2026-12-04. The first release is meant to demonstrate building, testing, improving, shipping and marketing across games, film and other content. Engine compatibility and distribution are qualified separately for each tool, target and version.

GameBrain has one public discovery site for games, films and other content. A release can offer browser play, a watch or screening destination, a storefront, or an authorized download. Creators can share listings to people, social channels and platforms and export the release or associated promotional assets. Connections that post on an external account require the relevant authorization.

## Studio and integrations

| Surface | Required evidence | Current evidence |
| --- | --- | --- |
| Unreal | Connect to an identified project and supported editor version. Make a scoped scene or gameplay change, run a test, produce a package and capture proof. | Read-only detection of `.uproject` and its association field verified with a fixture. Live editor, package and capture pending. [Epic build operations](https://dev.epicgames.com/documentation/en-us/unreal-engine/build-operations-cooking-packaging-deploying-and-running-projects-in-unreal-engine) |
| Unity | Identify the editor version, make a scoped editor change, enter Play Mode or run an automated test, and export a build. | Read-only `ProjectVersion.txt` detection verified with a fixture. Live editor and export pending. [Unity command-line reference](https://docs.unity3d.com/Manual/EditorCommandLineArguments.html) |
| Godot | Identify the project, perform a scoped scene or project edit, run a bounded smoke test and produce an export. | Godot 4.7.2 ran the Weather Signal GDScript smoke test on Windows. A deliberately broken rule failed and the repaired rule passed. The Windows resource pack exported and booted with the matching runtime. Interactive editor control, standalone binaries and signed release destinations remain pending. [Godot command line](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html) |
| Three.js | Inspect a workspace, make a playable change, automate browser play and produce the browser bundle. | Weather Signal built with Three.js 0.187.0 and Vite 8.4.1. Verified the rendered station and its tuning, incorrect-channel reset, restored signal and reset controls in a browser using the production files. Studio handoff, public hosting and mobile distribution remain pending. [Three.js installation](https://threejs.org/manual/en/installation.html) |
| Other engines and editors | Register an existing project and take it through a portable mission, artifact review, feedback and release destination. Qualify live connections as they are added. | Descriptor-free project recognition implemented. The local Studio persists reviews and explicitly published external destinations for any engine. The catalog has format and text filters, creator pages, versioned feedback and a share/export record. Portable mission execution and a deployed catalog remain pending. |
| OpenBot | Opt a dedicated agent into Local scripts, send a scoped mission from GameBrain, surface pending questions, track status and collect verifiable evidence. Repeat a multi-specialist handoff. | HTTP queue and status contract verified against a local test double, with mission approval and YOLO checks. Live opted-in agent and commercial terms remain to be qualified. [OpenBot automation](https://github.com/nightly-labs/openbot/blob/main/docs/automation.md) |
| Film and other content | Trace a brief into a reviewable cut or deliverable, record feedback, revise it, verify render, audio, captions or delivery specs as applicable, and produce release and campaign materials. | Browser-tested logic prototype simulates a film revision after QA feedback. The original film fixture uses an FFmpeg render and ffprobe manifest to check picture, audio and captions. Live creative editor, public review and publishing integration remain pending. [ffprobe](https://ffmpeg.org/ffprobe.html) |

## Release destinations

- **Browser player.** Validate the export and run it on a separate player origin. Pin feedback, reports and analytics to the public build. Prove update and withdrawal behavior.
- **Steam.** Verify a packaged game through a test branch with the requisite owner access, confirm the selected build and support a public listing and campaign. A store URL can represent a title published outside GameBrain.
- **iOS.** Verify a signed build through an authorized TestFlight path. The Studio needs a suitable build and signing machine or service, device proof, and an explicit release approval path.
- **Android.** Verify a signed Android package or bundle, a device or emulator run, and an authorized internal test destination for Google Play submission.
- **Other stores, consoles and direct distribution.** Accept creator-owned official destinations and record release metadata. Add packaging or publishing connectors by platform and qualify each with the appropriate access. Track what is playable, requires installation, or links to another service.
- **Film and content.** Support watch or screening destinations plus representative delivery packages. Track variants, cuts, captions, credits, rights, accessibility information and promotion assets by accepted revision.

## Release acceptance

Demonstrate an approved or scoped automatic mission, at least two specialist handoffs, review of the exact revision, a meaningful improvement after feedback, an explicit release decision and a marketing asset tied to that release. The public flow must show the game or content, the creator, the correct destination, and a version-aware way to respond. Capability claims require evidence from real tools or destinations.

### Local Studio and discovery check

On 2026-12-05, the browser displayed the original playable *Weather Signal* and the three-second *No Light on Channel Five* film in the same catalog. A test visitor's note on the opening tuning step was saved against game revision 0.1. The separately built 0.2 added a channel-lock announcement and wrong-channel guidance. Browser QA checked both messages and restored the signal with three pulses. Recording acceptance and clicking Publish promoted 0.2, while the 0.1 release link still opened the original build and its feedback stayed on 0.1. HTTP tests verify anonymous feedback, private review and notes, export, release withdrawal and revocation after republishing, and persistence across database reopen. This was a local operator workflow. Live specialist handoffs, a promotional asset pipeline and authorization through public creator accounts remain pending.
