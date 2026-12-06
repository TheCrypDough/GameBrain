# GameBrain first-release evidence matrix

Founder scope confirmed 2026-12-04. The first release is meant to demonstrate building, testing, improving, shipping and marketing across games, film and other content. Engine compatibility and distribution are qualified separately for each tool, target and version.

GameBrain has one public discovery site for games, films and other content. A release can offer browser play, a watch or screening destination, a storefront, or an authorized download. Creators can share listings to people, social channels and platforms and export the release or associated promotional assets. Connections that post on an external account require the relevant authorization.

## Studio and integrations

On 2026-12-05, an owner brief entered in the desktop browser became a mission draft, and the original post remained visible on the draft. The project's Canvas also displayed the draft at 375 pixels without horizontal overflow. The automated Studio suite passed on Windows and in the official x86-64 Arch Linux container with Node.js 24.22.3. The suite covers SQLite, mission forms, authorization and fixture handoffs. A native Omarchy 4.6 desktop run and live engine and provider integration remain to be verified. [Omarchy development tools](https://omarchy.org/manual/development-tools/)

On 2026-12-05, a scoped copy of the Omarchy user service ran in the real systemd 255 user manager on Ubuntu under WSL with native Linux Node.js 24.19.0. Installation preserved the access key, existing settings and an unmanaged unit. Studio listened on loopback, completed an approved local FFmpeg mission, and served the same private preview to two independent browser sessions using HTTP clients. After restart, Studio restored the Canvas, asset pin, cut and preview, and the operator could sign in again using the same key. A journal check found no key. Native Omarchy desktop and physical phone access over the private relay remain open. [Omarchy host acceptance](https://github.com/TheCrypDough/GameBrain/issues/20)

The GameBrain Studio app entry was also exercised on Ubuntu under WSL through GIO and a scoped systemd user unit. The entry started the real Studio, found its assigned loopback port, and handed the correct sign-in URL to a test browser opener. The same check passed after stopping and starting the service. The test used a checkout path containing spaces and `%`. Reinstallation preserved the existing key and settings and rejected replacement of an unmanaged desktop entry. The Omarchy app grid and real desktop browser still need to be checked on thekitchen. [Desktop Entry Specification](https://specifications.freedesktop.org/desktop-entry/latest/) · [Omarchy host acceptance](https://github.com/TheCrypDough/GameBrain/issues/20)

On December 5, 2026, `npm run check:omarchy` verified an active temporary user service and its private loopback sign-in under a real systemd user manager in Ubuntu WSL. The launcher opened the assigned port through a test browser opener. The host check correctly flagged WSL and the missing Omarchy package. Fixture tests cover stable 4.6.x and 4.5.x, an unqualified version and channel, loose access-key permissions, a wrong HTTP redirect and a stale listener marker. The actual Omarchy desktop, local model mission and physical phone remain in native host acceptance. [Setup and host check](../README.md#run-studio-as-an-omarchy-user-service) · [Omarchy host acceptance](https://github.com/TheCrypDough/GameBrain/issues/20)

The private relay check connects to the same HTTPS origin a phone will use. In the Linux regression, a local TLS reverse proxy forwarded to a running Studio. The check passed with the trusted test certificate and original headers and failed when certificate verification was unavailable or the proxy rewrote Host or Origin. The Omarchy package and systemd checks used fixtures in that run. Physical phone sign-in and the private network's access rules remain on the host acceptance checklist. [Relay check](../README.md#connect-a-phone-or-laptop) · [Host and HTTPS regression](../test/studio-service.test.mjs)

### Studio work overview

Studio groups work that needs creator attention and recorded active deliveries across the project library. It links directly to the relevant mission, task or revision. Search and format filters apply to the project library and both work lists. The focused checks drive an OpenBot contract fixture from queued delivery to a specialist request and completion, then verify that saving and reviewing a revision updates the overview. A phone-width browser test exercises filtering and paging. [Mission verification](../test/missions.test.mjs) · [Studio verification](../test/studio.test.mjs)

### Verified Studio backup and restore

The recovery command uses SQLite's backup API and copies the files Studio manages. It records the schema version, SHA-256, size and executable flag in a manifest. Restore verifies the contents in a fresh directory. Studio blocks startup during an incomplete restore and holds mission dispatch after a completed restore until the operator enables it.

The recovery regression backed up a Studio with committed changes in its SQLite WAL, then started the app from the verified copy. A private session reopened the original Canvas, private feedback and pinned GDD bytes. The original public release served the same browser build, and a previously approved mission reached the fixture worker only after dispatch was enabled. The test rejected a changed file, a concurrent database writer and an existing restore directory. On Linux it also restored an executable flag from the manifest. The test used temporary directories and a local fixture worker. The physical recovery drive and native Omarchy boot await owner acceptance. [Recovery regression](../test/studio-recovery.test.mjs) · [SQLite backup API](https://www.sqlite.org/backup.html)

The recovery rehearsal accepts the ID of a known project and pinned Library version. It starts a temporary Studio from the archived copy, verifies the restored pin and download against the backup manifest, checks the dispatch hold and proves the second private session can still download after the first signs out. An optional published browser release exercises its player endpoint and checks the entry file bytes. The command emits JSON evidence and removes the temporary copy on exit. [Recovery rehearsal](../README.md#rehearse-recovery-before-cutover) · [CLI regression](../test/studio-recovery.test.mjs)

### Move Studio state to Omarchy

On December 5, 2026, Windows and Ubuntu under WSL stopped Studio, moved its data directory and reopened the same project. The original accepted fixture package produced the same ZIP bytes through both the signed-in revision and the published release. Studio required a fresh private session and continued to reject altered files. A separate Linux check matched a saved Windows package receipt to the same bytes under its new path, even when the copy acquired a Unix executable bit. Managed Godot builds and Unity and Unreal test reports use the same directory resolution. The native Omarchy cutover and a phone connecting to that host remain open. [Migration instructions](../README.md#move-an-existing-studio-to-omarchy) · [Package regression](../test/portable-engine.test.mjs)

### Omarchy local text models

On December 5, 2026, contract tests on Windows and Ubuntu under WSL supplied the documented Omarchy model status, installation manifest and owner-only test key. An approved Producer mission ran through the local API and recorded its Omarchy model and fingerprint. The test also rejected non-loopback and paired model configurations, and a changed installation blocked the queued task before it sent a chat request. Native Linux llama.cpp b13004 with a small GGUF fixture then answered an authenticated, schema-constrained request through the same adapter. That run used fixture Omarchy metadata. The Omarchy 4.6 model manager, a production model, and thekitchen desktop and mobile workflow still need acceptance. [Omarchy model client contract](https://github.com/omacom/omarchy-local-ai/blob/v0.21.0/docs/engine.md#client-integration) · [llama.cpp b13004](https://github.com/ggml-org/llama.cpp/releases/tag/b13004)

### LM Studio text models

GameBrain can send specialist work to a loaded LM Studio text instance over loopback. It records the instance ID and a fingerprint of the reported model and configuration before using it. The connector rejects missing instances, changed configurations, and responses from a different model. Authenticated and structured requests passed contract tests. [LM Studio model list](https://lmstudio.ai/docs/developer/rest/list) · [Adapter verification](../test/lm-studio-model.test.mjs)

Windows used the installed Qwen3 4B Instruct 2507 Q4_K_M model to complete two approved NPC Writer questions through Studio. Both returned the distinct code from their own frozen guide version. The guide check used direct local inference. The same model later completed the [embedded OpenBot team rehearsal](#embedded-openbot-specialist-teams). Native Omarchy acceptance remains open. [Live guide verification](../test/specialist-conversations.test.mjs)

### Private Studio access

On 2026-12-05, the Studio CLI ran behind a temporary loopback TLS relay on Ubuntu under WSL. Two named sessions signed in independently and viewed the same private project revision. An anonymous client was redirected to sign-in. Revoking one session from **Signed-in devices** blocked its next request while the other session could still open the revision. Automated tests also check session expiry, wrong-origin submissions, forwarded host handling and loopback compatibility. Owner hardware, private network access and a shared preview served from the Omarchy host still need acceptance. [Omarchy host acceptance](https://github.com/TheCrypDough/GameBrain/issues/20)

In a separate Windows Chrome run, the normal Studio form imported the rendered three-second *No Light on Channel Five* fixture. A second, signed-in browser context at a 375-pixel viewport sought to 1.55 seconds, continued playback, and fit the page without horizontal scroll. Revoking that session returned HTTP 401 on its next media request. On Ubuntu under WSL, native Linux FFmpeg rendered the same fixture, and the authenticated Studio response matched the source file's SHA-256 and the requested byte range. The automated preview check verifies that Studio still serves the saved revision's original bytes after source replacement and restart. Acceptance and a release destination were both required before publishing, and the public page and export exposed only the selected release destination. [HTTP range behavior](https://www.rfc-editor.org/rfc/rfc9110.html#name-range-requests)

### Network build workers

On December 5, 2026, Windows Studio dispatched an approved build to a separate Ubuntu WSL process on thekitchen. The worker used native Linux Node 24.19.0 and its own checkout. Windows Studio retained a byte-checked copy, recorded worker provenance, and published the accepted download. This rehearsal used the WSL loopback bridge and a portable pipeline. Tests cover stale worker sources, receipt loss, a worker restart, an interrupted transfer and a corrupted file. Phone-width Chrome drafted the worker mission. Private HTTPS on separate physical machines, an Unreal or Unity SDK build across that network, and native Omarchy acceptance remain open. [Worker setup](../README.md#run-builds-on-another-machine) · [Network build test](../test/network-build.test.mjs)

#### Network browser exports

A mapped portable build worker can return a static browser export. Studio verifies the file manifest against the approved plan, checks each transferred file’s size and SHA-256, and stores the verified export for private browser review. A Production roundtable can run the saved browser playtest in Studio after the transfer. Creator acceptance and publication govern the exact snapshot in Discover.

Windows Studio and a native Ubuntu WSL worker rehearsed this with *Signal Room*. An interrupted transfer resumed for the same build, and a corrupted file failed before review. The roundtable’s two Chrome checks passed at phone width. A fresh session played the accepted local release, and its HTML matched the verified file hash. The loopback test also restarted a worker between transfer attempts. Roundtable replies used model fixtures. Separate physical hosts and native Omarchy remain open. [Network browser export verification](../test/network-build.test.mjs)

#### Mapped Godot Web exports

On December 6, 2026, phone-width Windows Chrome drafted a build from the named *Browser QA* preset on a mapped Ubuntu WSL worker. Godot 4.7.2 imported and ran the smoke script in a staged copy of *Weather Signal*. Studio matched the source and preset fingerprints, checked the transferred HTML, loader, WebAssembly and project pack, and saved a private revision. All 12 Chrome checks passed. The accepted release served the same verified files in local Discover, and a fresh visitor played through to “Signal restored.” The WSL run used isolated test data and caches after a smoke-test process stalled on host disk I/O. Separate physical hosts and native Omarchy remain open. [Mapped Godot Web verification](../test/network-godot-web.test.mjs)

In the mapped proposal rehearsal, the original three-pulse build failed a four-pulse browser check. A Source Review fixture proposed an exact replacement, and the creator drafted and approved it through the finding workflow. The original Godot worker staged and exported the replacement. Windows Chrome replayed the original profile and all 13 steps against the new private revision. Both source workspaces kept their original bytes. The authenticated worker reused the same build on an identical retry and rejected a different replacement under its delivery ID. The passing revision became the local Discover release after acceptance. [Mapped proposal retest](../test/network-godot-web.test.mjs)

The mapped browser repair loop ran two attempts under one approval against the same finding. A Source Review fixture proposed five pulses, then received the failed check and proposed four. Native Godot 4.7.2 in Ubuntu WSL built both staged candidates. Phone-width Windows Chrome kept the first failure and recorded all 13 passing steps on the second candidate. Both checkouts kept the original source, and the passing private revision appeared in local Discover after separate acceptance and publication. Live Source Review on this mapped workflow remains open. [Mapped repair loop verification](../test/network-godot-web.test.mjs)

#### Mapped Godot desktop exports

A `godot-desktop` worker freezes its native architecture, editor version, source, export preset and expected startup line. It imports a staged checkout, runs the Godot smoke script, exports a release player and checks the packaged startup. Studio verifies the transferred files, the build manifest and the executable architecture before private revision review. The revision can replay a startup check on its original worker, keeping the preset's headless XR option. After acceptance it can supply a Discover download and a SteamPipe preview. [Mapped desktop verification](../test/network-godot-desktop.test.mjs)

#### Mapped iOS Simulator builds

A mapped Mac worker can build a shared scheme from a checked-out Xcode project or workspace for `iphonesimulator`. Studio freezes the checkout, scheme, app, SDK and simulator target before approval. The worker builds without device signing, checks the app bundle identity and Mach-O simulator platform, and installs it on a fresh simulator. It verifies that the installed executable matches the built one and the exact app process stays alive after launch. The worker removes the simulator and transfers the app and startup evidence for private revision review and download. Discovery distribution uses a separately reviewed App Store Connect build. [Pocket Relay project](../fixtures/ios/pocket-relay) · [Simulator verification](../test/ios-simulator.test.mjs) · [Xcode command-line tools](https://developer.apple.com/documentation/xcode/xcode-command-line-tool-reference)

#### Mapped iOS device archives

Studio can send an approved Xcode project or workspace to a mapped Mac worker to archive one app for `iphoneos` in `Release`. The worker checks the arm64 device Mach-O, the archive's app bundle ID, version and build number, and the exact package files. Studio retains the unsigned `.xcarchive`, including its Xcode metadata, as a private revision download. Signing, provisioning and physical device testing are separate steps. [Mapped iOS verification](../test/ios-simulator.test.mjs) · [Apple distribution workflow](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases/)

#### Network test and build

A mapped portable worker can run a test-only mission or run Test then Build against one approved plan. Studio verifies the worker's test receipt against the selected version probe, assertions and source fingerprint before handing off to Build. A failed test blocks the handoff. A source change between Test and Build invalidates the package step. The checked package follows the existing revision acceptance and publication flow.

Windows Chrome at phone width drafted Test then build for a native Ubuntu WSL worker on thekitchen. The worker's Node test and package receipts matched the same approved source fingerprint. The reviewed package downloaded from local Discover after creator acceptance. A separate Test-only run recorded evidence without transferring a package. The loopback regression covers missing scope, a failed assertion, an altered test receipt, removal of the required Test task, and source edits between steps. Native Omarchy and separate physical hosts remain open. [Mapped pipeline verification](../test/network-build.test.mjs)

#### Multiplatform release candidates

One mission can test and package the same declared source on two or three mapped portable workers for distinct desktop platforms. Studio compares source content by relative path and bytes. Each worker also checks its own frozen commands, tools, and file permissions. Studio verifies every test receipt before it starts any package job. The completed packages keep the shared content fingerprint on their private revisions and can be published together.

Phone-width Windows Chrome drafted a candidate for native Windows and Ubuntu WSL workers on thekitchen. The two checkouts had different permission fingerprints and the same source content digest. Both real Node tests passed before either build was dispatched. After independent revision acceptance, both checked downloads appeared on one local Discover listing. The loopback tests also reject mismatched source and duplicate platform choices and stop both builds when the second test fails. Physical worker hosts and native Omarchy remain open. [Candidate mission and publication test](../test/network-matrix.test.mjs)

Mapped Godot desktop workers can test and build one candidate for Linux x64 and ARM64. Both checkouts carry the same source and preset file. The mission records each worker's preset and native architecture, passes both staged project smoke tests, and then builds both packages. An optional packaged startup check runs on each original worker. Independent revision acceptance allows both downloads on the same Discover listing with the target architecture in the release export and each ZIP receipt. [Godot release candidate verification](../test/network-godot-desktop.test.mjs)

An optional startup assertion applies the same log line to every packaged Windows or Linux target. Studio runs the shared-source tests first, then builds each package and sends its digest to the worker that produced it. Studio saves each returned outcome with the exact private revision. A failed assertion creates a Workbench finding and the other package can still be tested. Phone-width Windows Chrome drafted this workflow for native Windows and Ubuntu WSL players. The Windows player emitted a different line, the Linux player passed, and Studio kept both checked revisions private. [Packaged startup verification](../test/network-matrix.test.mjs)

From a startup finding, **Draft candidate rebuild and retest** uses the original mappings, platforms, architectures and log assertion. The creator updates the source in the mapped checkouts. Studio compares the revised shared source before creating the draft. Both workers rerun their source tests and build new packages. Previously failed targets retain the new reports on their original findings. A new failure on another target creates its own finding. In the native Windows and Ubuntu WSL rehearsal, Studio rejected a change present on only one worker. Phone-width Chrome drafted the full retest after both sources matched. Both packages passed the original assertion, and the creator-facing review flow published them together in local Discover. [Candidate repair and publication test](../test/network-matrix.test.mjs)

### Library asset versions

On 2026-12-05, Windows Chrome at a 390-pixel viewport imported, sought, played, and downloaded the rendered *No Light on Channel Five* footage from the Library. A game project and a film project pinned the original copy. Importing a smaller teaser as a second version preserved both original pins. Anonymous playback returned HTTP 401. The Windows and Ubuntu WSL tests also cover restart persistence, altered-byte rejection, private release metadata, and one-project unpinning. Live provider-generated assets and tool and skill catalogs remain open.

### Art Direction

Open a project’s **Art Direction** to inspect a pinned image and save approval or request changes. A change request can draft a Plan mission for a named Art & Assets specialist. The reviewed version, file digest and owner note stay with that mission. The local text task proposes changes and review criteria. Import and pin a new Library version for the next review. Unpinning an image keeps its decision history.

On December 6, 2026, Windows Chrome at 390 CSS pixels opened the exact pinned image and saved a change request. The Studio regression upgraded a schema 50 workspace, verified the image bytes, and confirmed that separate projects and versions have independent decisions. It rejected a stale review, a replaced file and approval of a superseded draft. An approved Concept Artist mission completed through the local runner with a fixture model response. [Art review test](../test/art-direction.test.mjs)

#### Specialist image review

The owner can ask a named Art & Assets specialist to inspect an exact pinned image before or after recording an art decision. The private mission records the image digest, Ollama model fingerprint and question. It passes the verified image bytes to the configured local model after authorization. The report is linked from that image. Owner decisions stay in the Art Direction history. [Ollama vision API](https://docs.ollama.com/capabilities/vision)

On December 6, 2026, Windows Chrome at 390 CSS pixels drafted a Concept Artist review. The loopback Ollama contract test verified the exact image payload, the saved Canvas brief, and rejection of an unapproved request, a mismatched format, a different project, a changed model, altered bytes, and an unpinned image. The contract runner used a fixture response. Live model assessment and native Omarchy acceptance remain open. [Specialist image review test](../test/art-vision.test.mjs)

#### Art replacements

When drafting the revision plan, the owner can select a completed specialist review that matches the exact original image. The draft keeps the report and its source separate from the owner's change request. Upload a replacement image from the request to create a new private Library version pinned to that project. The comparison displays the original and candidate, links back to the source decision, and leaves the candidate awaiting review.

On December 6, 2026, Windows Chrome at 390 CSS pixels uploaded a distinct PNG, decoded both images in the comparison, and approved the candidate. The regression checked schema 51 migration, preserved original bytes, exact candidate download, repeated and concurrent submissions, project isolation, size and format validation, stale requests, and history after restart and unpinning. A separate loopback regression verified that the completed image review reached the revision specialist and that an unfinished review could not be selected. Live vision output and native Omarchy acceptance remain open. [Replacement review test](../test/art-replacement.test.mjs) · [Specialist handoff test](../test/art-vision.test.mjs)

### Content Studio cuts

On 2026-12-05, the Windows and Ubuntu WSL tests used native FFmpeg to render an approved portrait cut from a pinned MP4 with audio and a silent WebM. Edits made after drafting left the approved order and timing intact. Tests decoded both rendered shots to check order, verified anonymous playback rejection and byte ranges, and confirmed that the same checked MP4 attached to the private revision without a second copy. Publication remained gated. This qualifies local clip assembly, trims and review. External creator distribution and native Omarchy desktop acceptance remain open. [FFmpeg concat demuxer](https://ffmpeg.org/ffmpeg-formats.html#concat)

### Storyboards and rough cuts

Content Studio saves a numbered storyboard version after each changed edit. Create one or more sequences for a project, record the framing and sound or transitions for each shot, and choose pinned stills and footage versions. The Storyboard Artist and Editor review the saved written direction and media labels in order. The Editor receives the artist’s completed handoff. Both assignments use the same version and the mission starts as a draft.

When every shot has footage, create an editable rough cut from the selected version. GameBrain preserves clip order, trim times and the link to the source storyboard. A finished render can prefill a scene for a playable film. The scene editor saves only when the creator submits it, and the existing revision review continues to gate publication.

Phone-width Chrome created a board, selected an exact still and verified it loaded. The regression reordered two shots, changed a later version, rejected stale edits and unpinned footage, and sent the historical board to the two specialist fixtures. Native FFmpeg then rendered the chosen excerpts, and the test decoded a frame from each scene to prove their order. The checked render entered private revision review and prefilled the playable-film editor without changing its saved draft. Native Omarchy and live specialist review from this storyboard flow remain open. [Content Studio verification](../test/content.test.mjs)

#### Render a storyboard shot in Blender

From a saved shot, select a pinned `.blend` file, camera and frame range. The Blender mission keeps the shot’s storyboard version, title and frame format. Once the creator reviews the private MP4, one action pins the exact Library bytes and saves a new storyboard version with the footage selected. If the shot or format has since changed, the creator can pin the render and choose how to use it on the updated board. A repeated attachment reuses both saved versions.

Windows Chrome at 390 CSS pixels drafted an original shot from its storyboard. Native Blender 4.4.3 rendered the selected camera’s four frames. Studio verified the MP4 and used those bytes as a source for a real FFmpeg rough cut. The Blender shot also entered private revision review. The tests cover a changed shot, a stale form, duplicate submissions, another project and a rolled-back pin. Native Omarchy verification remains open. [Blender shot verification](../test/blender-runner.test.mjs) · [Blender 4.4 command-line rendering](https://docs.blender.org/manual/en/4.4/advanced/command_line/render.html)

### Captioned film releases

On December 5, 2026, the Studio tests authored two timed caption cues and froze them in an approved cut mission. An edit made after drafting left the rendered track intact. Windows Chrome at 390 CSS pixels loaded the lead-in and second-scene captions and activated the correct cue after seeking. The private track required sign-in. The explicit hosted release required acceptance and a separate publish action. Its watch page served the verified MP4 and WebVTT, and release withdrawal removed both public endpoints. A mismatched video blocked publication. Public deployment, transcription, multiple tracks and native Omarchy desktop acceptance remain open. [Content Studio tests](../test/content.test.mjs) · [HTML timed text tracks](https://html.spec.whatwg.org/multipage/media.html#the-track-element)

### Music and sound effects

Content Studio mixes timed music and sound effect excerpts from pinned Library versions with the cut's original audio and narration. The render mission records source hashes, timing, levels and fades. Cue positions are measured from the start of the cut. The worker verifies that each excerpt fits its source file and mixes the saved instructions into the stereo MP4 within the picture duration.

The native FFmpeg check decoded moments from the finished film to verify the selected source trim, cue placement, overlap, level and fades. Changing the music level and removing a sound effect after drafting left the approved render intact. A cue that exceeded the actual source audio failed to render. Chrome at 390 CSS pixels edited a cue and played the published cut with captions. The source recordings in this proof are generated test tones. Live music generation and native Omarchy desktop acceptance remain open. [Content Studio checks](../test/content.test.mjs) · [FFmpeg audio mixing](https://ffmpeg.org/ffmpeg-filters.html#amix)

### Google Lyria music

Studio drafts a single request to Google Lyria 3.5. The mission presents the exact prompt and requires approval to send it and use paid API access in both execution modes. Studio verifies the returned stereo MP3 with FFmpeg, then offers a private audition and a Library pin with a link to the source mission. A cut can use an excerpt of the exact pinned version. Studio keeps the Gemini API key in a host-only file and does not automatically retry generation.

The connector test simulated the Google Interactions response with a real stereo MP3. Native FFmpeg verified the file and rendered the selected excerpt into a cut. A 390-pixel Chrome session auditioned the private track and pinned it to Library. The test checked explicit approval under Scoped YOLO, one request per approved mission, cross-project and anonymous access, duplicate pinning, and a failed provider response. A live Google request requires a configured, authorized paid Gemini project. [Google Lyria REST examples](https://aistudio.google.com/docs/music-generation) · [Connector test](../test/lyria.test.mjs)

### Blender shot rendering

On 2026-12-05, Windows Blender 4.4.3 used the exact pinned `.blend` snapshot to render frames 2–5 from the named Story Camera in a test scene. Native FFmpeg created a checked 1280 × 720 MP4. Studio pinned those same bytes in Library, added the clip to a cut, and attached the preview to a private revision. The source file remained unchanged, and a fixture with an external unpacked image was rejected. The Windows proof used a Cycles CPU preview. Native Blender execution on Omarchy and broader production rendering profiles remain open. [Blender command-line arguments](https://docs.blender.org/manual/en/4.2/advanced/command_line/arguments.html)

### Blender model exports

Windows Blender 4.4.3 and Linux Blender 5.3.0 under WSL exported the selected *Beacon Kit* collection from a reviewed `.blend` version. The checked GLB contained one 12-triangle mesh, a packed texture, a skin and an animation. The export excluded a different object from the same scene. Godot 4.7.2 imported the downloaded GLB bytes and identified the textured mesh, the skin and the `BeaconTurn` animation. In Windows Chrome at phone width, Studio pinned those exact bytes without making another copy and kept the source credit, rights and build mission. Tests reject anonymous downloads, cross-project requests, and modified output. Another Blender version pinned after drafting does not replace the approved source. Native Omarchy desktop and other engine importers remain open. [Model export tests](../test/blender-model.test.mjs) · [glTF 2.0 binary format](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#binary-gltf-layout)

### Tripo model generation

Studio can send one explicitly approved prompt to Tripo H3.5 Preview through the v3 API. The mission records the face-count target, task ID, and any credits the provider reports. Studio polls the saved task on the owner's behalf and checks that the GLB embeds its geometry and textures before offering private download or a Library pin. [Tripo task API](https://developers.tripo3d.ai/en/docs/task-query)

The connector test simulated a paid response, interrupted a polling lease, and reopened Studio. The worker checked the same task ID through a temporary API failure and made just one generation request. The exact pinned GLB was then built into *Weather Signal* by an approved Vite mission. A phone-width Chrome playtest loaded its embedded texture and restored the signal. A live Tripo job, native Omarchy desktop qualification and engine-specific asset checks beyond this browser proof remain open. [Tripo workflow test](../test/tripo.test.mjs)

### Higgsfield shots

An approved Seedance 2.5 generation records its API request ID and resumes polling after Studio restarts. An existing request import uses the same status check. Studio decodes and keeps the checked MP4 for private review. Owners can pin that exact file to Library as an input to a cut. [Higgsfield polling contract](https://docs.higgsfield.ai/docs/concepts/polling.md) · [Higgsfield workflow test](../test/higgsfield.test.mjs)

### Sorceress still art generation

The Concept Art Specialist can draft one Z-Image generation from Art Direction. Studio reads the provider's current catalog quote before drafting and checks it again before submitting the approved prompt. It persists the job ID for polling across restarts. Outputs remain private and can be pinned as an exact Library version for Art Direction approval. [Sorceress agent API](https://sorceress.games/agents.md) · [Sorceress image generation](https://sorceress.games/api-tools/image_generate)

On December 6, 2026, Chrome at 390 CSS pixels drafted a landscape image mission and displayed the fixture quote. The contract test blocked a price increase before submission, simulated a polling outage and restart, and verified one credential-free image download from the configured origin. The creator pinned and approved the resulting image and published it as the cover of a fixture release. Discover returned the same bytes. Live paid generation and native Omarchy acceptance remain open. [Sorceress workflow test](../test/sorceress.test.mjs)

The connector test used provider fixtures and real FFmpeg. It recovered from an interrupted polling lease and a temporary API failure with a single submission, imported a second request with status and media reads, and rejected an unexpected media origin. The imported file became a reviewed cut and a local watch release. A 390-pixel Chrome session played both the private shot and the released cut. Live provider credentials, the account's media origin and native Omarchy desktop acceptance remain open.

### Google Flow media import

The Studio form accepts MP4, JPEG and WAV downloads and pairs a Takeout metadata file with its matching filename. It stores the original bytes as private Library versions, pins the pair to the selected project and reuses the same versions on an exact retry. The connector accepts downloaded media and metadata. Flow scene and timeline import and live Flow generation remain open. [Google Takeout format](https://support.google.com/labs/answer/17571126)

A 390-pixel Chrome session submitted a fixture MP4 with matching metadata, opened the pinned Library version and played it. Native FFmpeg decoded all three fixture formats and rendered an approved cut from the imported video and sound. Tests verified exact private downloads across a Studio reopen, rejected malformed or mismatched inputs, and checked cleanup of rejected files. A real account export and native Omarchy desktop acceptance remain open. [Flow import test](../test/google-flow.test.mjs)

### Voice takes and narration

On December 5, 2026, native eSpeak NG 1.51 and FFmpeg on Ubuntu under WSL rendered an approved script into a checked private MP3. Windows and Linux tests sent an ElevenLabs-shaped request to a fixture and verified that Scoped YOLO still required separate approval before any request. The returned MP3 was decoded and checked before Studio offered playback. Both paths checked project isolation, byte-range access, and an idempotent Library pin of the same bytes. The tests cleared the timeline selection after drafting, then decoded the finished revision to confirm the approved take remained audible in the cut. Live ElevenLabs generation and native Omarchy desktop acceptance remain open. [eSpeak NG options](https://github.com/espeak-ng/espeak-ng/blob/master/src/espeak-ng.1.ronn) · [ElevenLabs speech API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert)

### Library script to narrated cut

On December 5, 2026, an authenticated Studio rehearsal on Ubuntu under WSL took a real local Qwen Screenwriter handoff through a pinned Markdown script, an approved eSpeak NG take, and a native FFmpeg cut. The studio verified the exact script text and source hash, retained the take as private MP3 audio, and exposed its voice mission from Library. The cut decoded with narration from that audio version and entered private revision review with publication pending acceptance. Automated tests reject cross-project and mixed source selections, preserve the reviewed script when a later version is pinned, and reject removed or modified versions before synthesis. Live ElevenLabs use and native Omarchy desktop acceptance remain open. [Voice workflow tests](../test/voice.test.mjs)

A saved cut can now draft one mission for the pinned Library script, selected voice, and saved timeline. FFmpeg verifies the exact MP3 produced by the preceding voice task and saves the finished cut as a private revision. If the recording exceeds the timeline, the mission keeps the take available for review and stops the render. Phone-width Windows Chrome drafted the sequence, and native eSpeak NG and FFmpeg on Ubuntu WSL ran it through revision review and publication in local Discover. The test changed the live trim and removed the live caption track after drafting, then verified the released bytes against the original narrated cut. The ElevenLabs test used provider fixtures and required explicit credit and script-transfer approval. [Narrated mission verification](../test/voice.test.mjs)

#### Canvas brief to narrated cut

One Content Studio mission can send a selected Canvas brief and saved cut duration to the Screenwriter, record the resulting script with eSpeak NG, and render the verified take with FFmpeg. The mission retains the brief, exact spoken lines, script hash, voice take and resulting private revision. The Screenwriter's lines remain available as a versioned Library handoff when the creator saves them. To use ElevenLabs, first save the script and draft a separate take or cut with the selected text and credit approval.

Phone-width Windows Chrome drafted the brief mission using a speech fixture. The Ubuntu WSL verification used a structured Screenwriter fixture and native eSpeak NG and FFmpeg. It confirmed that a newer brief did not replace the reviewed one, that the exact script reached the voice task, that an invalid response stopped before synthesis, and that the rendered preview required creator acceptance before publication. The Windows contract test confirmed that a Canvas brief cannot route an unreviewed script to ElevenLabs. [Brief-to-cut verification](../test/voice.test.mjs)

| Surface | Required evidence | Current evidence |
| --- | --- | --- |
| Unreal | Connect to an identified project and supported editor version. Make a scoped scene or gameplay change, run a test, produce a package and capture proof. | Studio has a version-checked Automation test worker, private JSON report evidence and [desktop build missions](#unreal-desktop-builds). Subprocess fixtures cover the test commands and Shipping packages. Live editor work, scoped edits, actual game packages and capture still need acceptance. |
| Unity | Identify the editor version, make a scoped editor change, enter Play Mode or run an automated test, and export a build. | Studio has a version-checked Test Framework worker, private NUnit report evidence and [desktop build missions](#unity-desktop-builds). Subprocess fixtures cover Edit Mode and x86-64 Windows and Linux package intake. Live tests, editor changes, export and packaged gameplay still need acceptance. |
| Godot | Identify the project, perform a scoped scene or project edit, run a bounded smoke test and produce an export. | Godot 4.7.2 verified tuning and scoped moves of 2D and 3D scene nodes and exported headless-verified x86-64 packages on Windows and Linux. Studio matched the binaries and resource packs to their build manifests. Interactive editor control, packaged graphical play and signed distribution remain pending. [Godot command line](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html) · [Scene placement](#godot-scene-placement) |
| Three.js | Inspect a workspace, make a playable change, automate browser play and produce the browser bundle. | Weather Signal built with Three.js 0.187.0 and Vite 8.4.1. Studio imported the production bundle, played it during private review and served the approved snapshot from Discover on loopback. A deployed catalog and native mobile distribution remain pending. [Three.js installation](https://threejs.org/manual/en/installation.html) |
| Other engines and editors | Register an existing project and take it through a portable mission, artifact review, feedback and release destination. Qualify live connections as they are added. | A project can declare native Test and Build commands and attach the results to revision review. The LÖVE 11.5 proof used the portable worker on Windows and Linux, booted the reviewed .love file, and hosted the exact package in the local Discover catalog. Other engines and release targets still need individual acceptance. [Portable pipeline evidence](#portable-engine-pipelines) |
| OpenBot | Opt dedicated agents into Local scripts, send a scoped mission from GameBrain, surface pending questions, track status and collect verifiable evidence. Repeat a multi-specialist handoff. | The OpenBot v0.84.0 Local scripts listener accepted an approved three-specialist mission from Studio using fixture agents. GameBrain passed both handoff reports, surfaced a pending request, and linked the completed mission to a revision. Local regression tests cover recovery, pause, scoped YOLO and workspace overlap. Model-backed work, installed-host behavior and commercial terms remain to be qualified. [OpenBot automation v0.84.0](https://github.com/nightly-labs/openbot/blob/v0.84.0/docs/automation.md) |
| Film and other content | Trace a brief into a reviewable cut or deliverable, record feedback, revise it, verify render, audio, captions or delivery specs as applicable, and produce release and campaign materials. | Content Studio renders a reviewed sequence of pinned clips and tracks its captions through private review and an opt-in Discover watch page. The release export includes MP4 and WebVTT delivery links. Provider-generated footage, transcription and external publishing integrations remain pending. [Captioned film releases](#captioned-film-releases) |

## Release destinations

- **Browser player.** Validate the export and run it on a separate player origin. Pin feedback, reports and analytics to the public build. Prove update and withdrawal behavior.
- **Steam.** Studio prepares SteamPipe preview kits from accepted Windows and Linux Godot, Unity and Unreal builds and from portable Windows, Linux and macOS builds with verified launchers. It can compare a desktop installation with the reviewed files and record the locally observed app, branch, build and depot. A live SteamCMD session, an install from a real test branch and Steamworks release remain open. [SteamPipe kit evidence](#steampipe-preview-kits) · [Install checks](#steam-install-checks)
- **iOS.** A mapped Mac worker can test startup on iOS Simulator and prepare an unsigned device archive for private handoff. Studio can match an exported signed IPA to the SHA-256 of a processed App Store Connect upload and check its exact public TestFlight or App Store destination. Live Apple distribution, device signing and on-device verification remain open. [Simulator builds](#mapped-ios-simulator-builds) · [Device archive](#mapped-ios-device-archives) · [iOS release evidence](#ios-release-evidence)
- **Android.** A Godot mission can build a signed debug APK and verify emulator startup. Creators can review and publish a standalone signed release APK from any engine as an exact Discover download. Studio verifies signed Android App Bundles for private review and can confirm a matching Google Play production release before adding its storefront. Physical-device qualification, engine-specific release exports and an authorized Google Play test remain open. [Direct APK evidence](#direct-android-apk-downloads) · [Android upload bundle evidence](#signed-android-upload-bundles) · [Google Play production evidence](#google-play-production-evidence)
- **Other stores, consoles and direct distribution.** Accept creator-owned official destinations and record release metadata. Add packaging or publishing connectors by platform and qualify each with the appropriate access. Track what is playable, requires installation, or links to another service.
- **Film and content.** Support watch or screening destinations plus representative delivery packages. Track variants, cuts, captions, credits, rights, accessibility information and promotion assets by accepted revision.

## Release acceptance

Demonstrate an approved or scoped automatic mission, at least two specialist handoffs, review of the exact revision, a meaningful improvement after feedback, an explicit release decision and a marketing asset tied to that release. The public flow must show the game or content, the creator, the correct destination, and a version-aware way to respond. Capability claims require evidence from real tools or destinations.

### SteamPipe preview kits

On December 5, 2026, Studio reviewed genuine Windows and Linux x86-64 Godot 4.7.2 exports of Weather Signal. A signed-in Chrome session at 375 pixels downloaded one ZIP with both depots. The extracted game files matched all four recorded SHA-256 hashes. The Windows package booted on Windows and the Linux package booted under Linux in WSL with the archived launcher permissions. The Studio tests reject pending or unrelated revisions, invalid depot IDs and changes to reviewed files. SteamCMD preview validation with a Steamworks app and installation from a Steam test branch remain open. [SteamPipe preview builds](https://partner.steamgames.com/doc/sdk/uploading)

The same form also exports a Unity mission build and a generic portable build that declares its native launcher. Studio checks the archived files against the accepted revision and includes the depot-relative launcher path in the kit's manifest. A 390-pixel Chrome session downloaded the accepted Windows Unity fixture. An approved generic mission used the native GNU assembler and linker on Ubuntu under WSL to build a Linux launcher, which ran with the permissions extracted from the SteamPipe kit. The staged library check matched those same bytes against the accepted revision using a fixture Steam manifest. [Unity fixture](../test/unity-desktop.test.mjs) · [Portable preview and install test](../test/portable-engine.test.mjs)

The form also exports an accepted macOS portable revision. A Mac build worker records an app-bundle launch option when its property list names the checked executable. The preview kit preserves the reviewed framework links and executable modes. The fixture verifies the extracted bundle’s signature and runs it from a staged Steam library. Studio rejects an installed symlink with a changed target and a launcher whose execute permissions were removed. A live SteamCMD preview and a published Steam test-branch install still need an authorized app. [Mac depot and install tests](../test/macos-startup.test.mjs) · [Steamworks launch options](https://partner.steamgames.com/doc/sdk/uploading)

#### Steam Frame Android preview

Studio can put an accepted signed APK and the OBBs attached at revision review into an Android SteamPipe depot. Its preview includes `game.apk`, `obb/` entries when present, app and depot VDFs, and hashes for the exact accepted files. Studio can check the same files against an observed Steam install manifest. The fixture uses a signed Android SDK build and a staged library. OpenXR startup, controllers, and Steam delivery need headset and Steamworks verification. [Signed APK and Steam depot test](../test/android-apk.test.mjs) · [Valve’s depot layout](https://partner.steamgames.com/doc/steamhardware/steamframe/apk_upload?language=english)

#### Steam Frame Linux ARM64 preview

SteamPipe can include separate Linux and Linux ARM64 depots in one kit. Studio verifies the ARM64 executable against the reviewed revision and keeps its depot under `content/linux-arm64`. Frame Relay has an OpenXR rig and ARM64 preset. Its headless check loads the packaged scene, and the native test verifies the accepted files in the SteamPipe ZIP, starts the extracted player, and verifies the published Discover package manifest. SteamCMD delivery and headset input, tracking and performance require separate verification. [Native Godot test](../test/godot-steam-frame.test.mjs) · [Valve’s Godot guide](https://partner.steamgames.com/doc/steamhardware/steamframe/engines/godot)

### Steam install checks

Studio compares a local Steam install manifest and the installed copies of reviewed files with an accepted desktop revision. It records the app, branch, build, depot and exact manifest ID with the checked file count. A 390-pixel Chrome session recorded a check against files extracted from a SteamPipe kit. Tests reject a different branch or build, an unfinished update, altered files and paths outside the configured library. [SteamPipe and install tests](../test/marketing.test.mjs)

Native LÖVE 11.5 and Python under Ubuntu WSL produced the reviewed *Signal Garden* package. Studio matched the packaged file in a staged Steam library with a fixture manifest. LÖVE ran the scripted relay check from that copy and passed. A live Steamworks download, Steam client playtest and native Omarchy verification remain open. [Portable build tests](../test/portable-engine.test.mjs) · [LÖVE 11.5 release](https://github.com/love2d/love/releases/tag/11.5)

### Portable engine pipelines

On December 5, 2026, an approved Test then Build mission used the official LÖVE 11.5 runtime and Python on Windows and Ubuntu under WSL. The *Signal Garden* project tested correct and incorrect input and the reset path, then made a portable .love package. The test independently launched the package extracted from the private ZIP. After review and publish, the public download matched the private ZIP byte for byte, and withdrawal revoked access. The regression rejects stale source files, a cross-project build, and a changed package. Chrome at 375 pixels submitted the native pipeline draft. Native Omarchy, storefront-specific signing, and editor manipulation through this portable runner remain open. [LÖVE game packaging](https://love2d.org/wiki/Game_Distribution) · [Pipeline regression](../test/portable-engine.test.mjs)

#### Portable browser exports

A host profile can declare `webExport` when its approved Build command produces a self-contained browser build. Studio uses the existing browser file checks and saves the export with the engine version, declared source hash and command receipts. A Production roundtable can follow the build with the creator’s exact browser playtest. Failed checks save a private revision and a Workbench finding. The staged source repair loop uses the Vite and Godot Web recipes.

The portable rehearsal used the registered Node executable and a small custom browser export, *Beacon Signals*. It rejected missing HTML and changed source, completed the standalone browser build and kept only the browser snapshot. Windows Chrome submitted the roundtable at 390 CSS pixels. The installed Qwen3 4B Instruct 2507 model in LM Studio completed all 16 lead roles. Its recommendation ran one approved build and passed the four saved checks. Altered export bytes blocked publication. The accepted export matched the original bytes and restored the beacon in local Discover. Ubuntu WSL verified the standalone browser build. Native Omarchy remains open. [Portable and browser roundtable tests](../test/roundtable-web.test.mjs)

#### Checked portable pipelines

The portable pipeline can include its source tests, Build, and one package check in a single reviewed mission. Browser exports run the creator’s steps and browser profile against the exact saved export. Windows and Linux desktop packages run their declared launcher against an expected startup line. A failed source test stops packaging. A completed package check keeps the exact build and private report together. Failed package checks create a Workbench finding that preserves the original evidence. Creator acceptance and publication remain separate steps. [Browser pipeline regression](../test/roundtable-web.test.mjs) · [Desktop pipeline regression](../test/desktop-startup.test.mjs)

#### macOS app packages

A Mac Studio host or mapped worker can check a portable package’s declared Mach-O executable. Studio records Intel, Apple silicon, or universal architecture and verifies the same launcher in a temporary copy before running the expected log assertion. It records the exact target of each relative symbolic link that resolves inside the macOS package, stores those targets as regular files for transfer and backup, and reconstructs the links for launch and ZIP extraction. The fixture builds and signs a universal app and versioned framework with ad hoc signatures, checks that the framework loads, and verifies the signature and launch after extracting the published ZIP. The recovery test verifies the restored package receipt. Developer ID notarization and App Store distribution need separate qualification. [Mac package tests](../test/macos-startup.test.mjs) · [Mapped desktop tests](../test/network-startup.test.mjs)

#### Runtime-dependent desktop packages

The portable profile can bind a package member to a registered desktop runtime and an argument list. The startup task records the runtime executable’s SHA-256, verifies the original package and the temporary copy, and records the exit code and expected log line. Local Studio and mapped build workers use the same package check. A downloadable runtime-dependent package still requires the runtime on the player’s machine. The SteamPipe kit requires a native launcher in the package. [LÖVE and Python regression](../test/portable-engine.test.mjs) · [Mapped runtime regression](../test/network-startup.test.mjs)

#### Workbench rebuild and retest

Portable browser findings can draft a new Build and Test mission for the original local or mapped worker. The draft captures current source and commands. The replay uses the original steps and browser profile, records the exact new export, and links the private result to the original failure. Studio checks the workspace mapping before contacting the worker. If the source changes after review, the build fails before the replay starts.

Windows Chrome exercised the local path through the Workbench at 390 CSS pixels and passed all four repeated checks. The mapped-worker test used a distinct workspace and an authenticated loopback worker. A repeated draft submission reused the same mission, a stale approved draft failed before Test, and the refreshed draft passed both original checks. The original failure remained visible. After creator acceptance and publication, Discover played the corrected export. [Local browser test](../test/roundtable-web.test.mjs) · [Mapped worker test](../test/network-build.test.mjs)

### Playable films

On December 5, 2026, approved FFmpeg missions rendered the three captioned scenes of *The Last Relay* on Windows and Ubuntu under WSL. Chrome at phone width saved the branching draft and played a private revision. After acceptance and publication, a fresh visitor chose both paths and saw the corresponding endings and captions. The extracted ZIP matched the stored file hashes, and the public share record and Marketing kit pointed to the exact playable release. A damaged source render failed a fresh build while the published version kept its checked bytes. Withdrawing the release revoked public access to its clips. Native Omarchy, production hosting and physical-phone acceptance remain open. [Playable film verification](../test/playable-film.test.mjs)

#### Private draft rehearsals

On December 6, 2026, phone-width Windows Chrome opened a rehearsal of the saved draft of *The Last Relay* in a separate tab and kept an unsaved title edit open. Both paths played their assigned renders and captions through their endings. The rehearsal used the same player as the exported film and left the revision list and browser build storage untouched. HTTP tests on Windows and Ubuntu WSL covered incomplete and stale drafts, signed-out access, cross-project media isolation and a changed source clip. [Draft rehearsal verification](../test/playable-film.test.mjs)

#### Playable film browser checks

Browser QA can draft a mission against the saved browser build for a playable film revision. It checks that every scene starts playing and loads its assigned captions, then seeks near the end to exercise each choice and the restart control on each ending. The report names the scenes and choices covered, records the first unfinished check and keeps a private final frame. A failed report can become a Workbench finding and link to a later playable film retest. Full screenings and release acceptance remain creator actions.

In Windows Chrome at phone width, *The Last Relay* passed all seven checks across three scenes, two authored choices and both restart controls. An intentionally misrouted choice failed against a separately saved revision. Studio recorded the finding and linked it to a passing retest on the corrected revision. The route checks also covered project isolation, required mission approval and prevention of film checks on an ordinary browser build. [Playable film QA rehearsal](../test/playable-film.test.mjs)

On December 6, 2026, the same phone-width rehearsal opened the film editor from the finding and saved a new private revision with the two destinations swapped. The revision passed its own screening and failed the finding's replay because the original choice reached a different ending. A legacy report containing only the written check produced the same failure. Restoring the destinations in the editor returned to the finding with the corrected revision selected. Its approved retest passed all seven checks and kept the original check in the report. [Finding-to-retest verification](../test/playable-film.test.mjs)

### Local Studio and discovery check

On 2026-12-05, the browser displayed the original playable *Weather Signal* and the three-second *No Light on Channel Five* film in the same catalog. A test visitor's note on the opening tuning step was saved against game revision 0.1. The separately built 0.2 added a channel-lock announcement and wrong-channel guidance. Browser QA checked both messages and restored the signal with three pulses. Recording acceptance and clicking Publish promoted 0.2, while the 0.1 release link still opened the original build and its feedback stayed on 0.1. HTTP tests verify anonymous feedback, private review and notes, export, release withdrawal and revocation after republishing, and persistence across database reopen. This was a local operator workflow. Live specialist handoffs, promotional media production, external posting and authorization through public creator accounts remain pending.

### Campaign brief and release share kit

On 2026-12-05, the Studio test saved a campaign brief, authorized a marketing mission, and carried a fixture specialist's completed report into editable release copy. Approval rejected an older draft version. Publishing exposed a private export for approved copy on the exact released revision. After restarting Studio and publishing a newer revision, the earlier release kept its own kit until the creator retired the copy. A Windows Chrome check at a 390-pixel viewport created a campaign and copy through the Studio forms, downloaded the text kit after publishing revision 0.2, verified the matching JSON, and removed the copy from the kit. External channel posting still needs qualification.

#### Revision-specific launch team

A creator can convene the Launch team from a saved revision. The mission freezes the campaign brief version and selected revision evidence. The Marketing & Audience Lead briefs the Social Media Specialist, Store Copywriter, Creator Relations Specialist and Community Lead. Each writer uses the same lead direction. Studio saves their completed work as four private drafts linked to that revision and the originating tasks.

Phone-width Windows Chrome picked a revision from the revision queue. The rehearsal verified that the team used the original brief after an edit, that a duplicated submission reopened the original mission, and that a malformed draft stopped later tasks. Separate creator approval and publication exposed only the approved channel in the local share kit. Unauthorized, foreign and stale requests were rejected. [Launch team verification](../test/marketing.test.mjs)

On December 5, 2026, the installed Qwen3 4B Instruct 2507 Q4_K_M model in Windows LM Studio completed all five roles for *Quiet Beacon*. The four drafts were scoped to the same revision and took their direction from the saved lead handoff. Studio exported only the approved social draft from the published revision. The native Omarchy model host and posting to external channels remain open. [Live-model launch rehearsal](../test/marketing.test.mjs)

#### Launch plan and channel handoffs

An approved copy draft can anchor a planned placement before its revision is published. The creator names the destination and target date. After publication, preparing the handoff binds the placement to the chosen publication of that same revision and creates its campaign link. Downloads include the selected copy and attributed URL. The creator can reschedule or cancel an open placement, and record a posting URL or delivery reference after sharing. The link's visits and destination clicks appear in Audience activity. Posting itself is a creator action.

Windows Chrome at 390 CSS pixels planned a placement and prepared it against the earlier publication after a newer revision became public. A fresh visitor opened the tracked release page and followed its destination. Studio recorded the click on the original release and preserved the creator's delivery reference across restart. The regression also covers rescheduling, duplicate submissions, cross-project requests, and access after copy retirement, placement cancellation, or withdrawal. External provider posting and native Omarchy acceptance remain open. [Launch placement test](../test/marketing.test.mjs)

#### Prelaunch announcements and project follows

An owner can publish a pitch and an optional pinned trailer before a playable build or film is ready. Studio saves the draft separately and checks the exact Library video before publication. Discover and creator profiles show the approved announcement under Coming soon. When the first release goes live, the announcement link leads visitors to that release, and project followers see the current release in their Following feed.

Windows Chrome at 390 CSS pixels published a screenable trailer generated by native FFmpeg, played it as a visitor, and followed the film through Community. After publication, the same account opened the exact screening release from Following. The regression checks changed draft and trailer rejection, private project details, follower isolation, restart persistence, moderation of the release, and revocation of the announcement or its trailer. Following is an in-app feed. Native Omarchy and public deployment remain open. [Announcement workflow test](../test/project-announcements.test.mjs)

#### Announcement campaigns

A named campaign link can be created while the prelaunch announcement is public. The announcement preserves the tag through Community sign-in and the first follow. Audience activity counts the first tagged visit per browser, project and UTC day. It counts each account’s first follow once, even if the account later unfollows or switches campaign links. Pre-existing active followers enter the migration as organic. The first release closes prelaunch measurement and keeps the campaign totals available in Studio.

The phone-width regression creates a campaign from Studio, opens it as a visitor, reloads, signs in and follows. It checks another campaign, cross-project and cross-origin requests, restart and the first release. Marketing verifies that the same attributed link can be included in an approved prelaunch press kit. [Announcement checks](../test/project-announcements.test.mjs) · [Press kit checks](../test/marketing.test.mjs)

#### Announcement campaign reviews

Audience activity drafts a private review from one announcement campaign and an optional comparison and question. GameBrain saves the current visit and first-follow counts on the mission. Once authorized, the Campaign Analyst reads the counts and sends a handoff to the Marketing & Audience Lead. The lead proposes two outreach experiments, recommends one, and names a measure and decision point. The evidence describes browser-days and account follows. The specialists keep those measures distinct. The review can also use the retained counts after the first release.

Phone-width Chrome selected two campaigns, entered a question, and opened the saved evidence. A local model fixture verified the analyst-to-lead handoff after live counts changed, plus stale scope rejection, duplicate submission, and Scoped YOLO readiness for a closed campaign. Both reports reached the project conversation. [Marketing tests](../test/marketing.test.mjs)

### Versioned press kits

On December 5, 2026, Windows Chrome at 390 CSS pixels approved a native FFmpeg still and downloaded the *Blue Signal* ZIP with approved launch copy from the local Qwen model running in Ubuntu under WSL. The system archive tool verified the stored image bytes, and the manifest's video and caption links opened the exact published revision on loopback. Regression checks cover unapproved drafts, removed pins, another project's assets, newer revisions, altered files and withdrawal. ZIP downloads require a signed-in Studio session. Native Omarchy and external distribution remain open. [Marketing tests](../test/marketing.test.mjs)

#### Prelaunch press kits

Studio can export approved copy, pinned press assets and cover art for one unreleased revision before publication. The ZIP records its prelaunch stage, asset credits, rights and hashes. The public call to action comes from a live prelaunch announcement when available. Once the revision publishes, Share kits provides the release-specific export.

Windows Chrome at 390 CSS pixels followed the private listing preview to Marketing and downloaded the exact approved cover bytes. The HTTP checks verified copy and media approval, changed-file rejection, announcement publication and withdrawal, private access and transition to the published kit. [Marketing tests](../test/marketing.test.mjs) · [Cover and browser checks](../test/release-cover.test.mjs)

### Release audience activity

On December 5, 2026, Windows Chrome at 390 CSS pixels opened a named campaign link, reloaded it, and followed the release action to its destination. The private report counted one visit and one click for that browser and release on that UTC day. The regression suite also verified earlier-release attribution after a new revision, retained aggregates across Studio restart, ignored a foreign campaign ID, blocked new activity after withdrawal, and sorted the current catalog by recent destination clicks. GameBrain stores daily totals and per-release daily deduplication hashes. It prunes older hashes when it records new activity. Completion telemetry, external sales and provider attribution remain open. [Audience activity tests](../test/audience.test.mjs)

**Clicks by destination** shows browser play, browser ZIP, desktop packages and storefront choices for a release or campaign. The per-release count still counts each browser once per UTC day. The separate destination totals count each browser once per destination, and the migration preserves older totals without inventing destination history. **Draft campaign analysis** freezes the selected evidence in a private mission. An available, scoped Campaign Analyst can propose a measurable follow-up after authorization. The evidence describes clicks, with installations and purchases measured separately.

Windows Chrome at phone width clicked a Windows package twice and a Steam link once from one campaign. Studio recorded one release open and one click for each destination. The test rejected a held or unrelated destination, a foreign campaign for an analysis draft, and repeated attribution to another campaign. An approved Campaign Analyst fixture consumed the saved snapshot. [Destination attribution and analysis checks](../test/release-downloads.test.mjs)

#### Campaign share kits

Studio can export approved release copy and press assets with the attributed release-page link from a named campaign. Text, JSON and ZIP keep the same reviewed playback and caption URLs. The export checks that the campaign belongs to that release and keeps previous releases’ campaign links out of the selection. A fresh Windows Chrome visitor opened the exported link, selected Watch and produced one attributed visit and one destination click on the screening release. [Captioned film and campaign verification](../test/content.test.mjs)

### Community accounts and upvotes

On December 5, 2026, Windows Chrome at 390 CSS pixels signed in to Community from a release page and added and removed an upvote. The HTTP and database checks exercise separate Studio and Community credentials, salted password hashes, origin-bound sessions, sign-out after restart, duplicate voting, withdrawal, and ranking current listings. An upvote belongs to an account and project, so it carries across revisions. Email verification, account recovery and public deployment remain open. [Community tests](../test/community.test.mjs) · [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

### Revision ratings

Players can rate a public game, film or other release from one to five stars using their Community account. Each account may update or remove its own rating. A rating belongs to the saved revision, so publication links for the same revision share an average and a count. Updated builds and separate platform revisions have their own ratings. Discover and Studio show the aggregate without voter identities. Held and withdrawn releases cannot receive ratings while their public links are unavailable.

Windows Chrome at 390 CSS pixels played a browser fixture, submitted a rating and returned to the same campaign link. The HTTP regression exercised the upgrade from schema 49, two accounts, rating changes and removal, duplicate submissions, publication aliases, a separate platform release, new revisions, moderation, and restart. [Rating verification](../test/release-ratings.test.mjs)

### Creator profiles and following

Windows Chrome at 390 CSS pixels opened a shareable creator profile from a published game, signed in to Community, followed the creator and opened their mixed game and film feed. Studio manages the bio and links. Schema 39 gives each existing exact creator credit a persistent profile ID. The regression verified account isolation, persistence across restart, only current public releases in Following, and removal of a follow after all of that creator’s releases became unavailable. Public deployment and independent creator account ownership remain open. [Creator profile tests](../test/creator-profiles.test.mjs)

### Release details and Discover filters

Owners can save optional release details for a specific game, film or other revision. Genre and platform filters combine with format, search, and sort on Discover, profiles, and Following. The release page and hosted player show the saved instructions and disclosures, and the JSON export includes the same details. Schema 40 preserves existing listings with no details. Published details stay with their revision.

Windows Chrome at 390 CSS pixels saved viewing instructions for a film draft, filtered Discover to a tagged browser game, read its controls, then tapped Pulse and found the signal inside the hosted build. The HTTP regression checked that private drafts stayed out of search, changes to published details were blocked, the earlier release retained its exact exported details, and a withdrawn release disappeared. Platform tags are creator-reported. Live Discover and physical-device acceptance remain open. [Release details tests](../test/release-details.test.mjs)

### Related Discover releases

A public release page shows other current releases from its creator and related releases from other creators. Related releases share its format and are ranked by matching genre, overlapping platforms or live destinations, then recency. Older release pages use the genre and destinations of the revision the visitor opened. Recommendations link to current public listings. A held or withdrawn listing leaves the recommendations, and a held secondary destination stops contributing to platform matches. Phone-width Chrome opened a related browser game. [Release recommendation tests](../test/release-recommendations.test.mjs)

### Private Discover listing preview

Studio can show a private listing preview for a saved revision before publication. It displays the player-facing details and the proposed browser, screening, download or storefront actions. Creators can preview a selection of additional destinations from the revision card. Hosted actions open the exact private build, video or package. Publishing from the preview carries the reviewed selection forward and rejects a changed listing or changed selection. Normal acceptance, moderation, artifact integrity and storefront checks still apply. Phone-width Chrome previewed and published a browser build with Windows, Linux and Steam destinations. The hosted film regression previewed the private screening and rejected an altered video before publishing. [Multi-platform release test](../test/release-downloads.test.mjs) · [Hosted film test](../test/content.test.mjs)

### Private release drafts

Studio saves one private release draft per main revision and keeps its selected additional destinations. A draft can be saved before acceptance and reopened from the revision or **Needs attention**. Changes to the preview require a fresh save before publication from the draft. Publication checks the selected packages and storefronts and clears the draft in the same transaction as the release. The published listing stays available while a draft is saved or discarded.

Windows Chrome at 390 CSS pixels resumed a draft from a second Studio session, saved the refreshed preview, and published its browser build, Windows and Linux packages, and Steam link. The test also covered stale edits, stale discard requests, changed package bytes and draft privacy. An authenticated backup rehearsal restored a pending draft and the previous public release together. [Release workflow](../test/release-downloads.test.mjs) · [Backup regression](../test/studio-recovery.test.mjs)

### Discover cover art

The private listing preview can select an approved, pinned Library image up to 4 MiB and save a description for assistive technology. Studio verifies the artwork before publication and locks the exact cover to that revision. The public page, catalog, share metadata, release JSON and private press kit use that version. [Open Graph image metadata](https://ogp.me/#structured)

On December 6, 2026, Windows Chrome at 390 CSS pixels selected and decoded a cover in the private preview. The regression checked stale previews, changed bytes, revoked approval, cross-project selections, exact press kit bytes, a later cover, listing restoration, moderation holds and withdrawal. A previously released cover remained available after its Library pin was removed. Public social crawler behavior and native Omarchy acceptance remain open. [Cover art test](../test/release-cover.test.mjs)

### Discover rankings

Discover orders Trending by the increase in recorded opens on the exact current release. It compares two seven-day UTC windows, including today in the recent window, and shows only positive increases. The existing Most opened this week order uses recent totals. The Creator leaderboard adds project upvotes across a creator's current public listings, gives equal totals the same rank, and links to the public profile. Held and withdrawn listings leave both rankings. New revisions start with their own open history and retain project upvotes.

The ranking checks cover a high-volume flat release, day boundaries, search and format filters, duplicate and removed votes, ties, release updates, moderation and withdrawal. Phone-width Chrome opened a filtered Trending catalog and navigated through the leaderboard to a public creator profile. The checks used local Studio and Community accounts. [Audience checks](../test/audience.test.mjs) · [Creator checks](../test/creator-profiles.test.mjs)

### Release moderation

Chrome at 390 CSS pixels signed in to Community, filed a private report from a campaign link, and showed the reporting receipt. An independent Studio session held and restored the same revision and saved a reason with each decision. HTTP checks on Windows and Ubuntu under WSL verified that both publication IDs for a held revision lost public play, files, campaign access and export. Studio could still preview the build and publish another accepted revision. A restored older revision remained available by direct link, and a restored withdrawn revision stayed withdrawn. A native FFmpeg test also verified that a hold blocked a hosted cut's MP4 and WebVTT while its private preview stayed available. External platforms control their own copies and listings. Public deployment and multiple moderator roles remain open. [Moderation tests](../test/moderation.test.mjs) · [Hosted film tests](../test/content.test.mjs)

### Community Spotlight

Windows Chrome at 390 CSS pixels entered the fixture game with creator consent, voted and removed a vote from a separate Community session, then certified the result through Studio. Windows and Ubuntu WSL exercised scheduled opening and closing, the private tally, separate project upvotes, later releases, ineligible republication, a round closed without a winner, moderation holds, and post-award withdrawal. Discover and the winners archive promoted the exact certified revision and suppressed it when public access or featuring consent was withdrawn. The current voter identity is a local Community account. Public identity verification, live community use and native Omarchy desktop acceptance remain open. [Spotlight tests](../test/spotlight.test.mjs) · [Marker walkthrough](reference-study.md#marker-public-portal)

On 2026-12-05, the freshly built *Weather Signal* 0.2 bundle also passed a touch-input check in Playwright's mobile Chromium emulation at a 360 CSS-pixel viewport. An anonymous visitor opened the public release from Discover and launched the build on a separate local origin. The catalog, release page and game fit the viewport. The game initialized its 3D canvas, registered touch input, rejected a pulse on the wrong channel, restored the signal after tuning and three more pulses, and reset. The release page accepted feedback after play. The channel selector was driven programmatically. Physical-device browsers, native mobile builds and store destinations still need their own checks. [Playwright device emulation](https://playwright.dev/docs/emulation)

### GameBrain-hosted browser play

On 2026-12-05, Windows Chrome played a fresh production build of *Weather Signal* 0.2 from a private Studio preview, then from Discover after the revision was accepted and published. In a separate anonymous context at 390 CSS pixels, touch input triggered the wrong-channel response and restored the signal after tuning and three pulses. Reset and release feedback worked. The frame had an opaque origin, and its game code could access neither the parent document nor its cookies. Automated checks on Windows and Ubuntu under WSL cover saved-file integrity, session revocation, old revision assets and withdrawal. The tested profile is a self-contained static export with relative asset links. Physical clients, additional browser engine exports and a public deployment still need acceptance. [HTML iframe sandbox](https://html.spec.whatwg.org/multipage/iframe-embed-object.html#attr-iframe-sandbox) · [Vite public base path](https://vite.dev/guide/build.html#public-base-path)

### Dedicated public player origin

GameBrain can use a separate HTTPS hostname for public browser game and playable film assets. The catalog's play page frames that origin. The asset host serves only published files and limits framing to configured Studio addresses. Release links and public package downloads stay on the catalog. Private work and live dialogue stay in Studio.

A 390-pixel Chrome rehearsal signed in over HTTPS and then played a published build through a second hostname on a local TLS relay. The player loaded a relative JavaScript module and responded to touch input. The relay saw no Studio cookies on the player hostname. HTTP checks cover refusal of private routes, exact version retention across updates, moderation holds, withdrawal and incompatible origin configuration. The certificates, domains and release data belonged to the rehearsal. A deployed catalog and native Omarchy acceptance remain open. [Public player regression](../test/public-player.test.mjs) · [Frame ancestor policy](https://www.w3.org/TR/CSP3/#directive-frame-ancestors)

### Browser export uploads

A signed-in creator can upload an HTML file or ZIP directly from the project's Revisions panel. Studio checks the ZIP structure and per-file checksums, then saves the same private snapshot used by hosted browser builds. The review queue and explicit publication use that saved snapshot.

On December 5, 2026, phone-width Chrome uploaded a ZIP containing an original mini-game and a separate JavaScript module in an export folder. The creator opened the private revision and pressed Pulse to reach **Signal found**. A separate HTML upload also saved a revision. Automated checks blocked anonymous and wrong-origin uploads, an unreadable ZIP, duplicate paths, a missing entry point, and a repeated revision label. Rejected imports left no saved files. Discover served the uploaded bytes after review and publication. The mobile view was emulated. [Browser upload tests](../test/web-build.test.mjs)

### Browser build downloads

On December 5, 2026, Studio exported a saved browser revision as a ZIP with its original paths and asset bytes. Chrome at 390 CSS pixels loaded the extracted game under a nested path on a separate local web host. Reimporting the ZIP into a second project reproduced the build fingerprint. The published download matched the private ZIP byte for byte after the creator enabled it. Tests cover the default private setting, required acceptance, cross-project access, changed files, and removing the download without taking down play. Withdrawing the project blocks its earlier download URLs. Private playable-film archives continue through the same checked download path. [Browser download and round-trip tests](../test/web-build.test.mjs) · [Playable film tests](../test/playable-film.test.mjs)

### Live dialogue in private game previews

The creator chooses versioned character cards when attaching a hosted web build. Studio pins the cards and the local model fingerprint to the revision. A game can fetch `.gamebrain/characters` relative to its entrypoint for IDs, names, greetings and current turn numbers. It can POST URL-encoded `message` and `turn` fields to `.gamebrain/characters/<id>` to receive a text reply, its source and the next turn number. Fetch without credentials from the sandboxed game. The playable *Weather Signal* fixture shows how to render the text and keep the station's game logic independent. [Radio integration](../fixtures/three/weather-signal/radio.mjs)

The preview provides a short conversation history for each character in memory. Each new preview opens a separate conversation, and signing out revokes its access. If the pinned model changes or cannot answer, Studio serves the authored fallback. Public builds can ship scripted dialogue with the same game controls. [Preview checks](../test/npc-preview.test.mjs)

On December 5, 2026, Chrome at a 375-pixel viewport played a Vite production build of *Weather Signal*. A local Qwen 2.5 7B model served by Ollama on Ubuntu under WSL answered from the card's known facts and recalled a player-supplied call sign on the next turn. The player restored the signal by tuning the channel and sending three pulses. The anonymous release served the recorded radio message. The Omarchy adapter contract test also exercised authenticated character dialogue. Live voice, public inference, physical-device play and the native Omarchy model manager still need acceptance. [Playable dialogue proof](../test/npc-preview.test.mjs) · [Omarchy contract test](../test/omarchy-model.test.mjs)

### Vite browser build missions

On December 5, 2026, native Vite 8.4.1 built the locked *Weather Signal* project through a Studio mission on Windows and Ubuntu under WSL. A separate Studio CLI run under WSL took a Workbench finding through an approved source change, drafted a Build mission from the completed edit, and attached that mission's saved export to the next private revision. Chrome at 390 CSS pixels verified that the resulting build started on channel 7 and restored the signal after three pulses. The original finding recorded a passing retest against the new revision. [Vite CLI](https://vite.dev/guide/cli)

The worker records the staged source fingerprint and the saved web asset digests. Tests reject a changed file after a source edit and reject a modified export before revision attachment. Adding a revision reuses the mission's saved export, and publishing still requires creator acceptance. Other build toolchains can use the static import path while their mission workers are qualified. [Weather Signal fixture](../fixtures/three/weather-signal/) · [Browser mission tests](../test/browser-build-runner.test.mjs)

### Library assets in browser builds

Windows Blender 4.4.3 exported the textured *Beacon Kit* model. After pinning that GLB, a 390-pixel Chrome session drafted a Vite 8.4.1 build with two asset paths. The approved build recorded the original version and matched its SHA-256 on both the private preview and the locally published *Weather Signal* release. Three.js loaded the beacon in the sandboxed game, and touch controls restored the signal. The test checked that requests outside the game directory were blocked, the workspace files remained unchanged, and a later build rejected an asset unpinned after approval while the existing release retained its bytes. Public internet deployment and native Omarchy acceptance remain open. [Browser build asset test](../test/blender-model.test.mjs) · [Vite static assets](https://vite.dev/guide/assets.html#the-public-directory)

### Browser QA missions

On December 5, 2026, Windows Chrome and native Linux Chromium under Ubuntu WSL each opened a private *Weather Signal* revision in a sandboxed frame. An approved mission linked to an earlier Workbench finding drove the saved build through seven checks at 390 × 844, including tuning and touch input. Studio retained a private PNG and returned the report when the Review Council loaded the exact saved build. A second mission recorded a deliberately failed assertion. The tests also rejected an older revision, a cross-project request, anonymous screenshot access and publication without acceptance. Native Omarchy 4.6.0, a physical phone and live model-driven gameplay remain open. [Browser mission tests](../test/browser-build-runner.test.mjs) · [Playwright device emulation](https://playwright.dev/docs/emulation)

### Canvas playtests

On December 5, 2026, a Studio Browser QA mission opened the exact saved Godot 4.7.2 Web export of *Weather Signal*. In phone-width Chrome, it matched the game's startup message, selected channel 7 with keyboard input, sent three pulses, and matched the signal-restored message. The report retained the build fingerprint and a private final frame. A separate canvas game failed when the expected message appeared only during startup. Replaying the same saved steps passed on the next revision when the tap emitted the message and the measured canvas pixel reached the expected color. A different expected color produced a failed report with the actual measurement. Physical-device gameplay and native Omarchy acceptance remain open. [Canvas regression test](../test/browser-canvas.test.mjs) · [Godot Web mission test](../test/godot-web.test.mjs)

### QA Lead playtest planning

Workbench can send a saved browser revision and a creator objective through a two-specialist mission. The Browser Playtest Specialist opens the exact build and records a bounded list of visible controls and status displays with stable HTML IDs. The QA & Playtest Lead proposes a scenario from that evidence. The creator can review the steps and draft a separate playtest. Both missions carry the revision fingerprint, and the replay retains the final frame under the original Workbench finding. [Playwright frame inspection](https://playwright.dev/docs/api/class-frame#frame-evaluate)

A phone-width Chrome session requested a plan for *Weather Signal*. Local Qwen 2.5 7B in Ollama proposed selecting channel 7 and sending three pulses. The follow-on mission reached the expected station status on the same saved build after the creator marked the draft ready under scoped YOLO. Invalid steps and cross-project requests are rejected, and repeating the draft action reopens the original draft. Controls revealed after startup, native Omarchy desktop acceptance and physical-phone verification remain open. [Browser mission tests](../test/browser-build-runner.test.mjs) · [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs)

### Visual canvas planning

Studio captures the visible canvas from the exact saved browser revision at the chosen viewport and records the selected local Ollama vision model's digest before approval. The QA Lead receives the verified image and objective. The creator can open the private frame, review the proposed actions and expected result, and authorize the separate replay. Studio checks the proposed coordinates against the captured frame and requires an assertion after an input.

On December 5, 2026, a phone-width Chromium test captured a red-and-blue canvas, passed its exact bytes to an Ollama API fixture, and replayed the returned plan. The run tapped the red half and observed the expected console result. Studio prevented anonymous and cross-project access to the screenshot. A changed screenshot failed before the model request.

In a separate local Ollama run, Moondream returned a plan that failed validation. Qwen2.5-VL stalled during model loading under WSL on GPU and CPU. Live model-generated replay, native Omarchy and physical-device verification remain open. [Visual planning tests](../test/visual-qa.test.mjs) · [Ollama vision and JSON schemas](https://docs.ollama.com/capabilities/structured-outputs#example-vision-with-structured-outputs)

### Godot Windows release check

On 2026-12-05, GameBrain's Godot smoke command loaded the configured *Weather Signal* main scene and checked that the channel picker and pulse button were connected to the status display. The test drove the scene controls through their Godot signals. It detected a hidden root panel and a broken pulse callback in a temporary project copy. It passed with the original scene and callback restored. The Godot 4.7.2 editor exported that copy with the official Windows x86-64 release template. The exported executable and its companion pack launched from a separate directory, initialized the station scene, and exited after 30 frames in headless mode. [Godot Windows exports](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_windows.html)

GameBrain's `build:godot-windows` command now runs that smoke test, exports the release and checks for a scene startup marker in the packaged runtime. The command produced verified x64 builds with both a separate `.pck` and an embedded pack. An independent check matched the separate package's file sizes and SHA-256 hashes to the manifest. An incorrect startup marker failed without writing a success manifest, and attempts to reuse the successful destination or export into the source project were rejected.

The Godot 4.7.2 command produced a fresh *Weather Signal* build, which was attached to a revision through the normal Studio browser form. The revision showed both file hashes and remained awaiting review. Regression tests cover a same-size file change, an extra file, a legacy Studio database, and evidence privacy on the public release page and export.

### Godot Linux release check

On 2026-12-05, `build:godot-linux` ran the fixture's smoke test, used the official Godot 4.7.2 Linux x86-64 export template, and launched the resulting ELF executable and `.pck` headlessly. Independent file and SHA-256 checks confirmed the executable type and both artifact hashes. The authenticated Studio revision route accepted the real export folder and stored Linux build evidence with review still required before publication. A deliberately incorrect startup marker left no manifest, and the Windows launcher rejected a Linux worker. The proof ran on Ubuntu under WSL with native Linux Node.js and Godot binaries. Interactive execution on the Omarchy desktop remains to be verified. [Godot Linux exports](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_linux.html)

### Local Godot mission worker

On 2026-12-05, the Studio CLI on Ubuntu under WSL discovered the local Godot worker and dispatched Test followed by Build after mission approval. The worker used native Godot 4.7.2 and the official Linux x86-64 release template. It ran the fixture's scene and control checks, exported the game, and passed packaged headless startup. An independent SHA-256 check matched the recorded artifact hashes. The normal revision route detected a modified manifest. With the original manifest restored, it verified the files, linked the completed mission and held publication for review. Automated tests cover durable receipts, interruption and failed task visibility. This evidence covers the engine-tool worker. The Windows worker in Studio and desktop Omarchy still need acceptance. [Godot Linux exports](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_linux.html)

### Godot Android build and emulator check

Native Godot 4.7.2 on Ubuntu under WSL built a signed *Weather Signal* debug APK through an approved Studio mission. Android SDK Build Tools 35.0.1 verified the signature. An Android API 30 x86‑64 emulator launched the app and logged the main scene startup marker. A separately exported APK responded to a wrong-channel tap with zero charge, then restored the signal after selecting channel 7 and tapping three times. A 390-pixel Chromium session attached the approved build in the normal revision form. Studio verified the artifact hash and served a checked byte range from the private APK. The tests rejected anonymous download, cross-project attachment, a modified package and publication without a destination. The APK also contains an arm64 library. Physical-device play, a signed Godot release export and native Omarchy host acceptance remain open.

### Godot Web builds

On December 5, 2026, an approved Studio mission used the official Godot 4.7.2 editor and single-threaded Web release template to import, smoke-test and export a staged copy of *Weather Signal*. Studio retained the checked WebAssembly, loader, project pack and assets and recorded Godot's version, preset and source digest. Windows Chrome at 390 CSS pixels played the private Godot canvas using keyboard input, restored the signal after selecting channel 7 and sending three pulses, and booted the same build from Discover after separate approval and publication. Automated checks cover a stale preset, a desktop or threaded preset, cross-project attachment, unauthenticated private access, publication before review and source workspace preservation. Native Omarchy and physical-device gameplay remain open. [Godot Web documentation](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_web.html) · [Studio build and gameplay test](../test/godot-web.test.mjs)

The fixture includes an original radar icon for its Android launcher. It disables Android frame pacing in this fixture because Godot's Vulkan presentation error reproduced on the emulator with that setting enabled. The build worker treats that runtime error as a failing launch. [Godot Android setup](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_android.html) · [Godot emulator issue](https://github.com/godotengine/godot/issues/121035) · [Studio Android test](../test/godot-android.test.mjs)

### Direct Android APK downloads

Studio can verify, review and publish a standalone Android release APK exported by any engine. Android SDK Build Tools check the expected application ID and signing certificate. Studio records the declared SDK levels and native ABIs and rejects debug, test-only and split packages. The managed APK stays private until a creator accepts and explicitly publishes the revision. It can be the listing’s main download or an additional destination beside browser play or a store. Publication and download recheck file integrity, including when resuming a partial download. Studio backup and restore carry the revision and its APK together. [Android signature verification](https://developer.android.com/tools/apksigner) · [AAPT2 inspection commands](https://developer.android.com/tools/aapt2) · [Native SDK rehearsal](../test/android-apk.test.mjs)

On December 6, 2026, Android SDK Build Tools 35.0.1 and JDK 21 built and signed the original *Relay Proof* Android activity on Windows. Chrome at 390 CSS pixels submitted the signed APK to private review and downloaded the same bytes from a public listing. The test also exercised publication as a primary download, Android filtering, range requests, wrong package and signer rejection, tampering, withdrawal and recovery into a fresh Studio data directory. This was a package and delivery rehearsal. Installation and play on a physical Android device, game-engine release exports and native Omarchy hosting remain open.

### Signed Godot Android release exports

GameBrain stages a Godot project, checks the selected unsigned Android APK preset, and runs its headless project smoke test. The Android SDK aligns the release APK for 16 KiB native library packaging and signs it with the creator’s configured keystore. The same signature, application ID and standalone manifest checks used by Studio APK intake verify the result. The receipt records the editor version, preset, staged source digest, application identity and exact APK SHA-256. The original workspace stays in place, and the signing tools receive the key and password file paths after the engine exits.

When the Android SDK summary omits a launcher declared through an activity alias, Studio checks the signed manifest for an enabled alias, its declared target activity and a complete launcher intent filter.

Studio can attach an APK by selecting the Godot receipt and entering the expected signer fingerprint. It reads the sibling APK, checks that its size, SHA-256, signed identity and Android metadata match the receipt, and retains the source and smoke-test record on the private revision. The source digest is supplied by the exporter. Studio verifies the APK independently.

The native release test builds the original Weather Signal game with Godot and an ephemeral signing key. It attaches the receipt through Studio, rejects changed APK hashes and metadata, exercises the acceptance gate and compares the published Discover download with the receipt. With a dedicated emulator configured, it also drafts and authorizes an Android Startup Specialist mission for the exact saved APK and verifies that the launcher stays alive and the test installation is removed. [Native export and publication test](../test/godot-android-release.test.mjs) · [Godot Android export](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_android.html) · [Android APK signing](https://developer.android.com/tools/apksigner)

### Signed Android startup missions

The Android Startup Specialist can check a signed APK saved on a private revision, regardless of its source engine. Studio freezes the APK’s SHA-256, application ID, signing certificate and the dedicated emulator’s API, ABI and system image. A reviewed mission installs a verified temporary copy, opens the launcher and verifies that the same app process remains alive during the check. Studio removes its test installation and keeps the result on the revision. A failed launch creates a Workbench finding. If the package already exists on the emulator, the mission stops before installation and preserves its app data. A changed APK or emulator also stops the mission. [ADB reference](https://developer.android.com/tools/adb) · [Mission regression](../test/android-startup.test.mjs)

On December 6, 2026, a dedicated Android API 30 x86-64 emulator with Windows hardware acceleration launched the reviewed *Relay Proof* APK and confirmed its removal. The same native SDK rehearsal checked that the APK published on Discover matched the reviewed bytes. Separately, phone-width Chrome drafted the mission against an ADB protocol fixture that exercised the failed launch and its Workbench finding. Physical Android play and native Omarchy host acceptance remain open. [Native APK rehearsal](../test/android-apk.test.mjs)

The Android startup finding offers a retest for a later APK with different bytes, the original app ID and signing certificate, and support for the original emulator. Studio freezes the replacement APK and requires the same emulator and system image. A failed retest and a successful retest both return to the original finding with links to their revision and mission evidence. Phone-width Chrome drafted the corrected APK retest against an ADB protocol fixture. The rehearsal covered both outcomes and rejected a replaced emulator, an incompatible APK, and a different project’s package. [Android Workbench regression](../test/android-startup.test.mjs)

For a signed App Bundle, the same specialist stages the exact private bundle and uses bundletool to generate split APKs for the approved emulator. The mission records the source bundle, bundletool version, device specification and generated APK set fingerprints. The local splits are signed with a temporary test key and removed after startup. An existing app installation is preserved. A later bundle with the same app ID and upload signer can retest a finding on the original emulator and device specification. The native Weather Signal rehearsal exercises the bundle-to-split startup path. [Native Godot release test](../test/godot-android-release.test.mjs) · [Bundletool device targeting](https://developer.android.com/tools/bundletool)

### Signed Android upload bundles

Studio checks a private copy of a supplied AAB with Google's bundletool and the JDK's JAR signature verifier. It checks every signed payload, compares the leaf certificate to the expected upload fingerprint, checks the manifest package, and records the version code and SDK levels. The verified file remains private after the revision is accepted and listed through a storefront URL. The Google Play target API requirement is separate from the recorded manifest metadata and can change with Play policy. [Android App Signing](https://developer.android.com/studio/publish/app-signing) · [Google Play target API requirements](https://support.google.com/googleplay/android-developer/answer/11926878)

The Godot release command can stage and smoke-test a project, export an unsigned Gradle App Bundle, sign it with a Play upload key, and verify the result before writing its receipt. Studio can import the receipt with the expected upload signer. It matches the signed bundle bytes and manifest metadata and retains the source and smoke-test record on the private revision. The native game test checks the exact private download and generates a universal APK from it with bundletool. [Godot release test](../test/godot-android-release.test.mjs) · [Godot Gradle export](https://docs.godotengine.org/en/4.7/tutorials/export/android_gradle_build.html)

On Windows, OpenJDK 17 and bundletool 1.18.3 produced a signed Android API 36 test bundle and generated a universal APK set from the private download. Tests rejected unsigned and debug bundles, unsigned files added after signing, incorrect package names and certificates, cross-project downloads and altered saved files. The published export pointed to its storefront and exposed no bundle link. Physical-device launch, Play Console internal testing and the native Omarchy desktop run remain open. [Bundle verification test](../test/android-bundle.test.mjs)

### iOS release evidence

App Store Connect checks attach a processed iOS upload to its private GameBrain revision by bundle ID, version and build number. After review, Studio can publish a GameBrain listing when the same build has an enabled external TestFlight invitation or a released App Store version. The listing and release export use the selected Apple link and record when it was checked. [Apple build lookup](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-builds) · [Apple distribution workflow](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases)

With an IPA source folder configured, Studio can read the exact signed IPA, match its size and file-level SHA-256 to Apple’s completed main IPA asset, and retain the fingerprint and upload IDs in the private revision. Publication, publication as an alternate storefront, and release restoration recheck the original Apple build, upload, asset and fingerprint. This check requires an Apple upload record with a file-level SHA-256. [Apple build upload information](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-builduploads-_id_) · [Apple file checksum schema](https://developer.apple.com/documentation/appstoreconnectapi/checksums/file-data.dictionary)

A phone-width Chrome session submitted the iOS review form with a synthetic IPA and an App Store Connect fixture. The test verified the signed ES256 requests, rejected a mismatched fingerprint and a replacement upload, and exercised TestFlight and App Store listings and release restoration. A real account, a signed export, live upload and iPhone playtesting remain open. [Workflow test](../test/apple-distribution.test.mjs)

### Google Play testing evidence

An attached signed App Bundle can be checked against Google Play’s internal test track or another testing track identified in Play Console. Studio verifies that the exact version appears as published, the track rollout is complete, and Google’s upload fingerprint matches the managed bundle. The latest successful check per track and any opt-in link supplied by the creator stay on that private revision. Tester eligibility is set separately in Play Console. [Track identifiers](https://developers.google.com/android-publisher/tracks) · [Play Console testing](https://support.google.com/googleplay/android-developer/answer/9845334)

Phone-width Chrome exercised private checks for the internal track and the API fixture accepted a named closed Wear OS track. Tests rejected an unpublished version, a halted rollout, a mismatched bundle, a production track in the testing form, and an opt-in link for a different Android package. They also checked persistence and kept testing evidence out of public release exports. [Google Play verification test](../test/google-play-distribution.test.mjs)

### Google Play production evidence

An Android revision can require Google Play verification before it appears in Discover. Studio binds the storefront URL to the signed bundle’s package, checks that Google Play lists the version as published and its production rollout completed, and compares the uploaded bundle’s SHA-256 with the private revision. The release records when the check passed. [Google Play releases](https://developers.google.com/android-publisher/api-ref/rest/v3/applications.tracks.releases) · [Uploaded bundle digests](https://developers.google.com/android-publisher/api-ref/rest/v3/edits.bundles)

The provider fixture verifies RSA-signed service account authentication and accepts only the expected Google requests. It checks rejection of a pending or staged rollout, a changed local bundle, a mismatched upload digest, and concurrent verification for the same app. Phone-width Chrome queued the revision with production verification selected. Testing against an authorized Play Console app and installation on a physical phone remain open. [Google Play production test](../test/google-play-distribution.test.mjs)

### Unity and Unreal editor test evidence

On 2026-12-05, Windows and Ubuntu WSL subprocess tests exercised the Unity and Unreal workers with fixture processes. Studio dispatched each test after mission approval, rejected a mismatched editor version before starting the suite, and checked that the reports contained the requested passing tests. It rejected a modified report and a report from a different project. The original reports attached to private revisions while publication still required review. Live editor execution requires an installed editor and a project with the selected test suite. [NUnit report format](https://docs.nunit.org/articles/nunit/technical-notes/usage/Test-Result-XML-Format.html) · [Unreal Automation report format](https://dev.epicgames.com/documentation/unreal-engine/review-test-results-in-unreal-engine)

### Unity and Unreal editor repair

The staged editor check records a complete failed suite, then an approved repair uses its failure details to propose an exact replacement and run the same tests against that candidate. Studio checks the original source, editor version, settings and test identities. Unreal C++ candidates invoke the editor target build before automation. A passing report can enter private revision review with the tested source fingerprint. Applying the change to the live project requires its own approval.

Windows and Ubuntu under WSL exercised the Studio routes with editor and Source Review fixtures. In both engines the three-pulse baseline and five-pulse candidate failed, then the four-pulse candidate passed and attached to revision review. The tests rejected a changed worktree, an altered test list, an Unreal dependency outside the project, and an attempt to apply a failed candidate. An additional Unreal plugin directory inside the project was staged and tested. The original source was preserved. Licensed-editor replay, live-model repair, packaged gameplay and native Omarchy acceptance remain open. [Editor repair verification](../test/editor-tests.test.mjs)

### Editor regression retests

Workbench lists completed failed Unity and Unreal checks as soon as a report is available. A retest draft records the current source fingerprint and links to the original report. After authorization, Studio checks the original report and reviewed source before running the saved editor configuration on a staged copy. It compares the resulting test names with the original suite and records the result alongside the failure. A passing retest can supply the exact source and report for a desktop build.

In the subprocess fixtures for both engines, the unchanged three-pulse source failed again. A creator edit to four pulses passed the original named test and produced a desktop package bound to the new report and source fingerprint. Changed source or report bytes, a substituted test list, a stale scope and access from another project were refused. A 390-pixel Chrome session opened the Unity failure from Workbench and drafted its retest. Licensed-editor replay and native Omarchy verification remain open. [Editor regression verification](../test/editor-tests.test.mjs)

### Batch editor regression retests

One approved mission replays the selected Unity or Unreal regressions in their original workspace against one reviewed source fingerprint. Each check uses its saved suite and, in Unity, its saved test mode. Workbench records each outcome beside its original failure. A test that still fails or a report Studio cannot verify leaves the other checks eligible to run. The desktop build becomes available after every selected check passes, and its receipt records and verifies every report on the same source.

In the subprocess fixtures, two different suites first produced one pass and one failure in each engine. Another run substituted a test name and still completed the other check. After the creator fixed both cases, the batch produced a build tied to both reports. Changing the second report blocked packaging and later blocked revision attachment until the exact bytes were restored. Phone-width Chrome selected the two Unity suites from Workbench. Licensed-editor execution and native Omarchy verification remain open. [Batch editor retest verification](../test/editor-tests.test.mjs)

### Retest and package in one mission

With Test and Build allowed for the same editor and workspace, a Workbench draft can include the desktop build after the saved retests. The draft shows the build commands and the reviewed editor source fingerprint. Studio uses the current mission scope to authorize all steps, checks that every retest passed on the reviewed source, and verifies every report before packaging. The package carries all report references and is available for private revision review.

The Unity and Unreal subprocess fixtures packaged the reviewed source under one mission authorization in Mission approval and Scoped YOLO. A failed test, an unverifiable result or a changed secondary report stopped the build. Pausing held the pending build until resume. Revoking the original scope held an undispatched build. At 390 pixels, Chrome selected the Unity packaging option and opened the pipeline plan. [Editor and packaging tests](../test/editor-tests.test.mjs)

If the scope also allows the desktop startup tester, include the expected startup log line in the draft. Studio verifies the package and the passing editor reports, launches a temporary copy of the packaged player, and records the observed result. The private revision links the package, editor reports and startup check. A recorded failure also opens a finding anchored to that exact revision. Release acceptance and publication use the existing approval steps.

The Unity and Unreal fixtures exercised the startup handoff under one authorization. A changed editor report stopped the launch, and an Unreal run with a missing expected line recorded a private finding. Phone-width Chrome drafted the Unity startup check. The fixture package remained private and downloadable after the checked revision was saved. Licensed-editor execution and native Omarchy verification remain open. [Editor retest, build and startup verification](../test/editor-tests.test.mjs)

### Unity and Unreal builds from tested source

Studio can draft an authorized desktop build from a passing staged editor check. It reconstructs the tested source in a clean copy, applies the exact recorded replacement when there is one, checks the tested fingerprint and verifies the saved report. The private package carries that source fingerprint and can enter revision review with the matching report automatically attached.

Windows and Ubuntu under WSL used engine fixtures to package the four-pulse candidate in both engines while preserving the three-pulse workspace. The checks rejected a changed report, a changed Unreal dependency and an attempted report substitution. They verified the packaged candidate and the download after review and publication. At 390 CSS pixels, Chrome drafted the tested Unreal build. Live licensed-editor packaging, packaged gameplay and native Omarchy acceptance remain open. [Verification test](../test/editor-tests.test.mjs)

### Verified desktop package downloads

Studio offers a private ZIP for a selected managed Godot desktop revision through the same download workflow as portable builds. The ZIP includes the launcher, game data and original Godot export manifest. It preserves the Linux launcher’s executable permission. Studio checks the saved manifest and artifact hashes, and verifies files as it streams them. A Discover download requires a selected hosting option, acceptance and publication. Withdrawing the listing removes public access while signed-in revision review retains the private download.

The Windows fixture test verified private access, rejection of a changed package, matching private and public downloads, and public withdrawal. On Ubuntu under WSL, Godot 4.7.2 exported the repaired *Weather Signal* build. Its private ZIP extracted with the original manifest and matching artifact hashes. The downloaded player booted and reported four pulses. The accepted Discover download matched the private ZIP byte for byte, and the same revision supplied the SteamPipe preview. Native Windows export through this new download path, a physical second device and native Omarchy remain open. [Download and release verification](../test/desktop-startup.test.mjs) · [Native Godot verification](../test/godot-desktop-repair.test.mjs)

### Desktop downloads on one listing

One release can offer its primary action alongside accepted Windows, Linux or macOS packages selected for hosting. Studio verifies each selected package before publishing the set. The listing allows one package per recorded platform and architecture. Each download has a revision page for feedback and moderation, and the public release export includes the package links. A new set gets a new release link. Earlier published sets preserve their exact revisions and links until withdrawal or a moderation hold.

A phone-width Windows Chrome test published a browser release with verified Windows and Linux fixture archives. Both appeared under one Discover listing and were searchable by platform. A download click counted on the main release. Each package’s audience feedback became a Workbench finding on its own revision. The test exercised changed packages, duplicate targets, stale publication forms, revision holds, updates and withdrawal. Physical second-device play and native Omarchy acceptance remain open. [Multi-platform publishing verification](../test/release-downloads.test.mjs)

### Storefronts on one listing

A release can also include an accepted Steam store page, a Google Play production revision, an App Store revision or a TestFlight invitation. GameBrain checks Google Play and Apple against the exact accepted build when publishing the listing and stores the result with that destination. A Steam selection links the reviewed official store URL. Each storefront keeps its own feedback page and appears in the release export. If a selected build fails its publication checks, the current listing stays active.

The App Store Connect and Google Play provider fixtures verified grouped publication. They rejected a disabled TestFlight invitation and an upload hash mismatch. A Steam link shared the listing, and a lookalike domain was rejected. The desktop publishing test migrated saved Windows and Linux links from the previous database schema. Live storefront accounts, physical-device installations and native Omarchy verification remain open. [Apple verification](../test/apple-distribution.test.mjs) · [Google Play verification](../test/google-play-distribution.test.mjs) · [Steam store presence](https://partner.steamgames.com/doc/marketing/wishlist)

### Restore a previous release

Open **Release history** from the Studio project. Expand the previous release you want to restore, enter a reason and choose **Restore this release**. Studio rechecks its saved build and every original grouped destination, then makes that publication current in Discover. The publication keeps its original release URL, files, destination links, feedback, and campaign attribution. Studio records the previous and restored release IDs, reason, time, and any new storefront check receipts in the private database.

A moderation hold, withdrawal, failed file check or failed storefront check prevents restoration. Studio checks again that the listing has stayed current since the form was opened. Earlier public URLs remain governed by publication and moderation rules. This action changes the Discover listing. Storefront distribution changes are managed through their respective accounts.

The phone-width Chrome rehearsal restored a browser release with its exact Windows, Linux and Steam links. The tests also exercised changed files, a held target, stale and concurrent restoration requests, withdrawal, and failed Apple and Google Play rechecks using provider fixtures. [Release history verification](../test/release-downloads.test.mjs) · [Apple recheck](../test/apple-distribution.test.mjs) · [Google Play recheck](../test/google-play-distribution.test.mjs)

### Packaged desktop startup checks

An approved startup mission verifies the saved revision’s package and launches a temporary copy on the matching desktop host. A passing check requires the expected startup log line and a clean exit. The private revision records the package fingerprint, launcher, outcome and short log excerpt for review.

Native Windows and Ubuntu WSL test executables cover a matching marker, missing marker, nonzero exit, and timeout. The tests also reject a package altered after approval and verify that the public release excludes the private check. Engine fixtures exercise the Unity headless command and the Unreal Shipping inner executable with its categorized logs. Live Unity and Unreal player runs, interactive gameplay and native Omarchy acceptance remain open. [Startup mission verification](../test/desktop-startup.test.mjs) · [Engine fixture verification](../test/editor-tests.test.mjs)

#### Mapped desktop startup

Studio can ask the original mapped worker to check a Windows or Linux package attached to a revision. The same project workspace and Test authority are required. The worker checks the package fingerprint and launches its verified player in a temporary copy. Studio matches the private report to the revision, expected log line and package fingerprint. A failed assertion can become a Workbench finding.

Phone-width Windows Chrome drafted a startup check for an ELF player packaged by a native Ubuntu WSL worker. The worker launched it and recorded both a passing assertion and a separate failed assertion. The failed report opened from Workbench. After acceptance, the exact package downloaded from local Discover. The Windows regression also runs a native test player and checks changed bytes on either host, a mismatched report, and recovery of the same delivery after receipt loss. Native Omarchy and separate physical hosts remain open. [Mapped player verification](../test/network-startup.test.mjs)

### Shared desktop startup checks

A saved comparison can draft one mission to assert the same log line on both compatible desktop packages. Studio verifies the exact artifacts on draft and before launch, then runs the baseline and candidate in separate temporary copies. Each side records its own startup outcome and private evidence. A runtime assertion failure on the baseline still allows the candidate to run. Studio’s managed Godot desktop exports use the headless startup arguments from the export smoke check. A logged Godot runtime error fails the assertion even when the player exits with code 0.

The Windows test compiled a native fixture player and used it in a portable baseline and a managed Godot-shaped candidate. Chrome at 390 CSS pixels drafted the mission. The baseline reported the line and exited unsuccessfully, and the candidate reported the same line and passed. The test also rejected a changed candidate package and a draft whose execution scope changed. [Comparison startup verification](../test/desktop-startup.test.mjs)

Godot 4.7.2 exported the original and repaired *Weather Signal* on Windows and Ubuntu under WSL. Both players exited cleanly. The original reported three pulses and failed the shared four-pulse assertion. The repaired revision reported four and passed. Studio displayed both results under the saved comparison, and the original tuning file stayed byte-for-byte identical. Run the same test with `GAMEBRAIN_TEST_GODOT_DESKTOP_REPAIR` set to a Godot editor with matching desktop export templates. Graphical gameplay and native Omarchy acceptance remain open. [Native comparison verification](../test/godot-desktop-repair.test.mjs) · [Godot release](https://github.com/godotengine/godot/releases/tag/4.7.2-stable)

### Desktop startup findings and retests

Save a completed failed desktop startup report as a private Workbench finding. It links to the exact original revision and mission task, including the recorded assertion. Use Source Review or a follow-up mission to investigate. A desktop retest selects a later saved package for the same platform, CPU architecture and startup profile. It checks the original log line under the current execution scope. Both reports remain available for release review.

For a mapped worker failure, **Draft worker rebuild and retest** reviews the current source snapshot on the original mapped checkout. The mission requires Build and Test in the same project scope. It packages the reviewed source first, then sends the exact rebuilt package and original log assertion to the same worker for a startup check. Studio retains the checked package as a private revision and links its result to the original finding. A package with an incompatible launcher stops before startup and requires another build.

Phone-width Windows Chrome drafted the worker rebuild. Native Windows and Ubuntu WSL players failed the original assertion and passed it after the fixture source changed. The test checked that a second failure reused the same finding, that a passing result pointed to the rebuilt revision and its package digest, and that an incompatible architecture never reached startup. [Mapped rebuild and retest verification](../test/network-startup.test.mjs)

Windows Chrome at 390 CSS pixels drafted a retest from the failed portable baseline of a mixed desktop comparison. The baseline emitted the line and exited unsuccessfully. The later portable build passed the same assertion. The test rejected older and incompatible packages, repeated submissions with altered scope, private writes from a signed-out session, and a stale approval. [Desktop finding and retest verification](../test/desktop-startup.test.mjs)

### Unreal desktop builds

An approved Unreal mission checks the project's editor version and the installed `Build.version` fingerprint, stages selected project folders, and runs Automation Tool to cook and archive a Shipping build. Studio verifies the x86-64 player and cooked package files. On Linux it records the packaged launch script and the native player it references. The same archive can enter private revision review, become a Discover download, or supply an accepted SteamPipe depot. [Epic packaging operations](https://dev.epicgames.com/documentation/en-us/unreal-engine/build-operations-cooking-packaging-deploying-and-running-projects-in-unreal-engine)

Windows and Ubuntu under WSL exercised the real batch or shell invocation with an Automation Tool subprocess fixture. Tests reject changed engine metadata, missing cooked assets and a launcher with the wrong architecture. A 390-pixel Chrome session drafted the Windows mission. The native Unreal editor, cooking an actual game, launching it and running this workflow on Omarchy remain open. [Unreal build regression](../test/unreal-desktop.test.mjs)

### Unity desktop builds

An approved Unity build mission copies the reviewed project source, checks the installed editor against the recorded version, and requests an x86-64 desktop player for the Linux or Windows Studio host. Studio verifies the launcher, Unity engine library and game data before retaining the package. Unity's diagnostic-only backup directories stay out of the release archive. The package attaches to a private revision and can become a Discover download after explicit review and publication. [Windows player files](https://docs.unity.com/en-us/engine/6000.6/manual/platform-specific/windows/standalone-binaries) · [Linux player files](https://docs.unity.com/en-us/engine/6000.6/manual/platform-specific/linux/build-for)

The subprocess check exercised the Windows and Linux argument lists, original source preservation, version mismatch, stale sources, wrong architecture, missing output and the reviewed download. A 390-pixel Chrome session drafted the Windows mission. A licensed Unity editor export, startup of a real player and native Omarchy acceptance remain open. [Unity mission regression](../test/unity-desktop.test.mjs)

### Model-assisted Godot tuning

On 2026-12-05, a separate Ubuntu WSL run let the local `qwen2.5:7b` specialist propose changing *Weather Signal* from three pulses to four while preserving channel 7. Studio displayed the exact change and held the edit in a separate draft. After authorization, Godot 4.7.2 applied the edit, passed the updated scene and gameplay checks, and exported the Linux package. A separate launch of that package reported channel 7 and four pulses. Studio attached the build and mission to a revision awaiting review. Tests also cover invalid values, stale proposals and restoration after a failed smoke test. This verifies one typed Godot editing workflow. [Ollama structured output](https://docs.ollama.com/api/chat)

### Godot scene placement

On 2026-12-05, the Studio created an approved mission to move a 2D marker in an original relay scene and started a separate 3D camera move under scoped YOLO. Native Godot 4.7.2 on Windows and Linux under WSL loaded the original, staged and applied scenes. The smoke test instantiated the scene, checked the untouched marker and verified that the camera kept its orientation. The checks also covered a root node with a default position, a mismatched node type, a stale scene and restoration after a deliberately failed smoke test. A Chrome session at phone width submitted the same draft form. The workflow covers one local position at a time for a node defined in a text scene. [Godot SceneState API](https://docs.godotengine.org/en/4.7/classes/class_scenestate.html) · [Studio scene placement tests](../test/godot-scene.test.mjs)

### Mission evidence

On 2026-12-05, a Studio mission on Ubuntu under WSL used the installed `qwen2.5:7b` model at digest `845dbda0ea48` through local Ollama. The creator approved Producer → Game and Story Designer → Marketing Specialist. Each step ran a real generation and passed its saved report to the next specialist. Studio displayed the model digest. The final copy went through a separate creator approval and appeared in the revision's exported share kit. The jobs were text handoffs. Engine execution has separate evidence from the Godot worker, and live OpenBot missions remain open. [Ollama API](https://docs.ollama.com/api/chat)

On 2026-12-05, an authenticated Studio run on Ubuntu under WSL asked the same installed model to review an original puzzle-game brief. The Producer and Creative Director reports reached the Main Studio Agent, which returned two valid mission options. Choosing an option created one separate draft linked to the original brief and lead review. The automated tests check that Canvas displays both options, that stale permissions and invalid assignments block the draft, and that Scoped YOLO can start the review while the selected production mission stays in draft. [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs)

### Project roundtable

On December 5, 2026, Windows Chrome at 390 CSS pixels submitted a *Fog Relay* brief, convened the roundtable and authorized it. The installed Ollama `qwen2.5:7b` model running in Ubuntu under WSL produced 16 named replies. The Project Lead reviewed the department reports, and the Main Studio Agent proposed two missions. Canvas showed every reply without horizontal overflow. Choosing a proposal created a separate draft linked to the roundtable and held it for approval. Windows and Ubuntu regression tests also cover earlier owner context, project isolation, missing scope and Scoped YOLO. Department-led tool execution and the native Omarchy desktop run remain open. [Roundtable tests](../test/lead-review.test.mjs)

### Canvas specialist questions

The creator can ask selected roles across departments about a Canvas brief or shared handoff. The question and replies appear on the shared Canvas. The mission records the selected post, the preceding question when available, and the project's current decisions. Each recipient receives the same source and can answer independently. Mission approval and Scoped YOLO govern when the requests start. A private specialist reply becomes a source only after the creator shares it. [Canvas question test](../test/canvas-questions.test.mjs)

### Canvas reply plans

The Main Studio Agent can propose two missions from a shared Canvas reply and a creator’s focus. The planning request saves the selected advice and available assignments. The chosen option inherits that advice and the reviewed project decisions. The creator reviews the new draft under the current scope before starting it, including when Scoped YOLO started the planning request.

The workflow test uses a QA reply to propose a browser build, runs a real Node-backed portable pipeline after approval, and plays the accepted Lantern Relay export from local Discover. Phone-width Chrome exercises plan creation and verifies the lantern’s response to a pulse. The planning responses use a model fixture. [Canvas reply plan test](../test/canvas-reply-plan.test.mjs)

### Project decisions

The creator can record the accepted direction or rejected alternative for a project and why they chose it. Saving a new version keeps the earlier decision visible in history. Studio freezes up to eight recent current decisions when drafting a lead review, named local specialist task or specialist question. The reviewed version follows a chosen roundtable proposal into its mission, including a Scoped YOLO handoff. The mission page exposes its original snapshot. [Lead review verification](../test/lead-review.test.mjs) · [Specialist thread verification](../test/specialist-conversations.test.mjs)

### Production roundtable

In Scoped YOLO, the owner can ask the roundtable to start one recommendation based on the brief. GameBrain saves the configured local build and test commands, registered tools and source fingerprint before convening. The Main Studio Agent receives assignment names and actions, and GameBrain starts the selected option with the saved inputs. The handoff and source proposal are recorded together. Pausing or changing scope before that handoff leaves the options available to review. The worker checks the same saved inputs before executing, and a completed package can enter private revision review.

Phone-width Chrome started the roundtable from Canvas. A local model fixture supplied the proposals, and the native Node-backed portable pipeline ran a test and produced a verified package through the regular mission worker. The checks cover replaying the same submission, reopening the worker before the handoff, blocking changed source, pausing or changing scope, and retaining review before publication. The scoped handoff supports configured Unity and Unreal desktop build recipes as well. Those engine paths and live model build selection remain to be qualified through this workflow. [Roundtable tests](../test/lead-review.test.mjs)

#### Roundtable dispatch controls

The roundtable mission links its production missions and automatic browser repairs, with their dispatch and task completion states. The creator can hold new work across that group even after the lead conversation finishes. Studio checks the hold when claiming and confirming a task, and continues to collect reports for work already sent. Resuming releases the shared hold while respecting individual mission pauses, separate approvals and the current execution scope. [Roundtable controls verification](../test/lead-review.test.mjs) · [Automatic repair verification](../test/roundtable-web.test.mjs)

### Production debrief

A settled mission can start a new lead roundtable from a reviewed snapshot of its task states, recorded checks, report excerpts and linked revisions. The creator supplies the focus. The snapshot follows the lead reports and the chosen next mission. The debrief uses the current project approval mode, and a chosen follow-up starts as its own draft. Reload the evidence when a source revision review changes before submission. [Browser pipeline and debrief verification](../test/roundtable-web.test.mjs)

#### Browser builds from the roundtable

The roundtable can also hand off to a scoped Vite or Godot Web worker. Studio records the source fingerprint before convening. Vite checks the locked version, launcher hash and Node version. Godot checks the named preset, smoke settings and editor version, then runs the smoke test on the staged project before export. The selected alternative can also be opened as a draft using the same saved recipe.

On December 5, 2026, native Vite built the locked Three.js *Weather Signal* project on Windows. Chrome at 390 CSS pixels played the private revision and restored the signal. Godot 4.7.2 under Ubuntu WSL exported the same game with a custom preset name and passed the project smoke test. Studio verified the exported WebAssembly and package with the browser build's manifest. A model fixture selected the recommendation. The tests refused changed source, a modified Vite launcher and an unknown Godot preset, and verified that each completed export stayed in private revision review. [Browser roundtable tests](../test/roundtable-web.test.mjs)

#### Roundtable browser playtests

The owner can save a browser profile and exact steps before the Production roundtable begins. Studio limits the available assignments to browser builds and places a separate Playtest Specialist task after each selected build. The browser worker verifies the finished export before and after running the owner's steps. Passed and failed checks both create private revisions with a verified report and final frame. A failed report can become a Workbench finding on that revision. Selecting the alternate option keeps the saved playtest in the draft.

On December 5, 2026, Windows Chrome at 390 CSS pixels submitted the playtest from Canvas. The native Three.js/Vite export passed all five steps, and the native Godot 4.7.2 Web export passed all 12 canvas and console steps through “Signal restored.” An intentional failure saved a private revision and was turned into a Workbench finding. The checks also covered a missing assertion, a replay with changed steps, Test scope removal, signed-out screenshot access and the publication acceptance gate. A model fixture selected those builds. The portable browser export was rehearsed with a [live model](#portable-browser-exports). Native Omarchy remains open. [Roundtable browser playtest tests](../test/roundtable-web.test.mjs)

#### Roundtable browser repair

When a roundtable playtest fails, Studio records a Workbench finding against the exact private revision, with the report, original steps and final frame. The owner can opt into a staged repair before convening by choosing one source file and the limits for attempts and retry time. The studio saves the file and model fingerprints, then starts the repair only after a failure under the approved scope. The Browser Playtest Specialist reruns the same checks after each staged build. The finding links the reports and repair mission. Pausing before the handoff leaves the finding for review. A passing candidate keeps the separate apply and publication actions.

On December 5, 2026, the native Windows Three.js/Vite and Godot 4.7.2 fixtures completed the handoff from failed browser checks to passing staged candidates. Vite took two attempts. Godot passed 14 Chrome checks after adjusting the expected pulse count. The tests verified a private finding on failure, a pause before repair, a changed authorization on retry, a blocked repair without the required scope, and unchanged source bytes. Local model and source proposals came from fixtures. Native Omarchy and live model repair through this handoff remain open. [Roundtable browser repair tests](../test/roundtable-web.test.mjs)

#### Apply and retest a browser repair

An authorized **Apply and retest browser repair** mission applies the exact passing replacement, rebuilds the working project with the original Vite or Godot Web recipe, and replays the saved browser steps. The worker accepts the known baseline or the already-applied source before writing, and verifies that the rebuilt source matches the passing staged revision. The new private revision has its own build and report, and the retest appears on the original Workbench finding.

Windows rehearsals used native Vite, Godot 4.7.2 and phone-width Chrome. An unrelated source change prevented applying the repair. A change made after the edit stopped the rebuild. Once the workspace matched again, the same approved edit could be verified and retested. The rebuilt Godot revision passed 14 checks, and the rebuilt Vite revision appeared in the local Discover catalog after separate acceptance and publication. Model proposals used fixtures. Native Omarchy and public deployment remain open. [Apply and retest checks](../test/roundtable-web.test.mjs)

#### Roundtable desktop startup

The owner can enter an exact startup log line in the Production roundtable. Studio offers eligible local portable, Godot, Unity or Unreal desktop builds and mapped Windows or Linux workers with Build and Test in scope. A mapped worker builds and launches its own package, including when Studio runs on a different operating system. The chosen mission verifies the native launcher and checks a temporary copy of the exact package. It creates a private revision with the startup report. A failed player assertion also creates a Workbench finding. A package that changed before testing fails verification before launch. The alternate proposal preserves the saved assignment and check. Publication requires separate creator acceptance and action.

The Windows rehearsal compiled and launched a native portable fixture player. Phone-width Chrome submitted the roundtable, and the rehearsal verified a saved failure with a Workbench finding, rejection of changed package bytes, and a public download that matched its privately reviewed ZIP. Ubuntu WSL passed the portable fixture flow with a simulated player after its compiler timed out. The roundtable used model fixtures. Native Unity, Unreal and Omarchy runs through this workflow remain open. [Roundtable desktop verification](../test/desktop-startup.test.mjs)

#### Godot desktop exports from the roundtable

Choose a Godot desktop preset for the local host, or use its default. Studio records the source fingerprint, named native preset and editor version before convening. The build checks that snapshot, runs the project smoke test, exports and verifies the package. A separate desktop startup task runs the exact export and saves the owner's assertion with the private revision. The alternate uses the original recipe. [Native Godot roundtable test](../test/godot-desktop-repair.test.mjs)

Godot 4.7.2 on Ubuntu WSL exported *Weather Signal* with a custom Linux desktop preset. A source change blocked the first build. Once the reviewed source was restored, the alternate exported and launched the same reviewed project, and its accepted Discover download matched the private ZIP. An incorrect startup assertion created a Workbench finding on a separate revision. Model replies used fixtures. Native Windows Godot, graphical play and physical Omarchy acceptance for this flow remain open. [Godot 4.7.2 release](https://github.com/godotengine/godot/releases/tag/4.7.2-stable) · [Native Godot roundtable test](../test/godot-desktop-repair.test.mjs)

#### Godot Android checks from the roundtable

On a Linux Studio host with a configured Android emulator, choose **Check the Android build** under the Production roundtable. Studio saves the source, Godot version, Android preset, expected startup line and emulator serial, API and ABI. The recommended and alternate missions use that saved plan. A passing startup check creates a private debug APK revision. A failed assertion keeps its log on the mission so it can feed the existing Android repair loop. Google Play distribution uses the separately reviewed signed bundle workflow.

Phone-width Windows Chrome rehearsed the Canvas submission with a fixture worker. The checks covered changed source, a passing private APK, a failed assertion linked to a repair draft, and blocked publication of the debug APK. The Linux tests verified that a changed emulator API blocks work before export. A native Android roundtable run on a dedicated emulator and physical-device play remain open. [Android roundtable verification](../test/godot-android-repair.test.mjs)

#### Saved cuts from the roundtable

With FFmpeg configured and Render allowed under Scoped YOLO, a creator can select a saved Content Studio cut under a Canvas brief. Both proposals preserve the same clips, trims, narration, audio cues and captions. The Main Studio Agent recommends what to review and the local worker renders the chosen mission. The verified MP4 and caption track enter a private Watch revision linked from the mission and cut. Discover publication requires creator acceptance and a separate publish action.

Windows Chrome at 390 CSS pixels submitted a saved cut from Canvas. Native FFmpeg on Windows and Ubuntu WSL rendered the original trim and captions after the live cut changed. The fixture rehearsal checked project isolation, the alternate draft, duplicate submissions, signed-out access and exact public video bytes after approval and publication in local Discover. [Content Studio roundtable verification](../test/content.test.mjs)

On December 5, 2026, Windows LM Studio ran the installed Qwen3 4B Instruct 2507 Q4_K_M model through all 16 roundtable roles. The Main Studio Agent selected a scoped render, and native FFmpeg delivered the frozen cut for private review. After creator acceptance and publication, the same model completed the five Launch team roles for that revision. The share kit included only the approved social copy and pointed to the exact screened version. Native Omarchy remains open. [Live roundtable and release verification](../test/content.test.mjs)

#### Roundtable builds on another machine

A registered build worker can join the Production roundtable once its workspace is mapped to the Studio project and its Build action is in scope. Studio asks the worker for its exact plan before the roundtable. The recommendation and alternate both use the saved worker plan. A changed source fingerprint or launcher stops the affected task. For a normal build, the completed task opens its package in the private revision form. With a desktop startup check, the original worker also verifies and launches the package.

Windows Studio sent a roundtable build and startup check to a native Ubuntu WSL worker. The worker built, launched and reported on the exact ELF player, which Studio saved as a private Linux revision. A separate Windows Chrome rehearsal at 390 CSS pixels submitted the Canvas roundtable to a Windows worker. Tests used model fixtures and verified both passing and failing reports, launcher rejection and private revision handling. Native Omarchy and separate physical hosts remain open. [Windows-to-Linux verification](../test/network-startup.test.mjs) · [Roundtable worker verification](../test/network-build.test.mjs)

In a cross-OS rehearsal, Windows Studio sent a Canvas recommendation to a native Ubuntu WSL worker on the same workstation. It verified the Linux output, opened that exact package in revision review and served the accepted download from local Discover. Phone-width Chrome also started a native Windows package check through a separate loopback build worker. Studio recovered a lost receipt without a second build, ran the transferred player and saved its private revision. The test rejected an unmapped workspace, changed worker source and a substituted launcher. The alternate used the original plan after the source was restored. These rehearsals used model fixtures. Separate physical hosts, cross-machine Unity and Unreal SDK builds and native Omarchy remain open. [Network roundtable test](../test/network-build.test.mjs)

### Versioned game design

Open **Game Design Document** from a game's Canvas. Save the player fantasy, core loop and playtest criteria, and add controls, progression, world direction and the scope of the first playable slice as they take shape. Combine genre lenses such as RPG and stealth action. Each changed save creates a numbered version that can be reopened or downloaded as Markdown. [BMad's game design workflow](https://github.com/bmad-code-org/bmad-module-game-dev-studio/blob/main/src/workflows/2-design/gds-gdd/SKILL.md)

Use **Draft first playable slice plan** on the current design to stage two assignments under the project's Plan scope. The Gameplay Designer turns that version into implementation steps. The Playability Specialist receives the same design and the designer's completed handoff, then defines observable checks. The mission starts as a draft for review. Named specialist assignments and leadership roundtables capture the current design when drafted, and missions created from a roundtable retain the reviewed version.

The fixture tests exercise the two specialist handoffs, version history, Markdown download, stale saves, project isolation and roundtable proposals. The browser test covers Canvas and drafting at 390 CSS pixels when Chromium is configured. Native Omarchy verification remains open. [Game design tests](../test/game-design.test.mjs) · [Roundtable tests](../test/lead-review.test.mjs)

#### Playable slice prototype trial

Open **Prototype this slice** on a completed first playable slice plan. Select two configured local models and allow **Build** for the local model prototype trial. Both models receive the exact saved design, the Canvas brief used for the plan when present, and both specialist handoffs. The trial shows that shared prompt before approval. New Canvas posts and design saves leave it tied to the original plan. The models independently generate private single-file browser builds. Use each completed build in a revision, then compare them with one set of browser checks. The model record on each revision links to its source plan and design.

The test drafts from phone-width Chrome, verifies byte-for-byte prompt equality across two fixture models, and replays the same phone checks against both results. One verifies the gate opens after the correct input and one records a failure. Both release candidates stay private until review. The local adapter uses a larger Ollama context for the design and handoffs. With LM Studio or an Omarchy model recipe, load a model with enough context to fit that input and a browser build. Live model generation from this handoff and native Omarchy verification remain open. [Playable slice test](../test/game-design.test.mjs) · [Model trial evidence](#local-model-prototype-trials)

### Build proposals from Studio leads

Studio leads and the Review Council can propose scoped portable pipeline work, Unity and Unreal desktop builds, and builds on registered workers mapped to the selected workspace. Selecting the proposal prepares the workflow from project and worker settings and saves it in a separate mission draft. GameBrain provides the model with eligible roles and actions. The worker takes commands and paths from the reviewed plan.

On December 5, 2026, a phone-width Chrome session selected a Canvas proposal and reviewed its portable test and build. An approved run invoked native Node.js, checked the expected test output, and produced a package with the expected bytes. A second draft rejected source changes made before approval. The proposal used a fixture model response. The worker integration checked that a mapped checkout returned its configured plan before any build ran. Native Omarchy desktop and physical phone verification remain open. [Lead proposal test](../test/lead-review.test.mjs) · [Build worker test](../test/network-build.test.mjs)

### Department specialist assignments

A department head can nominate one specialist from its own team. The Main Studio Agent can use the nominations for scoped Plan assignments. Choosing a proposal stores the role, approved context and instructions in the new draft. The automated Studio flow checks that a Game Systems nomination becomes an approved GDD Specialist mission and returns a private Canvas handoff. It also covers an out-of-department nomination, removed scope, and a manually assigned Dialogue Specialist draft. Editor work, media generation and delivery jobs require the relevant tool workers. [Department assignment tests](../test/lead-review.test.mjs)

On December 5, 2026, Windows Chrome at 390 CSS pixels ran the *Fog Relay* workflow with the installed Qwen model in Ubuntu under WSL. The Game Systems and QA leads nominated the GDD and Playability specialists. Studio created the selected option as a draft, held it for approval, and then completed the proposed mission. Canvas displayed the written playable loop and playability handoffs. After an incomplete response in the first rehearsal, the local runner added one shorter retry when the provider reports its output limit and continued to hold incomplete handoffs. The repeat rehearsal completed. [Ollama chat completion API](https://docs.ollama.com/api/chat)

### Versioned specialist handoffs

On December 5, 2026, a 390-pixel Chrome session used the installed Qwen model in Ubuntu under WSL to draft a *Fog Relay* GDD handoff. Studio saved the exact text as a private, downloadable Markdown version and pinned it to the project. A separate approved Playability mission selected that specific version and returned the radio codename that appeared only in the saved GDD. Automated checks cover duplicate saves, provenance, adding a newer version without changing a queued reference, anonymous download rejection, and refusal to send removed or altered references to the model. Native Omarchy desktop qualification remains open. [Library tests](../test/library.test.mjs)

### Specialist conversations

On 2026-12-05, an authenticated Studio run on Ubuntu under WSL used the installed `qwen2.5:7b` model for distinct NPC Writer and NPC Behavior Engineer roles. A second question queued before the Writer’s first answer correctly recalled the earlier character name. The Engineer answered separately, and the chosen Writer reply appeared on Canvas with its role and original thread link. Windows Chrome at a 390-pixel viewport searched the department directory, opened the Writer conversation, sent a fixture question, and shared its reply. The directory and populated conversation fit without horizontal scrolling. Automated checks cover project and role isolation, approval, replay, and reopening the saved thread. These checks qualify local advisory conversations. Independent councils and tool-backed assignments from these threads remain open.

### Specialist guides

Studio links private Markdown or text versions from Library to a specialist in one project. New questions, named Plan assignments and leadership reviews include the guide versions available when the task is drafted. Mission review shows those versions and their hashes. The local model sees the checked guide text alongside the approved scope and instructions.

At 390 CSS pixels, Windows Chrome added a guide to the NPC Writer from the Team page. An Ollama fixture recorded the old guide in a previously drafted question and the replacement in a new question and a named assignment. The tests reject unpinned and cross-project additions, preserve bindings across restart, and stop altered guide files before sending a model request. The live Windows check used two guide versions with LM Studio. Set `GAMEBRAIN_TEST_SPECIALIST_GUIDE_LM_MODEL` for a loaded LM Studio instance or `GAMEBRAIN_TEST_SPECIALIST_GUIDE_MODEL` for an installed Ollama model, then run `node --test test/specialist-conversations.test.mjs` to repeat the check. Native Omarchy acceptance remains open. [Specialist guide verification](../test/specialist-conversations.test.mjs)

### Specialist model selection

Each project can give a named specialist, department lead or studio leader its own configured local Ollama, LM Studio or Omarchy text model. New questions, named Plan assignments and leadership reviews capture the selected provider, model and fingerprint. The selection follows the Studio text transport setting. The worker checks the saved digest before sending the task. If the configured model changed, reopen the role setting before drafting new work. Review visual tasks through their selected vision worker.

Windows Chrome at 390 CSS pixels selected a model for the NPC Writer. Two fixture model instances received the questions drafted for them, and an unbound role and another project used the Studio default. The test also covers a named assignment, the Producer’s leadership task, model drift before dispatch and persistence. Live inference from this role selection and native Omarchy verification remain open. [Specialist model tests](../test/specialist-conversations.test.mjs)

### Project tool search

**Project tools** searches public GitHub repositories and saves the result set with the project. A live request for `godot testing framework` returned eight repositories, including gdUnit4 and gdUnit3. Each result carries GitHub’s repository metadata and the link you can open to verify compatibility, licensing and installation requirements. The search field is public. The separate comparison question, project brief and design records stay in Studio and its configured local models. [GitHub repository search API](https://docs.github.com/en/rest/search/search?apiVersion=2022-11-28#search-repositories)

With the project's local **Plan** scope, start the two-specialist comparison from a saved search. The draft records the selected repositories and current project context. Each role uses its configured local model and project guides. The second role receives the first handoff and reviews the same candidates. The browser test covers a phone-width search and private review with fixture models, including a failed search, project isolation, explicit start in Scoped YOLO, persistence and saving a handoff to Library. A Windows rehearsal with live search and local inference is recorded below. Native Omarchy verification remains open. [Project tool search tests](../test/tool-search.test.mjs)

### Tool search plans from Canvas

The Tool Research Specialist can read a saved Canvas brief and suggest up to three public GitHub searches with a private reason for each. The mission records the brief, the current game design when available, and the specialist’s configured model selection and guides. Suggestions appear in the mission and its Canvas handoff. Opening a suggestion fills the **Public search keywords** field. The creator can edit it before submitting.

The fixture checks both mission modes, rejects a stale scope and cross-project or unfinished plan links, and confirms repeated form submission reuses the same mission. A 390-pixel Chrome session opened a suggestion, edited the keywords and submitted the resulting search. The test connector saw no request until submission, and the captured request contained the edited keywords and public filters. The private brief and rationale stayed in Studio and its fixture model. [Tool search plan tests](../test/tool-search.test.mjs)

Enable **Suggest tool searches for new Canvas briefs** in the project's execution scope to create and link one local planning mission as each new brief is saved. The brief and its linked mission are saved together. A repeated submission reuses the existing brief and mission. The test enables the setting and posts from 390-pixel Chrome, verifies that replacing the scope holds an old draft and an undispatched ready mission, and checks that the current Scoped YOLO mission completes with a fixture model. It also reopens Studio and follows the saved link. The GitHub test connector receives zero calls from the automatic workflow. [Automatic tool search plan tests](../test/tool-search.test.mjs)

On December 6, 2026, Windows and Qwen3 4B Instruct 2507 in a temporary LM Studio loopback session generated three tool search suggestions for a synthetic Godot brief. Opening a suggestion made zero GitHub requests. Submitting the edited query `godot testing framework` returned eight public repositories. The Tool Research Specialist compared gdUnit4 and gdUnit3. The Independent Evidence Reviewer recommended evaluating gdUnit4 first, and Studio saved that report to Library. This was a recommendation from the saved repository metadata. Native Omarchy verification remains open. [LM Studio loopback server](https://lmstudio.ai/docs/cli/serve/server-start)

### Revision review councils

On 2026-12-05, an authenticated Studio run on Ubuntu under WSL attached a real FFmpeg MP4 to an original film revision and reproduced its SHA-256 before running the council. The installed `qwen2.5:7b` model produced both evidence readings in separate calls and left unsupported criteria unrated. The Improvement Council proposed two alternatives, and the selected option became a draft linked to the exact film revision. Publication still required the creator's acceptance. Automated checks cover identical first-reading packets, exclusion of feedback from other versions, tampered web exports, the current audience note snapshot, and scoped improvement drafts. The judges read owner observations and recorded checks, including [browser QA mission results](#browser-qa-missions). Live model-driven gameplay remains open.

For a revision with managed desktop startup reports, Studio verifies the package again when drafting the council. Both judges and the Improvement Council receive the same saved check outcomes for that package, including the target, expected log line and exit result. From the council page or mission evidence, open the original task for the full report. The judges can cite startup checks for stability of the recorded run. Creator observations and other tests cover the remaining rubric criteria.

Windows Chrome at 390 CSS pixels checked the original task link and drafted a council for a packaged player. Native Windows and Ubuntu WSL recorded a failed and a passing assertion for the same package. The test confirmed that all three local model requests received both reports, that a rebuilt revision received only its own report, and that Studio rejected changed package bytes. [Desktop council verification](../test/network-startup.test.mjs)

#### Automatic revision reviews

With **Review new revisions automatically** enabled, Studio records new revisions under the current execution scope. The local worker checks the saved evidence once per revision and drafts the council in Mission approval mode or queues it in Scoped YOLO. The revision page and Canvas show progress or a reason the evidence needs attention. External links without recorded evidence can use the manual council with creator observations.

Automatic judges use the saved test evidence for ratings and treat revision notes as context. They leave unsupported criteria unrated. If the local model or an improvement specialist is unavailable, Studio keeps the review pending. A scope change holds work created under the previous authority. The creator chooses to draft a proposed improvement and separately decides whether to accept or publish the revision.

The rehearsal used a saved browser build in Mission approval mode and a native FFmpeg clip in Scoped YOLO. Phone-width Chrome saved the policy. The tests check duplicate scheduling, a model outage, changed artifact bytes, scope replacement, the artifact hash in each judge packet and the publication gate. Specialist replies used fixtures. Native Omarchy verification remains open. [Automatic review test](../test/review-council.test.mjs)

### Revision comparisons

The comparison keeps the exact baseline and candidate revision IDs, the shared criterion, and the creator's verdict and observations. Browser builds use independent private players. Film previews play their saved video and caption tracks. For external or native builds, the page links to the revision's destination and evidence. A linked mission can show recorded model provenance. The two most recent completed comparisons involving the selected revision accompany a new Council mission as creator observations.

### Shared browser playtests

One reviewed mission can run the same steps and browser profile on both saved revisions in a comparison. Each job verifies the exact build and runs in a fresh browser context. Accessible control names allow the same steps to target two builds with different HTML IDs. The comparison keeps both reports and leaves the verdict to the creator. A failed report can become a Workbench finding.

Windows Chrome ran a 15-step phone-profile check on two separate *Beacon Lock* builds from the same approved LM Studio brief. The Qwen2.5 baseline passed six steps, then failed to restore the signal on the third press. The Qwen3 candidate passed all 15, including Restart and the second three-press sequence. Studio recorded the reports independently, saved the baseline failure as a finding, and served the separately accepted candidate bytes in the local catalog. [Live model trial and comparison test](../test/model-trial.test.mjs)

On December 5, 2026, Windows Chrome played both private *Tide Gate* builds side by side. In the baseline, Inspect reported that the gate was shut. In the candidate, Inspect revealed the clue. At 390 CSS pixels the same two builds stacked, and the creator recorded the verdict. Both judges received the exact pair, criterion and verdict in fixture model calls. A separate Chrome check loaded two private film previews, including a cut rendered with native FFmpeg and its saved captions. Tests check project isolation, persistence, repeat submissions and the independent acceptance gate. Physical phone access and native Omarchy acceptance remain open. [Council and browser checks](../test/review-council.test.mjs) · [Film comparison checks](../test/content.test.mjs)

### Comparison video exports

An approved render mission can combine two saved revision previews or selected Library video versions into a labeled private MP4. Studio records the exact variants, sources, trim and audio selection. The output can be downloaded directly, pinned to Library for Content Studio, or separately approved for a published revision's press kit.

On December 5, 2026, native FFmpeg rendered a 1280 × 720 side-by-side comparison with baseline audio and a muted 720 × 1280 stacked comparison from two pinned videos. Tests decoded both layouts to check the source positions and visible labels, verified the selected audio, and rejected a source changed after drafting. Chrome at 390 CSS pixels played the saved vertical MP4. The same bytes passed through Library and the approved press kit. Native Omarchy desktop acceptance remains open. [Render and press-kit checks](../test/content.test.mjs) · [FFmpeg video filters](https://ffmpeg.org/ffmpeg-filters.html#Video-Filters)

### Gameplay footage

The private browser player records the current tab through Chromium Region Capture and crops to the game before recording. The footage page also accepts an uploaded MP4 or WebM for a saved revision. Studio verifies and normalizes the clip to private MP4, records its source revision and pins the result to Library.

On December 5, 2026, a local Windows Chrome test used real tab capture and changed the relay's state while recording. Native FFmpeg decoded the cropped game's colors before and after the action. At 390 CSS pixels a separate browser session uploaded an MP4 for a native revision and retained its audio. The recording and uploaded clip then supplied both sides of an approved comparison render. Tests cover sign-in, origin checks, project isolation, malformed and overlong clips, duplicate uploads and temporary file cleanup. Physical phone and native Omarchy desktop capture remain open. [Gameplay footage tests](../test/gameplay-footage.test.mjs) · [Chrome Region Capture](https://developer.chrome.com/docs/web-platform/region-capture)

### Desktop game window capture

The private Gameplay footage page can record a game window selected by the creator. Studio checks the window surface, records picture for up to 25 seconds, and holds the clip locally for preview. Saving it normalizes the video and links the private Library version to the selected revision. The saved clip can be used in a cut or comparison and reviewed from another signed-in device.

On Windows, Godot 4.7.2 exported a graphical *Weather Signal* test build. Chrome recorded the running game window while scripted input sent three pulses and restored the signal. FFmpeg verified different rendered frames before and after the input. The browser test also stopped an attempted full-screen capture before recording started. Run the native proof with `GAMEBRAIN_TEST_GODOT_WINDOW` set to an installed Godot editor with matching Windows export templates and `GAMEBRAIN_TEST_CHROMIUM` set to Chrome. Native Omarchy capture and other engine runs remain open. [Native gameplay capture verification](../test/gameplay-footage.test.mjs)

### Local model prototype trials

Two configured local models can each build a self-contained browser prototype from one saved Canvas brief. Studio freezes the prompt and model identities in a scoped mission and runs the variants independently. Each resulting revision can show its provider, model fingerprint, prompt fingerprint and measured generation time. The creator adds both generated snapshots to revision comparison for playtesting.

On December 5, 2026, one approved mission sent identical messages through the Ollama and Omarchy adapters, saved both responses, and attached them to private revisions. At 390 CSS pixels Chrome pressed Charge in both prototypes and observed different results. A changed model installation blocked generation on a later approved trial. This part used provider fixtures. [Prototype trial test](../test/model-trial.test.mjs)

A live Windows run sent the same *Beacon Lock* brief to Qwen2.5 14B Instruct and Qwen3 4B Instruct 2507 through LM Studio. Both used installed Q4_K_M weights and generated different playable browser files. At 390 CSS pixels, Qwen2.5 restored the signal after four presses, while Qwen3 restored it after the requested three. Both repeated their result after Restart. Studio saved the comparison verdict, accepted and published only the passing revision in the local catalog, and served its exact reviewed bytes. Native-engine model trials and Omarchy acceptance remain open. [Live prototype verification](../test/model-trial.test.mjs)

To repeat the live browser check, set `GAMEBRAIN_TEST_TRIAL_LM_STUDIO_BASELINE` and `GAMEBRAIN_TEST_TRIAL_LM_STUDIO_CANDIDATE` to two loaded instance IDs, `GAMEBRAIN_LM_STUDIO_ORIGIN` to the loopback server, and `GAMEBRAIN_TEST_CHROMIUM` to Chromium. Run `node --test test/model-trial.test.mjs`. The verdict comes from the touch checks on the saved revisions.

### Workbench findings

On 2026-12-05, Windows Chrome at a 390-pixel viewport played a fresh Three.js build of *Weather Signal* in the sandboxed Studio player. After pressing Pulse on the wrong channel, the browser captured the game’s rendered view, saved it with observations on Playtest A, and opened a follow-up draft linked to that finding. The same cue reproduced on the unchanged Playtest B fixture and was recorded as still reproducible. A separate Chrome check sought to 0.600 seconds in a saved FFmpeg MP4 and preserved that frame and timestamp on the screening revision. Tests on Windows and Ubuntu under WSL cover screenshot privacy, invalid uploads, cross-project isolation, scoped drafts, retest history and version-bound council inputs. That browser test used a manual retest and a draft follow-up.

### Audience feedback to Workbench

A visitor can submit a private note about a published game, film or other release, with a feedback type and optional steps, location and expectation. The creator can turn that report into a Workbench finding on the exact revision it describes. The private finding links back to the original feedback. It can start a scoped mission draft or track a retest on a later revision.

The HTTP regression posted friction feedback to an older release while a newer revision was live. An authenticated creator saved the finding, checked that a retry returned the same record, drafted a QA follow-up that held for approval in Scoped YOLO, and recorded a retest on the later revision. The catalog and release exports kept the report private. The same run promoted a plain note after withdrawal and refused cross-project and anonymous conversion. [Workbench regression](../test/workbench.test.mjs)

Windows Chrome at 390 CSS pixels submitted the public form, opened the resulting report through Marketing and saved it as a finding on the original revision without horizontal overflow. A separate automated run built and published the Vite Weather Signal fixture, submitted feedback, and completed a linked Chromium playtest. After a five-step replay passed on an updated build, the test explicitly accepted and published that revision. The original release still opened and its note stayed on the original build. The run used fixture specialist responses. [Browser build and QA regression](../test/browser-build-runner.test.mjs)

#### Private feedback updates

On December 6, 2026, phone-width Windows Chrome opted in to private updates on an earlier *Lighthouse Relay* release. Studio promoted the report to a Workbench finding and sent the reporting account a reply with an exact later release link. The server authorized thread access against the reporting account. A moderation hold suspended the link, and restoration reopened that same release. The tests covered consent, duplicate replies, public data isolation and project boundaries. Ubuntu WSL migrated synthetic schema 48 data to 49 and kept the original anonymous note. In a recovery test, the original account signed in to read its restored thread and reply while mission dispatch stayed held. [Community verification](../test/community.test.mjs) · [Recovery verification](../test/studio-recovery.test.mjs)

### Browser regression retests

A 390-pixel Chrome session saved a failed *Weather Signal* playtest as a Workbench finding. Studio verified and reused the original report’s screenshot. The creator drafted the same five steps and phone profile on later saved revisions. Chromium failed against the unchanged build and passed on a separate Vite build that started on channel 7 and restored the signal after three pulses. The original failure and both retests remained available after reopening Studio. [Browser mission tests](../test/browser-build-runner.test.mjs)

Only replays drafted from the captured report update that finding’s automatic retest history. Manual retests remain available. The tests cover refusal to use a changed screenshot, replay against the baseline or another project, and publication without acceptance. Native Omarchy and physical-phone verification remain open.

### Batch browser retests

Workbench can replay several captured failures against the same later browser revision in one mission. Each task uses the selected finding's original device profile and saved steps, and links its result back even when another check in the batch fails. Studio shows the pass and fail counts, retains the original failures, and keeps release acceptance with the creator.

In Windows Chrome at a 390-pixel viewport, the creator selected two Weather Signal findings. The approved mission replayed the original desktop and phone sequences. The first assertion failed and the second test ran and passed against the same saved build. Both findings displayed their own new report. The test also covers a stale execution scope, duplicate submission, an unrelated project, and Scoped YOLO start. Native Omarchy and a physical phone remain open. [Weather Signal batch regression](../test/browser-build-runner.test.mjs)

### Staged browser retests

On December 5, 2026, an approved mission took an exact source proposal from a failed *Weather Signal* finding, applied it to the staged Vite copy, and replayed the original five steps in Chrome at the saved phone viewport. The candidate started on channel 7 and restored the signal after three pulses. Studio saved the private candidate revision, screenshot and report in Workbench. The original workspace file kept its bytes, and the original report kept its failed result. A newer workspace file stopped a second draft before replay. The tests also refused cross-project access, a mismatched workspace and publication without acceptance. Native Omarchy and a physical phone remain open. [Browser build and playtest tests](../test/browser-build-runner.test.mjs)

### Browser repair loop

One approval or an explicit Scoped YOLO start authorizes local Source Review, Vite and Browser Playtest to work through a fixed failed test. Studio checks the original source fingerprint, builds each proposed replacement in a staged copy, retains the candidate and its report, and gives the next proposal the failed check and previous change. The loop ends on a passing replay, a tool failure, or the configured attempt or time limit. Pause holds future dispatch. An active attempt can finish after the time allowed to start another one.

Phone-width Windows Chrome approved a Weather Signal repair. Real Vite and Chromium recorded a failed first candidate on channel 5 and a passing second candidate on channel 7 using the same five checks. The check paused and resumed dispatch, rejected another attempt after the timeout, stopped at a single-attempt limit, and stopped before test when a different source file changed. A passing replacement entered a separate apply draft. This run used fixture source proposals. [Repair and browser build tests](../test/browser-build-runner.test.mjs)

A separate rehearsal used native Codex CLI 0.146.0 and local Ollama Qwen 2.5 7B, model digest prefix `845dbda0ea48`. The model selected the channel 7 option in the staged copy. Vite 8.4.1 built the private candidate, and Chrome passed all five original phone-profile checks in one attempt. The workspace source matched its original bytes, and publishing the candidate still required acceptance. Live-model multi-attempt behavior, native Omarchy and physical-device acceptance remain open.

#### Godot Web repair

The loop can use a GameBrain Godot Web export as the baseline. Each attempt checks the original source digest, editor version and preset, stages a gameplay change, and runs the original Godot smoke script before export. Chromium then tests the exact candidate and records its result against the original finding.

Phone-width Windows Chrome approved a repair on *Weather Signal* using Godot 4.7.2. The fixture proposals changed the required pulse count to five and then four. The first candidate failed the saved check, and the second passed all 14 steps, including playing the canvas until the signal was restored. The test covered a changed preset, edits to smoke or build settings, and a mismatched editor version. [Godot Web repair tests](../test/godot-web.test.mjs) · [Godot 4.7.2 release](https://github.com/godotengine/godot-builds/releases/tag/4.7.2-stable)

A separate rehearsal used native Codex CLI 0.146.0 and local Qwen 2.5 7B to propose the tuning edit. Source replacements use Ollama's schema-constrained output. When a model reformats a JSON snippet, Studio can anchor a single verified value change to the original text and preserve the file's layout. Godot passed the original project smoke test and exported the candidate, and Chrome passed all 14 original steps. After acceptance, Discover served the exact candidate project pack. Other Godot targets, other engines, native Omarchy and physical-device acceptance remain open. [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs)

### Godot desktop repair

A desktop check stages the project and runs its configured smoke test, exports the selected native preset, and boots the package headlessly. A check that reaches the package and misses the startup marker or expected log line retains its outcome and log on the mission. One approved repair can stage successive proposals against that source fingerprint and editor version. Each attempt replays the same packaged check, and a passing package can enter revision review and SteamPipe preview.

Windows Chrome at phone width drafted a repair for *Weather Signal*. The original package logged three pulses. With fixture proposals, Godot 4.7.2 recorded a failed five-pulse candidate and then passed with four pulses. A separate native Codex and local Qwen 2.5 7B rehearsal also passed the four-pulse check. After acceptance, Studio exported a SteamPipe preview whose launcher matched the reviewed artifact SHA-256. Steamworks upload, graphical desktop playtesting, and native Omarchy acceptance remain open. [Desktop repair tests](../test/godot-desktop-repair.test.mjs)

### Godot Android repair

The approved Android check stages the project, runs the configured smoke test, and exports and verifies a debug APK. The emulator reports the original startup marker and the selected exact log line from the app process. An observed failure can guide a bounded repair mission. Candidates preserve the original check and emulator identity, application ID, and debug signing certificate. A passing candidate can enter revision review as a private APK. Applying a candidate to the project and preparing a release bundle are separate actions. [Android repair tests](../test/godot-android-repair.test.mjs)

On December 5, 2026, native Godot 4.7.2 on Ubuntu under WSL exported and verified signed *Weather Signal* APKs on an Android API 30 x86-64 emulator. The headless preset logged three pulses at baseline. A fixture Source Review specialist proposed five pulses, which failed the original assertion, and then four pulses, which passed. Studio rejected a changed Android API, removed the test installation after each run, and attached the passing APK to private revision review. An independent SHA-256 check and a private byte-range download matched the approved artifact. The selected source file remained unchanged. Graphical replay on the software emulator hit renderer failures. Physical Android, Google Play release, live-model Android repair, and native Omarchy acceptance remain open. [Verification test](../test/godot-android-repair.test.mjs)

### OpenBot mission handoffs

The mission test uses an authenticated Studio session and a separate loopback server that implements the OpenBot Local scripts contract. It approves a three-role mission, receives pending OpenBot prompts and approvals, reopens Studio with an active delivery, resumes polling, then sends the prior reports to the next specialists. A browser check exercised scope and draft setup, approval, pending-request visibility, the completed sequence, and attaching the mission to a revision that entered the review queue. Publication still requires acceptance of that revision and a separate creator action. The reports in these checks are fixtures. A live proof must capture actual work and review from opted-in agents. [OpenBot automation](https://github.com/nightly-labs/openbot/blob/main/docs/automation.md)

On 2026-12-05, a separate compatibility run used the upstream OpenBot `AutomationServer` from v0.84.0 at `921bec8ec3bdad601176c3a0669fb5b24cf48b98`. The listener issued its own local credentials, and Studio listed three opted-in fixture agents while omitting an agent with Local scripts off. An authenticated Studio session authorized Producer → Engineering → QA, displayed a pending request, attached the completed mission to a revision, and refused publication before review. The upstream listener received the prior specialist's report on each handoff. The agent callbacks returned fixture responses, so this evidence covers the upstream HTTP interface. [OpenBot v0.84.0 listener source](https://github.com/nightly-labs/openbot/blob/921bec8ec3bdad601176c3a0669fb5b24cf48b98/src/main/automation-server.ts)

### Native runner readiness

On 2026-12-05, GameBrain opened a local Codex App Server over stdio on Windows with Codex CLI 0.146.0 and on Ubuntu under WSL with native Linux Codex CLI 0.151.0. Both runs selected the supplied workspace and confirmed an ephemeral thread, a read-only sandbox, command network access off, and approvals set to `never`. Both exited before a model turn. This qualifies the readiness probe. [OpenBot source reused by the probe](../third_party/openbot-v0.1.11/README.md)

### Embedded OpenBot specialist teams

On December 5, 2026, an approved Studio mission ran Producer, Game and Story Designer, and Marketing Specialist through three separate native Codex 0.151.0 turns using the reused OpenBot transport. Ollama 0.17.0 served the installed `qwen2.5:7b` model on Ubuntu under WSL. Each downstream task received the previous specialist's saved report. The Marketing report was available as release copy source, and a separate structured tuning mission produced the requested four-pulse proposal. Studio recorded the model digest and transport and removed the transient Codex sessions. The regression also rejected a substituted report and verified that extra tools or instructions from the app server stayed outside the model packet. Live OpenBot desktop agents and native Omarchy model-manager acceptance remain open. [Source attribution](../third_party/openbot-v0.1.11/README.md) · [Specialist mission verification](../test/openbot-text.test.mjs)

On Windows, Codex CLI 0.146.0 and the installed Qwen3 4B Instruct 2507 model in LM Studio repeated the three approved specialist turns and the four-pulse Godot tuning proposal. The producer and designer reports reached the next specialist. Studio linked the mission to a saved Relay browser export. A 390-pixel Chrome session restored the signal in private review. After local publication, the share kit remained unavailable until the creator approved the Marketing Specialist's exact report. The exported kit then carried that report and revision label, and the player served the reviewed file bytes. The check ran in a temporary loopback Studio. The separate OpenBot desktop agent integration and native Omarchy acceptance remain open. [Live team and release verification](../test/openbot-text.test.mjs)

To repeat the Windows check, set `GAMEBRAIN_TEST_OPENBOT_LM_STUDIO_MODEL` to the loaded instance ID and `GAMEBRAIN_LM_STUDIO_ORIGIN` to its loopback origin. Set `GAMEBRAIN_TEST_CODEX_EXECUTABLE` if the native Codex executable needs an explicit path and `GAMEBRAIN_TEST_CHROMIUM` to run the browser playtest. Run `node --test test/openbot-text.test.mjs`. [LM Studio load command](https://lmstudio.ai/docs/cli/local-models/load)

### Embedded source review

On December 5, 2026, native Linux Codex CLI 0.151.0 used the embedded OpenBot transport to complete an approved source review of a small GDScript puzzle on Ubuntu under WSL. Ollama 0.17.0 served the installed `qwen2.5:7b` model. The local request check captured one packet with the selected source, the review question and the linked text finding. The packet excluded tools and credentials. The report correctly described the channel wrap and appeared on the mission, Canvas, and finding history. Windows and Linux fixtures also check project isolation, changed file and model digests, unexpected tool activity and mismatched turn IDs. The selected source bytes were preserved. Native Omarchy desktop acceptance remains open. [Codex App Server protocol](https://developers.openai.com/codex/app-server) · [Ollama Responses compatibility](https://docs.ollama.com/api/openai-compatibility)

### Approved source changes

On December 5, 2026, the native Studio service on Ubuntu under WSL sent a *Weather Signal* Workbench finding and its selected HTML file to the local Codex and Ollama specialist. An approved proposal became a separate apply mission. Studio verified the original digest and applied the exact reviewed replacement. Vite built a new private revision linked to that mission. Chrome at a 390-pixel viewport verified that the baseline lost a pulse on channel 3, while the revised game started on channel 7 and restored the signal after three pulses. The retest was saved against the original finding and the revised build. [Weather Signal fixture](../fixtures/three/weather-signal/index.html)

The native Linux automated proof also applied a proposed JavaScript replacement and exercised the updated channel function. Windows and Linux fixtures reject ambiguous edits, preserve line endings and the UTF-8 byte-order mark, and keep the original bytes when a syntax check fails or an editor changes the file after the proposal. The apply worker supports one exact replacement in a selected text file. JavaScript and JSON get a syntax check before replacement. Broader editor operations and native Omarchy acceptance remain open. [Source change integration tests](../test/source-review.test.mjs)

### Undo a reviewed source edit

On a completed Source Review apply task, open **Undo this edit**, give a reason and authorize the draft. The mission shows the applied text, the text to restore and both file digests. The local worker checks the applied file and restores the exact original bytes. If the file has changed, it stops and leaves the newer bytes in place. The undo points back to the original task and Workbench finding, and can supply a new private Vite build. Saved builds and Discover publications keep their own revision history.

The source review tests exercise approval, cross-project access, changed files, repeat execution, deletions, repeated text, UTF-8 byte-order marks and CRLF. The roundtable test rebuilds *Weather Signal* after undo and plays both the restored private source build and the earlier published repair in phone-width Chrome. [Source undo verification](../test/source-review.test.mjs) · [Rebuild and playback verification](../test/roundtable-web.test.mjs)
