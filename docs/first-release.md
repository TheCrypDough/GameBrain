# GameBrain first-release evidence matrix

Founder scope confirmed 2026-12-04. The first release is meant to demonstrate building, testing, improving, shipping and marketing across games, film and other content. Engine compatibility and distribution are qualified separately for each tool, target and version.

GameBrain has one public discovery site for games, films and other content. A release can offer browser play, a watch or screening destination, a storefront, or an authorized download. Creators can share listings to people, social channels and platforms and export the release or associated promotional assets. Connections that post on an external account require the relevant authorization.

See [Production connections](production-connections.md) for the requested host, current engine versions, named creative providers and their remaining qualification work.

## Studio and integrations

### Panels and sprites

Use **Content Studio → Panels and sprites** in a game or a film. The quickest round trip starts with Wick, a little night courier. Everything here runs on the Studio host. Enable `GAMEBRAIN_LOCAL_FFMPEG=1` with FFmpeg and ffprobe available to make files. You can explore the grid and action controls in a compatible browser before building.

**Try the four-shot film.** Each window of the example shows three seconds at 24 fps. Save the 2 × 2 grid, confirm rights, extract, then watch each window without the others. Mark the shots you want to keep and write down what worked. Keep all four at full length in order for the optional music and effects. **Make a film cut** opens an editable 12-second timeline. Try lowering the score or trimming the effects, then render a private preview and listen at the mailbox. The source grid and separate shots stay silent. The two example WAVs also stay pinned for reuse. Reopening the same selection returns to your edited timeline, including after a change to a review note.

**Use your own footage.** Pin one MP4 or WebM in the project. A grid works best when the cells stay aligned. Pick 2 to 9 panels, check edge padding and gaps in pixels, give each shot its own first frame and excluded end, then set the order. The first source frame is zero. The clock samples the source at the chosen rate. Verify each shot against the original, especially with variable frame rates. Common quarter-turn phone videos use the displayed orientation. Cells use whole pixels and the even dimensions required here for H.264. This can lose a pixel along an edge. Each panel can span up to 30 seconds within the processing budget. Film cuts require at least a tenth of a second per shot and currently render at 24 or 30 fps. Keep native-rate clips by downloading them directly. The download includes only kept pictures plus a frame map and credits. The original mixed soundtrack stays on the donor.

Record spend including retries in one unit. Compare cost per second of **kept** footage against separate renders of similar quality. A nine-cell grid is only useful when its smaller pictures hold up and the action works. Review bleed, detail and timing before drawing a conclusion about cost.

**Try Wick’s sprite sheet.** Inspect the 16 poses, preview each action and watch the pivot when a loop repeats. Change a range, speed or pivot and save a new version. For your own work, choose a PNG or JPEG grid, or sample a sequence from video with a first frame and a stride. At 24 fps, a stride of two samples 12 poses per second. Make up to 64 cells. Keep alpha or remove a simple background. Check for missing actions, unused cells and edges that jump when tiled. The edge score measures pixel disagreement and cannot tell whether motion is convincing.

After review, download the kept atlas, extract the ZIP and open `preview.html` offline. In Godot 4, import `project.godot`. Inspect `animations.tres` for the [SpriteFrames](https://docs.godotengine.org/en/stable/classes/class_spriteframes.html) and [AtlasTexture](https://docs.godotengine.org/en/stable/classes/class_atlastexture.html) regions. The PNG and `frames.json` also work as source material for other engines. No Unity or Unreal project is created by this export.

The local [FFmpeg crop filter](https://ffmpeg.org/ffmpeg-filters.html#crop) uses the saved cell bounds. Project pins, source identity and review selection are rechecked before export. Only derived layout facts are suggested to the appropriate Canvas crew for review. Open the draft, inspect the recipients and decide what to send. Keep private notes out of credit and label fields. Back up the Studio database and managed Library together. Schema 117 adds sheet layouts, outputs, picks, example sound links, film cut links and versioned crew discussions.

### Edit recordings

In **Content Studio → Edit recordings**, use a film take, a gameplay capture or a screen recording pinned in the project Library. Pick MP4 or WebM. A saved [camera guide](#camera-moves) also works. All changes refer to a primary frame clock of 24, 25, 30, 48, 50 or 60 fps. The first frame is zero. The end is the first frame left out. At 24 fps, 48–72 selects one second starting two seconds in.

1. Choose a title and frame rate. Use **Full recording** or enter your first and last boundaries. Keep up to one hour. The timeline shows picture changes, removals and muted intervals. Browser playback is a rehearsal. Unsupported browser codecs may still work on a configured FFmpeg host.
2. Choose **Sync screen, microphone and music**. Align the same event on both recordings. A clap on primary frame 72 and screen frame 48 needs a screen offset of −24. Select the first and last frames of a demonstration, then choose **Show screen** or **Screen + presenter**. A WAV or MP3 microphone replaces primary sound. A separate bed follows picture cuts. To delay speech, mute the gap before the microphone starts.
3. Choose **Add or correct timed text**. Paste plain SRT, WebVTT or one interval per line such as `0.50 1.20 Turn left.` An imported phrase stays one interval. With [local Whisper](https://github.com/SYSTRAN/faster-whisper) configured, **Transcribe locally** listens to the selected microphone or primary recording on this host. Check the draft before applying. Recognition can miss words. Changing the recorded speaker or its offset calls for checking the transcript again.
4. Tap a word to cut its interval or mark a range and write down the reason. Tap again or restore the corresponding decision. Compare with **Original**. Check highlighted changes such as cutting a number, dropping a negation or splitting a phrase. This is a limited English heuristic. Captions omit incomplete and silent words. The source and saved versions stay intact.
5. **Save three short edits** creates independent, linked windows on a saved version. These use the first speech, a picture transition and the end when available. Review the boundaries. **Review timing with Editing and Sound** opens the exact saved version in Canvas. Drafting a question lists track choices and timing without files, transcript or private notes. You choose what to send.
6. Check the source permissions, then render an MP4 locally. FFmpeg produces 1280 × 720 or 720 × 1280, with the full picture fitted inside the frame and stereo at 48 kHz. Next, save a revision and render it. Switch between A and B at the same source instant, or loop three seconds. An absent source frame is reported. Record a preference with the changed range and reason. You can [teach the crew](#decide-what-to-teach-the-crew) a rule later. This is creator feedback. Independent QA and release remain separate.
7. **Start film cut** reuses this exact rendered movie with its mix. Review the caption language. Tracks beyond the film editor’s 24,000-character limit travel separately as WebVTT. Film preview rates remain 24 or 30 fps. The original MP4 keeps the chosen rate.

**Download edit ZIP** includes full originals, including unused footage and any embedded metadata. Keep it private. The JSON keeps decisions, removed words, offsets, levels and rights. The [Final Cut Pro XML](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/FinalCutPro_XML/Topics/Topics.html) assembly uses the sequence clock and separate lanes for inset, picture and audio. A synthetic round trip through [OpenTimelineIO’s FCP adapter](https://github.com/OpenTimelineIO/otio-fcp-adapter) checked the cut points. Check media relinking, frame conversion, channel routing, levels and inset placement in the receiving editor against the rendered MP4. A finished external conform remains unverified.

Set `GAMEBRAIN_LOCAL_FFMPEG=1` on the Studio host to enable rendering. Set `GAMEBRAIN_WHISPER_PYTHON` and `GAMEBRAIN_WHISPER_MODEL` to a compatible interpreter and local model directory for optional transcription. Source intervals and [FFmpeg timeline expressions](https://ffmpeg.org/ffmpeg-filters.html#Timeline-editing) use primary timestamps so a delayed second recording stays aligned. Run [the recording tests](../test/edit-recordings.test.mjs) with `GAMEBRAIN_TEST_FFMPEG=1` and `GAMEBRAIN_TEST_CHROMIUM` pointing to Chrome. Optional speech tests also take `GAMEBRAIN_TEST_WHISPER_PYTHON`, `GAMEBRAIN_TEST_WHISPER_MODEL` and a short spoken WAV at `GAMEBRAIN_TEST_WHISPER_AUDIO`. Schema 116 stores decisions and version links. Back up the database and managed Library together.

### Decide what to teach the crew

A choice between two cuts belongs to that pair. If you want it to influence later work, save a separate [project decision](#project-decisions).

1. In [Hear two cuts](#hear-two-cuts), listen for the first chime and choose **Review this change**. The link appears when a marked frame survives in both renders, one version directly revises the other and picture or sound settings changed at that frame. You can also start in **Edit recordings** after rendering both versions.
2. Pick a changed source range. Ranges here include both frame numbers and begin counting at zero. On either player, use **Mark this frame** to select the moment and its range. You can also enter a **Source frame** within the range. Leave it blank to use the first frame. For the chime, use 44. Choose A, B or **Try again** and write what you noticed. **Keep my review** stores that feedback privately. Stop here for a one-time correction.
3. Choose **Decide what to teach the crew**. Compare the same moment on both players. Source frame 44 appears at edit frames 44 and 36. A removed frame has no substitute. The original frame note, drawing and review stay on their own versions.
4. Give the decision a title, choose **Accepted** or **Rejected**, then explain the direction and why. For example, accept “Let the box answer the knock on the flash” because “The player should know which action made it light up.” Only enter text suitable for the crew. **Record decision** saves these fields without starting a mission or releasing anything.
5. **Original edit review** in the history returns to that pair. You can revise the decision there or ask the Editor or Sound Effects Designer how to test it. New lead reviews and specialist work can use up to eight recent current decisions. A blind recording review omits them. Earlier missions keep the decisions they started with.

Open **How do I check the gap?** on a recent, accepted frame delay. Ask the Editor or Sound Effects Designer “Give me the approved frame count and one quick check.” For a single short rule, the specialist can pick a method and Studio repeats the direction you wrote. For a target frame, give the start too. Seven frames after edit frame 44 gives frame 51. To check the actual edit, subtract the first visible flash frame from the start of the chime in the waveform. Read both on the same timeline without moving either clip.

Schema 158 adds an optional source frame and a link from the decision to the review. It leaves existing feedback private. Save a [Studio backup](#verified-studio-backup-and-restore) before upgrading. Return to the previous build using its stopped, pre-upgrade backup and matching media. [Recording and decision tests](../test/edit-recordings.test.mjs)

### Ask the crew about a specific edit

From a saved recording, open **Review timing with Editing and Sound**. The Editor and Sound Effects Designer share one moment. The first join across a cut takes priority, followed by the first visible label, a change in picture or sound, then the opening. Removing frames 24 through 47 puts the next retained source frame, 48, at edit frame 24. Both specialists see those numbers. Check their advice against the footage yourself.

Choose **Preview the standard questions** to see the shared facts and each assignment. When you ask for separate replies using the standard recording, frame or cover questions, each named specialist receives the shared facts and their own part. The Editor suggests a picture check and Sound suggests a listening test. The two frame questions name the same **Replay cue** frame even if a trim changed its number. A mark tells the crew where you drew on the picture. You judge what you actually see and hear. For a cover, the team can suggest a viewing test without seeing the artwork.

Edit the wording to send the entire message to your chosen recipients. Asking for a led handoff keeps the full question together. A team comparison gives the Main Studio Agent the complete question and the replies. Check the proposed work before authorizing it.

New Canvas questions linked to a Studio item, camera frame, reference set or recording use the project type and text you choose. The assigned models and built-in role skills still apply. The project name, pitch, design document, saved decisions and Library guides stay out of this review. The same applies to follow-ups on the linked discussion. A reply you select can include details its author already supplied. Review the text before sending it. Start a fresh question outside the review to use project background. Existing queued requests keep their original context.

### On-screen labels

In **Content Studio → Edit recordings**, pause on a speaker, a new location or a game objective. Open **On-screen labels**. A label becomes part of the rendered picture. Keep spoken dialogue in the separate caption track.

1. Type a name and an optional detail. **Editorial** puts the detail above a serif title. **Signal** puts the main instruction first. Try “Bell Hill” with “Flight control” or “Find the first buoy” with “Rescue run”.
2. Check the placement over the current frame. Try **Middle left** if a score occupies the top and controls sit below. Check the inset and subtitles, too. A browser that cannot decode a frame shows a neutral backdrop. The placement preview shows the settled position, even when the playhead is outside the label.
3. Choose **Still** or **Slide in**. **Start here** sets up to three seconds from the playhead. Adjust the two boundaries on the source clock. The end is the first excluded frame. Use **Place label**, then **Play edit** to see it in motion. **Original** hides labels.
4. **Show** returns to the first visible frame. **Reuse look** carries the style, position and entrance to the playhead, leaving the wording blank. Use up to twelve nonoverlapping labels. Change or remove any of them and **Undo** to go back. Finish or discard open drafts before saving.
5. A trim shortens a label with the footage. Cutting a whole label leaves it in the list as **Outside cut**. Restore the frames to see it again. If a label is the review cue, **Review timing with Editing and Sound** asks the Editor for a readability test. The standard question gives the position and duration without the name or detail.

**Save PNG** downloads just the transparent artwork at output scale. A local movie render uses the same drawing and timing code with a separate browser profile, installed fonts and FFmpeg. Set `GAMEBRAIN_LOCAL_FFMPEG=1` and, if needed, `GAMEBRAIN_BROWSER_EXECUTABLE` to an absolute path to Chrome or Chromium on the host. Use the original fonts or inspect fallback glyphs on the destination system. In the private ZIP, `settings.labels` includes all wording, even outside the current cut. The `onScreen` list maps visible label indices to edit frames. To finish in another editor, add the PNGs over the imported XML and redo their entrances.

### Check left and right

Voice in one ear? In **Edit recordings**, save the edit and pause on a spoken line. With local FFmpeg enabled, open **Check left and right → Load sound here**. It samples up to four seconds of the recorded stereo input around that frame. The sample follows microphone sync and stops at a cut or mute. It leaves out the separate music bed and ignores gain and prior channel choices.

1. Use headphones. Play **As recorded**, **Left in both** and **Right in both**. Moving the playhead clears the sample. A quiet side may hold a second speaker or a sound cue. Listen in several places. If a side is silent here, find an audible example before choosing it.
2. For a single microphone on the left, choose **Use left in both**. That copies the left input to both ears throughout this draft, dropping the right. It also changes music recorded into that input. A separate bed stays stereo. Use **Play edit** to check the mix. **Original** plays the primary recording on its own.
3. Choose **Restore original channels** or **Undo** to back out. Saving a new version keeps the earlier mix. Changing the speech source resets the choice. Check the transcript against the selected side. Local transcription listens to the whole recorded input.
4. On a saved version, **Review timing with Editing and Sound** lets you ask what the unused side might contain. The standard question includes the side and timing. The crew gets no audio. Render and compare both versions before sharing.

The bars show average level (RMS) over this excerpt. The numbers below show peaks. A difference of 18 dB or more between rounded averages prompts a closer listen. If both are below −48 dBFS, try another line. Neither measurement identifies a voice. Mono already plays in both ears. For more than two channels, prepare a stereo pair first.

The [browser preview](https://developer.mozilla.org/en-US/docs/Web/API/ChannelSplitterNode) and [local render](https://ffmpeg.org/ffmpeg-filters.html#Remapping-examples) copy one channel without adding the two. In an edit ZIP, check `micChannel` in `decisions.json`. An absent selection means the original channels. Reapply that choice in an external editor after importing XML, then compare with the rendered MP4.

### Hear a shorter pause

In **Edit recordings**, save a video with timed words or captions. With local FFmpeg available, **Hear a shorter pause** appears under Transcript when two adjacent phrases leave a gap of 0.75 to 8 seconds within one audible clip. The suggestion stays off if an existing edit, muted section or the edge of the recording window interrupts the pair. A pause can carry meaning, footsteps or a musical beat.

1. Choose a gap and **Show in video** to see the action. **Load this pause** prepares up to ten seconds of the saved speech and music mix locally. No new Library item is made.
2. Listen to **A · Current** and **B · Shorter**. The two lines on the waveform mark the proposed removal. A peak of −30 dBFS or louder in either channel prompts a closer listen. This threshold can flag a sound. Only you can judge whether it matters.
3. Change how much time to keep on each side. Quick keeps at least ⅛ second, Natural ¼ and Roomy ½. Durations round up to whole frames. At 24 fps, shortening a 26-frame gap with Natural keeps six frames on each side and removes 14 in the middle.
4. Choose **Use shorter pause** to add one picture and sound cut to the draft. Check the action, then undo or save a new version. The final render re-encodes the mix. Compare it before approving. Changing the edit invalidates the saved audio preview.

### Hear two cuts

Run `npm run tour -- --media` with FFmpeg and ffprobe available. Choose **Hear two cuts** under **Special delivery**. The tour makes a private project called *The last chime* using the courier’s final shot, score and sound effects. Creating the first pair takes a few seconds. No footage, upload or model account is needed.

1. Use **Replay cue** under the marked picture. Watch the letter box light up and listen for the first glass note. Now replay the other picture. Which feels more like an answer?
2. In v1 the light appears on frame 44. The high chime follows on 51, about 0.29 seconds later. In v2 the opening is eight frames shorter. Flash and chime meet on frame 36. The two pictures use the same source moment.
3. Choose **Review this change** to [record a preference at frame 44](#decide-what-to-teach-the-crew), or close the pair. Use **Edit note** to keep your direction, **Check another cut** to listen again or **Draft a crew question** to see how Editing and Sound divide the review. The tour leaves automatic missions off. You decide when the note is done.
4. Open **Hear two cuts** again to return to the latest pass. The two renders stay in the tour Library. Your normal Studio and the four-panel exercise are separate.

### Frame notes

Open **Content Studio → Frame notes** in a film or game and pick a pinned video. You can also choose **Draw a frame note** below a rendered recording or on a paused walkthrough.

1. Pause at the change. Try **Replay cue** to hear a second either side and come back to this frame. Use **−1**, **+1** or the frame field to adjust. Frame notes start at 0. Film’s first picture is frame 1 on its display.
2. Tap the picture for a point or drag a shape. With the picture focused, use the arrow keys and Enter to start and finish. Shift moves faster. Add a sentence about what to change and choose **Save note**. Each save keeps the previous pass. Choose **Edit note**, **Mark done** or **Reopen** as you work.
3. For a rendered recording, follow **Source frame** to check the original moment. A cut removing frames 48 through 71 puts edit frame 80 on source frame 104. In a walkthrough, **Open frame in Film** takes you back to the matching picture and position.
4. Use **Set as crew focus** if needed, then **Draft a crew question**. Check the Editor and Sound Effects Designer’s brief before you send it. The draft includes timing, topic, status and approximate area. The correction text, strokes and video stay private. Reopen the marked frame from Canvas.
5. After rendering another version of a recording, choose a saved note and **Check another cut**. Play each version in turn. **Close** returns to your correction. **Open v2** (or the version you select) goes to the second cut, where you can make a new note. The original text, drawing and open or done status stay on their own pass.

The comparison needs two pinned Studio renders from the same edit history. A separate copy or matching filename does not establish a shared timeline. Studio uses the marked instant, even for a note about a longer range. For example, at 24 fps, a mark on frame 80 after removing source frames 48–71 points to source frame 104. In a version starting at frame 12 and removing 24–47, that moment lands on frame 68. The source clock counts time at the edit rate. An original camera counter can differ on variable-rate footage.

If the new cut removed the frame, **Replay join** lets you hear across the gap where footage survives on both sides. A trim off the beginning or end has no join. Studio never moves your drawing to a nearby picture or decides that a change fixed the issue.

Recording and walkthrough renders supply their own clock. For other video, choose the review frame rate before saving. This is a time grid. Check variable-rate footage by eye and ear. A saved pass stays with this project, exact Library version and clock. A newer save in another window blocks overwriting it. Download the unsaved pass before reopening.

**Exchange notes** downloads text or [Vibe Note v1](reference-study.md#editing-a-film-or-a-gameplay-capture) video JSON. The JSON contains all saved corrections, normalized marks, status and a video fingerprint. Review it before sharing. It omits the filename, footage and author. Preview incoming notes on the intended movie and tick only those you want. A different GameBrain fingerprint stops import. Check the version yourself if it is absent. Other cuts, conflicting IDs and invalid times stay out. Unsupported marks, quotes, reference images, style instructions and author details do not transfer. A pass holds up to 100 notes and 512 KiB of saved data.

Director review still uses its original snapshot digest, revision, placement and frame offset. A Vibe file carries no Director placement. Never assign a note to a later use of the same shot by matching its time or title.

#### Save a cover still

With local FFmpeg enabled, pause a pinned MP4 or WebM on the latest pass and choose **Try as cover**. The host decodes the picture at the selected time. Check it before saving, especially for a phone recording with changing frame rates. Dismiss the preview to return to that frame. Finish or discard an open correction first.

**Save still** pins a PNG in this project. The video’s credit, source URL and usage terms come with it. Review drawings, correction text and audio stay out. A second save at the same time on the same review clock reuses the exact image. If you chose a different time, Studio asks for the corresponding preview even when the pictures look identical.

Pick another moment in this session, then choose [**Compare covers**](#compare-covers). The last four distinct stills you picked on the page can start the comparison. Pins survive a reload. The draft comparison stays local to the page until you choose and save. On a saved choice, **Watch frame in context** returns to the original when the movie is pinned and the review clock still matches. Use **Review artwork** to inspect a single pin. Saving the still gives no new rights and leaves release decisions with you.

Use a video up to one hour, 16 megapixels and 8,192 pixels per edge. Studio preserves orientation, fits the longer edge within 1,280 pixels and limits the picture to 921,600 pixels. Smaller pictures stay at source size. If the host cannot confirm the picture size, timing or original file, check the source or render a shorter clip first.

### Shot references

Open **Content Studio → Shot references** in a film, video or game. Starting on a saved storyboard shot keeps its exact placement, including when the shot later moves. Starting from **Camera moves** also picks up that version’s pinned guide and Blender scene. Choosing a path in the editor sets the frame shape and timing.

1. Start from an action, a template or an existing set. An empty slot lets you save the intent before finding the file. Pin files to the project through the Library and choose **Refresh pins** in the picker.
2. Select each slot and say what the file controls. A motion clip might supply camera speed while a photo supplies the coat. Choose which reference replaces a stand-in. Spell out left and right, exclusions and any timed ranges. Count frames from zero and include both endpoints.
3. Move one file earlier. The set keeps one overall order and numbers images, videos and audio separately. Review how the tags change with the order. Studio follows the [Higgsfield reference conventions](https://higgsfield.ai/enterprise-help-center/platform/seedance-prompt-guides) for the written direction. Check the target model’s file and duration limits separately.
4. **Review with the crew** prepares an editable question with role names, file order, timing and gap count. A Continuity Editor or Asset Librarian works with the Asset Rights Specialist. The draft omits file contents, identifiers, personal directions and titles. Check the usual project context and model choices before sending. The private discussion keeps its version link.
5. Check the actual files, directions, use rights and any likeness or voice permission. A missing credit or rights statement can be added for this use. Existing Library statements remain intact. **Approve for local use** verifies the selected files and records the creator’s decision. New versions need fresh review. An unpinned file or a changed digest blocks download.

The private ZIP contains numbered copies, credit and rights fields, shot timing, direction text and the camera samples when present. Embedded metadata in the originals is preserved. **Withdraw approval** stops new downloads of that version. It cannot recall earlier copies. No files are sent to a provider. The existing automated Higgsfield generation path is text-only. An ordered set does not demonstrate a particular model’s acceptance of its files, a rig, a camera solve or a recognized performance.

Schema 115 keeps these sets and their discussion links with the project. Run [the tests](../test/shot-references.test.mjs) with the camera test settings below to include browser interaction and the native Blender and FFmpeg round trip.

### Camera moves

In a game or film, open **Content Studio → Camera moves**. Block a shot in 3D before choosing a production service. Choose a half orbit, a follow shot, a descent, a ring loop, a doorway or an action relay. A key fixes the lens and positions at one frame. Compare the view through the lens with the path from above, change the timing and save a private version.

1. Choose **Follow the action**. At frame 72 the glider passes through the ring. Try a longer lens. Compare both framings at the same time. The subject percentage is the visible fraction of preview pixels occupied by the stand-in. It can fall to zero behind a post.
2. Save a version. Choose **Review frame with the crew** to open the saved frame on Canvas. The draft carries text measurements only. The camera specialist and editor can review a film. For a game the second role is the gameplay designer. Review the question, recipients, scope and model before sending. A later project revision never substitutes for the chosen camera frame. Notes, questions and the team's replies keep a private return link in both conversation views. Choose **Leave review** before posting about a different subject. The model receives the text you send along with its usual project context. The frame link, image and private camera notes stay in Studio.
3. In **Move library**, name the saved version for reuse. Open another project and choose **Use a copy**. The camera, subject motion, timing and framing travel together. The new project gets a neutral marker on the default stage. Removing a reusable name preserves earlier copies.
4. **Download camera path** exports one sample for each exposure, numbered from zero. Positions use metres and a right-handed Z-up system. The sensor is 36 mm wide. Loops omit the duplicate endpoint. A Blender exposure is the Studio frame number plus one. A path file is an interchange aid. Each engine still needs its own import and playback test.

The browser preview and path export work offline. Enable `GAMEBRAIN_BLENDER` for editable scenes and `GAMEBRAIN_LOCAL_FFMPEG=1` with FFmpeg and ffprobe for silent H.264 guides. Enable both to pin a matched pair. Studio builds original geometry and keys in a new local scene. The camera is `MoveCamera`, with timeline markers for the editable keys. Blender renders the same geometry and timing with its own shading. The guide uses the browser renderer. The generated files are private until the creator takes a separate release action.

Studio schema 113 stores move versions, named reusable paths and exact Library outputs. Schema 114 links project conversations to individual frames. Back up the database and managed files together. [Camera tests](../test/camera-moves.test.mjs) cover project isolation, stale saves, reuse, mobile editing, coaching, upgrades from schemas 112 and 113, Canvas questions and replies, silent guide timing, native Blender reopening and relocated recovery. Set `GAMEBRAIN_TEST_CHROMIUM` and `GAMEBRAIN_TEST_BLENDER` to the matching executables, plus `GAMEBRAIN_TEST_FFMPEG=1`, to include the browser and native checks. Tests use synthetic projects.

### Studio host

On 2026-12-05, an owner brief entered in the desktop browser became a mission draft, and the original post remained visible on the draft. The project's Canvas also displayed the draft at 375 pixels without horizontal overflow. The automated Studio suite passed on Windows and in the official x86-64 Arch Linux container with Node.js 24.22.3. The suite covers SQLite, mission forms, authorization and fixture handoffs. A native Omarchy 4.6 desktop run and live engine and provider integration remain to be verified. [Omarchy development tools](https://omarchy.org/manual/development-tools/)

On 2026-12-05, a scoped copy of the Omarchy user service ran in the real systemd 255 user manager on Ubuntu under WSL with native Linux Node.js 24.19.0. Installation preserved the access key, existing settings and an unmanaged unit. Studio listened on loopback, completed an approved local FFmpeg mission, and served the same private preview to two independent browser sessions using HTTP clients. After restart, Studio restored the Canvas, asset pin, cut and preview, and the operator could sign in again using the same key. A journal check found no key. Native Omarchy desktop and physical phone access over the private relay remain open. [Omarchy host acceptance](https://github.com/TheCrypDough/GameBrain/issues/20)

The GameBrain Studio app entry was also exercised on Ubuntu under WSL through GIO and a scoped systemd user unit. The entry started the real Studio, found its assigned loopback port, and handed the correct sign-in URL to a test browser opener. The same check passed after stopping and starting the service. The test used a checkout path containing spaces and `%`. Reinstallation preserved the existing key and settings and rejected replacement of an unmanaged desktop entry. The Omarchy app grid and real desktop browser still need to be checked on thekitchen. [Desktop Entry Specification](https://specifications.freedesktop.org/desktop-entry/latest/) · [Omarchy host acceptance](https://github.com/TheCrypDough/GameBrain/issues/20)

On December 5, 2026, `npm run check:omarchy` verified an active temporary user service and its private loopback sign-in under a real systemd user manager in Ubuntu WSL. The launcher opened the assigned port through a test browser opener. The host check correctly flagged WSL and the missing Omarchy package. Fixture tests cover stable 4.6.x and 4.5.x, an unqualified version and channel, loose access-key permissions, a wrong HTTP redirect and a stale listener marker. The actual Omarchy desktop, local model mission and physical phone remain in native host acceptance. [Setup and host check](../README.md#run-studio-as-an-omarchy-user-service) · [Omarchy host acceptance](https://github.com/TheCrypDough/GameBrain/issues/20)

The private relay check connects to the same HTTPS origin a phone will use. In the Linux regression, a local TLS reverse proxy forwarded to a running Studio. The check passed with the trusted test certificate and original headers and failed when certificate verification was unavailable or the proxy rewrote Host or Origin. The Omarchy package and systemd checks used fixtures in that run. Physical phone sign-in and the private network's access rules remain on the host acceptance checklist. [Relay check](../README.md#connect-a-phone-or-laptop) · [Host and HTTPS regression](../test/studio-service.test.mjs)

### Studio work overview

Studio groups work that needs creator attention and recorded active deliveries across the project library. It links directly to the relevant mission, task or revision. Search and format filters apply to the project library and both work lists. The focused checks drive an OpenBot contract fixture from queued delivery to a specialist request and completion, then verify that saving and reviewing a revision updates the overview. A phone-width browser test exercises filtering and paging. [Mission verification](../test/missions.test.mjs) · [Studio verification](../test/studio.test.mjs)

### Review private responses

Open **Studio → Needs attention → Review private responses** for a project. You can also choose **Private responses** on its project page. The count covers submitted guest notes across versions. Opening one shows the original version, the guest’s words and a next step in **Project conversation**. Use **Browse** to reach earlier responses, including those beyond the most recent 30 on the invitation page.

| What the guest tried | What to check next |
| --- | --- |
| Film screening | Replay their mark with their sound and caption settings. Describe your intent before asking the film team for an edit. |
| Return to play | Compare their experience with the matching Watch or Skip check. A working control can still leave a player guessing. If the team proposed two cues, try both or reopen the comparison you already made. |
| Gameplay cues | Record your verdict on the marker and sound versions. Choose whether to include the player’s note in the discussion. |
| Playable film | Replay the shared choice or wait, or reopen your saved direction. If the viewer shared no path, play the original revision without assuming a choice. |
| Teaser | Revisit the exact teaser and marked time with the guest’s audio setting. Check what the clip led them to expect. |

Opening a response makes no assignment. After a linked discussion finishes, the Editor’s and Sound Effects Designer’s suggestions appear beside the next action when both are available. **Set aside** removes a note from the open count. **Reopen** puts it back. Both leave the original evidence, team history, creator verdict and release unchanged.

Schema 101 records only which responses you set aside. Before upgrading, keep a stopped backup of Studio’s database and managed assets together with the previous application. Restore that set together to roll back. [Upgrade and paging](../test/studio.test.mjs) · [Film, game and teaser review](../test/creative-guide.test.mjs) · [Return to play and recovery](../test/roundtable-web.test.mjs)

### Continue with the team

Open a project and choose **Team discussion**, **Review team options** or **Continue your plan** beside **Open live Canvas**. The label follows the work. If you have only saved an idea, **Plan with the team** takes you to the invitation.

1. During a discussion, watch for the last handoff and the person working next. Expand the history to read a reply in full. Held or paused work links back to its mission.
2. Read the Main Studio Agent’s recommendation and its tradeoff. Open **Alternative** to compare the other approach. The opening discussion helps you choose a format. A production plan or a lead review lets you draft the option you want. If you have already picked one, follow its link to the actual work.
3. Open **Team replies** and choose **Ask** under a contributor’s answer. For example, ask the Gameplay Designer, “If I hide the instructions, what should the player notice first?” Studio sends a planning question about that reply to that contributor. Mission mode opens a draft for approval. Scoped YOLO queues the question under the project’s current planning permissions.
4. Use **Return to the team discussion** from the mission. The latest answer sits beside the decision. The panel keeps up to five recent follow-ups. Older posts remain in conversation history. A personal specialist conversation stays separate until you share a reply.

In paired film projects, choose **Standalone film** or **Playable film** to return to that crew’s storyboard, cut, rehearsal or saved version. If you switch from the panel with an unsent question, the other crew opens in another tab. Keep the original tab open until you send or discard your text.

An ordinary review of a project brief also appears here. Use the original mission to return to an earlier roundtable. Production roundtables with automatic build or test actions keep their own controls.

[Creator workflow and recovery checks](../test/creative-guide.test.mjs) · [Lead and department checks](../test/lead-review.test.mjs)

### Follow a plan on Live Canvas

Open **Live Canvas** before the first revision. A discussion about the current brief shows who is next. **Review for approval** opens a waiting mission. When the Main Studio Agent recommends an approach, use **Compare options** to read both tradeoffs and question a contributor. The discussion opens in another tab so you can keep writing on Canvas. Leave the tab with your unsent text open.

Choose the plan you want. For example, the team might suggest turning a ferry toward a light. If you choose to light the pier instead, Canvas shows that goal and takes you to the chosen build setup. In a film it can take you to the storyboard, cut or preview. If you also try a playable version, use that crew’s rehearsal link to test the choice before shooting footage.

- Expand **Your idea** or **Latest brief and other options** to reread the brief. A new standalone brief replaces the earlier one on Canvas. Return to an older discussion through its original mission.
- Posting a question, approving a mission and starting production are separate actions. Opening Canvas runs no work. A new revision appears as a link so you can decide when to open it.

### Review a version with the team

Open the saved version on [Live Canvas](#live-canvas). Under the preview, expand **Review with the original team**. Check the goal and names. For an imported game, film or creator-authored opening without a team plan, Canvas offers **Review with a suggested team**. The specialists use your description, the linked plan when available and any recorded checks on this version. They cannot watch, hear or play it in this discussion.

- **Game** — Describe what you tried and what changed. For a downloaded build, play it on the target device and describe the result on Canvas.
- **Film** — Pause at the moment you want to discuss. Choose **Use playback time** to attach that position to the question. For example, “I expected the doors to open as soon as the bell rang. How can I tell whether the sound or the picture gave it away?”
- **Playable film** — Select the path you tried. Waiting and making a choice can reach the same scene. Choose **No input** if you let the timer run out.

Choose **Draft team review** to approve a planning mission first. **Ask the team · Scoped YOLO** queues the discussion when you send. If permissions change, your unsent report stays in the tab until you accept the new mode or leave. Your regular chat draft stays separate.

The latest team reply appears beside the work. When the Main Studio Agent recommends a test, expand **Alternative** or open **Compare both tests** to review the assignments. Picking an option drafts a separate plan. You decide whether to run it. The saved version and its release status stay unchanged.

[Game, film, timing, permissions and recovery checks](../test/creative-guide.test.mjs)

### Try a test and report back

Choose **Draft this test** below a recommendation or inside **Alternative**. Follow the **Try** link to open the same version in another tab. You can also use **Try this test on Canvas** in the chosen mission. Trying it yourself requires no agent run.

- **Game** — Try the move once. Restart the saved build and change one thing. For a download, use the target device and include the device and input in your notes.
- **Film** — Compare **Picture and sound**, **Picture only** and **Sound only**. Each replay starts one second before your mark, or at the beginning. For example, if the doors feel early, listen without picture and notice when you expect them to move. Choose **Show picture** to bring the image back during playback.
- **Playable movie** — Repeat the marked choice or wait for the timeout. If the same scene opens either way, describe what told you how you got there.

Write what happened, judge whether it matched your expectation and choose **Save privately**. Each save adds a separate attempt to Studio. Reopen a specific attempt from its saved link or **Other attempts**. Saving leaves the player and unsent chat message in place.

Choose **Draft result discussion** for approval or **Ask the team · Scoped YOLO** for automatic planning. The original team receives the selected result, chosen test and version context. Other attempts stay out of the discussion. The team can explain what remains uncertain and propose another test. You still decide whether to change the work or approve a release.

### Direct a revision from a test

Open the attempt you want and choose **Direct a revision**. Write one change and one thing to preserve. **Save direction on Canvas** posts those words and the tested moment in the project conversation. The observation and judgment stay private unless you separately discuss that attempt with the team. Saving a direction leaves the original and any open player untouched.

- **Game** — For example, change “Turn” to “Turn to pier” and keep the same move. Choose **Revise this game** on a supported Studio build. For a game you build elsewhere, add the revised build to the project, then return to this direction and choose **Compare a revision**.
- **Film** — From a marked screening with a saved timeline, choose **Copy the screened timeline**. Try removing a quarter second from the opening shot. Render the copy and compare the same beat in both versions. A mark at 1.250 seconds in the original may now fall at 1.000 seconds.
- **Playable movie** — Choose **Review saved path**. On a timed choice, try a longer hold on a private copy. If you originally waited, wait again in the copy. Then try choosing to check that the other route still makes sense.

Return to **Saved directions** on that attempt to reopen work in progress or the comparison. Repeat the specialist’s check before you record a verdict. Publishing remains a separate decision.

### Review with the test team

After recording a verdict, choose **Discuss original on Canvas** or **Discuss revision on Canvas**. Both routes keep the chosen test. Check the version, the time or path, and the names of the people who will reply. Ask a question such as “How can I tell if the silence helps the viewer anticipate the doors opening?”

The department lead assigns the work. The first specialist proposes an edit on a copy. Each specialist in between identifies a risk and suggests a way to check it. The last specialist chooses a check you can run on the unchanged version. For example, the Film Director might suggest a pause, the Editor might worry that the doors will seem stuck, and the Sound Effects Designer might ask you to compare the muted picture with the sound alone.

The Main Studio Agent recommends which to try first. **Try this check on Canvas** reopens that exact version. If two people suggest the same change, one form keeps the original specialist’s credit. If they disagree, you can adjust either proposal. Expand **Team handoffs** to see how they reached the recommendation.

The team receives your question, the test instructions and saved evidence for the selected version. The Main Studio Agent sees the earlier direction as a suggestion. A follow-up lets you say whether you tried it and share it with the other specialists. Private attempt text and verdict notes stay out of these requests unless you put them in your message. Text-only specialists can suggest what to look or listen for. You decide what actually happened.

Prefer one version? Choose **Continue with preferred revision → Rehearse this release** to [bring the test team into the launch rehearsal](#rehearse-a-preferred-version-with-the-test-team).

Schema 102 added private results. Schema 103 links new directions to those results. Schema 104 adds private invitation comparisons. Schema 105 stores consenting guests’ responses to those messages. Schema 106 links new private saves to the crew trial the creator kept. Schema 107 connects a comparison to its crew review and both exact production results. Existing versions keep their history without inferred credits. Before upgrading a populated Studio, keep a stopped backup of the database and managed assets with the previous app. To roll back, restore that set together. [Upgrade check](../test/studio.test.mjs) · [Team, playback and recovery checks](../test/creative-guide.test.mjs)

### Start with one sentence

In Studio, type a pitch or go straight to **Game**, **Film or video** or **Book**. **Try a playable film** opens a six-second example. To look around without leaving your unfinished pitch, use **Projects** or **Meet the crew** at the top. Open a department and choose **Back to my pitch**. These shortcuts stay on the same page. Leaving the page can discard unsaved words. **Needs attention** and **Active deliveries** appear here when there’s work to check.

**Meet the crew** also lets you invite one specialist alongside the six leads. Try searching for *dialogue*, *water* or *NPC*, select a role, and check what they can help you test. **Explore this idea** saves the choice with your pitch. To change it later, open **Add a specialist** or **Invited specialist** in your idea and use **Update invitation**. Choose **Six leads only** to remove the invitation.

The team stays idle until you start the discussion. Check each model, your note and the request count before inviting anyone. The Main Studio Agent reads the extra reply when comparing the two experiments. You decide what to keep. Once the first mission exists, its team is fixed. Each later team has its own assignments.

Schema 169 stores the optional role in `idea_guest`. Existing ideas keep their original teams. To roll back, restore the previous Studio version with its stopped database and assets. [Upgrade checks](../test/production.test.mjs) · [Team and recovery checks](../test/creative-guide.test.mjs) · [Model changes](../test/subscriptions.test.mjs)

Try “A book, film and game about a lighthouse keeper who can lend an hour to a stranger.” Choose **Explore this idea**. Check the suggested formats, tools and targets. Open **Who would work on each piece?** to compare the first crews and tests.

- **Save shared plan** keeps the pieces in one private project. The optional rule goes on each piece. For instance, “Only the keeper remembers the missing hour.” Use **Adjust formats** first if the suggestions missed something. A book on its own can start with **Save book plan**.
- **Open manuscript** starts the writing. **Rehearse one scene** tries both endings. The shared rule is a private reference in both places. It stays out of the text fields until you choose to use it. Edit the rule for one piece and the shared reference disappears.
- Select the name of a piece to review its targets, keep test results or create a separate linked project. Choosing a first release sets up tools for that release and keeps the plan.
- The first discussion asks the six leads to consider the formats suggested by the original brief. The Main Studio Agent compares two experiments. A shared rule stays out of this invitation unless you use **Use in team note** or type it yourself. Read the text, recipients and model choices before sending. Under each saved piece you can also prepare a question for its own specialists in Canvas. Including creative details is a separate choice.

If the original idea suggests exactly **Book**, **Film** and **Game**, the first discussion compares a page with a playable choice. The Creative Director writes two proposed lines, the Cinematics & Editorial Lead frames two shots and the Game Systems Lead proposes two controls. The marketing lead proposes a hook and the producer suggests a quick rehearsal. The Project Lead picks a passage from the pitch. Check it against each suggestion, particularly what the player knows after skipping the film.

The Main Studio Agent recommends where to begin and gives a risk and a question for each test. Studio keeps the three contributors’ words in both experiments. It checks the source passage and the handoff, but you decide whether the proposed story makes sense. Open **How to try it** or **Alternative**.

- **Try the book line** opens a blank private chapter with the proposal alongside. You can add the sentence as a paragraph, undo that addition or edit it yourself. Saving still requires **Save private draft**. Choosing a source version for an adaptation remains separate.
- **Rehearse the scene** opens the matching proposal alongside a blank scene. **Prepare crew brief** copies the pitch sentence picked by the Project Lead and this option’s book, film and game suggestions. Check the distinction between your line and the proposal. Add anything missing about the person, actions or stakes before inviting the [scene crew](#ask-the-scene-crew-before-writing-a-chapter). Copying calls no model. To use fewer words, highlight just those and choose a field. A new take exists only after you save.

Other formats and older meetings keep their own assignments. A local model can retry an invalid response once. Each named subscription receives at most the single request for each seat it serves. This discussion does not require a manuscript or a primary release.

Saving a plan neither launches a mission nor approves story material. A later plan edit keeps the previous version. [Planning checks](../test/production.test.mjs) and [first discussion checks](../test/subscriptions.test.mjs) cover a phone-sized browser, two model changes, duplicate saves, author notes and the writing crew.

In **Studio**, describe what you want someone to experience. Type or [dictate](#speak-a-draft) up to 1,600 characters and choose **Explore this idea**. Studio saves a private project and its first brief. You can leave and search for a phrase in the open idea later. Saving the sentence needs no model, engine, team permissions or public listing.

Try **“The last train arrives empty. My voice is calling from inside.”** Decide which moment to test first.

**Try your opening** opens a private two-line exercise. Start with excerpts of your pitch or type your own. **Read** shows the lines together. **Watch** cuts between them at 24 frames per second. **Play** holds the first line until you press **Reveal**. Compare your timing with the film. You can use that delay for a replay or choose any cut from half a second to 15 seconds. The control shows the nearest available timing if you wait longer or act sooner.

Choose **Beacon** to cut from night to sunrise or **Ink** to focus on the words. Close the exercise to go back to the scene desk. Reopen it in the same tab to resume editing. **Use both lines** copies only the words to Opening and Clue. The scene sets its own timing. Save a draft file there to keep your words. Rehearsing sends no question and makes no change to the project.

**Save offline copy** makes one editable HTML file with both lines, the exact cut and the backdrop. Your browser requests a blank player. It fills in your opening locally. Open your file in a current desktop browser to keep rehearsing without Studio or an account. Save a new copy to keep changes. In Studio, **Open a copy** brings those four values back into the preview without running code from the file. **Use both lines** is a separate decision. The HTML file is readable by anyone you share it with.

| Direction | Try this | Where to start |
| --- | --- | --- |
| Game | Step aboard. Can the player tell which carriage the voice came from? | Make a choice game or Try a first build |
| Film or video | Let the voice start before the doors open. Watch again with the sound starting later. | Try a two-shot cut or Plan shots |
| Playable film | Give the viewer a chance to board. Let the train leave if they wait. Try both paths. | Create a choice |
| Other content | Describe the moment to a listener. Ask what they expect to happen next. | Open Content Studio |

**Invite the team to plan** is optional. Review the question and add what matters most. The Creative Director, Game Systems Lead, Cinematics & Editorial Lead, Marketing & Audience Lead, Producer and Project Lead each respond to the same brief. The Main Studio Agent compares two experiments. Long replies may be excerpted for that comparison. Open **Discussion** to read the complete replies.

Use a local text model or open **Providers & models** to [assign each role](production-connections.md#invite-a-team-from-an-idea). Before sending, check which accounts can receive the brief, your note, project context and replies. Each participating subscription role can use one request, including the Main Studio Agent.

The first invitation can set up **Plan** for Local specialist conversations and the Main Studio Agent. In **Review each mission first**, check who will do what. Expand **Question and full assignments** to read each task. **Approve discussion** starts that conversation. **Scoped YOLO** starts it when you send. This invitation only covers text planning. Existing project permissions stay in place.

**Pause team** holds new assignments in that discussion or plan. Work already sent can finish. Choose **Resume team** to continue. If the host is holding work, the project permissions changed or you need more detail, open the full mission. With scripting enabled you can keep filling out the format, title and credits while the leads reply. Those fields stay in the tab until you set the project direction.

After the recommendation, open **Compare two perspectives**. Try the Game Systems Lead and the Cinematics & Editorial Lead. Where would the filmmaker cut, and where would the player want control? You can switch either voice. **Keep this thought** copies the exact reply. **Keep this direction** copies an experiment’s goal. If the text is too long to fit, **Choose what to keep** lets you pick sentences, combine them and edit your words before adding them. Cancel to leave the field alone. Check whether you are adding to your private direction or the note for your next crew. Neither action sends a message. **Discussion** keeps the full exchange.

For offline review, open **Discussion → Download first discussion** after all leads finish. The same download is available with the replies in the project’s **Studio leads** conversation. Read both proposals alongside the pitch, the question sent and the full answers. When only an excerpt went into the Main Studio Agent’s comparison, that passage is underlined. The file uses the saved handoff. Earlier records without a matching handoff are marked accordingly. It omits later conversations, chapters and private direction fields. Words already in the pitch, sent question or replies remain visible. Anyone with the HTML can open or print it. Downloading it sends nothing to a model and approves no work.

Choose a direction and title. You can write or edit **My direction** even without a model. Review **Credit and listing text** before confirming. The defaults are “Studio” and “A project in development.” Your sentence stays separate from listing copy. A standalone film and a playable film share the film project format. The initial choice determines which team you see first. Existing revisions keep their original format. A live announcement must be withdrawn before its credits can change.

**Set project direction** saves your optional 600-character note with this first version. It stays out of the brief, sibling film and listing. **Use in team note** copies it into the next question for editing. Read the destinations before sending. Comparison and copy buttons need JavaScript. Without it, read the replies and enter your own note. Schema 160 adds the private note table. Existing ideas start with no note.

In **Idea and team**, reopen the first discussion. Write what to carry forward or expand an experiment and select **Add to my note**. Edit the suggestion before sending. The department lead assigns the work. Each specialist builds on the previous reply, then the Main Studio Agent compares their plans. The recommended experiment opens first. Check the tradeoff or expand the alternative.

**Draft this plan** brings the selected specialist’s task into the same room. In review mode, choose **Approve plan** after reading the goal and instructions. A game specialist can give you a move, the visible response and a test. A film specialist can lay out the two shots and the sound cue. A crew with any assigned subscription compares two written plans. Read the chosen handoff and open the production tools separately. With a local production plan you can choose **Prepare this game build** or **Stage these two shots**. You decide when to build, render, edit or publish. You can also [choose the specialists](#plan-with-the-team), open Canvas or use the production link yourself.

Come back to **Idea and team** for the [next step in each plan you chose](#take-a-chosen-plan-into-production). Check the specialist’s name and proposal title. For a playable film, **Stage these choices** opens the editor. After saving a private version, [try the paths](#try-the-paths-in-a-private-revision). For other content, **Review this pitch** opens the campaign brief. Where available, **Start separately** opens the project’s usual tools without bringing a proposal along.

#### Make something before setting up the team

Choose **Explore this idea**, give your project a title and set its direction. If you’re already on the film form, use **Save and try a two-shot cut**. On a game form without a model, use **Save and make a choice game**.

*Night Mail* is an editable example. You decide how to adapt it to your private sentence. Both rehearsals work without a model, supplied media or a render worker.

- **Game → Make a choice game**. Find the dock with the sound off. Rewrite the clue and both moves, then use **Play from here** to test your decision. Try a setback. Does it teach you how to recover? **Save and play revision** opens your own copy in Canvas. The browser game contains what you put in the game fields, including the title. Your private brief stays separate. Reopen **Edit decisions** or [export an illustrated game](#export-an-illustrated-game).
- **Film or video → Try a two-shot cut**. Listen for the train before the picture changes. Set the first sound to silence. Compare **Play example** and **Play my edit**. Write the shots you want to film. The animated stand-ins let you hear and see the timing while you write. **Save private storyboard** keeps both shots, the frame shape and those settings. On a storyboard with only stand-ins, **Save timing as a new version** keeps the previous version available. To make video files, use a separate [render mission](#take-a-chosen-plan-into-production).
- **Bring in the crew**. With specialist planning configured, request suggestions from the Storyboard Artist and Editor. They receive the written shots and saved settings. Compare the saved version, **Play team** and **Play my edit**. Expand the handoff while paused. **Try team settings** changes the draft and offers an undo until you adjust those settings. You decide which timing to save.

Use **Idea and team** to resume work. The game link follows the latest saved choice game or manual edit from this idea. The film link opens the latest version of the most recently saved practice storyboard in this project. A separate team plan keeps its own links.

#### Compare two changes with the crew

Open **Edit decisions** on a saved choice game or **Rehearse the timing** on a saved storyboard made entirely of timed stand-ins. Expand **Compare two changes with the crew**. Pick one decision or shot. Tell the crew what you noticed, such as “I heard the train before I understood where the doors would open.”

With a local text model available, choose project planning permissions if needed. **Draft crew review** lets you approve the three assignments together. Under scoped YOLO, **Ask the crew now** starts this planning mission immediately. The specialists read the saved moment and your observation. Your unsaved changes stay in the editor. The specialists receive no gameplay recording, footage or audio.

| In the editor | Try A | Try B | Who recommends what to check? |
| --- | --- | --- | --- |
| Game | The Narrative Continuity Specialist rewrites the clue. | The Gameplay Designer changes what happens after a mistake. | Game Systems Lead |
| Film | The Editor changes the shot length. | The Sound Effects Designer moves the cue or adds a sound to a silent shot. | Cinematics & Editorial Lead |

The second specialist reads the first proposal. The lead compares both. Expand **Why these changes?** to see the reasons. **Try A** and **Try B** replay from the chosen moment. On a phone, use **Back to both options** to switch. To test a consequence, take the wrong turn. **Undo trial** removes the suggestion. If you already edited the target field, save or restore your version before trying a proposal there.

Keep the change with **Save and play revision** or **Save timing as a new version**. The discussion stays on its original version. Reopen it from **Missions → Return to crew review**. Rendering, export and release are separate choices.

#### Revise a trial with its author

While comparing a game decision or film shot, choose **Back to both options → Tell the crew what happened**. Select the trial you want to refine. Describe what you noticed and what should change. You can keep editing other fields while the team works.

- For a game, try “I still need the sound to tell me when to respond.” Enter **a raised lantern** under **Words to keep exactly** to require that phrase in the revised text. Leave out the winning move.
- For a film, try “Give me time to read the sign on the doors.” Choose an **Exact setting** to require a particular shot length, sound or onset. Available settings exclude the saved value and the trial you’re revising. Leave the choice to the specialist if you prefer.

The Project Lead briefs the original specialist using your observation, earlier trial, initial goal and the prior replay question. The department lead compares the revision with that trial. **Try earlier**, **Try revised** and **Undo trial** work on your current draft. Only saving creates a new game or storyboard version. A suggestion that fails the wording or setting checks cannot be applied.

**Project conversation** opens the private handoff in another tab. Return from there to the exact comparison. **Previous review** opens the source suggestions. An older storyboard version keeps the discussion for reference. A follow-up is a request to try an edit. Saving, approving production and publishing remain separate decisions.

#### Replay a saved crew change

1. Try a crew option. In a game choose **Save and play revision**. In a stand-in film choose **Save timing as a new version**. The new version remembers the trial while its suggested field still matches. You can change other fields. Undoing the trial or writing over the suggestion ends the link, even if you type the same words back.
2. In game Canvas, follow **Replay the saved change**. The film opens the new rehearsal directly. **What you kept** shows the author, change and lead’s question. **Original comparison** opens both proposals. **Project conversation** links back to the saved work.
3. Replay the saved decision or shot. Your unsaved draft stays in the editor. Try the scene with sound off or check when the train becomes audible. Choose **Reply to the lead** beside the replay and describe what happened.
4. The next review uses that saved moment, the previous question and your answer. The local specialists still rely on your observations. Approve the new mission or let scoped YOLO run it. The crew can suggest another change. You decide what to save.

A private link needs a finished comparison under the same planning permissions. After a permission change, the old link remains readable. Start a fresh comparison under the current permissions. Saving a trial grants no rendering or release permission.

For film, open **Why these changes?** to see what the specialist wants you to check and the times calculated by the player. On a five-second shot, **Last 0.75 s** starts the sound at 4.25 seconds. Switching to **Halfway in** starts it at 2.5 seconds. Muting the shot ends a sound timing trial.

#### Ask the crew about a playtest or a rendered shot

1. In a saved choice game, choose **Test both endings**. If your project only has Plan enabled, **Allow Test for this project** adds browser testing and leaves Build off. Run the two playtests together. Open either report and follow **Review this decision with the crew**. The result tells you whether the browser reached the check for that exact clue or consequence and matched the words. Replay the decision to judge whether the clue helped.
2. For a film, render the saved stand-ins with the timing unchanged. Open the MP4 for review and choose **Replay shot**. The player jumps to that shot and stops at the cut. A four-second shot starting at 4 seconds with sound halfway in has a cue at 6 seconds in the file. Listen for it. If any shot settings differ, save the intended timing and render that version before reviewing the change.
3. Answer the lead’s question in **What did you notice?**. For example, “I heard the rumble but needed another second to spot the train.” Choose **Draft crew review** and approve the mission, or **Ask the crew now** in scoped YOLO. The crew gets a written summary, the selected moment, the previous question and your answer. It cannot hear the MP4 or tell what a player understood.
4. Compare the two suggestions. **Project conversation** links back to both reports or the rendered shot. Starting a review leaves the saved work, Library and releases alone.

Keep Plan and Test together for games, or Plan and Render for film. After a permission change, rerun the checks or render under the new permissions to start a new review. Existing results stay readable.

#### Did the crew’s change help?

1. From the crew review of a tested game or rendered film, try A or B. Save the revision or timing with that suggestion in place.
2. For a game, follow **Retest both endings and compare** from Canvas. Use the same phone or desktop profile when possible. For a film, render the new saved timing. Approve the mission or let scoped YOLO run it.
3. Open either playtest report or the new stand-in render and choose **Compare with original**. Studio uses the result the crew actually reviewed. For film, this saves each MP4 as a private screening revision unless it already has one. Reopening the same result brings back the existing comparison.
4. On desktop, review both versions side by side. On a phone, switch between **Original** and **Revision**. Each game starts at the selected decision with two chances. Follow the button text if its position changed. For film, play the shot in each cut. Extending a shot from four to five seconds moves a halfway cue by half a second. Listen for what you see when it starts.
5. Use **Take notes on both versions** to collect observations. Add them to your draft before you record a verdict. You can prefer either version, rate them equivalent or ask for another check. **Project conversation** links back to the comparison. A verdict leaves release approval unchanged.

6. Open **Plan another trial with the crew**. Choose a starting point, even if the two versions felt equivalent. Your preference stays on the original comparison. Only write a message if you want the team to read it.
7. Open the new review in a separate tab. Approve the mission or use scoped YOLO. The Project Lead briefs both crafts, then their department lead recommends a first test. Try A or B and decide whether to save. Starting from a previous cut saves just that trial as a new version if the latest storyboard still matches the comparison.

#### Try the same scene as a film and a playable film

Choose **Try a playable film** from a film idea, or **Try a standalone film** from a playable idea. This opens a second plan in the same project. Switch versions above the plan. Both keep the opening discussion, brief, project permissions and Library. Each crew keeps its own discussion and selected plans. Creating the second version starts no mission and makes no changes to footage, listings or releases.

In the train example, the Editor might suggest letting the voice start before the doors open. Choose **Bring in the film recommendation** and **Add to my note**. Try writing “Keep the early voice. What happens if I stay on the platform?” The Film Director can set up the choice, the Gameplay Designer can give each action a consequence and the Playability Specialist can check the wait. **Team and question** explains the assignments. A live discussion shows the latest reply and the next specialist’s job. Open **Discussion** for full replies.

Switching with an unsent note opens the other version in a new tab so you can finish writing. The new crew receives the original brief and the words you choose to send. Each version opens its own work first after you choose a plan. Try **Watch the preview** for a rendered cut and **Rehearse without footage** for a playable opening. Without a local model, use **Try a two-shot cut** and **Create a choice** by hand.

Schema 99 adds a separate planning record when a creator asks for the other film version. Existing projects keep their original format, discussions and revisions. Before upgrading a populated Studio, stop it and back up the database and managed assets together. For rollback, restore the pre-upgrade backup with its matching application.

Run `node --test --test-name-pattern="one idea" test/creative-guide.test.mjs test/idea.test.mjs` with optional `GAMEBRAIN_TEST_CHROMIUM` for phone-width interaction or `GAMEBRAIN_TEST_IDEA_OPENBOT` for an installed local Ollama model through OpenBot. [Team and restore checks](../test/creative-guide.test.mjs) · [No-model check](../test/idea.test.mjs) · [Upgrade checks](../test/live-canvas.test.mjs)

#### Create a choice before filming

After **Playable film → Set project direction**, open **Create a choice**. Your private sentence appears above a train example. Change the opening, the two actions and what happens next. Give the viewer a reason to choose. Try **Step aboard** to hear an answer or **Wait outside** to let the train leave.

1. Decide what happens if no one acts. Pause for a choice or follow one path at the cut or five seconds later. **Save and rehearse** works without a model, project permissions or footage.
2. Choose **Play the choice**. Try acting once and waiting once. Could you read both actions before the train left? Change the shot length or try **No timer**. These are animated stand-ins. Pick your own sets, movement and sounds.
3. To invite the crew on a host with local planning configured, choose **Allow planning and draft crew rehearsal**. This first invitation grants Plan for the Main Studio Agent and local specialists in this project. Approve the two tasks and **Return to rehearsal**. The Storyboard Artist suggests framing. The Editor reads that handoff and gives you a listening check above Play. Existing project permissions and approval mode still apply.
4. [Render a film or three scenes](#rehearse-a-playable-idea-without-footage) when ready. Rendering has its own permission. **Idea and team** keeps each opening and links back to its private revisions. Before saving a film draft, you can try another opening. Once you save, the editor returns to that draft. Earlier rehearsals stay available. Nothing publishes here.

Schema 96 adds private openings and links them to revisions. Stop Studio before upgrading and back up its database and managed files together. For rollback, preserve later edits and restore the pre-upgrade backup in a separate directory with its matching app. [Offline checks](../test/idea.test.mjs) · [Browser and restored revision](../test/creative-guide.test.mjs) · [Upgrade checks](../test/film-feedback.test.mjs)

#### Rehearse a playable idea without footage

Try “The lift stops between floors. Ring the bell to see sunrise. Wait without input for a moonlit platform.” Choose **Playable film**, ask the team for two plans and choose one. In **Idea and team** or the chosen mission, open **Rehearse without footage**.

1. Select **Play the choice**. If the plan has a timer, try waiting once. Check **No timer** to hold at the decision as long as you like. Use **Watch** to see either route as a continuous film.
2. Use **Opening**, **Ending 1** and **Ending 2** to pick a set, camera movement, length and sound. The six animated sets are stand-ins. Try **Ticking** at the start, then **Try late sound**. Which gives you time to decide? Changes stay in this tab while you check permissions. A render records the settings you submit.
3. For another perspective, choose **Draft crew rehearsal** with Plan allowed for Local specialist conversations. Approve the mission and **Return to rehearsal**. The Storyboard Artist picks sets and camera moves. The Editor reads the handoff and proposes timing, sound and a listening check. They work from text. Reopen earlier takes in **Plan and rehearsal history**.
4. With Chromium and FFmpeg on the host, allow Render and choose what to make. Review the mission before it runs. With **Scoped YOLO**, sending a permitted crew or render request starts it immediately.
   - For a movie, choose one ending. Return to the rehearsal to watch the opening and that ending together. **Download MP4** or **Save private film revision**. Your playable draft stays intact.
   - For a playable film, render three scenes. **Review in playable film editor** fills empty slots for the matching plan. If the paths changed, choose the renders individually. Check the timer, captions and both endings before saving. **Create private revision**, then **Download playable film ZIP**. Extract the whole folder and open `index.html`.

Neither path publishes. Renders and crew takes use existing mission records and managed media. Include both the database and its assets in backups.

Run `node --test --test-name-pattern="one idea stages|one idea fills|sound exercises|a revised sound cue" test/creative-guide.test.mjs`. Set `GAMEBRAIN_TEST_CHROMIUM` to the browser executable and `GAMEBRAIN_TEST_FFMPEG=1` for playback, rendering, revisions and relocated restore. Set `GAMEBRAIN_TEST_PLAN_STAGE_OPENBOT` to an installed Ollama model name for live specialist handoffs through OpenBot. To check native OpenBot delivery with scripted replies, leave that model unset and use `GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT=1`.

#### Compare sound in a scene

Does a five-second wait feel longer if the clock starts ticking right away? Choose **Ticking** in an opening shot, then **Compare sound**. An ending works too. Silent shots have no sound to move.

1. Choose **Start B**. A keeps your current timing. B can enter at the start, halfway through the shot or in the last 0.75 seconds. Listen to either take or **Play A then B**. The times below the picture follow playback. The times on the two buttons are measured from the start of the selected shot.
2. Use **Include the cut** for one second of a connected rehearsal shot, or listen to this shot alone. The editor follows the paths in the open form. The comparison uses the same animated sets and synthesized sounds as the rehearsal.
3. **Keep A** or close to leave the shot alone. **Use B in rehearsal** changes just that timing in the tab. A paused decision keeps its position and selected choice. The Editor’s original suggestion stays visible if the crew staged the shot.
4. In the playable film editor, open **Compare sound** below a finished rehearsal scene. Choose **Draft render of B**, then **Approve one render**. With Scoped YOLO, **Render B now** starts that work immediately. The local worker copies the original video stream and replaces the audio in a private MP4. You can close the comparison while it runs. Reopen it on the same recording and select the same timing to check the result.
5. Play the recorded B. **Use B in this scene** changes only that placement. **Undo sound change** restores its previous recording. Check the other paths and your unsaved writing, then **Save draft** or **Create private revision**. The original stays available.

**Download offline A/B comparison** creates a single HTML file with the two recorded shots, without neighbouring footage, private writing or project links. Open it in a browser and listen before selecting **Reveal the change**. It sends no feedback and does not publish anything. Anyone with the file can play both recordings. Each clip must be an eligible rehearsal MP4 of at most 16 MiB.

#### From film to first move

Once B is ready, choose **Watch or play with the team**. Keep the editor tab open for your unsaved changes. The new tab uses the two saved recordings, even if you change the editor later.

1. **Watch** A, then B. The times beside A and B tell you when the sound starts. Listen for the change in pace while the picture stays the same.
2. Choose **Play** and start a shift in *Signal Keeper*. Try watching the opening on one run and skipping it on the other. Can you tell how to route the first train to platform 4? Switching takes pauses playback and keeps each game in its own place. **Restart game** starts over on the selected take.
3. Under **Ask the team**, write what you want to learn. **Add to question** includes a first move you choose. Otherwise the move stays in the tab. Review the three assignments and approve the mission. Scoped YOLO starts when you ask. The Film Director chooses a listening exercise. The Gameplay Designer reads that reply and chooses a first move check. The Cinematics & Editorial Lead reads both and picks one to try first. They use text, including the plan, the cue times and your question. You judge what you see and hear.
4. Choose **Try the lead’s check** to open the suggested recording and mode. A silent screening starts muted. In a game, start the shift yourself. Return to the discussion later from its mission. The discussion survives a reload, while playback and unsent moves last only in the current tab.

**Download film** saves the selected MP4. **Offline game** puts that recording and the sample game in one HTML file without project links, chat or play history. Anyone with the file can play it. Under **Use in my project** you can save a private film revision or pin the recording to a saved browser game and choose its event. A pin leaves the original game intact. To change only one placement in the playable film, use the original editor tab.

#### Direct a new take

Suppose the clock starts too soon in B and you barely hear it in A. What would happen if the lift felt stuck for a moment before the ticking started?

1. Finish the team review, then open **Direct a new take**. Say whether A, B or neither came closer. Write what you noticed. Choose **Between A and B** to keep the new cue inside that gap. You can also try **Before both** or **After both** when there is room. The list shows the actual options in seconds.
2. With Plan and Render enabled, **Draft take C** shows the allowed frames at 24 frames per second, counting from zero. Approve the crew and one recording. In Scoped YOLO, **Make take C now** starts the same work immediately. Open **Mission details** for progress and pause controls.
3. The Film Director uses your verdict and the earlier discussion to pick a cue and a listening check. The Gameplay Designer receives that handoff and proposes a different timing when one is available. The lead picks one proposal. FFmpeg copies the original picture and makes a separate audio track at the selected frame. You can keep watching or playing while it runs.
4. Choose **C** or **Try the lead’s check**. The three lines show how long each sound has before the cut. **Compare all three offline** plays the recordings without the private discussion. Anyone with that file can watch all three. Try **Play** to see how it feels to make the first move.
5. Under **Check all three with the team**, describe what improved and what still feels wrong. Add a first move if useful. The team receives your earlier verdict, all three timings and your new observation. **Earlier discussion** takes you back to the proposals.
6. To keep the new timing in the playable film, return to the editor’s original comparison. **Check for take C** refreshes recordings for this exact A/B pair. If you directed several versions, choose one. Play **C · Crew** with the adjacent shot and try the specialist’s check. Expand **Your direction and the team discussion** to revisit the decision. **Use C in this scene** changes a single placement. Undo or save a private revision when you’re ready. Other uses of the recording and earlier revisions stay intact.

The [playable rehearsal test](../test/creative-guide.test.mjs) compares video and audio streams, plays the offline exports, checks the handoffs and restores the discussion and playable revisions in another directory.

#### Return to a saved scene

Open **Canvas** and choose a saved revision that uses a recorded B or C. On a phone, **Scene history** jumps below the preview. The underlined timing identifies the take in this revision. A later edit to the draft leaves this view intact.

- **Film** — Use **Replay cue** to hear the lead-in to the sound. **Read handoff** opens the scene discussion beside the film. Take C shows your direction, both proposals and the lead's choice. Expand a recent question to see the recommendation or open the full exchange. **Project chat** brings back any unsent note in this tab.
- **Playable movie** — Find the scene by its number and name. A repeated recording lists every placement together. Try **Read handoff** while the film is paused. The player keeps its position. **Compare with the crew** opens that recording in a separate tab. You can go back to the original A/B discussion or ask another question.
- **Game** — Find the saved event and choose **Open original screening**. The film discussion stays in its source project. If the Library pin was removed, follow **Find the original in Library**, pin the exact version to the game again and reopen Canvas. The game can still play its packaged copy.

B opens the first completed A/B review when available. Each C opens the particular decision that created it, even if another recording starts on the same frame. Scene discussion shows up to five recent completed questions per recording. The conversation stays private across exports and public releases.

### Speak a draft

Use **Speak a draft** in **Start a game**, Live Canvas, the project conversation or a specialist conversation that accepts questions. Voice input works with game, film and other project conversations. The prototype builder starts games.

1. Set `GAMEBRAIN_WHISPER_PYTHON` to the absolute path of a Python interpreter with faster-whisper and `GAMEBRAIN_WHISPER_MODEL` to your local CTranslate2 model directory. Restart Studio. No FFmpeg worker or external speech service is needed for drafts. Use localhost or private HTTPS, including on a phone. The browser will ask for microphone access when you choose **Record**.
2. Record up to 90 seconds. **Stop** lets you play back the take on this device. **Discard** clears it. Only **Transcribe** sends a 16 kHz mono WAV to your signed-in Studio host. The host passes samples in memory to the offline speech model, one draft at a time. Studio saves no audio file, Library asset or transcript history for this action.
3. Check names, numbers and punctuation. Correct the transcript, then insert it, append to what you typed or explicitly replace existing text. If transcription fails, retry while the take is open. Leaving the page discards it. For audio you want to keep, use [Record voice](#record-your-own-voice).
4. Inserting words leaves the usual Save, Post, mission review and scoped YOLO controls in your hands. Saving or posting the resulting text gives it the same history, visibility and specialist context as typed text.

Run `node --test test/voice-draft.test.mjs`. Set `GAMEBRAIN_TEST_CHROMIUM` for the synthetic microphone. To test an authorized local recording, set `GAMEBRAIN_TEST_WHISPER_AUDIO`, `GAMEBRAIN_TEST_WHISPER_PYTHON`, `GAMEBRAIN_TEST_WHISPER_MODEL` and optionally `GAMEBRAIN_TEST_WHISPER_PHRASE`. This test uses FFmpeg to prepare the recording.

### Start a film or video

Choose **Studio → Start a film or video**. Write or dictate a private treatment, add a working title and credit, and check the separate public description. **Save video brief** opens a private film project on Canvas without scheduling work. No model or game engine is required to write and save the brief.

Choose **Storyboard this brief** for a new sequence. The full brief stays visible alongside the form. When it fits, it also fills the sequence direction. For longer treatments, write the direction for this sequence in your own words. Each storyboard version keeps the original brief for the artist and editor, even after new Canvas messages arrive. Choose **Start a cut** to edit existing Library footage instead. Continue with [storyboards and rough cuts](#storyboards-and-rough-cuts) or [Content Studio cuts](#content-studio-cuts).

### Plan with the team

Before the first revision, **Canvas → Plan with the team** opens the latest brief. Try **Game**, **Film or video**, **Playable film** or **Audience** to see a short lesson, a suggested question and each specialist’s part in the work. Switching resets the form and keeps your project format and saved brief. Opening a guide sends nothing.

For example, imagine an elevator stopping between floors. The Film Director can choose where to put the viewer, the Editor can decide when to cut and the Sound Effects Designer can place a bell against the silence. Switch to **Playable film** to ask when the viewer should take control and how to test both outcomes.

With a local text model configured, allow **Plan** for **Local specialist conversations** in Missions. Edit the question and choose who should answer. To compare replies, allow **Plan** for the **Main Studio Agent**, keep at least two specialists selected and edit the planning focus. In Mission mode, review and approve the draft to start work. **Scoped YOLO** starts the selected work when you send the question. The team replies in the private conversation. Choosing one of the lead’s two proposals creates a separate draft.

You can also follow the lesson yourself and open the storyboard or prototype directly. The suggested questions are written prompts. Actual replies require a running model.

#### Take a chosen plan into production

Save an idea and open **Canvas → Plan with the team**. For **Game** on a game project or **Film or video** on a saved brief, keep the suggested specialists and planning focus. Ask the Main Studio Agent to compare replies and leave both options up to the agent. You can change the question or let the department lead assign the work. A custom focus or a specific production action uses the normal mission comparison.

Choose one proposal and run its planning draft. The selected specialist works from that conversation and brief, even if you have posted a newer idea. Review the result in the completed mission. This step uses Plan permission. Opening either form leaves the project unchanged.

**Project permissions** · If you started with a local planning team, you can add **Build** for Local model prototype trial on the game form or **Render** for Local FFmpeg worker on the cut. Browser testing is a separate choice when a browser is configured. A film without a team can use a private Studio folder for rendering. These permissions apply to the whole project until you change them in **Missions**. Saving them starts no work. Keep reviewing each mission, or confirm **Keep Scoped YOLO** if the project already runs automatically. Finish any draft or ongoing work first. Use **Missions** for custom teams or automatic reviews and searches.

**Game** · Choose **Prepare this game build**. Edit the first move, the response you expect and a check you can try yourself. For a ferry, try “Tap Turn” and “The ferry swings toward the lit pier.” If the counter changes but the boat stays still, you’ve learned exactly what to ask the developer to change.

- **One-button game** gives the developer one tap per turn. Studio supplies the controls, move counter and restart. The local model writes the scene, rules and status. Studio checks the format and script syntax and allows one more generation with the same model if needed. Other game styles have their own controls and limits.
- **Solo** sends your direction to the developer. **Studio team** also asks the Gameplay Designer and Playability Specialist for advice first. Check the project’s Build permission and use **Review mission** to approve the work. In **Scoped YOLO** the build button queues it immediately.
- With Test permission and a configured browser, the phone check tries the controls and restart. Extra gameplay checks can test a response after reset. For example, to require the exact words “At the pier”, enter `tap #action` and `expect text #status | At the pier` on separate lines. The manual check stays beside the private game on Canvas. Try it before accepting the revision.

**Film or video** · Choose **Stage these two shots**. Read the first picture, then the next. What should the audience hear before the picture changes? Edit framing, action and sound notes, then choose **Create storyboard**. Both shots start together in version 1 with links to the brief and plan. You can ask the Storyboard Artist and Editor to review the sequence before you have any footage.

Pin your own clips in the Library, select footage and trims for each shot and make a rough cut. The notes describe the intended sound. Add or edit the actual audio on the timeline. Render with FFmpeg.

**Review the production mission** · Read the assignments and use **Review permissions** to reach the existing approval controls. Keep the mission open to follow the current specialist. With scripting enabled, the page brings back the result when work finishes. Use **Refresh progress** if the connection drops.

- For a browser prototype, **Play on Canvas** opens that build. A failed browser check links to its report. If automatic repairs ran, the play button follows the best tested attempt from **Repair history**. Use **Play original** to compare. A passing test covers the recorded actions. Try the specialist’s manual check yourself.
- For a timeline render, play the private cut in the mission. Open **Check the shot and sound cues** for the originating storyboard. Replay starts up to half a second before the shot. Listen for the bell as the doors open. Would moving the sound earlier change what you expect to see? If the clip or trim changed, Studio labels it **Edited clip** and omits the old cue.
- Name the revision and choose **Save private screening** to open this exact render on Canvas. If a second tab already saved the same render, it opens the existing revision. The screening keeps the video and its captions available for hosting if you later accept and publish it. Saving it publishes nothing. **Compare the cut with the plan** on Canvas shows the originating storyboard version even if you edit the board later.

**Return to the work** · For a project started with **Explore this idea**, go back to **Idea and team**. Choose **Play this build** or **Watch this revision** under the plan you used. A newer, unrelated revision on Canvas won’t change that link. If you made a cut from storyboard v3 and then changed a shot, **Open cut from storyboard v3** and **Edit storyboard v4** let you decide which to revisit.

Run `node --test --test-name-pattern="one idea reopens|production permissions preserve" test/creative-guide.test.mjs`. Set `GAMEBRAIN_TEST_CHROMIUM` to your browser executable for phone-width playback and `GAMEBRAIN_TEST_FFMPEG=1` to include a cut from two generated clips and tones. Set `GAMEBRAIN_TEST_PRODUCTION_OPENBOT` to an installed Ollama model name to use OpenBot for the planning conversations and the local model for the game build. The checks restore each project to another directory, compare the plan links and verify the game files or the rendered video and both source clips.

#### Improve a game or a film from Canvas

**Game** · Play a saved build from the team plan. Post what you noticed and choose **Revise this game**. For example, “I tapped Turn and saw the counter change, but I couldn’t tell which way the ferry went.” Review the move, response and manual check. If the original phone test finished, keep its extra checks to repeat the same steps or edit them to try something new. The mission links the original report and tells you whether the steps match. Play the new revision yourself. A passing counter check still leaves the question of whether you can see the turn.

For a single button, try “Change only the label on #action to Steer left.” Studio can restrict the edit to that button’s text when the saved game has a unique, plain label. The same works for #reset. A request that names both controls or a game with duplicate labels uses the ordinary code review path.

**Film** · Pause a saved FFmpeg timeline preview, mark the time and post a note such as “I saw the doors open before I heard the bell.” Choose **Revise this moment**. Your note stays with the screened clips, original trims and matching storyboard cue even as the timeline changes. A private screening saved from a timed editing mission can be revised again using that edit’s saved clip order and trims. An imported movie or a preview without a supported timeline can still take notes.

Check the audio choices. Separate sound effects stay with the original. You can select music and, when available, use narration or caption timing. The Film Director proposes cut A. The Editor sees A, proposes B and explains a preference. If a free-paced B repeats A or fails validation, the Editor can retry once with available trim choices. Listen for the bell in both previews. Choose **Save A for private review** or **Save B for private review** to open that exact video on Canvas. You can also open either option as a separate editable cut.

**Compare with original** starts with your note. Turn it into a question you can answer by trying both versions. Record your preference, choose whether to accept that revision, then prepare its campaign and preview the listing. Saving a release draft keeps it private. Publishing is a separate action.

#### Invite a first-time viewer

Suppose a whistle means the last train has already left. Someone watching for the first time might think it announces an arrival. Ask what happened before you explain what you meant.

1. Open the saved preview in **Canvas → First screening**, or follow **First screening** on the revision preview. Use a finished timeline render or an imported MP4 or WebM. Imports require ffprobe on the Studio host. A game engine and a public listing are optional.
2. Check the whole file, including its metadata and captions. **Create single-use link** lets the first person to start the screening access those materials for up to 15 minutes from creation. Give it privately to one viewer. A loopback link works on this computer in a separate browser profile. Another device needs access to the configured private HTTPS address. Keep your own Studio session signed in.
3. The viewer chooses **Start screening**, plays the video and selects **Mark this moment**. **Replay with lead-in** keeps their draft and original mark. **Move mark here** updates the time and playback settings. **Share response** sends one note. **Leave without sharing** sends none. Ending the invitation, signing out of the issuing session or restarting Studio closes further access. A viewer may retain bytes already received.
4. Open **Replay and review this moment**. The player starts at the mark with the reported mute and caption settings. Those settings describe the video player at that instant. They cannot tell you what someone heard on their device.
5. Optionally add your intent and choose **Draft film team review**. Authorize the mission when ready. Under scoped YOLO, **Ask film team now** starts the review. Both require a configured local model with **Plan** for Local specialist conversations. The lead delegates a focus, the director identifies a possible misunderstanding, the editor suggests a single change and the sound designer chooses a question for a fresh viewer. They work from text and choose among bounded suggestions. You decide which edits fit the footage. **Return to the viewer’s mark** brings the advice back beside the response.
6. **Save moment to Canvas** keeps the response once. For a mark in a saved timeline’s picture track, open **Revise this moment → Copy the screened timeline**. Edit the copy and render it. The new revision starts with an empty response list. Invite someone new and ask the same opening question. Imported files without a timeline support review and notes only.

Schema 90 adds private screening responses. Back up Studio and its managed assets together before upgrading a populated host. To go back, use a matching earlier application and pre-upgrade backup. Invitations expire on restart.

For the automated rehearsal, enable `GAMEBRAIN_TEST_FFMPEG=1` and set `GAMEBRAIN_TEST_CHROMIUM` to a Chromium executable. Run `node --test --test-name-pattern="first screening|a muted screening" test/creative-guide.test.mjs test/film-feedback.test.mjs`. Optionally set `GAMEBRAIN_TEST_SCREENING_OPENBOT` to an installed local Ollama model for a live OpenBot handoff. The default rehearsal uses scripted replies. With `GAMEBRAIN_TEST_OPENSSL` set to an OpenSSL executable, `node --test --test-name-pattern="first play on the private HTTPS" test/game-cinematics.test.mjs` checks both guest routes with a loopback relay.

#### Compare first impressions

Suppose one viewer thinks the train is arriving, and another describes an empty platform. Before changing the edit again, check whether the second viewer watched with sound. The same question comes up when someone guesses the correct move in a game. What told them what to do?

1. Open **Compare first impressions** on a comparison of two video previews or two gameplay cues. Choose one of the latest 30 responses on each side. If a side is empty, invite someone new and refresh the responses. For a recut made from a viewer’s Canvas note, open a new viewer’s mark and choose **Compare with the original response** to start with those two marks.
2. **Compare responses** shows each person’s own words. Replay each cut from its own mark or check the player’s explanation against the reported move. Check for differences in sound, captions or how the player left the scene. A player can decline to share a move. Two invitations could also reach the same person.
3. Write down what you noticed and one thing to try next. On a phone, use **A** and **B** above your note to revisit either response, then **Your observation** to come back. **Save pair and observation** keeps both exact responses even as new ones arrive. You can reopen them under **Saved pairs**. Your verdict stays separate.
4. To share this pair and your observation with the local team, use **Draft team review** and authorize the mission, or **Ask the team now** under scoped YOLO. Both require **Plan** for Local specialist conversations and a configured model. For a game, first record your own playtest verdict. A lead delegates a follow-up test to the Film Director, Editor and Sound Effects Designer or the Gameplay Designer and Playability Specialist. They choose from bounded suggestions using text alone. Follow **Return to first impressions** to see their advice beside the pair.

Schema 91 adds a private table for pairs and creator observations. Keep the pre-upgrade database, matching application and managed assets together for rollback. To rehearse both paths, run `node --test --test-name-pattern="first screening|a first play response" test/creative-guide.test.mjs test/game-cinematics.test.mjs test/film-feedback.test.mjs` with the browser and FFmpeg settings above. For live local handoffs, set `GAMEBRAIN_TEST_SCREENING_OPENBOT` for film and `GAMEBRAIN_TEST_IMPRESSIONS_OPENBOT` for gameplay to an installed model. Run one file at a time on a shared model host.

#### Run a private retest

You can test the team’s idea before editing again. For example, try the same cuts muted to see what the pictures communicate. In a game, ask both players to skip the scene if you want to know whether the next action makes sense without the cinematic.

1. Open a saved pair under **First impressions**. **Review the team’s plan** carries over the Film Director’s or Gameplay Designer’s question and the playback condition chosen by Sound Effects or Playability. To run your own test, choose **Set up a retest**. Older discussions without saved choices also start here.
2. Choose a question and a condition, then **Prepare retest**. Check that you can share the complete video and captions or game build. Create links A and B separately. Give them privately to two new people, one version each. Stay signed in. The links expire after 15 minutes and can each start once. A guest who leaves without sharing frees that slot for a new invitation.
3. A viewer sees the playback instruction before watching. A muted trial starts muted. The viewer can change settings and sees the question after marking a moment. A player sees the scene instruction before playing and answers after **Finish playing**. Sharing a first move remains optional. Guests receive the same question. The other version, earlier responses, team discussion and verdict stay in Studio.
4. Return to the retest to review both answers and compare the reported settings with the plan. Two players who both watch through the end still missed a request to skip. Record what you learned, including any mismatch. **Save pair and observation** links the new pair to the original. A fresh team review shares the current plan, the selected answers and your new observation. Your earlier verdict remains intact.

Studio can compare the video player settings at a mark and the exit reported by the game. It cannot verify device volume, whether the guests were different people or whether either version improved. Look for other clues too. A caption that reads “Train whistle” can explain a viewer’s prediction even when the video was muted.

Schema 92 saves the plan and its two response slots in Studio. The single-use links expire on restart. Reopen the original pair to continue an unfinished retest and create links for any empty slots. Keep the matching application, database backup and managed assets together for rollback. The first impressions rehearsal above also covers private retests.

#### Try one change

On a saved pair under **First impressions**, look for **Try one change**. A retest asks new people about the same versions. This option lets you make a new version to try yourself.

1. Read the Editor’s or Gameplay Designer’s suggestion if you asked the local team. They work from the reports and a list of available changes. They can recommend waiting. You can choose a different option or work without a team review.
2. For a film, choose a line that was visible at the viewer’s mark. Move it a quarter second earlier or later. The Studio render needs a separate caption track, one active line at that mark and enough room in that direction. The words, reading time, picture and sound stay the same. An imported clip without a saved render or a caption printed into the picture won’t offer this change.
3. For a game, move the marker or sound caption toward the opposite edge. Studio uses the saved cinematic build without live characters. The clip, instructions and sound stay the same. Check the hint after Skip and full playback. Small screens can cause the hint to shift to avoid a control.
4. Select **Create private comparison**. If you chose B, the original in this comparison is B. Canvas follows the newest revision unless you pinned a working version. In the film player, replay each version from just before the caption appears. Watch once with sound to check timing and once muted to check what the words reveal. In a game, check where you look first and whether you can see the next control.
5. Under **Comparison verdict**, take notes on both versions. Add the notes to your draft if useful. Record a separate verdict or leave it open. **Back to first impressions** returns to the saved pair and its private comparisons. A repeat request for the same edit opens the same comparison. Creating a copy never publishes it.

Schema 93 links each saved response pair to its own edits. Each edit needs storage for a private video or web build. Restore the matching application, database and managed media together. Use the [first impressions rehearsal](#compare-first-impressions) to check both edit paths, including a relocated film restore.

#### Ask the team what to look for

On a revision comparison, give the team one question you can answer by playing or watching. Try “Does the button tell me where the boat will go?” or “Does the bell give me time to anticipate the doors opening?”

- **Browser game** · Switch between the original and revised playtest frames. These show where each test ended, which can be after a restart. Choose **Play here** to try the selected build. Switching versions closes that player and starts the other game fresh. **Show test frame** ends play and brings back the saved image. Open a report to see the actual script. The Gameplay Designer proposes a check, the Playability Specialist responds and the Game Systems Lead brings both reports together.
- **Film** · Replay the original and the revision. GameBrain follows the marked use of the clip through trims and reordering. If the edit drops or repeats the moment, the new cut plays from the beginning. The Editor picks a viewing exercise. The Sound Effects Designer reads it and picks a listening exercise. The Cinematics & Editorial Lead uses both replies to choose a final playback exercise and question. Each selects from prepared choices using your question and the saved timing. Only a unique match can support advice about the picture arriving earlier or later.

Choose **Draft team discussion** and review the three Plan tasks. In scoped YOLO the button starts the discussion. The team receives text evidence. You judge the actual picture, sound or gameplay. Studio labels prepared advice **Studio exercise**. If a game reply ends mid-sentence, invents a timestamp or fails the reply format, the specialist gets one chance to select a prepared exercise. An invalid film selection also gets one retry.

Return to the comparison from the mission and choose **Record a preference** to see the lead’s advice and the decision together. Expand **How the team reached this advice** to read both handoffs. Switching versions and expanding the handoffs keep your unfinished observations on the page. You still choose the verdict.

The game view follows a guided edit or the latest completed **Shared browser playtest** for the pair. Running a new shared test keeps the earlier advice with its original evidence. The film view follows a revision saved from a timed Canvas edit. Other comparisons keep their existing players and review options.

#### Plan another revision

After recording a verdict, open **Plan another revision** on a supported game or film comparison. Either version can be the starting point. If the verdict was inconclusive or the two versions were equivalent, choose one explicitly.

To keep playing or watching while you talk, [discuss a version on Canvas](#discuss-a-version-on-canvas). To send a question directly from the comparison, follow these steps.

1. Write what you want to share. Try “I could see the turn but I still couldn’t tell which pier I was heading for” or “Let me hear the bell before the doors open.” The team gets your message, the comparison criterion, the selected version and the available test counts or timing. Your private observations and verdict stay on the comparison.
2. Choose **Draft revision discussion**. The department lead assigns the work. For a game, the Gameplay Designer passes an idea to the Playability Specialist. For a film, the Editor passes it to the Sound Effects Designer. The Main Studio Agent weighs their suggestions and proposes two directions. All four tasks need **Plan**. In scoped YOLO the discussion starts immediately. You can follow it on Canvas or return through **Open latest discussion**.
3. If you started from a [team experiment](#try-one-change-with-the-team), **Try this check on Canvas** opens the version you chose. You can try the specialist’s check before deciding whether you need an edit.
4. To try an edit, open **Use this direction** on the mission or **Edit direction for Canvas** in the live conversation. For a team experiment, edit the suggestion and choose **Save direction and continue**. Other comparisons use **Post direction on Canvas**. Studio saves a note on the selected version. A supported game opens for revision. A timed film opens the editor with the clips from that screening. If the new cut dropped or repeated the marked picture, watch the full cut and mark the moment yourself.

The discussion preserves the test reports it used, even after a new shared playtest. A new note leaves both versions in place. Starting another build or render is a separate action. Review, acceptance and release stay with you.

#### Find your first audience

Your first brief can start a marketing conversation before you have a build, footage or release date. Choose **Find your first audience** on Canvas or **Audience** in the planning guide.

1. The Marketing & Audience Lead is selected to assign the work. The Audience Researcher suggests who might care. The Positioning Strategist turns that idea into a pitch. Turn delegation off to hear independent suggestions. Keep both specialists, the suggested focus and the Main Studio Agent comparison with the default action choice to get two campaign ideas.
2. Compare the pitches. Each opens with words checked against your saved brief, followed by the team’s suggested question. Read one pitch on its own and write what you expect to do, see or discover. Look for that moment in the brief. If a ferry game promises a race and the brief describes docking, change the pitch or reconsider the design. Audience interest is still a guess.
3. Choose a plan and select **Review campaign brief**. The first time, you can edit the proposed audience, pitch and private test. If you already have a campaign brief, the suggestion appears beside it and your own text stays in the fields. **Save brief** updates your private campaign. A newer save on another device takes precedence over a stale form.

The private test needs no mailing list, ad budget or external posting. The project brief and campaign brief stay separate. [Game and film rehearsals](../test/creative-guide.test.mjs)

#### Let a lead assign the work

In **How the team works**, select **Let the … Lead assign the work**. The Game Systems Lead directs a game discussion. The Cinematics & Editorial Lead directs a film or playable film discussion. Choose up to six specialists in the order shown. With a Main Studio Agent comparison, choose at least two. Leave delegation unchecked to collect independent answers.

The lead writes a short planning assignment for each person you chose. Check the handoff order before approval. The first specialist gets their own assignment. Each later specialist also receives up to 1,600 characters of the preceding reply from this discussion. Follow **Assigned by** and **Follows** on Canvas to see the original reports. The mission shows exactly which passage the next person received. A missing or failed handoff stops dependent work. Pausing holds the next assignment. Work already sent can finish.

With delegation on, the default planning focus gives each proposal one **Plan** task. The [playable film guide](#take-a-team-proposal-into-the-film-editor) also does this with independent replies. Edit the focus or choose an explicit action comparison to let the Main Studio Agent use other assignments within the project’s scope.

On December 13, 2026, the embedded OpenBot transport ran three private discussions with Ollama `qwen2.5:7b` under Ubuntu WSL. Each used a fictional brief. The same local model took separate turns in each role. Here is what the teams proposed.

| Brief | What passed between specialists | Turns including the lead and the Main Studio Agent |
| --- | --- | --- |
| Game · *Night Ferry* | The Gameplay Designer proposed smooth steering. The Playability Specialist asked whether a player lining up with the piers could tell the ferry was turning. | 4 |
| Film · *The Lift* | The Film Director proposed an overhead shot. The Editor placed the cut against the bell. The Sound Effects Designer suggested a short metallic chime. | 5 |
| Playable film · *The Lift* | The Film Director staged the choice. The Gameplay Designer linked ringing the bell to sunrise and waiting to a moonlit platform. The Playability Specialist proposed trying both paths. | 5 |

In all three discussions the Main Studio Agent compared the reports. Selecting one proposal created a draft. These runs tested planning and handoffs. They did not build the game, render the film or playtest either ending.

The same prompt can produce different advice. In one rehearsal a specialist replaced waiting with a long press. In another, both routes led to sunrise. The revised guide asks each specialist for both paths and presents the original brief after the previous suggestions. In the next run all three specialists retained the two endings, but each proposed task emphasized one path. Use **Check both plans against your brief** in the mission before choosing. For this example, try ringing the bell and doing nothing in each timing version. That gives you four checks.

To repeat the [guided discussion check](../test/creative-guide.test.mjs), set `GAMEBRAIN_TEST_GUIDE_OPENBOT` to an installed local Ollama model with structured output support. Use `GAMEBRAIN_TEST_CODEX_EXECUTABLE` for the native executable if Codex is outside PATH. Run `node --test test/creative-guide.test.mjs`.

### Start from an idea

Choose **Studio → Start a game**. Try **Moon Ferry**, **Under glass** or **Last frequency**, or describe a move, a response and a way to win. Edit the title, creator credit and public description separately. Only the private Canvas receives the brief. A game can reflect details you told the model, so play it before sharing.

**Save idea only** stores the project and brief without creating an execution scope or requesting generation. Later, choose **Build prototype** beside the brief. In a game’s live player, **Post as new brief** starts a fresh direction. **Post to chat** ties a note to the game you’re playing so you can [revise that version](#revise-a-game-from-chat).

| Choice | Result |
| --- | --- |
| Illustrated choices | The model writes three to six decisions, clues, button labels, setbacks and an ending. The Studio player illustrates the harbor, garden, ridge or orbit. Choose with touch or A and B. Two mistakes end the run. Press R to restart. |
| 3D sky courier | The model designs a six-gate flight. The bundled Three.js player draws the world, steers the plane and scores ring crossings. [Try Ember Post](#fly-a-3d-courier-route). |
| Custom 3D | The developer writes the scene and rules in JavaScript. Studio supplies the Three.js renderer, three buttons, score and restart. [Try Rainwright or Windkeeper](#build-a-custom-threejs-game). |
| Custom code | The model writes a self-contained HTML game. This is experimental. Models can miss controls, return incomplete code or generate a game that fails its checks. |
| Solo developer | The chosen build model receives the brief directly. |
| Studio team | The Gameplay Designer proposes a loop. The Playability Specialist reads that proposal. The developer receives up to 1,100 characters from each handoff with the original brief. |
| Review mission | Inspect the tasks and the build model before choosing **Approve mission and queue work**. |
| Scoped YOLO | Queue immediately within the displayed scope. The setting persists for the project. A host-wide dispatch hold still applies. |

Set one of `GAMEBRAIN_OMARCHY_MODEL`, `GAMEBRAIN_OLLAMA_MODEL` or `GAMEBRAIN_LM_STUDIO_MODEL` to use an installed local text model. When `GAMEBRAIN_TRIAL_MODELS` is configured, its entries supply the build selector. Team planning needs a running Studio text model. The separate comparison trial still needs two distinct installations.

For an unconfigured project the first build creates a local execution scope using the empty `prototype-work` directory in Studio state. It allows Build for `gamebrain-model-trial`, plus specialist Plan and browser Test only when selected. A project with an existing scope keeps it unless you explicitly [add production permissions](#take-a-chosen-plan-into-production) or update the scope in **Missions**. No publishing or project source editing is part of this mission.

Choose **Open live Canvas** to watch progress. The developer saves the private revision automatically. **Play on Canvas** on the mission opens that exact result. With `GAMEBRAIN_BROWSER_EXECUTABLE` configured, **Playtest on an emulated phone** runs Chromium at 390 × 844. A failed check saves the final frame and a Workbench finding. Custom code starts with the first move and restart. Illustrated games get two playtests.

For an illustrated game, choose **Edit decisions** under the Canvas player to adjust its clues, correct and incorrect choices, consequences, ending and artwork. **Save and play revision** creates a new private game and keeps the source revision and its playtests intact. Test the new version separately. Editing these decisions uses no model.

#### Take a finished cut into a game

Start in **Content Studio**. Open a cut with a verified render and choose **Use in game**. You can also pick a version under **Earlier renders**.

1. Choose **Play this cut in Signal Keeper**. Start the shift, watch your opening and try to route the first train. Replay and skip the opening. Can you tell which platform you need both times? This private preview works before you have a game project. It saves nothing.
2. To keep the scene in your own game, return to the cut and select a saved browser game and revision. You can choose a game from another project. Confirm the destination before **Pin and choose event**. Pinning adds the video to that game’s private Library. Repeating this step reuses the same version. Games with live character bindings need a separate integration.
3. Choose the move, decision or outcome. In an existing revision, select **Try new cut here** for one event. **Undo replacement** restores your previous choice. If the browser export has its own event handler, enter the precise name the game calls, such as `shift.start` in [Signal Keeper](../src/signal-keeper.html). [Connect a browser engine](#connect-another-browser-engine) explains the call.
4. Give the revision a name and choose **Save and play**. Timed captions supplied through the cut follow it into the new game. The package contains a WebVTT file for hosted play and the same timed text for offline play. Check the words on mute. Confirm the rights for both the video and the captions before sharing. The source film and previous game remain available.
5. On Canvas, ask the transition team how the player can tell what to do next. The team receives the event, the cut’s duration, whether it has timed captions and your question. Describe what actually happened when you watched and when you skipped. You can [compare two gameplay cues](#try-two-cues-when-control-returns) on a saved game and try another cut with the chosen cue.

To exercise the private rehearsal, game handoff, earlier render, captioned replacement, offline game and relocated recovery, set `GAMEBRAIN_TEST_CHROMIUM` to the browser executable and `GAMEBRAIN_TEST_FFMPEG=1`. Run `node --test --test-name-pattern="a finished film cut crosses" test/creative-guide.test.mjs`. Set `GAMEBRAIN_TEST_SCENE_OPENBOT` to an installed Ollama model to exercise the five local assignments through OpenBot.

#### Make a playable clue

One player watches a clip and another reads a scene description. Can both figure out which radio channel to call? Start with the [three trawlers in North Sound](../fixtures/film/north-sound/README.md) or your own finished cut. This makes a standalone Three.js game in the same project. You can start from a film project without an existing game.

1. In **Content Studio**, open a rendered cut, choose **Use in game → Make a playable clue** and play the exact clip. Use an MP4 of up to 64 MiB. A short scene works best. On a phone the whole file must fit into memory.
2. Describe what changes and enter the right answer. For example, “Two boats have a light, one at each end. The red boat is between them.” Give the red boat channel 7. Optionally keep your exact question, such as “Which trawler lost its mast light?”
3. To ask for a draft, configure a local text model and allow **Plan** for **Local specialist conversations**. Gameplay writes the question and alternatives. Dialogue chooses two hints and a radio call, then writes the ending. Accessibility checks the written puzzle. The Game Systems Lead recommends a first playtest. The team receives the text and earlier handoffs. It cannot judge the footage. Open **Review and edit team draft** from the completed mission. You can also write every line without a model.
4. Decide what to keep. Leave a way to tell the channels apart without using color or sound. Give the revision a fresh private label and allow **Build** for **Playable Film Assembly Specialist**. Select a manual playtest or allow **Test** for **Browser Playtest Specialist** and configure Chromium. Approve the mission or use automatic execution in the current project scope. Asking the team to write never starts the build.
5. Open **Play radio game**. Try one wrong channel. Does the reply help without giving the answer away? Tune the correct channel, send a pulse, replay the clip, then send the other two. The game remembers the charge. Reset and try the written path. The 16 automated steps exercise the channels, pulses and reset under desktop or phone emulation. They start and skip the clip, or use the text for cuts under two seconds. Check the clue, captions and pacing yourself.
6. Choose **Download offline game** to save one HTML file. It contains the picture and audio, player captions, scene description, replies and correct answer. Anyone with the file can extract these. Confirm your rights before sharing. Studio keeps the revision label and team notes private. **From this cut → Edit a copy** starts a new revision without changing the tested one. Recheck the new version before sharing.

#### Play a film scene inside a game

Already in a saved browser game? Open **Canvas → Add cinematics** or **Edit cinematics**. Under **Recent cuts in this project**, preview up to six finished cuts. Check the render time and captions, especially when two versions share a title. **Pin and choose event** brings the selected cut and its caption track into this exact game revision’s editor. If you’ve already changed the event form, the new editor opens in a separate tab. **Save and play** creates a new private game revision. For older cuts and cuts from a different project, use [Content Studio](#take-a-finished-cut-into-a-game).

Try a ferry crossing. Let the first successful decision bring the ferry to the pier. Play a short arrival shot, then ask the player to follow a bell. A player who skips the arrival still needs to know where to go.

1. In **Library**, pin a finished MP4 or WebM to your game project. If Director already pinned an approved render in the linked project, use **Approved Director render**. The event plays the whole video. The storyboard keeps its separate shot trims. Confirm that you can distribute the media with the game and include required credits.
2. In **Canvas**, choose the saved browser game, then **Add cinematics**. Select the first decision and preview the clip. Use **Add event** for another moment. One clip can serve several events. Each event takes one clip, up to 12 events.
3. Give the revision a name and choose **Save and play**. Let the shot finish once. Check where you are, what you hear and what the next input does. Restart, trigger the same event and press **Skip** or Escape. Check the same things. If the video fails, the player returns to the game.
4. Choose **Edit cinematics** to try another cut from the original build. Saving always creates another private revision. The original game stays editable. Existing revisions and ZIP exports keep the packaged video even if you unpin its Library version later.
5. Choose **Ask the transition team** under the game. Select a saved event and describe your observation. With local planning enabled, the Cinematics & Editorial Lead assigns work to the Editor, Sound Effects Designer and Playability Specialist in order. The Main Studio Agent compares a visual landmark with a sound cue and a caption for muted play. Both cues belong in gameplay so even an immediate skip preserves the hint. In mission mode review and authorize the discussion. YOLO starts planning automatically when you submit the question. These agents receive text about the saved event. They cannot see or hear the scene. You still choose and test the cut.

Illustrated games support successful decisions, setbacks and both endings. A sound clue for the next decision waits until the clip finishes or is skipped. Single-button games count moves from one. In Studio’s custom Three.js player a win or loss takes priority over a move, the simulation clock pauses and held controls release. Games with attached live characters keep their existing bindings and cannot be repackaged here.

##### Try two cues when control returns

If the story already depends on a particular clue, open **Keep a clue in both proposals** when asking the team. For example, enter **Follow the bells** and choose **Church bell**. The Editor places those words on a marker. The Sound Effects Designer keeps the same words in the caption and uses the chosen preset. The Main Studio Agent must preserve both in the proposals. This lets you compare delivery while holding the wording steady. Leave both fields empty for fresh ideas. Review suggestions against the actual game before using them.

1. Choose **Try both cues in the game** in the completed discussion to edit the team's suggestions. The Editor proposes a marker, the Sound Effects Designer chooses a preset and a caption, and the Playability Specialist selects a check. The Main Studio Agent recommends a version and a test to prioritize. Studio supplies the playback instructions from the available controls. You can also choose **Compare gameplay cues** under the saved game on Canvas and design your own without running agents.
2. Name the comparison and choose a saved event. Put a short marker like “Follow the pier lights” in one of nine screen positions. For the other version choose a sound, press **Listen** and write a caption like “A bell rings from the pier.” The marker may shift vertically to clear text and buttons. Check that it points to the right place, especially on drawn or 3D scenery.
3. Choose **Create playable comparison**. Allow space for two private copies of the game and its packaged media. The original stays on Canvas. Switching between **Marker** and **Sound** restarts the game and keeps your unsaved notes on the page.
4. Skip the scene and take one action. In a supported game, check the suggested move and result. Choose **Keep first move** to attach it to this observation. Add a note in your own words. You can remove or replace the move without erasing the note. Restart and watch the whole scene. Repeat for the other cue. Use the same mute setting on both paths. Older revisions and games without move reports still accept notes.
5. **Record verdict** saves all four observations and the moves you kept. Choose a favorite, a tie or another check. **Draft team review** prepares a mission for approval. With scoped YOLO, **Run team review** starts planning. The team gets the cue settings, verdict and saved observations. For this retest, the Editor and Sound Effects Designer suggest placement and sound while keeping your marker and caption. The Playability Specialist explains the next check. You can edit the Studio lead’s proposals before playing.
6. Reopen either saved version on Canvas and choose **Replay cue comparison** to revisit the verdict and team reviews. **Edit cinematics** keeps each hint with its event when you change the clip. Choose **Remove gameplay cues in this revision** to clear them. Export and release remain separate decisions. The hint travels with the game. The comparison notes and team discussion stay private.

##### Retest a revised scene

Suppose you trim a train scene from three seconds to two. Can players still find the signal? Keep the same hints for one test so you can judge the edit.

1. In **Content Studio**, open **Use in game** on the new render of the same cut. If a preferred game revision still has the earlier render pinned, Studio suggests the most recently reviewed match. **Pin and preview replacement** pins the new cut privately and selects it at the reviewed event. **Undo replacement** switches the selection back. The pin stays in the Library.
2. Choose **Save and play** to make a private revision. You can also start in **Edit cinematics** on a reviewed game. Replace just one video or caption track at a tested event and keep the hints. Adding or removing events, changing several scenes or clearing the hints calls for a fresh comparison.
3. On Canvas choose **Repeat the earlier test**. Check the marker, placement, sound and caption, then choose **Retest both cues**. To try new hints instead, use **Choose different cues**.
4. Switch between **Earlier cut** and **Revised cut** with each hint. Switching restarts the game and keeps your draft on the page. Expand **Earlier verdict** to read the old notes. Only the revised cut can supply new moves or save a verdict. Record it before leaving the page.
5. Ask the team to help interpret the result. It receives the previous verdict, what changed and your current evidence. If both video and captions changed, watch both cuts on mute and skip both. A difference after watching gives you a reason to check the closing shot and captions separately.

##### Invite a first-time player

A player can find the right button and still be guessing. Try this before explaining your intended route.

1. On either a new or reviewed gameplay cue comparison, open **First play**. This opens a separate tab so your draft stays on the comparison page. Choose **Marker** or **Sound**. The guest sees the chosen game without your instructions, notes, previous verdict or the other version.
2. Review the whole game build, including its packaged media. Anyone with the fresh link can be the first to start and can access those files. Use only a build you can share. Choose **Create single-use link** and give it privately to one person. Studio does not send it for you.
3. Stay signed in. A loopback address works on the host computer only. Use a separate guest browser profile, never your signed-in profile. A second device needs access to the same configured private Studio address. The invitation opens no new listener and grants no Studio account.
4. The player selects **Start playtest** and tries the game without guidance. The link lasts 15 minutes from creation. The player should keep the tab open. **End playtest**, signing out of the issuing session or restarting Studio closes further access. Files the guest already received may remain on their device.
5. **Finish playing** lets the guest report what they expected or where they got stuck. They can review the exit and mute state, opt in to including a reported move, or leave without sharing. An older game that reports no exit still accepts a written note. No name is required. The guest can read that you may share their response with the private AI team.
6. Compare the note with the action in **Player responses**. Try the other version with someone new. Record your own verdict on the comparison. Then open **Review this note with the team** and check **Include this player response** to add just that response to a team review. Choose whether to authorize the draft, or use an existing scoped automatic plan. The Playability Specialist suggests what to ask a new player. One response alone cannot tell you which cue works better.

7. To review both cues together, [compare first impressions](#compare-first-impressions). The team receives the two responses you select when you ask for the review.

Studio schema 89 adds saved responses to the host database. A database backup includes them. Invitations and open play sessions live in memory and expire on restart. Before upgrading an existing Studio, keep a tested database and asset backup. For rollback to schema 88, restore that earlier backup together with its matching application and assets. A previous Studio cannot open the upgraded database.

##### Check the first move

In Signal Keeper the goal is platform 4. Suppose you set switch C after Skip and the train still points to platform 1. After watching the film you set A and the train points to platform 3. Which track does the player need to choose first? Try a hint about the lower line, then replay both ways. Platform 3 is an intermediate result. Changing the goal to platform 3 would teach the wrong lesson.

If the move matches but the results differ, check the starting game state. If the mute settings differ, repeat both on mute to test the words alone. The time beside a move includes pauses and interruptions. One attempt cannot prove a cue works. The comparison uses game reports you choose to keep. A game can report an incorrect result. Your decision stays separate from the team’s advice and from release approval.

##### Find an event by playing

Start with an [uploaded browser game](#browser-export-uploads) that already calls GameBrain when something happens. Try [Beacon Run](#beacon-run-example) with a short lighthouse shot.

1. In **Canvas → Add cinematics**, choose a pinned clip or [bring in a finished cut](#take-a-finished-cut-into-a-game). Choose **Find an event by playing** in the row you want to edit.
2. Play the original game. Tap the yellow beacon on the right or press **3**. The boat reaches **Second light** and the game sends `Light.1`. Choose that name and **Use event**. If you keep sailing, choose from the events in play order. **Close** leaves the row alone.
3. Name the revision and **Save and play**. Try the same crossing twice. Watch the clip once and skip it once. Both ways you should reach **Second light**. Choose left, then middle to reach **Safely moored**.
4. From the saved revision, **Ask the transition team**. Give the crew a goal such as “Tap the next yellow beacon to steer the boat.” The Editor can suggest a marker, the Sound Effects Designer a captioned cue, and the Playability Specialist a test. Compare the next move on both paths, including on mute.

The rehearsal shows the first 24 distinct valid names reported by the game. It keeps capitalization and ignores repeated calls. It plays without Studio clips and returns `unbound` to the game. A game can report the wrong name, so check the saved result. The list disappears when you close the window. Unchosen names, footage and raw input stay out of the team brief. The saved event name travels with the game. Keep names free of private information.

If a moment never appears, try the action that changes the game state. You can type a known name manually. If the game has no call there, [ask the team](#ask-the-team-to-connect-a-missing-event) or [add it yourself](#connect-another-browser-engine).

[Private rehearsal checks](../test/game-cinematics.test.mjs) · [Three.js import, team discussion, cue comparison and restore](../test/creative-guide.test.mjs)

##### Ask the team to connect a missing event

Suppose the player tunes a radio and sends three pulses. The third successful pulse should start a scene. A missed pulse or a fourth press should leave the player in control.

Start with a custom browser game and its **editable source**. An exported game alone may lack the original project. Confirm that **Project folder** contains the source for this game. Configure [local source review](#embedded-source-review) with native Codex, an installed Ollama model in `GAMEBRAIN_CODEX_REVIEW_MODEL` and **Plan** for the Project Source Review Specialist.

1. In **Canvas → Add cinematics**, choose **Ask the source specialist to connect a missing event**. The request opens separately so you can return to your draft.
2. For [Weather Signal](../fixtures/three/weather-signal), enter “The third pulse restores the signal on channel 7.” Name it `signal.restored`. Choose **Browse project files** and select `station.mjs`. Pick the file that decides whether the player succeeded. The specialist receives the selected source and request. Your film stays out of the request.
3. Choose **Draft event proposal**. Authorize it, inspect the edit and choose **Preview without applying**. For trusted projects you can also [propose and build in one mission](#preview-a-source-change). Build tools can run generated code with the host account’s permissions. Choose Vite for this example. Other projects need their own supported builder and engine-specific connection.
4. For a [QA Lead check](#plan-a-preview-in-plain-language), use **Phone**. Enter `Select channel 7` and `Tap Send a pulse 3 times` on separate lines. Studio supplies the proposed event as the expected result. Leave the steps empty for a build alone.
5. After a pass, choose **Add a clip at signal.restored**. Confirm the event, choose a pinned clip or a recent cut and **Save and play**. Try a wrong channel, then send three pulses on 7. Watch the scene and try a fourth pulse. Restart and repeat with Skip. Both paths should leave the signal restored without replaying the scene.

The browser checks the first report of that exact name after the last input in an isolated rehearsal without a clip. The game supplies the name, so play the saved version to check timing, audio and the first move back. An [independent browser test](#browser-qa-missions) can end with `expect event | signal.restored`. Use the original game or staged build before inserting clips. Rehearsal keeps the first 24 distinct names. Applying source changes and releasing a version are separate decisions.

To repeat the [Weather Signal test](../test/roundtable-web.test.mjs), set `GAMEBRAIN_TEST_VITE=1`, `GAMEBRAIN_TEST_FFMPEG=1` and set `GAMEBRAIN_TEST_CODEX_EXECUTABLE` and `GAMEBRAIN_TEST_CHROMIUM` to the local executables. Run `node --test --test-name-pattern="a missing cinematic event" test/roundtable-web.test.mjs`. The local model replies are scripted. The Codex transport, Vite build, browser and video playback run locally.

##### Test the first move after Watch and Skip

Suppose a cut ends at a radio station. Can the player reset it immediately, even after skipping the shot? Start with a saved game where you have already [checked the event](#ask-the-team-to-connect-a-missing-event) on the original export. The new test plays the **saved game with its clip** twice.

1. In **Canvas**, open **Test the first move after Watch and Skip**. Select the event and check **Review the recorded moves**. The Browser Playtest Specialist uses the same phone or desktop profile and inputs as the original test. It runs each path in a fresh browser.
2. In Weather Signal, choose **Button label**, enter `Reset station` and look for `Signal charge 0 / 3`. Pick a result that first appears *after* the move. A status that was already visible cannot confirm the move worked.
3. Choose **Draft both checks** and review the steps. **Run both checks · Scoped YOLO** is also available under that scope. The report lists Watch and Skip separately. Open the final frame to inspect the first failure. If both pass, the frame shows the Skip run.
4. Choose **Review with the transition team**. Check the event, next action and editable summary. The checked box attaches the two pass or fail results from this exact report, even if you have run another test since. To leave them out, clear the box and edit the brief. Request the discussion when ready. You still judge whether a new player will understand the cue and whether the cut feels right.

For a keyboard game, try a single key such as `r`. With a canvas, use **Manual playtest step** for an input like `tap #game | 40,80`. A result such as `expect pixel #game | 40,80,#22aa66` checks for a new color at that point. Pick a stable feature of the game, away from animation. A match confirms the observed change. It cannot establish the cause or prove all game state is identical.

The form looks for recent passing event checks on the matching original browser build and requires **Test** access. You can use one clip for several events. The player identifies the event when the clip starts. If an older player cannot distinguish repeated shots, save a new cinematic revision. Keep clips under a minute. If the form is absent, check the scope and run a fresh event check on the original. The two runs are private. They leave the saved game, creative verdict and release decision alone.

The [canvas regression](../test/game-cinematics.test.mjs) deliberately turns a light green after Watch and red after Skip. Set `GAMEBRAIN_TEST_FFMPEG=1` and `GAMEBRAIN_TEST_CHROMIUM` to the Chromium executable, then run `node --test --test-name-pattern="the first move can pass" test/game-cinematics.test.mjs`. The Weather Signal test above covers the two successful paths, an unchanged result and the handoff to the crew.

##### Improve the film or the game and repeat the check

Open **Improve and retest** on a completed Watch and Skip report. Start with what the player saw. If the result was visible before the move, choose a new result on Canvas. That starts a separate check. For a fair comparison, Studio keeps the earlier event, approach, device profile, first move and expected result.

* **Try another cut** if a shot ends too soon or a caption covers the next action. Replace the video or captions at the tested event. Keep all other scenes and gameplay cues. Choose **Save for comparison**.
* **Ask the source specialist** if controls or progress differ after Skip. Read the brief, check the earlier mission and choose the file that resumes gameplay. The specialist reads the selected workspace file. A staged edit may exist only in the earlier preview. Review the proposal first or include a private build under the current scope. Only run project tools you trust.

For a source change, the Browser Playtest Specialist first repeats the original event check on the new export. After a pass, choose **Reuse scenes and retest** and **Save with original scenes**. The original videos and caption tracks need to be available. This creates a private revision and leaves the working source and published game alone.

Choose **Draft same check** or use the scoped YOLO option. Inspect each path and follow **earlier check** to the original frame. A video change can leave a gameplay bug untouched. A **Fixed** result means the specified move produced the expected change this time. Play it yourself to judge how the transition feels.

In the [Weather Signal test](../test/roundtable-web.test.mjs), calling rescue works after Watch but fails after Skip. The staged correction passes both. The local model replies are scripted. The [docking test](../test/game-cinematics.test.mjs) replaces a shared video at just one event. The light stays red after Skip, so the report keeps the failure.

##### Can a new player find the move?

QA already knows which control to press. Someone playing for the first time may tap it by accident. Test one saved version before you spend time designing another hint.

1. From a completed Watch and Skip report, choose **Invite a first-time player**. Confirm the revision and check the whole build, including media and metadata. **Create single-use link** lets the first person to start access the game for up to 15 minutes from creation. Share only with someone who may see that material. They may retain bytes already received.
2. Send the link privately. On this computer use a separate guest browser profile. A second device needs access to the private HTTPS address. Keep Studio signed in. Ending the invitation, signing out or restarting Studio closes further access.
3. Let the player explore without coaching. They can choose **Finish playing** to describe what they tried or **Leave without sharing**. New cinematic builds can report the first exit for the selected event even without a hint. For an optional first move, the game calls `window.GameBrainCinematics?.reportMove?.('Call rescue', 'Rescue online.')` on an accepted action. Use short public labels. The guest decides whether to include that move. Older builds may show no exit. Missing data cannot tell you how far they got.
4. Read the note alongside QA for that path. In Weather Signal a player can guess correctly after Skip. Ask what they expected to happen. A game-reported delay alone cannot tell you where they looked. **Before** on a correction shows up to three earlier replies, with a link to the earlier playtest.
5. **Review with the transition team** opens a private brief. Check the box to attach that one response and keep its matching QA report. The Editor, Sound Effects Designer and Playability Specialist can propose a cue and a way to test it with another player. The note never changes the QA outcome or publishes the game.
6. Return to **First impressions**. The selected note links to its own discussion. Once the Main Studio Agent proposes both cues, choose **Try both cues in the game**. Edit the suggestions and choose **Create playable comparison** to save two private versions. Both start with an empty guest history.

Schema 100 adds private responses for individual Watch and Skip reports. Keep the previous application, database and managed assets together before upgrading. Restore that set together for rollback. The [Weather Signal test](../test/roundtable-web.test.mjs) exercises a guest in an isolated browser profile, opt-in discussion and a relocated backup.

##### Connect another browser engine

For another engine’s **browser export**, add a call in the game’s own async event handler before exporting. In this example the event name in Studio is `gate.open`. The pause and resume functions stand for your engine’s own input, simulation and audio controls.

```js
pauseGame()
try {
  await window.GameBrainCinematics?.play('gate.open')
} finally {
  resumeGame()
}
```

The promise resolves with `ended`, `skipped` or `error`. The same event during playback shares the current promise. An unmapped name returns `unbound` and another mapped event during playback returns `busy`. Guard overlapping calls in your engine. Serve the ZIP contents together with relative paths intact. Use a UTF-8 `index.html` with a head before scripts, allow local scripts, styling and video, and reserve the `gb-cinematics` folder for the player. Native engine builds need their own integration.

For optional first moves, call `reportMove` after the game accepts an action and knows its result, before starting another scene. Supply two short player-facing labels up to 60 characters each. Keep typed text, raw controls and personal data out of both labels.

```js
window.GameBrainCinematics?.reportMove?.('Switch A down', 'Route to platform 3')
```

New guided games, illustrated choices, [Godot Web stories](#bring-a-godot-story-back-to-film) and Three.js cinematics connect their action handlers automatically. A private comparison requests reports for its selected event. Only the first reported move after Skip or full playback is offered. Loading the game directly, playing a public release or downloading the game does not start a comparison.

To repeat the [cinematic checks](../test/game-cinematics.test.mjs), run `node --test test/game-cinematics.test.mjs`. Set `GAMEBRAIN_TEST_CHROMIUM` to the Chrome executable and `GAMEBRAIN_TEST_FFMPEG=1` for playback. To use a short test render instead of generated test footage, point `GAMEBRAIN_TEST_CINEMATIC_MP4` at a local two to ten second MP4. Set `GAMEBRAIN_TEST_GUIDE_OPENBOT` to an installed Ollama model for the separate local team test.

#### Build three scenes in parallel

For a new **Illustrated choices** game, select **Studio team → Build three scenes in parallel**. Start with one installed local model for all roles. With several configured, choose a different model for each scene if you like. The build model directs the story. The two planning handoffs and your brief establish the outline. Put anything the whole team needs in the brief.

| Decision | Builder | Example direction for Clockwork Orchard |
| --- | --- | --- |
| Opening | Worldbuilding Specialist | Show the soil splitting around a clockwork tree. Let the player water the roots or drain the soil. |
| Turning point | Encounter Designer | The brass flower has a bell engraved on its petals. Let players choose between ringing a bell and blowing a whistle. |
| Finale | Quest Writer | Frost creeps over the last pear. Give the player a heater and a cold air vent. |

Each optional direction goes to just that scene's builder. Review the assignments before approval or use the project's scoped YOLO mode. The three requests start together. A local server can queue them or run them concurrently. Each specialist supplies one scene, two actions, a consequence and a sound cue. Studio waits for all three, checks the model versions and combines the results in story order. A failed build saves no partial revision. Start another build from the saved brief to change an assignment.

The mission shows the returned scenes, model and prompt fingerprints and elapsed times. Only the game goes into the playable HTML. A fresh blind reading follows any selected phone tests. The reader may use the same local model in a new context. It gets no outline, planning history or answer key. Check the story yourself too. A reader can choose the intended action even when a clue gives away the solution or contradicts an earlier scene. Use **Edit decisions** to refine the game, then test the new revision.

#### Export an illustrated game

Select the exact saved revision in **Canvas**. Choose **Godot project** for the ZIP. For just the data, open **Player & exports → Download story JSON**. From **Edit decisions** you can follow the export link for the saved game. Save any changes as a new revision first to export those edits.

The private downloads include the answer key. Studio verifies the original HTML against its recorded hash and exports the game data alone. Project conversations, model assignments, review notes and the browser runtime stay outside the download. The ZIP includes the source SHA-256 and a file list with hashes in `story-build.json`. The original revision stays on Canvas.

1. Extract the ZIP, open `project.godot` in [Godot 4.7.2](https://godotengine.org/download/archive/4.7.2-stable/) and press F5. The native player supports touch, mouse, A and B to choose, R to restart and optional sound replay.
2. Edit `story.json` for text or actions, `story.tscn` for layout and `illustration.gd` for artwork. To adapt the game to another engine, read the JSON turns in order. `advanceButton` explicitly assigns A or B to the winning action. The other action costs one of two chances and repeats the scene. Audio references point to the included mono 24 kHz WAVs. The player uses native drawings and an offline rendering of the original cue score.
3. Run `godot --headless --script res://smoke.gd` from the project folder. With matching export templates installed, use the Windows Desktop or Linux Desktop preset. You can also select the extracted project as a workspace for the [local Godot mission worker](#local-godot-mission-worker). Review [Godot credits](https://docs.godotengine.org/en/stable/about/complying_with_licenses.html) and distribution rights before sharing.

On 2026-12-13, Godot 4.7.2 tested all four settings and three through six decisions on Windows and Ubuntu WSL. Studio exported and booted x64 desktop builds of the directed Clockwork Orchard revision on both. The packaged Linux game was also played through defeat, restart and victory on an isolated X display. Native Omarchy, physical touch devices and signing remain separate checks.

#### Bring a Godot story back to film

Use a fresh illustrated story kit and the [Godot Web build](#godot-web-builds) route. Select the extracted folder as the workspace, choose **Web** and run the build. The story can play on its own before you attach a scene. For a manual export, name the entry `index.html` and serve the complete folder over HTTP. Opening the WebAssembly game directly from disk can prevent it from loading.

In Canvas choose **Add cinematics** on the exported Web revision. Or take a [finished cut](#take-a-finished-cut-into-a-game) to that revision. Choose **Decision 1 · Reach decision 2** to play a shot after the first correct choice. **Save and play** keeps the original. You can also play a scene after losing a chance, winning or losing. The final correct choice always wins.

Play it twice. Watch the scene, then restart and skip it. Did the same decision appear? Could you find the next action with the sound off? Under **Edit cinematics**, ask the transition team for two cues and [check the first move](#check-the-first-move). The team can read your kept observations. Describe anything important in the picture or soundtrack.

The [Godot player](../src/story-godot/story.gd) uses the [JavaScript bridge](https://docs.godotengine.org/en/stable/tutorials/platform/web/javascript_bridge.html) in Web builds. It pauses control and the story sound during a clip, including while the video is paused. New kits check for the end of the clip on the first input as well as the next game frame. For an older export that drops the first key after a movie, rebuild from a fresh kit. The editable project and native packages keep the original story without film playback. If you add or remove a turn, update the decision count in the Web preset's **Head Include** and rerun `smoke.gd`. Older exports without this bridge need a fresh kit or [custom events](#play-a-film-scene-inside-a-game).

Set `GAMEBRAIN_TEST_GODOT_WEB` and `GAMEBRAIN_TEST_GODOT_MODEL` to Godot 4.7.2 with its single-threaded Web release template installed, `GAMEBRAIN_TEST_CHROMIUM` to Chromium and `GAMEBRAIN_TEST_FFMPEG=1`. Run `node --test test/story-project.test.mjs test/game-cinematics.test.mjs` for the [source tests](../test/story-project.test.mjs) and [Web playback checks](../test/game-cinematics.test.mjs).

#### Check the writing

In **Build three scenes in parallel**, leave **Check story continuity** on to send the original brief and completed game to the Narrative Continuity Specialist after the blind review. Each reviewer can have a different local model. The editor sees both moves and their outcomes. The blind reader still gets only player-facing clues and choices.

For any saved illustrated game, open **Canvas → Check writing**. Give the editor optional direction about what must stay true. The review uses the saved game and this note. It requires a running local text model and Plan permission for specialist conversations. Review the mission before approval or use the project's scoped YOLO mode. Each review can make up to three local requests across the initial read, a check on outcomes and focused rewrites.

Studio flags passages that share the first two significant words with a winning move. It also checks for the English name of a different illustration setting in only one passage, absent from the title and direction. For example, a garden scene might have inherited a reference to a harbor. These are prompts for judgment. Intentional tutorials and stories with several locations can trigger them. A model can miss subtler contradictions or suggest a change that hurts the story.

The editor can propose up to four replacements across the objective, clues, consequences and ending. Studio checks the quoted passages against the saved text. A setback or ending may reveal a solution. A proposed change to one needs a setting flag or support from another passage or the supplied direction. A second reading checks for that support without seeing the first opinion. Studio can request a focused rewrite if an automatic flag remains. It withholds suggestions that still trigger those checks.

Select a passage in the report and choose **Try wording**. Use **Play from here** to test it and **Undo wording** to revert. If you've typed your own change in the field, Studio disables the suggestion to protect that edit. **Save and play revision** keeps the original. Run the browser tests and blind review again on the new version. The private Discover listing preview links to the writing and clue reviews for that revision. Review notes stay private.

#### Check the clues

A scripted test can win by pressing a bell even when the story asks for a whistle. To find that kind of problem, choose **Illustrated choices → Studio team** and leave **Check clues after the build** on. The review runs after the build and any selected playtests. It appears in the mission for approval or runs under the project's YOLO setting. To check a saved game, use **Canvas → Check clues**. You need a running local text model and Plan permission for specialist conversations.

The Playability Specialist receives the objective and one scene at a time. It suggests an action before seeing the choices. Two fresh requests then include that suggestion and show the buttons in opposite orders. The reader gets no answer key, consequences, author notes, guides or earlier team conversations. The same model can do all three readings. A three-decision game uses ten model requests including the ending. These are text checks. The reader does not hear the sound.

1. Follow the private review link in the mission, on Canvas or in the Discover listing preview. Check any decision where the reader picked the losing move, switched choices, couldn't decide, or inferred a different sound. Studio also calls out abbreviated labels. A warning can be wrong, and agreement can miss a confusing clue.
2. In **Edit decisions**, compare the saved readings with the buttons. Choose **Play from here** for a live draft starting with two chances at that decision. Try the wrong answer too. If the correct move costs a chance, use **Swap outcomes** and check the consequence. On a phone, use **Edit decision** under the player to jump back.
3. Edit the clue or moves and play again. Draft play stays in the browser and creates no test evidence. **Save and play revision** creates a private copy. Run the review and route tests again on the new version. Old readings stay linked to the saved game they reviewed.

The findings are private advice. They never change the game or decide publication. If a review fails, the mission records the failure and the most recent completed report remains available.

#### Sound clues in illustrated games

For **Illustrated choices**, tell the developer what players should hear at each decision and at the ending. A brief can say “On the ridge, guide a lost caller by echoing a church bell, a train whistle and three knocks. Repeat the knocks at the door when the caller gets home.” Keep a readable clue for anyone playing silently.

- The developer can choose a bell, whistle, knocks, radio call, breaking wave, mountain wind, songbird, rising chime or silence. These are original synthesized effects. No audio download or external service is required.
- On Canvas, open **Edit decisions**. Choose a sound for any scene or the ending. **Listen** auditions the selection. **Save and play revision** keeps the earlier game and creates a separate private revision. Test the new version. A targeted text edit preserves the existing sound, so check that it still fits the revised clue.
- Players start with sound off. Select **Sound off** to turn it on and play the current cue. **Replay cue** repeats it without spending a move. Muting, changing scenes or losing the game stops the previous cue. If every scene is silent, the player has no audio controls.

Existing silent games keep their original player. A pending generation mission pinned to an earlier player version must be drafted again after this upgrade. Saved revisions remain available. Gameplay tests check both routes, but they do not establish that the developer chose the right sound or that the writing makes sense. Listen to the cues and check the ending before release.

Run `node --test test/idea.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM` set to Chrome to include the phone editor, offline waveform checks and playthroughs.

#### Build a custom Three.js game

Choose **Start a game → Rainwright** or **Windkeeper**. **Play example** opens a Studio-authored version in another tab, even without a local model. Playing the example creates no project. Keeping the name Rainwright or Windkeeper in a custom 3D brief includes that example as a starting point for the developer. The model’s version can differ from the example.

With a local model, leave phone testing on. Open **Extra gameplay checks** to see the intended winning path. Change those steps if you change the rules. Choose **Review mission** to inspect the team’s assignments, or use your project’s scoped YOLO mode. Each game needs a browser with WebGL 2.

| Starter | Try this first | Then try to win |
| --- | --- | --- |
| Rainwright | Rain twice should flood the island. | Rain, Sun, Rain, Sun, Bloom. Look for two points and flowers on the tree. |
| Windkeeper | Rise in the center before moving west. | West, Rise, East, Rise. Look for a level-two balloon at the center beacon and two points. |

For a new game select **Custom 3D · Three.js**. Describe the main object, where it starts, what each button does and when the player wins or loses. For example, build an observatory where two buttons rotate a brass telescope and a third takes a picture. Ask for a clue as the telescope approaches a comet. Touch the three buttons or use A, W, D or the arrow keys. Space activates the middle button. R restarts. A game can also respond to held buttons or taps in the scene.

The [player](../src/three-game/player.mjs) handles the camera, lights, animation, counters and restart. The model can use meshes and Three.js objects directly. Two optional [animated sets](../src/three-game/scenery.mjs) respond to the model’s game state. Water, leaves and flowers control the island. Lane, height and target control the balloon and beacon. Rain, wind and falling snow are visual effects for these sets.

Studio asks for a scene setup, three button handlers and optional animation and tap code. It parses the program as text, limits the editable source to 24 KiB, and packages it alongside a locally bundled renderer in one offline HTML file. The model code runs in the game frame. **Treat generated JavaScript as untrusted.** Review the game in the isolated Studio player and inspect the `game-source` script before opening the export on its own or distributing it. Parsing and passing a playtest do not establish safety or prove every game rule.

The phone test checks touch targets for all three buttons and restart, presses the middle button and checks the move counter before and after restart. Add up to eight steps after reset. Use `tap #left`, `tap #action` or `tap #right` and check `#score`, `#scene` (animated set state), `#status` (clue) or `#result`. For example, the last step can be `expect text #result | Won`. The two starter routes also check the set state and total score. You can record a passing run or opt into [bounded repairs](#repair-a-generated-game). A syntax error that prevents a build has no playable revision to repair.

On Canvas, post a note about the version you tried and choose **Revise this game**. The developer gets only the editable game source for a single text replacement. Studio checks the saved file and renderer, then saves a separate revision. Earlier exports stay playable. Editing or repairing a build from another renderer version may require a new build. To test how understandable a game is, use the Workbench agent player with `#result` and `Won`. A recorded run can guide a further edit and fresh playtest. [Build, revision and replay tests](../test/idea.test.mjs)

#### Fly through a cinematic

From a [3D courier route](#fly-a-3d-courier-route), use **Add cinematics**. Try a lighthouse reveal at **Gate 1 · Before gate 2**. Watch once and skip once. Compare the next gold ring, shields and points. A miss still advances the gate unless both shields are gone. Use **Delivery complete** and **Grounded** for the two endings. An ending takes precedence over the numbered gate.

In Race, a gate with a scene holds the next leg until you steer again, including after Skip or a missing video. Other gates keep the race moving. **Ask the transition team** to help the pilot find the next ring. During a [private cue comparison](#try-two-cues-when-control-returns), the first steering action reports the lane, gate and starting score and shields. The team can discuss the event and any observations you share. Judge the picture and sound by playing it yourself.

Studio recognizes the current bundled flight and matching unmodified HTML exports. To use the new events on a flight previously saved with custom event names, start from the original flight. Keep the exported ZIP contents together for offline play.

#### Fly a 3D courier route

Choose **Start a game → Ember Post**. Keep the polar city or try your own brief. For example, carry the last seed of a floating forest across islands at sunrise. Ask for six gates using at least two of the left, center and right lanes. The available settings are islands, city and glacier, each at sunrise, sunset or polar night. The game needs WebGL 2. The developer generates the route, setting and story as data. Studio packages them with a local renderer, touch controls, sound cues and the Three.js license in one offline HTML file.

Use **Landscape** and **Sky** to fix the setting for this build or let the team choose. Ember Post starts with City and Polar night selected. The selectors take precedence over the written brief and model output. Saving the idea alone keeps just the brief and project details.

Use **Studio team** to send the brief through the Gameplay Designer and Playability Specialist before development. With phone testing enabled, the first test misses two gates, checks both shields and restarts. The second flies the saved course and checks for a perfect 2,100 points. Choose **Save a clip** for a private silent MP4 of the successful delivery. The scripted route tests ordinary steering. Race mode has its own timing.

Choose a lane to fly one leg. Left, Up and Right arrow keys or A, W and D also steer. Line up with the diamond in the nearest ring. Each consecutive hit adds 100 more points than the previous one. Missing breaks the streak and costs a shield. Two misses ground the plane. Press R to restart. **Race** resets the game and starts continuous flight on the first steering input. Change lanes before you reach each ring. Use the music note to turn on sound.

On Canvas, post a note such as “Keep the route but make this a sunset flight.” Choose **Revise this game → Sky** and test the new private version. Other edits can replace the six gates, landscape, title, cargo or ending. A flight built with a different runtime may need rebuilding before editing.

For a separate challenge, choose **Let an agent play**. Leave the visible buttons, phone profile and seven moves selected. The player reads the current lane cue, with no route file or team handoffs. The goal is `DELIVERED` on `#status`. A completed delivery may include one miss. Compare it with the scripted perfect flight before choosing a working version.

#### Revise a game from chat

1. Play a Studio-generated game on Canvas. Write a specific change, such as “Let the drowned bell answer the ferry’s whistle in the last line.” Choose **Post to chat**. A note on a saved gameplay clip works too. The team reads the note and uses the linked game. It does not analyze video frames.
2. Choose **Revise this game** under the composer, in the conversation or in project history. For an illustrated game, choose **Ending** to preview its current text. You can also choose the title, objective, illustration theme or one decision with its moves and consequence. Only the part you choose can change. For custom code the developer can replace one unique passage in a Studio-generated single-file game up to 32 KiB.
3. Choose a local model and team. The Gameplay Designer and Playability Specialist can advise the developer. Leave phone checks on to test the new revision. Review and approve the mission or run it under your current Scoped YOLO permissions. A plain chat post never authorizes a game edit.
4. Open the mission to compare the original and replacement. **Play on Canvas** opens the new game. **Play original game** opens the version you annotated even if another build has since finished. **Try this note again** starts from that same original. To build on the new version, post a new note while playing it.

Studio verifies the saved file before and after the developer’s turn. A changed source, invalid response or unchanged result leaves the game as it was. The editor creates a private revision. Project files and live releases stay untouched. A successful playtest checks behavior. Review the writing, game feel and any generated code yourself before release. [Coverage](../test/idea.test.mjs)

#### Let an agent play

Open the saved browser game on **Canvas → Let an agent play**. The same control appears in **Workbench → Browser QA**. Configure Chromium and a local model on the Studio host. Allow Plan for Local specialist conversations and Test for the Browser Playtest Specialist in project scope. Choose the model, desktop or phone emulation, and a limit of three, five or seven moves. **Review agent playtest** creates a draft. Scoped YOLO queues the selected work immediately.

For illustrated games, the player tries to finish before losing both chances. Enable **Try once more after defeat** for one restart with memory of earlier moves and their visible consequences. The move limit applies to each attempt. Both share three minutes of exploration. The player receives the on-screen clues and numbered choices. It gets no solution, saved test steps or source files.

For another turn-based HTML game, use visible text buttons with unique, simple IDs and a visible status element. For example, set the objective to “Row to the third buoy”, the ID to `#moves` and the exact displayed text to `3`. The player considers up to twelve enabled buttons. Changing clocks or moving controls can interrupt a choice. For WebGL and other rendered games, use [canvas controls](#play-a-rendered-canvas).

The private mission shows the choices, clues and outcome. A loss or an unfinished attempt gives no QA verdict. If the player reaches the goal, a fresh browser replays that route without the model against the same verified build. Workbench saves the independent result and final frame. Optional recording saves a silent clip only if the replay passes. Check the clip for spoilers before sharing.

On December 12, 2026, local Qwen2.5 7B under Ubuntu WSL reached a custom row counter in three clicks. On *Moon Ferry* in Chromium phone emulation it lost two chances on the first attempt, then crossed the reef, protected the lantern and followed the higher note. The second attempt took three moves. A fresh browser passed all eight replay steps and saved a private MP4. This covers text controls in a browser. Physical phones and native Omarchy remain unverified.

For the optional live counter check, set `GAMEBRAIN_TEST_CHROMIUM` to Chromium and `GAMEBRAIN_TEST_LIVE_PLAYER_MODEL` to an installed Ollama model. Run `node --test --test-name-pattern="Installed local model plays" test/idea.test.mjs`. The model can lose. [Player tests](../test/idea.test.mjs)

#### Play a rendered canvas

Open **Let an agent play** on a saved browser game and select **Canvas · Tap color targets** or **Canvas · Arrow keys and Space**. Keep the largest game canvas entirely inside the viewport with a unique ID or a single canvas and no border. For keyboard controls, make the canvas focusable with `tabindex="0"`. Studio checks focus before requesting a move and again during replay. The player works best with distinct objects and deliberate turns. It does not support continuous camera control, held keys or native desktop players.

Each decision uses a fresh Chromium screenshot of the canvas. Studio measures up to twelve colored regions and supplies their positions and colors to a local text model. Selecting **Vision** also sends the canvas PNG to a configured local `GAMEBRAIN_OLLAMA_VISION_MODEL`. The model selects one numbered action. Studio checks the target again before acting. An obstructed or changed target can stop the attempt without a verdict.

Choose a goal the game can show independently. A visible status such as `#status` with the exact words `Safely moored` works on either viewport. For a canvas-only indicator, enter a position such as `20,20` measured in CSS pixels from the top left of the canvas, then a six-digit goal color such as `#22aa66`. Each RGB channel may differ by up to 12. Pick a location whose color reliably indicates success.

Open the mission to see the sequence of game frames and selected moves. The final frame shows where the agent stopped. Only a win goes to independent replay. Open the report for the screenshot, optional clip and exact inputs. A failed replay can become a Workbench finding. A player’s missed objective alone is insufficient evidence of a defect.

##### Beacon Run example

**Beacon Run** is an original [Three.js example](../fixtures/three/beacon-run/course.mjs). To build a self-contained offline game from the repository root, use Node with the project dependencies installed.

```sh
node --input-type=module -e "import {beaconRun} from './fixtures/three/beacon-run/build.mjs'; import {writeFile} from 'node:fs/promises'; await writeFile('Beacon-Run.html',await beaconRun(),{flag:'wx'})"
```

Import the file as a private browser game. Choose phone emulation, color targets, the goal above and the objective “Choose the yellow diamond beacon each time. Avoid purple. Only click yellow.” The [test](../test/visual-player.test.mjs) ran this course with Qwen2.5 7B under Ubuntu WSL. Three choices reached the harbor, then a fresh browser repeated them without a model. This run used measured colors. Direct PNG delivery was checked with a model fixture. To repeat the live check, set `GAMEBRAIN_TEST_CHROMIUM` and `GAMEBRAIN_TEST_LIVE_PLAYER_MODEL` as above and run `node --test test/visual-player.test.mjs`.

To [add a film scene](#find-an-event-by-playing), use this same HTML file. The game reports `Light.1` and `Light.2` on successful crossings, `Harbor.arrival` at the dock and `Reef` on a miss. Earlier exports need a fresh build to send those names.

#### Improve from a playtest

Open a completed player mission and choose **Improve from this run**, including when the player stopped without a QA verdict. Look at **Moves shared with the team** to see the choices and consequences. **Ask the playability team** opens a question for the Gameplay Designer and Playability Specialist. Change the recipients or question before sending. The handoff includes a short text record of each attempt. Game frames stay in the original mission.

For an illustrated story, Studio suggests the first clue where the player lost a chance. **Clue only** holds the buttons, consequences and all other story text fixed. You can also select a whole decision or another part of the story. For a generated HTML prototype, describe one code change. Choose a local developer. Allow Plan, Build and Test for the respective specialists. Review the mission or queue it directly with Scoped YOLO.

The two specialists review the evidence. The developer saves a new private version. If an illustrated edit copies the original exactly, the developer gets one more try. Studio checks defeat, recovery and victory on an emulated phone for a story, or a move and restart for a code change. The final task repeats the original challenge with the same model digest, controls, viewport, move limit and restart policy. The player starts with no previous moves or team advice. A win still needs an independent replay.

For an imported game, make changes in the source project and save another browser build in the same Studio project. Return to the original run and use **Test a later version**. Check that the controls and goal still apply. If the challenge changed, start a new playtest instead.

Read **Compare player runs** before deciding what to keep. The comparison covers recorded attempts, moves, setbacks for stories and independent replay outcomes. A single run cannot establish that a game became more fun or easier for people. The release and any pinned working version stay in place. An unpinned Canvas follows the latest revision.

#### Test both endings

From an illustrated game on Canvas, choose **Test both endings**. Select phone or desktop, then **Review both playtests** or **Queue both playtests** in Scoped YOLO. Both use the selected revision and only need Test permission for the Browser Playtest Specialist. No model is needed to test an existing game. For a new illustrated game, leave phone testing on to include both runs in the build mission.

| Report | What the specialist does |
| --- | --- |
| Mistakes and recovery | Lose both chances, check game over and restart. Start fresh for each decision, take the wrong action, check its consequence and recover by choosing the other action. |
| Winning route | Check the saved title, goal, clues and button labels. Check both buttons before each move. On phone each must be on screen, at least 44 × 44 CSS pixels and receive touch at its center. Follow the winning route, count moves and check the remaining chances and ending. |

Each run has its own result, final frame and expandable list of checks in Workbench. A win can coexist with a broken retry. Read both reports. These checks use the saved answers. Play the game yourself to judge whether the clues are fair.

Recording is optional. **Opening move** shows the first answer and holds the second clue, then the camera stops. Testing continues to the end. **Whole game** reveals the winning choices and the ending. Only a passing winning run can produce an MP4. The separate recovery test stays off camera. Choose [Pin clip to Library](#record-a-playtest) before editing or preparing a trailer. Review the clip for spoilers before sharing.

#### Repair a generated game

Choose **Custom code** and leave the phone test checked. Before the first tap, Studio runs `expect touch #action` and `expect touch #reset`. Each control must fit on screen, measure at least 44 × 44 CSS pixels and receive input at its center. These checks cover the buttons in their initial state. They cannot judge artwork, legibility or later screens.

When the first action or restart button is too small or outside the screen, Studio limits the repair to CSS. The model picks button dimensions and a layout from fixed options. An offscreen button triggers a vertical layout. Studio never inserts the model's own code for these two layout failures.

Open **Extra gameplay checks**. The developer receives your checks with the brief. For a game where three rings bring a boat home, ask for a status label with ID `status` and the exact text `Home` when the player wins. Add up to nine steps after the built-in restart, one per line.

```text
tap #action
tap #action
tap #action
expect text #status | Home
tap #reset
expect text #moves | 0
```

**Record a finding only** is the default. To let the same model try a fix within the mission, choose one to three repairs before approval or Scoped YOLO. A failed test creates one Workbench finding. Each attempt reads the tested file, the steps, the failure and any earlier attempts. For a failed text check, Studio also tries to capture up to 160 characters of the actual text. If a guided game’s status differs only in case or final punctuation, Studio can point to the exact wording when it occurs once in the saved play function. The developer must supply one exact, unique replacement. Studio saves a private copy and repeats the same test on it. A pass ends the loop. An invalid patch, changed model or changed source stops the repair. Pause and scope changes still hold dispatch. New repairs can start for 15 minutes from queueing the original mission, including time spent planning and building.

To return to a failure later, open its **Workbench** finding and choose **Repair generated game**. Choose a model, objective, attempt limit and a 5, 15 or 30 minute window. This starts a separate mission from the original failed build and uses the project's execution mode. It needs Build for Local model prototype trial, Test for Browser Playtest and a configured Chromium browser. Repairs apply to generated single-file custom HTML games up to 32 KiB and [custom Three.js games](#build-a-custom-threejs-game) with the current Studio renderer. Illustrated games use **Edit decisions**.

Use **Repair history** to see which version each attempt changed. Open the final frame, compare the expected and observed text, inspect the patch or play a copy. The developer starts the next attempt from the version that passed the most consecutive steps in this mission. On a tie Studio uses the newer version unless it introduced a browser error. Attempts that lose progress remain available. Studio rejects a proposed repeat of an earlier build in the same mission.

For example, consider a game with two charge buttons. The first repair fixes Red and reaches step 11. The next breaks Red and stops after step 9. With one attempt left, the developer keeps the first repair and gets the evidence for both failures. A Three.js text mismatch after a button press also identifies the last button and the part of the display to investigate.

When a repair mission stops without a pass, choose **Plan another repair from here** to start from its strongest replay, or select a different failed version in that history. Workbench shows the chosen version before submission. This is a new mission under the current project scope. It keeps the original finding and test steps. **Play repaired version** opens the exact passing revision. Check the ending and any gameplay outside the test before accepting it. A repair leaves any pinned working version and public release untouched. An unpinned Canvas follows the latest revision, even when an earlier one reached more steps.

The [idea tests](../test/idea.test.mjs) exercise approval, retries, changed scope and model identity, private revisions, failed playtests and phone-width play. Set `GAMEBRAIN_TEST_IDEA_MODEL` to an installed Ollama model to run the live team exercise. Set `GAMEBRAIN_TEST_IDEA_HTML` to a new file path to keep the exact generated example. The test refuses to overwrite an existing file. Set `GAMEBRAIN_TEST_CHROMIUM` to a Chromium executable and `GAMEBRAIN_TEST_REPAIR_MODEL` to an installed Ollama model to test live repairs of a deliberately broken reset button and two missing score updates in a Three.js game.

### Live Canvas

Choose **Open live Canvas** in a project or **Open on Canvas** on a specific revision. Start with a brief if there is no revision yet. Otherwise, open the private browser player, a captioned preview, a saved gameplay clip or the revision notes. External destinations open separately. For a desktop or mobile build, use **Footage** to bring a recording into the project. A playable film uses its own saved browser player.

The current revision stays open when new work arrives. **Open latest** switches to the new version. **Restart** starts the selected game over. On phones, **Chat** and **Preview** move between the player and conversation. A visible tab checks for new messages, specialist reports and the four most recent missions every four seconds. It renews only its own signed-in screening. After a long absence, restart an expired player to request fresh access.

**Post to chat** saves a brief with the selected revision and source. For footage, choose **Mark time** to pause and attach the current position. Follow the link above a note to reopen its source. Agents receive the text and reference. A post by itself does not give them live access to the display. Automatic tool search follows the project's existing scope. Use **Ask studio leads** to draft a Producer, Creative Director and Main Studio Agent review. The roundtable includes the department heads. In Scoped YOLO, the corresponding **Run** buttons queue that review immediately. Review a returned proposal before choosing a follow-up. Publishing remains separate.

To ask for advice while you play or review a cut, choose [**Ask the team**](#canvas-specialist-questions). Your question and the named replies appear in the project conversation. Questions leave the brief and automatic tool search alone.

Use **Record a Workbench finding** for a defect. A game can supply a frame through the capture protocol, or you can attach an image. Capturing a preview or gameplay frame saves its time and a screenshot. **Reopen footage on Canvas** goes back to that source even if the same revision has several clips. Playback positions are creator annotations. A browser can seek to a nearby decodable frame.

#### Keep a working version

Canvas follows the newest revision until you choose **Keep this version** under the player. You can also keep the baseline or candidate in a revision comparison. The next time you open the project’s Canvas on any device, it opens that version. A comparison verdict, revision acceptance, public listing and engine source files each have their own controls.

- **Open latest** lets you try a newer build. It leaves your working version in place. Open tabs keep playing the selected revision and preserve unfinished notes.
- **Restore** selects the preceding version as your working version. **Follow latest** resumes opening new builds as they arrive. If two devices submit conflicting choices, Studio rejects the stale one. Review the updated controls before retrying.
- In the project’s **Canvas** section, expand **Recent working versions** to reopen one of the last ten choices. The full revision list remains under **Manage revisions**. Opening an older note or finding goes to its original revision.

When you ask the leads or named specialists about a brief, an attached note determines the version. Otherwise an explicitly kept working version supplies the context. Mission review shows the version chosen at draft time, its review status and up to two recent browser results matching that exact build. A follow-up on a planning reply keeps its original reference. The planning agents receive summaries, without player access or video frames. A model can still make a mistaken claim. Use the linked reports to check it.

Schema 77 adds the private working version history. [Back up Studio](../README.md#back-up-and-restore-studio) before upgrading. The [migration and two-screen checks](../test/live-canvas.test.mjs) cover schema 75 and 76 projects, stale changes, explicit references, comparison choices, play in progress, captured video and clips. The [recovery rehearsal](../test/studio-recovery.test.mjs) checks that the working version and a note reopen their exact saved build after a cold restore. [Specialist context tests](../test/canvas-questions.test.mjs) · [Matching playtest reports](../test/idea.test.mjs)

On 12 December 2026, the local Qwen2.5 7B model in Ubuntu WSL ran the three lead roles on a test note about the visibility of a turn in Elliott Bay Relay. The Main Studio Agent proposed a pulsing light trail and a continuous glow. Windows Chrome played the private game and opened both proposals at 1440 and 390 CSS pixels. These are suggestions for a future revision. No visual change to the game was applied. Native Omarchy and physical phones remain unverified.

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

Mac workers support a native slice or a universal `.app` bundle. Studio also freezes the macOS template digest, bundle identifier and launcher path. The worker exports from the staged source and verifies the ad hoc signature and executable architecture before launching. The reviewed package can be replayed on its original worker and included in a SteamPipe preview. Developer ID signing, notarization and Steamworks delivery are separate qualifications. [Mac release test](../test/network-godot-macos.test.mjs) · [Godot macOS exports](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_macos.html) · [Apple notarization](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)

On December 6, 2026, mapped Apple Silicon and Intel workers each used Godot 4.7.2 to build *Weather Signal* as a universal macOS app. Studio rejected a changed template, checked the exported app, and replayed its startup in a separate approved mission on each host. The published local Discover ZIP matched the private reviewed ZIP. The app in each extracted SteamPipe preview kept its signature, universal architecture and reviewed executable digest. The Apple Silicon run also passed the Godot iOS archive regression. [Apple Silicon verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47705487542) · [Intel verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47705799892)

#### Mapped iOS Simulator builds

A mapped Mac worker can build a shared scheme from a checked-out Xcode project or workspace for `iphonesimulator`. Studio freezes the checkout, scheme, app, SDK and simulator target before approval. The worker builds without device signing, checks the app bundle identity and Mach-O simulator platform, and installs it on a fresh simulator. It verifies that the installed executable matches the built one and the exact app process stays alive after launch. The worker removes the simulator and transfers the app and startup evidence for private revision review and download. Discovery distribution uses a separately reviewed App Store Connect build. [Pocket Relay project](../fixtures/ios/pocket-relay) · [Simulator verification](../test/ios-simulator.test.mjs) · [Xcode command-line tools](https://developer.apple.com/documentation/xcode/xcode-command-line-tool-reference)

To require gameplay checks, add `simulatorTests` to `gamebrain-ios.json` and list the exact XCTest methods as `target/class/testMethod`. The shared Xcode scheme must include the UI test target and one configuration that tests the selected app. The mission shows the required methods before dispatch. The Mac worker builds the app and tests together, runs only the reviewed tests on the temporary simulator, and checks the installed app’s executable. A failed or missing test blocks the package. A passing private revision includes the fingerprinted `ios-simulator-tests.json` report in its package download. The unsigned device archive follows its existing build path. [Pocket Relay configuration](../fixtures/ios/pocket-relay/gamebrain-ios.json) · [Apple XCTest selection](https://developer.apple.com/documentation/xcode/running-tests-and-interpreting-results)

On December 6, 2026, a hosted Apple Silicon worker ran Xcode 27.1 and iOS 27.0 on an iPhone 17 simulator. XCTest tapped three times, verified each state and confirmed that the control disabled after “Signal restored.” Studio transferred the exact app and report into private review, refused a changed report and rejected an approved candidate with a deliberately broken ending. The same run built the unsigned arm64 device archive. An earlier hosted Apple Silicon run stalled while booting iOS 26.5. [Passing Xcode 27.1 run](https://github.com/TheCrypDough/GameBrain/actions/runs/47699819840) · [iOS 26.5 startup trace](https://github.com/TheCrypDough/GameBrain/actions/runs/47698812927)

#### Mapped iOS device archives

Studio can send an approved Xcode project or workspace to a mapped Mac worker to archive one app for `iphoneos` in `Release`. The worker checks the arm64 device Mach-O, the archive's app bundle ID, version and build number, and the exact package files. Studio retains the unsigned `.xcarchive`, including its Xcode metadata, as a private revision download. Signing, provisioning and physical device testing are separate steps. [Mapped iOS verification](../test/ios-simulator.test.mjs) · [Apple distribution workflow](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases/)

#### Mapped Godot iOS archives

A `godot-ios` worker can take an approved Godot checkout through an unsigned device archive. Studio records the checkout, iOS export preset, Godot editor, template fingerprint, gameplay smoke script, Xcode version and device SDK. The worker tests a staged copy, exports the Xcode project and builds the arm64 archive. It checks that the `.pck` inside the app matches the pack from Godot byte for byte. Studio verifies the archive during transfer. The authenticated download includes the smoke test result and fingerprints for the preset, template and game pack. [Godot iOS exporter](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_ios.html) · [Mapped workflow test](../test/network-godot-ios.test.mjs)

On December 6, 2026, the mapped worker ran Godot 4.7.2 and Xcode 27.1 on Apple Silicon. The approved *Weather Signal* mission passed its signal-restoration smoke test, generated the Xcode project and retained a private unsigned arm64 archive. Studio rejected a nonmatching preset and a template changed after review. The authenticated ZIP contained the matching Godot pack and an iOS device binary. The separate shared-scheme archive also passed in the same run. [Native Mac verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47704170393)

#### Mapped Godot Android releases

A `godot-android-release` worker drafts a build for the registered Android application ID, signing certificate and APK or App Bundle preset. Studio records the Godot editor, preset and source fingerprints for approval. The worker stages the source, runs the gameplay smoke test, signs with its local key, and verifies the resulting package and signer. Studio checks the transferred exact artifact and receipt before it can enter revision review. [Worker setup](../README.md#run-builds-on-another-machine) · [Godot Android exports](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_android.html)

The Android Startup Specialist can check the saved APK or launch the exact App Bundle as generated splits on a configured emulator. Council review receives the package digest, recorded smoke result and startup evidence. After acceptance, the APK can become a Discover download and the App Bundle can accompany a storefront listing as a private upload candidate. [Android startup missions](#signed-android-startup-missions) · [Android App Bundles](https://developer.android.com/tools/bundletool)

On December 6, 2026, a mapped Ubuntu worker used Godot 4.7.2 to build both signed *Weather Signal* releases with an ephemeral key. Studio refused a source edit after approval and a mismatched signing profile. The Android API 34 x86-64 emulator launched the exact reviewed APK and the splits from the exact reviewed App Bundle, and both test installations were removed. Chrome at 390 CSS pixels attached the App Bundle for review. Council received the exact artifact digests and startup results. The local Discover download matched the reviewed APK, and the App Bundle stayed private when its storefront listing was published. Changed local package bytes blocked publication. Physical Android, native Omarchy, and a live Google Play upload remain open. [Native Android verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47708014219)

#### Network test and build

A mapped portable worker can run a test-only mission or run Test then Build against one approved plan. Studio verifies the worker's test receipt against the selected version probe, assertions and source fingerprint before handing off to Build. A failed test blocks the handoff. A source change between Test and Build invalidates the package step. The checked package follows the existing revision acceptance and publication flow.

Windows Chrome at phone width drafted Test then build for a native Ubuntu WSL worker on thekitchen. The worker's Node test and package receipts matched the same approved source fingerprint. The reviewed package downloaded from local Discover after creator acceptance. A separate Test-only run recorded evidence without transferring a package. The loopback regression covers missing scope, a failed assertion, an altered test receipt, removal of the required Test task, and source edits between steps. Native Omarchy and separate physical hosts remain open. [Mapped pipeline verification](../test/network-build.test.mjs)

#### Multiplatform release candidates

One mission can test and package the same declared source on two to eight mapped workers. Studio compares source content by relative path and bytes. Each worker also checks its own frozen commands, tools, and file permissions. Studio verifies every source test receipt before it starts any package job. The completed packages retain their reviewed source fingerprints and follow their usual revision and publication paths.

Unity and Unreal desktop workers can use the same candidate workflow for Windows and Linux. The worker reads the configured suite from `gamebrain-unity.json` or `gamebrain-unreal.json`. It checks the engine version, snapshots the declared source, and runs the suite in a staged copy. Studio keeps the verified report and executed-test-set fingerprints on the mission. Packaging starts from a fresh copy of the same approved source. The same profile also supports standalone **Test** and **Test then build**. [Unity Test Framework command line](https://docs.unity3d.com/Packages/com.unity.test-framework@1.4/manual/reference-command-line.html) · [Unreal Automation command line](https://dev.epicgames.com/documentation/en-us/unreal-engine/run-automation-tests-in-unreal-engine)

On December 6, 2026, Windows and Ubuntu worker rehearsals used editor and package fixtures. A failing suite on the second candidate worker stopped both package steps. Studio rejected altered suite metadata in a receipt and detected a source change between Test and Build. A passing single-worker mission for each engine entered revision review and supplied a local Discover download after acceptance. Windows Chrome showed the verified receipt at 390 CSS pixels. Candidate runs across independently installed Unity and Unreal editors with playable packages remain open. [Mapped editor verification](../test/network-editor-build.test.mjs) · [Ubuntu check](https://github.com/TheCrypDough/GameBrain/actions/runs/47714281295)

Godot candidates can combine browser exports, desktop players, signed Android APKs and App Bundles, and unsigned iOS device archives. The shared content fingerprint compares source bytes across hosts. Packages that depend on executable modes also keep their worker-specific source fingerprint. The optional packaged startup assertion applies to desktop packages in a mixed candidate. Browser and mobile checks can start from the completed revision. [Godot export presets](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_projects.html)

On December 6, 2026, native Ubuntu ran one *Weather Signal* candidate on Godot 4.7.2 for Web, Linux, APK and App Bundle. A changed file on the Web worker after approval stopped all four exports. After restoring the shared source, the four tests passed, all four exports entered private review, and the exact Linux player passed its startup check on the original worker. A separate Apple Silicon candidate checked the same source on its macOS and iOS profiles before delivering a universal Mac app and an unsigned arm64 Xcode archive. The test verified the iOS archive contained the exact exported Godot game pack. Mixed candidates across separate physical devices and native Omarchy remain open. [Four-target Ubuntu verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47709524926) · [Apple candidate verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47709732902)

Phone-width Windows Chrome drafted a candidate for native Windows and Ubuntu WSL workers on thekitchen. The two checkouts had different permission fingerprints and the same source content digest. Both real Node tests passed before either build was dispatched. After independent revision acceptance, both checked downloads appeared on one local Discover listing. The loopback tests also reject mismatched source and duplicate platform choices and stop both builds when the second test fails. Physical worker hosts and native Omarchy remain open. [Candidate mission and publication test](../test/network-matrix.test.mjs)

Mapped Godot desktop workers can test and build one candidate for Linux x64 and ARM64. Both checkouts carry the same source and preset file. The mission records each worker's preset and native architecture, passes both staged project smoke tests, and then builds both packages. An optional packaged startup check runs on each original worker. Independent revision acceptance allows both downloads on the same Discover listing with the target architecture in the release export and each ZIP receipt. [Godot release candidate verification](../test/network-godot-desktop.test.mjs)

An optional startup assertion applies the same log line to every packaged Windows or Linux target. Studio runs the shared-source tests first, then builds each package and sends its digest to the worker that produced it. Studio saves each returned outcome with the exact private revision. A failed assertion creates a Workbench finding and the other package can still be tested. Phone-width Windows Chrome drafted this workflow for native Windows and Ubuntu WSL players. The Windows player emitted a different line, the Linux player passed, and Studio kept both checked revisions private. [Packaged startup verification](../test/network-matrix.test.mjs)

From a startup finding, **Draft candidate rebuild and retest** uses the original mappings, platforms, architectures and log assertion. The creator updates the source in the mapped checkouts. Studio compares the revised shared source before creating the draft. Both workers rerun their source tests and build new packages. Previously failed targets retain the new reports on their original findings. A new failure on another target creates its own finding. In the native Windows and Ubuntu WSL rehearsal, Studio rejected a change present on only one worker. Phone-width Chrome drafted the full retest after both sources matched. Both packages passed the original assertion, and the creator-facing review flow published them together in local Discover. [Candidate repair and publication test](../test/network-matrix.test.mjs)

### Library asset versions

On 2026-12-05, Windows Chrome at a 390-pixel viewport imported, sought, played, and downloaded the rendered *No Light on Channel Five* footage from the Library. A game project and a film project pinned the original copy. Importing a smaller teaser as a second version preserved both original pins. Anonymous playback returned HTTP 401. The Windows and Ubuntu WSL tests also cover restart persistence, altered-byte rejection, private release metadata, and one-project unpinning. Live provider-generated assets and tool and skill catalogs remain open.

### Art Direction

Open a project’s **Art Direction** to inspect a pinned image and save approval or request changes. A change request can draft a Plan mission for a named Art & Assets specialist. The reviewed version, file digest and owner note stay with that mission. The local text task proposes changes and review criteria. Import and pin a new Library version for the next review. Unpinning an image keeps its decision history.

On December 6, 2026, Windows Chrome at 390 CSS pixels opened the exact pinned image and saved a change request. The Studio regression upgraded a schema 50 workspace, verified the image bytes, and confirmed that separate projects and versions have independent decisions. It rejected a stale review, a replaced file and approval of a superseded draft. An approved Concept Artist mission completed through the local runner with a fixture model response. [Art review test](../test/art-direction.test.mjs)

#### Transparent icons

Open **Content Studio → Icon workshop** in a game or film. You can also start with **Team → Icon Artist** or open the workshop from **Art Direction**.

1. Pick a symbol, a palette and either Bold or Detailed. Compare the small previews on the light and dark surfaces. **Try at 24 px** shuffles four alternatives for a single action. Switch backgrounds, choose a symbol and try again. This is a rehearsal you can do with another person. One choice tells you what that person tried.
2. With a local specialist model and Plan permission, write a brief such as “Open the suitcase on a dim platform.” Choose 16, 24, 32, 48 or 64 px. **Add to brief** copies a rehearsal observation into the editable draft. Only submitting the brief shares it with the crew. Mission mode waits for approval. YOLO starts the three turns in order.
3. The Icon Artist selects a design. Studio renders it and counts clear, partly transparent and solid pixels. The Menu and HUD Specialist keeps the same symbol and changes either the palette or the detail. The Art & Assets Lead receives both proposals, chooses A or B and suggests a check. The team uses measurements and your words. Judge legibility on the real background yourself.
4. Switch between A and B, or make your own variation. **Download PNG** saves a single transparent image. **Pin to Library** keeps a private project version for Art Direction. Pinning the same bytes again reuses the current pin. Art approval stays with you.

**Download all 12 symbols** makes a ZIP for the current style and palette at 16, 24, 32, 48, 64, 128, 256 and 512 px. Each size is rendered separately. The 96 original, straight-alpha PNGs include transparent edges and omit the preview surfaces. The index records dimensions, alpha counts and a SHA-256 checksum per file. Your project, notes and crew answers stay out of the pack. Use a visible label or an accessible name for each action. Check store-specific app icon rules separately.

[Last Train exercise](../fixtures/film/last-train/README.md#turn-a-film-prop-into-a-control) · [Icon handoff and download tests](../test/icon-workshop.test.mjs)

#### Specialist image review

The owner can ask a named Art & Assets specialist to inspect an exact pinned image before or after recording an art decision. The private mission records the image digest, Ollama model fingerprint and question. It passes the verified image bytes to the configured local model after authorization. The report is linked from that image. Owner decisions stay in the Art Direction history. [Ollama vision API](https://docs.ollama.com/capabilities/vision)

On December 6, 2026, Windows Chrome at 390 CSS pixels drafted a Concept Artist review. The loopback Ollama contract test verified the exact image payload, the saved Canvas brief, and rejection of an unapproved request, a mismatched format, a different project, a changed model, altered bytes, and an unpinned image. The contract runner used a fixture response. Live model assessment and native Omarchy acceptance remain open. [Specialist image review test](../test/art-vision.test.mjs)

#### Art replacements

When drafting the revision plan, the owner can select a completed specialist review that matches the exact original image. The draft keeps the report and its source separate from the owner's change request. Upload a replacement image from the request to create a new private Library version pinned to that project. The comparison displays the original and candidate, links back to the source decision, and leaves the candidate awaiting review.

On December 6, 2026, Windows Chrome at 390 CSS pixels uploaded a distinct PNG, decoded both images in the comparison, and approved the candidate. The regression checked schema 51 migration, preserved original bytes, exact candidate download, repeated and concurrent submissions, project isolation, size and format validation, stale requests, and history after restart and unpinning. A separate loopback regression verified that the completed image review reached the revision specialist and that an unfinished review could not be selected. Live vision output and native Omarchy acceptance remain open. [Replacement review test](../test/art-replacement.test.mjs) · [Specialist handoff test](../test/art-vision.test.mjs)

### Content Studio cuts

On 2026-12-05, the Windows and Ubuntu WSL tests used native FFmpeg to render an approved portrait cut from a pinned MP4 with audio and a silent WebM. Edits made after drafting left the approved order and timing intact. Tests decoded both rendered shots to check order, verified anonymous playback rejection and byte ranges, and confirmed that the same checked MP4 attached to the private revision without a second copy. Publication remained gated. This qualifies local clip assembly, trims and review. External creator distribution and native Omarchy desktop acceptance remain open. [FFmpeg concat demuxer](https://ffmpeg.org/ffmpeg-formats.html#concat)

#### Keep the picture and sound in time

Use **Timeline → Output frame rate** on an editable cut. Choose **24 fps** to keep a 24 fps Blender shot on Director’s frame grid, or **30 fps** for a standard preview. The initial choice follows a matching set of measured Studio sources or the movie that prompted a viewer’s edit. Otherwise it starts at 30 fps. The latest render on this timeline supplies the next suggestion. The choice applies to this render. Direct exports from a different tool, such as a trailer or a generated animatic, retain their own settings.

The mission shows the expected picture count and rate. Interior cuts land on the nearest output frame, measured from the start of the movie. If a cue extends between frames, the last picture holds through the end. The audio stays on the original millisecond timeline. The worker checks both tracks start at zero and verifies the resulting frame count and rate before keeping the MP4. Existing previews keep their original bytes.

On December 16, a four-frame Blender shot survived the storyboard and rough cut at 24 fps. The two *Last Train* mixes both kept the same 72 decoded frames in 3.000 seconds. Matching the original Earshot bell waveform against each decoded mix placed it at samples 12,000 and 48,000 at 48 kHz. Those are frames 6 and 24 when counting from zero. On a two-clip cut with captions, narration and effects, the test checked all 41 presentation timestamps against the 24 fps clock and the 1.700-second audio track separately. [Content test](../test/content.test.mjs) · [Earshot test](../test/earshot.test.mjs) · [Blender test](../test/blender-runner.test.mjs)


#### Compare sound timing

Try [Last Train](../fixtures/film/last-train/README.md) or open your own film cut. Allow **Render** for local FFmpeg. Render a cut with a music or sound effect cue at 24 or 30 fps. To use an older movie, render its editable timeline again so Studio can measure the picture track.

1. Under **Listening room → Try a different cue time**, select the cue and enter a different start in seconds. The sound must fit. Approve **Draft take B** or start it with scoped YOLO. Studio keeps A, makes a private B and checks the H.264 stream, frame count and frame rate. A different picture stops the comparison.
2. Choose **Listen to A and B**. Play them in order or switch at the same moment. Switching keeps playback speed, mute and caption selection. Pause and write a note before **Reveal the change**. The clock counts frames from zero.
3. With local specialist conversations and **Plan** allowed, draft a review or use **Ask the crew now** in scoped YOLO. The Sound Effects Designer suggests a test, the Editor responds and the Cinematics & Editorial Lead picks one. The model sees the project title and type, timing data, your note and preference, plus the preceding handoffs. It receives no movie, audio or captions. Reopen the room at your mark and select **Try the lead’s check**.
4. **Use B in timeline** moves only that cue. **Use A in timeline** restores it. Editing the timeline separately keeps the comparison available for playback and disables those buttons. Render the chosen timeline to make a finished movie. A private trial cannot become a screening, release or in-game clip on its own.

**Download offline A/B comparison** embeds both verified MP4s with their sound in an HTML file when each is at most 16 MiB. Anyone with that file can watch the full recordings. Separate caption tracks, project details and team messages stay in Studio. A viewer can download a plain-text listening note. Nothing is submitted from the offline page.


#### Direct two cuts

Open a saved timeline in **Content Studio** with one or more pinned MP4 or WebM clips. This includes a camera take opened as an editable cut. Configure a local text model and FFmpeg, then enable **Plan** for **Local specialist conversations** and **Render** for the **Local FFmpeg worker** in the project’s mission scope.

1. In **Direct two cuts**, give the team a direction such as “Start A with the quietest passage. Give B a faster opening and end on a long hold.”
2. To guarantee an intact title or closing credit, enter the number of seconds to protect within the first and last clips. Leave at least 0.2 seconds to edit. The locks apply even when the model suggests a different sequence.
3. To carry one music excerpt over the changes in picture, add a music cue to the original, then select it in **Music across both edits**. The excerpt starts at the beginning of each edit and fades out at the earlier of the excerpt or edit end. Clip sound stays audible. Other timed cues and storyboard links stay with the original.
4. For free pacing, leave **Time both edits to** unchanged. For matching shots to spoken lines, save captions or select a pinned take under **Narration** first. The timing menu appears when a supported track is available. Choose **Saved captions** to keep those words and times with any selected voice, or **Voice take** to transcribe that take locally with [Whisper](#transcribe-a-finished-cut). Voice mode makes a fresh draft from the isolated recording. It ignores any existing captions. Review names and pauses carefully. Speech recognition can invent words, especially near silence.
5. Optionally select **Have the Storyboard Artist inspect the shots**. Choose **Draft editing mission** and review the footage, timing source and local models before approval. The five steps gain one for timed dialogue and one for frame inspection when selected. **Start both cuts · YOLO** starts the same work immediately within the active scope.
6. Follow **Compare both cuts** from the completed mission. Tap a shot or a line to play it. For timed cuts, switch to the other version at the same moment. Download either private MP4 and its separate WebVTT, or open either edit as a separate timeline. Correct draft captions there. Reopening the same option preserves subsequent edits. You can return to the mission from the original timeline.

The first worker samples light and frame differences eight times per second. It finds sharp changes and offers up to 32 choices across the unlocked clips. With free pacing it also divides long passages into sections of at most four seconds. The Film Director selects up to eight distinct numbered sections in order. The Editor reads A, proposes B and recommends one. They receive titles, timings and measurements. Neither can listen to a soundtrack. Creative directions are suggestions. Studio enforces the locks and rejects invalid ranges and identical sequences. Two final FFmpeg tasks render and verify the private previews. Opening an edit uses the exact successful render inputs. Nothing is published by this workflow.

Timed edits need at least two unlocked shots. Both versions keep the same recording and subtitle track. Their length includes the protected sections and runs to the later of the last cue or the end of the voice. The Dialogue Specialist groups closely spaced lines into at most 24 passages. Both leads receive the editable passages and can revisit a shot. They must choose different final angles. Studio trims within measured boundaries, moves cuts through pauses and fills gaps with cutaways. A long take can require more than 32 clips, especially with short footage. Split the work into shorter scenes if that happens. Exact text and timing remain on the full caption track, even when the team sees an excerpt.

On 2026-12-12 the Ubuntu WSL rehearsal used local Whisper base.en, Qwen 2.5 7B and five clips labeled from an earlier Storyboard Artist review. Whisper added a sentence after the final question on one pass. A second mission used the six reviewed captions and the same dry voice take. The two leads chose the same taxi and blue car, then different views for the question. With FFmpeg 6.1.1 the first mix stopped at 16.768 seconds inside an 18-second movie. The revised mixer targets the sample count of the timeline. Both final video and audio streams measured 18 seconds, with identical decoded audio and zero measured lag against the isolated voice in all six passages. Both timelines reopened with the approved recording and captions. This tested local production and private review. Physical Omarchy and device playback remain open.

On 2026-12-12, a local Qwen 2.5 7B model on Ubuntu WSL edited an 18-second Glasswater trailer. A first pass dropped the closing card despite the written cue. With the four-second opening and two-second ending protected, the Director and Editor produced 10.86- and 8.46-second previews with a continuous score. Windows tests decoded the changed shot order, checked the soundtrack timing and exercised a touch viewport. Run `node --test test/director-cuts.test.mjs` with `GAMEBRAIN_TEST_FFMPEG=1`. Set `GAMEBRAIN_TEST_CHROMIUM` to a Chrome executable for the phone-width checks or `GAMEBRAIN_TEST_EDIT_OLLAMA` to an installed Ollama model for live handoffs. Native Omarchy and physical phones remain unverified.

#### Create trailers and Shorts

In **Content Studio**, open a cut and select **Create trailers and Shorts** on its latest or an earlier verified render. For a Director or Editor version, open its timeline first. The export uses that exact saved movie, including its original mix and any captions attached at render time. Editing the timeline later leaves this source unchanged.

1. In the mission scope, allow **Render** for the local FFmpeg worker. Use a build with drawtext, drawbox, boxblur, overlay and tpad. The worker uses the comparison font. Set `GAMEBRAIN_COMPARISON_FONT` to a readable local font file if needed, especially for scripts outside the default font's coverage.
2. Scrub the picture and choose **Set start here** and **Set end here**, or enter seconds. **Play excerpt** checks the selected 0.5–180 seconds. A 1.6-second opening and 2.2-second closing add 3.8 seconds. For a 15-second spot, select 11.2 seconds. The worker rounds up to a whole 30 fps frame.
3. Choose both a 720 × 1280 Short and a 1280 × 720 trailer, either one alone, or a 1080 × 1080 square. Keep the entire shot over a blurred background or crop it to fill. Move **Crop position** to follow the subject across the frame or up and down. One setting applies throughout. Switch between vertical and widescreen to check both compositions.
4. Type a hook, title, credit and invitation. With a local model and **Plan** allowed for **Local specialist conversations**, you can instead brief the **Trailer and Shorts Producer**. The Producer gets project context and up to 3,000 characters of selected caption text. It writes one pair of lines for all sizes. It does not watch the picture. Check claims and story details before sharing.
5. Included cues are clipped to the excerpt, shifted past the opening and offered as WebVTT. **Print captions into the picture** also embeds them in the MP4. Use separate captions for overlapping lines, more than 120 cues, or a cue longer than 130 characters. Printed captions leave the selectable track off by default in Studio and Marketing.
6. Review and authorize the draft or use scoped YOLO to start automatically. Inspect the rendered H.264 MP4 with stereo AAC for final framing, text, font coverage and sound. **Revise these cards and settings** copies a previous export into the form for editing, including any Producer lines. A new render keeps the original version available.
7. Download the MP4 and any WebVTT locally. **Pin and preview in Marketing** pins the chosen file in the project Library and opens [the announcement editor](#prelaunch-announcements-and-project-follows). Saving or publishing the announcement is a separate decision. No social account is contacted.

On December 12, 2026, Qwen 2.5 7B on Ubuntu WSL invented an empty cab in its opening line for Glasswater Run. A revised mission used “That's my car.” and a centered crop. Both versions of the revised spot had 468 frames, four timed captions, identical decoded stereo audio and 15.6-second picture and sound streams. The two files opened in private Marketing previews. This local rehearsal used no public destination.

Run `node --test test/promo.test.mjs` with `GAMEBRAIN_TEST_FFMPEG=1` to require media checks. Set `GAMEBRAIN_TEST_CHROMIUM` to a Chrome executable to include the responsive editor test or `GAMEBRAIN_TEST_PROMO_OLLAMA` to an installed Ollama model to exercise real copywriting.

#### Visual shot selection and B-roll

For a direction like “Open on the taxi and finish on the van,” set `GAMEBRAIN_OLLAMA_VISION_MODEL` to an installed local vision model alongside the editing setup above. Only check **Have the Storyboard Artist inspect the shots** when you want to keep the private stills. The mission shows the model and fingerprint before approval. The standard path works without a vision model.

1. FFmpeg saves a JPEG near the middle of each available section after removing the protected opening and ending. The worker measures source sound in an 8 kHz mono downmix. Peak and RMS values in dBFS help identify quiet passages. These measurements exclude music and narration added to the timeline.
2. **Open contact sheet** on the mission becomes available after sampling. The Storyboard Artist receives each verified frame separately, without clip names or editing direction. The local model gets one shorter retry for a truncated answer. Only a complete set of descriptions matched to the frame hashes passes to the Film Director and Editor. They read those notes alongside timing and level measurements. A still can miss action or misidentify an object. Check it before using the cut.
3. **Compare both cuts** shows which shots each proposal used. Select any full shots, including unused ones, then **Open selected shots as B-roll**. This opens their original sound and unlocked source intervals in timeline order. It leaves the two proposals, added cues, titles and original timeline alone. You can reorder and trim further or draft a standalone render. If the vision model fails, selection still works from the mission’s contact sheet.

Include `workbench` alongside `library`, `review-media` and the database in recovery copies. Studio’s backup command includes these directories. The temporary Ubuntu WSL trial used `qwen3-vl:2b` for five frames and `qwen2.5:7b` for both editing roles. The model distinguished a yellow taxi, blue car, white van and two aerial views in a clip labeled “Footage.” Run the director-cuts tests with `GAMEBRAIN_TEST_EDIT_VISION` for live frame inspection and `GAMEBRAIN_TEST_EDIT_OLLAMA` for the editing roles. A separate test-only vision server can use `GAMEBRAIN_TEST_EDIT_VISION_ORIGIN` on loopback.

### Storyboards and rough cuts

Content Studio saves a numbered storyboard version after each changed edit. Create one or more sequences for a project, record the framing and sound or transitions for each shot, and choose pinned stills and footage versions. The Storyboard Artist and Editor review the saved written direction and media labels in order. The Editor receives the artist’s completed handoff. Both assignments use the same version and the mission starts as a draft.

Under **Sequence actions**, choose **Draft artist and editor review**. Approve the mission and follow its **Source storyboard** link back to the version you asked about. The board shows the latest review, each completed reply and links to four earlier reviews of that version. Open a specialist’s name to read the task. After a shot changes, use **Version history** to revisit the earlier advice. A sequence with no linked brief stays independent of other Canvas posts.

When every shot has footage, create an editable rough cut from the selected version. GameBrain preserves clip order, trim times and the link to the source storyboard. A finished render can prefill a scene for a playable film. The scene editor saves only when the creator submits it, and the existing revision review continues to gate publication.

Phone-width Chrome created a board, selected an exact still and verified it loaded. The regression reordered two shots, changed a later version, rejected stale edits and unpinned footage, and sent the historical board to the two specialist fixtures. Native FFmpeg then rendered the chosen excerpts, and the test decoded a frame from each scene to prove their order. The checked render entered private revision review and prefilled the playable-film editor without changing its saved draft. Native Omarchy and live specialist review from this storyboard flow remain open. [Content Studio verification](../test/content.test.mjs)

#### Compare Director timing

In a private project's **Content Studio → Storyboards**, choose **Review a Director sequence**. Open *The Lift*. Try **Bell on cut** and **Bell on doors**. Both buttons play sound, even when normal playback is muted. Does the bell cause the change or confirm it? Each comparison brings you back to the frame you were studying. **Download practice** includes only this original exercise, both shot orders and a local player. Open the file offline without a project or account.

Use the arrow keys on the timeline to step one frame. **Note frame** holds a draft on that occurrence of the shot. Scrub elsewhere and choose **Go to frame** or deliberately **Move draft here**. **Copy note** copies just the words. Leaving the page discards the draft. This player never saves or submits a review.

For your own preview, choose the approved `director.sequence/1` file. Use UTF-8 with LF line endings, up to 64 KiB, 1–12 placements at 24 fps and landscape or portrait framing. A larger board needs an explicitly approved selection. Only include approved title, picture and sound cues plus the exchange IDs and timing. Omit names of files, prompts, private notes and footage. The private server reads the file in memory and shows cue cards. It does not make a new storyboard or invoke a model.

To keep a review, open the combined workspace from Director and import there. On a matching **storyboard version**, expand **Review original timing**. Open the shot in Director, choose the offset from the start of that shot, paste your words and approve the review there. Return to the original version to jump to the frame. A different local edit links back to that version. The panel only reads matching Director receipts and shows up to 25 recent returns. Ordinary Studio projects do not need Director or any extra tables.

Frames and offsets start at zero. In the first order of *The Lift*, the wide shot occurs twice. The second appearance starts at 120. Offset 7 gives frame 127. Put that appearance first and the same cue now falls at 7. A review from the first order stays at 127. Only the editor converts cumulative frame boundaries into milliseconds. A shot shorter than 100 ms can be rehearsed but cannot enter the rough cut at that duration.

[Timing checks](../test/director-studio.test.mjs) exercise both orders and reject altered receipts. A Studio backup covers the Studio database and managed assets. Preserve the stopped Director workspace separately, including its pairing marker, library and history. A recovered Studio by itself does not restore the full combined workspace.

#### Rehearse missing shots

Start with a storyboard and at least one empty shot. Choose **Rehearse missing shots**. An animatic is a quick way to hear and see the timing of a sequence before you have final footage. The browser plays your existing clips in order with animated stand-ins in the gaps. The numbered strip marks stand-ins with dashed lines. Only the stand-ins go into the rehearsal render.

1. Try the controls yourself or choose **Draft artist and editor suggestions**. Approve the planning mission and follow **Open the rehearsal**. The Storyboard Artist suggests a stand-in and camera move. The Editor receives that handoff and suggests a duration, sound and start time. Both read the written shots and notes. They cannot see or hear the clips. Check their choices against your intent.
2. Try a lighthouse followed by a passing train. Put the bell halfway through the first shot. Move it to the last 0.75 seconds. Does the bell feel like a warning or a reply? Compare **Team timing** and **Play my edit**. Pause, scrub or try one shot. Expanding the handoff keeps your place. With browser storage enabled the tab remembers one set of changed menu choices for that version. **Restore team settings** clears the edit.
3. To make an MP4, allow **Render** for the local FFmpeg worker. In mission mode, choose **Draft render mission** and review the settings before approval. **Render stand-ins now** runs within an existing Scoped YOLO permission. Neither path changes your storyboard.
4. Choose **Review stand-ins** on the completed mission or open **Private previews** in the rehearsal. Watch the result before choosing **Use these stand-ins**. GameBrain pins one Library asset and saves the correct trim on each empty shot in one new version. If the board changed, open the current version and rehearse again.
5. Choose **Create rough cut** to edit the whole sequence. Replace stand-ins with final footage as it becomes available. Screening, acceptance and publication remain separate.

The six built-in scenes are timing aids. They do not generate arbitrary footage from a prompt. Preview uses Canvas and Web Audio in the current browser. Team suggestions require a configured local text model and **Plan** for Local specialist conversations. To render, install the repository’s optional `playwright-core` dependency, set `GAMEBRAIN_BROWSER_EXECUTABLE` to your Chrome or Chromium executable and enable `GAMEBRAIN_LOCAL_FFMPEG=1` with FFmpeg and ffprobe available. The host draws the same scenes offline at 24 fps, in 1280 × 720 or 720 × 1280. Only preset choices and durations reach the drawing code.

Run `node --test --test-name-pattern="a rehearsal starts" test/creative-guide.test.mjs`. Set `GAMEBRAIN_TEST_CHROMIUM` and `GAMEBRAIN_TEST_FFMPEG=1` to include browser playback, rendering, attaching, timed audio, a partial replacement and relocated recovery. Set `GAMEBRAIN_TEST_STAGE_OPENBOT` to an installed local Ollama model to exercise the two roles through OpenBot and the local Codex executable.

#### Compare takes in a whole scene

Try returning to a lighthouse after a passing train. Does the bell feel different the second time you see the light?

1. Pin the two videos to the project in the Library. In **Content Studio → Storyboards**, choose **Rehearse missing shots** if the board has gaps or **Rehearse the sequence** if it’s complete. Choose the lighthouse for shots 1 and 3. Give each its own **In** and **Out** times. Leave an animated train in the middle or select footage for shot 2.
2. Select a number to jump there, **Try shot** to isolate it or **Play my edit** to hear the whole sequence. Check that the action reads before the next cut. A clip can take time to load between shots. Check exact timing on the rendered file.
3. Choose **Save footage as new version**. The selected takes and trims save together. Remaining stand-ins stay in rehearsal until you render and attach them. Studio verifies the pinned files and, when local film rendering is enabled, checks the out points against the video with ffprobe. If another edit has landed, open the latest version before trying again.
4. With footage on every shot, choose **Ask the team for a shorter cut** and approve the planning mission. The Storyboard Artist reads your written direction and picks one placement at least 0.2 seconds long. The Editor receives that choice, picks a later start or earlier cut and suggests a listening check. They have no access to the pictures or sound here. Studio calculates the trim, up to a quarter of that placement or half a second, whichever is shorter.
5. Compare the saved version, **Play team trim** and **Play my edit**. **Try in my edit** changes just the proposed edge of the same take in your browser. **Undo team trim** brings back your previous timing while you’re on the page. Save to keep your changes, or choose **Restore saved settings** to reset the entire rehearsal. Older versions and their rough cuts remain available.
6. Create and render the new rough cut. For a standalone film, review the private render. For a branching film, choose **Use in playable film**. A new film starts with this opening. If all the scenes already have footage, expand **Compare footage** at the scene you want to change. Choose **Try this cut here** or **Undo replacement**. **Save draft** keeps the scene title, choices and timer. Rehearse the choices again, including what happens when you wait. Publication is a separate decision.

Run `node --test --test-name-pattern="whole scene rehearsal|the timing team can" test/creative-guide.test.mjs`. Set `GAMEBRAIN_TEST_CHROMIUM` and `GAMEBRAIN_TEST_FFMPEG=1` for the browser, render, playable paths and restored project. Set `GAMEBRAIN_TEST_SEQUENCE_OPENBOT` to an installed local Ollama model to exercise the specialist handoff through OpenBot.

#### Render a storyboard shot in Blender

From a saved shot, select a pinned `.blend` file, camera and frame range. The Blender mission keeps the shot’s storyboard version, title and frame format. Once the creator reviews the private MP4, one action pins the exact Library bytes and saves a new storyboard version with the footage selected. If the shot or format has since changed, the creator can pin the render and choose how to use it on the updated board. A repeated attachment reuses both saved versions.

Windows Chrome at 390 CSS pixels drafted an original shot from its storyboard. Native Blender 4.4.3 rendered the selected camera’s four frames. Studio verified the MP4 and used those bytes as a source for a real FFmpeg rough cut. The Blender shot also entered private revision review. The tests cover a changed shot, a stale form, duplicate submissions, another project and a rolled-back pin. Native Omarchy verification remains open. [Blender shot verification](../test/blender-runner.test.mjs) · [Blender 4.4 command-line rendering](https://docs.blender.org/manual/en/4.4/advanced/command_line/render.html)

### Captioned film releases

On December 5, 2026, the Studio tests authored two timed caption cues and froze them in an approved cut mission. An edit made after drafting left the rendered track intact. Windows Chrome at 390 CSS pixels loaded the lead-in and second-scene captions and activated the correct cue after seeking. The private track required sign-in. The explicit hosted release required acceptance and a separate publish action. Its watch page served the verified MP4 and WebVTT, and release withdrawal removed both public endpoints. A mismatched video blocked publication. Public deployment, multiple tracks and native Omarchy desktop acceptance remain open. [Content Studio tests](../test/content.test.mjs) · [HTML timed text tracks](https://html.spec.whatwg.org/multipage/media.html#the-track-element)

#### Transcribe a finished cut

For a trailer, dialogue scene or narrated cut, let the Dialogue Specialist draft timed captions from the actual soundtrack. Studio works with a completed FFmpeg render, including either option opened from **Compare both cuts**. You can change the timeline after requesting captions. The mission still hears the reviewed version.

1. Enable the local FFmpeg worker and allow **Render** in your project’s mission scope. Set `GAMEBRAIN_WHISPER_PYTHON` to an absolute Python executable with [faster-whisper](https://github.com/SYSTRAN/faster-whisper#word-level-timestamps) installed. Set `GAMEBRAIN_WHISPER_MODEL` to an absolute local CTranslate2 Whisper directory containing `model.bin`, `config.json`, `tokenizer.json` and the vocabulary. Choose a multilingual model for other languages. The Ubuntu rehearsal used Python 3.12, `faster-whisper==1.2.1` and an existing English [base.en model](https://huggingface.co/Systran/faster-whisper-base.en). Keep the Python environment and model with the host configuration. Studio does not download them.
2. Under **Latest verified render** or **Earlier renders**, choose **Draft transcription mission**. Check the MP4 and model fingerprints before approving. **Transcribe dialogue · YOLO** starts within the current project scope. FFmpeg extracts 16 kHz mono samples from that exact mix. The CPU worker checks the model files and library version, filters silence, times words and groups them into lines. It removes temporary media after success or failure.
3. Open **Review dialogue** from the mission or the cut. Tap a line’s play button to hear it against the picture. Fix the words and the in and out times. Clear a line to omit it. Adding a line uses the next gap or splits the current interval when there is no room. Check names, background speech, music and sound effects yourself. These are machine suggestions for speech, without speaker identification or translation. A music-only or silent recording can return no transcript.
4. Choose **Download edited WebVTT** to keep the track for another editor. **Save private revision** pairs the edited captions with the verified MP4 without re-encoding. If an earlier revision owns the preview, Studio verifies a separate copy. Save or download before leaving. The original transcript and timeline remain intact. Acceptance and publication are separate creator actions.

An 18-second Glasswater rehearsal mixed an original score with a synthetic narrator. Default silence handling merged phrases across pauses. With a 650 ms silence threshold and 200 ms of padding, the same model separated six lines. The review corrected “glass water” to “Glasswater” and moved “so” to the start of the final question. The saved private revision served the exact WebVTT downloaded from the editor.

The current track limit is 24,000 characters including timestamps. Divide long dialogue scenes into shorter cuts if needed. Run `node --test test/speech-captions.test.mjs` with `GAMEBRAIN_TEST_FFMPEG=1`. For the live recognition check, set `GAMEBRAIN_TEST_WHISPER_PYTHON` and `GAMEBRAIN_TEST_WHISPER_MODEL` and point `GAMEBRAIN_TEST_WHISPER_AUDIO` at a ten-second WAV saying “The last taxi crossed the bridge at midnight” near 0.4 seconds and “The streets were empty” near 4.7 seconds. Set `GAMEBRAIN_TEST_CHROMIUM` to a Chrome executable for the phone-width review. The release check uses a temporary local catalog. Native Omarchy, a physical phone and multilingual accuracy remain unverified.

### Music and sound effects

Content Studio mixes timed music and sound effect excerpts from pinned Library versions with the cut's original audio and narration. The render mission records source hashes, timing, levels and fades. Cue positions are measured from the start of the cut. The worker verifies that each excerpt fits its source file and mixes the saved instructions into the stereo MP4 within the picture duration.

The native FFmpeg check decoded moments from the finished film to verify the selected source trim, cue placement, overlap, level and fades. Changing the music level and removing a sound effect after drafting left the approved render intact. A cue that exceeded the actual source audio failed to render. Chrome at 390 CSS pixels edited a cue and played the published cut with captions. The source recordings in this proof are generated test tones. Live music generation and native Omarchy desktop acceptance remain open. [Content Studio checks](../test/content.test.mjs) · [FFmpeg audio mixing](https://ffmpeg.org/ffmpeg-filters.html#amix)

### Write a short cue with the Score Composer

Open **Team → Score Composer → Compose a score sketch** or **Content Studio → Score Composer**. After a custom crew finishes, **Bring a reply to the Score Composer** lets you pick one specialist’s answer. Read the reply before choosing it. Studio includes the original brief and the film and play cues when present. You can also start with a new direction.

1. Allow **Plan** for local specialist conversations. Try “Bowed strings in D minor. What if the last note leaves the question open?” Review the new mission or use the project’s scoped YOLO mode. The crew’s approval applies only to their assignment.
2. Open **Listen to the score**. A local model picks the instrument, key, mode, rhythm, dynamics and five notes. Studio plays them over low strings. B changes one thing, such as the final note or the space between phrases. Compare what you hear with the gold melody and the green bass notes. For the ending test, listen for the moment you expect the music to stop.
3. Choose **Try the score**. In *The Second Bell*, the film starts the cue when Mina turns at 2.25 seconds. Play the same scene, wait through both bells and turn when ready. Replay that exact turn with A, B and Off. Listen for whether the score suggests an answer too early. A downloaded HTML rehearsal contains the example and both WAVs. It leaves your brief, crew replies and turns in Studio.
4. **Pin B to Library** keeps the exact synthesized take. Use it as music on your own cut. Download a stereo 48 kHz, 24-bit WAV for a game engine or a MIDI file to edit the notes and orchestration. Both versions last three seconds, or 72 frames at 24 fps. The MIDI uses two bars of 3/4 at 120 bpm with the melody and bass on separate channels. [General MIDI](https://midi.org/general-midi-level-1) instruments can sound different on another player.

To bring the two departments together, open **Try this score with storyboard cameras** below your notes or choose **Rehearse with score** under an existing camera pair. Studio offers recent completed takes in this project. Pick either camera and play the scene, then replay the same turn with A, B and Off.

**Download scene with A and B** includes both camera moves and both scores in one offline comparison. **Camera kit with A** and **Camera kit with B** each export a single arrangement. The kit adds the exact WAV and MIDI plus a six-second stereo film mix. In Blender, use `film.wav` at frame 0. For separate control, start sea and bells at frame 0, wind and music at frame 54, and mute the full mix. In Godot the Music player waits for Mina’s turn, including a late turn or a replay. The artist’s camera settings carry over. The project image, written direction and crew conversation stay private.

The score is a local sketch. It does not initiate a paid generation or edit an existing project file. The model chooses musical parameters from text. It cannot hear your mix. To check the result, run `node --test test/score.test.mjs`. Set `GAMEBRAIN_TEST_CHROMIUM` to a Chrome executable for touch and offline playback and `GAMEBRAIN_TEST_FFMPEG=1` to test the exact Library pin in a rendered film.

### Local sound effects with Earshot

Use a separate Python environment for [Leonxlnx/earshot at the tested revision](https://github.com/Leonxlnx/earshot/tree/7a7f7c5c70d4a763a1eca4b3666af7c77e313f97). From a reviewed copy of that source install the base package with `python -m pip install .` in the environment. The tested command reports `earshot 1.0.0`. Set `GAMEBRAIN_EARSHOT` to its absolute `bin/earshot` path on Linux or `Scripts\earshot.exe` on Windows and restart Studio. A package name or version string alone does not identify the source. Studio does not install software, download optional listening models or send this brief to a cloud provider.

In **Missions**, allow **Render** for **Sound Effects Designer (Earshot)**. Open the designer in **Team** or go to **Content Studio → Sound effects**. Describe a sound in a few words, specify 0.1 to 10 seconds, and choose a seed. With mission approval, review the exact words and settings first. Scoped YOLO starts one local take on submit. Changing the project scope invalidates a stale form. **Try another take** carries forward the request with the next seed.

The worker uses `earshot make`. It allows one 48 kHz stereo, 24-bit PCM WAV of up to 12 seconds, leaving room for the natural tail of a strike. It checks the output, measures sample peak and duration, and lists unmatched words or a guess. A sample peak is a measurement of the digital samples. It cannot tell whether a sound suits the scene. Listen before pinning. The pinned version links back to its source mission. Preserve `review-media` and `library` with the Studio database.

- **Film.** Pin the take, open a cut, choose the exact version and select **Sound effect**. Trim the source to its measured length. Compare a cue on the cut with one a few frames early.
- **Game.** Pin that same version to a game and choose **Use in browser build** on the Library asset. Allow Build for the browser build specialist. The included Three.js *Weather Signal* uses the relative path `signal.wav`. On channel 7 the third successful pulse plays it once. Use **Restoration sound** to mute the cue. The status text remains available in either case. Other projects can bind the WAV at their own paths.

Windows rendered the platform bell with seed 21. It requested 2.5 seconds and returned 1.879354 seconds. The measured sample peak was −9.64 dBFS at 0.013 seconds. Chrome played the private preview at 375 CSS pixels. FFmpeg decoded the cue at the selected time, and a private Three.js build played the same pinned bytes on restoration. The [sound tests](../test/earshot.test.mjs) use `GAMEBRAIN_TEST_EARSHOT` for a real executable, `GAMEBRAIN_TEST_CHROMIUM` for the browser and `GAMEBRAIN_TEST_FFMPEG=1` and `GAMEBRAIN_TEST_VITE=1` for the cut and game. No physical phone or native Omarchy acceptance is implied.

#### Compare two sounds with the designer

Ask a question that gives the sound a job. For example, “On the empty ferry, a bell calls across the fog. Should it feel close and private or reach the whole harbor?”

1. Open **Compare two sounds** in Sound effects or on the Sound Effects Designer’s team page. You can start with a current accepted project decision, or use a Project Lead recommendation that includes the designer. Check the direction displayed above the brief.
2. Allow **Plan** for **Local specialist conversations**. The designer sees the question, the selected direction, project name and medium, and any configured specialist guides. The designer picks a contrast, which sound to try first and a listening exercise. The [14 pairs](../src/effect-design.mjs) cover signals, discovery, action, weather, objects, controls and music. If none fits, try a single cue or a recording.
3. Open **Review the sound proposal** from the completed mission. To make the two private WAVs, enable **Render** for **Sound Effects Designer (Earshot)**. Check the common seed and requested duration. **Review both renders** creates a separate two-task mission. With scoped YOLO, submitting the pair starts both tasks in order. A planning request alone never creates audio.
4. Open **Listen to A and B**. Try both sounds at a comfortable level. The two takes may have different loudness and length. Starting one pauses the other when scripting is available. Pin either take to use it in a cut or game. **Vary** opens a single take and **Make another pair** preserves the comparison with a new seed. Recent proposals and pairs link back to their missions.

Changing an attached decision or retiring a recipe stops new renders from the old selection. Existing takes keep their labels and listening exercise. A proposal describes what to listen for. The creator judges what they hear.

On December 17 a local Qwen3 4B model through OpenBot chose a hand bell and a church bell for the ferry. Earshot returned distinct 48 kHz stereo WAVs of 3.297 and 3.391 seconds. [The sound tests](../test/earshot.test.mjs) cover scripted choices, a real local executable with `GAMEBRAIN_TEST_EARSHOT`, and an optional local OpenBot run with `GAMEBRAIN_TEST_SOUND_LM_STUDIO` and `GAMEBRAIN_TEST_CODEX_EXECUTABLE`. [The Canvas test](../test/live-canvas.test.mjs) starts from a Project Lead suggestion.

##### Hear a pair in a playable scene

Choose **Hear both in The Second Bell** after the two WAVs finish. The scene is an original rehearsal with Mina on a ferry. It leaves your project's shots and timing unchanged.

- **Watch film** to see Mina turn on the second signal, 2.25 seconds into the shot. **Play scene** waits for **Turn now**. Leave her waiting past the second signal and notice what happens to the sound.
- **Both signals** puts the selected WAV on frames 16 and 54. **Turn** replaces the gust sound when Mina turns and keeps the original signals. A long recording ends at the cut. Switch A and B on the same replay to keep the turn and the hood still under your control.
- **Download scene with A and B** saves the rehearsal as one HTML file. Anyone with the file can extract **both** recordings. The Studio links, creative brief, team replies and recorded turns stay out. The original exercise remains available without your sounds.

[Playback timing](../test/cue-rehearsal.test.mjs) and [the disconnected browser](../test/earshot.test.mjs) cover a long wait, resuming inside a sound, changing sides, a corrupted take, and offline replay with both stereo sample streams.

##### Put a moment to the crew

In the signed-in scene, select **Mark for team** while watching, playing or replaying. The player pauses. Describe what you noticed and choose A, B, neither or undecided. Marking again updates the frame and settings while keeping your writing. Check the new frame before sending.

The Sound Effects Designer suggests a listening test. The Editor joins for film timing. The Gameplay Designer joins for player input. That second specialist sees the first suggestion. The Audio & Performance Lead sees both and chooses which test to try. These local text roles choose among the scene's available comparisons. They work from your words, preference, the marked settings including mute, and measurements of both sounds. They receive no audio, pictures, original brief or private project title.

With **Plan** allowed for **Local specialist conversations**, the normal mission approval or project YOLO setting applies. Choose **Try the lead’s test** on the completed mission. Use the two buttons beside the playhead to switch versions. Select your own turn to go back to it. A directed wait ends after six seconds. A long turn starts three seconds before the movement. Neither replay counts as your input or changes your verdict. The downloaded file leaves out the private form and history.

### Google Lyria music

Studio drafts a single request to Google Lyria 3.5. The mission presents the exact prompt and requires approval to send it and use paid API access in both execution modes. Studio verifies the returned stereo MP3 with FFmpeg, then offers a private audition and a Library pin with a link to the source mission. A cut can use an excerpt of the exact pinned version. Studio keeps the Gemini API key in a host-only file and does not automatically retry generation.

The connector test simulated the Google Interactions response with a real stereo MP3. Native FFmpeg verified the file and rendered the selected excerpt into a cut. A 390-pixel Chrome session auditioned the private track and pinned it to Library. The test checked explicit approval under Scoped YOLO, one request per approved mission, cross-project and anonymous access, duplicate pinning, and a failed provider response. A live Google request requires a configured, authorized paid Gemini project. [Google Lyria REST examples](https://aistudio.google.com/docs/music-generation) · [Connector test](../test/lyria.test.mjs)

### Google image generation

Art Direction can draft one text-to-image mission using Nano Banana 2.1. Studio requires explicit approval to send the prompt and make one billable Gemini Interactions request in either execution mode. It decodes one inline 1K PNG at the selected output dimensions with FFmpeg, keeps the PNG bytes as returned, and links the result to the original mission when the creator pins it for review. A provider failure stops the job before another paid request.

A 390 CSS-pixel Chrome session drafted the image and decoded the provider fixture at the requested size. Tests verified the exact outbound request, anonymous and cross-project access checks, idempotent Library pinning, approval in both execution modes, and the exact bytes of the reviewed Discover cover. The test also rejected a PNG at the wrong dimensions and a truncated file with the right dimensions. Live Google generation remains a separate qualification. [Google Interactions image generation](https://aistudio.google.com/docs/image-generation) · [Google image test](../test/google-image.test.mjs)

### Blender shot rendering

On 2026-12-05, Windows Blender 4.4.3 used the exact pinned `.blend` snapshot to render frames 2–5 from the named Story Camera in a test scene. Native FFmpeg created a checked 1280 × 720 MP4. Studio pinned those same bytes in Library, added the clip to a cut, and attached the preview to a private revision. The source file remained unchanged, and a fixture with an external unpacked image was rejected. The Windows proof used a Cycles CPU preview. Native Blender execution on Omarchy and broader production rendering profiles remain open. [Blender command-line arguments](https://docs.blender.org/manual/en/4.2/advanced/command_line/arguments.html)

### Blender model exports

Windows Blender 4.4.3 and Linux Blender 5.3.0 under WSL exported the selected *Beacon Kit* collection from a reviewed `.blend` version. The checked GLB contained one 12-triangle mesh, a packed texture, a skin and an animation. The export excluded a different object from the same scene. Godot 4.7.2 imported the downloaded GLB bytes and identified the textured mesh, the skin and the `BeaconTurn` animation. In Windows Chrome at phone width, Studio pinned those exact bytes without making another copy and kept the source credit, rights and build mission. Tests reject anonymous downloads, cross-project requests, and modified output. Another Blender version pinned after drafting does not replace the approved source. Native Omarchy desktop and other engine importers remain open. [Model export tests](../test/blender-model.test.mjs) · [glTF 2.0 binary format](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#binary-gltf-layout)

### Tripo model generation

Studio can send one explicitly approved prompt to Tripo H3.5 Preview through the v3 API. The mission records the face-count target, task ID, and any credits the provider reports. Studio polls the saved task on the owner's behalf and checks that the GLB embeds its geometry and textures before offering private download or a Library pin. [Tripo task API](https://developers.tripo3d.ai/en/docs/task-query)

The connector test simulated a paid response, interrupted a polling lease, and reopened Studio. The worker checked the same task ID through a temporary API failure and made just one generation request. The exact pinned GLB was then built into *Weather Signal* by an approved Vite mission. A phone-width Chrome playtest loaded its embedded texture and restored the signal. A live Tripo job, native Omarchy desktop qualification and engine-specific asset checks beyond this browser proof remain open. [Tripo workflow test](../test/tripo.test.mjs)

### Direct a Blender shot

From a finished **Blender shot**, choose **Direct this shot**. Start with one uninterrupted camera move. Let a local model plan with **Local specialist conversations** and allow **Local FFmpeg worker** to render. Pick the moment that should land. Hold the opening for anticipation, hold the ending for recognition, or spread the same movement over the full duration for a slower reveal. Stretching repeats frames. No motion is invented between them.

1. Describe the change and the camera movement. If the opening or final pose matters, enter its exact wording under **Set the first or last picture**. Both prompt versions keep those descriptions. Studio measures camera movement in the opening camera’s coordinates and uses recorded lens data when available. Older renders may lack those measurements.
2. Approve the local rehearsal or allow scoped automatic work. FFmpeg makes a private silent copy timed for a 4–30 second shot. The Film Director proposes the first and last images. The Blender Camera and Shots Specialist chooses a framing test. The Video Prompt Specialist describes the action. The Continuity Editor checks the staging against your brief, and the Cinematics & Editorial Lead picks a frame for you to inspect. These specialists receive text and measurements. You judge the image.
3. Step through the action, then use **Pin silent rehearsal to Library** to take the new timing into a cut. The source render remains available. **Team draft** and **My brief + timing** have separate editable text while this page is open. Save any changes before navigating away.
4. For an optional generation, choose a resolution and review the exact outgoing prompt. A separate Higgsfield approval is required even in scoped YOLO. The text-to-video request contains text and settings. It cannot lock the generated camera to Blender’s trajectory. No .blend file, frames or reference video are sent. On return, compare the two clips at the same elapsed time with sound muted. An independently imported take is labelled separately. Decide whether to pin it.

The [North Sound exercise](../fixtures/film/north-sound/) used Windows Blender 5.3.1, FFmpeg and local Qwen through OpenBot. A 72-frame render became 96 frames at 24 fps with a one-second hold. The team’s review point and the MP4 are separate evidence. A simulated provider tested the [approval, exact request and comparison](../test/shot-direction.test.mjs). There was no paid generation. [Timing and cut isolation](../test/shot-timing.test.mjs) · [Seedance 2.5 text-to-video reference](https://open.higgsfield.ai/models/bytedance/seedance-2.5/text-to-video/api-reference)

### Higgsfield shots

An approved Seedance 2.5 generation records its API request ID and resumes polling after Studio restarts. An existing request import uses the same status check. Studio decodes and keeps the checked MP4 for private review. Owners can pin that exact file to Library as an input to a cut. [Higgsfield polling contract](https://docs.higgsfield.ai/docs/concepts/polling.md) · [Higgsfield workflow test](../test/higgsfield.test.mjs)

### Sorceress still art generation

The Concept Art Specialist can draft one Z-Image generation from Art Direction. Studio reads the provider's current catalog quote before drafting and checks it again before submitting the approved prompt. It persists the job ID for polling across restarts. Outputs remain private and can be pinned as an exact Library version for Art Direction approval. [Sorceress agent API](https://sorceress.games/agents.md) · [Sorceress image generation](https://sorceress.games/api-tools/image_generate)

On December 6, 2026, Chrome at 390 CSS pixels drafted a landscape image mission and displayed the fixture quote. The contract test blocked a price increase before submission, simulated a polling outage and restart, and verified one credential-free image download from the configured origin. The creator pinned and approved the resulting image and published it as the cover of a fixture release. Discover returned the same bytes. Live paid generation and native Omarchy acceptance remain open. [Sorceress workflow test](../test/sorceress.test.mjs)

The connector test used provider fixtures and real FFmpeg. It recovered from an interrupted polling lease and a temporary API failure with a single submission, imported a second request with status and media reads, and rejected an unexpected media origin. The imported file became a reviewed cut and a local watch release. A 390-pixel Chrome session played both the private shot and the released cut. Live provider credentials, the account's media origin and native Omarchy desktop acceptance remain open.

### Google Flow media import

The Studio form accepts MP4, JPEG and WAV downloads and pairs a Takeout metadata file with its matching filename. It stores the original bytes as private Library versions, pins the pair to the selected project and reuses the same versions on an exact retry. The connector accepts downloaded media and metadata. Flow scene and timeline import and live Flow generation remain open. [Google Takeout format](https://support.google.com/labs/answer/17571126)

A 390-pixel Chrome session submitted a fixture MP4 with matching metadata, opened the pinned Library version and played it. Native FFmpeg decoded all three fixture formats and rendered an approved cut from the imported video and sound. Tests verified exact private downloads across a Studio reopen, rejected malformed or mismatched inputs, and checked cleanup of rejected files. A real account export and native Omarchy desktop acceptance remain open. [Flow import test](../test/google-flow.test.mjs)

### Project Genie playthroughs

Project Genie runs interactive Experiences in Google Labs and lets creators share the Experience and download a playthrough. GameBrain opens the official app and imports the creator's MP4 or WebM into private Library. It saves the optional HTTPS Experience link, credit, and usage rights alongside the exact bytes so editors can select the checked version for a cut. [Project Genie help](https://support.google.com/labs/answer/16875695)

The connector rehearsal used fixture videos. Phone-width Chrome uploaded and played the pinned MP4, and native FFmpeg rendered the approved cut from the exact pinned Flow and Project Genie versions. Checks reject anonymous and cross-origin submissions, insecure links, and invalid media. The test verifies private download and reuse on an exact retry. A real account export still needs qualification. [Media intake verification](../test/google-flow.test.mjs)

The World Prototyping Specialist can also open one approved Genie 4 API session using a text scene description and the reviewed camera movement. Studio records six seconds of 720p picture at 24 fps with 48 kHz stereo audio, checks that Google acknowledges completion, then verifies the MP4 with FFprobe. Studio saves the interaction ID before streaming and uses it to attempt cancellation after an interruption, without starting another paid session. Failed missions keep the ID when available so the creator can check usage. Paid work requires explicit approval even under YOLO scope. The completed mission and exact private Library version are linked.

Google's JavaScript SDK connected to a loopback provider fixture over HTTP and WebSocket. Native FFmpeg encoded the capture, phone-width Chrome played it, and the private Library download matched the preview bytes. The test verified cancellation after a corrupt frame, a single create attempt after an HTTP error, and recovery of an interrupted session without a second create request. A live paid session and interactive steering within Studio remain open. Google describes Genie 4 as an audiovisual simulation with a rolling state. Engine-native geometry export remains a separate requirement. [World preview verification](../test/genie.test.mjs) · [Google live session API](https://aistudio.google.com/docs/genie)

### Google Earth Studio camera import

Use the camera import for a shot. Follow [Google’s usage guidelines](https://about.google/brand-resource-center/products-and-services/geo-guidelines/). Do not use Earth output to reconstruct editable models or extract textures. For a walkable world, use independently licensed elevation such as a [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) tile with appropriate coverage. Add original city districts or your own cleared GeoJSON footprints. Check the source, permitted uses and credits of every layer. Test a street and an entrance before expanding the region.

Content Studio converts Global ECEF tracking JSON into a `.blend` with a meter-based east, north, up scene at the first camera's ground position. It preserves the per-frame position, orientation and vertical field of view, the render frame count, the optional extra camera sample, and the exported track points. The Library pins the original JSON alongside the scene and records credit, rights, and the Blender version. Use the pinned scene in Blender shots or download it for compositing. Local ENU export qualification and a permitted attributed companion render remain open. [Earth Studio export options](https://earth.google.com/studio/docs/advanced-features/3d-camera-export/)

Four public Earth Studio tracking exports passed format validation. A Seattle sample processed through authenticated Studio opened in Windows Blender 4.4.3 at 30 fps with 750 render frames and seven track points. Its first target projected near the center and its end camera used a different position. At 390 pixels, Chrome uploaded a test camera and opened the pinned scene and source. The test reopened the downloaded Blender file, checked lens, roll, framing and metric position, verified exact source bytes and repeat behavior, and rejected anonymous and cross-origin uploads. The public sample was used for local verification. [Public sample source](https://github.com/imagiscope/EarthStudioTools/issues/13) · [Camera import test](../test/google-earth.test.mjs)

### Build a place

Open **Content Studio → Build a place** in a game or movie. This private location record helps a camera crew and a level designer work from the same sources. You can collect many locations in one project.

1. Use **Find places** for a public landmark. Inspect the matching names. The selected [Wikidata coordinate](https://www.wikidata.org/wiki/Property:P625) is approximate and comes from [CC0 structured data](https://www.wikidata.org/wiki/Help:Data_access). Or enter a private name, latitude and longitude locally. Enter heading clockwise from north, tilt and horizontal lens angle. From a geographic Location scout stop, **Find photos at this stop** carries the position and camera angles into a new draft.
2. **Save private place**. Use **Open Google Earth** to explore the vicinity and **Open Street View** to request a panorama from the same coordinates and bearing. Google chooses the available view. These links share the position with Google when you open them. **Download placemark** makes a private KML with the name, position and heading for use in Earth.
3. Build from independent sources. [Google’s geo guidelines](https://www.google.com/permissions/geoguidelines/) restrict reconstruction from Earth output and extraction from Street View. Google imagery stays on Google. A scouting link grants no license to copy textures, trace buildings or train a model. Use measurements, cleared photographs, independent plans and licensed terrain for reconstruction.
4. **Find nearby** sends the coordinates and a radius to [Wikimedia Commons](https://www.mediawiki.org/wiki/API:Geosearch). Try 100 metres around an entrance first. **Search photos** sends a phrase instead. Try the local building name plus a room or facade. Previews load through the host. Up to twelve candidate files appear per search. Cameras can stand across the street, names can repeat and results may be from a different era. An empty search says nothing about coverage elsewhere.
5. Open the original file page. Check creator, terms, attribution, restrictions, alterations, intended use and privacy. The [Commons reuse guide](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) explains why a label alone is insufficient. The importer offers selected license labels for eligible credit-bearing images and rechecks current metadata and exact bytes before keeping a copy. Search tickets last up to 20 minutes and expire on restart. Searches are serialized and bounded. If the service is busy, keep working locally.
6. Or choose **Add your own photos or plans**. Bring up to eight JPEG, PNG or WebP images with shared terms at a time, up to 16 MiB and 24 megapixels each, 32 MiB total. Another option is a pinned project image. Remove private metadata first. The Library preserves exact original bytes.
7. Label the approach, outside, both sides of a doorway, interior, floor plan and details. Change a label under **Source & view**. Counts identify gaps. Verify lengths, elevations and sightlines separately. **Make a splat** carries one exact pin and its credit to [Splat camera](#make-a-splat-from-one-photograph). Check whether derivative work is allowed before continuing.
8. **Download source notes** records coordinates, versions, credits, usage notes, digests and source metadata. Keep it private. Opening a saved record makes no external request. Backup and restore the Studio database and Library together.

[Place tests](../test/places.test.mjs) exercise public query boundaries with local responses, review and changed files, project isolation, uploads, phone input, the photo handoff and schema 140.

### Reconstruct from photos

Choose **Build a place → Reconstruct from photos** in any game or film. Name a private photo set without entering coordinates, or open the same workspace from a mapped place. **Make from a photo** remains available for a single-view depth study.

1. **Try a complete example.** Set up the optional tools below. Open **Bring in photos → Practice with The Tide Room**. Make 24 original views. The browser draws them locally. [Try the optional printed markers](#use-printed-markers) to check the size of the room. Only the numbered pictures go to the camera solver. The example supplies a 75° horizontal lens. Clear the lens field to test estimation.
2. **For your own scene**, choose a room, façade or object. Walk one continuous pass with a fixed zoom, orientation and framing. Overlap most of each view. Move between shots. Keep a few independent angles for checking the result. Glass, moving people, water, repetitive surfaces, changing light and an untextured wall can defeat matching. Capture each interior and both sides of each doorway with permission. Keep Google imagery on Google.
3. Select 6–48 distinct stills, up to 320 MiB per set. Each JPEG, PNG or WebP must be at least 128 pixels per side, up to 3:1, 16 MiB and 24 megapixels. Use one lens and one aspect ratio. The solver uses the primary JPEG of an MPO and accepts a common size after orientation and resizing. The private Library keeps originals, including any location metadata. Choose a credit and terms for each group. Finished groups survive an interrupted upload. Retry with the same files and group details.
4. Check the order. **First to last camera** means the straight distance between the lens positions in metres. Leave it blank if unknown or nearly a loop. The default scale is arbitrary. One baseline sets scale, while camera orientation estimates up. Neither a floor height nor a north bearing comes from the location record.
5. **Check cameras** runs [PyCOLMAP](https://colmap.github.io/pycolmap/index.html) on the CPU. It keeps the largest connected solution, flags skipped photos and pins the sparse points and camera report. A projection error measures how closely a matched point lands on its source observations. Check the photos independently. Add intermediate angles if views drop out. A camera check requires five registered views, 80 points and mean error no greater than three working pixels. Keep at most 120,000 sparse points. [Check a separate distance](#check-a-distance) before relying on the model.
6. **Train on this host** reuses exactly those positions and the matching images. Choose Draft for 1,800 steps at up to 720 px or Fine detail for 6,000 at up to 1,080 px. Try View-dependent color for 9,000 steps at up to 1,280 px and 118,000 Gaussians. It fits degree-two spherical harmonics, using more memory and training time. Photograph the same surface from several angles. A local [Brush 0.3.0](https://github.com/ArthurBrussee/brush/releases/tag/v0.3.0) process reads only a purpose-built [COLMAP scene](https://colmap.github.io/format.html) for this run. A GPU failure leaves the camera check available. Reopening the same input and preset reuses the pinned result. Closing the request stops unfinished native work.
7. Select a camera on the map. Drag the divider over an edge. Compare the geometry, moving reflections and small text. This comparison uses registered photos, so it cannot establish accuracy at an unseen angle. Export the PLY and the private **Camera data & credits** together. Recheck every license before distribution. **Open in Splat camera** starts an editable level-horizon shot using up to eight marks in a continuous section. Colors can follow the viewing angle if the file contains complete coefficients. A point cloud supplies no collision. Choose [Mark a floor & walk](#mark-a-floor-and-walk) to add boundaries and try the film path as a player.

**Host setup.** With x86-64 Windows or Linux and Python 3.12 with venv and pip, run `npm run setup:reconstruction`, then restart Studio. The setup also looks for a 3.12 interpreter through uv. It checks the pinned wheel hashes and official Brush archive and binary before use. A compatible GPU and drivers are needed for training. The tools stay outside the repository and Studio backup. Pick an unused absolute `GAMEBRAIN_RECONSTRUCTION_TOOLS` directory or use the default under `%LOCALAPPDATA%\GameBrain\tools\reconstruction` or `$XDG_DATA_HOME/gamebrain/tools/reconstruction` (Linux default `~/.local/share/gamebrain/tools/reconstruction`). On Omarchy, use a side-by-side Python 3.12 if the system Python is newer. Use the same practice check on physical hardware before migration.

**Checks.** [Reconstruction tests](../test/reconstruction.test.mjs) cover input and pose validation, a modified or unpinned photo, canceled requests, receipt reuse, project boundaries, the private mobile interface, schema 143 and a relocated database and Library restore. Set `GAMEBRAIN_TEST_CHROMIUM` to the browser executable and `GAMEBRAIN_TEST_RECONSTRUCTION` to `cpu` or `gpu` for the optional real worker test with `node --test test/reconstruction.test.mjs`. The GPU mode includes CPU checks.

On December 21, 2026 UTC, a Windows workstation recovered all 18 views in a continuous exterior pass from [Drone Building Scans](https://github.com/Matt1Up/drone-building-scans-dataset), Matthew Guertin, 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). For this check GameBrain resized flat-roof photos 0714–0731, estimated the lens from the images, matched points, trained 116,000 Gaussians and reopened them alongside a registered photograph. Mean projection error was about 0.40 working pixels. The model softened glass reflections and lettering. The check establishes neither survey accuracy nor interior coverage. No photographs, model or project data ship with the repository.

### Test a new angle

Compare a picture that never entered the camera solution or the model. A crisp result from the original camera positions can hide blur when a player steps to one side. A director may need to check the exact angle of a pickup shot before trusting a virtual set.

1. Keep a separate view with the same lens, crop, orientation and image size. Leave it unchecked before **Check cameras**, or add one later. Use a different position with sharp details spread across the picture. A copy, crop or edit of a source adds no independent evidence.
2. Open **Test a new angle** on a camera check or its trained model. Choose the unused photo, or **Add one photo** with credit and terms. **Make a new practice photo** creates an angle between 11 and 12 on the original 24-view Tide Room set. Keep the camera check, model, matched views and extra photo pinned.
3. Confirm permission and choose **Find this camera**. The CPU job uses the original lens and points. Look for the gold camera on the map. The median miss measures how far projected landmarks fell from their matches in this extra image. Repeated patterns can still produce the wrong pose. Check a second physical length separately.
4. Train a draft or open an existing one from the same camera solution. Slide across a door frame. **Show differences** compares the extra photo to the rendered view. Touch an area or use **Look closer**. The same detail appears on both sides. Follow a link to another trained version to retain that area, divider and display mode. A brighter patch can mean missing geometry, a reflection, a moving object, lens distortion, a change in exposure or a slight camera offset. Check the two images before deciding to collect more photos.
5. **Draft a crew question** asks Mapping, Camera, Lighting and Playability to plan a repeatable check. The question carries match statistics only. Studio keeps the pictures, poses, locations and notes private. The camera check and previous models retain their original inputs.

The extra camera is estimated with [PyCOLMAP absolute pose estimation](https://colmap.github.io/pycolmap/pycolmap.html#pycolmap.estimate_and_refine_absolute_pose). Only matched originals and the new photo are staged, up to 320 MiB combined. Each candidate uses a landmark supported by at least two views. Studio projects the landmarks again and checks the count, distribution and residuals. The test rejects exact source files, decoded duplicates of a matched image and poorly supported fits. It cannot identify every derivative or certify physical accuracy.

Schema 152 adds private camera checks with the extra image version and its caption revision. Back up the database and Library together before upgrading. Reopening a saved check does not require running the solver again. A retagged or unpinned extra photo cannot silently replace the comparison. The original camera file, training data, walk and exports do not gain another camera. [Camera tests](../test/new-photo.test.mjs) · [Private Studio and recovery tests](../test/reconstruction.test.mjs)

### Step into a photo

A film camera and a player's eyes might be at different heights. Test them at the same spot. Start with a [trained model](#test-a-new-angle). For a private rehearsal, use the 24 practice photos and the [four markers](#use-printed-markers). Keep the extra photo out of training.

1. Open a trained pass and select an original camera or an extra photo check. Choose **Step into photo**. A matching saved layout opens in Walk. If you still need a floor, follow the three ground marks and confirm your boundary. Only the floor step saves a version.
2. Choose **Compare**. Move the divider across a door frame. The left side shows the actual photo turned to match a level horizon. The rest shows the current scene, which can extend beyond the picture. Check the **Geometry** view for collisions. The photo disappears when you move.
3. Try **Eye level**. You stay at the same floor coordinates but stand at 1.63 m and look straight ahead through a 72° horizontal lens. Look for stretched textures and missing surfaces. Turn on **Keep photo lens and tilt at eye level** to change only the height. Compare the framing before making a film move. **Set start here** keeps the position and look direction. Reset walk always uses a 72° lens. **Go to camera** returns to the recovered height, direction and lens.
4. Open **Put this camera in Film**. Replace a specific mark to keep the existing timing. Alternatively, choose **Try a 2 s handoff** to replace the entire route and walk start in the draft. If you kept the photo framing, both marks use that lens and tilt. Play the 48 frames and choose **Walk from here** at the end. **Undo** restores your previous route. Use **Save plan** to keep the change, then check the approach in both directions.

For another viewpoint, open **Walk → Start at a photo**. A joined layout labels the two sets A and B. Each position must be on its retained side, inside a drawn floor and clear of obstacles. A high lens may allow only the player position. A near-vertical view has no reliable heading. If you edit the geometry, save and reopen to check the positions against the new layout. A model trained at preview scale still needs a measured distance.

While walking in **Photo model**, try a turn. If no projected points reach the view, **Face the scene** appears. It turns you back without changing the walk position, height, lens or film. A direct turn around can recover your previous angle. After a move, it looks for a concentration of points from the new position. If it cannot find a usable direction, Studio shows **Geometry** and the offline player shows **Plan**. Release any held still first. This check can miss partial gaps. It cannot infer what was behind the photographer.

The photo check stays in Studio. Only **Compare** requests the reference in Walk, and only for the current layout and pinned picture. A camera mark carries its local position and lens. A playable page can include an approved model and credits. It omits the original images, the private check and the source camera names. An exterior shot supplies no evidence about an unseen interior.

### Use printed markers

A measured object can make a model the right size. A different object can expose a mistake. Use markers when you can stage a room or a street with permission. For existing photos, keep the ordinary point picker.

**Learn without printing.** With the local camera tools installed, go to **Bring in photos → Practice with The Tide Room**. Turn on **Add four printed markers to the floor**, make the 24 images and check the cameras. This draws four oversized sheets on the 3D floor. Studio looks for them in the resulting pictures.

1. Select **Compare a measurement → Find printed markers**. Confirm you can process the matched pictures on this host. Pick **Find markers**. Use #0 and #1 for the first two points and enter **3.3** metres. Check where the circles landed.
2. Choose **Use this scale**. Mark the ends of the second length with #2 and #3. Enter **3** metres. Inspect the miss in centimetres as well as the percentage. For a three-metre passage, even 5% permits a 15 cm error. Set a tolerance for the actual shot or walk. Save only after reviewing the estimate.
3. After training, open **Mark a floor**. Use #0, #1 and #2 for A, B and C respectively. Enter **3.3** for A–B. The comparison left the original scale alone. Verify the boundary and obstacles before saving. Test the doorway in **Geometry** as well as looking at it through the photo model.

**Capture a real place.** Open **Print ground markers** on the photo page. Print one copy of each sheet on matte paper. Keep every border. Lay A, B and C flat on the same level, with C well off the A–B line. Keep all sheets stationary. Measure centre to centre using the mid-edge ticks. Write down A–B and a second distance like C–D. Use your own measurements in place of the practice numbers. Keep both ends of each distance where several views overlap. Photograph each sheet clearly from at least three different positions. Take a few steps sideways between shots. Turning in place gives the reader little information about depth. An oblique shot can flatten a square until the code is unreadable. The sheets may remain visible in the trained model. Plan a clean pass for finished shots.

The reader also recognises other distinct AprilTag 36h11 IDs. Mixed setups work. For example, if you have only two targets, mark C by hand. Click a suggested centre to adjust it, or use the arrow keys. Clear both views of a point to replace the pair. A marker never supplies its own real-world length.

**What the check proves.** [AprilTag](https://github.com/AprilRobotics/apriltag) detection uses the [pinned Python bindings](https://pypi.org/project/pupil-apriltags/1.0.4.post11/) on the Studio CPU. If the tools predate the reader, rerun `npm run setup:reconstruction` and restart Studio. The host reads matched, pinned pictures only. It screens for repeated IDs, weak readings, little change in angle and positions that disagree by over three working pixels in another usable view. Two original image marks go into the existing floor or distance editor for each accepted target. The scan itself saves nothing. A moved sheet or a bad camera can still produce a plausible measurement.

In a private test, the reader found two markers in three and six views of the [Drone Building Scans exterior](https://github.com/Matt1Up/drone-building-scans-dataset#scale) by Matthew Guertin ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). With the recorded 1.997 m bar setting the scale, the first and last cameras came out about 10.8 m apart. The image GPS suggested roughly 11.1 m horizontally. That is a rough cross-check. It does not establish ground truth for the building.

### Check a distance

On the camera check or any splat trained from it, select **Compare a measurement**. You can use the sparse camera solution before training. A full set of recovered cameras with a small pixel error can still put two similar walls in the same place.

1. If you supplied a distance between the first and last cameras, that already sets the scale. Otherwise, choose a measured length for **Set scale** and select **Use this scale**. The conversion applies only to this check. It leaves the model and camera report unchanged.
2. Use another length for **Compare**. For **Two camera positions**, select the two pictures and enter the straight distance from lens to lens in metres. Include the height difference. For **A visible feature**, choose two pictures, mark the same fixed end in both as A, then the other end as B. A door height works. Use zoom or arrow keys to adjust a mark. The gold line helps match it. Switch one view to check the predicted ring in a third photo.
3. Choose a tolerance for this comparison. The default 5% is an example. Judge a door clearance and a distant prop separately. The percentage is the absolute difference divided by the independent measured length. The same or reversed scale pair cannot test itself. You need to check that the inputs really are independent and that marks on repeating details refer to the same object.
4. **Save private check** keeps the result on the original camera solution. The training screen and its existing splats show the last saved version. Repeating the same input reopens its version. Review earlier checks under **Recent checks**. A new measurement or tolerance can be saved separately. A crew question shares the methods, relative error and tolerance. Distances, photos, names, positions and marks stay in Studio.
5. If a length disagrees, check the tape, lens, photo order and matching details. Try a length in another part of the scene. Add views that show how similar surfaces connect. Keep the first camera solution for comparison. One length within tolerance gives no assurance about other parts of the scene.

**Practice.** Keep the original 24 Tide Room views in order. Choose **Try the lamp bases** after the CPU camera check. Without an end-to-end measurement, the exercise uses the known positions of cameras 5 and 19 for scale. The bases are 6.4 m apart. Try moving a mark, then restore it with a fresh comparison. The check works before the optional GPU step.

In a separate synthetic 48-view room test, all cameras registered with a mean error under 0.4 working pixels. The recovered distance from camera 16 to 35 was 1.086 m against a known 3.674 m. We rejected that reconstruction. After capturing wider overlapping views from different positions, the same check on the new route gave 1.732 m against 1.730 m. These are checks on two distinct camera paths.

Schema 150 adds private distance checks. Back up the complete Studio before upgrading. Restore the old backup in a separate directory to go back.

### Mark a floor and walk

After training, select **Mark a floor & walk**. Use the same model in a game or film project. For a private rehearsal, make and train the 24 practice photos in order. **Try the three practice marks** shows the known positions of the lamp bases and far corner when the recovered path agrees with the exercise. The lamps are 6.4 metres apart.

1. Pick **A** at a stationary detail where the wall or a post meets the floor. Tap that detail in both photos. Get closer with **1×** and pan. Use the arrows to nudge a mark or Shift and the arrows for five working pixels.
2. Check **B** along the floor and **C** away from that line. Use a different pair of photos for each detail if helpful. A–B points east in the layout. Its local axes are independent of the compass. A known A–B length sets the scale. Without it or a camera baseline, all displayed metres are estimates.
3. Try another photo. Check that the hollow ring still lands on the same feature. **Show marked views** brings the original pair back. Two points on a repeated pattern may align on the gold [epipolar line](https://docs.opencv.org/4.x/da/de9/tutorial_py_epipolar_geometry.html) yet refer to different things. The editor rejects a separation angle below two degrees or a miss over four working pixels. Verify the distance independently.
4. Choose a boundary. Include the camera path to start at the first camera with room to move. If the original path fits the editor’s height and tilt limits, Film gets up to eight editable marks. Choose **Use marks and furniture only** to leave out the route. The dashed perimeter is an inferred play boundary.
5. **Trace walls** adds solid segments where you tap the ground. Pick both ends of the base. You can switch photos between ends. Check the orange lines against a third view. Edges at a distance depend heavily on floor tilt. Check for low ceilings, uneven terrain, doors, glass and furniture in **Plan**.
6. Review and save. This starts a new layout revision. **Photo model** shows the reconstruction. **Geometry** shows the collision plan. **Blend both** helps find misalignment. Only the editable plan supplies obstacles. A credible wall in a photograph cannot stop the player by itself. Try **Film → Walk from here**. Checks cover the declared geometry, with no guarantee about the real world.

**Recheck floor** returns to the saved sightings. Saving again builds a fresh plan from the marks. Earlier manual edits stay in their original revisions. **Detach** keeps the layout and removes the photo alignment from this draft. Reopen an exact version for the connection. Geometry downloads omit the private calibration, source and photos. Even a plain plan can reveal a private building.

[Projection and movement checks](../test/survey.test.mjs) and [Studio exercises](../test/reconstruction.test.mjs) cover the [camera conventions](https://colmap.github.io/format.html), third view, rotated camera and Gaussian axes, stale saves, geometry download, restored alignment and switching layers.

#### Trace furniture in an interior

1. Find three fixed details on a flat floor. Use floor seams or the corners of a rug that stayed in place. If you have neither a known camera distance nor a measured A–B, select **Try a human-scale preview**. Set a typical camera height. Studio fits the median across all matched cameras to this estimate. It can bring a route into walking range. You still need a measured distance to join two models. Entering A–B replaces the estimate.
2. Choose **Trace furniture**. For a table, tap the two front corners where the legs meet the floor. Tap a third point along the back edge at floor level. Use either photo for each point. A point on the tabletop would put the base in the wrong place.
3. Pick a shape and height. Check the proposed gold box in both photos. Try a third angle, use **Undo point** to back up or nudge the latest mark with the arrow keys. **Add to plan** turns it violet. Use **Revisit a trace** to change a previous box or remove it. Cancel keeps the last accepted version. A trace makes one solid box, including the gap beneath a table.
4. Check the perimeter and start arrow. The perimeter expands around up to 32 traced objects. **Use marks and furniture only** omits the camera route. If a table covers the centre, Studio tests nearby spots for the walk start. It never moves a recovered camera to avoid a collision. Check any blocked route before saving.
5. Walk past the furniture in **Geometry** and **Photo model**. In Plan, every traced object can be moved or resized independently of the photographs. **Recheck floor** rebuilds from the original traces. Changing the ground or scale refits each base. Revisit the heights yourself. The portable plan includes the boxes and omits the marks, camera height estimate and source pictures.

Try [Step into a photo](#step-into-a-photo) to direct a move down to player height. The [interior study](reference-study.md#indoor-photo-study) shows why the framing matters.

### Layout and walk

Open **Build a place → Walk through The Tide Room** in a game or film. Drag to look. Use WASD, arrow keys or the touch pad to walk from the terrace past the shelves to the brass orrery. Try **Film → Mark 3**. Change **Furnished** to **Blockout** or **Lightweight** at the same frame. Compare the opening and the size of the instrument. Return to **Furnished** and switch the light. **Walk from here** hands you control if there's space to stand. This fictional set needs no address or account.

For a real location, open **Draw a layout & walk through** from a saved place. The origin is local to this plan. East is right, north is up and a heading of 90° looks east. A measured plan needs a note about its source. A place pin alone gives no dimensions or evidence of rooms.

1. In **Plan**, use **Trace a floor plan** with your own or cleared saved image. Enter a known distance, press **Mark two points to set scale** and tap both ends of that length on the image. The first stays anchored. Align the sheet with east, north and rotation. Recheck another dimension with **Measure** before drawing. The drawing keeps its dimensions if you change the image.
2. Tap **Room** and two opposite corners. An adjacent rectangle with an identical full edge shares that wall. For an irregular outline, place the corners with **Floor**, close it and add walls separately. Choose **Door** or **Window** and tap a wall. Edit widths and centres from end A. A window is solid. Click furniture to move it, change its finish, rotate it or type exact dimensions in metres. **Apply** commits the inspector fields to the draft.
3. Set **Start** on open ground. In **Walk**, pass through each doorway in both directions. The local checks sample the centre of each approach and test the starting point. The player needs a 56 cm gap and 1.8 m headroom. These are simulation dimensions. They do not establish building safety, survey accuracy or access to the entire site.
4. Add two to eight **Camera marks** in Walk. Choose **Film**, edit the timing to the next mark, order the marks and preview up to 20 seconds at 24 fps. Compare a private photo by adjusting the lens and eye height. The camera can travel above furniture. Check the separate standing route and watch the same frames at eye level. The path test uses solid bounds for furniture. A chair can block walking even under an open table.
5. **Save plan** stores one revision history per place plus one practice history per project. Reopen a previous version under **Plans & revisions** and save to add a revision. The latest 100 appear in the picker. Save from a second stale tab and the Studio asks you to reopen. **Download geometry** keeps a local JSON draft without site or image metadata. Anyone with it can see the floor plan. Keep it private. The image stays pinned separately in Library.

This editor works on one level. Its outdoor set, light, quality and photo overlay are temporary viewing choices. WebGL 2 powers the 3D view. Above 64 furnishings the preview simplifies furniture. The plan, marks and revisions still work without a GPU preview. Run `node --test test/room.test.mjs test/room-studio.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM` for the drawing, saved version, mobile browser, 3D walk, shot and geometry checks.

### Play the layout offline

Open **Layout & walk → Play offline or take to an engine** in a game or a film. Choose **Playable page**. Set a title for this copy or leave it blank. Choose **Walk** to change lighting, detail and surroundings before export. The page uses the saved geometry and camera marks. In a registered layout, turn on the model only if you can distribute that view and provide the credit for this copy. Switching the download format clears the model choice.

Select **Download playable page** or **Save & download playable page**. The result is a single HTML file. Keep it private until you review the floor plan, visible details and rights. The model can identify a place even when you leave out the address. The page contains no original photographs, host URLs, calibration pairs or private notes. What you type into the title and credit fields is visible to anyone with the file.

1. Open the file in a browser that allows local JavaScript. Choose **Play**. Use the speaker for the original score. A layout without a camera move opens at the walking start.
2. Seek along the timeline. **Walk here** starts at that camera if there's room to stand. Drag to look, use the round pad or WASD to walk and Q or E to turn. The arrow follows your heading on the plan. **To film** restores the same frame. No edits or scores are sent back to Studio.
3. **Hold still** pauses playback. Choose a different view and drag the divider. Press **Play** to compare motion against the held frame. Compare the model and the drawn walls. Try **Lightweight** at the same mark as **Furnished**. Small windows can start with lower detail. When 3D is unavailable, **Plan** uses the same movement boundaries in two dimensions.
4. Open the information button for credits, first draw time, layer sizes and frame intervals. Move or play to collect samples. **Save measurements** writes the most recent 240 movement intervals per view to local JSON. Sizes estimate geometry and base texture data, or the plan's pixels. Actual GPU allocation, display latency and sustained frame rate require hardware tests.

Run `node --test test/room-visit.test.mjs test/reconstruction.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM` to check offline playback, takeover, photo permission, data separation and the fallback with WebGL disabled.

If the view goes blank after a turn in Walk, try [Face the scene](#step-into-a-photo) or choose **Plan**.

#### Prepare playback on a slower device

If the **Photo model** film jumps ahead, pause it and open the information button. **Prepare playback** draws every frame once on this device. Check the displayed resolution and size first. Stay on this tab with the panel open until the button changes. Choose **Play preview** to continue. The clock, optional music and takeover point are the same as in live playback.

- Preparation can take longer than the film. **Cancel preparation**, closing the panel or leaving the tab during preparation discards the unfinished pass. Use **Clear preview** to release a finished one. Changing the drawing size or leaving the page also clears it.
- During playback the header reads **Film preview**. Pause, seek or choose **Walk here** to return to full detail at that camera. Movement still depends on the device's 3D performance.
- The tab holds up to 24 MiB of preview pixels in a small window or 48 MiB in a large one. A long film can look softer. The live renderer and the held still use extra memory. **Prepared film** has its own row in the measurements. The page saves no frames to disk and makes no network requests.

#### Keeping the photo view responsive

The [viewer](../src/splats/renderer.mjs) sends the sorted points to WebGL 2 in rows of up to 1,024. Each row uses the same [indexed triangles](https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext/drawElementsInstanced) in the original depth order. The memory estimate includes the index buffer and sorted texture. A 120,000-point pass needs 118 such rows. The last row draws only the active points.

In the [indoor study](reference-study.md#indoor-photo-study), we stepped through all 96 frames with and without batching. On Ubuntu under WSL at 1250 × 812, using Chromium's SwiftShader software renderer, median time from requesting a frame through reading its pixels changed from 1,086 ms to 124 ms. Preparing a 449 × 291 preview took about 4–5 seconds after the change and 125 seconds before it. The Windows GPU run took about 1.5 seconds to prepare. These workstation measurements include browser scheduling and readback. They do not predict frame rates on other devices.

We compared the rendered pixels within each environment. All 96 frames matched at both Windows widths and the Ubuntu desktop width. All 48 exterior frames matched on the Windows desktop too. Check the [depth and colour tests](../test/splat-camera.test.mjs) and [offline walk](../test/room-visit.test.mjs) with `GAMEBRAIN_TEST_CHROMIUM` set.

### Compare the set and collision in Unreal or a film tool

Open **Layout & walk → Play offline or take to an engine → Unreal & film · OpenUSD** in a private game or film project. Set the light and level of detail in **Walk** first. Choose **Download USD stage**. Work from an extracted copy. The binary engine kit and playable Godot project are in the same folder.

1. Open `Unreal/Stage/Walkthrough.usda` in a USD viewer. For the Unreal rehearsal, open `Unreal/SetStudy.uproject` with Unreal 5.9 in an empty level. It requests USD Importer in this project. Choose **Window → Virtual Production → USD Stage**, then **File → Open** in the panel and select the visual stage. Jump to the USD Stage Actor's Level Sequence. [Epic's USD Stage quick start](https://dev.epicgames.com/documentation/en-us/unreal-engine/usd-stage-editor-quick-start-in-unreal-engine)
2. The Tide Room starts outside. At frame 170 the brass model is inside the second room. Check its silhouette against the window. Open `Collision.usda` in a separate level or viewer at that same frame. Its visible shapes use static triangle collision. Inspect the doorway and glass, then verify the player's contact in the actual engine. Neither layer automatically builds a playable Unreal map.
3. Both layers read the same `Shot.usda` with a 36 mm horizontal aperture, animated lens and poses at 24 fps from frame 0. Without a route there is a single start camera. Keep the relative image files next to the stage. A key and fill accompany the shot, with practical lights on detailed sets. The editor supplies the environment beyond the set. Check materials, exposure and import scale before dressing or publishing.
4. The stage stores centimetres with X north, Y west and Z up. Compare the first camera in `README.md` and a known width in the destination. The GLBs retain their own axes. A separately selected photo model uses the registration in `layout.json`. No script runs in the editor and no host paths, notes, source photographs or addresses enter the stage. Review any credits you enter.

The USDA writer caps both layers at 320,000 vertices combined. Use Lightweight, Blockout or the binary engine kit for a larger set. **Unreal acceptance remains open.** The project selects the target editor. No editor installation, import or performance result is inferred. Epic describes [USD support as beta](https://dev.epicgames.com/documentation/unreal-engine/universal-scene-description-in-unreal-engine).

Run `node --test --test-concurrency=1 test/room-stage.test.mjs test/room-studio.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM` and `GAMEBRAIN_TEST_BLENDER` set. Blender 5.3.1 includes the OpenUSD validators. The relocated Tide Room test checks 148 visual meshes, 67 collision meshes, relative textures, owners and all 288 positions, directions and lens samples. It renders an interior frame to catch missing or excessive illumination.

### Connect two spaces

In [Layout and walk](#layout-and-walk), open The Tide Room and choose **Connect two spaces → Match doorways**. Leave the front door selected. For B, try **Lantern court**. The practice court faces east. Rotate it into place by choosing which side of each door you want to keep. For a longer view from outside, try 7.4 m for B and 3.2 m for A. Look at the preview, then choose **Try this crossing → Play**. Use **Walk from here** before the door and continue forward. Use Undo to restore the original layout, reopen the match and try the reverse direction.

For a real location, save two level layouts with the same entrance in this project. Put a door at the measured opening in both. Choose the second version under **B · Add a space**. B turns and moves without stretching or reflecting the drawing. Widths and heights must agree within 5 cm. The smaller clearances win. Check the floor level, wall thickness and landmarks yourself. The match assumes level floors and a straight approach. It cannot establish that these are the same building.

- **Check the map.** Keep the side with the street in one layout and the side with the rooms in the other. A supplies the shared wall where they overlap. Review any removed objects, trimmed shapes or lost openings. Move furniture off the cut and avoid cutting windows or doors in half.
- **Check both paths.** The six-second shot has 144 frames. The camera and a standing player must be able to make the crossing. If the route is blocked, shorten it or move the offending object on its original plan. Inspect other doors and windows separately.
- **Keep the originals.** Save both plans first if you want their current camera marks in history. Trying the crossing changes the draft in A, including its starting position and marks. Undo restores the previous plan. Save creates a new revision. By default, the second version supplies geometry alone. Its images and notes stay with that version. A keeps its own references. Treat the combined drawing as an estimate.

The same route can be a [playable page](#layout-and-walk), a Godot scene or a shot in the OpenUSD kit. A floor plan can identify the setting even when its photographs and name are removed. Review permission before sharing.

### Line up two photo models

Suppose you have permission to capture the outside and inside of a building. Take overlapping views of the entrance from both routes. Include its floor, frame and real measurements. The threshold has to be level. For a doorway between rooms, aim back into the approach as well as forward into the destination. These extra angles matter when the player turns around.

1. [Train each model](#reconstruct-from-photos) independently in the same project. Mark its floor and provide a known distance between two ground marks or between the first and last camera. Check another measurement on each side. Draw and save the matching doors. Both original models must be pinned.
2. Open the saved destination as A. [Match doorways](#connect-two-spaces), choose the other saved version marked **Photo** as B, and inspect the map. Select **Line up both photo models**. This option needs two individual fitted models. You can join geometry without it.
3. Choose **Try this crossing**. Play the pass, switch between Photo model, Blend both and Geometry. Look for double edges at each jamb, floor gaps and changes in brightness. Try looking back from each side. The drawings control movement. The photos do not make solid walls.
4. Save when satisfied. Both exact survey versions remain the basis of the picture even after later geometry edits. If the door moves, start a fresh match from the corrected original versions. **Keep only A’s model** removes the second view from the draft. **Detach** removes both. Undo restores the previous draft.
5. The export starts with geometry only. For photographs, check **Include the two aligned photo models**, credit both sources and confirm permission for both. The page uses the same displayed points as Studio. Engine kits contain one new Y-up `native/view.ply` in layout coordinates and both credits. The single-model path still supplies its original PLY.

Each Gaussian belongs to one side based on its centre. The Studio rotates the footprints and directional colours, keeping up to 120,000 visible points in one depth-sorted view. A seam can remain. A large footprint or reflection can reveal material on the other side. Cropping is not redaction. Keep the output private until you review it.

Schema 147 preserves earlier layouts and prevents older Studio versions from silently dropping a second reference. Make a full Studio backup before upgrading. Restore the matching backup to another folder for a rollback. A downloaded geometry file cannot recover the photo models.

### Check both directions

A beautiful approach can leave a blank wall behind the player. In a location with one or two fitted photo models and at least two camera marks, choose **Film → Check both directions**. If asked, save your edits to check that version. This uses the private models and their solved cameras. It does not run another training job.

1. Compare **Film** with **Look back**. The first uses your shot. The second turns 180° at the same floor position with a level 72° lens at 1.63 m. Both use a 16∶9 frame. Switching views leaves the shot and any movie unchanged.
2. A taller bar means more of the 108 sampled areas have at least two candidate angles. The figure above it is the average across the whole move. Below it are the counts for the current frame. Drag the film slider or choose a suggested frame. Check the named region with **Mark gaps in the view** on and off. A cross means no sample, a ring means no close angle and a dash means only one direction.
3. Choose **Walk from here** to try the current view. In Walk, **Turn around** keeps your feet in place. In a newly exported walkthrough use **Turn** on the compass. The layout only checks standing room against the drawing.
4. **Save shot list** makes a private text file with local positions and lens settings. **Draft a crew question** prepares a brief for Mapping, Camera, Level Design and Playability with counts, broad regions and frame numbers. It excludes names, positions, camera poses and images. Review the draft before sending. Its link reopens the exact version. If you have since changed the plan, that earlier layout opens as an undoable draft.
5. Review the real picture first. Blank sky, glass, reflections, duplicate edges, bad camera matches and missing fine detail can fool the check. Only where permitted and safe, photograph the same detail from several positions, with overlap. Check a second measured distance. Keep the earlier set and compare both versions at the same frames.

The check samples a near, visible point in each of 12 × 9 cells, using a finer depth grid. Each point needs evidence from its own model. A possible source camera has to see the point in frame, near the front surface of its approximate depth map (3% tolerance) and within 25° of the viewing ray. A second direction needs at least 3° of separation. This estimates photographic overlap. It cannot prove which photos contributed to a point or certify accuracy, appearance or access.

In a synthetic rehearsal we trained two adjoining rooms, 48 views each, and compared the same 144-frame move. The original approach averaged 105 of 108 areas with two angles and zero on the return. Redistributing those 96 views gave 101.9 on the approach and 100.5 on the return. The entrance became visible behind the player. The thin rings ahead lost definition. Keep a detail shot for the film when the wider capture works better for walking.

Schema 149 adds a private result for each checked layout revision. Make a full Studio backup before upgrading. For rollback, restore the matching earlier backup in a separate folder.

### Film a walk and review one frame

Try this in **The Tide Room** or a [doorway match](#connect-two-spaces) in a game or film project. In the private tour use `npm run tour -- --media`. A regular host needs local Chromium, WebGL, FFmpeg and ffprobe with H.264 and AAC support.

1. In **Walk**, add camera marks at both ends of a move. In **Film**, try the move, pause at the threshold and choose **Walk from here**. A clear camera can pass above a table where the player would collide. Each shot can span 20 seconds.
2. Choose **Film → Make a movie**. The default picture uses the editable set. For a trained view, choose the photo option and supply the credits and permission for each model. Check reflections, signs and faces. The model supplies the light in this version. Tracing images, comparison overlays and player height overrides stay out of the movie.
3. Listen for the threshold. Choose **Score with footsteps**, **Score and room tone** or **Silent**. Steps follow horizontal travel and use the material drawn on the floor. Check cadence against the picture. Use the score alone for a floating move. Confirm the private Library copy and render. The Studio checks the 1280 × 720 MP4 at 24 fps and keeps it with this layout revision. Repeating the same settings retrieves the same film.
4. In **Saved movies** pause and use **−1** and **+1** to choose a frame. Open that frame in Film. If you have edited the set since, Studio brings back the original marks as a draft. Use Undo to return or save a new version. **Walk from here** leaves the movie intact.
5. Pick a question about the handoff, framing, light or sound. **Draft a crew question** prepares the measurements, timing and topic for four specialists. Check the text and choose whether to send it. The draft omits the location, media, credits and private notes. Its link reopens the same film and frame. Frame 1 in the player corresponds to frame 0 in the [USD pass](#compare-the-set-and-collision-in-unreal-or-a-film-tool).

Use **Download MP4** and **Save credits** together. A movie is a flat recording. Use the [playable page](#play-the-layout-offline) for a copy that accepts input. Both can identify a real location. Review all rights before sharing.

Schema 148 adds private movies and review references without rewriting layouts. Back up the complete Studio before upgrading. Roll back with a matching pre-upgrade backup in a separate directory.

### Save a block take, ask the crew and render a movie

In **Layout & walk → Block workshop**, edit the set and frame the first view in Orbit. Run **Test speed** if you want the crew to compare costs. Choose **Studio**, decide whether to include the original score, then **Save to project**. The saved take keeps the starting angle and zoom. A different screen shape can show more of the sides. The movie uses 16:9.

- Reopen a take from **Layout & walk → Block workshop → Saved block versions**. The list shows the last 60 saves for this location, newest first. Each take stays with its layout revision. Changing blocks or light clears the measurements. A different starting view, score or timing run also needs a save before review. Saving the same version twice reopens it.
- **Prepare a crew question** opens a draft in Canvas. It asks the voxel, terrain, performance and camera specialists to propose checks. Inspect the question before sending. It contains counts, scale, light, score choice and timing summaries where available. The geometry, pictures and individual intervals stay private. The saved link takes you back to that take.
- On a host with local film rendering enabled (Chromium, FFmpeg and FFprobe), confirm **Keep a private MP4 in the Library** and choose **Render MP4**. Leave the page open. The host renders a 10-second orbit at 1280 × 720, 24 fps and checks the encoded result before pinning it. Stop or reconnect, then reopen the take to see if it finished. Retry reuses the saved movie. Download the checked file from the same take.
- The offline HTML, PNG, VOX and WebM options work separately. To review a timing result away from Studio, export **Frame data** and **6 stills** before leaving the test. Studio saves the intervals, without the preview images or temporary test edits.

### Shape a set in blocks

In a game or film, choose **Build a place → Layout & walk → Block workshop**. Start with The Tide Room or a layout of your own. Opening the workshop saves the current plan if necessary. It generates a separate open-roof cutaway with voxel furniture, gridded windows and an invented garden. It reads shapes and materials only. The geometry can still identify a private place. It requires WebGL 2.

1. Orbit the island by dragging. Zoom in. Choose **Cut**, a width of 15 and a wall. For a doorway, keep the ground protected, tap low and then higher up. **Walk** uses WASD and drag, or the on-screen arrows. It tests the edited blocks with a scaled avatar. Treat real clearance and accessibility as separate checks in Layout and the target engine.
2. Choose **Add** or **Paint**, pick a material and tap a block. Try **Undo** and **Redo**. Select the light. Choose **Save → Save editable workshop** to keep an offline HTML copy with the current blocks. The original plan stays intact. The copy leaves out Studio links, notes, photographs, prompts, history and test results. Closing a tab discards unsaved changes.
3. **Save** also offers a PNG and a [VOX 150 model](https://github.com/ephtracy/voxel-model/blob/master/MagicaVoxel-file-format-vox.txt). The model uses X east, Y north and Z up. Use the displayed cell size to scale it. The island, plants and edited blocks travel together. The water and clouds are scenery.
4. Choose **Film** for a ten-second orbit. In a browser that offers recording, choose **Score** to add an original cue to the file, then **Record orbit**. Keep the tab visible and the window size fixed. Inspect the WebM for dropped frames before use. This records the actual browser view and can vary with device performance.
5. **Test speed** compares a complete mesh rebuild after each edit with rebuilding the changed 16 × 16 × 16 chunks and their affected neighbors. Both methods use copies of your current work. Compare 30 idle frames, 36 frames with moving cuts and 30 frames around a mass cut. Run again with the other method first. Check the six previews, changed block count, peak and P95. A single hitch can hide above the 95th percentile. Timing includes browser scheduling. No GPU or engine performance is inferred.
6. **Frame data** saves both runs as JSON. In [the offline shot checker](#check-a-shot-offline), choose the same file for both inputs and pick matching exercises. **6 stills** saves a comparison image. **Crew brief** prepares a text question for the voxel, terrain and performance specialists. Check the request before sharing.

Run `node --test --test-concurrency=1 test/block-workshop.test.mjs test/block-takes.test.mjs test/room-studio.test.mjs test/room-rehearsal.test.mjs test/splat-film.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM` and `GAMEBRAIN_TEST_FFMPEG=1`. The tests include seam shading, voxel occupancy, loading a model through Three.js, replayed collisions, offline editing, performance comparisons and the shared audio source.

### Check a shot offline

Open `Unreal/Check.html` from the extracted kit. It works in a current browser without signing in. Keep the page private. It contains the plan and camera path. Choose `Engine/Build/Build.version` before gathering readings if you want a build label. The editor's About screen is a separate check. Use **Check the extracted scene files** to compare the three USDA files and the optional set of texture maps with the original bytes.

1. **Camera** shows local north and the camera view. Studio starts at frame 1 and USD starts at 0. **Try a mismatch** offsets one axis by 10 cm. Leave practice to restore your inputs. Enter a real world transform and a focal length from the same frame in the editor. Changing frames clears this reading.
2. **Graph edit** compares four plain text copies from a duplicate Blueprint. If your build offers a [Blueprint graph text read](https://dev.epicgames.com/documentation/unreal-engine/API/Plugins/BlueprintToolsets/UBlueprintDslToolset), change one standalone number, reopen the duplicate and restore the original. The comparison checks only the text. Compile, test the behavior, then test again after restoring.
3. **Frame times** accepts a UTF-8 CSV or TSV with one `FrameTime` column in milliseconds, or the offline walkthrough's **Save measurements** JSON. [Epic's CSV Profiler guide](https://dev.epicgames.com/documentation/unreal-engine/csv-profiler?application_version=4.27) documents the command in earlier builds. Confirm availability in your target. Choose a budget, for example 24 fps for the film. Replay the same route at the same resolution. Compare equal sample counts of the same kind. A browser interval includes scheduling and pacing. Inspect the worst sample in its source capture.
4. **Report** saves results and fingerprints without raw readings, graph text, device metadata or event names. **Save crew question** prepares a separate plain text request for the Unreal, camera and performance specialists. Review it before asking the team. Neither action sends anything.

Run `node --test test/room-rehearsal.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM` to check the offline page, mismatches, practice separation and report contents.

### Take a layout to an engine

From **Layout & walk**, choose **Walk** to set the light and level of detail, then **Play offline or take to an engine → Download engine kit**. If you have applied changes, **Save & download engine kit** saves a new plan revision first. A later save from another window will stop an export of the older plan. Unzip into a new folder. No account, publishing step or extra copy in Library is required.

1. **Play in Godot 4.** Import `project.godot`, wait for the GLBs and press Play. The Tide Room is a good first test. Walk through both doorways and stop at the instrument. The windows block movement. Drag to look, move with WASD or the arrows, press F to watch and Space to step in where there's room. Press R to restart. Look for instructions and warnings in `README.md`.
2. **Edit the geometry.** Import `layout.glb` as a scene. The named walls, openings, furnishings, floors and ceilings have separate pivots. Move their matching shapes from `collision.glb` as well. View the collision layer separately. Test a corner, a pane and the narrowest opening on the actual target. A single level, a flat practice surface and simplified solid furniture let you test movement early.
3. **Direct the camera.** The GLB contains a camera at the start, or a moving camera when there are two or more marks. It uses the opening lens. `layout.json` supplies every horizontal field of view at 24 fps and full camera poses, the light, surface counts, checks and the stripped plan. Load that file under **Plans & revisions → Open geometry file** to reuse the geometry. Edits in another editor stay in that editor.
4. **Open in Blender.** With `GAMEBRAIN_BLENDER` set to the native executable, enable **Add an editable Blender scene** before exporting. Open `native/layout.blend`. The lenses are keyed, maps are packed and collision is hidden. The first frame in the scene is number 1. Lights are an editable starting point. The coastal backdrop stays in Studio.
5. **Optional aligned scan.** The default kit leaves out the trained model. For a layout with photo alignment, select **Include the aligned photo model**, type credits and terms for this copy, and check export permission. For one capture, the kit adds the exact pinned PLY and credits in `native` and a transform in `layout.json`. The optional scene requires Blender 5.3 with Gaussian splat support. Switch **Photo model** and **Geometry** in the Outliner using their viewport and render visibility. Godot displays the editable geometry. Splats need a suitable renderer.
6. **Test Unreal separately.** Check editor version and enable the experimental Gaussian Splats plugin on a test project. Both the original Brush PLY and a [paired model](#line-up-two-photo-models) use Y up. Select X right, Y up, Z back with import scale 100. Use `scan.unreal` for the actor transform and check scale against a second distance. Follow [Epic's import reference](https://dev.epicgames.com/documentation/unreal-engine/gaussian-splats-technical-reference-in-unreal-engine). Native Unreal alignment, collision and frame rate need an editor run.

A kit can expose a private floor plan even with the scan off. A scan can also expose people, text or nearby property. Check permissions and review the export locally before sharing. Project names, local IDs, source notes, original photos, reference sheets and geographic coordinates stay in Studio. Deliberately entered credits travel with the optional model. Photo alignment and inferred walls still need independent measurements.

Run `node --test test/room-kit.test.mjs test/room-studio.test.mjs test/reconstruction.test.mjs`. Set `GAMEBRAIN_TEST_BLENDER`, `GAMEBRAIN_TEST_GODOT` and `GAMEBRAIN_TEST_CHROMIUM` to exercise the optional native and browser tests.

### Build a linked Blender set

In a private game or film, choose **Layout & walk → Play offline or take to an engine → Linked set · Blender**. Try **The Tide Room** first. Choose **Furnished** in Walk if you want to see the packed wood and normal maps.

1. **Plan the handoff.** Draft a crew question on the saved layout. Level Design checks clearance, Blender Build coordinates the linked files, Materials isolates one change and Camera proposes a second lighting check. Only counts and timing enter the question. Review it on Canvas. Opening a draft starts no job. If you return to an earlier plan from the draft, use Undo to return to the current version or save the earlier layout as a new revision.
2. **Download and unpack.** For a [private tour](agent-quickstart.md#run-the-tour-yourself), start with `npm run tour -- --blender` and choose **Walk The Tide Room**. On a regular Studio host configure `GAMEBRAIN_BLENDER`. Choose **Download linked set**, extract to a fresh folder and keep an untouched copy. In `native` open `Inspect.html` in a browser. It works offline. The map uses metres in Blender axes. X is east, Y is north and Z is up. Every measurement describes the original export.
3. **Find one part.** Choose **Props → bench-1 → Closest frame**. On the original furnished Tide Room camera, frame 113 looks past the bench. **Find in shot** picks frame 38, where the camera sees it through a side window. Tap a surface or use the department and part controls to inspect the owning file, pivot, bounds, collision, material slots and texture cost. The timeline compares the sampled area of the selected part across the move.
4. **Edit a copy.** Open `Props.blend`, move that bench 0.15 m along X and use the Outliner eye to check its wire shape. Duplicate the oak material before testing a new finish on one bench. Save the department. Reopen `Stage.blend`. Check the position and the shared shot. Compare a second bench and change only the angle of the sun for a second render at the same exposure. Restore the original Props file to undo the test.
5. **Keep the origin.** Stage links [collections](https://docs.blender.org/manual/en/4.5/files/linked_libraries/link_append.html) from the sibling `Ground.blend`, `Architecture.blend` and `Props.blend` files. Each artist gets the reference sun and camera. Stage owns the final sun and lens track. Keep file and collection names intact. Recheck boundaries between departments after moving a floor or wall. A Blender edit stays in that copy until you [compare its placement](#bring-a-prop-back-from-blender), keep it in Studio and export again.

The camera check samples the first opaque part along 96 × 54 rays per frame, ignoring glass, the practice plane, captured appearance, lights and reflections. It can miss thin details. Above 320,000 triangles the guide retains the plan and closest-frame check. Try Lightweight to reduce the cost. Use Blender to judge the actual picture. `native/parts.json` records the source GLB digests, parts, slots and packed map sizes. These counts exclude collision and the practice plane. A setup with no move has one camera sample.

A scan requires separate permission and credits. The original photos stay in Studio. The optional aligned view and its credits travel in Stage and the separate model and credit files. For a geometry check, hide **Photo model** and show **Geometry** in Stage. Every department can still reveal a location through its shape or camera path.

The linked files are a separate choice from **Add an editable Blender scene** in the engine kit. To go back, use the original files or export the saved plan again. Run `node --test test/room-inspect.test.mjs test/room-kit.test.mjs test/room-studio.test.mjs test/reconstruction.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM`, `GAMEBRAIN_TEST_BLENDER` and `GAMEBRAIN_TEST_GODOT` for the browser, relocation, scan and engine checks.

### Direct a move in the shot

Use a film frame to choose what changes in a game or a movie. Try this in [the private tour](agent-quickstart.md#run-the-tour-yourself) with **Walk The Tide Room**. The first visit opens Film on frame 38. In an existing project choose **Layout & walk → Film**. Use Geometry with the original camera, without a reference photo, Look back or standing height.

1. **Pick a prop.** Tap the bench through the left window. Touching the shot pauses playback. Glass lets you pick a furnishing behind it. Opaque walls block the tap. With a keyboard, open **Try a prop move** and choose **Bench 1**. If there is no film frame, add two camera marks first.
2. **Give a direction.** Try `turn left 15 degrees`. Choose **Try a move and turn** for `15 cm east, 10 cm north, 15° left`. East and north follow the plan and left turns go counterclockwise from above. Use cm or m for distance and degrees for a turn of up to 180°. Give at most one instruction on each axis and one turn. Unsupported wording stops the preview.
3. **Compare frame 38.** If this is a draft, **Save plan & compare** saves the starting layout. Check the proposed move in Split, Before, After and Plan. **See the change up close** shows matching crops. They follow visible differences, including shadows. A small change can escape detection. Try frame 113, where the original shot looks past the bench. Return to 38 and [mark the full frame](#mark-a-frame-for-the-team).
4. **Direct the crew.** Prepare the question for Level Design, Blender Build, Camera and Playability. Ask which approach to the bench they would test. The check on the standing route covers the film path. Walk up to the bench from another direction too. Keep or dismiss the proposal. Keeping updates the whole set, including every frame and the walk. Earlier exports and rendered movies keep their versions.

This exercise works locally without a model or Blender. The direction field recognizes a few precise instructions. Editing the field sends nothing. Compare uses the part, numeric offsets, turn, saved revision and view settings. The same placement submitted from [Blender](#bring-a-prop-back-from-blender) at the same version, angle, lighting and quality opens the same comparison. Restore the previous layout while the accepted version is current. No new database format is required.

### Bring a prop back from Blender

Can a player still pass the bench if you turn it toward the window? Start with a fresh [linked Blender set](#build-a-linked-blender-set) from your current saved layout. Use an untouched copy for this exercise.

1. Open `native/Props.blend`. In Object Mode select only **bench-1**. In The Tide Room, try `G X 0.15`, Enter, then `G Y 0.1`, Enter, then `R Z 15`, Enter. Keep the name, origin, height and scale. Leave the transforms unapplied. Check the wire shape in the Blender copy.
2. Choose **File → Export → glTF 2.0**. Use GLB, Selected Objects, [Custom Properties](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html) and +Y Up. Turn off animations. Keep the file private. It may contain the artist’s materials and metadata.
3. In the same Studio layout open **Play offline or take to an engine → Linked set · Blender → Bring back a prop**. Choose the GLB. Enter **38** for the frame in The Tide Room or leave it blank to try a nearby angle. Choose **Compare placement**. The original stays saved.
4. At frame 38, watch the bench through the **left window**. Try Before, After and Plan. The bench moves about 18 cm and turns 15°. Mark its edge or draft a question for Level Design, Blender Build, Camera and Playability. The placement draft gives the change amount and checks. It omits absolute positions, private names, notes and pictures.
5. Review the route and the way back. New collisions on the camera or standing route, new overlaps or clearance warnings can block **Keep**. A clear check covers the local geometry and sampled route. Walk both approaches in the target game too. Dismiss, or confirm and keep as a new revision. Export that revision to update the game or Stage. You can restore the original as another revision while the accepted one is current.

**What comes back?** The file picker reads just the [GLB](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) headers and JSON on your device, up to 64 MiB per file and 1 MiB of JSON. Compare sends a part alias, version tag, planar position, turn and view settings to your private Studio. The saved furnishing supplies all geometry and materials. Edits in mesh mode, applied transforms, animation, surface changes and independent collision shapes cannot transfer this way. Only return your own trusted exports. The tag links a prop to a revision and cannot authenticate an artist. A previous kit, a different project, or even an exact restoration of the old layout needs a fresh export.

Schema 151 lets Studio reopen both width and placement comparisons. Back up the whole Studio before upgrading. To downgrade, restore the earlier backup into a separate folder with the earlier Studio. Run `node --test test/room-placement.test.mjs test/room-kit.test.mjs test/room-studio.test.mjs` with the three editor and browser test paths above.

### Mark a frame for the team

In a [width comparison](#compare-one-width-change) or a [placement comparison](#direct-a-move-in-the-shot) choose **Film frame**, **Walk start**, **Saved angle** or **Plan**. In The Tide Room, try the entry and change the divider. Choose **Mark this view**. Tap to circle a detail or draw around an edge. Keyboard users can move on the picture with arrows, use Shift for bigger steps, and press Space to circle a point. The camera, split and decision controls wait until you save or cancel. **Undo stroke** removes just the last stroke.

1. Pick Framing, Player clearance, Light and readability, Detail and frame time, or Scale and placement. Add an optional private note. **Save marked view** records the view and strokes on this comparison. A retry of an identical drawing and note finds the existing mark. On a connection error, keep the page open to retry.
2. **Saved drawings** returns to the exact angle or plan, highlight, divider and source revision. **Hide** removes the overlay. Changing views also hides it. The PNG download carries the picture, drawing, topic and view. Leave it private if the drawing or location is sensitive. It omits the note. If WebGL fails, the plan remains available. A camera drawing stays attached to its camera.
3. **Prepare crew question** beside the drawing opens the matching draft. Check the lead and specialist seats before asking. They get an approximate screen region, topic, view, widths and checks, with frame 169 in Studio labelled 168 in the USD stage. They receive no picture, strokes, private note, addresses or coordinates from the plan. The link on Canvas reopens that drawing even after a later width decision. Use **Review both widths** for a general draft.

Schema 144 adds private marks to existing comparisons, with no change to the geometry or decisions. Each comparison supports 48 marked views. Each drawing has room for 24 strokes, 1,024 points in total and a 400-character note. [Store checks](../test/room-change.test.mjs) and [browser and relocated recovery checks](../test/room-studio.test.mjs).

### Compare one width change

Open [The Tide Room](#layout-and-walk) in a game or film. In **Plan**, select the centre of the outside door. The inspector shows **Door · o1**. Try **20% wider** below the regular dimensions. You can also enter **10 cm narrower** or **1.8 m**. This is a small local width calculator. Apply any other inspector edits before making a comparison.

- **Save plan & compare** saves the applied source and opens a private proposal. **Compare widths** works from an already saved source. Neither changes its width. Choose a view facing the object, the walk start or your current walking angle. The request text stays on the device. The host stores the width, selected ID and viewing choices against the saved revision.
- Slide between the two views. Choose **Plan** to see the opening from above. Try **Highlight** or scrub a film frame. The sample door changes from 2 m to 2.4 m. The original, changed and restored versions retain the same camera marks. The checks apply to the local simulation. Verify the imported result separately in each engine.
- **Prepare a crew question** opens Live Canvas. Choose to draft a note or, with a configured planning workspace, ask Level Design, Unreal, Blender Camera and Performance QA. The suggested text gives them the object category, widths, view settings and checks. It leaves out the address, photos, floor plan, source note and item ID. Read your draft and the workspace settings before sending. Each reply is advice. You can test a suggested width in the inspector.
- A new route problem or contact with a previously clear adjacent solid can block the proposal. Review the results and choose **Keep** to create a revision or **Dismiss proposal** to leave the current plan in place. **Restore** adds the original as another revision while the changed revision is still current. Dismissing or restoring preserves the comparison. The latest 60 appear under **Compare one change**.

The saved numbers, source and decision survive restart. Each view is rendered locally when opened. An author who changes a measured reference has made a design decision. Check that dimension against independent evidence before treating it as measured. Run `node --test test/room-change.test.mjs test/room-studio.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM` for the local command, sibling comparison, crew selection, held mission link and revision checks.

### Splat camera

New passes size the Gaussian ellipses according to the work in each frame. This helps broad walls and skies hold together in detailed captures. Brush past a window, a railing or another fine edge to look for holes and check motion. A saved version keeps the rendering method it was approved with, including in the movie. Edit a copy to try the new detail, then review it again. The camera JSON identifies the renderer version.

Open **Content Studio → Splat camera** from a game or a movie. **The Orrery** is a self-contained practice capture. Press **Preview silent pass**. Notice how the nearest planets move across the star. Turn off **Draft** to inspect the same points at 960 × 540. WebGL 2 is required to inspect the picture. If only the map works, save the pass and open it on another Studio device.

1. Use the numbered stops to frame a 2–20 second walk. Each leg lasts 1–10 seconds. Tap the map to move a stop. Drag in the picture or focus it and press an arrow key to aim. Set eye height, field of view, travel time and the surface underfoot. Add a stop inside a turn to change the path.
2. Open **Orientation & scale**. Pick the capture’s up axis. Measure a familiar object or known spacing before trusting metre values. In The Orrery each step is 20 cm high. A new orientation or scale keeps your camera in metres. Choose **Fit a new path** to replace the stops or **Undo** to return. Use the opacity control to test whether faint, floating details are distracting.
3. Under **Camera movement & light**, try zero handheld movement for a steady camera and 40% for a walk. The camera eases back to the exact chosen view at every stop. The path uses the shortest turn through north. Foot cues follow horizontal distance and step length. Watch for tight turns and impossible speeds.
4. **Save silent pass**. Pause and write a note on frame 127. Scrub to compare another frame. The first typed character fixes the note’s frame. Choose **Add note & hold** to flag a problem or review privacy and framing before **Approve picture**. **Edit a copy** keeps earlier decisions on the earlier version. The page shows the latest 80 notes for the chosen version.
5. **Ask the camera team** opens a private Canvas draft. The four specialists get counts, speed and timing. They can suggest checks without seeing the image. **Download camera path** includes every pose at 24 fps, scale, origin, foot cues and source credits. Coordinates, credits and terms can identify a place. Keep these files private.

**Change capture → Add my own capture** retains the exact bytes as a Library model and pins the version here. Add a source credit, terms and private-use confirmation. Remove private metadata first. Pick a file from a trusted source. The Library keeps all the bytes, including embedded comments. Opening an existing pin also works. Removing or changing the source blocks further export and approval. Inspect any people and places in the image yourself.

Supported inputs are the [32-byte .splat layout](https://github.com/playcanvas/splat-transform/blob/main/src/lib/readers/read-splat.ts) and a binary little-endian [Gaussian PLY](https://developer.playcanvas.com/user-manual/gaussian-splatting/formats/ply/) with a single vertex element and float center, log scales, quaternion, constant color and opacity. Regular meshes, compressed PLY, ASCII files and temporal scenes need a different workflow. Limit 64 MiB and 1.5 million points per capture. The preview uses a deterministic sample of up to 120,000, with a further visible count after opacity filtering.

The local WebGL renderer projects oriented Gaussian footprints into screen space, limits footprint size and composites by approximate depth, following the [Gaussian splatting paper](https://arxiv.org/abs/2308.04079). For a PLY with complete float `f_rest_` sets (9, 24 or 45 channels), degree-one through degree-three [spherical harmonics](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting) change color with camera direction. Compare two angles on glass. It records appearance under the original light. Missing or unusable channels fall back to the constant preview. The layer, camera and exported movie keep the same source axes. Large footprints, fine detail and occlusion can differ from the original. A saved camera pass keeps its renderer. To use directional color on an older pass, edit a copy and review it again. [Color checks](../test/radiance.test.mjs) cover field order, rotated scenes, points filtered by opacity and offline movie delivery. A capture supplies no walkable collision. The workflow draws on [camera walkthrough practice](https://radiancefields.com/how-to-make-a-gaussian-splat-walkthrough-video) and [the reference workflow](https://github.com/michaelrubloff/splat-walkthrough). No outside scan, account, renderer service or plugin is needed. [Tests](../test/splat-camera.test.mjs) exercise the two formats, depth, shape, gestures, review, and pinning.

#### Make a splat from one photograph

Open **Make from a photo** in **Splat camera**. Choose a file or a pinned image. Start with a still frame with a clear foreground, middle and distance. Supply the author and terms for each input. Remove private metadata before uploading. Studio retains original bytes, which can include camera coordinates. The optional host process runs offline.

* Give it one JPEG, PNG or WebP, at least 32 pixels per side, up to 4:1, 24 megapixels and 16 MiB. For an artist depth pass, choose a grayscale image of the same oriented dimensions under **Adjust depth & lens**. Near is white. Invert a dark-near map. The worker also accepts 16-bit grayscale PNGs.
* Check the start of the eight-second pass against the photo. **Compare photo & depth** shows the effective near-white map. Watch edges during the short move. If a subject tears away from the wall, reduce depth or capture the hidden region. Save the silent pass for review, sound and a movie. **Download PLY** saves the visible surface as ordinary Gaussian data.
* One image provides one layer with estimated scale. The worker generates up to 115,200 oriented Gaussians with fixed colors. A map changes relative distances. Neither route measures a building, sees through walls or supplies collision. Use a measured plan and separate interior views to make a walkable room.
* To install once on the Studio host, use `npm run setup:splats` and restart the host. Requires Python 3.12–3.14 with venv, pip and compatible binary wheels. The setup prefers Python 3.12. It installs pinned direct dependencies into its own environment and verifies a 99 MB [ONNX model](https://huggingface.co/onnx-community/depth-anything-v2-small/blob/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model.onnx). The estimator is [Depth Anything V2 Small](https://github.com/DepthAnything/Depth-Anything-V2#license), licensed under Apache 2.0. Weights and wheels stay outside the repository and Studio backup. Reinstall on a new host.
* Use an absolute `GAMEBRAIN_PHOTO_TOOLS` to select an unused directory. Defaults are `%LOCALAPPDATA%\GameBrain\tools\photo-depth` on Windows and `$XDG_DATA_HOME/gamebrain/tools/photo-depth` or `~/.local/share/gamebrain/tools/photo-depth` on Linux. To exercise the installed worker, set `GAMEBRAIN_TEST_PHOTO=1` when running `node --test test/photo-splats.test.mjs`. The browser path also needs `GAMEBRAIN_TEST_CHROMIUM`.

**Find a scan or make a full capture.** [SuperSplat’s downloadable scenes](https://superspl.at/?features=downloadable&time=all) can help you study a location. Check [each author’s terms](https://blog.playcanvas.com/new-in-supersplat-downloadable-splats-licenses-and-social-links/), permitted adaptations, attribution and publication rights before use. Try [Reconstruct from photos](#reconstruct-from-photos) in Studio. For your own space, keep lighting stable, move across the subject with overlapping images and cover both directions through each doorway. Hold back a few views for comparison. Reconstruct camera positions using [COLMAP](https://colmap.github.io/tutorial.html), then fit a scene with [Brush](https://github.com/ArthurBrussee/brush) or [Splatfacto](https://docs.nerf.studio/nerfology/methods/splat.html). Check the license of every component before production. Import a compatible export under **Change capture**.

#### Listen to the camera walk

After **Approve picture**, open **Sound check**. Choose the room and set the footstep and music levels. **Listen with picture** plays the private WAV against the camera from frame zero. The device audio clock drives the preview. Use **Stop mix** to interrupt. Changing a setting discards the check. Listen to the whole pass before you confirm the mix.

- Try **Dry** first, then **Gallery**. Compare the early reflection after a shoe lands. Stone, wood, gravel and asphalt have different synthesized heel and scuff responses. The surface comes from the stop at the start of each leg. **No footsteps** skips contacts along that leg. Set both levels to zero for silence.
- The original music is a glass and string cue timed to the camera stops. **Download WAV** keeps the audition as 48 kHz mono. Check with your own ears. Finishing playback cannot verify that speakers were on or that the timing feels right.
- In the media tour, or with Chromium and FFmpeg on the Studio host, confirm private rights and choose **Render camera film**. The host checks the approved picture, the exact audio digest and every sampled camera pose before saving a 1280 × 720, 24 fps MP4. Only numeric point data and poses go into the offline camera. The host encodes the auditioned PCM to AAC.
- Keep the page open during rendering. Jump to each stop under the movie. **Edit recording** opens the exact Library recording. To try a different soundtrack, edit a copy of the pass. Each pass retains its own picture decision and one movie. A later hold stops a new render and leaves earlier recordings in history.

[Camera film checks](../test/splat-film.test.mjs) cover a mid-render hold, the output file, mix changes, source association and editor handoff.

### Location scout

Open **Content Studio → Location scout** in a game or a film. Try **Bell Hill** without a download or account. Start the 12-second preview. Choose stop 3, then **Walk here**. Can you still see the bell from the paving? Drag to look and choose **Set stop here**. **Undo move** recovers the previous stop. Play again before saving.

For your own location choose **Scout this terrain** or **Scout this district** from a pinned result. A district includes its source terrain, even across seams. The host checks the private kits and reads their triangle positions, with a limit of 350,000 triangles and 192 MiB of input archives. The drawing uses illustrative materials. Reported heights, floor estimates and fallback heights are counted separately. A generated site can have real coordinates and fictional buildings. Treat it as a design proposal.

1. Select a number, then tap the ground plan or enter local east and north in metres. For a geographic kit you can also enter latitude and longitude. Studio uses the [spherical orthographic projection](https://proj.org/en/stable/operations/projections/ortho.html) of the footprint importer. The preview uses grid north. Verify the alignment against independently cleared points before placing a landmark.
2. Place two to eight stops. Each specifies height above the local ground, heading, pitch, horizontal field of view and travel time to the next stop. The lens follows straight segments in 3D and interpolates the shorter heading change. The final frame lands at the last stop. **Show first obstruction** seeks to a failed sample. The check covers camera positions at 24 fps. Review occlusion and fast crossings by eye.
3. Walk with touch controls or WASD and the arrow keys. The 1.65 m eye follows terrain and paving. Each step tests an open footprint. A roof blocks the entire area beneath it, even under an overhang. The plan view also works without WebGL. Confirm collision, connectivity, water and accessibility in the target game.
4. Optionally compare a rights-cleared private PNG or JPEG pinned to the project. Leave a stop, return and note missing or invented detail. Reframing a stop clears its comparison in the draft. Changing the route clears run-specific measurements. The saved source stays available. **Ask the location team** proposes a four-specialist Canvas review using counts, with no coordinates, notes, photos or service details.
5. Save an immutable version. **Download camera path** contains the numeric 24 fps camera poses, local ground marks, any geographic coordinates, kit checksums and credits. Treat it as private location data. The JSON excludes the project images and observation notes.

**Street View** is a separate, deliberate [Google Maps link](https://developers.google.com/maps/documentation/urls/get-started#street-view-action). Google receives the requested coordinates and framing and may choose a nearby panorama. Keep imagery inside Google's viewer and follow [Google's imagery guidelines](https://about.google/brand-resource-center/products-and-services/geo-guidelines/). For a separate permitted live tiles test, record engine and plugin versions, attribution, detail, loading, missing terrain, request allowance and observed usage in **Field notes & service budget**. The log flags excess requests. It cannot stop an external app, attest to permissions or verify service charges. [Tiles policies](https://developers.google.com/maps/documentation/tile/policies)

[Survey tests](../test/scout.test.mjs) exercise a fictional 99.2 m route, private reference stills, stale versions, a phone viewport and fallback controls. [City tests](../test/city.test.mjs) compare the scout with the exported terrain, courtyard, roof and street triangles and intercept the external link locally. The Seattle check uses the recorded USGS elevation and authored test buildings. Live Street View coverage and live 3D Tiles performance are unverified.

#### Walkable shot

On a clear saved [Location scout](#location-scout), choose **Sound on** and play the route. On Bell Hill pause at frame 192, under the clock tower. Choose **Step into this frame**. On clear ground the 1.65 m walking camera takes over. Walk with the arrows or touch buttons, then choose **Return to film** and **Resume**. Walking changes the view without changing the paused frame. Steep or obstructed ground holds the camera for another choice.

- **Download walkable shot** keeps the film path and working controls in one offline HTML file. Keep the whole file intact. It contains complete local geometry, the framing at every stop, source credits and usage terms. Global map coordinates, stills, route names and comparison notes are omitted. A place may still be recognizable or identified in credits. Review the credits and confirm private use before downloading.
- **Render location film** uses the Studio computer to make a 1280 × 720 H.264 movie with an original 48 kHz AAC score. Its pulse and melody follow the stop timings. The preview sound switch affects preview only. The host checks the finished recording, stores it in the private Library and keeps the render receipt and full source credits with the route. Select a stop to review the matching frame. **Edit recording** opens the original 24 fps cut. The movie is a single continuous shot without the observation notes, controls or printed credits. Add required attribution before distribution.

[Export checks](../test/scout-shot.test.mjs) cover the camera-to-walk transition, the return to frame 192 without a network connection, credit separation, session and origin checks, the last frame, Library integrity and the recording editor. The same 288-frame camera plan rendered on Windows and Ubuntu WSL. Image compression can vary by host.

### Earth-aligned geographic terrain

Content Studio builds a terrain tile from an independent single-band elevation GeoTIFF in metres. Use an authored Earth Studio camera's first-frame ground position as the project origin, or choose latitude and longitude manually. Rasterio samples an elevated surface into the same spherical east/north/up frame as the camera. The selected vertical correction is added to source values before projection. It is recorded with the source datum so a project can reproduce the alignment. Inputs support up to 64 MiB and 25 million samples per GeoTIFF, and a tile can span 16 metres to 20 km. Choose a window with valid elevation coverage. [Rasterio georeferencing](https://rasterio.readthedocs.io/en/stable/topics/georeferencing.html) · [USGS datum reference](https://www.usgs.gov/faqs/what-projection-horizontal-datum-vertical-datum-and-resolution-a-usgs-digital-elevation-model)

Library retains the editable Blender mesh and the original animated camera when selected, with separate elevation and camera rights. The downloadable kit contains the exact GeoTIFF, a terrain-only GLB and a 16-bit grayscale heightmap, plus `terrain.json` for geospatial placement and provenance. Blender coordinates are east, north, up. GLB coordinates are east, up, south. Heightmap rows run north to south in the recorded square metre grid. Decode a point as `minimumMeters + pixelValue × metersPerCode`. Use the same origin, spacing and heightmap range on adjacent tiles and place their matching edges at the same local coordinate.

Windows Rasterio 1.5.2 and Blender 4.4.3 built adjoining tiles from the verified Seattle USGS raster at 65 × 65 samples. Studio preserved a test Earth Studio camera and its source digest. Both exported heightmaps encoded the same values along their shared edge. Native Godot 4.7.2 loaded the exact GLB and a collision ray hit the sampled ground at 57.944 m. Phone-width Chrome built and downloaded the terrain kit. A scaled high-elevation integer test checked alignment away from the origin. Whole-world streaming and qualification in the other engines remain open. [Terrain workflow tests](../test/terrain.test.mjs) · [Exact Seattle elevation source](production-connections.md#environments-and-simulation)

### Seeded landscape generation

In **Geographic terrain → Generate terrain**, choose a coast, rolling hills or mountain ridges. A seed and scale control the shape. Base elevation and relief set the local Up range. The algorithm samples world coordinates and uses a fixed heightmap range of base elevation ± relief. To extend the landscape in Blender or an engine, keep the same origin, recipe and sample spacing, and place the next tile against a matching edge. An Earth Studio camera can supply the anchor and stay in the editable Blender scene. Generated geometry comes from the recipe. [Earth Studio camera export](https://earth.google.com/studio/docs/advanced-features/3d-camera-export/)

Studio pins the editable Blender scene and the kit with the exact versioned recipe, terrain GLB, heightmap and receipt. **Reuse terrain recipe** opens the saved settings, including the camera or coordinates used to build that tile. The generated coast rehearsal matched all 130 samples on its two measured edges. [Seeded terrain tests](../test/terrain.test.mjs) · [Multi-tile weather workflow](#weather-across-adjoining-terrain-tiles)

### Download USGS elevation

From a pinned Earth Studio camera, choose **Download USGS terrain for this camera**. To enter an origin directly, open **Geographic terrain → Download USGS elevation**. Set the tile size, grid size, and region dimensions. On submission, Studio sends the geographic bounds to the USGS 3D Elevation Program. It verifies the returned extent and raster size and builds every tile from one GeoTIFF. [ArcGIS image export](https://developers.arcgis.com/rest/services-reference/enterprise/export-image/) · [USGS product coverage](https://www.usgs.gov/3d-elevation-program/about-3dep-products-services)

This mode targets the contiguous U.S. and records NAVD88 source elevation in metres. Enter a measured vertical offset if matching the camera or other surveyed assets requires a correction. Coverage and native resolution vary by location. The **Import elevation** tab accepts a compatible GeoTIFF for other regions. The receipt stores the exact request, source checksum, actual extent, raster size, and USGS credit. Weather and city exports reference the saved tiles. [USGS elevation specifications](https://pubs.usgs.gov/tm/11b9/tm11B9.pdf) · [Studio verification](../test/terrain.test.mjs)

### Download Copernicus elevation

Choose **Download Copernicus terrain for this camera** from a pinned Earth Studio camera, or enter coordinates in **Geographic terrain → Download Copernicus elevation**. Select GLO-30 Public for approximately 30 m surface data or GLO-90 for approximately 90 m data. Both include the recorded surface of buildings and vegetation. Heights use EGM2008 in metres, with an optional measured vertical offset for project alignment. [Copernicus dataset and licence](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM)

Studio uses the available public geocells for the selected footprint, including adjoining cells across the antimeridian. The download accepts up to twelve provider geocells for one build and up to sixteen editable GameBrain terrain tiles. It retains the cropped mosaic, source URLs and checksums, and the required notices. Coverage gaps that intersect the requested terrain stop the build. Use GLO-90 or import a GeoTIFF where GLO-30 is unavailable. [Public tile access and coverage](https://copernicus-dem-30m.s3.amazonaws.com/readme.html)

The terrain and city ZIPs include **terrain-credits.txt**. Weather and water includes the notice in its exported Godot pack, where players can open **Terrain credits**. [Copernicus workflow and packed runtime tests](../test/copernicus-terrain.test.mjs)

### Download NOAA coastal relief

Choose **Download NOAA coastal relief for this camera** from a pinned Earth Studio camera, or enter an origin under **Geographic terrain → Download NOAA coastal relief**. Studio downloads signed, numeric land and seafloor heights from the ETOPO 2022 ice-surface relief grid. The source spacing is 15 arc seconds, roughly 460 m north to south. Heights are metres relative to EGM2008. The optional vertical offset applies to both land and seabed. [NOAA ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model) · [NOAA subset service](https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.html)

Studio validates the downloaded samples against the requested grid, including both halves when NOAA's longitude range wraps. It pins the assembled GeoTIFF with checksums for the original NOAA subsets. **Use region in Weather and water** keeps the same terrain versions in the Godot build. Still-water elevation is set in the local Up frame. The water scene tests seabed collision and buoy clearance from the selected launch point. The exported pack carries the source credit. [NOAA coastal workflow tests](../test/etopo-terrain.test.mjs)

### Terrain regions

Set **Tile columns** and **Tile rows** in either terrain mode. A region extends east and north from the stated west and south edges, with up to four columns and four rows. Every tile shares the selected anchor, tile width, grid spacing, and elevation encoding. For a GeoTIFF, leave the heightmap range blank to derive it from the entire requested region. The source must cover that region. A seeded region uses the same landform recipe and range across its tiles.

Studio verifies the complete region before pinning its editable Blender scenes and terrain kits together. Each imported tile kit carries the exact original GeoTIFF for independent use. Repeating an unchanged build reuses the existing versions. **Use region in Weather and water** opens the weather form with the primary tile and all companions selected. [Region verification](../test/terrain.test.mjs) · [Weather across adjoining tiles](#weather-across-adjoining-terrain-tiles)

### Terrain-aligned city districts

Studio builds editable city massing from a pinned terrain tile and WGS84 building footprints. It creates a separate Blender object per footprint and preserves courtyards and disconnected parts. Footprint vertices are placed on the retained terrain surface in the same east/north/up frame as the imported camera. Roofs are flat for blockout. The highest ground sampled at the building’s footprint vertices establishes the level roof reference. Reported height and base offset are retained, and estimates from floor count or the chosen fallback are labelled separately. Unsupported, invalid, underground or out-of-tile features are listed in the receipt. [Overture height fields](https://docs.overturemaps.org/schema/reference/buildings/building/) · [Shapely constrained triangulation](https://shapely.readthedocs.io/en/stable/reference/shapely.constrained_delaunay_triangles.html)

Library pins the editable Blender district and a private kit with the terrain-and-buildings GLB, the exact original GeoJSON and the city receipt. Stored credit and rights distinguish the footprint, elevation and optional camera components. The kit points back to the pinned terrain and lists the coordinate frame, height rules, and per-building height source. The engine export uses east/up/south axes.

For a region, select **Build city across this region** from the terrain result and upload one footprint file. Studio verifies the seams and retains the exact sources for every tile. A footprint can cross seams and still be one editable building. The regional Blender scene includes the original coordinate frame, primary camera if present, and all editable terrain. The kit keeps the original GeoJSON and partitions building GLBs by a source terrain tile. The receipt names the exact terrain scene and kit versions and the owning tile for each group. A region uses the same limit of 4,000 source footprints and up to 16 terrain tiles.

**Use district in a weather scene** restores the exact terrain selection and streams the regional terrain and building models in Godot. Models overlapping the launch water patch stay loaded. The streaming bounds include the entire buildings in each group, so a building spanning a seam becomes available from either side. Street generation, facade and roof detail, larger city budgets and other engine qualification remain open.

Phone-width Chrome built and pinned the district. Native Windows Shapely 2.2.0 and Blender 4.4.3 placed all 79 buildings from the checked Seattle extract using the actual USGS elevation. The single-tile export used 69 source-reported heights, three floor-derived estimates and seven fallbacks. The regional export placed the same 79 buildings in three streamed groups over four tiles. A separate authored courtyard fixture verified collision on both sides of a seam, an open courtyard, and removal of building collision after leaving the area in the native Godot 4.7.2 source project and exported pack. [City workflow tests](../test/city.test.mjs) · [Seattle inputs](production-connections.md#environments-and-simulation)

#### Generate a fictional district

Open **Content Studio → City districts → Generate a district**. Select a pinned tile, or follow **Build city across this region** from a terrain result before switching to the generator. Use **Preview district** to inspect the plan without saving assets. The preview uses the same host configuration as city import. Building requires Blender and Shapely.

| Layout | Block pitch | Building pattern |
| --- | ---: | --- |
| Hillside village | 64 m | Detached houses of one to three floors |
| Courtyard blocks | 84 m | Apartments around open courtyards, mixed with smaller buildings |
| Downtown skyline | 100 m | Dense blocks and taller towers near the center |

Choose 1–20 rows and columns within the terrain bounds. Change the seed to try another arrangement. The positions are percentages of the room left after fitting the full plan. Set both to 50 to center it. Inspect the north-up map and count the excluded sites. Studio checks the original mesh heights in every cell touched by a plot, including its courtyard. A low corner can exclude the plot even when most of it is dry. The grade limit is a percentage. The water level uses local Up in meters and ignores later wave crests.

**Paved streets and crossings** draws a 5 m wide street in a village and an 8 m wide street in the other layouts. The preview counts each stretch between two junctions once. If any part of that strip or its junctions fails the water or grade check, the whole stretch stays open. This can leave disconnected roads. Change the position or limits and preview again. **Leave corridors open** keeps the same buildings and skips the pavement. Older recipes reopen with this setting.

**Build this plan and pin** verifies the settings, footprints and street layout again before running Blender. Each building has editable geometry, a floor count and a packed facade texture. In Blender, select **Editable Streets** to edit the pavement for each terrain tile. The packed street texture includes sidewalks, lane markings and crossings. The district kit contains WGS84 building GeoJSON, the models and the recipe in `city.json`. Under `source.generation.streets`, nodes use local east and north meters. Each link stores two zero-based node indices. The `streets.models` list pairs each GLB with its one-based terrain tile number, starting with the primary tile.

**Reuse district recipe** restores the terrain versions and controls. **Use district in a weather scene** starts with the saved water level. Raising it can flood the saved streets. Woodland leaves space for swaying crowns alongside the pavement. The flight map shows the network, and Godot and Three.js load the surface with each terrain tile. The surface follows the terrain triangles 5.5 cm above the ground to avoid flicker. Ground collision still uses the terrain. Bridges, building interiors and doors need separate work.

The [city integration tests](../test/city.test.mjs) reopen the Blender buildings, load their streamed groups in Godot and check the matching browser revision. A second run builds **Glasswater Run**, a six-beacon flight over a seeded coast with woodland, waves, rain and a fictional skyline. Set `GAMEBRAIN_TEST_BLENDER` and `GAMEBRAIN_TEST_CITY_PYTHON` (Rasterio and Shapely). Set `GAMEBRAIN_TEST_CHROMIUM` and `GAMEBRAIN_TEST_GODOT_MODEL` to exercise those players. To keep the offline game, point `GAMEBRAIN_TEST_DISTRICT_HTML` at a new file before running `node --test test/city.test.mjs`.

### Street traffic

1. Open **Use district in a weather scene** on a generated district with paved streets. Choose **Light traffic** for two vehicles per loop or **Rush hour** for six. Existing scenes open with **No traffic** unless the creator saved another setting.
2. Choose **Save environment and build kit**. The recent scene shows the vehicle and loop counts. If there are no dry loops, change the water level, try another district or turn traffic off.
3. Open the browser revision. In a flight game, choose **Explore world** first. **Ride along** follows a vehicle from behind and **Next car** changes the subject. Drag **Weather time** to rehearse a shot, then choose **Play weather** to resume. **Exit ride** returns to the explorer.

Studio chooses up to 24 complete, clockwise block loops with no shared junctions. It samples the actual pavement triangles and excludes loops with submerged samples at the scene’s still-water level. Cars brake for corners and accelerate to at most 36 km/h. A steady 46 mm/h rain slows them by 38%. Studio integrates the speed changes across the weather keys so a replay or seek places the cars consistently. Waves do not change their routes. These are background vehicles with fixed paths. Player driving, pathfinding between districts and physical collisions remain open.

The kit includes `traffic.glb` and the routes in `geography.json`. Each group of four numbers in a route gives seconds, then east, up and south in meters from launch. Godot and Three.js hide vehicles when their road tile unloads. Unity and Unreal source projects include the same data and playback code. Native editor qualification is pending.

For an editable shot, extract the weather or flight ZIP alongside a copy of the matching pinned Blender city. Run this from the extracted project folder, adjusting file paths as needed.

```sh
blender --background --disable-autoexec city.blend --python-exit-code 1 --python import-traffic.py -- geography.json traffic.blend 0 15
```

The last two numbers choose a start time and duration in seconds. Omit both to take the first 120 seconds or the whole timeline if shorter. The importer checks the scene and file hashes and requires a new destination. In **Editable Traffic**, each vehicle has its own position and rotation keys at ten samples per second. The three body meshes are shared. Frame one corresponds to the chosen start. The bake uses the primary weather take and includes the vehicles’ motion. Rain effects and lighting remain separate.

### Weather and water timelines

Open **Content Studio → Weather and water** and edit the starter timeline or open a saved one. Play or scrub the preview to see waves, rain, visibility and foliage respond to the same weather. Save the timeline to pin a JSON profile and a playable Godot project to Library. The project includes the portable JavaScript sampler, a native Godot sampler, and a Studio smoke-test profile. Unzip it and open `project.godot`. Use WASD or the arrow keys to steer the buoy and **R** to restart.

#### Direct a weather pass

With a local text model configured, allow **Local specialist conversations** and **Plan** in the project’s mission scope. Open a saved environment with its timeline and kit pinned. Save any manual edits first. Under **Direct a weather pass**, describe the action in seconds. Try “Start glassy. Hide the skyline in a squall at 20 seconds with visibility of 18 m. End clear with a lingering swell.”

**Draft weather mission** opens the three assignments for approval. In YOLO, **Run weather pass** starts them immediately. Weather sets rain and visibility at the opening, up to five turning points and the ending. Wind adds steady wind and gusts. Water sees both handoffs and adds waves and currents. Each specialist uses the project’s local model and guide selections. A missing or invalid handoff stops the sequence. The pass replaces the weather keyframes for the same duration. It keeps the seed, water level, storm and wardrobe settings and opens with the source landscape selected.

For relative directions such as “delay the heaviest rain by five seconds,” each role sees the original timing. For sources with more than seven keyframes, Studio supplies the opening, ending, heaviest rain, lowest visibility, strongest wind including gusts, highest waves and strongest current. Give exact times for any other important cues.

Open **Compare weather pass** on the completed mission. Scrub or jump to a beat, then switch between **Weather pass** and **Saved original** at the same instant. The solid curves follow the selected version. The dotted curves show the other version. The editor always changes the pass. Review the timing and physical values before saving, since a valid model response can miss a creative cue. **Save environment and build kit** makes the result available for the usual Godot, Three.js, Unity and Unreal workflows. Neither approval mode writes a new Library asset on its own. [Handoff checks and playback tests](../test/weather-pass.test.mjs)

To exercise an installed local Ollama model, set `GAMEBRAIN_TEST_WEATHER_MODEL` to its exact tag and run `node --test test/weather-pass.test.mjs`. The optional test runs all three roles in a temporary project and prints the resulting keyframes. Set `GAMEBRAIN_TEST_CHROMIUM` to a Chromium executable to also check the mobile editor with deterministic responses.

#### Timing and physical units

The timeline uses seconds, metres, metres per second for wind and current, and millimetres per hour for precipitation. East and north are positive. The Godot scene maps them to +X and −Z. Wave height gives the baseline peak-to-trough height. The shader and buoyancy share three analytic wave bands and integrated current. Wind adds short-wave chop. Weather drives precipitation and fog. After the last key the authored values hold while gusts and waves keep moving. [Environment sampler](../src/environment-sampler.mjs) · [Godot shader reference](https://docs.godotengine.org/en/stable/tutorials/shaders/shader_reference/shading_language.html)

Gusts travel with the authored wind and vary by location. Adjoining terrain shares one wind coordinate system. Gust strength fades through calm, so wind reversals transition smoothly. The Studio preview shows how nearby reeds bend at different points along a gust. In the Godot project, each stem bends through two joints. The upper stem is more flexible, taller reeds respond more slowly, and reeds spring back after the buoy brushes them. **R** resets the foliage along with the buoy and timeline. [Wind-reactive woodland](#wind-reactive-woodland) · [Environment workflow tests](../test/environment.test.mjs) · [Geographic runtime tests](../test/geographic-environment.test.mjs)

Phone-width Chrome scrubbed the storm, saved and reopened the edited timeline, and downloaded the exact paired files. Native Godot 4.7.2 ran the ZIP, matched the portable sampler at six timestamps, registered rain and fog changes, and verified reed displacement. The buoy settled about 0.10 m above the local wave and moved 0.258 m east during the calm hold. The demonstration uses a bounded water surface, authored waves and a basic buoyancy model. [Environment workflow tests](../test/environment.test.mjs)

### Wind-reactive woodland

In **Content Studio → Weather and water**, select pinned terrain and enable **Generate wind-reactive woodland**. The terrain can be a generated landscape, an elevation import, or the terrain under a city district. The timeline seed controls the distribution of evergreens, broadleaf trees and shrubs. Placement uses shared east, north and Up metres, avoids steep terrain and keeps crowns clear of saved building footprints. The authored still-water level sets the planting cutoff.

Use **F** in Godot to fly over the landscape and **WASD** to move. Trees and shrubs load and unload with their terrain tile. The crown shader follows the travelling gust field and keeps the base of each trunk planted. The shoreline reeds also respond to buoy contact. Woodland is procedural, including when the underlying elevation comes from real-world mapping.

The downloaded kit contains `foliage.json` with the species, position, height and yaw of every plant. To add those placements to an existing Blender terrain scene, run the command below from the extracted kit directory. Blender saves an editable copy grouped by tile and shares three meshes across the objects. Use Blender's export tools to carry that static layout to another engine. Native canopy motion is currently qualified in Godot. [Godot shader reference](https://docs.godotengine.org/en/stable/tutorials/shaders/shader_reference/spatial_shader.html) · [GameBrain terrain workflow tests](../test/terrain.test.mjs)

```sh
blender --background terrain.blend --python-exit-code 1 --python import-foliage.py -- foliage.json wooded.blend
```

### Unity environment projects

Open a saved environment in **Content Studio → Weather and water** and choose **Download Unity project**. The ZIP includes the pinned terrain and district GLBs, authored timeline, optional nearshore field and woodland records, plus the Unity scene generator. The current download targets [Unity 6.7 LTS 6000.7.1f1](https://unity.com/releases/editor/whats-new/6000.7.1f1). Under **Editor versions and earlier targets** you can still choose 6000.7.0f1 or 6000.6.12f1. In the matching editor, use **GameBrain → Assemble or Open Environment** to create an editable scene. Generated foliage stays individually editable. Reopening the menu preserves an existing scene.

The export targets the Built-in Render Pipeline. Its player implements buoy and flyover controls, waves, wind, precipitation, cloud depth and timed thunder. To run it through Studio, extract the project into a workspace and use the existing Unity **Test then build** flow. The version-checked worker runs the included Edit Mode suite and uses the project’s fixed build entry point in the staged workspace. Successful player packages stay private until reviewed.

Verification covered the ZIP, C# weather and coastal calculations, and staged worker routing. Water, foliage and storm programs compiled with the Windows D3D11 compiler and the pinned Unity includes. Live Unity import, Editor tests, integrated shader playback and packaged gameplay require a licensed host with the selected Editor. [Unity project and worker tests](../test/unity-desktop.test.mjs) · [Portable C# and shader tests](../test/unity-environment-model.test.mjs) · [Unity glTFast editor import](https://github.com/Unity-Technologies/com.unity.cloud.gltfast/blob/main/Packages/com.unity.cloud.gltfast/Documentation~/ImportEditor.md)

### Unreal environment projects

Open a saved environment in **Content Studio → Weather and water**. Choose **Download Unreal 5.9.0 project** for the released editor. **Editor versions and earlier targets** also offers 5.8.4 and the archived 5.9 preview. Each includes the pinned terrain and district models, woodland placements, timeline, coastal wave data when present, and source credits. Build the Editor target and run `py AssemblePinnedGameBrainEnvironment.py` from Unreal's Output Log. The script validates the imported model scale and placement, assembles the map as editable mesh actors, and reopens an existing map so saved edits survive.

The Unreal runtime includes a movable water camera and flyover controls, sampled shoreline waves, wind-reactive foliage, rain, height fog, and spatial thunder. The geometry is a bounded area with static mesh terrain and districts. The approved desktop build worker compiles the Editor target, assembles the scene in a staged copy, and checks that it opens or saves before asking Unreal Automation Tool to cook the player. The ZIP includes the `GameBrain.Environment` field automation suite.

GameBrain can verify source export and staged build routing without a native Unreal SDK. Live Editor import, interactive visuals, native Desktop packaging and playback need a Windows or Linux host with the matching Unreal installation and toolchain. The source receipt records the channel separately from the version. A version-only 5.9.0 bookmark retains its former preview meaning. Stable downloads specify `channel=stable`. The worker rejects a preview branch on a stable target. A numeric version match alone cannot prove the channel. Select a channel in Unreal research to filter labeled receipts. Older unmarked results stay visible under **Any channel**. Studio compares runs only when their recorded channels agree. A mapped worker that returns a different channel must rerun the approved test. [Unreal 5.9 release](https://forums.unrealengine.com/t/unreal-engine-5-9-released/2880274) · [Epic 5.8.4 hotfix](https://forums.unrealengine.com/t/5-8-4-hotfix-released/2842775) · [Epic 5.9 Preview 2](https://forums.unrealengine.com/t/preview-2-unreal-engine-5-9-preview/2852840/41) · [Unreal build tests](../test/unreal-desktop.test.mjs)

### Three.js environment revisions

Open a saved environment in **Content Studio → Weather and water**. Enter a browser revision label and choose **Build Three.js revision**. GameBrain checks the pinned profile and kit, then opens a private playable revision. The snapshot records the exact environment, terrain, district, and foliage files it used. Its JavaScript, models and credits travel with the export.

Choose **Add a flight time trial** to make a game in either browser format. Start with the suggested circuit or clear it and tap the map. You can also enter 2–16 ordered checkpoints in metres east and north of launch. Negative values go west or south. Studio checks their separation and calculates the time limit from distance, turns and difficulty. The route is frozen in the revision. Leave both starting activities unchecked for the original explorer.

Choose **Start flight**. Steer with the arrows, WASD or the on-screen pad. The clock starts with your first steering input. Follow the arrow to each gold beacon in order. Wind pushes the aircraft sideways and altitude follows terrain and roofs automatically. **Pause** or P lets you resume, restart or explore. R restarts immediately. To replay the same route with another take, choose **Explore world**, switch weather, then choose **Flight time trial**. Each take keeps its own best time until the page closes. A finish sends the hosted player a completion event once per page. Offline play sends no reports. [Course rules](../test/flight-course.test.mjs) and [browser checks](../test/portable-world.test.mjs) cover these workflows.

**Test flight balance.** In the private player choose **Test flight balance**. Studio verifies the saved browser build, then runs the course under each included weather take. One pilot can turn in eight directions every 150 ms. The other holds one direction key for 500 ms at a time. Each aims straight at the next beacon. The test samples local wind at the actual launch offset and assumes every terrain tile is ready. Use **Replay**, scrub the clock, switch weather or open a run for the checkpoint times. **Download replay** saves an interactive HTML report with the paths, available relief map, credits and browser manifest fingerprint. It works offline and omits the playable build and private editing controls.

The test keeps flying after a timeout up to the Relaxed limit to estimate whether more time would help. The replay and scored checkpoints stop at the selected limit. Studio suggests the shortest allowance with at least 15% left on every run, a design assumption for playtesting. Saving another allowance builds a separate private revision with the current Studio player. Keep the original timeline and kit pinned for the rebuild. The route and weather come from the verified game, even if the alternate timeline has since been unpinned. The new report links back to the previous one. Choosing a limit never approves or publishes a revision.

Both judges and the Improvement Council see the same compact results on manual or automatic reviews. Simulated input alone unlocks no ratings. When those runs are the only evidence and planning specialists are available, Studio offers two controlled human tests. One changes only the clock, the other only the steering method. The Improvement Council chooses which to try first, the planners, measures and tradeoffs. Choosing a proposal still creates a draft.

The report records separate browser, player rules and simulator fingerprints. Studio checks the build manifest and the staged flight and weather modules. For a game saved before rule fingerprints were recorded, Studio checks its separate modules or the original known offline player bundle. For intact older players with different rules, the council can still use owner observations and recorded browser QA. Studio withholds the simulated times and timing changes. A saved council keeps its original measurements. Opening the replay recomputes the test using the current simulator.

For a compatibility check, set `GAMEBRAIN_TEST_LEGACY_FLIGHT_HTML` to an existing HTML export that uses the original offline player and run `node --test test/portable-world.test.mjs`. The test reads the saved script without executing it. A newer offline player with a missing verification record fails this check even if its course rules have stayed the same.

The crosswind regression missed beacon six by 0.67 seconds with single-key steering on the alternate take. Changing the allowance from 72 to 97 seconds brought all four simulated runs home. Local Qwen 2.5 7B in Ubuntu WSL produced two unrated readings and prioritized a human finish-rate comparison of the two allowances. Test real controls, accessibility, performance and enjoyment separately. [Replay and timing changes](../test/portable-world.test.mjs) · [Automatic council checks](../test/review-council.test.mjs)

**Move a flight game to another engine.** Open either kind of flight revision in Studio’s private player and choose a project under **Continue in another engine**. Keep the original timeline and kit pinned. Studio verifies the browser files and copies the exact route and optional alternate keyframes into a new editable project with the matching environment assets. Discover’s download setting covers the browser files only. Compare the `browserFingerprint` in `flight-build.json`, `environment-unity.json` or `environment-unreal.json` to trace projects back to one revision.

Extract the ZIP and open `project.godot` in Godot 4. Press F5 to play, or run `godot --headless --path <folder> --script res://smoke.gd` for an automated flight. Choose **Use alternate weather** on the start screen to fly the second take. **Explore world** returns to the buoy, map and free-flight controls available in that world. Native session bests stay local. The included Windows and Linux presets need matching Godot export templates to build standalone executables.

For Unity 6.7 LTS, open the extracted project and choose **GameBrain → Assemble or Open Environment**. For Unreal 5.9, build the editor target and run `py AssemblePinnedGameBrainEnvironment.py` in the Output Log. Press Play, then Enter. The timer starts on the first steering input. Use WASD, the arrows or the pad, P to pause, R to retry and T to explore or return to the course. Switching weather starts a new run with a separate session best. The source archives require editor import, playtesting and platform builds. The portable C# and C++ tests check simulation parity independently of editor rendering, input and packaging.

To compare a specialist pass in 3D, first save the edited pass. Open that environment and select the original under **Alternate weather**. The selector offers recent timelines of the same duration. Keep both timelines and their kits pinned during assembly. Both build formats support this choice. Switching between **Main take** and **Alternate** pauses playback at the slider position. The cue buttons jump to the selected take’s opening, peak rain or highest waves when those times differ. Both takes use the main world’s geography, seed, water level, sky and clothing. Only the second timeline’s keyframes go into the player. Players can access both takes once the revision is published.

Choose **Offline · Single HTML file** to bundle everything into one playable file. Studio compiles its Three.js player in a separate worker and embeds the selected assets, credits and dependency licenses. No external player host is needed after download. Open **Download offline HTML** in a WebGL 2 browser. **Standard · Separate files** remains the default for editable exports and large regions. The browser build limit is 512 MiB after packing. Embedded binary data grows by roughly a third and large files need more device memory.

The private player, hosted player and HTML download use the same saved file. To allow direct downloads after acceptance, choose **Offer ZIP and offline HTML on Discover**. The ZIP contains that same `index.html`. Disabling downloads, a moderation hold or withdrawing the release closes the corresponding public download links. Copies players already saved remain playable. [Portable world workflow tests](../test/portable-world.test.mjs)

Use the on-screen arrows or WASD to steer the buoy, and **Fly over** to explore adjoining terrain. The weather slider lets you replay a moment in the timeline. This player includes waves, rain, fog, wind-reactive groves, depth-tested storm clouds, and positional thunder when enabled. The Three.js player has its own buoy handling and plant meshes. It uses the same portable terrain, placement, weather and wave data as the Godot kit.

Choose **Map** or press **M** to pause the scene and scout the landscape. The relief map uses the pinned terrain, with north at the top and a white diamond at launch. Tap a destination or enter east and north in metres from launch. **Fly here** moves the camera above the loaded terrain and buildings. **Return to buoy** brings you back. Close the map or press **Escape** to cancel. If a tile fails to load, you can retry or choose a different point without losing your place.

New kits include the same **flight-map.png** for Godot and Three.js. Its colours show relative elevation across the region. Light roof shapes show buildings, including the open space in courtyards. Studio samples the pinned heightmaps directly so small hills can remain visible between vertices of the distant model. Existing browser exports retain their original player. Rebuild an older kit and create a new revision to pick up the shared map. [Flight map replay](../test/terrain.test.mjs)

Use the existing private player to review, record findings, or download the browser ZIP. The normal acceptance gate applies before publication in Discover. The published player can record the first interaction against its campaign link. [Browser workflow tests](../test/environment.test.mjs) · [City and terrain workflow tests](../test/geographic-environment.test.mjs) · [Three.js renderer documentation](https://threejs.org/docs/pages/WebGLRenderer)

### Pilot the launch

Open a saved timeline in **Content Studio → Weather and water**. Choose one starting activity and select **Build Three.js revision**. Use **Standard** for separate files or **Offline** for an HTML file you can open directly in a WebGL 2 browser. Existing saved revisions retain their original player.

* **Start with a sea rescue** appears without mapped terrain. Follow the gold arrow to each of three drifting rafts. Within 6 metres, hold a speed of 3 m/s or less relative to the water for 0.45 seconds. Use the down arrow to brake and release it before you reverse. The time starts on first movement. A completed rescue on a flight project leaves the flight result unchanged. The distant headlands are scenery.
* **Start at the helm** appears with mapped terrain. Use open water at the launch point. The player tries north and east headings and keeps the buoy available if neither fits. Aim for at least 5 metres of clearance and over 30 cm of depth. Depth checks use loaded terrain and the regional water field when available. Reverse and turn to clear a bank. Enable **Extend water across connected terrain** before saving for travel beyond the launch patch.
* **Boat activity → Coastal rescue** becomes available with **Extend water across connected terrain**. Crews are moored in the launch basin. The boat starts facing the first raft. Follow the gold arrow and slow down to hold alongside. Both the speed readout and the transfer check use speed over ground, so a current can carry the boat past a stationary crew. **Board later** and **Start at the helm** keep the exploration game.

Studio looks for up to three connected approaches in the first 180 m around the launch. A short bay can fit fewer crews. The chart uses a one-metre grid with a turning margin around the hull, at least 65 cm of water at the centre, and a mask of nearby building footprints. The live game also checks loaded meshes. Check tight turns, narrow banks and changes to the route in the player. If there is no clear 20 m approach, move the launch or choose a larger basin.

Use the arrows, WASD or the touch pad. **Reset** or **R** returns to launch. **Boat tools** includes a view from in front of the bow, motor and spray audio, weather playback, a manual camera where recording is supported and **Leave boat**. From the explorer choose **Pilot boat** or **Sea rescue** to board again. Weather controls change the conditions while the boat continues to move. For a planned camera path, leave the boat first.

If the open sea is slow, choose **Boat tools → Sea detail → Faster play**. This draws a simpler ocean at 65% of the original width and height. The instruments and touch controls keep their size. **Auto** starts at full detail and can switch down after a series of slow frames. Reset the rescue to try full detail again. **Full** keeps the original view. The in-game camera always switches to full detail for preview and recording. This setting does not change the speed of the current, the way the hull moves or the test for taking a crew aboard.

The launch samples the authored wave surface at six positions and integrates buoyancy, damping, pitch, roll, propulsion, drag, current and wind at 90 steps per simulated second. A separate 97 × 97 grid follows the boat and carries the wake with the current. The wake displaces the rendered surface and fades after passage. Hull buoyancy uses the authored waves alone.

For a visible shoreline response, enable **Depth-aware coastal waves** or **Extend water across connected terrain** before saving. Build a new Three.js revision or download its Godot boat project. Run parallel to the bank, then slow down to watch the wake arrive. It slows in shallows, reflects off dry cells and leaves foam on the water side. A dark wet strip, sand and exposed rock mark the still-water elevation and steep slopes. The colors come from terrain height and slope.

Both players sample the regional depth mask when present and the coastal patch otherwise. Without either depth field the original open-water wake runs. The solver advances at 30 Hz with 38 cm spacing, caps wave speed at 4.8 m/s and limits displacement to 39% of local depth or 40 cm, whichever is smaller. The depth map and wake grid must resolve a barrier for it to block waves. Map edges close the water domain. Buildings, moving obstacles and hull feedback remain outside this model.

#### Test and edit rescue

On **Canvas** or in the private player for a revision that starts with a sea rescue, choose **Test and edit rescue**. GameBrain verifies the browser files and the version of the steering and pickup rules. The original fixed three-crew player and the current editable player can both be tested.

1. Replay the chart, drag its clock or jump to a pickup time. North is up. Solid mint shows combined steering and throttle. Dashed amber shows one key at a time. Switch weather to check both saved takes. **Download replay** saves an interactive HTML report that runs offline without Studio or editing controls.
2. Choose one to six crews. Enter east and north offsets in metres or select **Place on chart**, choose a crew and tap the chart. Keep positions within 180 m of the origin on each axis and leave at least 20 m between starting positions, including the launch. A negative offset moves west or south.
3. Set the pickup radius, maximum transfer speed and hold time. **Test changes** compares the draft with the saved revision. The quick radius comparison changes only that setting. For a distant miss Studio can try up to two alternative approaches of roughly the same length. It offers a move if an unsuccessful run finishes and every run reaches at least as many crews as before. Check the route with a player before adopting the change.
4. Enter a new name and **Save new revision**. Keep the original timeline and kit pinned for this step. Studio keeps the browser format and frozen weather, including the alternate take, and links the two reports. The new game gets its own review. The saved settings travel to the offline game and the Godot project.

The keyboard pilots use range, bearing and speed relative to the crew to decide when to turn, brake or accelerate. They sample the game at 30 frames per second with 90 physics steps per second and steering intervals of 100 or 400 milliseconds. The simulator stops a run after 90 seconds without a pickup. The playable game has no deadline. A fast entry exceeds the speed threshold. A missed pass leaves the circle without a transfer.

For a coastal rescue, tap blue water to place crews. Teal shows shallows or tight channels. Brown shows land, obstructions and the chart edge. Check the grounding count as well as the split times. The simulated pilots steer toward the next crew. A human can take a detour around an island. The chart and offline replay use the saved depth grid even after the original timeline is unpinned.

The judges and Improvement Council receive the same revision fingerprint and simulated results. Simulation alone leaves all five ratings unavailable. With planning enabled the council can compare a route change or pickup radius against a steering experiment and assign a human test plan. The owner controls which change to save. Run the [editor and replay tests](../test/portable-world.test.mjs) and [council checks](../test/review-council.test.mjs). Set `GAMEBRAIN_TEST_RESCUE_MODEL` to an installed Ollama model for the live council test.

#### Build a desktop game

Open the private player for a boat game, a flight course or an illustrated choice story. You can start from a phone. The Studio host determines the target system.

1. Use a Windows or Linux host with `GAMEBRAIN_LOCAL_GODOT=1`, Godot 4 and its matching desktop export templates. Set `GAMEBRAIN_GODOT` if the editor is outside your search path. In **Missions**, allow **Build** and **Test**, the **Local Godot worker** and the **Local desktop startup tester**. Keep any source timeline and environment kit pinned.
2. Expand **Build a desktop game**. In mission mode, draft the build, review its source link, Godot version and expected startup line, then approve. In scoped YOLO, **Start** queues those same two tasks immediately.
3. Studio regenerates the game in temporary storage and checks its files against the draft. The worker runs the smoke test, exports the game and starts it. The tester launches a verified copy of that package. If a source or the editor changed, reopen the original player and draft again. The selected engine workspace stays untouched.
4. After both checks pass, download from the mission or return to the original player. Extract the ZIP, keep the files in `build/` together and run `game.exe` on Windows or `game` on Linux. The root `build-evidence.json` records the package contents. Play through the game before accepting and publishing the new download. A startup check does not assess the whole game. The original browser revision and any existing public listing remain unchanged.

To repeat the [desktop rehearsal](../test/portable-world.test.mjs), set `GAMEBRAIN_TEST_PLAYER_DESKTOP` to the Godot 4 executable on a host with matching templates. Run `node --test --test-name-pattern="a private story, boat" test/portable-world.test.mjs`. Without the variable the test exercises staging, permissions and failure handling only.

#### Build an Android test APK

In the private player for an illustrated story, flight course or boat game, open **Build an Android test APK**. You can start the build from a phone. The Linux Studio host runs Godot and checks the app on its dedicated Android emulator.

1. On the host, enable `GAMEBRAIN_LOCAL_GODOT=1`, install the matching Android export templates and [configure the SDK tools and emulator](../ops/omarchy/studio.env.example). Use an arm64-v8a or x86_64 test emulator. In **Missions**, allow **Build** and **Test** for the **Local Godot worker**.
2. Choose **Draft Android build and test**. Review the game link, debug application ID, Godot version, source, emulator and startup marker before approving. In scoped YOLO, **Start Android build and test** queues the same check immediately. Keep any source timeline and kit pinned.
3. Godot regenerates the approved project in temporary storage, smoke-tests it and exports a debug APK. Studio checks the application ID, signature and both native architectures. It compares packaged game data, shaders and terrain credits with the approved files. For resources Godot converts, including audio and 3D models, Studio checks that the links point to packaged resources. If a check fails, Studio stops before installation. It preserves an existing installation and removes its own after the test.
4. Once startup passes, choose **Download private test APK** on the mission or original player. Check the game on a phone before preparing a release. Each browser fingerprint gets a separate application ID, so different builds can coexist. The browser release stays unchanged. Publishing to Google Play requires a separately signed [release bundle](#signed-android-upload-bundles).

The Godot ZIP includes an **Android** preset, mobile texture settings and an icon for the story, boat or flight. If an older Android draft reports a source change, draft it again from the same private player. Download the updated ZIP for manual export.

On Linux, run `node --test --test-name-pattern="reviewed Android emulator" test/portable-world.test.mjs`. By default, simulated tools test the workflow and damaged packages. For deeper checks, set **one** of the following variables to the Godot 4 executable.

| Variable | What the test exercises |
| --- | --- |
| `GAMEBRAIN_TEST_PLAYER_PACK` | Export Android resource packs and play the games with desktop Godot. SDK tools and APKs are simulated. |
| `GAMEBRAIN_TEST_PLAYER_APK` | Export and sign real debug APKs. Configure the Android template, debug signing and SDK in Godot and set `GAMEBRAIN_ANDROID_AAPT2` and `GAMEBRAIN_ANDROID_APKSIGNER`. The test verifies the private downloads again. It simulates ADB in temporary test data, so device startup remains untested. |
| `GAMEBRAIN_TEST_PLAYER_ANDROID` | Run the full test on the configured dedicated emulator, including install, startup and removal. |

Studio still requires the dedicated emulator for a private test APK. To check the draft form, set `GAMEBRAIN_TEST_CHROMIUM` and run the **phone-width private player** test.

#### Continue a rescue in Unity or Unreal

Open a private **Standard** or **Offline** rescue revision and choose **Continue in another engine**. The Unity 6.7 LTS and Unreal 5.9 downloads include editable source, the saved chart, pinned weather takes and any mapped terrain, city or fitted operator. Keep the timeline and kit pinned. Studio verifies the browser rules and assets before exporting. The receipt identifies the browser revision. The editable projects stay private when you publish the browser game. A boat set up for free exploration still uses the Godot download.

1. In [Unity](../src/environment/unity/README.md) choose **GameBrain → Assemble or Open Environment**. In [Unreal](../src/environment/unreal/README.md) build the Editor target and run the included assembly script. Press Play and choose **Take the helm** or **Start rescue**.
2. Follow the bearing to the flagged raft. Brake with **S** and stay alongside until the crew is aboard. Use **V** for the bow camera, **P** to pause and **R** to reset. If the revision has two takes, changing weather resets the run.
3. Open `scene.json` to inspect `rescue`. Coordinates are metres east and south from the start. Moored crews use speed over ground. Drifting crews use speed relative to the water. The six hull contacts check mapped depth and the city obstruction mask. Rebuild the chart in Studio after changing the coastline or buildings.

The [portable checks](../test/rescue-engines.test.mjs) compile the C# and C++ rules and compare boat motion with the browser. Set `GAMEBRAIN_TEST_PWSH` to PowerShell 7 and `GAMEBRAIN_TEST_CXX` to a C++20 compiler. The new players use procedural models and an engine-specific water surface. Verify the supplied Editor tests, both cameras, weather, input, grounding and a complete run in the intended Editor before shipping. These downloads do not include the browser recorder or its local wake simulation.

#### Continue in Godot

In the private player for a **Standard** or **Offline** revision that starts in the boat, choose **Download Godot boat project**. Keep the timeline and kit pinned. Studio verifies the stored browser files, the launch choice, the pinned source and the weather takes. The ZIP carries a file inventory and browser fingerprint in `launch-build.json`. Publishing a browser game leaves this project private.

1. Unzip and import `project.godot` in Godot 4. Run `launch.tscn` with **F5**. The project includes Windows Desktop, Linux Desktop and Android export presets. Use export templates matching the editor.
2. Steer with WASD, arrow keys or the on-screen controls. Use **V** for the bow camera, **M** for sound, **P** to hold the weather while piloting and **R** to restart. **T** restarts on the other weather take when available.
3. Edit raft positions and transfer thresholds in `launch.json`. Positions are in metres east and south from the start. The editable models are `launch.glb` and, for rescues, `raft.glb`. A coastal rescue sets `moored` to true. Free exploration has no rescue targets. Choose deeper water in Studio if the hull cannot launch.
4. Run `npm run test:godot -- <extracted-directory> smoke.gd` from the GameBrain checkout to test startup, steering, weather hold and reset. Open the included `environment.tscn` separately for the buoy and environment tools. Recording and publishing remain available in Studio.

The [physics checks](../test/launch-physics.test.mjs) cover trim, turning, drift, rough seas, wake decay and pickup rules. A short pulse tests the returning crest, delayed arrival over a shoal and isolation across a dry spit. Set `GAMEBRAIN_TEST_ENVIRONMENT_GODOT` to compare every height and foam byte at six instants on each of two maps. The [browser rehearsal](../test/portable-world.test.mjs) steers by the on-screen instruments to finish an offline rescue and restart. The [coastal rehearsal](../test/coastal-waves.test.mjs) drives to a sloping bank, checks for shoreline foam and dry-cell leaks in the exported Godot game, then reverses across a streamed tile seam.

### Volumetric storms

In **Content Studio → Weather and water → Storm sky**, enable **Volumetric clouds** and choose the cloud base above still water, cloud depth, and clear-weather cover. The timeline's rainfall increases cloud cover, and the authored wind carries the cloud field across the terrain. Scrub to preview cover and flashes in Studio. Save to pin the settings in the same JSON timeline and playable Godot kit.

In Godot, a cloud layer can sit in front of distant terrain or buildings while nearby geometry stays clear. The renderer integrates cloud density along the view ray until the nearest opaque surface, up to 6.5 km away. The Godot camera starts angled toward the horizon when the storm layer is on.

**Lightning and thunder** enables repeatable cloud flashes and spatial thunder. The saved seed schedules flashes during rain and locates them relative to the launch point. Within 9 km, the sound starts after the distance from the listener divided by 343 m/s. The switch disables both effects when off. **R** resets the storm timeline. [Storm workflow tests](../test/environment.test.mjs) · [Godot depth-buffer reference](https://docs.godotengine.org/en/stable/tutorials/shaders/advanced_postprocessing.html)

### Depth-aware coastal waves

In **Content Studio → Weather and water**, select pinned terrain and enable **Depth-aware coastal waves**. The export samples the saved seabed across the water patch at the authored still-water elevation plus the timeline’s water-level offset. The resulting field travels with the terrain in the Godot pack. The Studio timeline preview shows the offshore wave settings.

The field shortens the three authored wave bands in shallower water and adjusts their amplitudes through shoaling. It limits the combined peak-to-trough wave height to 0.78 times local depth and adds foam where that limit reduces the waves. The Godot shader, buoy sampler, and portable JavaScript sampler use the same field. The model uses the incident directions for a first-order phase correction and bounds wave shortening and mesh density for realtime playback. The scene keeps the authored wave periods. [USGS wave transformation background](https://pubs.usgs.gov/sir/2009/5252/downloads/SIR2009-5252.pdf#page=174) · [Packed and rendered runtime tests](../test/coastal-waves.test.mjs)

### Water across a landscape

Choose a pinned terrain in **Content Studio → Weather and water**, select any adjoining tiles, and enable **Extend water across connected terrain**. Set the still-water elevation in the same vertical datum as the terrain. Save the scene and open the Godot project or the Three.js player. On the flight map, light turquoise marks the shallows and deeper blue marks deeper connected water. Steer the buoy out of the launch patch with the arrows or WASD. Its camera, rain and high-detail waves follow it. A visual wake responds to speed relative to the current.

The regional field follows the launch basin across shared tile edges. It samples the pinned elevation at the timeline's still-water level and floods wet neighbours north, east, south and west. Disconnected depressions stay dry. The grid is limited to 2,048 samples per axis and 16 MiB. Narrow channels, levees and beaches below that resolution may be lost. The field uses ground elevation. Buildings have separate collision. A surface elevation raster may lack underwater relief, so use a suitable bathymetric source when depth matters.

**Water patch width** still determines the launch clearance and the area of detailed **Depth-aware coastal waves**. With both settings enabled, the outer fifth of the patch radius blends into the regional wave bands. Beyond the patch, waves follow local depth limits. The mesh concentrates detail around the buoy or flight camera and reduces distant displacement to avoid aliasing. This is a fixed-level preview with scripted currents. It does not model tides, drainage, erosion or two-way fluid forces.

Existing scenes keep their patch unless you enable the option and save a new version. Unity and Unreal environment exports include the same regional field and source for depth-limited waves, moving mesh detail, a wake and terrain-aware travel. Unity uses a floating-point depth texture. Unreal packs the signed depth into a 24-bit linear RGB mask for its material during assembly and keeps the full floating-point grid for motion. The material decodes the filtered depth before testing the shoreline. Both players require submerged ground under the proposed position and retain the vessel position during flyover.

The C# and C++ samplers were checked against JavaScript for the launch patch, transition, shallows and disconnected ground. The Unity D3D11 programs compiled with the pinned includes. The Unreal mask encoder was checked separately. Editor import, integrated material rendering, physical collision and packaged travel remain unverified in Unity and Unreal. [Basin and packed shader checks](../test/coastal-waves.test.mjs) · [District export checks](../test/geographic-environment.test.mjs) · [Unity model and shaders](../test/unity-environment-model.test.mjs) · [Unreal model and mask](../test/unreal-environment-model.test.mjs)

### Weather on geographic terrain

Choose **Use terrain in a weather scene** from a pinned Earth-aligned tile. Enter the still-water elevation in the tile’s local Up frame and a square water patch from 24 to 512 metres wide. The timeline’s `waterLevel` adds a vertical offset. Enter both launch coordinates in local east and north, or leave them empty for an automatic search that prefers moderate depth near land. GameBrain checks the patch edges against the tile and verifies clearance below the hull using the surrounding 16-bit grid vertices, including a quantization allowance.

The resulting Godot project includes the exact terrain GLB and source reference. It places the launch at the local gameplay origin while keeping the source offsets in `geography.json`. Terrain collision and shoreline reeds follow the imported surface. Rebased wave phases preserve the original tile coordinates. Use an authored water elevation for the scene and choose your intended datum when building the terrain. The Windows and Linux desktop presets include the timeline, the placement and the imported scene in the exported game pack. [Runtime glTF in Godot](https://docs.godotengine.org/en/stable/tutorials/io/runtime_file_loading_and_saving.html) · [Godot pack export](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html#exporting)

The native Windows rehearsal used the pinned Seattle USGS elevation and an Earth Studio tracking origin. Phone-width Chrome built the geographic storm and reopened its selected launch coordinates. Godot verified the seabed under the buoy and the rebased wave samples, then replayed those checks from the exported game pack in an empty directory. The project retained the same terrain mesh bytes and USGS credit. The rehearsal used a still-water elevation of 2 m in the local Up frame. [Geographic weather tests](../test/geographic-environment.test.mjs) · [Seattle source inputs](production-connections.md#environments-and-simulation)

### Weather across adjoining terrain tiles

In **Weather and water → Extend the landscape**, select up to 15 pinned companions for the primary terrain. The tile list shows the southwest coordinates of each tile. Use a filled rectangle that shares the Earth origin, tile width, grid spacing, and heightmap range. GameBrain checks the 16-bit elevation samples along shared edges and verifies that the mesh edge heights agree within 5 mm. One encoded step of rounding difference is accepted when the meshes meet that tolerance. The water patch can span those edges, and the launch check considers all tiles supporting the buoy. A city district can still supply the primary terrain and its building collision.

The Godot kit preserves the exact meshes, per-tile source receipts, and any generated recipes. Studio stages the models one at a time and streams them into the ZIP. The kit follows the Library’s 512 MiB file limit. The Library shows each component’s credit and usage terms, or points to the complete record when the text exceeds its display fields.

Press **F** to enter or leave flyover. Use **WASD** or the arrows to fly, **Shift** to speed up, and **Q/E** to lower or raise the altitude. Terrain intersecting the water patch stays loaded so the buoy and shoreline keep their collision. Outlying tiles load on approach and unload as you leave. The loading distance follows the camera’s view, so higher flights load ground ahead earlier and clearing fog can bring distant terrain back into the buoy view. Imported Godot projects and exported desktop packs read distant scenes in the background. A freshly extracted project reads one raw GLB at a time. Rain follows the flyover camera as the timeline plays. [Godot background loading](https://docs.godotengine.org/en/stable/tutorials/io/background_loading.html)

Multi-tile kits include **terrain-overview.glb**, a distant view of the same terrain within the camera’s range. Each simplified tile keeps the original coordinates at every point along its edges. In Godot and Three.js, full-detail geometry and collision take over as you approach, and the distant surface returns when the detailed tile unloads. The Unity project export includes the same overview and pairs its tiles with the editable terrain. Distant terrain is a visual layer. Terrain and buildings use their detailed meshes for collision. [Flyover and seam tests](../test/terrain.test.mjs)

In a Godot project or exported game, choose **Map** or press **M** to pause the simulation. North is up. Tap a point or enter metres east and north of the white launch diamond. Both players show distance and compass bearing from launch. **Fly here** waits for the terrain and any overlapping city models before placing the camera above the ground, water or roof. If a tile is unavailable, retry or press **Escape** to keep the previous view. Choose **Return to buoy** or press **F** to leave flyover. [Regional city and roof tests](../test/city.test.mjs)

A four-tile seeded export verified that two terrain colliders loaded at launch, four were available during flight, and the scene returned to two at the buoy. The buoy also crossed the submerged seam. A separate Seattle export preserved all 79 building colliders at launch. A sixteen-tile export covers a 4,096 m square in the regional fixture. Streaming beyond this kit, larger-scale water, and native Unity Editor qualification remain open. [Seattle district tests](../test/geographic-environment.test.mjs)

### Weather in city districts

Open **City districts → Use district in a weather scene**, or select a district in **Weather and water**. Studio selects its original terrain and checks that the city scene, city kit, terrain scene and terrain kit are pinned to the project. Manual launch validation checks the hull against the building mesh footprints. Automatic selection prefers clear water near buildings. Courtyards and separated footprint parts keep their open spaces.

The playable Godot project carries the exact combined district GLB, original building footprints and source receipts. The game pack preserves separate elevation and footprint credit. Buildings can block the buoy through their own static collision layer, and water depth and shore planting query the original terrain layer. The terrain is rendered once from the district GLB. [Runtime glTF in Godot](https://docs.godotengine.org/en/stable/tutorials/io/runtime_file_loading_and_saving.html) · [Godot mesh collision](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/import_configuration.html)

The native Seattle rehearsal packaged the district and adjoining tile together. At launch, the district’s 79 building colliders and the terrain beneath the buoy were active. The authored courtyard fixture checked that a launch in open water could fit inside the courtyard, a nearby building blocked a launch through its wall, and the buoy made physical contact with that wall. Large-world water and shoreline flow, cinematic delivery, native Omarchy hardware, and qualification in the other engines remain open. [City weather tests](../test/geographic-environment.test.mjs) · [Seattle source inputs](production-connections.md#environments-and-simulation)

### Cloth and soft-body deformation

Open **Content Studio → Cloth and deformation → Simulate from Library assets**. Pin a static, textured garment GLB and a closed collider GLB with one animation. Both use metres and the same origin, with up to 24,000 vertices each after seam welding. Pose the garment around the body at the first frame you want to simulate. An exported skinned body proxy, including one animated by the Blender motion workflow, can supply the collider. Choose a starting frame and up to 120 intervals at 30 fps. The optional upper attachment band follows the collider's surface as it moves. A band of zero lets the garment drape freely.

The mission records both exact Library versions, file hashes and source rights before dispatch. Blender samples the animated body and prepares the NeDO inputs in temporary storage. The solver then produces an editable Blender scene, Alembic, and an animated GLB when the result fits the playback budget. The private kit includes the prepared inputs, both source version references, and the shared timestamps. You can pin the result and its playback asset through the same Library workflow as a local recipe. [NeDO input format](https://github.com/zhojyu/nedo/blob/d8584335350e9171096d852378e55f47f60b82b8/nedo/scene.py) · [Studio garment verification](../test/nedo.test.mjs)

Allow Build for the **Cloth and Deformation Specialist** in project scope. Draft the Library inputs or a hand-authored project recipe for approval, or start the run under the project’s scoped YOLO setting. The mission shows the input fingerprints, model checkpoint and solver source fingerprint. Studio stages those exact inputs, runs NeDO locally and rejects changed inputs before launching. Download the results privately or select **Pin simulation in Library**. The cache kit records the mission’s delivery reference.

On the Studio host, point `GAMEBRAIN_NEDO_PYTHON` at the Python interpreter in an installed CUDA NeDO environment, `GAMEBRAIN_NEDO_SOURCE` at the NeDO checkout, and `GAMEBRAIN_NEDO_WEIGHTS` at the checkpoint. Set `GAMEBRAIN_NEDO_RECIPES` if you also keep a directory of hand-authored recipes. Use absolute paths and configure Blender through `GAMEBRAIN_BLENDER`. On Omarchy the variables can go in the Studio service’s `studio.env`. The worker stages the checkout’s `infer.py` and Python files under `nedo/` and `examples/`. The interpreter supplies installed Python and CUDA dependencies. GPU kernels are cached under `nedo-cache` in the Studio state directory. [NeDO installation](https://github.com/zhojyu/nedo#installation) · [Omarchy Studio service](../ops/omarchy/gamebrain.service)

Put each recipe under `<recipes>/<project ID>/<recipe-name>/`. Use the project ID from its Studio URL. Put `plan.yaml` at the recipe root. Its `base_config` and optional `sequence` paths are relative to that root and must point inside the recipe. For a recorded garment sequence, include the original `garment.npz` and `body.npz` in the sequence directory. A recipe can contain up to 128 directory entries and 192 MiB of YAML, NPZ, and optional garment GLB data. Include files intended for retention with the private cache. [NeDO scene loader](https://github.com/zhojyu/nedo/blob/d8584335350e9171096d852378e55f47f60b82b8/nedo/scene.py)

Existing simulations can be imported with a matching `rollout.npz` and `metrics.jsonl` plus source credit and rights. For either path, Studio checks the final solver step, triangle topology and bounds, and that the measurement timestamps agree with the rollout. The kit holds the original output, Alembic geometry, and a receipt with file digests, duration, mesh counts, and maxima across the solver checkpoints. Those measurements cover sampled steps. [NeDO output implementation](https://github.com/zhojyu/nedo/blob/d8584335350e9171096d852378e55f47f60b82b8/infer.py) · [Alembic interchange](https://www.alembic.io/)

To keep the authored surface, attach a **Textured garment GLB** during import or put `garment.glb` at the root of a simulation recipe. Export the static garment in the rollout’s first pose, with UVs, embedded textures, and a material on every triangle. The limit is 64 MiB. The garment must match the first-pose positions and oriented triangles. Studio handles different vertex ordering and the split vertices glTF uses at a UV seam. It rejects ambiguous coincident simulation vertices and topology changes.

The editable Blender scene keeps material assignments and packs the imported textures. Both outputs carry UVs and 8-bit vertex colors. The Alembic cache carries named face sets, and the kit includes the exact source GLB. The receipt maps Blender material names to Alembic face-set names for material relinking. [glTF binary assets](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#glb-file-format-specification) · [Blender Alembic export](https://docs.blender.org/UATEST/manual/en/4.5/files/import_export/alembic.html)

The Blender scene rotates the metre-scale Y-up inputs to Z-up, retains garment and soft-body component identifiers, and includes the collider when the source provides one. Shape keys use the original sample times. If the last sample arrives early, Studio uses a finer Alembic frame grid that lands on every source sample, including the original final timestamp. The receipt records both the source and cache frame intervals. To interpolate between cached frames in Blender, enable **Vertex Interpolation** on the imported Mesh Sequence Cache modifier.

When the result shows **Animated glTF included**, unpack `deformation.glb` from the deformation kit and play its `Deformation` animation. The asset embeds the deforming mesh and its imported materials and textures. It uses the recorded times with linear interpolation between positions. The Blender scene and Alembic cache also contain the original collider when supplied. The receipt records the animated GLB’s SHA-256, duration, and morph target count. [glTF weight animation](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#animations)

To reuse the clip, choose **Pin animated glTF** on the pinned deformation run. Studio verifies the saved kit and GLB, then creates a standalone Library version with the original credit and usage rights and a link back to the kit. Repeating the action returns the same version. You can download that version for an engine project or choose **Use in browser build**. With Build allowed for the Vite Browser Build Specialist, Studio preselects the animation and suggests `gamebrain-assets/models/deformation.glb`. Use the path your scene loads. [Browser build assets](#library-assets-in-browser-builds)

The animated GLB budget is 64 recorded samples, four million triangle corners across all morph targets, and up to 112 MiB within the 512 MiB Library kit limit. When a take exceeds that budget or the export fails verification, Studio keeps the Blender scene and Alembic cache and shows the reason on the result. The engine GLB carries baked motion for playback.

On the RTX 4070 Ti SUPER, the released NeDO checkpoint completed two- and five-layer cloth drops and a tetrahedral soft-body drop. The five-layer test had 46,240 simulated triangles. Its maximum reported collider penetration was 3.216 mm across four checkpoints. Blender reopened the exact exported Alembic caches and matched sampled vertices to the original rollout and editable scene. [Verification tests](../test/nedo.test.mjs) · [Exact CUDA rehearsal](production-connections.md#nedo-cuda-rehearsal)

A Windows Studio mission ran the same checkpoint on a GameBrain test skirt with 288 vertices and 528 triangles around a moving collider. It recorded ten samples over 0.30 seconds. The solver reported zero collider penetration and zero dropped collision candidates at its three measured checkpoints. Blender 4.4.3 matched the first and last simulated poses when it reopened both the editable scene and the Alembic cache. [Studio mission verification](../test/nedo.test.mjs)

Godot 4.7.2 imported and played the skirt’s exact downloaded GLB. Three.js r187 loaded that same GLB in Chrome. Both evaluated the original positions at the checked samples and during the final interval, and both imported its two material surfaces, texture, UVs and colors. A separate short fixture verified interpolation across an early final sample. [Godot playback probe](../test/fixtures/nedo-runtime.gd) · [Three.js playback probe](../test/fixtures/nedo-runtime-browser.html)

A disposable Studio imported a textured cloth clip, pinned its animated GLB, and staged it through an approved Vite build. Phone-width Chrome played the result in private review. After acceptance and publication on the local test site, the audience player delivered the same GLB SHA-256. The test also rejected a damaged kit and an attempt to pin through another project. [Studio handoff and release verification](../test/nedo.test.mjs)

### Live garment fitting

In **Content Studio → Cloth and deformation**, simulate pinned Library assets using a nonzero upper attachment band. Choose **Pin simulation in Library**, enter a revision label on the saved run, and choose **Build live fitting**. The private Three.js revision lets you pause the body motion, hide the proxy, change the view, and adjust wind and rain. The cloth follows the saved attachment points and solves stretch, bend, and contact with the moving proxy at 120 Hz. Rain adds mass and damping. Use **Reset fitting** to start the pose again with the current controls.

Use an uncompressed garment GLB of up to 2,500 welded vertices with embedded PNG or JPEG textures, and a closed animated proxy of up to 3,500 welded vertices. The fitting needs at least three attachments and uses the saved 30 Hz body samples. The browser uses a lightweight cloth solver with an approximate contact margin. Cloth self-collision is outside the scope of this preview. The saved CUDA simulation, Alembic cache, and animated glTF remain available on the same run for detailed shots and engine playback.

Use the browser revision’s ZIP export to take the player, original textured GLB, prepared fitting geometry, body motion, and source credits with you. Studio requires the normal revision review before publishing the package for audience play.

Choose **Download Godot fitting project** on the same saved fit to open the editable scene in Godot 4.8. Choose **Editor versions and earlier targets** for 4.7.2. The native project carries the same garment, body samples, and attachments, with controls for wind, rain, view, motion, and reset. Godot imports the garment without mesh compression so the authored vertices can be matched to the fitting. Copy the solver, body, and surface scripts into a game scene to supply your own wind and gravity. The project includes Windows and Linux export presets and a GameBrain worker smoke test. [Godot scene import settings](https://docs.godotengine.org/en/4.7/classes/class_resourceimporterscene.html#class-resourceimporterscene-property-meshes-force-disable-compression) · [Studio fitting verification](../test/nedo.test.mjs)

Choose **Download Unity fitting project** to take the same pinned garment and body samples into Unity 6.7 LTS `6000.7.1f1`. Older projects can still use `6000.7.0f1` or `6000.6.12f1`. Extract the ZIP, open the project in the Editor, choose **GameBrain → Assemble or Open Live Garment**, and press Play. Assembly prepares readable copies of the imported garment surfaces for live deformation and keeps the artist's UVs, colors, and material links. The project includes an Edit Mode suite and a Windows or Linux x64 recipe for Unity **Test then build**. The downloaded source and portable C# solver have been checked. Running the assembled scene, the Unity Edit Mode suite, and desktop players still requires qualification on a licensed Editor host. [Unity 6.6 release](https://unity.com/releases/editor/whats-new/6000.6.12f1) · [Unity mesh access](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/mesh/isreadable) · [Studio fitting verification](../test/nedo.test.mjs)

Choose **Download Unreal 5.9.0 fitting project** or reopen the earlier targets. Build `GameBrainFittingEditor`, run `py AssemblePinnedGameBrainFitting.py`, and play the editable `LiveGarment` map. The import binds the garment's material sections, UVs, and vertex colors to the pinned simulation points and stores the bindings in the map. Studio's Unreal worker assembles the scene before cooking. The source export, C++ solver, and staged worker contract have been checked. Native import, scene playback, and packaged players still need a matching Unreal Editor host. [Epic 5.9 Preview](https://forums.unrealengine.com/t/preview-2-unreal-engine-5-9-preview/2852840) · [Unreal procedural mesh sections](https://dev.epicgames.com/documentation/unreal-engine/API/Plugins/ProceduralMeshComponent/UProceduralMeshComponent/CreateMeshSectio-?application_version=5.8) · [Studio fitting verification](../test/nedo.test.mjs)

### Live cloth on the water

In **Content Studio → Weather and water → Live cloth**, enable **Wear a rain cape** and choose the fabric, width and length. Save the environment, then download the playable Godot project or build a Three.js revision. Press **C** or use **Inspect cape** in the browser for a close view as you steer.

The cape follows its pinned shoulders and reacts to local wind and buoy movement. Rain adds mass and makes the fabric darker. The solver handles stretch, shear, bending, and contact against the operator and deck at a fixed timestep. Both players use the same pinned mesh, collision dimensions and fabric parameters. Canvas, wool and the rain shell respond differently as they soak and dry. [Portable cloth checks](../test/live-cloth.test.mjs) · [Playable environment checks](../test/environment.test.mjs)

Choose **Fitted buoy operator** to use a garment and animated body from a pinned NeDO fitting in the same project. GameBrain sizes and places the fitting on the deck. Cloth contact follows the body and deck. The solver uses airflow and acceleration at the wearer as the buoy moves, rises, and tilts. Rain adds mass as the fabric gets wet. Use **Inspect garment** or press **C** to watch from close range. Saving freezes the exact source and fitting assets so the scene can reopen or rebuild after the original fitting is unpinned. Open the scene in Three.js or Godot, or download the editable Unity or Unreal environment. The same pinned fit can be exported for the current and earlier editor targets. The source archives and portable C# and C++ physics have verification coverage. Editor import, gameplay and packaged players still need matching Unity and Unreal hosts. [Studio fitting and environment verification](../test/nedo.test.mjs) · [Unity guide](../src/environment/unity/README.md) · [Unreal guide](../src/environment/unreal/README.md)

### SOMA motion capture

Motion capture turns a centimeter-scale Kimodo or MotionBricks SOMA BVH into a metric Blender armature with its frame time, joint rotations, and root movement. Library pins the exact BVH and the Blender scene with source, credit, and usage rights. In Blender, the scene carries a named `SOMA Motion` action for use with a compatible armature. [Kimodo output formats](https://research.nvidia.com/labs/sil/projects/kimodo/docs/user_guide/output_formats.html) · [MotionBricks runtime](https://github.com/NVlabs/motionbricks/blob/main/docs/runtime_api.md)

Native Windows Blender 4.4.3 opened Kimodo's standard rest pose with 78 joints including the root wrapper and a one-meter hip height. The official MotionBricks walking evaluation clip reopened with 1,088 frames, 78 joints, and 9.937 meters of hip travel between its first and last frames. The samples were used for internal evaluation. Phone-width Chrome and a separate animated fixture checked source labeling, joint rotation, fractional frame rate, exact private download, and restoration of the Blender scene with its original BVH. [Kimodo standard pose](https://github.com/nv-tlabs/kimodo/blob/e1c219c99b4b94ba48be1fb6a1cbc64ecee4c954/kimodo/assets/skeletons/somaskel77/somaskel77_standard_tpose.bvh) · [MotionBricks walking sample](https://github.com/NVlabs/motionbricks/blob/54fc563aeaaf819a753d72cc9fdc6713989cdd43/assets/motions/soma/locomotion/bs_1d_linear/Neutral_walk_forward_002__A057.bvh) · [Sample terms](https://github.com/NVlabs/motionbricks/blob/54fc563aeaaf819a753d72cc9fdc6713989cdd43/assets/motions/LICENSE.txt) · [Studio test](../test/soma-motion.test.mjs)

### SOMA motion retargeting

The Blender Build Specialist can bake a pinned SOMA clip onto a separately pinned, skinned project rig. An approved mission saves the bone map, both source versions and hashes, and a choice between in-place motion and scaled travel on a parentless target root. The bake maps rotations through each bone's rest orientation and writes one named GLB animation at the original sample rate. Library keeps the rig and motion provenance, including the motion's usage rights. The workflow supports deformation rigs without constraints or drivers and mapped bones that inherit parent rotation. Constraint-driven control rigs and automatic foot locking remain open. [Blender animation export](https://docs.blender.org/manual/en/5.3/addons/scene_gltf2.html) · [Native workflow test](../test/blender-model.test.mjs)

Phone-width Chrome specified a mapping from `Hips` to a differently oriented project bone named `BeaconBone` and submitted it for approval. Windows Blender 4.4.3 exported the selected textured, skinned rig. Godot 4.7.2 played the exact downloaded GLB and measured 0.600 meters of root travel, 45 degrees of bone rotation and 0.066733 seconds across the three samples. The in-place run preserved the turn and removed root travel. Removing the motion pin after approval held the export, and the target `.blend` remained byte-identical. Native Unreal, Unity and Omarchy qualification remain open. [Blender and Godot verification](../test/blender-model.test.mjs) · [Godot Skeleton3D](https://docs.godotengine.org/en/stable/classes/class_skeleton3d.html)

### Local Kimodo motion generation

An approved Kimodo Motion Specialist mission gives the configured local CLI one reviewed prompt, beat lengths, seed and the `Kimodo-SOMA-RP-v1.2` model. It uses the locally cached Hugging Face files and Kimodo’s local text encoder, and requests a single BVH in the standard T-pose. Studio checks the exact frame count, frame rate and SOMA hierarchy before native Blender creates its scene. The checked BVH and Blender scene can be downloaded privately and pinned together with their source mission. The pinned motion can then enter the existing rig retargeting workflow. [Kimodo CLI](https://research.nvidia.com/labs/sil/projects/kimodo/docs/user_guide/cli.html) · [Model card](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1.2)

The CLI rehearsal uses a fixture executable for the generator and native Blender for the BVH conversion. It checks the frozen command and local settings, rejection of incorrect frame counts, private downloads and linking both exact Library files to their approved mission. Phone-width Chrome exercises review and pinning. Live inference with the official checkpoint and its gated text encoder remains open on the owner’s configured host. [Studio verification](../test/kimodo.test.mjs) · [NVIDIA installation requirements](https://research.nvidia.com/labs/sil/projects/kimodo/docs/getting_started/installation.html)

### Local MotionBricks transitions

The MotionBricks Transition Specialist generates a short SOMA motion between the start and target poses selected from exact project-pinned BVH versions. Studio freezes both source versions and times in one scoped Build mission. It checks each pin and source hash before passing the staged files to MotionBricks. The start uses the preceding 0.1 seconds and the target uses the following 0.1 seconds, sampled at 30 fps. The adapter preserves motion from the input Root wrapper when mapping to the model’s Hips root. Studio makes a Blender action and pairs it with the checked BVH for private download, pinning and later rig retargeting. The Library pair records source credit and rights or links back to the mission for the original notes.

On Windows, TensorRT 10.8 and Warp 1.17 ran the official SOMA N1 FP16 model on an RTX 4070 Ti SUPER. A scoped Studio mission used NVIDIA’s walking evaluation sample, generated a 26-frame transition and verified 1.174 meters of horizontal root travel in native Blender 4.4.3. Phone-width Chrome drafted and pinned the motion, and Studio rejected dispatch after the source BVH pin was removed. NVIDIA’s evaluation sample and generated motion stayed local. Live generation on Omarchy and playback of this transition in the target engines remain to be verified. [NVIDIA runtime](https://github.com/NVlabs/motionbricks/blob/54fc563aeaaf819a753d72cc9fdc6713989cdd43/docs/runtime_api.md) · [Studio verification](../test/motionbricks.test.mjs)

### Casting room

Give the character a problem that can change depending on what the player says. For example, “A ferry mechanic hears a loose part before the last crossing. A passenger begs to sail tonight.” For a film, try the same scene twice and decide which line belongs in the cut.

1. With a local text model configured, allow **Plan** for **Local specialist conversations**. Open **Content Studio → Casting room**. To direct an existing actor, open **Live characters → Direct a conversation**. Select a saved design to keep the face and hair.
2. Write the scene. For a new card you can supply an exact name or opening line. On an existing card both are fixed. Approve the ten tasks together, or let the project’s scoped YOLO start them. An agent sees the brief, fixed words, earlier replies, project format and any guides assigned to that agent. The card’s private notes, recordings and physical traits stay out of these requests.
3. The Character Development Specialist, NPC Writer and Dialogue Specialist propose a character and two exchanges. The Narrative & Worlds Lead picks one line and a story check. The Casting Director directs the opening. Costume, makeup and animation turn that into editable choices. The NPC Behavior Engineer pairs two different movements with expressions. The Creative Director suggests a rehearsal. One local model can play all ten roles, or each specialist can use its selected local model. These are text proposals. You judge the actual performance.
4. Choose **Rehearse the conversation**. Try both lines. Without reading the replies, can you tell which one made the character change their mind? **Edit the conversation** lets you change the player’s lines, replies, gestures and expressions. If you brought a look, switch between **Original costume** and **Team costume**. A pinned voice plays on the opening only. The replies use movement and text.
5. Keep the result when ready. A new character, design and conversation save together. An existing card keeps its version and original facts. The private design stores your edited conversation alongside the link back to the team. The GLB and optional Blender scene contain the opening performance. The conversation, recording and card text stay out of both files. If the source card changes, start a new call with its latest version.

Run `node --test test/character-studio.test.mjs`. Use `GAMEBRAIN_TEST_CHROMIUM` for browser coverage and `GAMEBRAIN_TEST_FFMPEG=1` for timing. To exercise the new-character handoff with a locally installed LM Studio model through OpenBot, set `GAMEBRAIN_TEST_CAST_LM_STUDIO` to its identifier and `GAMEBRAIN_TEST_CODEX_EXECUTABLE` to the local executable. The default test uses scripted replies.

### Playable conversation

Try an exchange where a nod would change the meaning of a line. A player asks, “Did anyone else hear that?” In one take the keeper nods. In another she looks away. Keep the words and change the reaction. Which version makes you want to hear the rest?

1. In **Character studio**, choose **Write my own replies** on a card. The card supplies the greeting. Give the player two different lines and try a movement and expression for each answer. Or begin with the [casting team](#casting-room) and edit its proposal. Name your design and save it.
2. Choose **Make this conversation playable** on a saved design. For a film opening, select a recent MP4 cut up to 64 MiB. To start from a finished cut instead, choose **Content Studio → Use in game → Give the next line to the player**. Choose a recent performance. The selected film follows you into the editor.
3. Review the two replies. Enter the title, speaker and opening description that players will see. Explain any important visual action in words. With timed captions, **Read opening** gives the player the full text before they enter the scene. Without captions they can skip the film and rely on your description.
4. Choose a setting and a private revision label. Allow **Build** for **Playable Film Assembly Specialist**. Enable **Test** for **Browser Playtest Specialist** to check both choices, return to the start and keep a report. Or choose **I’ll play both replies**. In mission mode you review the build before it runs. Scoped YOLO starts it directly.
5. Open **Play conversation**. Check both reactions and repeat with motion paused. **Download offline scene** saves a single HTML file that works without Studio or a model connection. A text version stays playable if 3D rendering is unavailable. The game is private until you separately choose to release or share it.

**Give each line a voice.** With local FFmpeg enabled, pin a WAV or MP3 from the Library or [Voice auditions](#character-voice-auditions). Choose a recording under the greeting or either reply. Play each one and check the words against the text. If your opening film already includes the greeting, leave the greeting on **Text only**. Each selected take must be between 0.1 and 12 seconds. Studio checks the pin again during the build.

Try “Meet me by the blue boat.” Pin the actual [Kokoro take](#local-kokoro-cast) from this project. The lips should close on M and B, then narrow and round for “blue.” Step through the first four seconds in Character studio. Saving carries this animation into the GLB and optional Blender scene. Those files do not include the recording.

In the playable scene, each line follows its own audio clock for up to twelve seconds. The player interpolates 24 mouth shapes per second. A recording with local Kokoro timing combines speech sounds and volume. Other recordings and earlier queued scenes use volume alone. **Pause motion** holds the actor still. **Read opening** keeps the character silent until you choose **Enable voice**. **Hear line** plays just that response even when the voice is muted.

The game includes the script, look, gestures, selected recordings as mono audio, and any chosen opening film and captions. The original audio containers, unselected recordings, private card notes and team discussion stay in Studio. Listen for names and background voices before sharing.

Each build belongs to the selected card version, pinned model and exact film. An edit or unpin while building stops a new revision. Finished revisions keep playing independently. [Try it with Mina](../fixtures/film/north-sound/README.md#the-third-ring) · [Character checks](../test/character-studio.test.mjs)

### Character studio

Give a character one look you can recognize in a dialogue box, an engine and a close-up.

**Check lip sync.** Choose a pinned recording, then open **Check lip sync** below the preview. The bars show how far the lips open. Choose a mark and turn on **Close-up**. **Replay 1 second** plays the surrounding sound and movement, then returns to your frame. Use **−1** and **+1** to step through it. Frame 1 starts at zero.

With a timed Kokoro recording, try **Closed** and watch the transition into the next vowel. With an imported track, compare **Open** and **Rest** when available. These marks help you check the take. They do not change it. In a conversation, return to the greeting to see the opening take again.

#### Check the same frame with your team

Open a saved design with its model and voice pinned. Under **Check this take with the team**, choose a question, your engine or Blender, and enter the version and platform you are testing. Use **Draft timing review** to see the assignments before authorizing. With scoped YOLO, **Run timing review** starts the discussion. Both need a local text model and **Plan** for **Local specialist conversations**.

The Lip-Sync Timing Specialist picks a measured frame. The implementation specialist names one thing to compare. Your target specialist proposes a reversible test. The Cinematics & Editorial Lead gives you a playback question. They work from the timing marks, target and earlier replies. Only you see and hear the performance. **Check frame** reopens the same design at the chosen mark without playing it. Changing a pin stops the next handoff.

Try it with a one-frame lip closure. Duplicate the import, then compare the shape at the same time in the source and target. Frame 9 is one third of a second from the start. In the Godot rehearsal, importing on the source clock preserved that brief closure. Other engines need their own checks. [Godot import](https://docs.godotengine.org/en/stable/classes/class_gltfdocument.html#class-gltfdocument-method-generate-scene) · [Three.js clock](https://threejs.org/docs/pages/AnimationMixer.html) · [Unity Animation window](https://docs.unity3d.com/6000.0/Documentation/Manual/animeditor-UsingAnimationEditor.html) · [Unreal Sequencer](https://dev.epicgames.com/documentation/en-us/unreal-engine/sequencer-cinematic-editor-unreal-engine)

#### Let the team measure the import

With a [local Godot worker](../src/godot-runner.mjs) and **Test** access in this project's scope, the target menu also offers **Godot + local test**. Choose it explicitly to include a test in the review. The target you enter describes your intended setup. The result names the actual host build separately. The plain **Godot** option still asks for advice alone.

After the first three specialists agree on a frame and a test, the worker stages the pinned model and Studio's own scripts in a temporary folder. It runs a silent copy through both import rates. Neither the recording nor project scripts go into that folder. The Test Engineer and Cinematics lead get the verified measurements and earlier replies. A missing result, inconsistent measurement or changed pin stops the handoff.

The table shows the team mark and, when different, the frame with the largest change. Choose **Inspect frame** to replay the original with the lead's question. **Shift** marks the largest change when it falls outside the usual speech marks. Both review links also set the starting frame for the editable download.

#### Investigate a changed frame

After the lead replies, choose **Investigate with Godot Specialist**. Start with the largest difference. **Full reading** shows what the worker measured and links back to the frames. Change the target setup or the question to test a different theory. The team still gets the original reading, including the actual host version.

Choose **Check timing reference** to ask for one public page. Check the version yourself before using **Add timing note to sources**. This adds an editable citation and a short explanation. It leaves any earlier notes intact. You can also provide your own source. The public request sends no question, project text or performance data.

For example, a brief mouth closure can fall between samples. The [Godot runtime reference](https://github.com/godotengine/godot/blob/4.8-stable/modules/gltf/doc_classes/GLTFDocument.xml) explains which rate a method uses by default. A different rate could change the pose. One silent run cannot tell you the cause or whether the sound fits.

With the measured handoff, each local reader chooses a check for their own source. Godot chooses an explanation to explore, the fixes specialist selects a reversible test and the reviewer highlights what needs verifying. Studio supplies the frame numbers and percentages. If you change a pin, finish a fresh timing review before continuing. The completed investigation keeps its original reading.

Both Blender specialists, Three.js, Unity and Unreal also offer a [timing reference](../src/engine-timing-reference.mjs) in their own research panel. Each checks one version and topic. If the page changes, open it directly and include the relevant detail.

#### Repeat the import and hear the difference

In the finished investigation, choose **Draft a fresh Godot test**. With scoped YOLO, choose **Repeat the Godot test now**. The same planning and Godot test permissions apply. Studio stages a fresh copy, checks all 96 frames against the first run and reports any change of Godot build. The Test Engineer and Cinematics lead use the result to guide your replay.

Two comparisons answer different questions. The 24 and 30 fps columns show what the import rate changed. The two runs show whether the same rate produced the same readings again. A three-frame table shows the first difference between runs, or the largest original change if both runs agree. The comparison uses rounded percentages and a silent model.

Choose **Inspect frame** or **Check frame**. Switch between **24 fps** and **30 fps** to preview the measured mouth poses on the Studio character. Both versions use the same recording and clock. Try **Replay 1 second** and switch rates as it plays. Closing **Check lip sync** returns to the original poses. Changing the voice or look removes the comparison until you reopen the saved take from the report.

This preview changes the pose tracks only. Saving or downloading the character still uses its original timing. For native playback, open the editable project below.

#### Download a side-by-side comparison

Open a frame from a completed Godot timing review or repeat. Under **Compare side by side offline**, choose **Download comparison**. The HTML opens in a browser and needs no network or model. It carries the saved character’s appearance, pose, measured tracks and the Godot build. Project messages, filenames and the original model file stay out. Anyone who gets the file can view the character.

The download is silent by default. To include the matching voice, select **Include up to four seconds of the pinned recording** before downloading. Only use sound you can share. Studio checks the selected assets again before returning the file.

Try **Close-up** and **Replay 1 second**. Both sides use the same clock. Each amber bar marks a difference in opening or width. The buttons below the timeline jump to the largest change and the team’s original mark when they differ. **Play take** starts at the beginning. Without WebGL 2, use the frame controls and the readings.

#### Rehearse the saved take in Godot

1. Open the team's **Check frame** link, or choose any pinned design. Expand **Rehearse in Godot**. The selected mark follows the review. You can pick a different mark before downloading.
2. **Download Godot project** makes a private copy of the animated model, frame measurements and editable scene. Sound is off by default. To include up to four seconds from the matching pinned recording, check the box. This requires local FFmpeg. The ZIP leaves out card text, dialogue scripts and team messages.
3. Unzip into a new folder, import **project.godot** in Godot 4.8 and press F5. The first screen waits at your mark. Try **Close-up** and step one frame either side. **Play twice** returns to your mark. With a silent gesture, follow the head turn.
4. Gold ticks show where switching the import rate changes the measured mouth. Jump to the largest change, then switch between the two rates. The frame clock stays at 24 fps. Studio shows the saved movement and Godot reads the resulting transforms. Judge the performance yourself. A numerical match alone cannot tell you if the line feels right.

This is a runtime import in an editable local project. It does not change your editor presets or write back to the saved model. The included smoke test checks all 96 frames at the source rate. See [Godot rehearsal controls](../src/cast/godot/README.md) and [audio timing in Godot](https://docs.godotengine.org/en/stable/tutorials/audio/sync_with_audio.html).

#### Design and export a character

1. Open **Team → Live characters**, or **Content Studio → Live characters and 3D designs**. Save a card. Open the card and choose **Character studio**. No model or voice service is required for a silent take.
2. Pick a jacket, headwear and accessory. Try a marigold storm jacket against blue water. Now switch it to midnight. Which version can you recognize on a phone? Open **Face and hair** for the features you want. Drag the character or use **Turn** to inspect the silhouette.
3. Play a listening turn, a nod or a search. Scrub the 96 frames and try three lights. **Transparent PNG** captures that view at 1024 × 1024 for a portrait or icon. The light and angle on this monitor affect the still. The game model comes with its own four-second gesture, independent of the preview angle.
4. If you want speech, [audition a line](#character-voice-auditions) and pin your preferred MP3 or WAV. Choose it under **Performance**. FFmpeg reads the first four seconds on the host. A pinned Kokoro take with timing from this project shapes the lips at 24 fps. For other recordings, the mouth follows volume. Use isolated dialogue so background sounds won’t open the mouth.
5. Name the design and choose **Save and pin design**. Studio adds an animated upper body to the private Library. The GLB includes the mesh, materials and animation tracks. Keep the recording separately. Add the file to an engine that reads animated glTF, or download the PNG for a 2D portrait. The model has no full-body skeleton. When importing a talking take, use 24 fps to preserve short closures. [Godot import example](../fixtures/film/north-sound/README.md#show-the-person-behind-the-call)
6. For an editable set, configure local Blender and allow **Render** for **Blender Camera and Shots** in Missions. Choose **GLB and editable Blender scene**. Switch from **Close** to **Portrait** to see what the jacket reveals about the role. **Profile** gives the actor room to look toward someone off screen. Draft the screen test or run it under scoped YOLO. The result is a silent 96-frame shot. Use a 24 fps cut and add the original recording at zero for a talking close-up.

Saved designs retain their card version. A new card edit stays separate. Opening a saved design and changing a control creates a working copy. A save with the same inputs reuses that design. When an old recording is unpinned the GLB retains its movement, and the editor warns before you make a silent copy. A new design does not change a released game, a live character or a movie.

Generated Blender scenes clear the factory file browser’s initial folder and turn off the filename stamp. Check any files you edit or import before sharing, including their metadata.

Schema 108 adds private character designs. Before opening an existing Studio, keep a stopped backup of the database and managed assets with the previous app. For rollback restore that backup into a fresh directory with that app. Set aside any work made after the backup. [Migration, recovery and engine checks](../test/character-studio.test.mjs) · [North Sound exercise](../fixtures/film/north-sound/README.md)

### Voice takes and narration

#### Character voice auditions

A character’s delivery can change whether a scene has room for a reply. In **Content Studio → Voice auditions**, try “Three boats out. I count two lights.” Give Mina three seconds to alert the rescue crew without worrying them. A character, an intention and one line work for either a film or a game. The Voice Specialist, Dialogue Performance Director, Casting Director and Audio & Performance Lead also link to this room from Team.

In **Team → Live characters**, open a saved card. **Audition greeting** or **Audition fallback** brings only the saved name and chosen line into the brief. An altered or outdated character version cannot start a new mission. A change before approval requires a fresh draft. An approved rehearsal keeps the reviewed snapshot. The performance and project decisions stay separate from public dialogue.

1. Set up [local voice takes](../README.md) and local specialist conversations. Allow **Plan** for those conversations and **Render** for the Voice and Narration Specialist. Choose US or UK English, up to 420 characters and a window of 0.5–60 seconds. Approve the five tasks together in Mission mode. Scoped YOLO can start this local rehearsal immediately.
2. The Voice Specialist chooses the first delivery. The Dialogue Performance Director changes one setting. With Kokoro, compare two paces. With eSpeak NG, the team can also change pitch or spacing. Both readings use the same local voice and words. The worker decodes both private MP3s into mono at 44,100 Hz. The waveforms share a time scale. Each dotted mark is your deadline. The Audio & Performance Lead sees the settings and measured times, then suggests a listening test. Only the listener can judge the acting.
3. Play A and B. Restart either to hear the whole line again. Under **Use take**, pin the MP3 to Library for a cut or try another line with the same settings. To tell the project team why you chose that delivery, save a project decision. Only the name, local direction, audition reference and reason go into that decision. A new line or saved direction does not replace an existing recording.
4. **Download offline comparison** writes one HTML file with both recordings, the line, local voice, settings, waveforms and timing. Share it only if those may travel together. It excludes the project, character label, private acting note, agent replies and local paths. The character’s spoken words are audible and printed in the file.

**Voice the scene.** Open a saved [character conversation](#playable-conversation) and choose **Voice the scene**. Listen to an earlier project audition. The voice worker can apply one reading’s voice and settings to the two replies and, optionally, the greeting. Skip the greeting when it is already in the opening film. You need Render for the Voice and Narration Specialist. Reusing a completed audition works without running the model again.

In the mission, choose **Hear the lines**. Compare the replies to the player’s two choices. Uncheck any lines that need another take. **Pin and open conversation** saves just the checked recordings and selects them in the editor. You can still change the take or choose **Text only** before you build. Reopening the same recordings reuses their pinned versions.

These are timing sketches. A person can [record the final performance](#record-your-own-voice). Using ElevenLabs remains a separate reviewed mission. No cloud voice, voice cloning or account credits are involved in the local audition.

#### Local Kokoro cast

To try the same voice in a film and a game, choose **Sarah (US) · Kokoro** in Voice auditions and try the line above. Listen to both takes. Keep one for the film, then open **Voice the scene** on a saved conversation and choose that take for the replies. The same eight US and UK English voices are available in **Voice takes**, **Library script** and **Write and narrate from a Canvas brief**. Only auditions need a text model to choose the delivery. A plain voice take works without one.

**Studio host setup** · Use FFmpeg with libmp3lame, FFprobe and an isolated Python 3.12 environment. Install [kokoro-onnx 0.6.1](https://pypi.org/project/kokoro-onnx/0.6.1/) there. The CPU rehearsal uses NumPy 2.5.5, ONNX Runtime 1.32.0, espeakng-loader 0.2.4 and phonemizer 3.6.0. In a separate model folder put `kokoro-v1.0.int8.onnx` and `voices-v1.0.bin` from the [ONNX voice pack](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1). Choose those two English v1.0 files. No model, tool or voice is fetched by the running Studio. [Model card](https://huggingface.co/hexgrad/Kokoro-82M)

Set `GAMEBRAIN_KOKORO_PYTHON` to the environment’s absolute Python executable path and `GAMEBRAIN_KOKORO_MODEL_DIR` to the absolute folder containing both files. [Omarchy example](../ops/omarchy/studio.env.example). Restart Studio after changing its environment. The [local worker](../src/voice/kokoro.py) checks both files by size and SHA-256 before loading. If the voices are missing from the selector, run the configured interpreter with `-I -B -X utf8 src/voice/kokoro.py "/absolute/model/folder" check` from the repository. Expect a JSON version of `0.6.1`. A failed take stays local. It never switches to ElevenLabs.

The local worker derives mouth cues for up to twelve seconds from the same synthesis as the audio. A new delivery can differ slightly even when the text and settings match. Pin the exact recording you want to keep. During a move, restore the voice environment and model pack separately from Studio’s database and managed recordings.

#### Record your own voice

Open **Content Studio → Record voice** to make a standalone take. From a cut, open **Narration → Record voice for this cut** to read its saved captions and watch the most recent render on mute. The preview may predate timeline changes. A cut without a preview can still show caption cues. Paste a script or add performance notes for this session.

1. Open Studio on localhost or use the private HTTPS address from your phone. Use a browser with microphone and Web Audio worklet support.
2. Press **Record** and grant microphone access if prompted. The optional three-second count-in stays out of the WAV. **Cancel** during the countdown or **Stop** during recording releases the microphone. Hiding the page stops capture. Record up to three takes of three minutes each.
3. Switch takes to audition them. The waveform shows high peaks in red. Adjust **In** and **Out** in seconds. Playback, download and saving use the selection, which must be at least 0.1 seconds long. With a muted render enabled, the picture starts from zero when you play the selection, just as narration does in a cut.
4. **Download WAV** keeps a local copy. **Save to Library** sends only the selected mono PCM audio and title to the Studio host and pins the version to this project. **Save and use as narration** also selects it on this cut, retaining any previous take in Library. If the timeline changed, save separately and reopen the cut. A regular render stops at the end of the picture. Use [Direct two cuts](#direct-two-cuts) to arrange the footage around a longer recording.

Leaving the page clears unsaved takes, trimmed ends and script notes. Save any work you want to keep. Microphone recording requires no voice provider or model. Rendering, Whisper and specialist work still use the project’s own mission settings.

The Windows Chrome test uses a synthetic microphone. Run `node --test test/voice-recording.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM` set to the browser executable and `GAMEBRAIN_TEST_FFMPEG=1`. It compares the trimmed local WAV to the exact Library bytes and renders the selected take. On 2026-12-12 an Ubuntu WSL Firefox rehearsal used a synthetic Web Audio stream. The initial mix with FFmpeg 6.1.1 stopped at the end of a short voice take. Aligning frame sizes and padding each input restored the full soundtrack. A regression test checks the original sound near the last frame. Physical microphone, phone and native Omarchy checks remain open.

#### Generated takes

On December 5, 2026, native eSpeak NG 1.51 and FFmpeg on Ubuntu under WSL rendered an approved script into a checked private MP3. Windows and Linux tests sent an ElevenLabs-shaped request to a fixture and verified that Scoped YOLO still required separate approval before any request. The returned MP3 was decoded and checked before Studio offered playback. Both paths checked project isolation, byte-range access, and an idempotent Library pin of the same bytes. The tests cleared the timeline selection after drafting, then decoded the finished revision to confirm the approved take remained audible in the cut. Live ElevenLabs generation and native Omarchy desktop acceptance remain open. [eSpeak NG options](https://github.com/espeak-ng/espeak-ng/blob/master/src/espeak-ng.1.ronn) · [ElevenLabs speech API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert)

### Library script to narrated cut

On December 5, 2026, an authenticated Studio rehearsal on Ubuntu under WSL took a real local Qwen Screenwriter handoff through a pinned Markdown script, an approved eSpeak NG take, and a native FFmpeg cut. The studio verified the exact script text and source hash, retained the take as private MP3 audio, and exposed its voice mission from Library. The cut decoded with narration from that audio version and entered private revision review with publication pending acceptance. Automated tests reject cross-project and mixed source selections, preserve the reviewed script when a later version is pinned, and reject removed or modified versions before synthesis. Live ElevenLabs use and native Omarchy desktop acceptance remain open. [Voice workflow tests](../test/voice.test.mjs)

A saved cut can now draft one mission for the pinned Library script, selected voice, and saved timeline. FFmpeg verifies the exact MP3 produced by the preceding voice task and saves the finished cut as a private revision. If the recording exceeds the timeline, the mission keeps the take available for review and stops the render. Phone-width Windows Chrome drafted the sequence, and native eSpeak NG and FFmpeg on Ubuntu WSL ran it through revision review and publication in local Discover. The test changed the live trim and removed the live caption track after drafting, then verified the released bytes against the original narrated cut. The ElevenLabs test used provider fixtures and required explicit credit and script-transfer approval. [Narrated mission verification](../test/voice.test.mjs)

#### Canvas brief to narrated cut

One Content Studio mission can send a selected Canvas brief and saved cut duration to the Screenwriter, record the resulting script with Kokoro or eSpeak NG, and render the verified take with FFmpeg. The mission retains the brief, exact spoken lines, script hash, voice take and resulting private revision. The Screenwriter's lines remain available as a versioned Library handoff when the creator saves them. To use ElevenLabs, first save the script and draft a separate take or cut with the selected text and credit approval.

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
- **iOS.** A mapped Mac worker can test startup on iOS Simulator and prepare an unsigned device archive from a shared Xcode scheme or a Godot project. Studio can match an exported signed IPA to the SHA-256 of a processed App Store Connect upload and check its exact public TestFlight or App Store destination. Live Apple distribution, device signing and on-device verification remain open. [Simulator builds](#mapped-ios-simulator-builds) · [Godot archive](#mapped-godot-ios-archives) · [iOS release evidence](#ios-release-evidence)
- **Android.** A Godot mission can build a signed debug APK and verify emulator startup. Creators can review and publish a standalone signed release APK from any engine as an exact Discover download. Studio verifies signed Android App Bundles for private review and can confirm a matching Google Play production release before adding its storefront. Physical-device qualification, engine-specific release exports and an authorized Google Play test remain open. [Direct APK evidence](#direct-android-apk-downloads) · [Android upload bundle evidence](#signed-android-upload-bundles) · [Google Play production evidence](#google-play-production-evidence)
- **Other stores, consoles and direct distribution.** Accept creator-owned official destinations and record release metadata. Add packaging or publishing connectors by platform and qualify each with the appropriate access. Track what is playable, requires installation, or links to another service.
- **Film and content.** Support watch or screening destinations plus representative delivery packages. Track variants, cuts, captions, credits, rights, accessibility information and promotion assets by accepted revision.

## Release acceptance

Demonstrate an approved or scoped automatic mission, at least two specialist handoffs, review of the exact revision, a meaningful improvement after feedback, an explicit release decision and a marketing asset tied to that release. The public flow must show the game or content, the creator, the correct destination, and a version-aware way to respond. Capability claims require evidence from real tools or destinations.

### Steam review

In a private game project, open **Marketing → Steam review**. Start before you have a build. Leave unknowns blank. **Try a fictional example** fills a new draft with an idea about a night tram. Replace all practice text with your own evidence. Saving does not contact Steam. The private JSON includes your entries, internal notes and available file paths. Keep it with the project.

1. **Promise** records the intended feeling, three distinctive player actions, a source snapshot, the store promise and version of the store art or trailer. For example, give a tester the promise, watch their first attempt and ask which action they remember.
2. **Content** keeps groups with a shared origin, permission and use. Distinguish original work, internal assistance, AI-assisted content players receive and output generated during play. Include localized text and voices. Only the proposed descriptions and live safeguards appear in the AI draft. The current [Steamworks Content Survey](https://partner.steamgames.com/doc/gettingstarted/contentsurvey) covers other subjects too. Check terms with the publisher. Entering a license note grants no rights.
3. For live generation, describe input and output checks, how to report problems and what the player gets when the service is offline or at its limit. Enter daily players, requests per player, cost per thousand requests and a daily budget. Studio compares the unrounded modeled cost with the budget and rounds the display up to a cent. This arithmetic runs offline. Enforce and test real limits in the game and provider separately.
4. **Build** describes one depot of the game or [demo](https://partner.steamgames.com/doc/store/application/demos). Enter the intended package, app, depot, build, manifest and branch. Choose an accepted revision. In an authorized environment, [check the installation](#steam-install-checks) and save the review again. The launch target and reviewed files come from the build. Only matching install records apply. Access through the correct package is a separate check.
5. For a demo, list the intended paths and excluded fragments before comparing. Studio flags unplanned and missing paths and case-insensitive matches to those fragments. **Compare a local demo folder** reads the chosen folder inside the browser. It compares the paths and sizes and, where available in a secure context, hashes regular files up to 64 MiB each and 256 MiB total. The browser may omit hidden items or follow links. Use an isolated folder you control. These checks cannot inspect a compiled game or the contents of a pack. Check export rules and inspect what ships inside, including later chapters.
6. **Review** shows the next gap and the complete list. Prepare a question for Steam, Packaging, Publishing and Store Copy. Only a summary goes into the editable draft. Sending is a separate choice.
7. On the latest record with a matching installation check, log a [clean Steam launch and an upgrade](https://partner.steamgames.com/doc/store/testing) as separate attempts. Preserve unsuccessful tests. An observation records what the tester reports. It cannot verify an account, approve a release or clear moderation. A new review keeps prior test notes on the original version. A new installation record can require saving again.

Run `node --test --test-concurrency=1 test/steam-review.test.mjs test/marketing.test.mjs` with `GAMEBRAIN_TEST_CHROMIUM`. The Steam library and beta identifiers in these tests are fixtures. No private client or public page changes.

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

#### Play Between Floors offline

Try an original two-ending film before you create a project. With Node 24, the repository dependencies, Chrome or Chromium, FFmpeg with libx264 and ffprobe available, set `GAMEBRAIN_TEST_CHROMIUM` to the browser executable and run `node fixtures/film/between-floors/render.mjs "Between Floors"`. Use a new output folder. The [renderer](../fixtures/film/between-floors/render.mjs) draws [three animated shots](../fixtures/film/between-floors/scene.js), synthesizes their sound and passes them through Studio’s playable film assembler. It leaves your Studio database and Library alone.

Open `Between Floors/index.html`. Ring the bell in the last five seconds of the lift ride. Start over and leave the controls untouched. Watch what changes beyond the doors. Then enable **Give me unlimited time to choose** and wait for the lift to stop. Does having more time change your decision? Keep the HTML, player script and media directory together when moving the film.

#### Take a team proposal into the film editor

For a first preview, [rehearse without footage](#rehearse-a-playable-idea-without-footage). Once you have recorded scenes, [compare two sound timings](#compare-sound-in-a-scene) in the editor.

1. In Canvas, save a brief with two outcomes. For example, “The elevator stalls. Ring the bell to see sunrise or wait for the doors to reveal a moonlit platform.”
2. Choose **Plan with the team → Playable film**. Keep the default comparison and planning focus. You can edit the question, choose specialists and [let the lead assign the work](#let-a-lead-assign-the-work) or collect independent replies.
3. Compare **Pause for input** with **Keep the scene moving**. Look for the same two outcomes in both proposals. Check which one, if any, happens without input. Choose a proposal, then follow **Open in playable film editor** in the chosen mission. You can inspect the proposal without starting that mission.
4. For a new film, the opening and two destinations are already filled in. A suggested automatic path starts with an editable five-second timer. If both actions require a button, playback pauses for a decision until you choose a timed path. For an existing film, you keep your saved scenes and see the proposed paths alongside them. Opening a proposal never saves it.
5. Edit and **Save draft**. You can save before adding footage. When you bring a finished render back, choose the scene it belongs to. Select a clip for every scene, save again and rehearse. Try both paths. If waiting should reveal moonlight, run once without touching the controls.

Studio keeps the brief or excerpt, the chosen proposal and a link to the team with the private draft. Saving another proposal changes this reference. You can remove the link on save and keep the film. A screening retains the comparison for its exact draft. The player and ZIP include the scene titles and choice labels you saved. Review those words before sharing. Private plan metadata stays in Studio.

Studio compares the opening title, the actions and their destinations. It also checks which path follows silence and whether the picture holds or keeps moving. It cannot tell from a title whether a clip shows the right outcome. Watch the cut before accepting a revision.

On December 13, 2026, one local Qwen 2.5 7B model took five turns through the embedded OpenBot transport under Ubuntu WSL. For *The Lift*, the Main Studio Agent recommended pausing. The rehearsal selected the other option, kept the team's labels and paired the three scenes with original demo footage rendered by FFmpeg. With three seconds to choose during playback, ringing the bell led to sunrise and no input to the moonlit platform. Both paths played offline in Chrome at 375 and 1280 CSS pixels. This was a private test with synthetic material. [Guided team tests](../test/creative-guide.test.mjs) and [timed screening tests](../test/playable-film.test.mjs) exercise the same handoff.

#### Try the paths in a private revision

For a playable film started with **Explore this idea**, return to **Idea and team**. Under the proposal you chose, Studio shows which draft you can edit and how many scenes still need footage. Rehearse a complete draft or choose **Try the paths** for the latest private revision made from that plan. **Earlier versions of this plan** lists up to five previous versions. A newer draft, another plan or an unrelated revision never replaces the footage inside a saved version.

Try the lift scene three ways. Ring the bell, start over and press **Wait**, then start over again and leave the controls untouched. Keep the timer enabled for the last run. Did the viewer get a fair chance to ring before the doors opened?

For a held frame in a newly built Studio player, a button handled before the countdown expires wins. At or after expiry, the automatic path wins even between timer updates. With choices on a moving clip, the last valid selection before the end counts. A later press cannot replace it while the end event is waiting. A control from an earlier visit cannot change the current decision. **Give me unlimited time to choose** removes the timer. Rebuild a new revision to use these rules in an older export.

**All paths** lists the actual choices in this version. New Studio players count each distinct transition once when the destination starts playing. A last-second change of mind counts only the final selection. A button and the automatic path count separately. The count lasts for this page. You can replay freely without saving anything or affecting QA.

**Note this path** opens the before and after clips for that exact transition. Write what you noticed and select **Save outcome note**. For a timing problem, choose **Choice and timing** to involve the Gameplay Designer and Playability Specialist. They receive your observation and saved path details. They cannot watch or hear the footage. Check the proposed change against the full playback before accepting it.

Schema 88 keeps the revision, selected proposal and draft version together in Studio. Before upgrading, stop Studio and [back up the database and managed assets](../README.md#back-up-and-restore-studio). Older screenings recover links from their saved assembly instructions. Older direct revisions without that record stay unlinked. Older player files keep their original behavior and can still be reviewed manually. To roll back, restore the pre-upgrade backup with the matching application.

Run `node --test --test-name-pattern="one idea follows|timed choices preserve" test/creative-guide.test.mjs test/playable-film.test.mjs` with `GAMEBRAIN_TEST_FFMPEG=1` and `GAMEBRAIN_TEST_CHROMIUM` set to your browser executable. The [creator test](../test/creative-guide.test.mjs) uses three generated clips and tones. Set `GAMEBRAIN_TEST_PATHS_OPENBOT` to an installed Ollama model name for live planning. The [screening test](../test/playable-film.test.mjs) also restores a schema 87 copy and checks which links can be recovered.

#### Invite a viewer to try a choice

**First viewer** on a playable revision opens a private screening. Try it with [a choice you wrote](#create-a-choice-before-filming) or one the team proposed. A viewer might say “I was reading the second option when the train pulled away.” Find out whether they pressed **Stay outside** or the film chose it for them.

1. Review the whole saved revision, including every ending, sound and caption. Choose **Create single-use link**. The first person to start can play this version for up to 15 minutes from creation. Share the link privately. A loopback link works on this computer only. Keep Studio signed in. **End screening** stops further access through the link. Someone can keep media they already received.
2. The viewer chooses **Start screening**, plays the film and selects **Finish viewing**. They can share a reaction and a short note, with or without a path, or leave without submitting. When supported by the player, the form offers paths whose destination began playing. The viewer must opt in to include one. A button and a timeout stay distinct even if both start the same clip.
3. Return to **First viewer** on that revision. **Review this choice** opens the before and after clips for the reported path. Replay the full film with the timer on. Can you read both options before the cut? Without a shared path, start with the opening. Studio will keep the note without guessing a scene.
4. Write your own direction and choose **Save my direction**. For example, “Hold the last frame long enough to read both options. Keep the train leaving if no one acts.” This posts your words and the exact path on Canvas. The viewer’s original quote stays in the private review. Choose **Choice and timing** to involve the Gameplay Designer and Playability Specialist, then review the mission or use your existing Scoped YOLO permissions.
5. Choose **Reopen your direction** on the response. The latest completed team review appears beside it. Read the individual replies and, if you requested two proposals, the Main Studio Agent’s recommendation and tradeoff. You choose what to try. Text specialists work from your direction and path details. Verify the result in playback.

An invitation identifies a session. A response records what a viewer reported. Neither establishes that two people participated or that a revision passed QA. The offline ZIP plays independently and sends no responses to Studio.

Schema 97 adds private response records with links to the original revision and any direction you save. Stop Studio and back up the database with managed assets before upgrading. For rollback preserve later work and restore the earlier backup with its matching app in a separate location. [Invite lifetime and upgrade checks](../test/film-feedback.test.mjs) · [Two screenings, specialist handoffs and relocated restore](../test/creative-guide.test.mjs)

#### Try a hold on a private copy

The team might suggest holding the last frame so a viewer can finish reading. Try that idea before committing to a new edit.

1. Open the saved outcome note on a timed choice. Expand **Try a hold on a private copy** and choose **2 to 30 whole seconds**. For a moving shot, Studio suggests three seconds after the shot ends. If there is already a hold, pick a different duration.
2. Choose **Compare timing**. Studio copies the screened revision, including media and the original player, and changes only that scene’s countdown. Budget space for a second copy of the film. The current draft stays intact. Repeating the same duration on that note reopens the saved comparison.
3. Switch between **Original** and **Copy**. Each starts at the beginning. Try the same action, then let the timer run out on each version. Keep unlimited time off for the timed check. Listen to the silence while the frame holds. Does the extra reading time help enough to justify the pause?
4. Choose **Invite a viewer to the copy** to open its private screening. After a response, choose **Return to comparison**. If the original report was about waiting, the comparison shows the latest reaction to waiting on this path in the copy. Button choices, other paths and notes without a path remain in their own review. Each viewer’s words stay there.
5. Record your observation and verdict. The comparison saves your preference. Release review is separate. You can still return to either film.

[Browser rehearsal and relocated recovery](../test/creative-guide.test.mjs) · [Direct review and timing checks](../test/playable-film.test.mjs)

#### Learn from a comparison and export your choice

1. Replay the original and the revision. On a playable film, try pressing a button once and then wait without touching anything. Even if both reach the same shot, ask yourself whether you had time to read the choices. Keep the two observations separate. A five-second window during a three-second shot gives you at most three seconds. A hold starts when the shot ends.
2. Record your verdict. If you prefer one version, check its label and short ID beside the download. Studio offers the files that version has available. A tie or an inconclusive result leaves the choice open.
3. For a browser game or playable film, extract the ZIP with its folders intact. The film includes every ending. For a standalone film, keep the video and any VTT captions together. A packaged engine build may also offer its own download. Downloading leaves the review and release decisions unchanged.
4. For a saved film path, open **Ask the team about this choice**. Pick either version and edit the question. The Editor considers the cut and the Playability Specialist suggests how to test the decision time. The team reads your message and the saved path and timing descriptions. It cannot watch the footage. The comparison question, private verdict and viewer reports stay out of this discussion unless you include them yourself.
5. With local planning configured, draft the discussion and approve the mission, or use your existing scoped YOLO settings. Follow the handoffs on Canvas. Edit a suggested direction and save it as a note on the version and action you discussed. You can return to that note after reopening the project. Saving a note leaves the cut intact.

[Browser and download tests](../test/creative-guide.test.mjs) · [Choice and export checks](../test/film-feedback.test.mjs)

Choose **Continue with preferred revision → Rehearse this release** to [try the listing and check the promotion](#rehearse-a-release-in-private) on the same version.

#### Make waiting a choice

A button labeled “Wait” still requires a click. To give silence a consequence, open **Content Studio → Playable film**, add the choices and set each destination. Under **If the viewer does nothing**, select the choice that should happen automatically. Set the decision time to 2–30 whole seconds. Leave **Wait for a decision** selected for ordinary branching.

| Timing | When the buttons appear | What happens when the viewer chooses |
| --- | --- | --- |
| Hold the last frame | When playback ends | The next scene starts immediately. With no input, the timer runs out on the still frame. |
| Keep the scene moving | In the last seconds of the shot, or from the start of a shorter clip | The viewer can change their selection until the cut. The next scene starts when playback ends. |

**Give me unlimited time to choose** turns timers off for the viewer. Every path still has a button. Moving choices follow playback, including pause. A hidden tab interrupts the hold and returning starts a fresh countdown. A film cannot screen with an automatic loop. The Screenwriter and Film Director can propose new labels for timed films while the saved destinations and timing stay locked.

For example, let ringing the bell reveal sunrise and waiting reveal a moonlit platform. Rehearse the same footage twice, changing only the timing mode. For each version, ring once and start over. Leave the controls untouched on the second run. Check that each route reaches the intended ending and that the change happens at the right moment.

#### Review an outcome with the team

In a private playable film, open **Review outcomes**. Pick the path you took. Choosing a button and letting its timer run out can reach the same footage. Select **No input** to review the automatic transition. Watch the clips, then replay the full film to judge the cut. **Save outcome note** keeps your observation on that revision in Canvas. Saving alone starts no work.

1. Choose **Picture and edit**, **Choice and timing** or **Sound and dialogue**. The Cinematics & Editorial Lead assigns two specialists. They read your observation and the saved path. Only you can judge what you see and hear. In mission mode review the plan before authorizing it. Scoped YOLO starts the requested discussion within the project scope.
2. For sound, try a chime as a moonlit platform appears. Set the later cue to `0.200` seconds. Ask the Main Studio Agent for two proposals. Both play the same chime. On the cut, the sound can tie the image to the choice. A short delay gives the image time to register. Listen for which version makes the consequence clearer.
3. Follow **Edit sound** when the source cut is available. Check its current contents, adjust the cue and render again. Use **Open current draft with note** and select the new render for that scene. Create a private revision and choose **Compare with original outcome**. Select the corresponding path explicitly, even when scene names match.
4. Use **Replay baseline** and **Replay candidate**. Check the full films with the same input. Record what improved and which version you prefer. The original remains available. Review, screening and publication still have their own steps.

On December 13, 2026, a Windows Chrome test at 375 CSS pixels exercised both replay controls. A separate Ubuntu WSL rehearsal of *The Lift* used four roles on one local Qwen 2.5 7B model through OpenBot. After restoring the private test Studio in another directory, decoding both rendered files confirmed the change in chime timing. These tests used original demo material.

Stop Studio and back up its database and managed assets before upgrading. Schema 79 adds two tables for outcome notes and comparison links. To return to the previous version, restore the pre-upgrade backup together with its assets in a separate directory. Keep any later edits for reconciliation.

#### Compare two sets of viewer choices

In **Content Studio → Playable film**, save at least three scenes with finished cuts. Choose an opening, describe the decision the viewer faces and draft a film team mission. To keep existing paths, set each destination before saving, leave the buttons blank if needed and lock the destinations. A locked film needs two reachable endings. Enable **Plan** for local specialist conversations to run the mission.

The Screenwriter proposes actions. The Film Director independently proposes dialogue. The Creative Director compares both and recommends one. They work from scene titles and caption excerpts, so rehearse the result against the footage. Compare A and B, then open either for editing. Only **Save draft** changes the film. If the saved scenes change, request a fresh comparison. The process is optional for interactive work. A standalone film can go directly from a finished cut to review.

#### Private draft rehearsals

On December 6, 2026, phone-width Windows Chrome opened a rehearsal of the saved draft of *The Last Relay* in a separate tab and kept an unsaved title edit open. Both paths played their assigned renders and captions through their endings. The rehearsal used the same player as the exported film and left the revision list and browser build storage untouched. HTTP tests on Windows and Ubuntu WSL covered incomplete and stale drafts, signed-out access, cross-project media isolation and a changed source clip. [Draft rehearsal verification](../test/playable-film.test.mjs)

#### Playable film browser checks

For every timed scene, Browser QA checks each button and performs a separate pass with no choice input. It observes the end of the clip and the actual switch to the next scene. For a moving choice it seeks around the choice window and verifies that selecting a path while paused cannot start the next scene early. Timed checks retain the source, destination, mode and duration so a changed timer cannot stand in for a failed check. [Timed screening and retest cases](../test/playable-film.test.mjs)

Browser QA can draft a mission against the saved browser build for a playable film revision. It checks that every scene starts playing and loads its assigned captions, then seeks near the end to exercise each choice and the restart control on each ending. The report names the scenes and choices covered, records the first unfinished check and keeps a private final frame. A failed report can become a Workbench finding and link to a later playable film retest. Full screenings and release acceptance remain creator actions.

In Windows Chrome at phone width, *The Last Relay* passed all seven checks across three scenes, two authored choices and both restart controls. An intentionally misrouted choice failed against a separately saved revision. Studio recorded the finding and linked it to a passing retest on the corrected revision. The route checks also covered project isolation, required mission approval and prevention of film checks on an ordinary browser build. [Playable film QA rehearsal](../test/playable-film.test.mjs)

On December 6, 2026, the same phone-width rehearsal opened the film editor from the finding and saved a new private revision with the two destinations swapped. The revision passed its own screening and failed the finding's replay because the original choice reached a different ending. A legacy report containing only the written check produced the same failure. Restoring the destinations in the editor returned to the finding with the corrected revision selected. Its approved retest passed all seven checks and kept the original check in the report. [Finding-to-retest verification](../test/playable-film.test.mjs)

#### Assembly and screening in one mission

In **Playable film → Screen saved film**, choose a revision label and browser profile. The mission shows the saved scene graph, exact renders and captions. Allow Build for the Playable Film Assembly Specialist and Test for the Browser Playtest Specialist. The creator can approve both steps together or start them in Scoped YOLO. Assembly verifies the original renders and saves a private revision. Browser Playtest screens the exact package. A failed browser check can create a Workbench finding, and a passing report on that revision is required alongside creator acceptance before Discover publication.

From the finding, **Retest saved film** assembles the corrected draft and replays the original check on the original profile. The mission reports to the same Workbench finding. The linked revision requires a pass tied to that baseline and to its packaged manifest before publication. If the creator intends to change the story, they can start a fresh screening from the film editor.

On December 6, 2026, phone-width Chrome on Windows and Ubuntu replayed a finding from a deliberately misrouted choice in *The Last Relay*. A changed ending passed its own screening and failed to preserve the original check, so the linked revision stayed private. The corrected assembly passed all seven checks, retained both retests under the original finding, and played the expected ending in a signed-out session after separate acceptance and publication. The public export omitted the private finding and report IDs. [Screening regression](../test/playable-film.test.mjs) · [Ubuntu verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47716220489)

On December 6, 2026, Windows and Ubuntu used native FFmpeg and phone-width Chrome to assemble and screen *The Last Relay*. The approved mission used the original branches after the creator saved a changed draft, passed all seven scene and choice checks, and published the reviewed revision to the test catalog. A deliberately misrouted choice kept its revision private and automatically opened a Workbench finding. Changed render bytes stopped assembly before review. Windows passed 147 checks with 38 environment-dependent skips. Ubuntu passed all 15 focused checks. Native Omarchy and a physical phone remain open. [Screening regression](../test/playable-film.test.mjs) · [Ubuntu verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47715525320)

### Local Studio and discovery check

On 2026-12-05, the browser displayed the original playable *Weather Signal* and the three-second *No Light on Channel Five* film in the same catalog. A test visitor's note on the opening tuning step was saved against game revision 0.1. The separately built 0.2 added a channel-lock announcement and wrong-channel guidance. Browser QA checked both messages and restored the signal with three pulses. Recording acceptance and clicking Publish promoted 0.2, while the 0.1 release link still opened the original build and its feedback stayed on 0.1. HTTP tests verify anonymous feedback, private review and notes, export, release withdrawal and revocation after republishing, and persistence across database reopen. This was a local operator workflow. Live specialist handoffs, promotional media production, external posting and authorization through public creator accounts remain pending.

### Campaign brief and release share kit

On 2026-12-05, the Studio test saved a campaign brief, authorized a marketing mission, and carried a fixture specialist's completed report into editable release copy. Approval rejected an older draft version. Publishing exposed a private export for approved copy on the exact released revision. After restarting Studio and publishing a newer revision, the earlier release kept its own kit until the creator retired the copy. A Windows Chrome check at a 390-pixel viewport created a campaign and copy through the Studio forms, downloaded the text kit after publishing revision 0.2, verified the matching JSON, and removed the copy from the kit. External channel posting still needs qualification.

#### Revision-specific launch team

A creator can convene the Launch team from a saved revision. The mission freezes the campaign brief version and selected revision evidence. The Marketing & Audience Lead briefs the Social Media Specialist, Store Copywriter, Creator Relations Specialist and Community Lead. Each writer uses the same lead direction. Studio saves their completed work as four private drafts linked to that revision and the originating tasks.

Phone-width Windows Chrome picked a revision from the revision queue. The rehearsal verified that the team used the original brief after an edit, that a duplicated submission reopened the original mission, and that a malformed draft stopped later tasks. Separate creator approval and publication exposed only the approved channel in the local share kit. Unauthorized, foreign and stale requests were rejected. [Launch team verification](../test/marketing.test.mjs)

On December 5, 2026, the installed Qwen3 4B Instruct 2507 Q4_K_M model in Windows LM Studio completed all five roles for *Quiet Beacon*. The four drafts were scoped to the same revision and took their direction from the saved lead handoff. Studio exported only the approved social draft from the published revision. The native Omarchy model host and posting to external channels remain open. [Live-model launch rehearsal](../test/marketing.test.mjs)

#### Launch plan and channel handoffs

**Use a released teaser kit.** Choose **Plan a placement** from the kit or its private rehearsal. Play the MP4, read the invitation and check the release date and destinations. **Compare with the original** returns to the cut. **Release details** shows the identifiers if two versions look alike.

1. Enter the channel or destination and target date. Choose **Prepare this placement** to create a tracked link and keep the approved clip, wording and current publication together. Preparing makes no external post. The date is a planning reminder only.
2. Choose **Download placement kit**. Check the MP4, text and manifest. Use this ZIP for the campaign so its link gets credit. The earlier teaser kit ZIP has the ordinary release link.
3. After sharing through your chosen channel, record the delivery reference. Reopen the kit’s plan and choose **See placements for this kit**. The earlier delivery stays tied to its original release even if you republish the same revision. For a different publication, save a release kit for that publication first.
4. Choose **Draft follow-up copy** or **Run follow-up team** in scoped YOLO. The Campaign Analyst gets the recorded results and cut times as text. The Marketing & Audience Lead proposes one change and the writer drafts it. **Latest follow-up** shows the counts at the time of the request. Choose **Review draft** to compare the previous message, the lead’s recommendation and the writer’s proposal. New activity can change the live totals. **Ask again with current results** starts another review from those totals. Each draft keeps its own recommendation.

**Follow one message.** Choose **Plan a launch placement** on an approved message in Marketing. Read the words, channel and revision above the form. Two messages can share a title. The short message code tells them apart. If the approval has expired or the link is ambiguous, review the approved copy again. **Open full launch plan** lets you choose a different message.

**Check before scheduling again.** Use **See placements for this message** to find an existing delivery. Check the release code and destination. A visit counts a browser on a given UTC day. A click tells you someone followed a link. Look for a hosted player start or completion before drawing conclusions about play or viewing. Choose **Draft placement analysis** to bring the recorded results to the team. Follow **Previous placement** to compare a follow-up with the original.

An approved copy draft can anchor a planned placement before its revision is published. The creator names the destination and target date. After publication, preparing the handoff binds the placement to the chosen publication and the checksums of any selected press assets. The placement ZIP carries that copy, those files, and the attributed release URL. The creator can reschedule or cancel an open placement, share through the intended channel, and record a posting URL or delivery reference. The placement shows visits and destination clicks for its link. After recording delivery, the creator can draft a mission using those campaign results.

At 390 CSS pixels, Chrome chose one approved file for an earlier publication after a newer revision became public. The ZIP preserved the exact file, copy, and campaign URL across restart and later approvals. A fresh visitor's destination click appeared on the placement and in the analysis draft. The regression also checks that schema 63 delivery records survive migration and that retiring the selected asset closes the ZIP download. The playable-film test carries an approved FFmpeg teaser into a placement for the exact published film. [Launch placement test](../test/marketing.test.mjs) · [Playable-film test](../test/playable-film.test.mjs)

Schema 98 links new teaser placements to their approved kits. Existing campaign records keep their saved press selections. Studio leaves their kit associations empty. Removing the pin or retiring the original video approval closes the linked kit download. Reapproving identical footage requires a new kit. Before upgrading, stop Studio and back up the database and managed files together. For rollback, open the earlier backup with its matching Studio version in a separate location. Keep the upgraded copy and later edits intact. [Migration checks](../test/marketing.test.mjs) · [Game and film rehearsals](../test/creative-guide.test.mjs)

#### Placement follow-ups

A delivered placement can convene the Campaign Analyst, Marketing & Audience Lead, and writer for its channel in sequence. The mission preserves the previous copy, the evidence timestamp, and the attributed visits, opens, and destination clicks. The writer saves a regular private draft. The creator reviews the recommendation and approves the next message before preparing another placement. It links back to the earlier placement and uses a distinct campaign for the exact same publication.

Phone-width Chrome drafted a social follow-up. A local text fixture verified both specialist handoffs and recorded the new copy. The checks cover keeping saved metrics stable as activity grows, using the original publication's destinations after a republication changes them, counting the next placement separately, and queuing the team in Scoped YOLO. [Placement follow-up test](../test/marketing.test.mjs)

#### Prelaunch announcements and project follows

An owner can publish a pitch and an optional pinned trailer before a playable build or film is ready. Studio saves the draft separately and checks the exact Library video before publication. Discover and creator profiles show the approved announcement under Coming soon. When the first release goes live, the announcement link leads visitors to that release, and project followers see the current release in their Following feed.

For a finished edit, open the cut in **Content Studio**. Under **Latest verified render** or **Earlier renders**, choose **Pin and use as announcement trailer**. This keeps a verified copy of that MP4 in Library and opens the announcement form with it selected. Watch the incoming clip, check the caption track and save the draft. The saved pitch and public listing remain unchanged until you save and publish separately. A different selection in the menu takes effect when you save.

The selected render keeps its original mix. A captioned cut carries its verified WebVTT track into the draft review and public trailer player in the same project. Later edits to the timeline or draft have no effect on the published trailer. Unpinning the version or withdrawing the announcement takes the video and its captions offline. The private handoff rejects a pin that would put an unpinned trailer back online. [Content Studio checks](../test/content.test.mjs)

Windows Chrome at 390 CSS pixels published a screenable trailer generated by native FFmpeg, played it as a visitor, and followed the film through Community. After publication, the same account opened the exact screening release from Following. The regression checks changed draft and trailer rejection, private project details, follower isolation, restart persistence, moderation of the release, and revocation of the announcement or its trailer. Following is an in-app feed. Native Omarchy and public deployment remain open. [Announcement workflow test](../test/project-announcements.test.mjs)

#### Announcement campaigns

A named campaign link can be created while the prelaunch announcement is public. The announcement preserves the tag through Community sign-in and the first follow. Audience activity counts the first tagged visit per browser, project and UTC day. It counts each account’s first follow once, even if the account later unfollows or switches campaign links. Pre-existing active followers enter the migration as organic. The first release closes prelaunch measurement and keeps the campaign totals available in Studio.

The phone-width regression creates a campaign from Studio, opens it as a visitor, reloads, signs in and follows. It checks another campaign, cross-project and cross-origin requests, restart and the first release. Marketing verifies that the same attributed link can be included in an approved prelaunch press kit. [Announcement checks](../test/project-announcements.test.mjs) · [Press kit checks](../test/marketing.test.mjs)

#### Announcement campaign reviews

Audience activity drafts a private review from one announcement campaign and an optional comparison and question. GameBrain saves the current visit and first-follow counts on the mission. Once authorized, the Campaign Analyst reads the counts and sends a handoff to the Marketing & Audience Lead. The lead proposes two outreach experiments, recommends one, and names a measure and decision point. The evidence describes browser-days and account follows. The specialists keep those measures distinct. The review can also use the retained counts after the first release.

Phone-width Chrome selected two campaigns, entered a question, and opened the saved evidence. A local model fixture verified the analyst-to-lead handoff after live counts changed, plus stale scope rejection, duplicate submission, and Scoped YOLO readiness for a closed campaign. Both reports reached the project conversation. [Marketing tests](../test/marketing.test.mjs)

### Versioned press kits

On December 5, 2026, Windows Chrome at 390 CSS pixels approved a native FFmpeg still and downloaded the *Blue Signal* ZIP with approved launch copy from the local Qwen model running in Ubuntu under WSL. The system archive tool verified the stored image bytes, and the manifest's video and caption links opened the exact published revision on loopback. Regression checks cover unapproved drafts, removed pins, another project's assets, newer revisions, altered files and withdrawal. ZIP downloads require a signed-in Studio session. Native Omarchy and external distribution remain open. [Marketing tests](../test/marketing.test.mjs)

#### Make a teaser from a saved scene

Open a saved revision on **Canvas**. Choose **Make a teaser** below the player. The teaser room opens in a separate tab so you can keep your place and any unsent message.

- **Film or video** — Choose a moment from the saved video preview.
- **Playable movie** — Start with the saved opening or select a later scene by number and name. Two scenes can use the same footage and keep different pitches. The teaser shows the shot without the choice buttons.
- **Game** — Pick a cinematic by its event. The Studio uses the clip packaged with that version, including when the original film is no longer pinned. The source project's private discussion stays there.

1. Scrub the video. Use **Set start here** and **Set end here** or type the times in seconds. Choose 0.1 to 30 seconds. **Play selection** lets you hear whether the cue lands before the cut.
2. Name the clip for the press kit. Choose portrait or landscape. Keep the whole picture with a softened background or crop to fill and slide the crop position. Check the edges for faces, subtitles or player instructions. The export includes the soundtrack. Separate captions stay with the source.
3. Allow Render for the local FFmpeg worker. Approve the mission or use scoped YOLO. Open **Review rendered teaser** for the actual MP4. Downloading the video keeps it local.
4. Under **Pitch this teaser**, check the shared project campaign brief or save one. Give the writers one sentence you would publish. For example, “The lift stops between floors. Then the clock starts ticking.” The team uses the project title, medium, campaign brief, release availability and your sentence. The writers do not receive the clip, crew discussion, project description, design decisions or private revision notes.
5. With Plan enabled for Local specialist conversations, the Marketing & Audience Lead chooses an angle for each writer. Social, store, press and newsletter writers each pair your sentence with one question. Return from the mission to compare the drafts beside the video. Open a draft in Marketing to edit and approve it. You can also write your own copy without a model.
6. **Add press draft** pins the rendered video in the Library. Review the clip, its title and revision name before approving the press asset in Marketing. For an unreleased revision, download the prelaunch kit to check approved copy and files together. A launch mission, a render and a kit download leave publication to you.

The [teaser rehearsal](../test/creative-guide.test.mjs) renders a 1.5-second excerpt of a five-second film, a later playable scene and a game event. It checks duplicate requests, private specialist handoffs, the approved kit contents and restoring the project in another directory.

#### Compare teaser reactions

Suppose the lift doors close and a clock starts ticking. Does a longer pause build suspense, or does the audience lose the thread? Keep the end, sound and framing steady. Try a second cut that starts later.

1. In **Teaser room**, render two different excerpts of the same saved scene. Choose A and B under **Private teasers**, then **Compare teasers**. The two exports must differ. A repeated shot in a different scene has its own comparisons.
2. Invite a different viewer for each cut. Give each link privately to one person. Each link starts one 15-minute screening, with replay. Use a separate guest browser profile on this computer or an existing private HTTPS Studio connection. Stay signed in as host. End the screening to revoke access.
3. Each guest sees one clip. After marking a moment, they can answer “What do you expect to happen next, and what gave you that idea?” or leave without sharing. Only submitted responses persist. The view shows the latest 30 per clip, including responses from other comparisons of the same clip. A return visitor can recognize the scene, so use fresh viewers for a first impression.
4. Replay the marks and check mute settings. A muted viewer may miss the tick at either length. Two notes give you a hypothesis to test. They cannot tell you which version will sell better.
5. Finish the screenings. Select one response per clip and the cut to build on. With **Plan** enabled for local specialists, draft the review and check the two notes before authorizing. Scoped YOLO starts the review when you ask. The Trailer and Shorts Producer gets the selected notes, timing, framing and playback details as text. The Marketing & Audience Lead reads the handoff and suggests a follow-up question you can ask separately. The automatic screening question stays the same.
6. Open **Review both teasers and the team’s advice**. The producer can recommend another screening or suggest moving one edge while keeping the mark. **Preview proposed trim** fills in the editor. Play the selection and make adjustments. Rendering another private teaser takes its own action. **Recent teaser reviews** reopens the last ten discussions for that scene. The original mission retains the selected pair.

Keep viewer notes private. They never populate a pitch, campaign brief, public listing or press kit. An invitation gives its holder temporary access to the video. Choose recipients who can be trusted with a copy.

Schema 94 adds a table for teaser reactions. Before upgrading, stop Studio and back up its database and managed files together. To roll back, restore that snapshot into a separate directory with the matching previous app. Preserve the upgraded copy and any later work. The [screening rehearsal](../test/creative-guide.test.mjs) restores all three MP4s, selected responses and specialist review in a new location. An open invitation does not survive a restart.

#### Save a teaser kit

Use this when several approved clips and messages belong to the same revision, but a particular audience should get just one pairing.

1. Open a finished clip in **Teaser room**. To keep the team’s reasoning attached, start the render from **Preview proposed trim** in a [teaser review](#compare-teaser-reactions). Adjust it if needed. Give the clip a title you can share. Studio records the original suggestion and the actual settings. It never guesses which review produced an older clip.
2. Under **Pitch this teaser**, give the launch team one public detail. After the writers finish, open **Review one teaser kit**. Check the video, title, label and any credits. Pin the MP4 and approve it when ready.
3. Choose a message from a pitch for this clip. Use **Edit in Marketing** to revise a draft. Read the saved words again before approval. Approving either item also makes it eligible for the revision-wide kit. Keep any alternate you want to withhold in draft.
4. Choose **Save kit with this copy**. Check the paired clip and message together, then **Download teaser kit ZIP**. The archive has one MP4, one text file and a manifest. It includes the project, creator, revision and media details. A release kit also includes public release and destination links. Nothing is posted or sent by downloading.
5. Match the code in the ZIP filename under **Marketing → Saved teaser kits**. **Why this cut?** traces a team suggestion to the selected timing. **Replay the private review** returns to the original notes and sound settings. Those stay in Studio.

If a clip is unpinned, an approval is retired, or the release becomes unavailable, Studio stops exporting the affected pairing. A replacement approval needs a new pairing. After publication, save a release kit from the approved items. The earlier prelaunch kit stays available for private review. Existing downloaded files stay with their recipients.

Schema 95 stores the pairing and its stage. It reuses existing media. Stop Studio and back up the database and managed files together before upgrading. Roll back with the matching older app and backup in a separate location, preserving subsequent work. The [film, playable movie and game rehearsals](../test/creative-guide.test.mjs) verify exact ZIP contents, review links, edited timing, withdrawal and recovery in a new directory. The playable movie uses the same footage twice. A kit for the second placement stays with that branch.

#### Ask the team about a saved teaser

An approved teaser can still give the wrong impression. For example, the elevator scene may appear only if someone chooses **Wait**. Does your message suggest everyone will see it?

1. Open **Marketing → Saved teaser kits** and pick the message and clip you plan to use. Under **Before you share**, check the full revision’s review status. If Studio has a screening or retest result, read it here too. The next action follows this revision and pairing even when other messages are waiting for approval.
2. With **Plan** enabled for local specialists, choose **Draft a team check**. Read the assignments and authorize the mission. In scoped YOLO, **Ask the team now** starts the discussion. Returning to the same check opens the existing mission.
3. The Project Lead briefs Marketing. Film Delivery considers the cut in context. QA considers what the player can trigger or control. A playable movie gets both perspectives. The lead picks a check from the actual handoffs and explains why to start there. These specialists read the approved words, scene, timing and release status. They cannot see or hear your clip.
4. Try the check yourself. Choose **Report what I noticed**. Canvas opens on the same revision with the selected specialist and Main Studio Agent addressed. Describe the difference you observed and save the follow-up. A comment on the pitch can lead to a wording experiment. A note about the controls can lead to a playtest. Neither changes the work automatically.

Use **Open team chat** to read the conversation with the work in view. Each team handoff links back to the selected kit. If review or availability changes, reopen the kit for current evidence. Earlier discussions stay readable. A hold stops pending handoffs. Lifting the hold lets you request another check. The discussion stays private and gives no permission to publish or post.

#### Playable film opening teasers

Open **Opening-scene teaser** from a playable film revision. Choose a portrait or landscape MP4 and a time range of up to 30 seconds from its packaged opening scene. The FFmpeg mission freezes the source manifest, clip hash, and trim, then keeps the result private. **Draft press asset from teaser** pins the rendered bytes in Library and selects them for that revision's press kit. Separate press approval exposes the exact clip in the kit. The launch team receives the approved teaser's format and duration for that revision.

On December 6, 2026, Windows and Ubuntu used native FFmpeg and phone-width Chrome to render a 720 × 1280 teaser for *The Last Relay*. The check rejected changed source bytes, verified the opening picture and H.264/AAC output, and reused the same press draft on repeat. The five launch roles received the approved format and duration through model fixtures. The exported ZIP contained the exact MP4 and the separately approved social draft, with the published revision's play link. Windows passed 148 checks with 38 environment-dependent skips, then passed the focused rehearsal with the same portable ZIP reader used on Ubuntu. Ubuntu passed all 16 focused checks. [Teaser regression](../test/playable-film.test.mjs) · [Ubuntu verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47717858581)

#### Prelaunch press kits

Studio can export approved copy, pinned press assets and cover art for one unreleased revision before publication. The ZIP records its prelaunch stage, asset credits, rights and hashes. The public call to action comes from a live prelaunch announcement when available. Once the revision publishes, Share kits provides the release-specific export.

Windows Chrome at 390 CSS pixels followed the private listing preview to Marketing and downloaded the exact approved cover bytes. The HTTP checks verified copy and media approval, changed-file rejection, announcement publication and withdrawal, private access and transition to the published kit. [Marketing tests](../test/marketing.test.mjs) · [Cover and browser checks](../test/release-cover.test.mjs)

### Release audience activity

On December 5, 2026, Windows Chrome at 390 CSS pixels opened a named campaign link, reloaded it, and followed the release action to its destination. The private report counted one visit and one click for that browser and release on that UTC day. The regression suite also verified earlier-release attribution after a new revision, retained aggregates across Studio restart, ignored a foreign campaign ID, blocked new activity after withdrawal, and sorted the current catalog by recent destination clicks. GameBrain stores daily totals and per-release daily deduplication hashes. It prunes older hashes when it records new activity. [Audience activity tests](../test/audience.test.mjs)

**Clicks by destination** shows browser play, browser ZIP, offline HTML, desktop packages and storefront choices for a release or campaign. The per-release count still counts each browser once per UTC day. The separate destination totals count each browser once per destination, and the migration preserves older totals without inventing destination history. **Draft campaign analysis** freezes the selected evidence in a private mission. An available, scoped Campaign Analyst can propose a measurable follow-up after authorization. The evidence describes clicks, with installations and purchases measured separately.

#### Steamworks campaign results

Campaign landing pages and share kits tag the approved Steam link with the GameBrain campaign ID. The Steamworks card shows the exact App ID and UTM filter. A creator with access to that app's UTM Analytics can record the dashboard's visits, wishlist additions, purchases, and activations for a date range. Leave suppressed or unavailable fields blank. Use **Update report** to correct entered dates or refresh the counts. A saved report belongs to the original publication's linked Steam target and its campaign. Studio preserves recorded windows after the listing changes. Steam applies its own attribution, privacy, and finalization rules. [Steamworks UTM Analytics](https://partner.steamgames.com/doc/marketing/utm_analytics)

Phone-width Chrome followed the tagged Steam link and recorded a fixture report in Studio. Testing covered primary and additional Steam destinations, corrected totals, invalid windows, campaign and target isolation, and copies of the results in analysis and placement missions. Steamworks dashboard entry uses an owner with permission to view the app's metrics. [Steamworks campaign integration test](../test/release-downloads.test.mjs)

#### Hosted player reports

A campaign link follows the visitor into the hosted player. The public player records one reported start and completion per release, browser, and UTC start day. A completion after midnight can still go to the previous day's start. The first start's campaign gets both reports, even if the visitor later opens the same release from another campaign. Studio keeps aggregate daily counts and prunes the browser hashes when new activity arrives. These reports cover the hosted player. Steam, app stores, downloads, exported sites, and local Studio previews have their own evidence paths.

Hosted video reports completion after playback ends with at least 90% of the media played. A newly assembled playable film requires that coverage on every clip along the chosen path. An earlier assembled film gains these reports when it is assembled and published with the updated player. A browser game can define meaningful milestones in its own logic and send this message from its sandboxed player for each milestone:

```js
window.parent.postMessage({ type: 'gamebrain:experience', phase: 'start' }, '*');
// Send phase: 'complete' after the player reaches the game's completion requirement.
```

Chrome verified a game reporting milestones from its iframe, a captioned video that distinguished a seek to the end from playback, and a branching film that reported completion after the chosen ending. The campaign totals can appear in placement follow-up evidence and an audience analysis. [Browser game test](../test/web-build.test.mjs) · [Captioned video test](../test/content.test.mjs) · [Playable-film test](../test/playable-film.test.mjs)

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

### Rehearse a release in private

Use **Rehearse this release** from the preferred version, a saved listing, Marketing for one revision or an approved teaser kit. Check the revision label and short ID first. If the audience should have a choice of platforms, save those destinations in the private listing preview. If that draft changes, review and save it again.

1. **Check the invitation.** Without a kit you can try the listing, brief the launch team or start from an available scene. To compare a promotion, choose one saved clip and message. Opening from a saved kit selects that exact pairing. Check the channel and kit code, especially if several clips have the same title.
2. **Listen before the cut.** Play the approved teaser. In **Original moment**, play from up to one second earlier, then start at the exact cut. A bell might sound like a warning in the trailer because you can no longer hear the doors closing before it. On a phone, **Compare with the original** jumps to the second player.
3. **Try the listing.** Read the public description. Play the game, try a different ending or watch the whole film with captions when available. Stop the inline game to return to the clips. Native packages and storefronts use their listing links. Clicking a storefront opens the real site. Opening the rehearsal alone makes no store request.
4. **Ask the team.** For a saved kit, the Project Lead asks Marketing and the relevant film or playtest specialists to suggest checks. Approve the draft or use your configured scoped YOLO mode. When the team finishes, reopen the rehearsal and choose **Report what I noticed** to respond on Canvas. The text team gets the approved words, timing and status. You judge playback.

The rehearsal uses the version you opened even after a newer edit. A withdrawn approval, a moderation hold or a prelaunch kit that has since reached publication requires a fresh review. The original download and publishing checks still apply. No approval, public post, audience activity or publication follows from playing the private previews.

[Game, film and playable film rehearsals](../test/creative-guide.test.mjs) · [Captioned master](../test/content.test.mjs) · [Saved destinations](../test/release-downloads.test.mjs)

#### Rehearse a preferred version with the test team

From the comparison for a change you directed from a team test, choose the version you prefer. Select **Continue with preferred revision → Rehearse this release**. You can prefer the original even if a newer build exists. An inconclusive result leaves the choice open.

1. **Repeat the test.** Start with the specialist’s question beside the player. Try the same inputs in the game. Open a film at the saved second and use **Return to** to check it again. For a playable film, follow the named route. If the test says to wait, leave the controls alone until the scene changes.
2. **Check the invitation.** Read the listing as a first-time visitor. For example, would “Open the doors” make you think you have to press a button even when waiting is a valid choice? You can also select an approved teaser kit. The test stays with this version.
3. **Ask the team.** Choose **Draft a team check** and review the assignments in the new tab, or **Run team check** with scoped YOLO. The Project Lead briefs Marketing and your original specialists. They get the test, its timing or path and the release stage. A selected kit also supplies its approved wording and clip details. The team works from text. Your attempt, verdict notes and earlier direction stay private.
4. **Compare their advice.** Return to the rehearsal. Use **Team replies** beside the open player to jump to the recommendation. Expand **Team handoffs** to see whose suggestion the Main Studio Agent chose. The player stays open as replies arrive.
5. **Report what I noticed** opens the selected version on Canvas. Check the time or path before sending. The chosen specialist and Main Studio Agent receive this new observation for follow-up. It also appears as a note in the project conversation. Use **Launch rehearsal** there to revisit the test. Acceptance, publication and posting are separate decisions.

#### Try a different invitation

If a player expects a feature you never meant to promise, try changing how you describe it before changing your game. For a film, ask what the viewer expects to happen after seeing the teaser.

1. After Marketing and the Main Studio Agent respond to your observation, choose **Try new wording** in the conversation or mission. The same link reopens the draft if you return later.
2. For an approved teaser, check the original invitation and confirm one sentence you know is true. Otherwise choose a channel and enter your starting words. Leave the starting invitation blank to use just the confirmed sentence. **Create private draft** keeps the revision fixed.
3. Edit B or ask for a copy review. The reviewer checks a phrase, then the channel writer proposes a question. They work from text and the type of change Marketing recommended. The private observation stays out of their brief. **Try this wording** puts the suggestion in your editor. **Undo edits** goes back to your last save.
4. Switch between **A · Original** and **B · Draft**. Play the same part each time and notice which invitation sets a more accurate expectation. The player stays open. On a phone, use **Compare above** and **Back to edits** to keep your place.
5. **Save draft** before deciding whether to **Approve saved copy**. Approval adds the new wording to the revision’s share kit. For a teaser, **Rehearse with this wording** saves a second kit using the same approved clip. Both versions remain available. Neither action posts anywhere.

#### Test both invitations

Suppose A asks “Can you stop the lift?” and B says “Wait for the bell.” One reader may expect a control while the other expects a sound. Ask what each person expects before they see the lift.

1. After approving B, open **Test both invitations**. Read both messages, including any original wording you supplied. Check the preview type. The links use one approved teaser, the same saved browser build or the same private film preview. **Wording only** asks about the words when there is no hosted preview. It gives guests no download or external destination.
2. Create one private link for each side. Share them yourself with different guests using separate browser profiles. A local HTTP address works on this computer only. A private HTTPS address requires a device that can reach your Studio. Keep your Studio session open. Each link is good for one session of up to 15 minutes. You can end it early.
3. Each guest sees just one invitation. Their first answer stays in the browser until they decide whether to send both notes. **Answer questions** jumps past the player. A guest may leave without sharing. A response describes their experience and does not prove they finished the work.
4. **Refresh responses** and pick one response on each side. The project’s **Private responses** inbox can also reopen an earlier reply. Use the pairing to find a question worth testing. The same person could have used both links.
5. **Draft team review** lets you review the evidence and assignments before you authorize them. **Run team review** starts immediately under scoped YOLO. Marketing passes a question to the specialist for this type of work. The Main Studio Agent reads both handoffs and proposes a next test. Open **Review audience responses** in the conversation to revisit the exact pair. The team works from text. Nothing is posted or edited.

Before opening a populated Studio on schema 108, stop the Studio and back up the database and managed assets together. Keep the previous app with that backup. For rollback, keep any later work separately and restore the pre-upgrade backup to a fresh location with the previous app.

[Rehearsal and recovery tests](../test/creative-guide.test.mjs) · [Approval and hold tests](../test/live-canvas.test.mjs) · [Team selection tests](../test/film-feedback.test.mjs)

### Candidate release review

A completed multiplatform mission can verify all outputs and prepare its missing private revisions together. Existing revisions for the same build are reused, including desktop startup reports. The candidate review shows the saved revisions and their acceptance status. Creators choose the main revision and accepted additional destinations from that candidate, then save the selection through the normal private listing preview. An unsigned iOS archive or an App Bundle without a storefront stays in private review.

The launch team receives the current saved listing draft’s additional destinations as planned. It receives the live listing’s additional destinations as published after publication. Copy and publication still use their existing approval steps. A listing draft whose reviewed selection has changed does not supply planned destinations until it is reviewed and saved again.

On December 6, 2026, Windows Chrome at 390 CSS pixels prepared a portable candidate, reused an existing revision, and rejected an altered artifact before adding any missing revisions. The listing preview rejected an unrelated storefront, and a change to the listing invalidated the saved draft and its planned launch destinations. Native Godot 4.7.2 on Ubuntu then prepared *Weather Signal* for review and published its Web build with the exact Linux and Android APK downloads in a test catalog. The launch team received the two planned destinations before publication. The App Bundle stayed private. On Apple Silicon, the candidate review kept the unsigned iOS archive private and offered the macOS package for the listing. Native Omarchy and production storefront delivery remain open. [Phone-width regression](../test/network-matrix.test.mjs) · [Ubuntu verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47712948982) · [Apple verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47712948959)

### Compare covers

From **Content Studio**, **Art Direction** or an unreleased listing, choose **Compare covers**. Pin a PNG, JPEG or WebP up to 4 MiB. Add two to four options. To isolate the effect of the title, add one image twice and give it different titles.

1. Mark the subject on the full picture. Tap, or focus the picture and use the arrow keys. Switch between Discover (130 px wide, 16:10), a wide phone card, vertical and square. Shading shows what a centered crop loses. Check whether the subject survives. Try **Blur pictures** to see which shape still stands out.
2. **Shuffle & choose** hides the source labels. Pick the picture and title you would open. Write down why and save. This records a personal preference. It gives no audience measurement, changes no listing and grants no art approval.
3. The saved test retains the original order shown during the choice, crop format, title proposals, subject points and exact Library versions. Re-pin those versions to reopen it. **Try a variation** keeps the saved result. The comparison PNG includes all cropped images, two-line titles and the pick. Private reasons and filenames stay out.
4. **Review the chosen artwork** opens the original in Art Direction. Approve and describe a cover separately on the intended release. **Draft a crew question** asks Audience Research, Store Copy and Concept Art how to test a first impression. It uses the layout, counts, choice letter and whether images vary. The draft leaves out pictures, file names, proposed titles and your notes.

#### Review cover notes

In a saved comparison choose **Review cover notes**. You can write your own or bring in a review from Vibe Package.

**Write cover notes** opens on your pick. Select the image and title first. Circle something that disappears at phone size, choose a topic and describe one change. For keyboard drawing, focus the picture and move with arrows. Hold Shift for bigger steps. Press Enter to begin and finish a shape. Escape cancels it. Undo clears the mark. A text-only comment works too.

**Add to review** puts your note in a browser draft. Edit or remove it there. Finish or discard the open change before switching titles or saving. Each note stays with its title even if two options use the same image. **Save review** keeps the list privately. If someone saved while you were writing, open the other version in a new tab. You can then keep your own version alongside it. Saving never changes the winning picture or publishes anything.

**Open a Vibe Package review** takes the exported Vibe Note v1 JSON. Keep the original image files and Vibe Package project. Imported comments stay in your browser until you choose what to keep.

1. **Check the picture.** The reviewer’s A may now be your B. Studio checks the image fingerprint against the exact pinned files. When the same picture has multiple titles, choose which one the reviewer meant. Reassigning a letter clears its selection. A filename, position or similar title cannot identify a picture.
2. **Inspect the full picture.** Read the note and toggle **Hide mark**. Option letters refer to complete originals even when the comparison shows a crop. Select the comments worth keeping. **Keep selected notes** stores a private version. A repeated selection reopens the existing review with its saved progress.
3. **Track the changes.** Mark a correction done or reopen it on the latest review. **Save progress** preserves the earlier copy. **Draft a crew question** offers counts, open topics and the format to Concept Art, Store Copy and Audience Research. Review the draft before sending. It omits commentary, marks, artwork, titles and the winner.
4. **Return a copy.** On a saved review, select the notes to download. The JSON uses original letters, image fingerprints, text, marks and current statuses. Check the text yourself before sharing. Session settings, source names, pictures, rule promotions, authors and scores stay out.

**Protect the receiving review.** The tested [Vibe Package importer](https://github.com/paytonbilodeau/vibe-package/blob/8b2a2d88e74a354b8f5f70928b220d1ab8a6c73e/artifacts/vibe-package/VibePackage.jsx#L2128-L2132) replaces the current feedback list on a notes-only import. Back up the review first. Work in a copy with the original images in the original letter order. A text-only comment may display a center pin. Verify the letter and mark before keeping the result there.

The reader takes image reviews up to 12 MiB with up to four source images and 200 notes. It supports a point, arrow, rectangle, circle or pen stroke of up to 1,024 points per comment. Missing fingerprints, conflicting IDs, unsupported drawings and unknown anchors stay out. Select a smaller set if the saved corrections exceed 1 MiB. This exchange has no Director placement or frame number.

Schema 157 preserves the distinction between comments you write and comments you import, including identical text. Before upgrading a populated Studio, stop the host and back up the database with its managed assets. For rollback, bring back both from the pre-upgrade copy in a separate folder. [Review and recovery tests](../test/cover-trials.test.mjs)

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

GameBrain can use a separate HTTPS hostname for public browser game and playable film assets. The catalog's play page frames that origin. The player host serves published files and sessions for opted-in [public dialogue](#live-dialogue-on-discover). It limits framing to configured Studio addresses. Release links and public package downloads stay on the catalog, and private previews stay in Studio.

A 390-pixel Chrome rehearsal signed in over HTTPS and then played a published build through a second hostname on a local TLS relay. The player loaded a relative JavaScript module and responded to touch input. The relay saw no Studio cookies on the player hostname. HTTP checks cover refusal of private routes, exact version retention across updates, moderation holds, withdrawal and incompatible origin configuration. The certificates, domains and release data belonged to the rehearsal. A deployed catalog and native Omarchy acceptance remain open. [Public player regression](../test/public-player.test.mjs) · [Frame ancestor policy](https://www.w3.org/TR/CSP3/#directive-frame-ancestors)

### Browser export uploads

A signed-in creator can upload an HTML file or ZIP directly from the project's Revisions panel. Studio checks the ZIP structure and per-file checksums, then saves the same private snapshot used by hosted browser builds. The review queue and explicit publication use that saved snapshot.

On December 5, 2026, phone-width Chrome uploaded a ZIP containing an original mini-game and a separate JavaScript module in an export folder. The creator opened the private revision and pressed Pulse to reach **Signal found**. A separate HTML upload also saved a revision. Automated checks blocked anonymous and wrong-origin uploads, an unreadable ZIP, duplicate paths, a missing entry point, and a repeated revision label. Rejected imports left no saved files. Discover served the uploaded bytes after review and publication. The mobile view was emulated. [Browser upload tests](../test/web-build.test.mjs)

### Browser build downloads

On December 5, 2026, Studio exported a saved browser revision as a ZIP with its original paths and asset bytes. Chrome at 390 CSS pixels loaded the extracted game under a nested path on a separate local web host. Reimporting the ZIP into a second project reproduced the build fingerprint. The published download matched the private ZIP byte for byte after the creator enabled it. Tests cover the default private setting, required acceptance, cross-project access, changed files, and removing the download without taking down play. Withdrawing the project blocks its earlier download URLs. Private playable-film archives continue through the same checked download path. [Browser download and round-trip tests](../test/web-build.test.mjs) · [Playable film tests](../test/playable-film.test.mjs)

### Live dialogue in private game previews

The creator chooses versioned character cards when attaching a hosted web build. Studio pins the cards and the local model fingerprint to the revision. A game can fetch `.gamebrain/characters` relative to its entrypoint for IDs, names, greetings and current turn numbers. It can POST URL-encoded `message` and `turn` fields to `.gamebrain/characters/<id>` to receive a text reply, its source and the next turn number. Fetch without credentials from the sandboxed game. The playable *Weather Signal* fixture shows how to render the text and keep the station's game logic independent. [Radio integration](../fixtures/three/weather-signal/radio.mjs)

The preview provides a short conversation history for each character in memory. Each new preview opens a separate conversation, and signing out revokes its access. If the pinned model changes or cannot answer, Studio serves the authored fallback. Public builds can ship scripted dialogue with the same game controls or enable [live dialogue on Discover](#live-dialogue-on-discover). [Preview checks](../test/npc-preview.test.mjs)

On December 5, 2026, Chrome at a 375-pixel viewport played a Vite production build of *Weather Signal*. A local Qwen 2.5 7B model served by Ollama on Ubuntu under WSL answered from the card's known facts and recalled a player-supplied call sign on the next turn. The player restored the signal by tuning the channel and sending three pulses. The anonymous release served the recorded radio message. The Omarchy adapter contract test also exercised authenticated character dialogue. Live voice, physical-device play and the native Omarchy model manager still need acceptance. [Playable dialogue proof](../test/npc-preview.test.mjs) · [Omarchy contract test](../test/omarchy-model.test.mjs)

### Live dialogue on Discover

The operator enables public inference with `GAMEBRAIN_PUBLIC_NPCS=1` alongside `GAMEBRAIN_LIVE_NPCS=1`. The creator enables it on each accepted browser game revision with pinned character cards. The release page still uses the exact approved web export. The anonymous player gets an independent conversation through the same relative `.gamebrain/characters` routes as a private preview. When a dedicated player origin is configured, it serves the game and its dialogue without using a Studio session.

The host keeps recent turns in memory. A public session lasts up to 15 minutes and supports up to 16 exchanges. Studio admits up to 24 public dialogue requests per minute and falls back to the regular player when all 128 public session slots are occupied. Studio discards expired sessions and clears the revision's public sessions when a creator turns dialogue off. A superseded or withdrawn release cannot keep serving live dialogue. If the configured local model differs from the approved one or cannot answer, the character uses its authored fallback. [Public dialogue and release tests](../test/npc-preview.test.mjs)

On December 6, 2026, Ubuntu 24.04 ran the Vite production build of *Weather Signal* with Ollama 0.17.0 and Qwen2.5 7B. In Chrome at 375 CSS pixels, the creator enabled dialogue for the accepted revision. Mara remembered an anonymous Discover player's call sign, and the player restored the signal by tuning the radio and sending three pulses. After the creator turned off dialogue, the same release played its recorded radio message. The focused checks exercised the dedicated player hostname using HTTP requests and rejected an in-flight response after revocation. [Live Ubuntu run](https://github.com/TheCrypDough/GameBrain/actions/runs/47702393233)

### Vite browser build missions

On December 5, 2026, native Vite 8.4.1 built the locked *Weather Signal* project through a Studio mission on Windows and Ubuntu under WSL. A separate Studio CLI run under WSL took a Workbench finding through an approved source change, drafted a Build mission from the completed edit, and attached that mission's saved export to the next private revision. Chrome at 390 CSS pixels verified that the resulting build started on channel 7 and restored the signal after three pulses. The original finding recorded a passing retest against the new revision. [Vite CLI](https://vite.dev/guide/cli)

The worker records the staged source fingerprint and the saved web asset digests. Tests reject a changed file after a source edit and reject a modified export before revision attachment. Adding a revision reuses the mission's saved export, and publishing still requires creator acceptance. Other build toolchains can use the static import path while their mission workers are qualified. [Weather Signal fixture](../fixtures/three/weather-signal/) · [Browser mission tests](../test/browser-build-runner.test.mjs)

### Poly Haven materials

Open **Content Studio → Poly Haven materials**, or start with the Free Asset Scout or Texture and Materials Artist in **Team**. Search for `concrete_floor_01` to try [Concrete Floor 01 by Rob Tuytel](https://polyhaven.com/a/concrete_floor_01). Reviewing a texture shows the maps available from the publisher, their sizes and how the renderer uses them.

1. Pick **Base color** for the color you see. Select **Roughness** to vary how much of a reflection stays sharp. For fine surface relief, choose the normal map that fits your renderer. Three.js uses the OpenGL version here.
2. **Pin selected maps to Library** keeps a private copy with the artist, source, tool, [CC0 terms](https://polyhaven.com/license) and SHA-256 of each file. For a film or another engine, download the PNGs. Use sRGB for base color and non-color data for the rest.
3. For a game using the [Weather Signal workspace](../fixtures/three/weather-signal), open **Try on Weather Signal** on the base color. Studio fills in `station/color.png` and any unique matching roughness, OpenGL normal and metalness paths from this project. Check, remove or replace rows before drafting the build. The optional maps affect the platform. The original surface stays in place if the texture set fails to load.
4. Approve the private build under the project's build permissions. Save the playable revision, tune to channel 7 and send three pulses. Check that the surface works in the scene and the signal still comes back. A published build includes its selected files.

Search filters run on the Studio host over a 15-minute in-memory catalog. The [Poly Haven API](https://polyhaven.com/our-api) and its delivery hosts receive requests for the public catalog, previews, selected metadata and files. Project details, search terms and Library files stay local. GameBrain identifies itself and displays the source as described in the [API terms](https://github.com/Poly-Haven/Public-API/blob/master/ToS.md). This connector accepts supported 1K PNGs up to 8 MiB each and 24 MiB together. It rechecks the selection, byte counts, publisher checksums, PNG structure and dimensions before committing the set. A repeat import verifies and reuses identical Library versions.

Run `node --test test/poly-haven.test.mjs` for the offline fixtures. Set `GAMEBRAIN_TEST_POLYHAVEN=1` to repeat against the public catalog. Set `GAMEBRAIN_TEST_CHROMIUM` to Chrome's executable path and `GAMEBRAIN_TEST_VITE=1` to include a narrow-screen browser, a fresh dependency install in a temporary workspace and a playable build. On Windows the live check used Rob Tuytel's color and roughness PNGs on the Three.js station and completed the game on a 375-pixel viewport.


### Try control artwork in Weather Signal

The [Three.js station](../fixtures/three/weather-signal) gives a crew a playable scene for testing a control, a sound and a scripted event. Restore the beacon by sending three consecutive pulses on channel 7. The tower and meter light one step at a time. Three fishing boats follow the moving water into port. With reduced motion, they appear at their destinations immediately. The controls and status text also work when the 3D view is unavailable.

1. Use a game project with the current example as its Vite workspace. Give the Vite Browser Build Specialist Build permission. Pin a PNG in the [Icon workshop](#transparent-icons). For a first test, choose Conversation and try it on the station radio.
2. **Art Direction → Station control → Try in Weather Signal** opens the browser build with the exact pin and a suggested path. Check the file and its destination. Use **Add another asset** to include a second control, [platform maps](#poly-haven-materials), a beacon or an [Earshot cue](#local-sound-effects-with-earshot). Only the selected files go into this build.
3. Draft the build and review the mission. On completion, use the export in a private browser revision. Play it at phone size. Look away from the menu and listen for the third pulse, then try again on mute. Confirm that reset clears the meter. An art decision, a release decision and permission to publish remain separate.

| On-screen use | Path inside `gamebrain-assets` |
| --- | --- |
| Send a pulse | `controls/pulse.png` |
| Reset station | `controls/reset.png` |
| Station radio | `controls/radio.png` |
| Signal restored | `controls/restored.png` |

Each control displays the PNG at 24 CSS pixels beside its existing label. A missing image leaves the text in place. A different engine or custom game uses its own paths.

#### Play the station offline

From the repository root with the locked root dependencies installed, run `node fixtures/three/pack-weather-signal.mjs "North Sound.html"`. Add a downloaded Earshot WAV as the last argument to include a restoration sound. The file must be a new destination. Open the HTML in a browser. This original example bundles three control images, Three.js, its notices and the optional cue. It uses the recorded radio message and runs without a Studio host or model. Downloaded media will be available to anyone you give the file to. [Studio and offline checks](../test/station-controls.test.mjs)

To add a movie after the third pulse in Studio, use [the source specialist exercise](#ask-the-team-to-connect-a-missing-event). The offline example leaves that event for you to direct.

### Library assets in browser builds

Windows Blender 4.4.3 exported the textured *Beacon Kit* model. After pinning that GLB, a 390-pixel Chrome session drafted a Vite 8.4.1 build with two asset paths. The approved build recorded the original version and matched its SHA-256 on both the private preview and the locally published *Weather Signal* release. Three.js loaded the beacon in the sandboxed game, and touch controls restored the signal. The test checked that requests outside the game directory were blocked, the workspace files remained unchanged, and a later build rejected an asset unpinned after approval while the existing release retained its bytes. Public internet deployment and native Omarchy acceptance remain open. [Browser build asset test](../test/blender-model.test.mjs) · [Vite static assets](https://vite.dev/guide/assets.html#the-public-directory)

### Browser QA missions

On December 5, 2026, Windows Chrome and native Linux Chromium under Ubuntu WSL each opened a private *Weather Signal* revision in a sandboxed frame. An approved mission linked to an earlier Workbench finding drove the saved build through seven checks at 390 × 844, including tuning and touch input. Studio retained a private PNG and returned the report when the Review Council loaded the exact saved build. A second mission recorded a deliberately failed assertion. The tests also rejected an older revision, a cross-project request, anonymous screenshot access and publication without acceptance. This run left native Omarchy 4.6.0, a physical phone and live model-driven gameplay open. [Browser mission tests](../test/browser-build-runner.test.mjs) · [Playwright device emulation](https://playwright.dev/docs/emulation)

The December 12 [agent playtest](#let-an-agent-play) adds live decisions for button-based games. The earlier Weather Signal check above remains a scripted run.

### Canvas playtests

On December 5, 2026, a Studio Browser QA mission opened the exact saved Godot 4.7.2 Web export of *Weather Signal*. In phone-width Chrome, it matched the game's startup message, selected channel 7 with keyboard input, sent three pulses, and matched the signal-restored message. The report retained the build fingerprint and a private final frame. A separate canvas game failed when the expected message appeared only during startup. Replaying the same saved steps passed on the next revision when the tap emitted the message and the measured canvas pixel reached the expected color. A different expected color produced a failed report with the actual measurement. Physical-device gameplay and native Omarchy acceptance remain open. [Canvas regression test](../test/browser-canvas.test.mjs) · [Godot Web mission test](../test/godot-web.test.mjs)

### QA Lead playtest planning

Workbench can send a saved browser revision and a creator objective through a two-specialist mission. The Browser Playtest Specialist opens the exact build and records up to 24 visible controls and status displays. The QA & Playtest Lead proposes a scenario from that evidence. The creator can review the steps and draft a separate playtest. Both missions carry the revision fingerprint, and the replay retains the final frame under the original Workbench finding. [Playwright frame inspection](https://playwright.dev/docs/api/class-frame#frame-evaluate)

Stable HTML IDs work best. For controls without IDs, Studio checks whether a name from the button or link text, an HTML label or an `aria-label` identifies exactly one element with that role. Two buttons both named **Start** need distinct labels or IDs. The same name must still match on replay. Studio also recognizes a single `canvas`, a single `output` or a unique `[role="status"]` display. Use an ID for a control whose value you want to check. The separate **Let an agent play** workflow has its own requirements.

For example, a game can display a music note on a button labeled **Pulse**. Enter **Select Seven in Channel** on the first line and **Tap Pulse twice** on the second. The [browser tests](../test/roundtable-web.test.mjs) cover this case, duplicate names outside the scan, crowded menus that must preserve existing ID targets and an Enter key press on a single canvas.

On December 13, 2026, Windows Chrome in phone emulation ran the channel example with local Ollama `qwen2.5:7b` and Codex. The first automatic file assignment missed a required change. Explicit assignments established that the QA Lead could choose the named dropdown and button. The later [automatic team rehearsal](#use-the-playtest-to-assign-work) verified the same menu through application and rebuild.

A phone-width Chrome session requested a plan for *Weather Signal*. Local Qwen 2.5 7B in Ollama proposed selecting channel 7 and sending three pulses. The follow-on mission reached the expected station status on the same saved build after the creator marked the draft ready under scoped YOLO. Invalid steps and cross-project requests are rejected, and repeating the draft action reopens the original draft. Controls revealed after startup, native Omarchy desktop acceptance and physical-phone verification remain open. [Browser mission tests](../test/browser-build-runner.test.mjs) · [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs)

### Visual canvas planning

Studio captures the visible canvas from the exact saved browser revision at the chosen viewport and records the selected local Ollama vision model's digest before approval. The QA Lead receives the verified image and objective. The creator can open the private frame, review the proposed actions and expected result, and authorize the separate replay. Studio checks the proposed coordinates against the captured frame and requires an assertion after an input.

On December 5, 2026, a phone-width Chromium test captured a red-and-blue canvas, passed its exact bytes to an Ollama API fixture, and replayed the returned plan. The run tapped the red half and observed the expected console result. Studio prevented anonymous and cross-project access to the screenshot. A changed screenshot failed before the model request.

In a separate local Ollama run, Moondream returned a plan that failed validation. Qwen2.5-VL stalled during model loading under WSL on GPU and CPU. Live model-generated replay, native Omarchy and physical-device verification remain open. [Visual planning tests](../test/visual-qa.test.mjs) · [Ollama vision and JSON schemas](https://docs.ollama.com/capabilities/structured-outputs#example-vision-with-structured-outputs)

### Godot 4.8 release checks

On December 16, 2026, Windows and Ubuntu ran the official 4.8 stable editor with matching export templates. Each host launched the separate story, rescue boat and flight players, checked the private SteamPipe preview and exercised a repaired WebAssembly game in Chrome. The Windows replay passed 14 checks. The player and preview tests keep the release private. [Desktop tests](../test/portable-world.test.mjs) · [Official archive](https://godotengine.org/download/archive/4.8-stable/)

On Ubuntu the [desktop, Web and Android run](https://github.com/TheCrypDough/GameBrain/actions/runs/49837584473) passed the signed APK step. The following bundle step failed during a dependency download. The [isolated Android bundle run](https://github.com/TheCrypDough/GameBrain/actions/runs/49838958130) then passed with the same code and an alternate Maven mirror. These exports used temporary test signing material. Physical phone play, store upload and a native Omarchy rehearsal remain open.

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

With a local text model configured, allow **Plan** for **Local specialist conversations** under **Missions**.

1. On **Live Canvas**, choose **Ask the team**. **Studio leaders** selects the main studio agent, Project Lead, Producer / Coordinator and Creative Director. **All leads** adds every department head. Search across departments, adjust the checkboxes and choose **Use team**. You can pick up to 32 people. To request two proposals, select 2–31 people and allow **Plan** for the Main Studio Agent as well.
2. Ask a question about the project or the open version. For footage, **Mark time** saves the position. Specialists receive text, version details, available review evidence and project decisions. Describe what happens on screen because the model cannot watch the player. The version link on the question reopens the saved source.
3. Under **Mission approval**, choose **Draft question**, then **Review mission** to authorize the replies. **Scoped YOLO** queues the selected roles on send. If permission changes elsewhere, use **Change team** to check the new mode before retrying. An accepted send clears the recipients so the next post starts as an ordinary note.
4. Choose **Reply** on a shared specialist answer. Keep the author or change the recipients. They receive the selected reply, up to 1,600 characters, and its preceding question when available. If you're now viewing a different revision, the earlier version is identified separately. For a question about the original post and its original evidence, use **Ask specialists** under that post. A private conversation stays out until you explicitly share a reply.

On 13 December 2026, three private rehearsals used one local Qwen2.5 7B model in Ubuntu WSL with a test project called *Night watch*.

- The Creative Director and QA & Playtest Lead answered the same harbor light question. The main studio agent used the director’s long–short–long pulse in a sound-off playtest goal.
- All 17 leaders replied after mission approval. The Main Studio Agent compared **Steady Glow** and **Pulsing Light**. All 18 handoffs appeared on Canvas. Neither proposed mission started.
- A separate **Plan from reply** run used one QA lead answer. The chosen proposal stayed in draft with the original revision. The QA answer recommended steady light but mentioned testing pulse timing. Read the advice critically before approving work. No player trial was conducted.

Windows Chrome checked the lead presets, draft and Scoped YOLO behavior, a live game, a marked preview and a gameplay clip in a phone-sized viewport. Native Omarchy and physical phones remain unverified. [Live Canvas tests](../test/live-canvas.test.mjs) · [Question, privacy and comparison tests](../test/canvas-questions.test.mjs)

#### Turn a reply into a project decision

In **Live Canvas**, choose **Use in a decision** under a shared specialist reply. The proposal opens separately, so you can keep the game or film and your unsent text in place. Add a line or both of your film and play cues to the direction if useful. Edit the wording, title the decision, choose **Accepted** or **Rejected** and give your reason. Recording a decision starts no mission. A private specialist conversation stays out of this workflow until you share its reply on Canvas.

Studio includes up to eight current decisions with new local specialist work and lead reviews. The original proposal and its link stay out of that decision packet. A specialist’s own conversation history, if applicable, is separate. New versions keep the source link and replace the prior decision for future work. Already drafted tasks retain the version captured at drafting.

Schema 109 adds a private link to the original reply. It leaves existing decisions unchanged. Before upgrading an existing host, [back up the stopped Studio](../README.md#back-up-and-restore-studio). For rollback, use the earlier executable with its matching pre-upgrade backup in a separate location. Preserve newer work for reconciliation.

#### Assemble a crew in Studio team

Open **Team** in a project. You can start before you have a game build or footage. Search by name, craft or department. Open a name for a private conversation. The directory shows counts of that person's questions and attached guides in this project.

Use a starting team for a first game loop, a short film, a playable scene, a living character, an engine problem, platform or film delivery, or a launch plan. Or choose **Add** beside two to six people across departments. A separate lead assigns their work. If you promote someone already in the order, the old lead takes their place. Move people up or down to decide whose idea each person receives.

For a playable scene, try *The ferry returns empty. What should the sound give away about the violin?* Turn on **Separate film and player cues**. Enter *At the second bell* and *Only when I turn*. The Storyboard Artist frames the image. The Gameplay Designer describes feedback, the Sound Effects Designer proposes a sound for each version and the Editor gives you a cut and a test. These are suggestions until you try them.

For an engine problem, select a specialist before choosing **Use**. The planning team works from the information you supply. To work with evidence, open **Review sources** in a separate tab. Check the exact version and passages there before sending a research mission. Choosing the lineup makes no external request.

**Draft mission** waits for approval. **Start crew now** runs in scoped YOLO. If planning permissions change, **Check permissions again** refreshes the action and keeps your unsent work in the open page. A refresh never submits a brief.

Studio treats the two cues as your directions. For this kind of handoff the sound role picks the source and texture while you control when it starts. Check the actual proposals before using them. A writer can suggest *The worker says “I saw her leave.”* A text-only specialist cannot claim to have watched your footage.

If a response ends mid-sentence, Studio can use its one correction attempt to ask for the missing decision. It asks for both film and play directions together if either is incomplete. The model gets the original request and the reason for the correction. Rejected wording stays out of that request. The next person receives a checked handoff or their step stops.

**Previous handoffs** links to the latest mission for each of up to four distinct orders among the last 24 custom handoffs in this project. Reusing a lineup sets only the lead and order. You supply the brief and cues. The project’s current decisions, guides and permissions still apply.

#### Take a lineup with you

In **Team**, choose **Download offline planner**. Open the HTML in a browser with JavaScript enabled. You can search the same roster, choose a starting team, switch leads and put two to six people in order while the workstation is out of reach. Nothing runs in the planner. Save your lineup before closing it.

For example, choose **Living character**. Ask the NPC Writer to decide what a dock worker is hiding. Have the Dialogue Specialist give them a line that hints at it. Put the Animator after the voice and behavior roles so a gesture can depend on the player's choice. Choose **Follow a handoff** to step through the crew. Move the behavior role earlier and see who will receive its suggestion. Each starting lineup offers an example. The planner shows practice questions. In an actual mission the lead creates assignments from your brief. In Studio, **Use this question** fills an empty brief. Edit it to fit your scene. A draft you already started stays in place.

**Save lineup** downloads a small JSON file containing the roles in order and the lead. You can save from Studio or the offline planner. **Open a lineup file** previews the names, then **Use lineup** replaces the current crew. If a role is unavailable the current order stays in place. Your search, brief and any separate film and player cues remain on this page.

The file carries no question, project, guide, credential, permission, prior work or approval. Check the roles and cues before you draft the mission or start the crew under the receiving project’s settings.

#### Clarify an answer with the same people

Open a finished crew handoff and choose **Clarify with this crew** under the reply that misunderstood you. Revise the full question. The lead, handoff order, original revision and any film and player cues stay fixed. You can clarify the lead’s assignments too.

For example, “turn” could mean turn on the radio. Try “The radio stays on. I turn to look behind me. What can I discover that someone facing forward would miss?” The creator’s new wording guides the whole crew. Everyone gets the earlier question and selected reply as context. After the first specialist, each receives the preceding new decision. A long selected answer is marked as an excerpt. Use the original handoff to read it in full.

**Draft for approval** creates a new planning mission. **Ask crew now** queues it under the current Scoped YOLO permissions. Compare the same person’s two answers and return to the exact earlier post. The earlier discussion stays unchanged. To change who answers, a cue or the revision, start a new handoff. Story checks, input reports and practice sessions have their own follow-up actions.

#### Ask the Project Lead to suggest a crew

On **Live Canvas**, choose **Ask the team** and **Suggest a crew**. Write what you want to make or fix. You can name a craft, an engine, a platform or the feeling you want the audience to have. Choose **Draft request** and approve the mission. In Scoped YOLO, **Ask lead** starts the Project Lead’s turn immediately. Only the lead gets this first request.

Try *The camera jitters when I leave an elevator in Godot 4.8. Check the docs, Reddit, forums, fixes and open source projects.* Studio matches familiar terms to the roster. The lead chooses who coordinates, orders the work, proposes a task for each person and suggests a test. This request only plans the work. Use the [engine research tools](#research-an-engine-problem) to collect actual sources.

Open **Proposed order** to read each person’s task, then choose **Review suggested crew**. Change the lead, people and order before sending. With a playable film the lead can choose a line from your brief and a way to compare watching with playing. Check **Give separate film and gameplay advice** and enter your own cues. Clear it for a single format. **Use handoff** returns to your unsent text. An empty draft can start with the original brief. Sending creates a second mission with the lead’s answer as context.

Name a lead to put that person in charge. For example, *Ask the Producer and Director how editing and narration should work together.* The Project Lead chooses one of them to lead the handoff. **Ask the named leads** opens a separate group question with both selected. You can edit the recipients or cancel without starting any work. When you ask the leads together, each suggests one idea, why it matters and a check to try. The Producer chooses one comparison and Studio supplies its two conditions. For example, act immediately or let the cue pass before acting. Keep the same build and starting point. The Creative Director describes the opening image and what to reveal.

For a playable film, choose **Ask the named leads**, review the recipients and select **Use team**. Open **Film and play · Edit cues** in the composer. Give each version its own trigger, such as *At the second bell* and *Only when I turn*. You can also turn off the split or add the two cues to another group of leads on that suggestion. Each reply keeps both labels. A new conversation starts without the old cues.

A lead who puts timing back into the scene description gets one more attempt to select an exercise from their own department. Studio marks the exercise, keeps your cues and accepts a quoted focus only from your questions. Try the comparison yourself. Wording checks can miss a contradiction, and a text reply cannot establish what actually happened on screen.

Search in **Ask the team** or **Studio team** using a craft or a familiar phrase. Try *3D sims style*, *FP shooter*, *Polyhaven textures*, *Earshot* or *QA*. A request for **Council of Judges** or **Improvement Council** opens the review for the saved revision attached to that question. With no saved version, choose one first. The judges review independently before the Improvement Council proposes a retest. Opening a review assigns no work.

A handoff fits six specialists plus a lead. **More roles in your brief** lets you review additional matches as separate questions. Check every suggestion, especially ambiguous terms and unusually long briefs. No automatic tool calls, media inspection or posting happens in either discussion.

If an engine or Blender specialist appears, choose **Research with** that person. For example, try “In Godot 4.8 on Windows the camera sweeps across the pier during a teleport. Check the docs and the forum.” Check the suggested fields, narrow the question and add [sources](#research-an-engine-problem). You can revisit the lead’s proposal from the research mission. Its opinions stay out of the source notes.

[Role matching and checks](../test/crew-suggestions.test.mjs) · [Engine suggestions](../test/crew-research.test.mjs) · [Phone-sized interaction and optional local handoff](../test/live-canvas.test.mjs)

#### Direct a handoff in Live Canvas

Use a handoff when one person needs to make a decision for someone else. For example, with a sailor in a rainstorm, the Fashion and Costume Designer can propose the shape of her hood. The Cloth and Deformation Specialist can check how it might move, then the Animator can propose a way to check the turn.

1. On **Live Canvas**, choose **Ask the team**. Select two to six people, even from different departments. Choose **Set a lead and handoff order**. Pick a studio leader or department head who is outside that group. Use the arrow buttons to change who goes first or last. **Back to separate replies** lets you change people or ask each person independently.
2. If you are directing both formats, choose **Give separate film and gameplay advice**. Pin a film cue such as *Second bell* and a player action such as *Turn whenever I choose*. Leaving either field blank uses a general timing label. The crew proposes the effects. The last specialist chooses a test that varies the time of input, compares against no input or checks consistency.
3. Choose **Use handoff**. Review **Handoff order** in the composer and ask your question. You can include an open revision or mark the moment as usual. **Draft handoff** waits for approval. In **Scoped YOLO** sending starts the planning discussion. The optional Main Studio Agent comparison still needs its own planning scope.
4. Read the lead’s assignments and follow the named replies. A specialist can keep or challenge a suggestion. Check the proposals against your brief before using them. The team only gets text and saved evidence. The discussion cannot edit the project or confirm the result of a test.
5. Choose **Reuse this crew** on the question to return to that lineup. The dialog keeps your unsent message and current preview. Older cues stay with the earlier mission, so set any timing you need for the new question.

#### Watch and play the same turn

In Studio choose **Try a playable film**. You can also open *The Second Bell* after a crew handoff with separate film and gameplay cues. This is an original training scene, separate from your project. No model, project or editor is required.

- Choose **Watch film**. Listen for the second bell, 2.25 seconds into the six-second shot. That is offset 54 in the 24 fps timeline. The clock shows elapsed seconds and frames starting at zero.
- Choose **Watch & play** for one continuous shot. Mina waits while the camera hands you control on frame 54. Or press **Skip to play** earlier. A held Skip cannot make her turn. When the button says **Turn now**, make a fresh press. With the button focused you can use Space or Enter. Compare the frame you took control with the frame you acted. Replay preserves both moments. If you wait, no new turn is recorded.
- Choose **Play scene** and **Turn now**. Play again and wait past both bells before acting. Waiting never stands in for a choice. Replay either of your two latest turns with its original hood. The triangle marks the turn. The two ticks mark the bells.
- Open **How the crew shaped this shot**. Compare **See the loose edge** and **Check the anchors** at offset 68. Use the arrow keys on the timeline to step one frame. The two fasteners hold the edge of the hood beside Mina’s jaw while the unpinned fabric moves. A small local cloth simulation drives this example. It does not run NeDO.
- When you open this exercise from a finished crew handoff, choose **Review with this crew** after two turns. Choose **Use my last two turns**, add an observation and check the recipients and cues. Playing again keeps the selected pair until you replace it. **Draft crew review** saves a new mission. In Scoped YOLO, **Queue crew review** sends the planning tasks directly. The same crew gets the timing and fit choices, your note and the prior specialist answer on its original revision. The note is a practice observation. It does not verify the project.
- If you changed both the hood and the moment of the turn, pause one replay and switch only the fit to see its effect. The last specialist proposes a different test on your project. If the connection drops, leave the review open and retry the same details. Studio reopens the same request. Unsent notes stay on this page until you close or refresh it.
- **Download offline exercise** gives you a fresh copy with the shot, sound, captions, lesson and replay controls. Your choices stay in memory on this page. The download contains no saved turns or project data. Without WebGL the captions, audio and timing controls remain available.

A local OpenBot handoff supplied the wardrobe suggestions and test. The Technical Art Lead assigned the Fashion and Costume Designer, the Cloth and Deformation Specialist and the Animator. The implementation and measurements are separate from their text proposals. [Cloth, sound and timing tests](../test/cue-rehearsal.test.mjs) · [Film to play checks](../test/playable-cut.test.mjs) · [Studio and offline checks](../test/live-canvas.test.mjs)

#### Check advice

Use **Check advice** on a specialist's shared Canvas answer. Select the numbered passage containing the recommendation and the one describing its test. The first two passages are preselected. You can choose the same passage for both if needed. The reviewer gets up to the first 1,600 characters of the reply, the original question and that answer's saved version evidence. Keep your current preview and unsent message open.

Edit the question and choose **Draft check** for approval or **Check · Scoped YOLO** to queue under that mode. A check uses one Plan task. GameBrain copies the selected passages from the saved answer. The Independent Evidence Reviewer explains what the test requires and where it agrees or conflicts with the advice, or flags uncertainty. Its proposed pass condition is an opinion. A review never records a player test or approves a release.

On 13 December 2026, local Qwen2.5 7B in Ubuntu WSL reviewed two supplied QA answers for the same fog scene. Earlier trials let the model choose its own evidence and it mistook counting flashes for the design. With the recommendation and test selected separately, it flagged counting flashes under a steady glow as contradictory and accepted a sound-off navigation check using the steady light. Two examples on one model cannot establish general accuracy. Check the quotations yourself before acting.

### Canvas reply plans

The Main Studio Agent can propose two missions from a shared Canvas reply and a creator’s focus. The planning request saves the selected advice and available assignments. The chosen option inherits that advice and the reviewed project decisions. The creator reviews the new draft under the current scope before starting it, including when Scoped YOLO started the planning request.

#### Canvas team plans

1. In **Missions**, allow **Plan** for Local specialist conversations and the Main Studio Agent. Allow the workers and actions you want the team to consider.
2. Open **Ask specialists** on a Canvas brief or shared reply. Select 2–31 people. Check **Ask the Main Studio Agent to compare replies**. Each specialist answers the same question independently. To pass work from one specialist to the next, start a [guided team discussion](#let-a-lead-assign-the-work) from your brief. The optional planning focus goes to the Main Studio Agent after everyone replies.
3. Leave both options open or ask for one project action versus planning first. For example, **Build now or plan first** requires an available build worker and a planner. Studio checks the assignments before saving the discussion. A portable build runs the configured pipeline on the existing source. Any implementation work needs its own assignment.
4. Approve the question mission or use its existing Scoped YOLO setting. If someone fails to answer, Studio keeps the finished replies and stops the comparison. You can still plan from one completed reply.
5. In **Live Canvas**, check the assigned action before expanding each option. When you request a specific action versus planning, Studio names the options from the validated assignments, such as **Build · Portable engine worker** and **Plan · QA & Playtest Lead**. The agent’s explanation can still suggest extra work. Expand the options to compare goals, tradeoffs and tasks. **Draft this mission** keeps the player and composer open. You can draft both options. Each has its own review and start action, including under Scoped YOLO. Studio rechecks the project scope at selection and authorization.

To test a specific message, choose **Build now or plan first** with the portable worker as the only builder. Try this planning focus with the wording from your project.

> Keep “Signal received.” readable with audio muted. Ask the QA & Playtest Lead to plan an observation.

The lead chooses which option to recommend and which check to plan. QA can compare the exact wording, find the first readable frame or ask a new player to read the message without a hint. Both drafts keep the quoted reference. A suggestion from another specialist stays in the conversation. Check the build for the message even if everyone expects it to appear. If you give two different quotes or ask for a creative change, review the free-form proposal and its assumptions.

For an earlier question, open **Plan from reply** on a specialist’s answer. Once all recipients have replied, you can use just that reply or compare all the replies from the same question. A group plan keeps the original source, question, named replies and planning focus. It includes up to 1,600 characters per reply within a shared 6,400-character budget. Follow the name to read a longer reply in full. Other threads and private consultations stay outside the comparison.

On December 13, 2026, Ubuntu under WSL ran the Gameplay Designer, QA & Playtest Lead and Main Studio Agent with Ollama `qwen2.5:7b` at digest `845dbda0ea48`. The team compared a browser export with preparing a playtest. After separate approval, the Node pipeline built the existing Lantern Relay fixture and the reviewed release served the same bytes on an isolated local Discover site. On Windows, the same model and Chrome at 390 CSS pixels completed the flow together. Canvas kept an unsent note and both expanded options during drafting. A tap on the released game showed “Lantern lit.”

The model sometimes described a new animation in its build proposal. The approved worker ran the configured export and the game kept its existing cue. Studio identifies this limit on the proposal and draft. Check the source, task and actual result before crediting any proposed change. Native Omarchy and physical phone testing remain open.

Run `node --test test/canvas-questions.test.mjs test/canvas-reply-plan.test.mjs`. Set `GAMEBRAIN_TEST_CHROMIUM` to a Chrome executable for the phone layout, or `GAMEBRAIN_TEST_CANVAS_TEAM_MODEL` to an installed Ollama text model for the real team rehearsal.

#### Preview a source change

Use this when a Canvas suggestion needs different game behavior. For example, try two taps to light a lantern while the released version still lights it after one.

**Propose and build in one mission** is available from Canvas and **Workbench → Review project source**. You can also start from a finding. Select one file or assign a [team edit](#team-edits), describe the change, expand this option and select the web builder. Include optional Browser QA steps like the ones below. **Draft edit and preview** saves the entire sequence for authorization. With Scoped YOLO, **Start edit and preview** starts the sequence directly. Repeating the same submission opens the same mission.

Only choose this combined route with trusted build tools and projects. Tools may run generated code with the Studio host’s permissions before you see the edit. The change goes into a staged copy. A missing replacement or a changed build input stops the build. **Pause dispatch** holds the next task. Use **Resume dispatch** to continue under the same scope.

The progress panel tracks each specialist. **Play staged change** opens the private revision as soon as the build finishes. If a playtest fails, **Review failed check** opens its finding. The game remains playable. The working file, revision acceptance and publication each have their own controls.

**To inspect the replacement before authorizing a build**, use the separate review route.

1. Set up [local source review](#embedded-source-review) with native Codex and `GAMEBRAIN_CODEX_REVIEW_MODEL` set to an installed Ollama text model. In **Missions**, allow **Plan** for the Project Source Review Specialist and **Build** for a local web builder in the same workspace.
2. Expand an option from a single reply or team plan. Choose **Propose a code change**. Use **Browse project files** or type a relative path to select one UTF-8 file up to 12 KiB. Describe the exact change and how to check it. Choose **Draft source review** and authorize the draft. The specialist receives the chosen option, planning focus and recorded project decisions as context for your request.
3. Read the before and after text. Choose **Preview without applying** on the completed proposal. This also works with a standalone change proposal from Workbench. Select **Vite**, **Godot Web** or **Portable browser export**. Check the Godot preset when applicable. Portable projects must declare the edited file and every required build input in `gamebrain-pipeline.json`. Only run trusted projects. Build tools execute locally with the host account’s permissions.
4. For automatic checks, configure [Browser QA](#browser-qa-missions) with `GAMEBRAIN_BROWSER_EXECUTABLE` and allow **Test**. Expand **Check the preview automatically** and choose a profile. For the Lantern Relay test game, use the phone profile with these steps.

   ```text
   tap #pulse
   expect text #status | Signal waiting.
   tap #pulse
   expect text #status | Lantern lit.
   ```

5. Choose **Draft playable preview**, review the build inputs and authorize the mission. Studio checks the original file and build snapshot, stages the replacement and verifies the builder’s receipt before saving a private revision. Use **Play staged change** to try it in Canvas. A failed check creates a Workbench finding. You can build a new preview from the same proposal and retain both results.
6. To keep the edit, allow **Improve** for the source specialist. From a passing playtest, [apply and retest the preview](#apply-a-passing-preview). To save just the edit, follow **Open the source proposal** and select **Draft apply mission**. Review and authorize either mission separately, even with Scoped YOLO. **Undo this edit** creates a separate restore draft. The released game stays on its existing revision until you accept and publish a new one.

On December 13, 2026, the [Canvas rehearsal](../test/canvas-reply-plan.test.mjs) used Windows Chrome at 390 CSS pixels, local Ollama `qwen2.5:7b` and native Codex through the OpenBot transport. The owner’s instruction specified the new threshold. The model proposed the exact replacement. The portable export stayed dark after one tap and lit after two. Applying and undoing the edit restored the original file. Discover kept serving the original release on the isolated test site. A separate scripted run repeated the preview with a deliberately incorrect expectation and recorded a finding.

The [builder tests](../test/roundtable-web.test.mjs) used scripted proposals and real exports. Chrome checked the revised success message in the Three.js game built by Vite 8.4.1 and the four-pulse tuning log in Godot Web 4.7.2. Both rejected stale source. The Godot check verifies the loaded setting. Physical phones and native Omarchy still need a rehearsal.

The combined mission ran on both builders under mission approval. The Canvas rehearsal used Scoped YOLO with a portable export. Windows and Ubuntu under WSL produced the same edited file and restored the original. An earlier local planning run suggested adding a beacon name to the required message. Studio now places the creator’s focus after team suggestions and asks the planner to preserve exact wording. Check the actual preview against your requirements even when the plan sounds right.

With `GAMEBRAIN_TEST_CHROMIUM` set, run `node --test --test-name-pattern="a phone follows|combined preview" test/roundtable-web.test.mjs` to check live progress, the failed-check link, scope changes and missing or stale input. This rehearsal uses a local test builder by default.

For the live Canvas run, set `GAMEBRAIN_TEST_CANVAS_TEAM_MODEL` and `GAMEBRAIN_TEST_CODEX_SOURCE_MODEL` to the installed model, `GAMEBRAIN_TEST_CODEX_EXECUTABLE` to the native Codex executable and `GAMEBRAIN_TEST_CHROMIUM` to Chrome or Chromium. Run `node --test --test-name-pattern="Installed Ollama specialists" test/canvas-reply-plan.test.mjs`. For the builder checks, keep the browser configured, set `GAMEBRAIN_TEST_VITE=1` and `GAMEBRAIN_TEST_GODOT_WEB` to the Godot executable with its Web template installed, then run `node --test --test-name-pattern="preview one source proposal" test/roundtable-web.test.mjs`.

#### Single reply rehearsal

The workflow test uses a QA reply to propose a browser build, runs a real Node-backed portable pipeline after approval, and plays the accepted Lantern Relay export from local Discover. Phone-width Chrome exercises plan creation and verifies the lantern’s response to a pulse. The planning responses use a model fixture. [Canvas reply plan test](../test/canvas-reply-plan.test.mjs)

On December 6, 2026, a separate Ubuntu 24.04 run used Ollama 0.17.0 with `qwen2.5:7b` at digest `845dbda0ea48`. The QA & Playtest Lead recommended the exact visible cue. The Main Studio Agent read that saved reply and proposed a scoped Build option with the same wording. After separate authorization, the native Node pipeline exported Lantern Relay. The reviewed local Discover release served the exact export, and Chrome at 390 CSS pixels showed “Lantern lit.” after a tap. The rehearsal used the existing browser fixture and an isolated runner. [Live Ubuntu rehearsal](https://github.com/TheCrypDough/GameBrain/actions/runs/47696303070) · [Ollama model](https://ollama.com/library/qwen2.5:7b)

For a live rehearsal, run `node --test test/canvas-reply-plan.test.mjs` with `GAMEBRAIN_TEST_CANVAS_REPLY_MODEL` set to an installed Ollama model and `GAMEBRAIN_TEST_CHROMIUM` set to a Chrome or Chromium executable. Set `GAMEBRAIN_OLLAMA_ORIGIN` if Ollama listens on a different loopback port. The test creates a temporary Studio with an original browser fixture. It checks that the two local model calls used the recorded model digest and that the build stayed in draft until separately authorized.

**What the lead reads.** Each selected reply contributes up to 1,600 characters, with a combined budget of 6,400 for a group. If a reply is longer, Studio prefers a complete sentence, then a word. The planning page shows the same excerpt the lead receives and links to the full reply. If a group leaves less room for your selected speaker, you can also preview the longer individual excerpt. Put any essential condition in **Planning focus**. Your original discussion stays intact.

**Choosing the size of a plan.** With Plan and Build in scope, select **Build now or plan first** under **Mission comparison** to get one existing build task alongside one planning task. This works from a single reply and a group discussion. Other permitted actions are available when their workers are ready. Leaving the comparison on its default lets the lead choose the number of tasks in each option. Choosing an action here never runs it.

**Choosing a planner.** When comparing a specific action with planning first, use the full role name in a final sentence in **Planning focus**. For a game, try “Ask the QA & Playtest Lead to plan a playtest with sound off.” For a film, try “Ask the Editor to plan a silent viewing.” The role needs to be available for this discussion. If Studio recognizes the choice but cannot assign it, the form retains your draft. Questions, quotations and conditional suggestions leave the choice open. Check the name on the Plan card before you proceed.

**Checking the build.** When one option is a single portable build, Studio describes the configured build of the existing files. The other option and original discussion stay available. A single short phrase in double quotes in your focus can be carried into the build instructions as wording to check. Open the result and try it. If the behavior you want is missing, use **Propose a code change** to request an edit and preview it separately.

When a reason, goal, tradeoff or task instruction reaches its character limit without a closing mark, Studio requests one shorter plan from the same local model. A second incomplete result leaves the work unassigned. A subscription cannot use this retry. Review the wording and assignments before accepting either option.

To exercise the same workflow with OpenBot and local inference, set `GAMEBRAIN_TEST_CANVAS_LM_STUDIO` to a loaded LM Studio model ID, `GAMEBRAIN_TEST_CODEX_EXECUTABLE` to the native Codex executable and `GAMEBRAIN_TEST_CHROMIUM` to Chrome or Chromium. Use `GAMEBRAIN_LM_STUDIO_ORIGIN` for a different loopback address. Run the following in the repository.

```sh
node --test --test-concurrency=1 --test-name-pattern="OpenBot LM Studio ·" test/live-canvas.test.mjs test/canvas-reply-plan.test.mjs
```

This opens temporary projects for two conversations, an open-ended comparison, an explicit comparison from one reply and a plan from two specialists. A separate text exercise checks that the Editor keeps the film planning assignment when comparing a possible render with a silent viewing. It generates no footage. The exercises use the installed local model through the OpenBot transport. The release stays inside the test Studio.

To check a live switch, also set `GAMEBRAIN_TEST_CANVAS_SECOND_OLLAMA` to a local Ollama model tag. Set `GAMEBRAIN_OLLAMA_ORIGIN` only if Ollama is on a different loopback address. The test assigns the Gameplay Designer to Ollama, queues a group question, then switches that designer to LM Studio. It checks the saved task link, verifies the model used by each person, opens the approved export, and asks the designer a new question. The first answer keeps its original model. The second uses the new selection.

```sh
node --test --test-name-pattern="OpenBot mixed crew" test/canvas-reply-plan.test.mjs
```

The browser check taps **Send pulse** and reads **Lantern lit.** in the existing game. Comments about other effects are advice and need their own implementation and playtest.

### Project decisions

The creator can record the accepted direction or rejected alternative for a project and why they chose it. Saving a new version keeps the earlier decision visible in history. Studio freezes up to eight recent current decisions when drafting a lead review, named local specialist task or specialist question. The reviewed version follows a chosen roundtable proposal into its mission, including a Scoped YOLO handoff. The mission page exposes its original snapshot. [Lead review verification](../test/lead-review.test.mjs) · [Specialist thread verification](../test/specialist-conversations.test.mjs)

#### Story bible

An accepted direction becomes a story fact only when you choose it. For example, the keeper counts boats by sound because steel shutters cover every window. A film can show the shutters closing. A game can let the player count the returning boats by their horns.

1. Open **Project decisions** and record the rule as **Accepted**. Choose **Add to story bible** there or open **Story bible** on the project. Use decision history to find older sources.
2. Choose a topic and where the rule applies. You can keep a fact for film, play or both. Choose the whole project, a named scene or branch, a saved revision or a specific shot. On any saved storyboard version, **Add a story fact for this shot** starts with that placement. Two shots that use the same media still have separate identities.
3. Use **Find a fact** to search the current list. The Film and Play filters both include shared facts. **Source decision** opens the exact decision, even after it moves to another history page.
4. Change the scope or retire an entry to make a new version. A revised source puts its old fact on hold. Review the revised decision and choose explicitly whether it belongs in the bible. Previous versions retain the original direction.

The bible is private to this Studio project. Saving a fact does not start a mission, modify a shot or change a public release. The existing recent-decision context remains separate.

Schema 111 adds the private version history. Existing decisions start outside the bible. Before upgrading a working Studio, keep a verified backup with its assets. The [recovery checks](../test/story-bible.test.mjs) upgrade a synthetic schema 110 project and reopen its selected revision and scene after a relocated restore.

##### Check continuity with the story team

On **Story bible**, choose **Check continuity**. **Check here** opens the location of one fact. On a saved shot, **Check continuity** starts with a copy of the framing and action text. Repeated placements stay separate.

1. Choose Film or Play, a location, then **Show facts**. This offers applicable project rules and facts for that exact location. A named scene and a branch with the same name remain distinct.
2. Select one to four facts. Review the team as you go. Use one line for each action or choice, up to eight. Choose **Line to rewrite** when one decision must stay put. In a game, put the player's choice on the first line and let the Game Writer change only the consequence on the second line.
3. Allow Plan for Local specialist conversations. In Mission mode, review the draft and approve when ready. Scoped YOLO queues the check when you submit. The Narrative & Worlds Lead delegates the selected topics. Each specialist gets the earlier suggestions. The Screenwriter or Game Writer proposes a single replacement.
4. Read both versions. The Narrative Continuity Specialist gets each scene and rule separately without the earlier opinions. **Fits** means the reader thinks the text follows the rule. **Possible conflict** includes matching excerpts from the rule and the scene. If a second reading cannot support the concern, **Check wording** keeps it visible for your judgment. **Unanswered** means the reader needs more information. A reader can misinterpret a line. Open **Source decision** to compare for yourself.
5. **Decide about the new line** opens a blank decision. You can copy the suggestion into your direction, edit it, accept or reject it, or leave without saving. Adding an accepted decision to the story bible is a separate choice.

These are private text suggestions. The local planning crew gets the selected facts, your scene, their assigned guides and the relevant handoffs. A continuity check adds no media, rationale, unselected facts or project brief to its prompts. It changes no scene, saved decision, public release or Director exchange. A changed fact stops later work. An unrelated addition leaves the mission intact. Completed comparisons retain the text and links from the earlier version. [Checks for both workflows](../test/story-continuity.test.mjs)

##### Bring a proposal back to the work

For **film**, open **Check continuity** on a storyboard shot. Use the saved text for the check. From the completed comparison, choose **Try this in the shot**. Review the Screenwriter's line and any open questions. You can revise the line before choosing **Save a new storyboard version**. If another shot edit has moved the board forward, start a new check on that version. The previous board stays available. The new version keeps the order, timing, footage, stills and sound notes. Changing the action description does not render footage.

For a **game**, open the editor for a saved illustrated choice game. Check the objective, scene and clue, consequence or ending. If there's a preceding player choice, you decide whether the crew gets it. The writer can only change one line of the selected text. Choose **Try this in the game**, review or edit the line and select **Save a playable copy**. Play both choices in the new revision. Their wording, paths and sound cues stay intact. Changing the length of a clue keeps both actions on the same buttons in the copy, its rehearsal and its Godot export. You can return to the comparison from the player.

Each check can produce one private copy. The comparison keeps the original and the writer's proposal. If you supplied a different line, it appears separately. The crew has not reviewed your edits. A copy has its own identity. A fact limited to an earlier shot or revision stays there. The story bible, release and Director exchange stay unchanged. A new playable revision needs its own playtest and release review.

In a local OpenBot rehearsal, the Screenwriter used sound to count the boats behind shutters. The Game Writer kept the door closed when the player kept the key. The second reading still raised a wording question. These were text suggestions from a local Qwen model. [Storage, privacy and touch checks](../test/story-continuity.test.mjs)

##### Keep one fact after a shot moves

In the **Story bible**, an earlier shot can offer **Compare with the latest shot**. Check the neighboring shots, sequence intent and what is still true in the new order. A harbor shot can move from second to first. Another appearance of the same image stays separate.

If the scene, branch and film or play scope still fit, confirm and choose **Keep on version**. Studio creates a separate fact at that placement using the same accepted decision. Follow **Original fact** to inspect the old scope. **Check here** starts a fresh continuity review. A later decision change still affects both entries. Retiring one entry leaves the other alone.

The placement must survive every saved version of the same storyboard without a change to its picture instructions, sound, media, trims, staging or format. A missing or ambiguous shot stops the comparison. If the creative direction changes, review that work and choose the appropriate scope in the ordinary fact editor. A cut never inherits a prior review or a release decision. Director’s exchange stays separate. [Continuity tests](../test/story-continuity.test.mjs)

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

#### Plan a preview in plain language

Use the same local text model and Browser Playtest setup as [QA Lead planning](#qa-lead-playtest-planning). Allow **Plan** for **Local specialist conversations** and **Test** for **Browser Playtest Specialist**. From either preview route, open **Check the preview automatically**. Choose **Phone** to test taps.

Under **Let the QA Lead run the check**, enter one player action per line. For example, try the following on a game with a channel selector and a pulse button.

```text
Choose channel 7
Tap Pulse three times
```

Choose **Visible text** and enter the exact final message, including punctuation. You can also check a control value, a console message or the [first call to a cinematic event](#ask-the-team-to-connect-a-missing-event). A game with a slow startup can supply a ready message in **Wait for game startup**. Studio waits for that message during both inspection and playback.

Use **Tap**, **Click**, **Press**, **Select** or **Choose** to specify the action type. End the line with “twice” or a count such as “4 times” to repeat. Studio accepts up to 14 inputs. The QA Lead receives the objective and the [controls Studio recognized](#qa-lead-playtest-planning). It can select the wrong control or option. Review the executed steps with the report. For intermediate assertions, coordinates, controls that appear later or a specific sequence of selectors, leave the scenario empty and write **Playtest steps** instead.

The preview authorization includes inspecting, planning and running the check. **Pause dispatch** holds the next task. To review a generated plan before authorizing playback, build without automatic checks and use **Ask the QA Lead to plan** on the saved revision. Automatic preview repairs and the final rebuild reuse the original steps without asking the lead again.

On December 13, 2026, a [phone-width Chromium rehearsal](../test/roundtable-web.test.mjs) used local Ollama `qwen2.5:7b` and Codex. The Main Studio Agent chose the team. An early QA response included 14 actions for a two-tap request. Studio now requires one choice per line and expands repeats itself. The rerun checked two taps and the exact success text on the preview and rebuilt game. Scripted QA choices also exercised real Three.js and Godot Web exports, including a dropdown, keyboard input and a console check.

#### Use the playtest to assign work

Choose **Let the Main Studio Agent assign the team** together with **Let the QA Lead run the check**. Review the suggested files, describe the change and give the player actions and exact result. Studio includes the actions, counts and expected result when the Main Studio Agent compares each file. The QA Lead chooses controls later from the actual preview. Manual playtest steps and owner-assigned teams follow their existing paths.

For each proposed edit, Studio checks that the quoted original text occurs exactly once in the selected file. It skips missing, repeated, unchanged or potentially truncated quotes. The comparison uses short excerpts, so quotes reaching the 120-character limit are treated as incomplete. Review the lead’s report for skipped files. The specialists still write their own proposals, which can differ from the lead’s advice.

For a confirmed match, the specialist sees the original line number, nearby code and the suggested replacement alongside its own file. If a specialist declines, the report includes its explanation and suggested check. A repair uses the failed playtest and previous edit instead of sending that original match again.

If the lead marks at least two files for editing but fewer than two changes pass the quote checks, the same local model can write general briefs once for files it marked. The report identifies this case. Each assignment still needs its own file and specialist. When fewer than two files need work, use a single-file proposal.

On December 13, 2026, the [menu rehearsal](../test/roundtable-web.test.mjs) gave the lead three suggested files. It assigned the threshold and success message to two specialists. Studio skipped a clipped suggestion for the entry page. The QA Lead chose channel Seven, tapped Pulse twice and confirmed “Channel secured.” A separate approval applied the edits in a temporary project and rebuilt it. The original check passed again. An independent browser check confirmed that two taps on the wrong channel and the first tap on Seven left “Waiting” on screen. The entry page stayed byte-for-byte identical. This is a small browser game in phone emulation. Larger projects, other models and physical devices need their own checks.

The Windows engine runs used local Ollama `qwen2.5:7b`, Codex and phone-width Chromium. In Three.js, a specialist first missed a string in the larger station module. With the matching excerpt, the team renamed the pulse button and changed the success text. The QA Lead selected channel 7 and tapped three times. In Godot 4.7.2 Web, the existing smoke test rejected an attempt to rename the success message. A second brief preserved that message, renamed the button and required four pulses. The general briefs assigned the JSON and GDScript edits. The QA Lead used the keyboard and checked the game log. Both successful runs applied changes with separate approval, rebuilt, repeated the same checks and compared the two saved files with the intended edits.

To rerun the optional engine checks, set `GAMEBRAIN_TEST_CODEX_SOURCE_MODEL`, `GAMEBRAIN_TEST_CHROMIUM` and the native Codex path if needed. Set `GAMEBRAIN_TEST_VITE=1` for the Three.js fixture or `GAMEBRAIN_TEST_GODOT_WEB` to the Godot executable with matching Web export templates. Run `node --test --test-name-pattern="local leads assign" test/roundtable-web.test.mjs`.

#### Apply a passing preview

Open a passing **Browser playtest** task in a source preview mission. Choose **Draft apply and retest**. This works for a single file or a team, including previews built from a previously reviewed proposal. Allow **Improve** for Source Review, **Build** for the original web builder and **Test** for Browser Playtest in the same workspace.

Review the replacements and authorize the draft. Studio checks the project against the original or already applied source, writes the approved changes, then rebuilds with the saved Vite, Godot Web or portable web settings. Portable web exports run in a temporary copy of their declared inputs. Studio checks the saved files and source fingerprint before replaying the same steps at the same browser size. A successful replay adds a new private revision with its own report. Repairs also keep the retest with the original Workbench finding.

If the build or playtest fails after the edit, your files keep the change. Check the task report and use **Undo this edit** on the completed edit to draft a restore. A failed playtest can leave a playable revision for investigation. A missing or inconsistent receipt stops the mission. No apply mission accepts or publishes a release.

Use **Play rebuilt project** to check the new version. Its report links to the review council, listing preview and launch copy for that revision. Accept the revision separately before publishing. Undoing a project edit leaves published files unchanged.

On December 13, 2026, [the browser rehearsals](../test/roundtable-web.test.mjs) used native Codex and local Ollama on Windows and Ubuntu under WSL. After a portable web game passed the replay, the test accepted and published the rebuilt revision on a temporary local Studio. It undid the working edits, checked the released files still matched the accepted build, then withdrew the fixture release.

Separate Windows tests used scripted edits with Vite and Godot Web. Chrome at 390 CSS pixels followed authorization through the replay without reloading the progress page. Changes to an unrelated input, the pipeline file and worker receipts stopped the affected missions. A test exporter produced a different message from unchanged source. The replay caught the error, opened a finding and left the rebuilt game available for inspection. An authorized undo restored both files. Physical phones, native Omarchy and public hosting still need verification.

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

#### Release candidates from Canvas

The owner selects two to eight mapped workers on a game brief and can save a desktop startup assertion. Studio verifies matching source and engine versions before convening the leads. The leads see the target platforms and the requested check. Both options use the same frozen worker plans and differ in what they ask the creator to review. Mission approval keeps the chosen candidate in draft until approved. Scoped YOLO starts the recommendation under the saved scope, and pausing the roundtable holds its child missions. The candidate keeps its link to the brief and lead review. [Multiplatform candidate workflow](#multiplatform-release-candidates)

Windows Chrome at 390 CSS pixels drafted the roundtable from Canvas. In Mission approval, the chosen option stayed private and undispatched until the creator approved it. In Scoped YOLO, the recommended child started when the roundtable completed and waited while its parent was paused. The fixture used two portable worker processes. It verified repeated submissions, access after a scope change, the saved source fingerprints and rejection of source changed after the review. [Canvas and worker regression](../test/network-matrix.test.mjs)

On December 6, 2026, an Ubuntu rehearsal ran the *Weather Signal* roundtable first with fixtures and then with Qwen2.5 1.5B through Ollama 0.17.0. The creator-side test chose the recommended option and authorized it separately. Native Godot 4.7.2 passed all four source tests before delivering Web, Linux, signed APK and signed App Bundle artifacts to private review. The exact packaged Linux player passed its startup check. Native Omarchy and a mixed roundtable across separate physical hosts remain open. [Ubuntu verification](https://github.com/TheCrypDough/GameBrain/actions/runs/47710831127) · [Ollama model](https://ollama.com/library/qwen2.5:1.5b)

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

Open **Team** and search by a craft, tool or task. Try **transparent PNG**, **Earshot**, **forum fixes** or **game engine**. Each specialist describes what they will check. The review councils work from a saved revision.

In a project, open **Installed skill** on a person’s page. For example, ask the Blender Camera and Shots Specialist how to keep a parcel hidden until the camera clears a doorframe. Test the advice on simple shapes. The skill explains what to compare at the opening, middle and end of the shot. Follow the handoff link to see what the next specialist would need. The link never sends a message.

New open planning assignments pin the [selected specialist’s method](specialist-roster.md#skills-for-each-role). Check the version and fingerprint on the mission. A pending request cannot silently adopt an edited method. Start a fresh request for the new edition. Older tasks without a pin keep their original instructions. Separate procedures continue to handle tools, file edits, camera panel pairs and restricted evidence checks. Review advice before acting on it.

For a short private reply, end your question with a separate sentence such as **Under 35 words.** or **At most 50 words.** The first allows 34 words and the second allows 50. Studio saves that limit with the question and counts the entire answer, including labels. The supported maximum is 150 words. If the first draft runs long, the same local model can try once more. Only a complete answer within the limit is available to share. Instructions about a character’s lines or the size of a particular panel stay in the creative brief.

#### Check the numbers in a reply

On a specialist’s page you can try a calculation before sending a message. The Editor follows one cue through two cuts. Lip Sync compares source samples with exported frames. The Campaign Analyst checks how many tracked visits led to a first start. The RPG Specialist compares two stacking rules and the Crafting Designer checks cancellation against completion.

For example, enter **48 72** as the earlier shot lengths, then **60**, **36** and **67** for the in point, length and cue. A change of **−2** moves your listening point from frame **127** to **125**. The gesture is still seven frames into the shot. Count frames from zero.

In a new private conversation the selected local model can pick values from a matching question in English. Studio does the arithmetic. Choose **Check or change these numbers** to inspect what it read. Correct any mismatch before using the result. Equipment and crafting replies use clearly marked examples. Type your actual values in the worksheet. A missing link between a visit and a start leaves the rate unknown. Short replies and camera boards use their own formats.

The [Film Delivery Specialist](specialist-roster.md#find-a-sync-change-before-retiming-the-film) traces sound through the approved cut, encoded file and two players. Try **Growing offset**. Select **File vs cut** and **Hear gaps at 5×**. The higher tap starts alongside the lower one and falls behind on later cues. Switch to **Player A vs file** to hear what a match sounds like. In a new private conversation without attached direction, Studio can also compare three explicitly labelled sync readings per row directly. Playback illustrates the measurements you enter.

Changes to a worksheet stay on this page. They send no message, spend no credits and leave saved replies alone.

#### Board one moment for film and play

Save a decision with the intended triggers on separate lines. For example, use **Film · At the second bell** and **Play · Only when I turn**. Add any staging notes below them. In **Project decisions**, select **Ask for Film and Play panels**. This opens the Storyboard Artist’s question form. Review the wording before sending.

The artist chooses the shot size, focus area and movement for each panel. Studio inserts the two saved cue lines exactly. The artist can frame a moment differently without assigning the player a new action. These are written camera plans. They do not alter any shots or input.

In a conversation with the Storyboard Artist, you can also ask for “one board panel each for Film and Play” when there’s one current pair among the recent decisions. With multiple pairs, select one by name. Choose **Open reply** for general advice. The question keeps the approved decision as it stood when drafted. Check the direction and word limit on the mission before approval. If you revise the decision, use it for a new question. Only selected replies go to Canvas.

Choose **Try both cameras in 3D** on a completed pair. Studio uses the two framing plans in The Second Bell. Mina stands in for the subject in your board. Her body, eyes, rain hood and the harbor use the same animation under both cameras. Film cues her on the second bell. Play waits for **Turn now**, even if both bells have sounded. A push or pull starts at the turn and takes two seconds.

Switch cameras mid-motion to pause. Compare the same frame. Try reading her eyes and then the horizon. Replaying your turn starts with the Play camera. **Download both cameras** saves a standalone HTML exercise with the artist’s camera settings. Your title, cue lines, briefing, messages and recorded turns stay in Studio or the current browser session. The exercise does not render or change your production scene.

With `GAMEBRAIN_BLENDER` set to Blender on the Studio host, choose **Build and download .blend**. If you rehearsed with a composer, select **Pack score** A or B first. The new file contains the two animated cameras, the sea, both bells and the gust. A scored file adds a fourth sound strip. All sounds are packed, so you can move the file on its own. The download leaves your Library and any open Blender project alone.

Open it in Blender. Press **Shift + Left Arrow** to return to frame 0, then **Space**. The 144 frames run at 24 fps. Watch for the first bell at 16 and the turn at 54. Open the Video Sequencer and mute the score. Can you still read Mina's decision? Select PlayCamera and press **Ctrl + Numpad 0** over the viewport to compare the same timing through the other lens. For a player-controlled turn, use the Godot project below. Studio's picture renderer leaves the audio to the film mix.

**Save scene and mix to Library** creates two linked versions for the take you choose. The Blender file keeps the editable tracks. The WAV is the six-second film mix from the same camera kit. A, B and the version without music are separate choices. On a repeat save Studio checks the existing files and pins them again. If only one is pinned, **Pin both again** reunites them. Either Library entry links back to its partner and the original rehearsal.

Choose **Frame the turn in Blender shots** to work with the Blender Camera and Shots Specialist. The form opens on the saved scene, FilmCamera and frames 54 to 77. Try PlayCamera on those frames to compare the same turn. Draft the render under the project's current scope. The render is a silent picture preview. Open **Film mix** for the full soundtrack. A save alone never starts a render or publishes the result.

Studio schema 110 records each pair against its own storyboard message, optional score mission and selected take. Existing pins keep their identities. Studio never infers links from a filename. Stop the Studio and back up its database and managed assets together before upgrading a populated host. For rollback, restore the previous backup into a separate directory and use the matching older Studio version.

To check the native handoff locally, set `GAMEBRAIN_TEST_BLENDER` to the executable and `GAMEBRAIN_TEST_FFMPEG=1`, then run `node --test test/camera-kit.test.mjs test/score.test.mjs`. The test reopens both files away from the temporary stems, checks the strip positions and compares each stereo sample to the rehearsal.

**Download Blender and Godot kit** takes the two cameras into an editable scene. Unzip it into a new folder. Both cameras use a single performance at 24 fps. The package contains original practice geometry and sound. Your title, private instructions, stills, cue lines and recorded turns stay behind.

- In Godot 4.8, import `project.godot` and run the main scene. Watch (F), play (P), then use **Turn now** or Space. In **Watch & play** (T), press Space or gamepad A to take control before the second bell or let the camera change at frame 54. A fresh press turns Mina. **Replay turn** (R) keeps both the handoff and the turn. Remap `north_sound_turn` in Project Settings → Input Map. The mix keeps the sea, bells and gust separate so the wind only starts on the turn.
- In Blender, set 24 fps, frames 0 through 143 and 1920 × 1080, then import `harbor.glb` into an empty scene. Choose FilmCamera and add `film.wav` at frame 0. Compare frame 54 and frame 102. Switch to PlayCamera to check the same pose from the player’s angle. Save a new `.blend` to keep your changes.
- Other glTF editors can use the GLB as a timed reference. Check the two lenses and import settings in that editor. The [camera kit tests](../test/camera-kit.test.mjs) cover all 144 samples and include optional native Blender and Godot checks. The editable harbor uses simpler geometry and sampled cloth shapes in place of the browser weather effects.

**Try these cameras on project art** opens the image picker when the Studio Library is configured. Pin a PNG, JPEG or WebP up to 4 MiB to this project. Select its exact version and tap the subject in the source image. On a keyboard, focus that image and use the arrow keys. Hold Shift for bigger steps.

Compare the two crops **On cue** and **Two seconds later**. Try a phone frame. Can the viewer see both the person and what they’re looking at? **At image edge** means the source ends before the subject can reach the intended place. Try a wider source or change the format. This is a framing test on a still. Check perspective and motion in the 3D rehearsal.

**Download both frames** saves a local PNG of the current comparison. The sheet includes camera settings. Check **Include my two cue lines** if you want those words on the sheet. The [frame study checks](../test/panel-art.test.mjs) cover guide removal, project access and source integrity. The model receives no image in this workflow and the original stays unchanged. Confirm sharing rights before sending a sheet.

[Conversation checks](../test/specialist-conversations.test.mjs) cover role and project isolation, the phone layout, older decisions, replies after a revision, rejection of extra cues and the short answer limit.

#### Give control back after a cut

Ask the engine specialist to investigate a problem. Enter your actual version and target. In **Give control back after a cut**, start with the suggested test for that engine. **Add test to question** keeps your words and appends the proposal once if it fits. Describe the behavior you actually saw. A proposed test is not a result.

For example, when a player holds Skip through the last film frame, the first game frame might read the same press. The [Godot 4.8 Input manual](https://docs.godotengine.org/en/4.8/classes/class_input.html) distinguishes global polling from event handling. Compare the menu event with the first input poll. Release the button and press it once more. Count the turns and check that Skip still works during the film.

- **Check the reference** asks the Studio host to look for specific terms on one fixed public page. No question, notes, source file, cookie or version field goes out. Compare the page to your build. **Add to manual notes** copies a short Studio summary, its source and the date. You can edit it before submitting. A change to the document or an unavailable page can prevent a match.
- Construct 3 uses its linked manual directly. A custom engine needs its own material. Enter a short, shareable excerpt. The [reference list](../src/control-reference.mjs) covers every current engine role. Public documentation, sample code and actual behavior on your target are different kinds of evidence.
- Choose **Include the Controls Designer** to get an independent test. The designer starts from the question and transition exercise without reading the source excerpts or other replies. The engine specialist receives both the test and the researchers’ readings. The fixes specialist proposes a change and rollback, then a reviewer identifies what needs proof. The study follows your existing planning approvals.
- On either Blender team, use **Switch cameras on a cut** to include the Cutaway and Sequence Planner. A camera marker can change the active view. Verify player input in the receiving engine separately. Measured import reviews keep their own timing check.

Run `node --test test/control-reference.test.mjs`. Set `GAMEBRAIN_TEST_CHROMIUM` for the touch flow. `GAMEBRAIN_TEST_CONTROL_PAGES=1` contacts each connected documentation source once.

##### Try the Godot input sample

On a completed investigation with the Godot Specialist and Controls Designer, open **Does Skip also turn the character?** You can download the [three sample files](../src/control-test/README.md) even without a connected worker. The ZIP contains no project files or notes.

1. Allow local planning and Godot tests. **Draft a Godot input test** creates a separate mission for approval. With scoped YOLO, **Run the Godot sample now** starts it immediately.
2. The local Godot 4 worker runs the same sample in a temporary folder at 60 simulated frames per second. The focused overlay consumes the first press. The player should turn once, on the next press.
3. Compare polling the button, waiting for a sampled release, and handling unconsumed events. Each method gets four trials. Both Space and gamepad A have a regular release and a release followed by a press between frames.
4. Read the Controls Designer’s next check, the Godot Specialist’s suggested change in a duplicate scene and the Independent Evidence Reviewer’s challenge. Open **Compare with the original proposal** to see why the team might change course. The specialists receive the question, version, target, the first proposed step and its prediction alongside the measurements. Studio omits the appended manual notes.
5. Choose **Try Watch & play in The Second Bell** to practice on the browser stage. Click **Watch & play**, hold Space to take control early, and only press again when Mina should turn. Check the two frame numbers under the player. You can wait beyond the end of the film.
6. Choose **Mark this moment for the crew**. Your selection records the scene revision, the original film cue at frame 54, when Skip or the bell gave you control and when you pressed again. If you waited, the crew sees how long you waited. Frame zero counts. You can play again without replacing the selection.
7. Write what you noticed. Review the film cue, player action, question, engine target and measured scores. **Draft a team debrief** asks for approval first. In scoped YOLO the button queues it immediately. The Project Lead briefs the Editor, Controls Designer, Godot Specialist and Independent Evidence Reviewer in order. The local model picks from a set of picture changes, prompts and tests. Each specialist can challenge the preceding suggestion and write a question about your scene. The report links back to the latest debrief. Your browser observation stays separate from the measured results.
8. When the debrief finishes, choose **Try the crew’s picture and button**. Start **Watch & play**. Compare **Original**, **Picture**, **Button** and **Both** while you wait. Change just one thing at a time. Each version uses the same clock and requires a fresh press. Sound, camera and the turn stay under your control.
9. Review the Editor’s or Controls Designer’s exact reply to take a suggestion to Project decisions. Only your decision gives the team a new direction. **Download cue comparison** saves the original exercise and both suggested cues in a single offline HTML file without project text or your attempts.
10. Try it on a copy of your real scene. Check a held button, quick taps, remapping and focus on the target export. A sample score measures those four simulations only.

On Windows and Ubuntu under WSL with Godot 4.8, checking the global state acted early on all four trials. Waiting for a sampled release missed both rapid presses. Handling `_unhandled_input` after the overlay accepted Skip gave one turn on the fresh press in all four trials. A successful simulation does not establish device latency or how your game routes events.

Run `node --test test/control-check.test.mjs` for a deterministic local rehearsal. Set `GAMEBRAIN_TEST_GODOT` to a Godot 4 executable for the native run and `GAMEBRAIN_TEST_CHROMIUM` for the page checks.

#### Research an engine problem

Starting from [a crew suggestion](#ask-the-project-lead-to-suggest-a-crew) opens this form with your original question. For briefs over 600 characters the full text appears above a blank question. Choose one problem. Version and platform hints come from your words and can miss context, especially across systems. Edit them before sending. Opening the form makes no public request. Public searches below use the fields you choose. The local team sees your submitted question and source notes.

1. Choose an engine specialist or either Blender specialist and open **Investigate a problem with the team**. Enter the actual software version, target and what went wrong. For a custom engine, use the name in the project's portable pipeline. The Unity, Unreal, Godot, Three.js and Blender teams can also see a dated public [release reference](production-connections.md#host-and-engines). Each mission retains its reference and your version separately. Studio never fills in an installed version from a release page.
2. Include one or more short excerpts with a source, date and relevant detail. Use **Check latest GitHub release** on a supported role or **Check latest Unity LTS**. To check a preview, open **Compare the Unity beta**. LTS and beta have separate lookups and notes. These buttons request only the named publisher’s public feed. Confirm the tag, publication date and link, then choose **Add release to notes**. Your entered version stays in place. A publisher date cannot establish a fix or an installed version. Use **Search GitHub** for public repositories. The Unity, Unreal, Godot and Three.js specialists can request the first public posts by topic number from their listed forums. This sends a request to the named forum. It does not send the project question.
3. Choose **Find a public GitHub issue**. From a measured character import, first expand **Include other public sources**. Pick the engine tracker or a repository from the project's three most recent searches. For a custom engine or a team without a tracker, save a public search in **Search GitHub** and reopen the specialist. The project search can also supply a repository note to the Open Source Scout.
4. Use public keywords or an issue number. Only those terms or that number and the chosen repository go to GitHub. Search shows up to six reports. **Read discussion** previews up to 2,400 characters per post from the report and first 12 replies. Select a passage or edit the preview and choose **Add to forum notes**. Check the link, date and reported setup against your actual target. For example, a Godot 3.2 report about shifted keys is a lead for your 4.8 scene. Reproduce it on a copy before changing the import. A closed issue can also be a duplicate.
5. You can also extract a post from a saved public Discourse or Reddit JSON thread on this device. Check the excerpt for personal details. The file stays on the device. Review the text that will go into the project before submitting it.
6. Compare each reader’s selected passage with your full note. In a regular study Studio shows the exact selection and a question from that researcher. Check any version hints, especially for custom builds or links. A date or a link alone needs a passage. The engine specialist proposes what to investigate. The fixes specialist suggests a change, what to watch for, how to undo it and what to retest. Studio flags unfamiliar function calls in that proposal. It cannot check whether the right object gets the call.
7. Compare the experiment with the independent review, then test it. In the [North Sound camera example](../fixtures/film/north-sound/README.md#test-a-camera-cut-in-godot), resetting the camera sounded plausible. Real Godot positions showed the camera still crossed the pier. Resetting the node it followed made an instant cut while preserving the walk. That result belongs to this particular setup.

#### Investigate delivery on a device or in a film player

For a first conversation, go to **Team → Platform or film delivery**. Choose the specialist, then **Use** to adjust the lineup. The Release & Distribution Lead coordinates the research roles and fixes specialist. A planning question brings advice without contacting a publisher.

For a study with evidence, choose **Review sources**. You can also start from a specialist's conversation or from the Project Lead's crew suggestion. Give the build or export version, target setup, expected behavior and what happened. Share only public information and your own observations. Leave out credentials, private identifiers, restricted console materials and partner reports.

For an engine or Blender study, **Invite a delivery specialist** adds one person before the engine specialist. For example, ask Steam and Godot why one controller press turns the camera twice. The Steam specialist can propose comparing input layouts. The Godot specialist receives that check alongside each researcher's finding. The fixes specialist proposes a change and a rollback. The independent reviewer names a weak source and a test. Compare their suggestions on the exact target.

Open **Reference and tests** to see three checks for this destination. Use **Focus for this study** to request one, or leave the choice to the specialist. A Steam input study can concentrate on double input. A film sync study compares two visible cues. Save the original settings before testing on a copy. Studio includes a reminder to restore those exact settings. **Check guide** looks for the expected terms on one fixed public page. Review Studio's dated summary before choosing **Add note to sources**. It never passes the raw page to a model. A changed page needs a manual excerpt. Adding a second guide leaves your existing notes in place. Only notes in the form go to the mission.

For a film, choose **Film Delivery Specialist**. Mark the cues near the beginning and end of the cut, then check them again in the exported file at the intended frame rate. YouTube's guidance is one example. Use your destination's specifications for other releases.

The team can read notes from manuals, Reddit, forums, issue threads and public projects. Access to current partner requirements, real hardware tests and submission remain separate from research. [Delivery checks](../test/delivery-research.test.mjs) · [Public sources](reference-study.md#delivery-guides)


#### Bring a test back to the team

A finished platform or film delivery investigation offers **Compare a trial**. Try the exercise on a separate copy and keep your original settings. You can use this path even if Studio has no build worker for your engine.

Open **Tell the team what happened**. Choose where you tried it and describe the original and trial separately. The suggested second check looks for a side effect. Use **I have not checked yet** if you skipped it. If something else changed, describe it in the optional notes. When you report a side effect or a missing check, the team looks at that case first. Keep private identifiers, partner details and logs out of your notes.

For example, one button press may turn the camera twice in the original Steam layout and once in the trial. Check the keyboard turn too. For film, mark a matching sound and picture near the opening and end of both exports. An early cue at both ends suggests a different test from a cue that starts together and drifts later.

Approve the comparison review, or use **Ask about this comparison now** under Scoped YOLO. The delivery specialist reads your account. When the original investigation also involved an engine or Blender specialist, that person sees the first reading and can suggest how to separate the export from playback. QA reads your account independently. The Project Lead chooses a next check from their replies. Each review stays linked to that investigation.

Studio passes the question, setup, selected exercise and observations to the local team. The source excerpts remain in the investigation. These are creator observations. The workflow cannot turn a simulator into evidence of hardware testing, certify an export or authorize a release. A Studio measurement has its own review below. [Delivery and observation tests](../test/delivery-research.test.mjs)

#### Review a measured result

Open the mission that recorded a result and choose **Ask the team about a result**. You can start here with no external sources. If you began with a research question, return to its finished mission and open **Check the proposal against a run**. Studio offers recent results for the same project, specialist, version and platform. Choose the run you mean. A Godot release such as 4.8 can match its official stable build. A preview, different patch or custom binary needs its own exact version. A Linux host receipt alone cannot establish native Omarchy compatibility.

For a game, tell the team what happened during play. If available, select an earlier run of the same kind to compare. A smoke test can finish successfully both times while a bell rings twice before a change and once after. For film, use the frame controls on the exact Blender preview, choose **Mark frame** and describe the moment. You can keep watching without moving the mark. A frame number is relative to the Blender scene. The preview starts at the first rendered frame.

Choose **Draft result review** and approve the mission, or **Ask the team now** under scoped YOLO. Both require Plan for local specialist conversations. QA reads the result independently of the specialist's interpretation. The Project Lead picks one of their checks. Studio supplies the recovery guidance. The team receives the question, your observation and selected measurements. It receives no media, filenames or console log from the run. Keep sensitive details out of your own text. The review cannot run a command, edit the project or approve a release.

Eligible records include Godot smoke tests, Web exports and package checks, Unity and Unreal editor checks, portable pipeline tests and builds, and Blender models and shots. Older records without a version or a platform stay in their original missions. An editor test can record a failure even when its report arrived successfully. A worker interruption without a measured result supplies no verdict.

Local Godot smoke scripts and registered portable test commands can optionally print up to eight named numeric readings to standard output. Use one line per reading, such as `GAMEBRAIN_METRIC return_cues 2 count`. Use short lowercase names starting with a letter, followed by letters, digits or underscores. Keep names within 36 characters. Units are `count`, `frames`, `fps`, `ms`, `px` or `percent`. Use whole numbers for counts and frames. Duplicate names, malformed readings or excess entries leave the set out. Studio compares only like names and units. Readings are reports from the test script. Verifying the player's actual experience is a separate step.

#### Compare a change with a control

To see what a fix costs elsewhere, measure the problem and one ordinary action in the same test. Use names such as `cut_steps__control` and `cut_steps__target_reset`. Keep the unit consistent for each set. Give the second measurement the same conditions, as in `walk_steps__control` and `walk_steps__target_reset`. Studio pairs the rows, shows differences from the control and lets the specialist and independent QA lead suggest what to check next. A lower value may be right for a cut and wrong for a walk.

Try the [North Sound pier](../fixtures/film/north-sound/pier) as a separate Godot workspace. Authorize a local Godot **Test** with that project, then take the result to the Godot specialist. Ask which node to reset when a camera follows an interpolated target across a teleport. The rig counts camera positions strictly between the two endpoints. In the Godot 4.8 rehearsal, resetting the target removed all five intermediate positions on the cut while keeping all five positions on the walk. Resetting only the camera matched the control. Confirm the result with three fresh starts, then judge the move in play. Other rigs can need different fixes.

For reproducible steps, the pier sets `"smokeFixedFps": 60` alongside `"smokeScript": "camera.gd"` in `gamebrain-godot.json`. The optional integer from 1 to 1000 applies only to a standalone Godot test and its reviewed repeats. Leave it out for normal timing. Studio keeps runs with different rates separate. Fixed steps cannot measure actual playback speed.

#### Practice framing with Last Train

Open **Content Studio → Blender shots → Practice framing with Last Train** on a host with native Blender and FFmpeg. Allow **Render** for the Blender Camera and Shots Specialist and **Plan** for local specialist conversations. Choose **Create scene and draft render**, then approve it. Under scoped YOLO the button creates the scene and starts the render. The project keeps the editable 72-frame station scene in Library. Return through **Resume Last Train**.

The first render uses frames 2–5 at 24 fps. Step to frame 4 and mark it. Can you read the clock? Is your eye still drawn to the suitcase? Describe the trade-off in your own words. Approve the review and read the camera specialist, QA lead and Project Lead replies. Try the wider lens, compare both at frame 4 and tell the crew which you prefer. You can also use the pinned scene to draft a longer shot as the train leaves.

#### Try the crew’s advice

Open a finished result review. When the host has a reproducible recipe, Studio offers a separate trial next to the Project Lead’s recommendation. You can test an alternative even if the lead chose an in-person QA check. In approval mode, inspect the draft and start it from Missions. Scoped YOLO starts the selected trial when you press its button. Reading a suggestion never runs a tool.

**For games**, choose **Draft three checks** or **Run three checks now**. Test permission is required for the original worker. Each start gets a fresh copy of the recorded inputs. The results stay in order, including missing measurements and editor failures. Check the same moment yourself. If the timing test still passes while the second visit sounds wrong, tell the team what the test missed.

- The local Godot worker records the source fingerprint on a new smoke test when staged checks are configured. It can replay that script without an export preset. An older or oversized workspace without a recorded fingerprint needs a new reproducible test.
- A local portable pipeline stages only its declared inputs. Declare all dependencies the command needs in the copy. Commands still run as the host user. A staging folder does not isolate an untrusted executable.
- A staged Unity or Unreal editor test reuses the recorded version and test suite. The project and selected cases must match. A failure in any of the three checks prevents that trial from qualifying a build. Published builds, remote jobs and proposed source changes cannot be started through this form.

**For films**, choose **Draft lens trial** or **Render a lens trial now**. Use a newly rendered single perspective camera in Blender. Choose a focal length 15% shorter for a wider view or 15% longer for a tighter one. Studio samples the animated lens at each frame of the original range and checks the new values against the original render. Lens drivers and layered animation need a baked camera first. This requires Render permission for the camera worker and the original Blender version. The Library scene, storyboard and earlier movie stay intact.

Switch between **Original** and the new lens while parked on the shot. The control keeps the same source frame. Use **Go to frame** to return to the mark. For both media, describe what you experienced and choose **Draft crew follow-up** or **Ask the crew now**. Plan permission lets the specialists compare the three starts or the measured focal lengths with your note. A review is private and makes no release decision.

#### Verification history

On 2026-12-05, an authenticated Studio run on Ubuntu under WSL used the installed `qwen2.5:7b` model for distinct NPC Writer and NPC Behavior Engineer roles. A second question queued before the Writer’s first answer correctly recalled the earlier character name. The Engineer answered separately, and the chosen Writer reply appeared on Canvas with its role and original thread link. Windows Chrome at a 390-pixel viewport searched the department directory, opened the Writer conversation, sent a fixture question, and shared its reply. The directory and populated conversation fit without horizontal scrolling. Automated checks cover project and role isolation, approval, replay, and reopening the saved thread. These checks qualify local advisory conversations. Independent councils and tool-backed assignments from these threads remain open.

### Specialist guides

Studio links private Markdown or text versions from Library to a specialist in one project. New questions, named Plan assignments and leadership reviews include the guide versions available when the task is drafted. Mission review shows those versions and their hashes. The local model sees the checked guide text alongside the approved scope and instructions.

If a guide changes mid-conversation, the earlier answers remain in the thread. A new question puts that history before its own guide text and asks the specialist to use the assigned edition and project decisions over conflicting replies. Check the answer against the guide before treating a suggestion as a story fact.

At 390 CSS pixels, Windows Chrome added a guide to the NPC Writer from the Team page. An Ollama fixture recorded the old guide in a previously drafted question and the replacement in a new question and a named assignment. The tests reject unpinned and cross-project additions, preserve bindings across restart, and stop altered guide files before sending a model request. The live Windows check used two guide versions with LM Studio. Set `GAMEBRAIN_TEST_SPECIALIST_GUIDE_LM_MODEL` for a loaded LM Studio instance or `GAMEBRAIN_TEST_SPECIALIST_GUIDE_MODEL` for an installed Ollama model, then run `node --test test/specialist-conversations.test.mjs` to repeat the check. Native Omarchy acceptance remains open. [Specialist guide verification](../test/specialist-conversations.test.mjs)

### Specialist model selection

For signed-in provider selection and current verification limits, use [Specialist accounts](production-connections.md#specialist-accounts). The local settings and measurements below describe the earlier local workflow.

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

**Compare the judges** on a private council mission. Each criterion shows two matching scores, different scores, a single rating or two unrated readings. The comparison uses saved ratings. A matching number can still have two different explanations. Read the observations and check whether either judge mistook a change between versions for a flaw.

For new ordinary reviews, the Improvement Council chooses one focus and proposes two directions. Studio supplies a score statement and a retest question for that focus. Selecting a proposal makes a draft. Simulation-only reviews keep their specific experiments. Neither the ratings nor a proposal can approve a release.

The [local council exercise](../test/review-council.test.mjs) can also run through OpenBot against an already loaded LM Studio model. Set `GAMEBRAIN_TEST_COUNCIL_MODEL` to its local identifier and `GAMEBRAIN_TEST_CODEX_EXECUTABLE` to the local Codex executable for this test process. Run `node --test --test-name-pattern="local OpenBot council" test/review-council.test.mjs`. The synthetic rehearsal checks independent readings and a blocked publication, and prints the private score pairs and suggested choices. Leave that flag unset for the default test suite.

On 2026-12-05, an authenticated Studio run on Ubuntu under WSL attached a real FFmpeg MP4 to an original film revision and reproduced its SHA-256 before running the council. The installed `qwen2.5:7b` model produced both evidence readings in separate calls and left unsupported criteria unrated. The Improvement Council proposed two alternatives, and the selected option became a draft linked to the exact film revision. Publication still required the creator's acceptance. Automated checks cover identical first-reading packets, exclusion of feedback from other versions, tampered web exports, the current audience note snapshot, and scoped improvement drafts. The judges read owner observations and recorded checks, including [browser QA mission results](#browser-qa-missions). The judges did not play. The later [agent playtest](#let-an-agent-play) adds a separate player for browser games with text buttons.

For a revision with managed desktop startup reports, Studio verifies the package again when drafting the council. Both judges and the Improvement Council receive the same saved check outcomes for that package, including the target, expected log line and exit result. From the council page or mission evidence, open the original task for the full report. The judges can cite startup checks for stability of the recorded run. Creator observations and other tests cover the remaining rubric criteria.

Windows Chrome at 390 CSS pixels checked the original task link and drafted a council for a packaged player. Native Windows and Ubuntu WSL recorded a failed and a passing assertion for the same package. The test confirmed that all three local model requests received both reports, that a rebuilt revision received only its own report, and that Studio rejected changed package bytes. [Desktop council verification](../test/network-startup.test.mjs)

#### Automatic revision reviews

With **Review new revisions automatically** enabled, Studio records new revisions under the current execution scope. The local worker checks the saved evidence once per revision and drafts the council in Mission approval mode or queues it in Scoped YOLO. The revision page and Canvas show progress or a reason the evidence needs attention. External links without recorded evidence can use the manual council with creator observations.

Automatic judges use the saved test evidence for ratings and treat revision notes as context. They leave unsupported criteria unrated. If the local model or an improvement specialist is unavailable, Studio keeps the review pending. A scope change holds work created under the previous authority. The creator chooses to draft a proposed improvement and separately decides whether to accept or publish the revision.

The rehearsal used a saved browser build in Mission approval mode and a native FFmpeg clip in Scoped YOLO. Phone-width Chrome saved the policy. The tests check duplicate scheduling, a model outage, changed artifact bytes, scope replacement, the artifact hash in each judge packet and the publication gate. Specialist replies used fixtures. Native Omarchy verification remains open. [Automatic review test](../test/review-council.test.mjs)

### Revision comparisons

The comparison keeps the exact baseline and candidate revision IDs, the shared criterion, and the creator's verdict and observations. Browser builds use independent private players. Film previews play their saved video and caption tracks. For external or native builds, the page links to the revision's destination and evidence. A linked mission can show recorded model provenance. The two most recent completed comparisons involving the selected revision accompany a new Council mission as creator observations.

#### Continue with a preferred revision

Record **Prefer baseline** or **Prefer candidate** to keep working from that version in the comparison. A tie or an inconclusive result leaves the choice open. Canvas can keep following newer edits. Saving a preference changes neither the working version nor release acceptance.

1. **Check this version** opens the exact build, film or revision evidence. For a browser game, test one action and its result. For a standalone film, watch the cut and check its captions. For a playable film, also try letting a decision time out. The private listing withholds publication while a required screening or original retest is outstanding.
2. **Record review** saves the creator’s separate decision once. If the work needs changes, review a new revision. A successful technical check still leaves the creative judgement to you.
3. **Prepare the launch** uses the project’s campaign brief. Save the audience, positioning and goal here if the project has no brief. Choose **Brief the launch team** and optionally write one sentence the writers can share. For example, “Ring the bell three times to guide the boat home, with or without a timing challenge.”
4. With that sentence, the Marketing & Audience Lead chooses an angle for each audience. For example, the social writer might ask for a first reaction while the newsletter writer asks what readers want to see behind the scenes. Each writer pairs a question with your exact sentence. With the field empty the team can draft freeform copy. Mission approval and Scoped YOLO follow the existing project scope. Neither approves copy or publishes a release.
5. Open the mission to see each handoff. Under **Release copy**, check what the questions imply. In the example, the timing challenge is optional and ringing the bell is essential. Edit or reject suggestions that blur the distinction. Approve drafts individually. The marketing page keeps copy, press assets and kits on the selected revision until you choose **All revisions**.
6. Open **Preview private listing** and save a draft. The comparison and revision-specific marketing page reopen that draft, including its extra destinations. Recheck the destination and the reviewed version before publishing.

The campaign brief is shared across revisions. The comparison keeps the review notes private and freezes the campaign version for each mission. Changing the brief affects future missions. [Browser game handoff](../test/live-canvas.test.mjs) · [Standalone film](../test/content.test.mjs) · [Playable film and retest](../test/playable-film.test.mjs)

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

#### Make a playtest trailer

In the [private tour](agent-quickstart.md) use `npm run tour -- --media`. A regular Studio host needs `GAMEBRAIN_LOCAL_FFMPEG=1`, FFmpeg with libx264 and drawtext, ffprobe and a readable local font. The same `GAMEBRAIN_COMPARISON_FONT` setting works for trailers and comparisons.

1. Open a game revision. In Chromium choose **Record gameplay**, share just the player tab and stop after a clear outcome. Alternatively, upload an MP4 or WebM from your engine in **Gameplay footage**. Use up to 30 seconds and 32 MiB. Save to Library, then choose **Make a trailer**. The recording in a [revision round](#revision-rounds) has the same link.
2. Use **Set start here** before a decision and **Set end here** after the result. Test **Play range**. Give the opening one concrete question and the closing one honest invitation. Try a wide, vertical or square frame. Hook and Invite are rough card previews.
3. The browser capture is silent. Choose the built-in score, an uploaded recording’s game sound or no backing. Add a pinned WAV or MP3 voice take and a second video if useful. The voice starts with gameplay. The center-cropped cutaway covers picture only. The game clock continues.
4. Type one line of captions or paste timed WebVTT cues relative to your selection. If you choose **Separate track**, carry the VTT alongside the MP4. Studio shifts cues past the 1.6-second opening and preserves the final 2.2-second invitation.
5. **Review trailer plan** keeps a private draft. **Ask the trailer team** prepares a Canvas question about timing, sound choices and caption count for the Trailer and Shorts Producer, Cutaway and Sequence Planner, Audio Mixer and Accessibility QA Specialist. Inspect the question, people and provider before submitting. No one has watched the clip for you.
6. Confirm a local render. Watch on mute and with audio, download the files or **Edit a copy**. The original stays pinned. Opening the announcement previews this version and track. Saving a public pitch and publishing it are separate actions. Check all media rights and claims before sharing.

[Tests](../test/playtest-trailer.test.mjs) check the exact replacement frames, mix timing, empty audio, a changed file, cross-project access, private review and captions through publication and withdrawal in an isolated Studio. Physical devices still need a session.

#### Record a playtest

Configure `GAMEBRAIN_BROWSER_EXECUTABLE` and `GAMEBRAIN_LOCAL_FFMPEG=1` with FFmpeg and ffprobe on the host. In **Start a game**, leave the phone test on and choose **Save a clip of the passing playtest**. The Browser Playtest Specialist captures only the isolated game view. The microphone, desktop and other tabs stay outside the recording. This option is off by default.

For an existing game, open a passing step-based browser report in Workbench. Choose a pause before each input, then **Draft recording mission** or **Queue recording** under Scoped YOLO. The replay uses the same project, revision, build fingerprint, browser profile and steps. The original result stays in the report history. Each replay gets a new report because different timing can change gameplay. For an illustrated opening or a new test of both routes, use **Test both endings** instead. Opening clips pause for 3.5 seconds per clue. Whole games use the same pace through five decisions and 1.8 seconds for six.

| Pace | Before each input | Final hold |
| --- | --- | --- |
| Quick, also used on new custom code games | 0.7 s | 1.1 s |
| Measured | 1.8 s | 1.8 s |
| Story | 3.5 s | 3.5 s |

If Chromium stops sending frames between moves, the recorder checks the game view during the existing pause. This can preserve a change that would disappear on the next tap. A busy machine can still miss fast action.

Studio offers paces that leave room under 25 seconds. Actual page and assertion delays also count. Capture buffers up to 48 MiB of compressed frames. A failed test keeps its screenshot and report. Only a pass can produce a silent H.264 MP4, limited to 32 MiB. A recording problem leaves the test result intact and the report offers a fresh attempt. Watch the clip before using it. A passing test does not evaluate how well the footage tells the story.

1. Select **Watch playtest and review report** in the mission. Watch or download the MP4.
2. Choose **Pin clip to Library** to keep a verified copy linked to the tested revision. Repeating the action reuses the same version.
3. Choose **Open as editable cut** for a full-length first clip in Content Studio. Phone footage starts a portrait cut. Desktop footage starts a landscape cut. You can trim, add captions and mix sound before rendering.
4. To use the raw clip, **Use as announcement trailer** preselects the pinned version. The saved announcement stays unchanged until you save the draft. Publication is separate.
5. For a scored or captioned version, render the cut and [use the finished MP4 as the announcement trailer](#prelaunch-announcements-and-project-follows).

The [idea tests](../test/idea.test.mjs) exercise browser recording with `GAMEBRAIN_TEST_CHROMIUM` set to the Chromium executable and `GAMEBRAIN_TEST_FFMPEG=1`. They check decoded pixels, a failed first version and passing repair, desktop replay, scope changes, private playback, cross-project access, altered bytes, cut timing and an unpublished announcement draft.

### Film a shot

Use a new Three.js environment revision in the private player with gameplay footage enabled, or open its offline HTML in a browser that supports canvas recording. Earlier exports keep their original controls. The public Discover player leaves the camera tools hidden.

1. For a street sequence, choose **Explore world → Ride along**. Choose **Chase**, **Front** or **Overhead** and drag **Weather time** to the moment you want. **Next car** changes the subject. You can also film from the buoy, the flyover, or the flight menu.
2. Choose **Film shot**. The viewfinder shows the center crop of your current game window. Choose landscape (1280 × 720), portrait (720 × 1280) or square (960 × 960). A similarly shaped game window preserves more detail.
3. Choose 5, 10, 15 or 25 seconds and **Start recording**. The weather plays from your cue. On the flight menu this starts or resumes the game, so steer as usual. You can switch cars or camera angles during a take. **Stop** ends it early. Pausing or completing a recorded flight also ends the take.
4. Review the silent take. Only the rendered 3D picture is recorded. Browser controls, menus, microphone and desktop stay out of the file. The camera holds one take in this page. A successful new recording replaces it. Save it before leaving.
5. **Offline** — Choose **Download take**. The browser chooses WebM or MP4. You can upload the file to a revision’s Gameplay footage page later.
6. **Private player** — Choose **Preview camera take** above the game. Review it, then choose **Save to Library**. The local FFmpeg worker checks and converts the clip to H.264 MP4. Saving is a separate action. Unrequested clips cannot replace a selected upload.
7. On the Library version select the **Cut format** and **Open as editable cut**. The cut starts with the entire verified clip. Choose landscape or portrait for the edit, even if the source is square. Add sound cues, captions and other clips before rendering. **Use as announcement trailer** opens a separate draft with this version selected. Neither action publishes the work.

**Web engine integration.** Other games can implement the same exchange from the sandboxed private player. The game sends `gamebrain:camera-online` when ready. Studio sends `gamebrain:camera-connect` on load and on that message. Each message is an object with a `type` field. The game checks that the sender is its parent and replies `gamebrain:camera-supported`. After recording, it sends `gamebrain:camera-ready`. Only the creator’s preview action sends `gamebrain:camera-request` with a one-use `token`. Reply with `gamebrain:camera-take`, the same `token` and a `blob` of type `video/webm` or `video/mp4`. Studio accepts replies from its own sandboxed frame within four seconds, up to 32 MiB. No Studio credentials are required by the game. Imported clips are limited to 30 seconds.

The [browser checks](../test/portable-world.test.mjs) include a recorded portrait take, a full-screen overlay that must stay out of the clip, a private cut, an offline square flight download and a public playthrough. Browser support and actual frame rate depend on the device. The mobile checks use touch emulation.

#### Direct a camera move

In a new Three.js environment, choose **Explore world** if the flight menu is open. Choose **Film shot** and set **Move**. The flight game itself uses manual control.

| Move | What to place |
| --- | --- |
| Fly through | Travel from A to B, looking along the path. Set the downward tilt. |
| Track subject | Travel from A to B while looking at one fixed point. Place the subject off the line to avoid a flip. |
| Orbit | Circle a fixed subject from A at a constant height. A positive arc turns clockwise on the map. Use a negative arc to reverse it. |

1. Select a mark and tap the map, or type signed metres east and north of launch. Height is metres above still water. Select **Ease** for a gentle start and finish, or **Even** for constant speed.
2. Choose a frame, duration and **Cue** in seconds on the weather timeline. Drag the playhead or choose **Preview**. If the revision includes a second weather take, **Use alternate weather** keeps the same path and playhead. The camera and weather follow shot time. The live buoy and cloth keep their simulation state.
3. The player loads tiles along the path and checks 129 camera positions against terrain and buildings. Raise a low mark if prompted. Check the rest in preview, especially narrow obstacles, trees and shots that leave the map. **Start recording** always begins at A. Real-time frame rate depends on the device.
4. Save the silent take as described above. Save the camera separately. Offline, choose **Download camera**. In Studio, open **Camera export · Blender and glTF** above the private player, choose **Read plan from player**, review the last prepared plan and choose **Download camera animation**. A pasted plan is checked against the saved revision's bounds and cue range. Preview it in the player for the terrain check.
5. To repeat the shot, choose a directed move and open **Reuse a camera plan**. Load the original GameBrain `.gltf` or a plan `.json` up to 64 KiB. You can also paste the plan and choose **Load plan**. Only the GameBrain plan is read. Edits made to glTF animation curves in other tools do not change that plan. Select the weather separately.

**In Blender**, import the camera into the matching scene kit and set it as the active camera. Match the render aspect to the chosen frame. The file holds one camera with position and rotation sampled 30 times per second, plus the plan. It uses the original landscape coordinates with Y up and north along negative Z before import. To line it up with traffic, shift its first key to the scene start plus the cue in frames. A 7-second cue in a 24 fps scene starting at frame 1 puts the first key at frame 169. The browser's weather effects stay in the rendered take.

#### Direct the camera crew

Build a new Three.js environment. For a self-contained copy, choose the offline HTML option when building. Configure the local text model and allow **Plan** for **Local specialist conversations** in the project scope. To record inside Studio, enable gameplay footage with FFmpeg.

1. Open **Direct a three-shot sequence** in the private player. Choose a frame and give the team a brief. Try “Track the center from the south at 7 seconds. Orbit a street in peak rain. Finish with a wide fly-through in alternate weather at 30 seconds. Hold the middle shot twice as long.”
2. **Draft camera mission** prepares three assignments for approval. Under YOLO, **Run camera crew** starts the local assignments immediately. The Film Director sets subjects, shot purposes, camera moves, weather and cues. The Blender Camera and Shots Specialist chooses positions and framing. The Editor selects easing and a rhythm between 15 and 25 seconds. All three use the existing specialist model and guide settings. They receive scene measurements and weather summaries. They cannot see the picture. An absent or invalid handoff stops the sequence.
3. Choose **Review camera sequence** on the completed mission. Read the shot list and select **Open in viewfinder**. Preview the hard cuts or scrub across them. The player holds terrain tiles along the three paths and checks each path for clearance. Review obstructions, visibility and map edges yourself. A street subject uses a fixed point on the first traffic route. A second weather choice requires a saved alternate forecast.
4. Choose a numbered shot to adjust its marks, weather or speed, or export its animated camera for Blender. **Update shot** applies it to this preview. **Back to sequence** discards that shot’s pending changes. Keep one aspect ratio and a total length of 25 seconds or less. **Start recording** in the sequence view runs all three shots from the beginning. In an individual shot view it records only that shot.
5. **Download sequence** above the private player saves the original JSON. To save edits, return to the sequence view, expand **Camera export · Blender and glTF**, choose **Read plan from player**, then **Download edited sequence**. Changes stay in the player until downloaded. Save recorded video separately through **Preview camera take → Save to Library**.
6. For a single-file build, **Offline world with sequence** embeds the original camera choices and weather switches in a private copy. Open it and choose **View sequence**. Use the viewfinder’s **Download sequence** to save adjustments. Reopen a JSON file under **Reuse a camera plan** in a compatible world. The stored build and the public Discover player stay unchanged. The sequence file omits the brief, specialist notes and scene assets.

The crew plans locally. Recording, exporting a camera and publishing remain separate creator actions. The camera, traffic, weather and live wind and water forces follow shot time. Cloth and buoy motion evolve live. Scrubbing does not rewind their physical state. Switching weather resets the garment as it does in the explorer.

The [player checks](../test/portable-world.test.mjs) cover approval, a malformed YOLO handoff, signed-out and wrong-revision requests, private recording, frame comparisons and offline replay. Set `GAMEBRAIN_TEST_CAMERA_MODEL` to an installed Ollama model to exercise actual crew handoffs. Add `GAMEBRAIN_TEST_CHROMIUM` and `GAMEBRAIN_TEST_FFMPEG` for the live capture checks.

#### Take the sequence into Blender

Set `GAMEBRAIN_BLENDER` on the Studio host to the native executable or `blender` on PATH. Keep the original environment timeline and its kit pinned. Studio schema 78 associates a private scene with its source revision and camera choices. Back up the database and managed assets together before upgrading a populated host.

1. Choose **Pin crew’s Blender scene** for the crew’s proposal. For your own changes, update each shot in the viewfinder, return to the sequence, then choose **Camera export → Read plan from player → Pin Blender scene from three shots**. You can also paste a compatible sequence JSON there.
2. Open **Download editable .blend** in the new tab. The private player lists pinned scenes for that revision. Saving the same choices again reuses the verified copy. Changes create a separate asset. The source world and public release stay unchanged.
3. In Blender, scrub the timeline in camera view. Each marker selects the next camera. The three cameras share a 59° vertical field of view. The file uses metres, 24 fps, and the chosen landscape, portrait or square format. Open **GameBrain sequence.json** and **Credits.txt** in the Text Editor for the reusable plan and source credits.
4. For a Studio review, allow **Render** for the Blender Camera and Shots Specialist and configure FFmpeg and ffprobe. **Preview a cut** selects the exact pinned version and one second around the first change. Adjust the range up to 96 frames, draft the mission and review it before authorizing. **Follow timeline camera cuts** uses the markers. Clear it for a single saved or named camera. The complete 15–25 seconds remain editable in Blender.

The scene includes the kit’s terrain, buildings, streets, woodland and moving vehicles when available. Vehicle timing uses the selected forecast and cue at each cut. The six swell shapes reproduce the three open-water bands near launch and fade into a rippled surface in the distance. The buoy samples local water at launch. Lighting and surface shading approximate weather. Live steering, garment simulation, rain particles, thunder, browser shaders and audio are outside this handoff.

Set `GAMEBRAIN_TEST_BLENDER` to exercise the native [sequence and render checks](../test/portable-world.test.mjs). They use a temporary Studio, the local Blender executable, FFmpeg and ffprobe. Add `GAMEBRAIN_TEST_CHROMIUM` for the phone-width browser check. The [Blender runner tests](../test/blender-runner.test.mjs) cover named cameras and storyboard review.

#### Render a complete Blender film

Use **Render the full film** on the pinned sequence page. Reopen it from the private player under **Pinned Blender sequences**. The Studio host needs Blender, FFmpeg and ffprobe. Allow **Render** for the Blender Camera and Shots Specialist. Full film rendering uses the exact Studio-generated scene, all three cameras and the original 15–25 seconds. Imported scenes still use the separate 96-frame shot workflow.

1. Name the film and choose a preset. **Motion study** uses 640 × 360 with 2 samples, **HD** uses 1280 × 720 with 8 samples and **Full HD** uses 1920 × 1080 with 32 samples. Portrait flips the dimensions. Square uses 480, 960 or 1440 pixels per side. The CPU worker requests up to eight render threads. Try a motion study before committing hours to a detailed render.
2. For a soundtrack, pin an MP3 or WAV in the same project. Set the start within the music and the level. Studio checks the track length before rendering, then fades in for 0.15 seconds and out for 0.6 seconds. Leaving the score empty produces silent stereo.
3. **Draft full film mission** freezes the source version, camera markers, frame range, preset and music. Review and authorize the mission. In YOLO mode **Run full film render** starts it immediately. The mission shows verified frames as batches finish. You can close the page and return on another signed-in device.
4. **Watch the film** opens the finished MP4 and its camera timings. Download it or pin it to the Library. **Pin and open trailer draft** selects that version in the announcement editor. Saving and publishing are separate actions.

The worker encodes up to 72 frames per batch. Batches never span a cut. A worker reclaiming an interrupted delivery checks the saved picture segments under the host’s render-work directory, reusing intact ones and rebuilding missing or changed ones. A failed mission is terminal. A new mission starts a new render. Temporary segments are outside backups. The final H.264 and stereo AAC movie is stored as a private review asset.

The [film tests](../test/blender-film.test.mjs) exercise pinned versions, scope, approval, YOLO and request reuse. Enable `GAMEBRAIN_TEST_FFMPEG=1` for actual encoding, interruption and damaged-cache recovery, stereo sound and the private trailer draft. These tests substitute synthetic frames for Blender. Add `GAMEBRAIN_TEST_CHROMIUM` for a phone-width form and progress check. For the longer [native full render](../test/portable-world.test.mjs), set `GAMEBRAIN_TEST_BLENDER` to the executable and `GAMEBRAIN_TEST_BLENDER_FILM=1`.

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

#### Investigate the first report

1. Open **Audience feedback** on a project and save the report as a Workbench finding. Expand **Audience report** to compare the original wording with the summary you saved. You can investigate an anonymous note. Only people who asked for updates can receive a private reply.
2. In **How can I check this report?**, choose **Ask the team for two checks**. Describe an action and one observable detail. For example, enter “Tap reset twice” and “The lamp after the second tap.” For a film, try “Play through the cut” and “The final bell.” Include an optional question in your own words. Leave out personal details.
3. Choose **Draft team discussion**. With local planning configured, the lead delegates the question to two specialists in order. The second specialist receives the first handoff. The Main Studio Agent recommends a check. Review and authorize the discussion even in scoped YOLO. The team receives your entries, normal project context, the reported version and any marked time. Studio keeps the original note, private thread and finding text out of those requests.
4. Return to the finding. **Latest handoffs** identifies the author of each suggestion. **Compare both checks** shows how to repeat the action and how to vary one condition. The team chooses among supported observations and variations. Both checks keep the detail you named. Decide which fits the experience. For a film, use this step to investigate the moment before ordering a change in **Review with the film team**.
5. Choose a check. **Your choice** shows the assigned specialist and a link to try it on the reported revision, even if a newer release is live. For an external link, confirm the destination still serves that version. On Canvas, record your observations and draft a follow-up with the same team. The finding links back to that discussion. Only a separately recorded test changes retest history. A team discussion never sends a reply or publishes a release.

#### Try a change and repeat the same check

On the original finding, choose **Try on** beside the team check you picked. For example, if a player misses the ferry landing, try the first turn yourself. If a viewer says the bell spoils a reveal, listen around their mark with your eyes closed.

1. Use **Draft a team follow-up** to save your observations in the project conversation. The team waits for approval. You can also make a change without consulting the team again.
2. Open **Plan a change**. Say what to change and what to preserve. Only this direction goes into the new note. For example, “Change Turn to Turn to pier. Keep the timing and camera.” Review the change before starting any build or render.
   - For an editable Studio game, review the original move, request the edit and test the new build. **Repeat the team check** on the new Canvas returns to the same question.
   - For a timed note on a film with an editable timeline, review an alternate cut. Try moving the sound while keeping the picture fixed. Check the mark on the new cut before replaying it.
   - For a playable film, the current draft may have changed since the report. Check where each choice leads. **Create private revision** saves the draft and opens the new build on the same check.
   - For imported builds or footage without editable sources, save the direction on Canvas. Build in your engine or edit in your usual tools, then add the new version to this project. Verify the version yourself when testing an external destination.
3. From the original check, **Repeat this check on a later version** lets you choose another compatible revision. For video, enter the corresponding time in seconds. A sound at 0.750 seconds in the first cut might start at 0.950 in the second. The original bookmark stays put.
4. Perform the action again. Record what happened and choose **Passed** or **Still reproducible** only when you know. **Save creator retest** adds a manual result. Open **Retest history** to revisit the same check, version and observations. New discussions leave older retests intact. Automated QA, acceptance, publication and audience replies each have their own controls.

Schema 82 links new directions and retests to the check you chose. Earlier manual results keep their original history. Before upgrading a populated host, stop Studio and back up the database and managed assets together. To roll back, restore that backup with the earlier application version. [Upgrade and prior evidence](../test/workbench.test.mjs) · [Game check](../test/creative-guide.test.mjs) · [Film timing](../test/content.test.mjs) · [Playable choices](../test/playable-film.test.mjs)

#### Review a retested version for release

1. Choose **Review for release** after saving a passing creator retest or beside a current pass in **Retest history**. Check the version name. **Reopen the passing check** returns to the evidence, including the saved playback mark for a timed film check. A passing startup check only tells you the app started.
2. Try the whole experience. Play a turn and restart, watch the cut with sound and then check the captions on mute, or replay the choices in a playable film. **Record review** saves your decision for this version. If it needs more work, make another revision.
3. Under **Prepare the launch**, write or check the project’s campaign brief. Give the writers one sentence you would share verbatim, such as “Each tap of Signal now adds two pulses to the counter.” Keep names, reports and test notes out of both fields. The team receives the project title and format, brief and sentence. Studio keeps the finding and review notes private.
4. Approve the mission, or use **Run launch team** within an automatic scope. The Marketing & Audience Lead chooses an angle for each writer. Open **Release copy** to read the social post, store copy, press pitch and newsletter. Each pairs your sentence with a question. Check what the question implies before approving any copy.
5. Choose **Preview private listing** to see the audience view. Saving a draft leaves the current release alone. Publication, sending a reply and sharing the campaign are separate decisions.

If a newer result replaces the pass for that version, reopen **Retest history**. Studio checks the result again before saving a review or brief from this page, drafting a mission or starting a waiting mission. Existing drafts and earlier evidence remain available. Editorial preferences have their own [comparison workflow](#continue-with-a-preferred-revision).

[Private launch walkthrough](../test/live-canvas.test.mjs) · [Game](../test/creative-guide.test.mjs) · [Film](../test/content.test.mjs) · [Playable film](../test/playable-film.test.mjs)

#### Review the words beside the work

Choose **Review team drafts** on a launch mission, or open **Marketing → Release copy → Check copy against this version**. Switch between writers from the same launch using the channel names. The player or screening stays on the revision the writer used, even when a newer build exists.

1. Try the promise yourself. Play from a fresh start, watch the cut with captions or follow another branch. For external releases, check the destination and version evidence. A pitch like “Choose your ending” deserves a second playthrough. Do the choices actually lead to different endings?
2. For a second opinion, check the sentence you gave the writers or supply one for a draft that has none. Save any edits first. Choose **Draft copy review** and authorize the two tasks, or **Run copy review** in a scope that allows automatic specialist planning.
3. The reviewer selects saved wording to question. The Playability Specialist covers games, the Cinematics & Editorial Lead covers films and the Playable Film Assembly Specialist covers branching movies. The channel writer receives that handoff and suggests a question around the exact confirmed sentence. The team reads text only. Verify any offers, dates and platforms independently.
4. **Return to copy review** opens that mission’s advice. **Try this wording** replaces the body in the editor and keeps your title. **Undo edits** restores the saved draft. Neither action interrupts the player. Check the title too. **Save draft** creates a new copy version and leaves older advice in the mission.
5. **Approve saved copy** includes that wording in the share kit. It leaves publication and sending to you. If another device changed the draft, reopen the current version before deciding.

[Creator and live team tests](../test/live-canvas.test.mjs) · [Captioned screening](../test/content.test.mjs) · [Branch replay](../test/playable-film.test.mjs)

#### Ask what to check before release

Open **Canvas → Project conversation**. Expand the suggested action beside the version name. In project history the suggestion follows your working version. In Canvas it follows the version you opened, even if someone makes another build while you play.

For a specific clip and message, [ask from the saved teaser kit](#ask-the-team-about-a-saved-teaser).

1. Try the suggested action. A film may need a caption check, a game may have a failed retest and a playable movie may still need a screening. A moderation hold takes priority. If a saved listing changed, review its destinations again.
2. For a second opinion, enable **Local specialist conversations** with **Plan** in the project scope. Choose **Draft release check-in** to inspect and authorize the two assignments. In scoped YOLO, **Run release check-in** starts them. Opening the same check-in again takes you to the existing mission.
3. Read the specialist’s reason and the Main Studio Agent’s suggested order. Try both checks and use **Report what I noticed** to answer the team. For example, play two paths before promising “every choice changes the ending.” If both paths end alike, describe what changes along the way.
4. **Check current step** takes you back to the version discussed. **Writer handoff** opens the task that created a draft. Use **Review wording** on a writer’s message to compare the copy with the work. On Canvas, those links open separately so your place and unfinished message stay intact.

The check-in team reads text about the saved stage and copy counts. It cannot see or hear playback. It receives no draft wording, private review notes or player reports from this step. You decide whether to accept the work, approve the copy, publish or share. If the step changes before authorization, reopen the conversation for the current recommendation.

#### Tell the team what happened

Choose **Report what I noticed** under the Main Studio Agent’s check-in question in Canvas. If the discussion is older or you’re looking at a different version, choose **Answer in Canvas** from the completed mission or project history. That opens the saved version with the original pair selected. Expand **Earlier check-in** to reread their advice. **Clear** removes the team selection and keeps your text.

- **Game** — Describe the action, its timing and what happened. “I tapped twice quickly and saw one pulse” gives the team enough to ask whether both taps registered.
- **Film or gameplay clip** — Pause where the change happens and choose **Mark time**. An unmarked note covers the whole version. A note inside a supported cut can reopen the edit with **Revise this moment**.
- **Playable movie** — Choose the path you tried or leave **Whole film** selected. If a timeout and a button reach the same scene, choose the one you actually used. **Review outcome** reopens the recorded path for comparison.

**Save and draft follow-up** saves the private note and both assignments together. Review and approve the mission when ready. **Save and ask · Scoped YOLO** queues the pair immediately. The team receives your observation, the earlier exchange and the selected time or path when supplied. They have no playback access.

The original specialist proposes two possible explanations. The Main Studio Agent reads that handoff, selects an experiment and asks what would distinguish the results. For a missed pulse, a temporary counter in a separate version could tell you whether the game accepted both taps. Repeat the same actions at the same pace. Two counts and one visible pulse would point toward the display. One count would give you a reason to investigate input handling.

Use **Reopen observation** on either response to return to the saved version. **Original check-in** brings back the question. You decide whether to make a change or record a verdict. Saving an observation leaves the working version, release, approved wording and public listing alone.

#### Try one change with the team

When the team finishes discussing a review, requested change, screening or retest, choose **Try this experiment** under the Main Studio Agent’s reply or in the completed mission. The original version stays fixed, even if you have since moved on to another build. Expand the discussion to reopen your note. Hold, distribution and marketing conversations use their own review steps.

1. Read the suggestion and decide whether to use it. If you already have a second version, choose it as the **Candidate**. To try a change in another engine, work in a copy and add its build or destination as a new project revision. You can return from the same team reply.
2. Keep one thing constant. For the pulse example, tap twice at the same pace on each version. If just one tap registers, you learned something different than if two taps register but you see one pulse.
3. Check the suggested question. Edit it if you want to judge a different detail. **Open comparison** saves the two versions and your question. You can still see what the team originally suggested.
4. Play or watch both versions, describe what happened and choose **Record verdict**. A tie or **Needs another check** leaves the preference open. The team reply links to the latest comparison. Your verdict does not accept a revision, send a message or publish anything.

| Where you started | How to try the change |
| --- | --- |
| Studio game | For a supported prototype, **Revise this game** opens the original. Edit **One change to try** or clear it to use just your note. Follow your project’s normal mission or scoped YOLO flow. On the new revision, choose **Compare with original**. A gameplay clip stays linked to its original note. |
| Film or video | Use **Revise this moment** for a marked screening with a saved timeline. Choose **Copy the screened timeline** to edit the picture, sound or captions. If you know the corresponding time in another render, enter seconds such as `0.750`. Leave it blank to use an unambiguous match in a supported edit. With no match, find the moment yourself. |
| Playable movie | A selected choice or timeout opens its outcome review. Choose the other revision, **Show its paths**, select the corresponding path and choose **Compare outcomes**. Replay the clips and play the transitions in context. A button and waiting can reach the same footage. A whole-film observation compares the complete versions. |

**Plan another revision** brings the original specialist back after you record a verdict. You can use it with an imported build or a manually marked cut, even without paired browser tests.

1. Pick the version you want to work from. If you preferred one, the form starts there. You can change the starting point without changing your verdict.
2. Write a fresh question for the project conversation. For example, “I tapped twice but saw one flash. How can I tell whether the second tap counted?” The team receives the project title and medium, your question, criterion, chosen version and available timing, path or test details. The original observation, verdict and private comparison notes stay out of this request. Include any result you want the team to know.
3. Allow **Plan** for **Local specialist conversations** and the **Main Studio Agent**. Review and approve the draft, or use your project's scoped YOLO setting. The department lead assigns two specialists. The second reads the first reply, then the Main Studio Agent weighs both ideas. Look for a check you can try immediately and a change to test in a separate version. These are suggestions. The team hasn't seen or heard your work.
4. Choose **Try this check on Canvas** to open the unchanged version, even if a newer build has arrived. Repeat the inputs yourself. For a marked clip or cut, use **Replay around** to see the lead-in. For a playable movie, follow the displayed choice or wait. Two paths can lead to the same shot. Reopening the check works with planning off.
5. To discuss the result, fill in **What happened this time?** For example, “The counter went up twice but I saw one flash.” The same team gets the check and your message. Choose **Draft a team follow-up** to review it first. **Ask the team · Scoped YOLO** starts the team immediately. Sending keeps your place and your other unsent Canvas note. **Latest follow-up** opens the mission. You still decide what the result means.
6. You can [use the reply on Canvas](#work-with-the-reply-on-canvas) or return to the original discussion through **Both options**. In the mission, find **Try one change**, edit the suggestion and choose **Save direction and continue**. **Draft this mission** requests more planning.

##### Discuss a version on Canvas

1. In **Plan another revision**, choose **Discuss original on Canvas** or **Discuss revision on Canvas**. On a phone, **Team review ↓** jumps from the preview to the question. Open **What the team can check** to see the saved evidence. For a playable scene, check which choice or wait led to it.
2. Try the version yourself. Write what you noticed and what you want help with. For example, “The bell rings before the doors move. How would you test a later start?” The team works from text. It gets the comparison question and saved facts along with your message. Your verdict and private observations stay in the comparison.
3. Choose **Draft team discussion** and open **Review draft** to approve it, or use **Ask the team · Scoped YOLO** if enabled. You can switch to **Project chat** and back while the team replies. Each keeps its own unsent text while the page stays open. Sending a question leaves your game or paused video in place.
4. Read the alternatives and open **Team handoffs** to see how the specialists reached them. If the team suggests a repeat test, **Try this check on Canvas** opens it separately. To keep an edit, adjust its wording, choose **Save direction**, then **Continue with this edit**. Saving a direction doesn't start a build, render or release.
5. **Resume on Canvas** in the comparison reopens that question with the same version and evidence. You can also follow **Continue the discussion on Canvas** from the mission or the **Team review** link on your question in Project chat. If a newer test changed the evidence, **Open current evidence** starts a fresh question.

##### Replay the evidence with the team

For a game, **Tap → Tap → Text check** means the browser tried two taps and checked text. Open the linked report to see what it checked. If it stopped at step three, the taps completed and the text check did not. Even a passing text check leaves a question for you. Could you see both flashes? The team gets the operation names, profile, completed count and overall result. Selectors, keys, expected values and log contents stay in Studio.

For a screening, **Render settings** lists the layers scheduled for this version. Use **Play from music** or **Play from sound effect** to start at a cue. Then use **Replay around** to see the lead-in to your own mark. Neither changes your draft. Studio offers up to six distinct starts and skips repeated uses of the same recording in one role. In a playable movie, take the displayed path to the outcome so you can judge the transition in context.

In new discussions, **Did you try the earlier idea here?** controls one report at a time.

- **Unsure** gives the department head and both specialists a fresh look. Only the Main Studio Agent receives the earlier idea, marked unverified, after their replies.
- **Yes** shares the suggestion with all four as something you tried. They still need your account of what happened.
- **No** tells all four that you left it out. Studio omits the suggestion from their requests.

Your message always goes to the team, including anything you type about the idea. The next report starts at **Unsure**. Older saved discussions keep their original briefing.

##### Try a guided replay

From **Try this check on Canvas**, open **Guide me through this check**. The second specialist chooses the exercise. The brief explanation above it tells you what still needs your judgment. Keep the same version open for both observations.

- **Game** — If the browser matched text, try reading the result on the first pass. Use **Restart for second pass** to repeat the inputs at the same pace. Could you pick out the individual changes? A counter that ends at four after two taps might have advanced twice by two. Count what you noticed before deciding how to change the feedback.
- **Interrupted test** — Open the report, repeat any completed steps and try the first unfinished one yourself. If it works by hand, compare the starting state and timing with the recorded run. A failed run that completed every step needs a different investigation.
- **Screening** — For a sound comparison, use **Replay with sound** and **Replay muted**. Both start from the same lead-in. Pause to end the temporary mute. If you already muted the player, turn its sound on yourself when you want the mix. The buttons leave your review mark alone.
- **Playable movie** — Follow the displayed choice or wait. Note a detail just before the transition, then look for it in the opening image of the next scene. If you want a second viewing, restart and follow the same path.

Write either observation or both. Practice notes stay in this tab while the player restarts or the team replies. Leaving the page can lose them. You can practice with planning turned off.

**Move notes into report** appends your notes to the draft with their labels. If the combined draft is too long, both fields keep their text. Read and edit the report before sending it. The team receives the submitted wording. No practice action records a verdict, approves work or sends a message.

##### Work with the reply on Canvas

After sending a follow-up, keep playing or watching. Under the report box, follow the department head’s assignments, the first idea and the independent check as they arrive. You can see who replies next. **Awaiting approval** means the team is waiting for you. Open the mission to approve the draft or check on a paused task.

When the reply arrives, **You reported** repeats your words. **Saved version** shows the version the team used and any available file, timing or test evidence. Studio keeps the exact review mark for playback and tells the team to revisit the marked moment. That mark can fall between sound cues or picture changes.

The Main Studio Agent recommends checking again or trying an edit on a copy. Studio explains how to make that comparison using the specialist’s chosen check. The proposed edit and possible downside are predictions. For example, if you counted four flashes after two taps, try counting the flashes separately from the inputs. An extra animation could look like an extra input. Check the game state before deciding which to change.

##### Choose between the specialist and the lead

The department head chooses what to investigate. For example, the editor might suggest holding the picture longer. The sound designer could ask you to play both cuts muted. The Main Studio Agent might suggest moving the sound instead. Use the same check for either edit. If the difference disappears when you mute the cuts, listen again at the same volume before deciding.

The two proposals show who made them and what could go wrong. A specialist or lead whose first reply fails validation gets one more attempt to pick an experiment. Studio labels these picks. When both suggest the same edit, compare the risks they identified.

Open **Use or adjust the lead’s edit** or the option named for the specialist. You can draft both independently and rewrite every word. On Canvas, choose **Save direction** and then **Continue with this edit**. In the mission, choose **Save direction and continue**. Each direction starts a separate experiment with the same version, mark or action, comparison question and check. You still decide when to build or render.

**Your direction** shows who supplied your starting point. When you change the wording, **Original suggestion** lets you review it. In the next comparison, the Main Studio Agent receives that original suggestion as an unverified idea after the specialists respond. Your rewrite and private verdict stay out of that planning request. Previously saved directions keep their lead suggestion.

If you ask again while editing, **Earlier direction** keeps the previous draft on this page. Save it before closing the tab. The project conversation retains submitted reports and saved directions. [Game rehearsal](../test/live-canvas.test.mjs) · [Film and playable movie rehearsal](../fixtures/film/repeat-review.mjs)

##### Resume a saved direction

After **Save direction**, look for **Saved directions** in Team review. The three newest edits for that reply appear on Canvas. **All saved directions** opens the full list in its mission. To revisit an older follow-up, open that follow-up’s mission. Each entry shows your wording and whose suggestion you started from. If the team gave you two editable options, it also records the option number.

You can leave the preview running. Links open separately, and Canvas updates as work finishes. A draft still needs your approval. You can see who has the next task and open the mission while your previous result stays available.

- **Game** — Choose **Revise this game** for an editable Studio prototype or **Build and compare** for a supported browser export from your workspace. **Play new version** opens a finished prototype. A completed paired check links back to its comparison.
- **Film or video** — On an editable screening, **Copy the screened timeline** takes you straight to the editor. After the first copy, use **Reopen your copy**. **Watch rendered cut** plays the saved render. Further timeline changes need a new render.
- **Playable movie** — Check the action or wait shown with your edit. Use **Copy the outcome timeline** when available. **Watch rendered scene** previews the clip alone. After you try the render in a private movie, **Compare playable versions** opens that movie against the original path.

The same words can describe two different edits. Studio keeps each direction’s work separate. Saving a direction leaves acceptance and release unchanged.

##### Make a copy and compare it

**Game.** In **Revise this game**, check your note and the version, then build under the project’s normal permissions. On the new version choose **Compare with original**. If you started from version two, you’ll compare versions two and three. For a browser game in an external engine, [build and compare from your workspace](#build-and-compare-from-your-workspace). You can also add a revision yourself and choose **Revise and compare** from the saved Canvas note.

**Film or video.** Choose **Copy the screened timeline** for a supported marked cut. The copy uses the saved trims, sound cues, voice and captions from the screening, even if someone has changed the original timeline. Try moving one sound, then draft and approve a render. Open **Compare the new cut** and mark the same beat if you know where it moved. For example, compare a chime at 0.700 seconds with one at 0.850 seconds. Leave the new mark blank if you need to find it by watching.

**Playable movie.** On a supported path choose **Copy the outcome timeline**. Edit and render that scene. Choose **Try the latest render in a private movie** to replace it in the saved movie. Every path into that scene will use the new clip. Other scenes, choices and timers stay as they were. This leaves the current working draft untouched. Choose the matching path and **Compare outcomes**. If a button and a timeout lead to the same shot, try them separately.

Reopening the copy keeps your edits. If the original source renders or pinned media are unavailable, restore them before trying again. A new comparison starts without a verdict. Nothing here accepts a revision or publishes the project.

##### Review sound timing with the film team

From a saved direction, copy the screened timeline or the outcome timeline. Choose **Review sound timing** and open a cue. The new start counts from the beginning of this copy. For a playable movie, count from the start of this scene. A mark at 0.750 seconds can stay put while a bell moves from 0.700 to 0.850 seconds.

1. Adjust the suggested start. Write what you want the audience to notice in the team brief. Studio shares this brief and a description of the timing with local text specialists. They receive no video, audio or private direction automatically.
2. Choose **Draft a timing review** and approve the mission, or **Ask the film team** under scoped YOLO. The Cinematics & Editorial Lead assigns the Film Director, Editor and Sound Effects Designer in sequence. The director sets out a risk, the editor suggests what to hold steady and the sound designer gives you a listening test.
3. Follow **Review the timing on your copy**. Read the question above **Use reviewed timing on this copy**. That button moves only this cue. If you changed the cut or started another review, check the latest mix first.
4. Render the copy. Compare the cut or try the scene in a private movie and compare the same path. When one sound moved and the rest of the mix and picture match, the verdict shows the sound designer’s question. **Original** and **Revision** both start up to a second before the earlier cue. Listen in both orders and record what you noticed. Your draft stays on the page while you replay.

The discussion stays with that render. A different edit or repeated use of the same recording can make the change ambiguous. Use the ordinary comparison controls in that case.

##### Build and compare from your workspace

Suppose the Gameplay Designer suggests making the second pulse easier to see. You decide to change its color. A browser test can check that two taps still give the same count. You and the Playability Specialist have a different question. Can you distinguish the two pulses at normal speed?

1. Save the project in your engine workspace. You can make the change yourself or [ask specialists to edit the copy](#ask-specialists-to-edit-the-copy).
2. Open **Revise and compare** from the saved game direction. Expand **Build and compare from your workspace**. Check the folder and choose a local Vite, Godot Web or registered portable builder with a browser export. The project needs Build for that worker and Test for the Browser Playtest Specialist.
3. Review the browser profile and steps. If the selected version has a matching playtest from that discussion, Studio fills them in. You can edit them. Include at least one expected result.
4. For a change you prepared, choose **Draft build and comparison** and approve the mission after reviewing the three tasks. **Build and compare · Scoped YOLO** starts them immediately. QA tests the saved original, the builder exports your prepared workspace, then QA repeats the steps on that export. If the source changes after review, start a fresh mission.
5. Open **Compare checked builds** in the mission. Review both reports and final frames. A failed check on the new build also goes to Workbench. Play both versions yourself using the specialist’s check, then record your verdict. You can ask the same team to plan another change from either version.

A failed build cannot produce a comparison. A passing test cannot tell you whether the color change worked for the player. Acceptance and release remain separate. [Browser and team rehearsal](../test/live-canvas.test.mjs)

##### Ask specialists to edit the copy

On a saved browser game direction, open **Build and compare from your workspace**. With [local Source Review](#embedded-source-review) configured and Plan allowed for the Project Source Review Specialist, choose **Ask specialists to edit the copy**.

1. Read **Brief for the source team**. It starts with your direction when it fits. Edit what you want to share with the local specialists. A shorter brief leaves the saved wording intact. For example, ask for a clearer label on the signal button and a green pulse.
2. Choose **Browse project files** for one file. For a coordinated edit, choose **Split the edit across specialists**. Assign a role and brief to each file, or enable **Let the Main Studio Agent assign the team** and use **Suggest gameplay files**. Review the shortlist before starting. The lead can use project decisions and the selected files. Each specialist works on their assigned file. The QA & Playtest Lead reviews the changes together.
3. Check the builder, browser profile and steps. For a label change, a test that finds the button by its old name may stop. A stable control ID can check the behavior on both versions. Keep the old name in the check if preserving it matters.
4. Choose **Draft edit and comparison** to review the mission, or **Edit and compare · Scoped YOLO** to start immediately. The builder can run generated code with host permissions before you see the proposal. Use trusted workspaces. The mission tests the saved original, stages the proposed changes in a copy, exports it and repeats your test.
5. Choose **Compare checked builds** and open **Inspect the specialist edit**. Review the exact text that went into the build alongside the two reports. Play both versions and record your own verdict. A failed check on the preview goes to Workbench.

Your working files stay unchanged. With a passing check and Improve allowed, follow **Review the preview and retest options** and choose **[Draft apply and retest](#apply-a-passing-preview)**. This requires separate approval even under Scoped YOLO. Studio verifies the source, applies the reviewed replacements and repeats the checks on a new build. No verdict, acceptance or publication is automatic.

##### Check what changed

Open the comparison from the experiment. Read the team's suggestion, then check the saved versions before choosing a verdict.

- **Game.** For a direct Studio edit choose **Inspect the edit**. The highlighted text shows the difference between the two saved versions. Try the same action in both players. For example, tap twice and count the pulses. For other browser builds Studio compares the files by path and contents. A file count alone cannot tell you what a player will experience.
- **Film or video.** If the same effect moved from 0.700 to 0.850 seconds, Studio shows **150 ms later**. Choose **Play from sound effect** in each player to hear the mix from that cue. **Go to 0.750 s** still opens your original review mark. Replay with the lead-in and try it muted. Did the picture seem to change at the same point?
- **Playable movie.** The times refer to the outcome clip. Switch between **Replay baseline** and **Replay candidate** to check each mix, then play from the start to check the choice or timeout in context.

The comparison uses saved render settings. If the same recording plays twice, Studio avoids guessing which use moved. Missing render history or two possible source videos can leave a scene without a summary. The players and your verdict still work.

##### Compare what you noticed

On a guided comparison, go to **Comparison verdict** and open **Take notes on both versions**. The specialist’s check can help you separate two questions. For example, did two taps count, and could you see each response as it happened? A passing browser test may answer only the first.

1. Try the original and the revision. Use **Back to notes** to return to the side you just checked. Switching between games in the shared player restarts the game. For a film, use the saved mark when available. For a playable movie, replay the outcome clips or open each full movie and try the indicated choice or timeout.
2. Keep one note per version. **Add notes to private verdict** appends both to your draft. You can edit or remove them. Choose **Record verdict** to save your own assessment. The players and notes stay in this tab. If a fresh playtest has changed the evidence, open the new results separately and check them first.
3. In **Plan another revision**, choose the version the team should work from. The message starts empty. To use one note, choose **Copy original note into message** or **Copy revision note into message** and edit the wording. Check the message before sending. **Review draft** opens a mission that needs approval. With Scoped YOLO, the discussion starts automatically when you submit the message. **Follow on Canvas** opens that version and discussion separately.

Scratch notes disappear when you leave or reload. Only the text you include in the verdict or message travels with it. A preference leaves acceptance and release to you.

In **Plan another revision**, the team gets up to five facts about the saved changes. Selecting the older mix in this example tells the team the sound starts *earlier* in that version. The patch, filenames and the other version’s mark stay out of that summary. Open the mission's **Canvas version at planning time** to see what Studio shared. [Comparison checks](../test/comparison-changes.test.mjs)

For a local OpenBot rehearsal with the Chromium and FFmpeg test setup, set `GAMEBRAIN_TEST_DISCUSSION_OPENBOT` for the game and `GAMEBRAIN_TEST_FILM_RECHECK_OPENBOT` for both film discussions to an installed Ollama model. Run `node --test test/live-canvas.test.mjs test/content.test.mjs test/playable-film.test.mjs`. The film tests use scripted setup and synthetic footage. The real model handles the discussion after the verdict and the follow-up.

Schema 86 links new edits from ordinary comparison options to their discussion. Older notes without a recorded option remain in project history. Schema 85 records the specialist task when you start from that specialist’s idea. Schema 84 linked directions to the discussion, notes to timeline copies and outcome renders to rebuilt movies. Before upgrading a populated host, stop Studio and back up its database and managed assets together. To roll back, restore that backup with the earlier application. [Upgrade, recovery and game tests](../test/live-canvas.test.mjs) · [Timed video](../test/content.test.mjs) · [Choice and timeout recovery](../test/playable-film.test.mjs)

#### From a player's report to a checked reply

1. In the finding, choose **Test the reported build**. Start on the exact release the player used. Describe the expected result in your own words for the QA Lead or enter the steps yourself. For a playable film you can check its saved choices. The lead gets your objective and inspected controls. The original feedback stays out of that planning request.
2. Review the plan and authorize the check. If it fails, compare the first failure and screenshot with the report. Choose **Use this failure for retests** only when they match. This attaches the check to the existing finding. A different failure can wait for investigation.
3. Replay the original steps and browser profile or the original film check on a later saved revision. Play the tested build, review it for release and publish it when ready. A pass alone does not publish anything.
4. For a reporter who requested updates, use **Reply about a checked release**. Check the release name and the evidence, write what to try, then post the private update. The reporting account can play a browser build or watch a hosted cut directly from that message.

Studio matches the finding and exact revision even if a newer release is available. It labels a browser replay, desktop or Android startup, a creator-recorded pass and an editorial preference separately. A newer failure or inconclusive result on that revision removes the shortcut. Ties between evidence sources favor the unresolved result. Opening and sending both recheck the selection. General correspondence remains available separately. A held or withdrawn release loses its link.

On December 13, 2026, a local OpenBot QA Lead using Qwen 2.5 7B proposed the five steps for *Weather Signal*. Chrome found channel 3 where the first step expected 7, before any pulses. A scripted fixture change selected 7 on a new build. The same five steps then passed. A 375-pixel walkthrough opened that exact release from the private reply, restored the signal in three taps and reset to channel 7. The playable-film regression also replayed a wrong ending and verified the revised choices. These runs used synthetic projects and local publications.

Run [the browser test](../test/browser-build-runner.test.mjs) with `GAMEBRAIN_TEST_VITE=1` and `GAMEBRAIN_TEST_CHROMIUM` pointing to Chrome. Set `GAMEBRAIN_TEST_QA_OPENBOT` to an installed local model name to exercise the real QA planner. Without a model the test uses a fixture planner. [Playable film test](../test/playable-film.test.mjs) · [Private update checks](../test/community.test.mjs)

#### After the reporter tries the release

1. The signed-in reporter opens a linked release, plays or watches, then chooses **Return to my feedback**. If several reports refer to this release, they choose the one they tried. On a film, **Report this moment again** pauses the revised video and offers its current playback time. The viewer can leave the time out.
2. **Fixed for me** records a private confirmation. **Still happens** asks what the reporter observed and opens a new private report on that exact release. Each original thread accepts one result per linked release, even if the creator mentioned it more than once. Retry the same submission safely. A hold or withdrawal blocks new results. Previous replies and observations remain readable.
3. In Studio, open **Audience feedback** or **Reporter’s results** on the earlier finding. A confirmation leaves independent QA checks intact. Follow a repeat report to its own finding. A new video time is validated on the new cut. The original time stays on the earlier cut.
4. For a browser game or playable film, choose **Test the reported build**. If the earlier finding has a browser replay matching the saved build, inspect the linked test. Adjust the previous steps and profile for a game or review the screening profile for a playable film. Authorize the draft to run it. The earlier test and the reporter’s new observation remain independent. Only a matching failed check that the creator selects becomes the new finding’s starting point.

The release URL carries no private thread identifier. Studio checks the Community account and the exact release link before saving. Repeat reports and their findings stay out of automatic Council input. A result removes the checked-reply shortcut for that thread and release. The creator can still write a general update.

#### When a check passed and the problem came back

Open the new finding and look for **What did the check miss?** Studio shows the last completed browser reproduction for this finding on the reported build. Until there is one, it uses the earlier finding’s current check on that revision. A passing check or a preferred edit qualifies. A failed or inconclusive result in that history removes the shortcut. The original finding and its evidence stay available.

1. Try the suggested check yourself or open **Ask the team for two checks**. For example, a player taps reset twice and the lamp stays dark. The game might have missed a tap, or the lamp might be slow. A passing startup check alone cannot tell you which.
2. Enter **Action to repeat** and **Your summary for the team**. Leave out private details. The team gets those words, the check summary, version, any marked playback time and normal project context. The private thread, reporter identity, screenshots, observations and test notes are never copied into this discussion automatically. You can inspect the draft in the shared project conversation.
3. **Draft team discussion** requires a configured local text model and Plan access for Local specialist conversations and the Main Studio Agent. Start the reviewed draft even in scoped YOLO. The lead delegates, the second specialist receives the first handoff and the Main Studio Agent compares the suggestions.
4. Return to the finding and choose **Compare both checks**. Each option preserves your action. One repeats it unchanged. The other varies a condition, such as the pause between taps. Read the expected signal and the limits of each check. Model suggestions can be wrong. Choosing one creates a separate planning draft linked to this finding. It does not run a test, edit a release, mark a problem fixed or message the reporter.

| Reported work | Lead | Handoff |
| --- | --- | --- |
| Game | QA & Playtest | Gameplay Designer → Playability Specialist |
| Film or marked video | Cinematics & Editorial | Editor → Sound Effects Designer |
| Playable film | Cinematics & Editorial | Editor → Playability Specialist |
| Other content | QA & Playtest | Audience Researcher → Independent Evidence Reviewer |

#### Try the team’s check on Canvas

1. In the chosen plan, select **Try this check on Canvas**. You can do this before starting the planning task. Canvas opens the reported revision even if the project has advanced. For an external release, check that the destination still serves that version.
2. Play the game or try the film choice. For a marked video, playback opens at the reported moment. **Replay around** starts up to one second earlier so you can hear what leads into the cut. Enter what you noticed. If you chose a variation, try the same action again with that one change and record the difference. Restarting in Canvas keeps the fields intact. Submit before leaving the page.
3. If you have a matching passing browser script and Test access for the Browser Playtest Specialist, **Replay the saved browser test** shows the steps or playable-film checks. Review and start the separate draft, then **Return to the check on Canvas**. A script that verified one tap can pass while the second tap still fails. Only tick **Include the script result above** if you want the team to see the latest replay summary.
4. Choose **Draft a team follow-up**. This saves your observations in the private project conversation. Review and start the draft to send them through the same lead and specialist handoffs. The Main Studio Agent compares next steps. Both drafts wait for approval in scoped YOLO. The discussion leaves QA, the release and the reporter’s thread unchanged.

[Game and team checks](../test/creative-guide.test.mjs) · [Two film rehearsals](../fixtures/film/repeat-review.mjs)

Schema 81 adds the release results. Existing threads start without a result. Before upgrading a populated host, stop Studio and back up its database and managed assets together. [Migration and account boundaries](../test/community.test.mjs) · [Cold restore](../test/studio-recovery.test.mjs) · [Film timing](../test/content.test.mjs) · [Playable-film rehearsal](../test/playable-film.test.mjs)

#### From a viewer's note to a revised film

On a hosted video's watch page, use **Leave a note at this moment**. The film pauses and the note keeps that time as you replay. **Move note to current time** moves the mark. Sending keeps your place. Signed-in viewers can request private updates.

1. In **Audience feedback**, choose **Review this moment** and save the finding. Replay starts up to one second before the mark on the exact reported cut.
2. Describe the creative question in your own words. The Cinematics & Editorial Lead delegates to the Film Director, Editor and Sound Effects Designer. They receive your direction and timing evidence. They have no access to the video or audio in this discussion. Studio excludes the viewer's text and timed finding from automatic Council summaries. This audience follow-up waits for mission approval even in Scoped YOLO.
3. To compare timing, select one saved cue and its proposed start under **Try a different cue time**. Studio finds the picture boundary nearest the note from the original clip trims. A bookmark at 0.750 s might refer to a cut at 0.900 s. Move a chime from 0.700 s to 0.950 s to hear it change from a warning to a response. The new time is measured from the start of the movie. The delay from the picture change is only 50 ms. Studio displays both measurements for approval. The team receives the placement in words so it can focus on the effect.
4. Read each handoff. For a cue change, the Sound Effects Designer chooses a listening question and replay method from Studio's exercises. Choose **Copy and move this cue** to try that timing. The copy starts from the render inputs, including the released captions and mix. Reopening preserves later edits. The original working timeline and released movie stay intact. The copy requires the original pinned sources and a reconstructible Content Studio render. For other sources, save a new edit separately.
5. Render the copy to save a private revision. Return to the finding to compare. Choose the corresponding time in the revised video and an editorial question. Replay either side, record a verdict and decide whether to accept the revision. A preferred version stays private until explicitly published.
6. After reviewing the listing and publishing the replacement, return to the finding. For viewers who opted in, **Reply privately to the viewer** opens the original thread. Link the new release in your reply. The viewer can open either cut and the original bookmark stays with the first one. Withdrawing the project removes both links while preserving the private conversation.

Schema 80 adds time, edit and comparison links. Back up the stopped Studio database and managed assets together before upgrading a populated host. [Timing and migration checks](../test/film-feedback.test.mjs) · [Rendered comparison, optional Chrome and local OpenBot run](../test/content.test.mjs) · [Revised caption attachment](../test/speech-captions.test.mjs)

For a local rehearsal with the existing FFmpeg test setup, set `GAMEBRAIN_TEST_CHROMIUM` to the Chromium executable and `GAMEBRAIN_TEST_FILM_FEEDBACK_OPENBOT` to an installed Ollama model, with native Codex available. Run `node --test --test-concurrency=1 --test-name-pattern="renders the approved timeline|a film outcome note" test/content.test.mjs test/playable-film.test.mjs`. The editorial missions use that model. Fixture releases stay on loopback. On saved copies the team chooses creative checks from a list. Studio supplies the cue placement and the render uses the creator’s selected start.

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

In **Workbench → Review project source** or a Canvas change proposal, open **Browse project files**. Each tap opens one folder on the Studio host. The picker lists folders, names and sizes of possible source files. Browsing leaves their contents on the host and makes no model request. Studio checks the files when you draft the review. A read-only question can combine six files within 12 KiB total. For edits, use a single file or [assign a team](#team-edits).

Use **Filter this folder** when ten or more entries are listed. The picker examines up to 256 entries per folder and skips hidden names, symbolic links, common generated folders and oversized files. If a path is missing, type it relative to the project, such as `scenes/controls.gd`. After a scope change, reopen the review. [Picker and source review tests](../test/source-review.test.mjs)

On December 5, 2026, native Linux Codex CLI 0.151.0 used the embedded OpenBot transport to complete an approved source review of a small GDScript puzzle on Ubuntu under WSL. Ollama 0.17.0 served the installed `qwen2.5:7b` model. The local request check captured one packet with the selected source, the review question and the linked text finding. The packet excluded tools and credentials. The report correctly described the channel wrap and appeared on the mission, Canvas, and finding history. Windows and Linux fixtures also check project isolation, changed file and model digests, unexpected tool activity and mismatched turn IDs. The selected source bytes were preserved. Native Omarchy desktop acceptance remains open. [Codex App Server protocol](https://developers.openai.com/codex/app-server) · [Ollama Responses compatibility](https://docs.ollama.com/api/openai-compatibility)

### Team edits

Choose **Split the edit across specialists** before browsing. In the shared question, describe what should happen together. For example, the first pulse should leave the relay waiting and the second should display “Channel secured.”

**Let the Main Studio Agent assign the team** requires local planning and **Plan** for both the Main Studio Agent and the Project Source Review Specialist. Use **Suggest gameplay files** with an empty list or browse files yourself. Suggestions use names and sizes in up to 12 folders, starting at the project root. They can miss relevant files or include unrelated ones. Check the list before submitting, especially for sensitive files, build scripts and settings. For an immediate preview, every candidate must qualify for the selected builder.

Shortlist two to six regular UTF-8 files, up to 12 KiB in total. Drafting records their hashes. After authorization, the lead reads the pinned versions and assigns a different specialist to each of two to four files. It can explain why the goal needs less work and stop. Each brief belongs to one file. A missing assignment, unknown role or file outside the list stops dispatch. You can pause the mission between the lead and team. The preview shows assigned roles while the team prepares its proposal.

In the [December 13 automatic assignment rehearsal](../test/roundtable-web.test.mjs), the owner specified two taps and a new success message without naming any roles or files. Windows Chrome at 390 CSS pixels suggested three files. Local Ollama `qwen2.5:7b` assigned the timing rule to the Gameplay Systems Engineer and the message to the Dialogue Specialist. The team used native Codex, kept the entry page intact and built a private portable preview. Chrome checked both taps. The owner flow applied and undid the two edits. Ubuntu under WSL repeated the handoff and export with the file list entered in a different order.

Earlier runs missed an edit or proposed code that removed the message or referenced a missing variable. The live browser checks exposed the broken previews. Studio now numbers candidates consistently by size and path, asks the lead to compare each requirement to the source, and tells builders to implement only their own briefs. These checks cover a small game. Use explicit playtest steps for your own project.

In a December 13 rehearsal, the lead supplied code for a new function that the game never called. The lead now asks each specialist for a change in one sentence and leaves implementation to that specialist. Brief wording still affects local models. A shorter goal missed the message edit. Include what must stay the same and the exact before and after behavior, then check the proposed edits and playtest report.

To repeat the automatic check, set `GAMEBRAIN_TEST_CODEX_SOURCE_MODEL` to the installed local model, `GAMEBRAIN_TEST_CODEX_EXECUTABLE` if needed and `GAMEBRAIN_TEST_CHROMIUM` for phone-width Chrome. Run `node --test --test-name-pattern="Main Studio Agent chooses" test/roundtable-web.test.mjs`. Without a model the test uses scripted replies. The [Canvas test](../test/canvas-reply-plan.test.mjs) checks the chosen option and original team context in the lead’s request.

**To assign the work yourself**, leave the lead option off. Select two to four different UTF-8 project files, each up to 12 KiB, without file links. Assign a different roster specialist to each and write a short brief. For example, give the Gameplay Designer the file that counts pulses and the Menu and HUD Specialist the success message.

The Project Source Review Specialist runs one **Plan** task with up to two isolated, read-only Codex requests at a time. Each specialist receives the shared goal and project context, its own file and its own brief. A suggestion that would empty a file gets one correction attempt. A second empty result, a failed proposal or a missing edit stops the handoff. The QA & Playtest Lead gets a fresh session with the question, file briefs and exact proposed replacements. The editing and review turns use the same local model, which may queue them. The mission shows request times and the lead’s advisory review. Use [Browser QA](#browser-qa-missions) to test behavior.

Inspect the proposal first or [preview the changes together](#preview-a-source-change). Each file must qualify for the selected builder. The team preview checks every original and replacement against the staged build receipt. **Draft apply mission** and **Undo this edit** each require their own authorization under **Improve**.

Studio checks every selected version and prepares all replacements, including JavaScript and JSON syntax checks, before changing working files. If a later write fails, Studio tries to restore earlier files whose contents still match its writes. Inspect any reported conflicts before retrying. A crash or power failure can leave a partial edit. Keep a project backup.

On December 13, 2026, [the team rehearsal](../test/roundtable-web.test.mjs) used native Windows Codex with local Ollama `qwen2.5:7b`. At 390 CSS pixels, Chrome assigned the two specialists and tested the waiting and success messages after one and two taps. Separate runs used scripted edits and real Vite and Godot Web builds. Chrome checked a button label and a success message in Three.js and the combined tuning log in Godot. Each rehearsal checked that a preview preserved both source files, then applied and undid the edit. [Failure tests](../test/source-team.test.mjs) cover missing proposals, stale files, syntax errors, interrupted writes and concurrent saves.

#### Automatic preview repairs

For a trusted project, open **Check the preview automatically** in either preview route. Choose a browser profile and enter observable checks. Under **After a failed playtest**, the default is **Stop and show the result**. To let the team keep working, allow one to three repairs and choose 5, 15 or 30 minutes. The clock starts at mission authorization. Each repair must start within that window. A started attempt can finish its build and test afterward. Generated code can run with the Studio host’s permissions before you see the revised proposal.

For example, ask for two taps to bring a relay online. Test the waiting state too, so a change that succeeds on the first tap will fail the check.

```text
tap #pulse
expect text #status | Waiting
tap #pulse
expect text #status | Relay online.
```

If the timing works but the label is wrong, the QA & Playtest Lead can send the message file back to its specialist. Studio keeps the timing edit intact and requests a fresh joint review. A single-file proposal goes directly back to Source Review. Each attempt uses the original files, the same builder settings, profile and steps, and a new private revision. The lead can stop if one assignment cannot address the problem. A repeated result, changed input, mismatched build receipt or failed build also stops the sequence.

**Pause dispatch** holds the next task. **Play this attempt** opens a specific revision. **Review failed check** opens the original finding with its retests. Only a proposal created in this sequence that passes the saved check can advance to a separate apply mission. An independently reviewed proposal created before a preview keeps its own approval path. Check the evidence before applying. A passing playtest covers only the behavior you specified.

On December 13, 2026, the [portable game test](../test/roundtable-web.test.mjs) used native Codex and local Ollama `qwen2.5:7b` on Windows and Ubuntu under WSL. Early runs repeated the failed proposal. With both the observed and expected text in the handoff, the HUD specialist corrected the message and the four original steps passed on both systems. The lead selected the right file but gave conflicting wording advice. Studio shows the observed text with the failed check and keeps the suggestion in its own disclosure.

Separate phone-width Chrome tests used scripted changes with real Vite and Godot Web exports. They exercised Scoped YOLO and mission approval respectively. To repeat the live team check, use the model and browser settings above and run `node --test --test-name-pattern="repair a team preview" test/roundtable-web.test.mjs`.

### Approved source changes

On December 5, 2026, the native Studio service on Ubuntu under WSL sent a *Weather Signal* Workbench finding and its selected HTML file to the local Codex and Ollama specialist. An approved proposal became a separate apply mission. Studio verified the original digest and applied the exact reviewed replacement. Vite built a new private revision linked to that mission. Chrome at a 390-pixel viewport verified that the baseline lost a pulse on channel 3, while the revised game started on channel 7 and restored the signal after three pulses. The retest was saved against the original finding and the revised build. [Weather Signal fixture](../fixtures/three/weather-signal/index.html)

The native Linux automated proof also applied a proposed JavaScript replacement and exercised the updated channel function. Windows and Linux fixtures reject ambiguous edits, preserve line endings and the UTF-8 byte-order mark, and keep the original bytes when a syntax check fails or an editor changes the file after the proposal. The apply worker supports one exact replacement in a selected text file. JavaScript and JSON get a syntax check before replacement. Broader editor operations and native Omarchy acceptance remain open. [Source change integration tests](../test/source-review.test.mjs)

### Undo a reviewed source edit

On a completed Source Review apply task, open **Undo this edit**, give a reason and authorize the draft. The mission shows the applied text, the text to restore and both file digests. The local worker checks the applied file and restores the exact original bytes. If the file has changed, it stops and leaves the newer bytes in place. The undo points back to the original task and Workbench finding, and can supply a new private Vite build. Saved builds and Discover publications keep their own revision history.

The source review tests exercise approval, cross-project access, changed files, repeat execution, deletions, repeated text, UTF-8 byte-order marks and CRLF. The roundtable test rebuilds *Weather Signal* after undo and plays both the restored private source build and the earlier published repair in phone-width Chrome. [Source undo verification](../test/source-review.test.mjs) · [Rebuild and playback verification](../test/roundtable-web.test.mjs)

## Production plan

Open **Production plan** from an idea or project, Canvas or Content Studio. Keep the big idea visible while making one small thing that answers a real question.

Try this private brief.

> Two salvagers return to a flooded observatory in an online RPG for Steam on PC. An AR companion on iOS and Android. A film about the last keeper and a six-second ad for the premiere.

1. Review the suggested pieces. Local word matches suggest starting points in English and can miss context. Edit, reorder or remove them. **Add a piece** works in any language. Use **Custom work** for other media. Each version holds up to 24 pieces. Duplicate a piece to check another platform independently.
2. Give each piece its own tools, devices and destinations. Enter any engine and build number, including a private engine, or leave them open. A platform name expresses intent. Confirm the installed software, export pipeline, rights and target hardware before committing to delivery.
3. Open **Direct the first test**. Give the salvagers one valve to turn together. Does the water recede exactly once? Does it stay down if one player disconnects and rejoins? For the film, try a first cut with the valve heard off screen. Keep the full vision when testing either moment.
4. Save the plan and select a piece. **Prepare a crew question** opens that exact version on Canvas. Try the general exercise, or open **Use my test direction** to inspect and edit the piece’s specific fields. Confirm the actual draft and crew before sending. The default may identify a matching engine specialist. A saved plan or draft never runs work.
5. Follow the links to existing creative tools. A different medium can have its own **linked project**. The original plan points there and the new project links back. A blank project starts with neutral listing copy. Private text, media, permissions and missions stay with the original. Add a fresh piece to switch a linked project to another medium. Saved versions remain available even if a piece is removed from the next version.
6. **Record a test** against a specific revision, pinned Library asset or named outside build. Describe the setting, the result and what to protect or change. The log shows the latest report for each milestone and retains earlier reports. A new version starts without test results. A device report or distribution receipt records what the owner saw. Official revision reviews and release decisions still happen separately.
7. **Give another agent a brief** downloads a local JSON file. **Exercise only** contains the format, version, general exercise, checks and roles. **Include my creative brief** adds the entire vision and the selected piece’s fields, which can mention other work. Inspect the file before sharing. Neither packet bundles project files, test notes, provider settings or messages.

Schema 118 adds production history, piece identities, linked projects and observations to the Studio database. [Production tests](../test/production.test.mjs) exercise the 117 upgrade, retry and conflict handling, cross-project checks, exact evidence, private exports and browser handoff to the team. Real headset, phone, native engine, large-population and store validation require their own evidence.

## Shared world

Open **Try a two-boat game** in the private tour, **Shared world** in a game project or the link in a game’s production plan. The sunken observatory is an original, small cooperative game. A solo creator can try both boats. A private host can also accept two signed-in Studio windows. This exercises shared state and rejoining, while a mass population, a public lobby, moderation, deployment and device performance need separate work.

1. Name both beacons, choose the light and change the map number. Keep that number when comparing versions. Save the game, then start a voyage. The server records moves as you play. Starting again creates another voyage on the same version.
2. Choose **Kite**. Open a second window on the same trusted machine and choose **Petrel**. There is no public room or reduced-permission guest login. Only a trusted Studio user should sign in.
3. Sail west in one window and east in the other. Light both beacons. The lost dome rises. Either boat can sail there, collect the chart and return to port. Seven moves leaves no room for a mistake. Ten allows a meeting at the observatory where the boats can exchange the chart. Passing the chart once and sending one flare per boat are free.
4. Play with the labeled actions or click the map. With focus outside a control, press 1–4 to select port, west, east or dome. Space performs a local action when available. Try the overhead view, pause motion or use the chart. The game starts silent.
5. Leave one helm. Rejoin from a fresh window. Both should see the same tide, beacons and cargo. An idle connection gives up control after 18 seconds without a heartbeat. A host restart clears control and preserves the log. A conflicting turn must be reviewed against the latest state. The same request cannot spend a second move.
6. Scrub the voyage log. The other skipper can still move. Choose **Return to latest** to resume. Finish, then **Review with crew** on Canvas to ask about a specific route, a reconnect and one change to try. Keep the draft private or choose who receives it.
7. On the saved game, **Make solo build** turns that version into a separate private revision. Download its HTML and open it without a network. The local player controls both boats. It includes the saved title, beacon names and settings. The design and voyage logs stay separate. Release approval and web downloads for the public remain under the project’s controls.

Schema 119 keeps saved worlds, their voyages and linked browser builds. [Rule, server and browser tests](../test/harbor.test.mjs) cover 500 map seeds, competing clients, recovery, playback and the offline victory. [Tour checks](../test/first-session.test.mjs) cover sign-in and reopening the project.

## Manuscript

Already writing? Choose **Studio → Start a book**. Give the project and chapter a title, then write, paste or **Bring in a text file**. Saving the first draft creates one private project. Your project title appears in Studio. The chapter stays out of pitches and listings. You can return from **Open manuscript** in Projects. Filter by **Has manuscript** to find books and any film or game projects with chapters.

Open a UTF-8 `.txt` or `.md` file up to 4 MB in the browser. Markdown stays plain text. Select a passage or add the whole file if it fits. Check the text at the end of your draft. **Undo addition** works until your next edit. The file name and unselected material stay out of the saved draft. Adding text leaves your original file unchanged. For longer works, bring in one chapter at a time with **New chapter**.

### Start from a pitch

If you already have a chapter, choose **Plan with the team** while reading it. Pick an opening such as **A book, a film and a game.** or **Just my words**. Write what someone wants and what it could cost them. **Save private pitch** uses just that opening and the words you type. No chapter text is copied, no adaptation is approved and no agents run. The discussion belongs to this project. Open it again from **Open team discussion**.

Check the suggested formats and change them in **Production plan** if needed. A plan you already saved stays in place. Start the discussion separately when you want the leads to weigh in. You decide which suggestions to use.

Try “A book, a film for cinemas and a game in Godot for PC.” In **Production plan**, check the three suggested pieces, their first crews and their separate tests. You can also open **Manuscript** directly from an idea, a project or Story lab. Keep the chapters and their adaptations in one project. A linked project starts blank.

### Turn the words into a scene

1. Write a chapter or paste up to 60,000 characters. **Save private draft** adds a version. Revising it keeps earlier words available under **Versions**.
2. **Approve for adaptations** makes that version available for private scenes. A newer draft can wait until you approve it. Story bible facts, scene approvals and publication have their own decisions.
3. Choose a paragraph or highlight up to 1,100 characters. Check the excerpt. For a linear sequence choose [Film only](#film-only). For **Film and game**, write the opening, the clue, two choices and their consequences, or [ask the scene crew](#ask-the-scene-crew). Choose one path for the film.
4. **Watch and play this scene** saves a proposal in Story lab. Try the film, then skip the opening and play the other path. Studio estimates reading time for text cards. Revise the timing, staging, character notes and lines to suit your story. The local exercise uses no model.
5. Compare the scene with **Original passage**. Approve a revised chapter or withdraw its approval and reopen the old take. You can still play it. New production from that take stops. **Choose a new passage** creates another proposal with the earlier scene text so you can decide what to change. Already created boards, films and downloads remain separate.

The selected passage starts as private scene prose. The interview and prose stay out of the playable download and film plan. The private storyboard can include the scene prose. Check audience text and both outcomes before sharing anything. Each passage refers to the exact author approval and an exclusive-end range in LF text measured in UTF-16 code units. Identical sentences in different paragraphs stay distinct.

### Read, watch and play one passage

For a ready-made example, start the [private tour](agent-quickstart.md#try-one-story-three-ways) and choose **Read, watch and play** under *A Borrowed Hour*. The [first visit checks](../test/first-session.test.mjs) cover both routes, the independent opening and returning to your project after a change of source.

Choose **Compare passage** beside a saved film board or scene in Manuscript. You can also open it from the original chapter storyboard or its linked Story lab take.

1. **Read** the exact words. Pick one detail a reader would understand that a viewer might miss.
2. **Watch** the three shots of the original board. With a rendered rehearsal, **Show directions here** pauses the movie at that frame. Step through a cut and return to the same moment in the movie. Without a separate board, Watch follows the ending chosen in the scene.
3. If there is a playable take, try **Take control here** just before the clue appears. The film pauses while the game moves to its own decision frame. Choose an action and watch for the later consequence. **Back to film** returns to the paused frame. Try again just after the clue. Which timing gives the player a better reason to act?
4. **Play** keeps a separate run. Try skipping the opening. Reach the later consequence on both paths to see the differences together. The list records only what you reached during this visit. For a walkable take, move to a mark or use either choice button.
5. Switch back to the words or open the floating Guide to pause. Use the playback controls to continue. On a device set to reduce motion, start playback with the controls inside the selected view.

The comparison starts with the version you opened and the newest matching adaptation in the other format, when available. **Other versions of this passage** lets you pick a different pairing. An identical sentence elsewhere or a new approval of the same words stays separate. Later storyboard edits keep their own link. Without a playable scene, **Develop this passage** can start one with the same selection. No chapter approval changes, saves, crew requests or publication happen during comparison.

The [comparison checks](../test/compare-chapter.test.mjs) exercise repeated passages, approval history, phone controls, Guide and both endings. The [movie check](../test/chapter-reel.test.mjs) leaves an MP4 at frame 127 (shot three, offset seven), tries a choice and returns to that same frame in the movie and written directions. This is a timing rehearsal. The decision point in the saved game stays where you put it.

### Keep a film opening and let the player choose the ending

To practice without your own material, choose **Rehearse a playable cut** in the private tour. In **Watch**, Mara’s father turns a paper crown. Look through the school boat windows and listen. Try the choice once before the children appear and again when the engine stops. What do the red shoes tell you? **Other versions of this passage** switches between the three-shot film and the 3D scene. The tour keeps its story proposal unapproved so you can try both paths and decide whether it works.

This [original miniature](../src/pier/README.md) plays from the checkout without a render or an account. **Save example film** downloads it. It makes no Library pin or project decision. Rehearsals you make take precedence. On the sample or your own chapter film, use **Timeline frame**, **−1**, **+1** or any shot button to step through the actual footage. **Show directions here** switches to the written cues at that frame, including when the movie cannot load. **Show movie here** takes you back.

You can pick the handoff before you have a movie or approve the game. To finish, you need a rendered chapter movie and the latest author-approved Story lab take for the very same selection and approval. The original storyboard still needs its pinned pictures and footage. Movie rendering and browser builds must be available on this host.

1. In **Compare passage → Watch**, pause at the last picture you want the viewer to see. Step forward or back to check the moment. Choose **Take control here** and try either choice through its later consequence.
2. If either part is missing, choose **Keep this frame**. Bookmark the private page to come back to the shot. For example, **Shot 3 · F127 · +7** means seven frames into shot three. **Review take** and **Make rehearsal MP4** open separate tabs. Come back, choose **Check again** and select a rehearsal. **Go to F127** returns to that frame if you moved the playhead.
3. Open **Review playable cut**. Try **Replay both** to play the same lead-in and pause at two possible endings. For F127, the trial stops a quarter second earlier at F121. Very short openings may offer a closer or later frame. Select the held frame to see its notes again. **Review F121** opens a separate review of that timing. **Compare** takes you back to the selected movie, game and frame. Opening a review saves nothing.
4. Compare **After watching** and **After Skip**. Can you explain what you risk without the spoken line? Try either choice to see the reaction. Open **What changes later?** for the consequence, then try the other path. **Try 5-second timer** rehearses the film's default ending. You can stop it, choose before it expires, or let it run out. Switching pictures clears the rehearsal. The timer stops when you leave the page or open Guide.
5. Choose **Ask the crew about F127** for a private draft about that frame. You can review it before sending. If the approval changes, open a fresh review.
6. Choose **Make private playable cut** to keep the opening and both endings as a separate playable revision. For example, F127 includes the first 128 pictures at 24 frames per second, through offset seven of a third shot that starts at F120. Both reactions start at the approved game handoff. The rest of the chapter movie stays out of the export.
7. In the player, let the opening finish. The clue and question appear with the choices. Try again with **Skip to choice** to check the reminder. Without a choice, the five-second timer follows the film ending. You can switch off the timer. Use **Download offline movie** to play all three paths in one HTML file without Studio.

Reopening the same cut finds the existing revision. Another frame makes a different cut. If an approval or picture changes, review the new source before making a new cut. The [playback and recovery test](../test/chapter-reel.test.mjs) covers the first and last frame, F127, the two reactions, offline viewing and a restore into a new folder.

**Test the decision with the crew.** With the standard questions, the editor picks what to watch for. Studio fills in the same two stops you see in **Replay both** and counts the extra frames. The sound specialist picks a listening test and Studio fills in the verified frame range. Gameplay picks a timer test. Studio uses the approved automatic path and the five-second decision clock. Compare **Timer ran out** and **You chose** even when both show the same path. Narrative Continuity asks what the viewer understands after Skip. The default question covers timing, picture type, sound settings, Skip and timer behavior. Studio keeps recordings, chapter text, dialogue and private notes out of it.

- To include the spoken line, clue, reminder and choice labels, open **Use my test direction** and review the editable words. Only include material you intend to share with the chosen models. The crew cannot see or hear the recording.
- Draft the question. In a connected workspace, review the recipients before posting. With approval required, open the mission and approve it to run. With no model connected, post a private direction note and rehearse it yourself.
- Follow **Cut notes** back to the exact decision. Use **Earlier** and **Newer** to compare posts. A new rehearsal, another approval or an adjacent frame keeps separate notes. An expired approval holds the old review. A note never edits a cut or goes into the audience file.
- A specialist’s reply to the timing question includes a way to try it. The Editor replays the two stops. Sound lets you listen to the last two seconds of this shot or the part before control, whichever is shorter. Studio restores your mute preference after playback. Gameplay starts the five-second test. Narrative Continuity puts you at the choice after Skip. These are rehearsal controls. The crew has no access to your reactions.
- Use **Record an observation** to save what you noticed on the project Canvas, even without a connected model. If a trial stops on a different frame, return to the held frame to write your observation. Write the frame numbers you compared in your own words. Only the words you submit enter the note. Saving an observation keeps your authorship separate from the crew’s suggestions and starts no mission.

### Film only

Choose **Film only** in an approved chapter. If you already started writing, the other format opens in a separate tab to keep your draft. Both use the same selection.

1. Name the film and choose the shape. Describe three shots. Try the station, the cable car and the same station after the car leaves. What changed? Add a sound or transition where it matters.
2. **Preview timing** plays the written directions silently without saving. At 24 fps, 48, 72 and 36 frames give you 6.5 seconds. Select shot 3 and press the timeline’s right arrow seven times to reach frame 127. **Edit shot** goes back to that picture.
3. **Save storyboard** creates a private three-shot board. Read the cues or replay them under **Shot timing**. Use the regular storyboard editor to add more shots and pinned footage. The rehearsal times are a guide. Footage uses its own trims. Shots shorter than 0.1 s need longer footage for a rough cut.
4. **Source passage** returns to the exact occurrence in the approved chapter. If approval changes, the old board remains available with a warning. Later edits link back to the original board for timing. A new adaptation requires a current chapter approval.

Schema 162 stores the reference and three frame counts separately. The board never receives the manuscript automatically. The text you write as directions does become board content. The [chapter film checks](../test/chapter-film.test.mjs) cover selection, timing, privacy and migration. The [recovery test](../test/studio-recovery.test.mjs) opens a restored board.

### Screen a chapter rehearsal

On the first version of a chapter storyboard, open **Shot timing** and choose **Make a rehearsal MP4**. Start with written cards while you plan a shoot. As you bring in footage, replace one shot at a time and keep the timing you already chose.

**Try the miniature film.** In the tour, open **One place at the pier** with media enabled. **Use all three shots** copies the tour movie into this project’s private Library once. The draft starts at F0, F48 and F120. Play the boat and then the shoes. Notice what you look at when the sound stops. **Undo example** restores your previous draft before you make another edit. The Library copy stays pinned. **Jump to save** takes you to **Make rehearsal MP4**, where you decide whether to save a movie. It does not approve the game or release anything.

**Film a game scene** connects the storyboard to Story lab. Start with a staged take from the exact same approved passage. Choose the signal room, the Tide Room or a saved 3D layout in Story lab. Review the latest take and approve it only when ready. Open the rehearsal on the original board. Select the take, the shot you want to replace and the first game frame. Jump to **Opening**, **Clue**, **Choice** or **Later**, or enter a frame number. Check the range before choosing **Film this shot**.

The camera opens beside the written direction. Drag the start slider or step with the arrow keys. **First**, **Play shot** and **Last** let you inspect the move without changing your chosen start. The counter pairs a game frame with the frame it will occupy in the film. A shot reaching the approved outcome shows a warning. **End before control** fits the shot immediately before the choice when there is enough room. The preview shows the staged set as it exists. It cannot add objects from the written direction. If your device has no 3D preview you can still choose a range and film on the host.

- The camera follows the approved film route. A shot that starts on the choice can give away the outcome. For a playable opening, try ending just before control. In *A Borrowed Hour*, a 36-frame shot starting at F192 ends at F227, one frame before control.
- Local Chromium and FFmpeg save a private 1280 × 720, 24 fps clip with a silent track, without text, controls or score. The source starts at the game frame you picked. The resulting clip starts at frame zero. No game project files or model calls are required.
- The other two shots keep their trims and sound choices. Save the rehearsal to remember all three choices. **Stop filming** leaves your draft alone. A shot already saved before the stop may still be in the Library. Repeating the same approved camera range reuses the verified pin.
- An approval change stops new captures from that take. A clip you already filmed remains a separate private Library version. Check its source before reusing it. Filming neither approves a take nor changes the chapter or a reviewed cut.

**Add from this device** works on a signed-in Studio page with local film rendering enabled. Choose a shot, optionally give the take a short name, pick a file you can edit and select **Add to shot**. Studio keeps your other choices. The copy is pinned in this project’s private Library and appears in all three menus. Choosing the same prepared file again reuses that pin.

**Use a continuous recording.** Choose the clip in shot 1 and set its first frame. If it covers the whole storyboard, **Fill shots 2 and 3** continues from there without a gap or a repeated frame. A 48 / 72 / 36 board starting at F0 uses F0–47, F48–119 and F120–155. Check the ranges before replacing those two draft shots. They start muted. **Undo fill** restores the previous choices before you edit again. The Library and saved rehearsals stay as they were.

- Choose an MP4, MOV or WebM up to three minutes, or a PNG or JPEG. Each upload can be up to 128 MiB. The host must be able to decode the file. Keep this page open while the host prepares your copy.
- Your original stays on the device. The working video is a 24 fps MP4 up to 1920 × 1080 or 1080 × 1920. The still is a PNG up to 1280 × 720 or 720 × 1280. The browser sends a generic filename. The working copy includes any recorded sound, even if the film will be silent.
- The upload saves a Library item. The shot assignment is a draft until you make the rehearsal. You can also start with existing Library pins.

1. For each shot, keep the card or choose a pinned project still (PNG or JPEG) or video (MP4 or WebM). The same take can supply two different moments. Pictures fit without cropping. Stills can be up to 4 MiB, 16 megapixels and 8,192 pixels per side.
2. Scrub to a moment and choose **Start here** or enter the first frame. Studio counts from zero on a 24 fps clock. For example, starting at F24 on a 48-frame shot uses the second and third seconds of your recording. **Play range** previews the timing. Include **Use clip sound** only for the shots where you want recorded sound. Scrubbing and the player volume controls do not change this choice.
3. Choose **Make rehearsal MP4** and keep the page open. Studio uses local FFmpeg and ffprobe, plus Chromium for cards and stills. Check the exact cuts in the 1280 × 720 or 720 × 1280 movie. The MP4 contains the chosen pictures and sound. Written sound notes, intent and manuscript text stay in Studio unless you put them into the pictures or recording. **Picture directions** downloads a separate VTT for all three shots.
4. Check a cut with its frame button. Try another start frame or change the sound. **All rehearsals** opens earlier versions. Identical choices on this board reuse the saved movie.
5. Choose **Place shots on storyboard** and then **Create rough cut**. This creates board v2 with three trims of the same recording. The editor rounds each cut point once, using elapsed time from the start. For example, five frames per shot gives boundaries at 0, 208, 417 and 625 milliseconds. Keep the rehearsal and the source pictures and footage pinned.

If you already edited the board or any shot lasts less than 0.1 s, open **Edit recording** to work on the film as one clip. A changed chapter approval prevents new renders and placement from the old board. Saved versions remain available. Keep the database and managed Library together when [backing up](../test/studio-recovery.test.mjs).

Schema 163 adds the picture choices, render receipt and optional board placement. Schema 164 records the game camera approval, frame range and verified render against a Library version. Restore with a Studio version that understands the saved schema. The [rehearsal checks](../test/chapter-reel.test.mjs) cover upgrades, retries, stale approvals and a stopped, relocated restore. Set `GAMEBRAIN_TEST_CHROMIUM` and `GAMEBRAIN_TEST_FFMPEG=1` to run the browser, decoding and restore checks.

### Ask the film crew

For a linear sequence, choose **Film only**, select portrait or landscape and open **Ask the film crew**. Give one direction. Try “Stay on her face until the bell stops.” If you know the end, type the exact picture under **Keep my last picture**. This reserves shot three for your words.

1. Open **Who receives this passage?**. The Screenwriter gives the film a purpose. The Film Director names three shots. The Storyboard Artist gives them pictures, the Sound Effects Designer suggests sound or silence, the Editor times the cuts and the Continuity Editor offers a screening check.
2. Review the assignments and models before sending. Automatic planning starts the mission when you ask. Each model receives the chosen passage, frame shape, your crew direction, any last picture you supplied and the earlier handoffs. Your other chapters and edits in the shot form stay out. Opening an assignment shows its actual reply. The production crew and a playable scene use separate discussions.
3. **Try the crew’s timing** plays silent directions. Select **With my edits** to compare at the same shot and offset. On a shorter shot the preview stops at its last frame. A blank field uses the crew’s suggestion. The two versions share no playback state with the saved board.
4. **Use picture** brings a single picture into a blank field. **Try these directions** fills the remaining spaces. Clear the checkbox to keep the original default names and durations. Typed changes stay in place. **Undo fill** removes the latest addition until you edit one of those fields. Only **Save storyboard** creates the board.

The [crew tests](../test/scene-crew.test.mjs) check the exact ending, shot-by-shot handoffs, incomplete answers, authorization and editing. Use `GAMEBRAIN_TEST_ADAPT_OPENBOT` with a local Ollama model to repeat the model run. The [subscription tests](../test/subscriptions.test.mjs) use controlled clients for role changes and receipts. A successful model response is a suggestion. Check the staging against your own intent before using it.

### Ask the scene crew

On an approved chapter, select a passage and open **Ask the scene crew**. Try “Keep both boats visible until the choice.” For a decision you have already made, open **Set the two outcomes yourself**. Write what the world should remember on each path. For example, the ferry returns and a school boat disappears on A. The school boat docks and the ferry stays lost on B. Leave both spaces empty for the crew to propose a pair.

Check the six assignments, including any signed-in service. The models receive the selected text, your direction, any outcomes you entered for this reading and the earlier contributions. Studio saves the discussion in the private project. The rest of the manuscript, other project notes, files and Library guides stay out of the request.

1. If the project has no permissions, choose whether to approve each planning mission or allow automatic planning. With mission approval, draft the assignment and check it before approving. With automatic planning, asking starts the mission. Pause between assignments or open **Full mission** to inspect the run. A started model request may still finish.
2. The Screenwriter proposes the viewpoint and motive. The Film Director stages the reveal, then the Dialogue Specialist supplies the spoken line and the reminder for people who skip. The Gameplay Designer proposes distinct actions. The Game Writer follows each action into a later consequence. The Narrative Continuity Specialist recommends one ending for film and asks you to check what the player knows.
3. Under **Check the two paths**, read the clue, the spoken line and the reminder after Skip together. Does the character know something that only happens later? Check who gains and who loses on both paths. When you specify the outcomes, Studio uses your words for the stored world state and initially offers your exact words as the two final captions. Uncheck that option to try the Game Writer’s captions instead.
4. Choose **Try the crew’s scene** to watch the recommendation or play either route before filling anything. Add a different line in the form, reopen the preview and switch between **Crew proposal** and **With my lines**. Each switch pauses at the corresponding moment, even if the two cuts run for different lengths. A changed action asks you to choose again. A different film ending follows its own path.
5. **Use this line** places the displayed line in an empty field. **Fill empty fields** brings in all the suggestions that fit. Your existing entries stay in place, including any ending you already typed. Use **Undo fill** or edit the suggestions.
6. Choose **Preview my scene** to try your own form entries, with or without a crew. **Edit this cue** takes you back to the matching line. Close or press Escape to return without changes. Only **Watch and play this scene** saves a private take. Play it again after Skip and check both outcomes before approving it.

Studio flags a few English phrases that can sound like production notes in the finished dialogue or captions. For example, “both outcomes are fixed” tells a writer about an assignment. “If I wind it, who gets left behind?” gives the audience a question to carry into the choice. The suggestion stays in the editor. Keep deliberate asides if they suit the story. This check can miss an incorrect fact or an unconvincing line.

Withdrawing a chapter approval stops further handoffs and use of the old suggestions even if the same text is approved again. It cannot recall material already sent. The [crew checks](../test/scene-crew.test.mjs) cover repeated passages, interrupted handoffs, a stopped backup restored elsewhere and using the suggestions on a phone-sized screen. Set `GAMEBRAIN_TEST_ADAPT_OPENBOT` to a supported installed local Ollama model to rehearse the same synthetic passage with and without author outcomes through the OpenBot transport. The live wording checks are specific to the English ferry example.

Schema 159 adds chapter versions, author decisions and passage links. Take a [stopped Studio backup](#verified-studio-backup-and-restore) before upgrading. To go back, restore that backup and matching files with the earlier build. [Manuscript tests](../test/manuscript.test.mjs) cover upgrade, revision conflicts, privacy and a phone-sized browser. [Recovery test](../test/studio-recovery.test.mjs) checks the exact passage and a separate later draft after relocation.

### Make a private reading copy

After saving a chapter, open **Manuscript → Reading copy**. Enter a title and a language code such as `en`, `es` or `pt-BR`. The author field starts blank. Choose a draft and **Add**, or use **Add all** to take the versions currently shown. Try **Earlier**, **Later** and **Remove** to change the reading order. Your manuscript order and approved adaptation sources stay the same.

Choose **Preview reading copy** and open a chapter to check the text. **Change selection** brings back the order and versions you just saw. Download **EPUB** for a reading app or **HTML** for a self-contained browser copy with contents, larger text, night mode and print styles. Use the browser’s print dialog to save a PDF. A new draft saved elsewhere cannot replace a reviewed version in a download.

This selection lasts through preview. Keep the file if you want to read it later. A copy can include up to 300 chapters and 3 million characters. It includes the title, language, optional byline, selected chapter titles and all their text, including any notes typed into the prose. Anyone holding the file can read it. Nothing is sent to a model or uploaded to Discover. [Format tests](../test/reading-copy.test.mjs) inspect the EPUB archive and check that unrelated text stays out.

## Story lab

Try this in a film or game project, or use **Write a playable scene** in the [private tour](agent-quickstart.md). This is one decision with two outcomes. The rehearsal runs locally. Sound starts off.

1. Watch **The night signal**. Look under the door. In the film the keeper opens it. Count the boats at dawn. Now choose **Play the scene** and **Skip opening**. The same clue is still available. The clock waits on frame 168 until you decide. Signal through the glass and compare the ending. **Next beat** steps forward and pauses.
2. **Save proposal** keeps the example editable as another take. For an original setting, start a **New scene** with text on screen. You can also start from an accepted project-wide fact that applies to both film and play in the Story bible. Keep the interview private. Write what the character wants, what they cannot see, a phrase they would avoid and the moment that could change their mind.
3. Set the frame of the clue and the handoff at 24 fps. Write a different world change and later outcome for each action. Pick which action belongs in the film. Try the change before saving. A rehearsal can use a fixed 3D set or text cards. The picture and sound directions on the form guide the storyboard.
4. **Revise this take** and change just the motive. Keep the old take. Read the changed line alongside the previous version. Trace which replies and consequences might no longer fit. The forecast follows field relationships. It cannot judge your story. The five local route checks confirm the timing and the state that survives Skip.
5. **Ask the scene team** prepares five questions on Canvas. The screenwriter tests motive, the dialogue specialist listens for subtext and continuity checks what the character knows. The director and gameplay designer check the cut and Skip. The unchanged draft shares measurements and one question per specialist. Edited questions can share the whole message. Check selected lines, recipients, models and permissions before sending. No agent can approve a take here.
6. In **Author review**, judge voice, point of view, motive, emotional change, pace, theme and payoff. Explain any intentional exception or revision request. Open questions and mechanical failures block approval. An approved current take can make a private four-shot storyboard and download a single-file rehearsal. The file contains the title, text seen by the audience, both choices, states, timing and endings. It leaves out the interview, private prose, source and review notes. Read both routes before sharing.
7. Change the source decision or retire its fact. Production from that approval stops. The original take and any board already made stay available. Choose a current fact or explicitly make an independent draft and review the new take. Board edits have their own version history.

Schema 120 stores the immutable takes, decisions and exact first board links. [Story lab tests](../test/story-lab.test.mjs) cover route timing, dependency forecasts, private drafts, revision conflicts, offline playback and a cold reopen. [Tour tests](../test/first-session.test.mjs) check that trying the example creates no automatic author decision or assignment.

### Carry a choice into the next scene

To try a finished example, choose **Play four endings** in the first session or in **Story lab**. Wind the clock, find the twenty coats and decide what to do with the register. Choose **Watch my choices** at the end. Watch for the exact consequences you picked. **Watch film** still plays the original route through the post office. You can try this with your own linked scenes and their offline HTML exports. The replay remembers the last completed play in the current tab, including a route that ends at the first scene. It follows your decisions at film speed. It doesn’t record walking, pauses or skips.

In the Studio example, open **Inside the scene** to pause for a writing and camera exercise. **Keep** saves that scene, its two actions and its set as one editable private proposal. Opening the example alone makes no story decision. The copy starts with the authored film choice. The **schoolhouse** and **post office** are also available in the walkable set menu on any scene. In the room editor, add **Ten school coats** or **Post counter with a paper crown** as reusable props.

In **Story lab** → **Author review**, open **What happens next?** on a current approved scene. Read the last line after each action. Choose where that action leads, then compare the opening that appears below it. Only other current approvals in this project appear. End either path here, send both to the same place or give each a different scene. This version supports two decisions and up to four endings.

**If the next scene doesn’t exist yet**, choose **Write what follows A** or **B**. Start with evidence of the earlier cost. In the ferry example, Dad reaches for an empty peg and finds twenty school coats on the wall. What can Mara do now that she couldn’t do yesterday?

- Write on the rehearsal desk or use **Prepare crew brief**. This copies the action, its result, the immediate reaction and the last line. The private character line is off by default. You can include it or name the next viewpoint in your own words. Edit the brief, optionally set new actions and outcomes, then check the recipients before asking. The scene crew works from those words and its own replies. The approval link stays in Studio.
- **Save as a proposal** creates a separate scene. Review it on its own. Once both approvals are current, **Preview this path** joins them for a rehearsal with the other path ending at the original choice. **Started here** returns you to proposals and their latest takes. Writing a scene never assigns an ending for you.
- Changing the earlier approval stops the next crew handoff and the shortcut between the scenes. Keep any unsaved writing with **Save draft file**. A saved scene keeps its original reference and remains editable on its own. To use it with a newer approval, choose it explicitly in **What happens next?**

Schema 165 adds the link between a new scene, an existing review and one action. Before upgrading an existing Studio, stop it and keep a backup of the database and managed assets together. Restore a pre-upgrade backup with the older version if you need to go back. [Rehearsal tests](../test/scene-crew.test.mjs) cover the upgrade from 164, a relocated restore, paused work and a phone-sized browser.

1. **Preview story** creates no revision. **Watch film** follows the chosen film action in each scene. **Play story** waits for you. Skip either opening and check the clue. When the location changes, the previous action and its consequence stay above the new scene. **Next beat** lets you stop at the cut. **Continue** resumes from there.
2. Use **Change the first choice** to compare routes without replaying the opening. If an ending makes the next opening impossible, revise the scene and review the new take. Preview any new links before you save.
3. **Save private browser version** keeps this combination in the project. **Use these paths** recalls a saved combination while the same approvals are current. Changing an approval leaves the saved player intact. To share later, review the browser version and use the usual export or release controls. The downloadable HTML plays offline and includes every selected ending, stage layout and camera mark. Leave out places you need to keep private.

#### Turn a playthrough into an editable film

After **Preview story**, choose one ending under **Make a film of one ending**. The original film is selected at first. You can also finish **Play story** and choose **Use my choices**. Check the actions under the menu. The film follows those decisions at the written pace. Playing or replaying never starts a render.

1. Choose **Render MP4** and keep the tab open. The Studio host needs its local movie renderer and Library. It checks the exact approvals before saving the private film. Choosing the same route again reopens the verified file. **Stop** requests cancellation. Check **Saved route films** in Author review if you interrupted the last step.
2. Select a shot to pause at its first frame. For the two-scene ferry example, the schoolhouse opens at frame 516, exactly 21.5 seconds into the film. **Download MP4** and **Download captions** give you one ending and its timed WebVTT file. **Edit recording** recognizes the planned cuts at 24 fps.
3. Choose **Make editable storyboard**. You get four shots for one scene or eight for two. Version 1 keeps the shot descriptions and version 2 places the footage. The original scenes and boards stay independent. Reopening version 2 keeps any later edits. When a shot runs under 0.1 seconds, use the recording editor to preserve its length.

Schema 166 links each route film to the exact approved takes, Library version and optional storyboard. A later edit or new approval leaves the old film in **Saved route films**. Preview the current takes to make another one. Back up the Studio database and Library together.

#### Render all the endings as a playable movie

Connect an approved next scene to at least one action in **What happens next?**. Preview the story. Under **Let the audience choose**, check the number of endings and choose **Render playable movie**. The Studio host needs local movie rendering and browser builds. Keep the page open. **Stop** requests cancellation. After a disconnect, check **Saved browser versions** before retrying.

The viewer can pick either action on camera. The response flows through its payoff straight into the next opening. **Skip to choice** brings back the previous consequence, the new reminder and the clue. Wait five seconds at each decision to follow the original film choices. Choose **Give me unlimited time to choose** to remove the timer. An action with no following scene plays to its own ending.

- **Render playable movie** keeps a private revision with video clips, their on-screen text, skip reminders and choices. The editable geometry stays in Studio. The pictures can still identify a place. Review every path before sharing. Use **Download offline movie** when the source files fit within 96 MiB. Larger movies use the ZIP. The browser build limit is 512 MiB.
- **Save private browser version** keeps a different revision with the walkable 3D sets. **Render MP4** keeps one route in the Library.

The movie uses the approvals that were current at the preview, including both destinations. A change during rendering stops the save. Earlier finished versions remain playable. The clips share the same frame count and cut points as the corresponding sections of the single-route movie. Waiting at a decision adds real viewing time.

#### Take both decisions into Three.js

After **Preview story**, open **Edit the whole story in a game engine** and download the Three.js project. Choose at least one following scene first. The ZIP includes each connected ending, the staged layouts, an offline **Play.html** comparison, timed **Film.vtt** captions and a **project** folder. Treat it as private. A floor plan can identify a location.

1. In **project/story.json**, follow one of the two destinations in **next**. The first scene is slot 0. A destination is the slot of a later scene or null for an immediate ending. Two actions can go to the same slot.
2. Change a consequence in that scene. Run `npm test` from **project** with Node.js 24. It exercises the film path, normal play and Skip without installing packages. Follow the included **README.md** to run the locked Vite project.
3. Compare your new ending with **Play.html**. Use **gamebrain:outcome** for an immediate reaction. Filter for play mode to ignore watching a film. Use **gamebrain:complete** to save a completed playthrough. Changing the first choice clears the unfinished route. Changes made outside Studio stay in the downloaded copy.

#### Open the complete story in Godot

Use **Edit the whole story in a game engine → Download Godot project** when every selected scene has an approved set with a floor, wall or furnishing. Extract the ZIP and import **project.godot** in Godot 4.8. Press F5 to start. In **Play story**, try **Skip opening** in the second room. The previous ending stays beside the new clue. Choose **Change first choice** to go back, or finish and **Watch my choices** to replay that path. **Watch film** always follows the author’s cut.

Each room is editable in its own **room0.tscn**, **room1.tscn** or **room2.tscn**. **routes.json** connects them. The Story root sends **outcome** as soon as a choice takes effect and **completed** once when a player finishes. Save progress on **completed**. The [Godot guide](../src/story-lab/engine/linked/README.md) covers one edit and a test for every ending. Review the locations and writing before sharing the ZIP.

#### Open the complete story in Unity

Under **Edit the whole story in a game engine**, download the Unity project after staging and approving each connected set. Try **Play.html** first. Open **project** in the Unity version in the ZIP, let the packages import, then choose **GameBrain → Open Playable Scene**. In **Story.unity**, select one numbered room at a time to inspect its geometry and lighting. **SceneData/routes.json** connects the rooms. A destination of **-1** ends the story.

In Play Mode press **P**, decide, and try **K** in the next room. Check the earlier cost beside the reminder. Press **C** to change the first decision or finish and press **W** to watch your choices. Use **StoryPlayer.Completed** to record a complete play. Follow the [Unity guide](../src/story-lab/engine/unity/README.md) to run the included Edit Mode tests and compare collisions and framing against the browser copy. The desktop build requires a matching editor and player module.

#### Open the complete story in Unreal

For a fully staged story, choose **Edit the whole story in a game engine → Download Unreal project**. Open **Play.html** for the approved comparison. Follow the [Unreal import guide](../src/story-lab/engine/unreal/README.md) to build the C++ editor target, assemble **PlayableScene** and run both **GameBrain.Story** checks. In the Outliner inspect one room at a time. Each has a visible set and a collision group.

Take a route, then use **K** during the second opening. Check the new clue against the first consequence, walk through the new room and press **C** at the choice to go back. Play to the end and press **W** to watch those decisions as a film. In the Level Blueprint use **Decided** for each immediate reaction and **Completed** for a save. Confirm the actors, light, collisions and packaged game in the matching editor before release.

#### Give a reader one story three ways

After approving a scene adapted from a chapter, choose **Preview for a reader**. To add more endings, use **Change paths**, choose the next scenes and preview again. Open **Include the book passage**. Check the exact excerpt and both endings. A staged scene also reveals its layout. Choose **Save private browser version** to leave the passage out.

To include it, check the box and choose **Save Read, watch and play**. This makes a separate private revision. Try the page first. Read the excerpt, watch the original ending and play a different one. Choose **Read passage** during the decision, then **Return to scene**. Moving pictures pause while you read. **Continue** resumes playback. **Larger type** adjusts the passage for this visit.

Download the HTML file from the saved player for an offline reading. It contains the words you confirmed, the approved scenes, their choices and any included sets. No other chapter material, drafts or direction notes are included. Changing the source or an approval means reviewing the new selection. Earlier revisions and any copies a reader kept still contain the original selection. Publishing or inviting someone is separate.

#### Invite a first reader

Open the saved **Read, watch and play** edition. Select **First reader** and check the entire story before choosing **Create single-use link**. Give the link privately to one reader. On a local host, use a separate browser profile on that computer. A remote guest needs a device that can reach your private HTTPS Studio address.

The first person to open the story gets up to 15 minutes from link creation. They can read the selection, watch, skip or play any ending without a Studio account. They may keep a copy. End the reading or sign out to close access. A new take, a changed approval or withdrawal of the passage stops new access to that edition through this invitation. None of these actions can recall words already seen or saved.

The reader can leave without sharing, or pick a moment, a reaction and their own words. The project’s private responses keep the note with the exact edition. Replay it before opening the original scene. Try the same choice after skipping the opening. What did the reader need when control passed to them? The note itself never starts an agent or changes the story.

Schema 167 stores submitted responses. Back up the database and managed browser builds together. Active invitations stay on the running host. The [first reader checks](../test/first-reader.test.mjs) cover two simultaneous guests, expiration, changed approvals, the phone experience and reopening a relocated backup.

##### Ask the crew what to test

Open a specific response. Choose **Prepare crew questions** to review the suggested test on Canvas. The Screenwriter, Narrative Continuity Specialist, Film Director and Gameplay Designer each get one question. The default draft uses the moment and reaction selected by the reader, plus opening scene timing. It makes no assumption about which path they took. For example, if a reader lost the thread while taking control, have the designer try Skip while the director checks where the last shot draws the eye.

**Use my test direction** previews a second version with selected, approved scene lines. Review them before opting in. Neither version copies the guest’s written answer, book excerpt or private direction. With either unchanged draft and its suggested crew, each specialist picks from tests for that moment. Studio supplies the saved frames and any quoted line. If you edit the question, review the full text and recipients before sending it as a normal Canvas question. With planning disabled you can save a private direction note instead.

Use **Reader notes** beside the Canvas post to return to that exact response and discussion. The questions remain proposals. Changed approvals close new requests from the old response and leave its earlier discussion available for reference.

##### Rehearse the reader’s moment

Open a response and choose **Rehearse this moment**. For a specialist’s suggested check, open their **Reader notes** and choose **Try this check**. Both open a silent rehearsal of the edition’s first scene. The studio selects a starting frame from the reported moment and the specialist’s assignment. The reader’s path remains unknown. Selecting a stop or playing between stops changes nothing in the project.

- **Reading the passage** lets you compare the approved excerpt and opening picture. Ask what the last sentence led you to expect.
- **Watching the scene** lets you step across the reveal and see which action the film chose. Where did you look first?
- **Taking control** shows **Watched** and **After Skip** at the same frame. Can you still tell what is at stake?
- **Seeing my choice play out** lets you alternate between A and B at the reaction, its last beat and the later payoff. Try **Picture only** to test whether the images carry the difference. Text scenes and devices without a 3D preview keep the written cues.

Choose **← Notes** to return to the discussion. **Replay this edition** opens the complete saved version, including any later scenes.

##### Try a different line

In rehearsal, open **Try a different line**. You can try the opening for a passage, dialogue or a clue for a film, a reminder or clue at the decision, or a reaction or later caption for either outcome. In **Taking control**, try shortening the reminder. Switch between **Approved** and **My line** on the same frame. Can a player still tell what each action costs?

Only one line changes. **Reset** returns to the saved words and lets you choose another line. Closing the rehearsal keeps unfinished words on this page. Leaving or refreshing the page discards them. No model sees the edit.

**Save my line as a proposal** adds a new take with the same passage, camera, timing, actions and world changes. This ends invitations for the old edition. Prior responses and saved versions remain. The comparison links back to the response. If you started writing from a specialist’s check, the link returns to that discussion and names the specialist. The new take still needs author review before another reading. If a save loses its confirmation, retry with the same wording.

Schema 168 adds a private link between a response and the proposed take. The [revision checks](../test/reading-change.test.mjs) cover a relocated backup, a missed confirmation and a changed approval.

#### Edit one ending in Blender

After previewing the connected scenes, finish a playthrough and choose **Use my choices** or pick the actions under **Make a film of one ending**. With Blender configured on the Studio host, choose **Download Blender film**. Each scene you visit needs an approved 3D set. An unvisited scene can still use cards. You can also download the edit from a saved route film while its approvals are current.

Unzip and open **Film.blend**. In **Film**, press **Home** over the timeline to see the whole edit. Play across the cut. Does the second scene show what the first decision changed? Channel 1 holds the sets and channel 2 holds the editable captions. Mute channel 2 to judge the picture alone. Frame 1 here is Studio frame 0.

Open a numbered set in the scene selector and use **Animation** to adjust its camera, timing or lighting. Each set starts on its own frame 1. Return to **Film** and press **F12** to check the finished frame. Changes stay in this copy. The project is silent and includes the original **Film.vtt** plus the font license. Recheck the captions if you change the timing. The other endings and your private writing stay in Studio.

#### Test the cut with the crew

After **Preview story**, pick a destination under **Does the next scene fit?** **Play cut** runs just the last line and the next opening, silently. Move the slider one frame right from the last line to see the next scene at F0. **After Skip** shows its real clue and reminder. Compare both reminders and ask what the player still knows about the choice.

- **Ask the crew** opens a private Canvas draft for continuity, writing, film direction and gameplay. The default shares timings and route labels. To send the audience lines for that action, review **Use my test direction** and tick **Use this text for the draft**. Unchanged drafts give each specialist the shared facts and one question. Edits, additional recipients and handoffs can share the full message. Check the recipients and model assignments before sending. Your permission mode controls when the team starts.
- Follow **Transition notes** from Canvas. The crew can select a comparison to try. The screenwriter can propose an opening when you include the lines. Try it in context, undo the suggestion or switch between **Approved** and **My line**. Studio checks the length and common number words and digits in the writer’s line. Check the meaning, names and quantities yourself. Your edits stay in this tab until saved.
- **Keep my line** creates a proposal for the second scene, retaining its earlier location and source. Review the new take before linking it again. **Record a private observation** also works without a model. A note stays on that action and those two approvals. A later decision leaves it available as history.

### Open this scene in Godot

Stage a take in the Tide Room or on a saved layout with at least one floor, wall or furnishing. Review the film and both choices. Once you approve the latest take, under **Author review** choose **Open this scene in Godot → Download Godot project**. Changing an approval or saving a newer take before the download starts stops the earlier export.

Unzip in a new folder. In [Godot 4.8](https://godotengine.org/download/archive/4.8-stable/) import `project.godot` and press F5. Choose **Watch film**. Then choose **Play scene** and skip the opening. The clock waits while you walk. Approach a mark and press Enter within 0.65 m or select an action. Try both routes. In the original *A Borrowed Hour*, watch the two miniatures on the clock as well as the ships outside.

The set, separate collision model, two camera paths, selected film cut, clues and on-screen consequences are editable copies. Timing uses 24 fps and the saved horizontal lens angles. The Godot version is silent and renders its own lighting and sea. It excludes source photos, scans, addresses, manuscript context, interviews, team notes and author review. Any private words copied into on-screen text are included. The geometry and camera positions alone may identify a real location. Review before sharing.

The zip includes `smoke.gd` for a local check after import, GameBrain workspace settings, and desktop, Android and single-threaded Web presets. The matching Godot templates and platform SDKs are separate. A preset does not prove a build on a device. The [native tests](../test/scene-engine.test.mjs) import the downloaded project, compare its film frame by frame and reopen a desktop resource pack in a separate folder. Set `GAMEBRAIN_TEST_GODOT` to run them.

For a separate test with matching release templates, set `GAMEBRAIN_TEST_PLAYER_DESKTOP` to the editor executable and run `node --test test/scene-engine.test.mjs` on Windows or Linux. Set `GAMEBRAIN_TEST_GODOT_WEB` to the editor for a Web build. With `GAMEBRAIN_TEST_CHROMIUM` set too, the test opens the exported game in the Studio player, skips to the decision and checks the caption and consequence of each action. The browser canvas describes the current beat and available choices.

### Open this scene in Three.js

In **Author review** on an approved take with a set, choose **Open this scene in Three.js → Download Three.js project**. Extract it in a new folder. Double-click `Play.html` to try the original offline. Watch the film, play the first choice, then skip the opening and try the other. The player uses the same 3D set, camera marks, collision and optional sound as Studio. A floor plan is available without WebGL.

To change an ending, open **project** in your editor. With Node.js 24, run `npm test` from that folder to check the five routes without installing anything. Run `npm ci --ignore-scripts` and `npm run dev`. Change `rightLater` in `scene.json`. Replay the second choice and compare it with `Play.html`. Run `npm run build` and `npm run preview`, or use the folder with its installed dependencies for a Studio Vite build.

Use `game.mjs` to carry the decision forward. The `gamebrain:outcome` event includes the mode, route, Skip status, chosen action, new state and later line. Filter for `mode === 'play'` before updating a game save. Replaying makes a fresh decision. The [included guide](../src/story-lab/engine/three/README.md) shows an example.

Source edits stay in your copy. The offline reference and film captions keep the approved timing and ending. The project includes both paths and the layout, which can reveal a place even without its address. Check them before sharing. The private author fields, approval notes, photo models and project identifiers stay out.

Set `GAMEBRAIN_TEST_VITE=1` and `GAMEBRAIN_TEST_CHROMIUM` to the browser executable to [exercise the exported project through the Studio build worker](../test/scene-three.test.mjs) with `node --test test/scene-three.test.mjs`. This optional test installs the locked packages inside a disposable folder.

### Open this scene in Unity

Choose **Author review → Open this scene in Unity → Download Unity project** on an approved take with geometry. Unzip in a new folder. Start with `Play.html` to watch, try Skip and make both choices in the browser. The Unity version is silent.

Open **project** in [Unity 6000.7.1f1](https://unity.com/releases/editor/whats-new/6000.7.1f1). Let the editor download [glTFast](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.21/manual/index.html) and resolve the other packages. Use the Built-in Render Pipeline and classic Input Manager. Choose **GameBrain → Open Playable Scene** and press Play. The command saves a new scene once and reopens the editable copy on subsequent visits. Follow the [control and editing guide](../src/story-lab/engine/unity/README.md).

Run the **EditMode** suite. In the Game view, press **P** then **K**, walk through a doorway and try **1** and **2** on separate runs. Compare the camera, clue, button meanings and outcomes against the browser reference. If there are boats, confirm the correct boat disappears. In **Assets/GameBrain/SceneData/story.json**, change `rightLater` and test it again. To continue into another scene, handle `StoryPlayer.Decided` and check the mode before updating player state.

Studio can plan a Windows or Linux x64 desktop build with a matching Unity host and build module. Select the extracted **project** folder. A fixed build method assembles the scene if needed. It never reads a method name from the project marker. Check the resulting player before sharing. The download includes both routes and a layout that could identify a real place.

[Export and clock tests](../test/scene-unity.test.mjs) check the archived data and desktop plan. PowerShell 7 can compile and exercise the C# clock independently with `GAMEBRAIN_TEST_PWSH`. Set `GAMEBRAIN_TEST_SCENE_UNITY` to the exact activated editor for an actual Edit Mode run. The clock and plan tests alone do not certify an editor import, native rendering or a desktop package.

### Open this scene in Unreal

Choose **Author review → Open this scene in Unreal → Download Unreal project** on an approved take with a set. Extract into a new folder. Open `Play.html` for the film and both playable endings with sound. The [Unreal 5.9](https://dev.epicgames.com/documentation/unreal-engine/unreal-engine-5-9-release-notes) project is silent.

Build **GameBrainStoryEditor**. In Unreal run **Content/Python/AssembleStory.py**. The [importer](../src/story-lab/engine/unreal/StoryImport.py) keeps the baked meshes at local origins, checks the imported axes and dimensions, then places the visible pieces and collision separately. The script saves and reopens **PlayableScene**. It reuses a saved map on later visits. Keep the set and collision actors together when editing.

In Play mode try **P**, **K**, then **1** or **2**. Bind **Decided** in the Level Blueprint. Save the changed world value when **Interactive** is true. Check the eye line, the wall beside the doorway and both paths against the browser copy. Read the [editing and packaging steps](../src/story-lab/engine/unreal/README.md). Use **project** for the desktop worker. Its fixed story recipe needs the stable editor, a successful map receipt and the assembled map.

[Export tests](../test/scene-unreal.test.mjs) cover approval, privacy, desktop planning and missing or incorrect receipts. Set `GAMEBRAIN_TEST_PYTHON` for the GLB preparation checks and `GAMEBRAIN_TEST_SCENE_CXX` for the frame comparison with a C++20 compiler. Use a developer shell with MSVC. Set `GAMEBRAIN_TEST_SCENE_UNREAL` to the installed editor on a matching build host to compile the module, assemble the map and run the editor suite. Geometry and clock checks alone cannot establish real editor import, input, visuals or packaged playback.

### Edit this film in Blender

Use **Author review → Edit this film in Blender → Download Blender film** on the approved, staged take. Set `GAMEBRAIN_BLENDER` to the native executable when starting the Studio host. This is a local download. You can keep using the rehearsal or Godot path without Blender.

Unzip the download and open `Film.blend`. Press Space to watch the selected ending. In the timeline, the four markers mark the opening, clue, reaction and payoff. Studio counts from zero. Blender starts at 1, so the reaction at frame 228 in *A Borrowed Hour* starts on Blender frame 229. Select the active camera to edit movement and lens keys. F12 renders a still with the scene lighting.

The set and textures travel inside the file. The Tide Room has its own water and daylight. When boat action is on, a full-size boat and its clock miniature share editable mesh data. The film is silent. Find the selected captions in `Film.vtt` or in the Blender Text Editor. The alternate ending, manuscript, private direction, source photos, scans and reviews stay in Studio. Check the layout and captions for identifying details before sharing. Edits remain in that copy.

Set `GAMEBRAIN_TEST_BLENDER` and run `node --test test/scene-blender.test.mjs` to [reopen both film types in an empty folder](../test/scene-blender.test.mjs) and compare all camera frames, lenses, active ship transforms, visibility and captions.

### Compare a line with the scene team

Return from Canvas or a mission through **Scene notes**. Each question, its completed replies and any confirmed model credits stay with the take under discussion. A personal direction note also works. Use **Earlier** and **Newer** to read a different discussion on that take. Older takes keep their history.

On the latest take choose **Try a change**, or **Revise this take** to work alone. Choose **Jump to a moment** and try **After Skip**. Type a recovery line in **Draft wording**, or highlight a few words from a note and choose **Try selected words**. That changes the corresponding field in the unsaved form. Undo the selection or edit the line yourself. Switch between the saved take and **My draft**. Each version pauses at its own frame for the same moment. Compare the later consequence of either choice, even the one the film skips.

**Save another take** keeps a private proposal. Replies and previous approvals stay on the original. Nothing in this comparison sends a new question or changes the manuscript.

### Rehearse your idea

In the idea room, choose **Rehearse your idea**. It opens in another tab, so you can keep talking to the team. You can also start in **Story lab**. No model, format decision, mission or approved chapter is required.

1. Use **Try an example** to watch a lift open on a missing floor. **Back to writing** leaves your draft alone. **Use these lines** copies the example after checking for unsaved work.
2. Write what we see first and the detail that makes us hesitate. Give the viewer two actions and a different consequence for each. The six lines are audience material. Under **Read alongside your scene** you can consult your original pitch, the current version’s private direction, completed replies and the Main Studio Agent’s alternatives. Highlight only what you want to copy. Opening the desk calls no model.
3. Pick **Film follows A** or **Film follows B**. Watch the cut, then play the other ending. Try Skip. Does the player still get the clue? Switch from text to **Walk the Tide Room** to try a camera handoff. This uses an undecorated rehearsal of the room without the two-boat effect.
4. Change the title, decision line, reactions or private character notes if you wish. By default the opening supplies a working title, the audience sees “What do you do?” and the action appears before its result. Reading time is estimated at 24 fps. The creator can change every cue and duration on the saved take.
5. In **What survives the choice?**, try a line for someone who missed the opening. Write what changes in the world after A and B. These lines are visible to players. By default, they get the opening with the clue, then the action they chose. **Start after Skip** goes straight to the decision. Try each path. Does the later scene show the change you just saw?
6. **Save as a proposal** adds an independent private take. It leaves the original conversation, story facts, chapters, project format, missions and public work alone. To link an exact approved passage instead, use [Manuscript](#manuscript) first.

The [desk tests](../test/first-moment.test.mjs) follow editing and preview through a failed save, a second version’s private sources, Skip and a successful retry. The [crew tests](../test/creative-guide.test.mjs) check the six actual stored replies and both recommendations with controlled provider responses.

### Ask the scene crew before writing a chapter

From **Rehearse your idea**, open **Ask the scene crew**. You can try a decision before picking a format or writing a chapter. For an adaptation tied to an approved passage, use **Manuscript**.

1. Write a brief of up to 1,100 characters. Or open **Read alongside your scene**, highlight a few words and choose **Copy to → Scene crew brief → Use selection**. Copying sends nothing. The invitation uses the exact brief you submit. Later changes to a reference leave this copy alone.
2. In **Set actions and outcomes**, give the team both actions, both outcomes or all four. Leave a pair blank for suggestions. Each action can use 60 characters and each outcome can use 100. Check the assignments and models. In approval mode, inspect the brief again before approving the six assignments. Automatic planning starts with your request. Each specialist receives the submitted text, optional direction, actions and outcomes, and the earlier contributions. Other notes, drafts and files stay out.
3. Follow the Screenwriter, Film Director, Dialogue Specialist, Gameplay Designer, Game Writer and Narrative Continuity Specialist in order. **Outcome check** shows your two outcomes or the Screenwriter’s suggestions. Each action ends with its exact outcome. Try it after Skip, then switch to **Full scene**. With **Use exact outcomes for both final captions** on, you get the crew’s dialogue and reactions followed by the exact world changes. This starts on when you supply both outcomes. Turn it off to try the Game Writer’s alternate captions. Does each ending still follow from its action? Specialists can contradict one another. The check proves the path through the player. You judge the writing.
4. Open **My version** to change an opening, action or consequence. This copy starts from **Outcome check**. **Watch my version** follows the crew’s film path. **Try after Skip** puts your outcomes on screen in A, B order and lets you test either action. Switch back to compare with the suggestions. The crew never receives these edits.
5. **Save draft copy** downloads your comparison as `gamebrain-my-version.json`, with the selected stage and both paths. You can save unfinished words. Open the file on the offline desk or in Studio. After switching discussions or changing permissions, **Earlier copy** lets you inspect and save your local words even if you can no longer use the crew’s suggestion. Unsaved comparisons disappear when you leave the page. **Reset** affects only this discussion’s comparison copy.
6. Fill empty fields from the version you choose. Your lines, stage and film ending stay put. **Undo fill** removes the latest fill before you edit those fields. Try both paths with your changes and save only if you want an independent proposal.

If you provide both actions, **Outcome check** always uses your buttons. **Full scene** starts with yours too. If the Gameplay Designer suggests different wording, **Try the designer’s buttons instead of mine** lets you test it. The original instructions and replies stay together in the discussion. Check that each button still means the same thing and leads to the right outcome before filling.

Studio keeps the discussion in the project. Reopen it from the mission or the recent briefs. A discussion does not approve a chapter, save a take or publish anything. The [scene crew checks](../test/scene-crew.test.mjs) cover those boundaries, permission changes, phone controls, previous replies and a stopped restore. The offline desk remains independent of models.

### Rehearse away from the host

**Get blank offline desk** makes one HTML file from the installed player and empty editor. It includes the example and the designed Tide Room. No project data, private references, accounts or external resources go with it. Open the HTML in a browser that runs local scripts. Use text cards if the 3D context is unavailable.

**Save draft file** writes `gamebrain-scene.json`. The file can hold an unfinished scene. It includes the visible cues, staging choice, film path and any private character fields in plain text. It carries no project identifiers, manuscript links or approval. Keep it private. Check that your download succeeded before closing the page.

**Open draft** reads version 1 or 2 GameBrain files up to 32 KB. The new desk still writes version 1 for scenes without custom Skip or world changes. If you use those fields, it writes version 2. Get a fresh offline desk to open those files on another device. Inspect the lines, watch and play. In Studio, **Save as a proposal** creates a new take in the current project. A file opened on its own cannot save to Studio. Downloads of approved scenes use the separate audience player.

The [file tests](../test/desk-file.test.mjs) cover a disconnected browser, transfer of an incomplete draft, cancellation, malformed files, the return to Studio and a separate decision to save.

### Walk into a scene

1. In **Explore an idea** or **Story lab**, open **Walk into a scene**. Watch the 21.5-second film *A Borrowed Hour*. Play it again, skip the opening and try to bring Mara’s father home. What changes for the other boat? Nothing is saved until you choose **Save an editable copy**.
2. At the choice, walk with WASD or the pad. Turn with Q and E or drag the view. Choose an action wherever you are, or press Enter near its mark. Use the return control to reset your position. A plan view is available if 3D fails. The film renderer needs WebGL 2.
3. Open any saved take, including a chapter adaptation. **Direct on a walkable set** lets you use the Tide Room or a project layout with at least three camera marks. The camera starts at mark 1. Choose a later mark to hand control to the player and a different destination for each action. Keep all three at least 1.5 metres apart. Give the camera a clear path and make sure a standing player can walk the route.
4. **Stage a new take** keeps the writing and its sources. Compare the staging with the prior take. Check the clue from the new angle and rehearse both outcomes before approving. Text edits preserve the saved set. **Change the camera or set** lets you pick another layout revision or make a take without the set. Each version needs its own review.

On **The Tide Room**, **Action on the clock** has an optional **Two boats** effect. The clue brings two models onto the dial. Time stops during the choice. A brings back the red twin-stack ferry, B the school boat. Look for the same boat beyond the window. The visual effect follows [the take’s frames](../test/tide-action.test.mjs) through Skip, pause, replay and film. Turn it off for a different story. New scenes start without the effect and other sets never inherit it.

Schema 161 pins the room shapes, finishes, marks, action and light to the take. Rebuilding a room later leaves existing rehearsals alone. The portable file includes that geometry and both routes. Even an unnamed layout can identify a private place. Review before sharing. Tracing images, photo models, survey notes and local layout IDs stay out of the file. This is a staged interpretation of a place. The [walkthrough tests](../test/story-location.test.mjs) check privacy, navigation and approval history. The [film tests](../test/story-film.test.mjs) follow the selected route into the recording editor and storyboard.

### Make a playable movie

In **Story lab**, approve a take and choose **Make playable movie** under **Author review**. Use the same local browser and FFmpeg setup as [Render the film](#render-the-film), with Studio’s browser build storage available. There is no extra model call. The host renders an opening and two endings with sound and words drawn on the picture. Each ending uses the camera and audio clock starting at the handoff frame.

- For *A Borrowed Hour*, the opening covers frames 0–227. Both outcomes begin at frame 228. Watch one, **Start over** and choose the other. Try waiting five seconds at the decision. The film continues with the author’s chosen path. **Give me unlimited time to choose** turns off that timer.
- Use **Stop rendering** to disconnect. If the host had already saved the movie, reopen the take to find it. A changed source or approval stops unfinished work. Repeating the same approved request opens the existing revision. A new approval can produce a new revision.
- **Skip to choice** brings up the recovery line and the same clue under the video. Try it with sound off. Can you still tell what each choice might cost? **Review outcomes** distinguishes an active choice from waiting.
- From a private screening, choose **Download offline movie** to keep a single HTML file with the saved player, both endings and any caption tracks. Open the file in a browser with JavaScript enabled. This option is available for playable movies up to 96 MiB before packaging. The file uses extra memory to open.
- **Download playable film ZIP** keeps the clips separate and also works with larger movies. Extract the folder and open `index.html` with its script and media alongside it. Anyone with either download can see both endings and everything visible in the filmed set. Neither download publishes a release.
- The clips come directly from the approved take. To change them, revise and approve another take. The [editable film draft](#playable-films), storyboard and standalone Library film keep their own histories. Testing, acceptance and publishing remain separate.

[Story film tests](../test/story-film.test.mjs) check the frame ranges, private access, source changes, cancellation and timed playback.

### Render the film

For the [tour](agent-quickstart.md), use `npm run tour -- --media` with FFmpeg, ffprobe, H.264, AAC and a system installation of Chrome, Chromium or Edge. The tour looks in standard application directories. On Omarchy and other hosts where Chromium lives elsewhere, pass `--render-browser="/absolute/path/to/chromium"` alongside `--media`. This selects a local program for movie rendering. `--open` still opens your usual browser. A missing custom program leaves movie rendering off and the tour usable. For a regular Studio set `GAMEBRAIN_LOCAL_FFMPEG=1` and, if necessary, set `GAMEBRAIN_BROWSER_EXECUTABLE` to an absolute Chromium executable. Keep the optional Playwright dependency installed and the browser sandbox available. The signal room needs WebGL 2. Text cards can render without a 3D context.

- In **Author review**, use **Render film to Library**. Keep the page open. One render runs at a time on the host. A private browser loads only the installed renderer modules and filmed text. The encode uses the selected ending at 1280 × 720 and 24 fps with a 48 kHz score. The dialogue appears on screen. No outside service or voice actor is involved.
- The host checks the take, source, session and author approval during work and again before saving. It checks the encoded streams, size, frame count and duration. It closes the renderer, pins one Library file and records the approval and film plan. A repeat submission returns that film. A failed render can be retried from the saved take. The host removes temporary media on exit from the job. An interrupted encode starts again from the first frame.
- Play it. Use the four shot buttons to inspect each join. While paused, the line also appears below the controls. Download an MP4 and the optional WebVTT transcript. The video already includes visible captions. Avoid displaying the same words twice.
- **Edit recording** opens the exact pinned film. **Place four shots on storyboard** keeps the original directions and adds four trims on a new version. Cuts shorter than three frames stay in the movie and can use the recording editor. Existing board edits remain in place. An earlier saved film remains in the Library if approval changes. The author must approve the current take before new production. Release decisions remain separate.

Schema 121 adds the take-to-film links. [Film tests](../test/story-film.test.mjs) exercise a real local print on configured hosts, refusal after a source change, caption boundaries, score duration, recovery, private downloads, editor handoff and shot identity.

## Test two characters

Open **Test two characters** in the first session, Live characters, Content Studio or Story lab. Start on the platform with Ada and Kit. The diamond marks where you stand.

1. Ask the operator to light the lamp. Press **Interrupt** before the line ends. It should stay red. Let the operator finish this time, then ask the conductor to ring. Use **Reset** to start over.
2. Switch sound on. Greet an actor. Move out of range or leave the platform while someone speaks. Try **Lose audio** during an action. The fallback replaces the line once and cancels its action. Without a recording you get a caption and a cue tone. Playback start measures the browser's first playing event, separate from speaker latency.
3. In **Test who remembers you**, introduce yourself to just one actor. Ask both for your call sign. At equal distance, **Closest actor** asks you to choose. A call sign stays in this tab and is lost on reset.
4. Save the example or choose two project characters and a hearing distance. Optionally pin separate WAV or MP3 recordings for the greetings and fallback lines in the Library, up to 12 MiB each. Listen to confirm that each recording matches its caption. A changed card, missing pin or newer take holds new readings, clip requests and downloads. Prior lines stay available.
5. The nine scripted checks cover the rules of the stage. The optional local reading uses the host's configured local text model with `GAMEBRAIN_LIVE_NPCS=1`. Review the seven prompts and confirm each run. Each actor receives only their own card, conversation, prompt and set condition. Read the result for meaning, especially if a reply contains the right words inside a denial. A second run compares the replies and elapsed times. The model cannot operate the set. The private reading does not enable public dialogue.
6. **Ask the character team** prepares a Canvas question for the writer, behavior engineer, performance director and voice specialist. It gives them the set rules and test counts. A reading can also include fallback counts and the slowest reply time. Your lines, facts, prompts, answers and recordings stay out of this draft.
7. **Take the scene offline** lists the names and four lines you are about to include. Confirm only if they are suitable for anyone who will receive the playable HTML. It includes cue tones and the hearing distance. It omits recordings and readings. Downloading never publishes the scene.

Schema 122 adds versioned pairs and their private readings. [Character tests](../test/character-audition.test.mjs) cover cold reopen, selective playback, interrupted lines, a simulated LM Studio connection and a network-disabled export. To test a real local model, select an already loaded loopback LM Studio instance with `GAMEBRAIN_TEST_AUDITION_MODEL` and run `node --test --test-name-pattern "optional private" test/character-audition.test.mjs`. This optional check uses the original sample and expects seven real responses. It uses the default loopback address or `GAMEBRAIN_LM_STUDIO_ORIGIN`. Keep protected instances protected. Use the configured Studio for instances that require a token.

## Review shots in a recording

Start with a pinned MP4 or WebM. Save an edit in **Content Studio → Edit recordings** and choose **Review shots** on that saved version. For a quick exercise, render [The night signal](#render-the-film) and open it with **Edit recording**. The Studio host needs local FFmpeg and ffprobe to read the source.

1. Choose a source range up to one minute long. The editor uses the primary track's frame numbers at the selected frame rate. Start is included, end is excluded. Picture analysis looks at the uncut primary picture. You might see shots the current edit has removed.
2. Use **Studio plan** on an eligible 24 fps Story lab film or launch clip to read its exact authored boundaries. On a separate pass try **Picture analysis**. It samples a 64 × 36 grid on every frame, looks for abrupt changes and dips through dark, and discounts one-frame flashes. This can miss fast cuts or mistake a change of light for a cut. It keeps up to 47 likely joins in one window. Confidence refers to the boundary, not the camera or the story.
3. Select a shot. Check the subject's eyes, screen direction, contrast and the dip or jump in brightness. The time label is minutes, seconds, frames. The colors represent frequently sampled regions. Movement describes shifts in image detail. The same shift can come from the camera, subject or scenery. **Show full recording controls** lets you scrub the original. Hide them to see the dialogue clearly. Add your own camera direction, transition and note. Prior directions remain available on that shot.
4. For a correction choose **Check another range or correct the cuts → My boundaries**. Enter the first frame of each new shot after the opening. Blank means one continuous shot. Each pass keeps its own notes and links.
5. Choose an incoming shot. Compare the last frame before the join and the first frame after it. Remove a few frames from the outgoing or incoming side on a separate copy. The browser seeks quickly, and timing can be uneven. Use **Check exact frames on host** for a fresh pass at the four source frames on the render clock. It reads the primary picture at inspection size. A change to either trim control clears that check. Review the affected words and sound, including the microphone and music. The tool protects one neighboring frame on each side and refuses to cross earlier cuts or alternate pictures. Timed words can be incomplete. Listen to both cuts.
6. Render A and B from their saved edits. **Replay A at join** and **Replay B at join** start on the same source frame up to one second before the change. A three-second loop can help. Browser stills and seeking are previews. The prints use the edit frame clock. Keep a review on the two rendered versions with a reason. No choice replaces the original.
7. **Ask editing, continuity, color and sound** places a timing and brightness summary in a private Canvas draft. It identifies up to seven shots for a check. The JSON table includes timing, estimated colors, motion and boundary information. The draft and table omit footage, source names, notes and dialogue.

Schema 123 adds saved shot passes, direction history and links to separate recording edits. [Shot review tests](../test/shot-review.test.mjs) cover flash suppression, motion estimates, manual corrections, privacy, interrupted inputs, copy isolation, recovery, local picture analysis and comparison of the actual renders.

## Make a launch clip

**Content Studio → Launch clips** and **Marketing → Launch clips** open the same private tool. The tour's **Make a launch clip** uses the same project as **Write a playable scene**. Its example features an original drawing, a fictional studio and the two endings of *The night signal*. An approved Story lab take also has its own start link. That link binds the board to the exact take and review and uses the scene title. Your interview and private story text stay out.

1. Write a question, one number with a checkable meaning and one invitation. The number animates in the middle shot. Its label appears once the count settles. Adjust the length of each shot. The count uses local frame numbers within shot 2. Every second has 24 frames.
2. Inspect the three numbered pictures in widescreen (1280 × 720), square (1080 × 1080) and vertical (720 × 1280). Scrub or step by one frame. The artwork moves from an arch to a circle to a rounded poster. Watch at normal speed. Check your longest word and the small text on a phone.
3. Choose a dark background, contrasting accent, typeface and backdrop. Pin your own still PNG or JPEG before starting. The logo and product slots take up to 4 MiB, 16 megapixels and 8192 pixels per side each. A single-color SVG path can fill either slot. Paste just the path data on a 100 × 100 canvas. Documents, styles, transforms, filters, active content and scientific notation are unsupported. Choose one input per slot. A pinned multicolor logo keeps its colors.
4. Listen to the original score and effects after you have seen the silent version. Save the storyboard. **Ask the launch team** makes a Canvas draft about shot duration, reading time, a sound cue and how to validate the claim. Review any text before sending. No artwork, wording, number or story content goes in that draft.
5. Check all three shots, the number and your rights before approving. Select the movie shape and sound, inspect the three frames at that shape and confirm the local render. The host needs Chromium, FFmpeg with H.264 and AAC, and ffprobe. Local rendering takes one launch clip or Story lab film at a time. No publishing, generation service or subscription is involved.
6. Each completed shot is a reusable silent MP4 in the Library. A finished cut also saves the complete MP4 with either a silent track or the mix. **Stop render** asks the host to stop. Wait for it to close, reopen the board and render again with the same shape. Complete, pinned shots with matching inputs and browser version survive a restart. No work is scheduled in the background. Re-pin an unpinned shot before retrying. A mismatch of stored bytes needs investigation or recovery.
7. Open **Render receipt** to see timing, input and output hashes, runtime, the budget in milliseconds, reused shots and browser shutdown. The downloadable JSON omits creative text, files, paths and database identifiers. This records the completed run. It makes no claim about a cloud job or a power loss. Choose **Edit recording** under a finished movie to continue into the editor and [review its three planned shots](#review-shots-in-a-recording).
8. For an isolated change open **Edit storyboard**, change only the number and save a new version. Compare A and B at the same frame. Return to B to approve it. Rendering the same shape on the same host reuses the two unchanged shots. If you only change the sound pass, all three pictures can be reused. An old version stays available for reference. A new scene, changed linked decision or missing image can hold a new approval or render.

The two locally packaged typefaces are [Fraunces](https://fontsource.org/fonts/fraunces) and [Barlow Condensed](https://fontsource.org/fonts/barlow-condensed). Fontsource supplies their Latin files with SIL Open Font Licenses. Both licenses are linked on the editor. Verify any script outside the packaged character sets on the render host.

Schema 124 adds versioned launch boards, reusable shots and finished render receipts. [Motion tests](../test/motion.test.mjs) exercise old database upgrade, stale approval, interrupted delivery, byte checks, real frame and audio comparisons, and an end-to-end small-screen edit with a pinned logo.

## Studio floor

Choose **Studio floor** in a signed-in Studio or next to the creator on a project. Work in the list and the floor is the same. There are six rooms per floor in the order projects started. Use the project count to search the whole list. A room shows its current work and your marker. Its name opens the room. The specialist below it opens that exact task. The heading in the room opens the project.

- **Crew** shows up to eight tasks, starting with active requests and live deliveries. Past failures remain in the mission record. A paused mission can still have an earlier delivery in flight. **Meet** opens the corresponding specialist when identified. Use **All missions** for the queue and **Canvas** for team conversations.
- **Play** and **Watch** open the most recent locally attached browser build and video respectively. They may differ from each other and from the newest revision. **Watch here** streams the private movie and any captions on demand. Switching rooms unloads them. The game keeps its existing separate player.
- **Return to** reopens recent saved versions of scenes, two-character tests, shared worlds, recordings, animation sheets and launch clips. The time also covers creation, briefs, plans, missions and revision reviews. A newer file on disk or a conversation in another app cannot update that time.
- **Watch for changes** compares a snapshot every 15 seconds while the page is visible for up to ten minutes. A change prompts you to refresh. Moving the marker or changing room colors stores only those preferences on this browser under the project ID. It does not write project data, trigger work, change an assignment or acquire a lease.

**Checks.** `node --test test/studio-floor.test.mjs` covers stable rooms, sign-in, preview identity and task claims. Set `GAMEBRAIN_TEST_CHROMIUM` to a sandboxed Chromium executable for touch, keyboard and change checks. Set `GAMEBRAIN_TEST_FFMPEG=1` with a VP9 encoder to exercise authenticated WebM playback and WebVTT captions.

**Navigation trial.** On one Windows host in Chromium, start with a warm page and six private projects. Open a known one-step mission from attention or directly below its room. Open a different project's private preview from a review link or its room. With one warm-up and eight measured attempts per route, median times to a visible task were 71 ms from either view at 375 px, and 79 ms from the floor versus 83 ms from the list at 1280 px. Times to the video element were 81 vs 108 ms and 92 vs 130 ms. Both routes used one action to reach the task and two for the preview page. This automated trial used a stub media response to isolate navigation. It excludes human search, video decoding, fresh page load and device performance. The ordinary project list remains the default.

## Crew responsibilities

Start from **Crew responsibilities** in a project, in a Studio room or under Missions. A new responsibility creates an empty mission draft. To follow an existing mission, open its **Crew responsibility**. Choose a named project or department lead, approve a short brief and describe a test you can perform yourself.

1. Choose a check. **Reports** verifies that an authorized mission has a completed report for every task. A report may still be wrong. **Library pin** checks the exact version and its contents. **Browser build** checks every file in the latest locally attached build. **Movie** checks the latest attached video file. Play, watch and judge the result separately.
2. Choose when to look. Task changes, a new revision, 24 hours or seven days can make a check due. Request every due notice or just blockers in Studio. The floor, inbox and responsibility page compute reminders from the current records when read. No background service starts. Select **Check now** to run a local check.
3. Inspect **Check history**. The owner can compare the request, approval mode, original allowed actions, task states, proof and previous observations. Logs omit source paths, delivery secrets and report bodies. Open the actual task to read its report.
4. A missing file or report opens a blocker. Restore the original pin or finish the work. A later successful check leaves the decision with you. **Verify and resolve** checks again before accepting your observation. **Verify and finish** is a separate final check with your observation. Neither action approves a project revision.
5. A pause stops checks while the mission keeps its own state. The third consecutive failure holds further checks, including attempts to clear a blocker. Resume explicitly. Expired responsibilities need an extension. Extending preserves a manual pause or a failure hold.

Try **Breakwater** in the private tour. Give the Game Systems Lead the browser-build check. Use “A new player can find the nearest raft without reading a map” as the owner test. Follow the verified revision and play it. Save a different route as a new revision and inspect what becomes due.

Schema 125 adds an agreement and an append-only event history. [Tests](../test/responsibilities.test.mjs) exercise a migrated project, a real worker with a local reporting fixture, held claims, timing, an independent second read, concurrent owner actions, altered files, a phone-sized browser and session loss. The tour runs with dispatch held. This feature alone runs no models, sends no messages and spends no credits.

### Brief two leads

Use **Crew responsibility → Check now** on an active mission. Play the verified build or watch the cut yourself. A file check alone cannot tell whether the change feels right.

1. Choose **Brief two leads**. Keep the original outcome and pick a second lead. Record one specific observation and one correction. For example, “I heard the bell after the pilot turned away” and “Hold the close-up for two beats after the bell.”
2. Save the private brief. Open **How to try this role** for each lead and write your own practice replies. This works in the tour with dispatch held.
3. On a configured host you can also choose models in Studio team. Allow named specialists to plan in Missions. Inspect both destinations on the brief. Mission mode saves two fixed tasks for review. Scoped YOLO queues the pair on explicit confirmation. The local default uses the configured host model. A selected subscription uses its own client, limits and account settings. One lead answers at a time. The second receives no first answer.
4. Compare the results. Does a proposal repeat the error, invent an unsupported change or offer a test you can actually perform? Save one private review per pair. An uncertain answer needs another pass. The next creative decision stays yours.

Only the approved brief, observation and correction travel as project material alongside fixed instructions and the role method. Keep secrets out of all three. Files, guide documents, history, hidden decisions and rehearsal answers are excluded. A later check or new brief retires earlier work for new requests. Replacing the mission scope blocks the old approval. Requests already in flight may finish. Open earlier briefs from the responsibility to see their original results. Practice replies and completed model replies stay labeled separately.

### Check crew choices

In **Missions → Check crew choices**, practice staffing one game or film task. The examples work without an account and do not affect your project results. Try the crafting question first, then compare it with the line of dialogue sent to a subscription model in the fictional example.

- Use the local filter to find a department, role or technique. Choose the person you would ask or defer to a human if several crafts fit.
- Decide how closely you would review the work. A focused check means testing one claim. Use full review if a request might need more oversight.
- For a completed task, add the reason and confirm once. The expected choices become a private record for this exact task. Then inspect Studio’s suggestion and the seven questions behind its review depth. A yes or an uncertainty sends the recommendation to full review.
- **Read the report** opens the original task. Track disagreements in the project totals. Look especially for cases where you wanted closer review. Examples stay separate.

The comparison uses the same role vocabulary as the team planner and can recognize a distinctive phrase in an installed method description. It can miss synonyms, ambiguous wording or unstated implications. It does not run the selected method, train a model, approve an action or change future routing. Existing safeguards still apply. The original mission remains authoritative.

### Revision rounds

**Workbench → Revision rounds** groups feedback around one improvement. Work privately on the Studio host. Use an attached browser game, a private film preview or a pinned gameplay recording on the revision. For an external engine you can use the revision’s Gameplay footage page. A recording lets you review what you captured. Running that game still requires its own runtime.

1. **Try the starting version.** For a film or a recording, play the moment, pause and capture a frame first. Save it in Workbench and follow **Start a revision round** back. On browser builds, capture a game view from the player. You can also select an existing finding or type a new one.
2. **Save a request.** Record the audience experience you want, one detail to protect, and scores from 1 to 5 for visuals and playability or pacing. On a host with local transcription, **Speak a draft** lets you edit the words first. Add up to three problems, the actions that reproduce each and what you expected. New problems appear in Workbench. Saving is private.
3. **Mark ready.** Choose a finding and specialist. Specify one change and an observable test. The specialist’s method is here to help. With planning enabled, **Draft a question** opens the change, strength and test for editing. Sending uses the specialist’s usual history, context, approval and model settings. The round never sends the question for you.
4. **Keep both versions.** Save a separate revision of the same kind with your change. On the new comparison, switch between games to replay the same steps. Switching restarts the preview and leaves your notes in place. Games with live characters use the normal player. For two cuts, select which clock to match. Listen to one at a time. Try captions on mute as well.
5. **Retest and choose.** Repeat each check. Record your observations and the two new scores, verify the protected detail and state a preference. **Save review** records the comparison and the manual Workbench retests together. You can try another version later. Earlier results and the release decision stay separate.

The host checks files and screenshots again before saving. Restore the exact original clip pin if it was removed. Only a distinct later version can receive a result. A change just to captions counts. Higher visual quality alone cannot qualify the round for reuse if the experience score fell. [Round checks](../test/review-rounds.test.mjs) cover video timing, voice draft insertion, the private player, revision evidence and recovery from an interrupted save.

#### Build and test a copy

In the private tour, open **Play the rescue** and try approaching the first raft. In Workbench start a revision round on **Three crews · First crossing**. Ask for a slightly wider pickup circle. Keep all three raft positions and the weather. Set a test such as “Can a new player stop alongside the first crew with one hand?” Choose the Game Systems lead. **Mark ready** saves the request.

1. Choose **Review a local adjustment**. Read the scripted runs, select **Pickup radius · 6 m → 7 m**, name the copy and approve just that setting. **Build and test copy** creates a separate private revision. You can also try the speed limit, time alongside or the clock on a Studio flight course.
2. Switch between games. Expand **Build and QA report**. A fast arrival means the boat crossed into the circle above the transfer speed. A wider circle might increase those arrivals without making the rescue easier. Repeat the approach with a player.
3. Save the retests and your preference. Choose **Needs another check** if you cannot yet judge the feel. For another adjustment, start another round. Your earlier versions remain available.

The selected specialist can help plan. A local editor applies the exact chosen setting without sending your request to a model. One host can claim the round at a time. The copy and report save together after the staged game passes the file and scope checks. A failed run by a simulated pilot stays visible. After an interrupted or expired claim, refresh and approve again. The original assets and environment kit must still be pinned.

The two built-in editors handle Studio’s Three.js sea rescues and flight courses. For imported games, film and other projects, use the regular project tools to make a new version and come back to compare it. [Tests](../test/game-copy.test.mjs) cover the claim, storage, both steering styles in main and alternate weather, and rollback after an interrupted commit.

#### Teach a specialist a technique

A specific method can earn a place in the private Library. For example, try storing the result of a choice before a cutaway starts. When control returns, give the player one way to recognize the consequence. Run through both the full scene and **Skip**. Keep the characters, dialogue and plot in the project.

1. Start a revision round. Mark the plan ready **before creating the changed version**. Try the original and the new version. The candidate needs your preference, a pass on every retest, the protected strength intact, and an improvement in at least one score with neither going down.
2. Under the result, open **Test this approach in another project**. Supply just the name, when it helps, the steps and the limits. Confirm your original work and that other projects on this private Studio can see these lines and the role. No model is called. You can withdraw this offer before saving a guide.
3. Start another round on an independent original project. Choose **Try a method from another project** before writing its plan. Read the technique, keep the same specialist and approve this trial. Make a new version and repeat your checks. A copy of the earlier material cannot be used for an independent trial.
4. If both results still qualify, inspect **Save a guide**. Confirm you actually used the technique, then save the exact text. The host rechecks both pairs of files, any screenshots, the comparisons and the latest Workbench retests. A contradictory result, changed file or withdrawn technique blocks the save.
5. Studio pins the plain text guide on the second project. **Add guide** is a separate decision. Future work with that role may include the text in the selected model’s context. Manage or remove it under [Specialist guides](#specialist-guides). Earlier tasks retain their original versions.

A creator attests to originality and use. Studio checks project identities and file fingerprints. It cannot establish authorship or whether a technique caused the improvement. The guide contains only the submitted lines and specialist name. It runs no scripts. Review any identifying details you enter. [Verification](../test/round-method.test.mjs) covers games and film, replayed submissions, later failed checks, interrupted saves and role assignment.

## Street set

Launch **Explore Lantern Lane** in the private tour. For your own project choose **Street set** from the project or Content Studio.

1. Choose **Aerial** or **Street**. Under **Picture and performance**, try **Blockout** to see the shapes. In **Drag on map**, drag one of the three numbered bends. The sliders do the same thing. Width, slope and a seed for the buildings are under **Width, headland and seed**. Light and materials are independent of the road.
2. Choose **Walk the street**. Move with arrows, WASD or the four on-screen controls. Find the three stars and walk up to the beacon. Try the map while walking. On a small screen, turn north up. Turn on sound if you want cues. Movement pauses in the background.
3. Choose **Watch 12 s**. Seek to any of four shots or one of 288 frames. Look for the first glimpse of the lighthouse. Try a second light and **Save this frame**. WebGL 2 enables 3D. The map and walk work without it.
4. Choose **Save street**. Read the measurements, then **Edit a copy**. Change the middle bend, save and switch to **Map**. Dashed shapes show the earlier layout. **Ask the street team** opens a draft about movement, materials, framing and mobile performance. Review the recipients and content before sending.
5. In a game project, confirm **Build playable version**. Reopen this street to download an offline HTML copy, start a revision review or cut a trailer from recorded play. Each street version keeps its own private game. You decide separately whether to publish.
6. For a second project, **Download layout JSON**. In its Street set editor, use **Bring in a saved layout**. This reads just the name and generator settings from the file. Check the result before saving. It has no dependency on the first project.

The market is a fictional 64 m outdoor set with 14 facades, local heights and decorative fixtures. Its modular geometry uses one original texture sheet. Movement is constrained to the public route. There are no shop interiors. The automated checks sample three tracks along the road, the centers of the buildings, one path through the pickups and the camera **positions**. Try the turns, watch the framing and check performance on your target device. [Street set tests](../test/street-set.test.mjs)

### Street engine kit

In **Street set**, save a street and choose **Engine kit**. Review the name and settings, then **Save engine kit**. This pins four files in the project’s private Library. **Download engine kit** packages those same files with a Godot project and a readme. You can do this from a film or game. The regular tour has this export even without a local 3D editor.

| File | How to use it |
| --- | --- |
| `street.glb` | Open the embedded 3D scene in a [glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) importer. Move a whole shop using its group pivot. The four cameras share a 24 fps animation. |
| `street.json` | Inspect positions, shop and prop bounds, camera samples, lighting, file hashes, mesh and triangle counts and the eight texture regions. Use **Bring in a saved layout** to load its settings. |
| `trims.png` | Check seams at windows, roof edges and paving. The original sheet embedded in the model uses 1 MiB uncompressed at 512 × 512 RGBA. Target density is 16 pixels per metre. Use vertex colors, horizontal repeat and linear filtering. |
| `music.wav` | Start the mono 48 kHz score on the first frame. It ends at twelve seconds. |

Unzip the folder. Open `project.godot` in Godot 4 and wait for [import](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/import_configuration.html). Press Play. Use WASD, the arrow keys or the buttons. **F** starts the film or returns to your walk. **R** resets the game. The project uses the same road and bounds with a simpler sky, water and pickups. It adds collision bodies for the shops and props. Add terrain physics for movement away from the lane. Keep the JSON in the export filter for native builds. This Godot project sets the [scene import](https://docs.godotengine.org/en/stable/classes/class_resourceimporterscene.html) to 24 fps and preserves the camera keys. Store separate Blender work outside the Godot folder.

Use the GLB in [Blender](https://docs.blender.org/manual/en/5.3/addons/scene_gltf2.html) for the geometry and animated cameras. For an editable cut with camera switches, light, water, packed score and texture, set `GAMEBRAIN_BLENDER` to the native executable in a regular Studio. After saving the kit, choose **Create Blender scene**. Download the separate `.blend`. Play frames 1 to 288, with cuts at 1, 73, 157 and 229. The tour deliberately clears inherited tool configuration.

Each editor may shade the set differently. Shop transforms alone cannot update the stored route. Use the street editor for changes that need to carry into gameplay. Versions stay independent. Restore missing files from the matching backup before reusing a kit.

[Geometry and native tests](../test/street-kit.test.mjs) compare every vertex, direction and film position. Set `GAMEBRAIN_TEST_GODOT` or `GAMEBRAIN_TEST_BLENDER` to run the corresponding headless import. Test real devices and target editor versions before distribution.

### Street film

**Movie file** on a saved street uses the private renderer from [Story lab](#render-the-film). For a local tour, start with `npm run tour -- --media` and use Chrome or Chromium and FFmpeg on the Studio computer. The phone sends a request for the version you choose. Keep the page open until the film appears.

1. **Watch 12 s** on the street. Check the four cameras. Turn off Blockout to see the finished set. **Render street film** saves a 1280 × 720 MP4 at 24 fps with the original score. The browser preview’s sound and performance switches do not change the movie.
2. Use the four shot buttons under the movie to inspect each cut. Frame 0 starts at the gate, 72 follows the lamps, 156 takes the bend and 228 rises above the harbor. **Download MP4** saves the file locally.
3. **Edit recording** loads the 288-frame movie. Save the edit and choose **Studio plan** in shot review to recover the four shot boundaries. Try the same edit with a shorter approach to the lighthouse.
4. **Place shots on storyboard** makes a new private board. Version 1 holds the shot directions. Version 2 adds four placements from this exact movie, with the same shot IDs. Follow the street link from the board to revisit the original version.

Each street version gets its own movie. Opening an earlier version and placing it again returns its board with no duplicate import. Keep the video pinned for editing. Confirm rights before sharing. [Street film checks](../test/street-film.test.mjs) cover the host render, private playback, media verification, board placement and the handoff to editing.
