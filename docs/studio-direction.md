# GameBrain studio direction

Recorded from the founder interview on 2026-12-05. The founder is the first user. GameBrain should take him from an idea he cannot yet build to running a studio that can finish his own ambitious games, films, playable movies and other creative projects.

[Make a private reading copy](first-release.md#make-a-private-reading-copy) to read selected chapters as a book alongside an adapted film or game.

## One creator studio

On December 26 the founder named a project intended for a book, a film and a game. The first conversation should combine a recommendation and alternatives from the main agent with the department heads’ reasoning. Keep the author’s work separate from proposed changes. Support writing, location work, camera direction and player decisions in the same project. The first private implementation uses [Manuscript](first-release.md#manuscript) and [Story lab](first-release.md#story-lab). Keeping drafts separate from the approved adaptation source is a Studio design choice. The author decides which story events and endings to preserve.

On December 13, 2026 the founder chose a single app that keeps Director’s filmmaking tools and GameBrain’s game production tools. The separate Director interface stays available until the combined workflow proves that creators can finish their work and recover it. The [GameBrain and Director integration Wayfinder](https://github.com/TheCrypDough/GameBrain/issues/341) tracks the decisions and evidence for that transition.

Specialist interactions should guide the work. Use OpenBot as the starting point for agent coordination, Marker as a reference for the game workspace and Director for filmmaking. A creator can begin with a description of the experience and decide whether it should be watched, played or both. Keep the project, brief, conversation and reviewed work together as the format evolves.

For example, a creator asks for an elevator that stops between floors. The lead asks what the audience should feel. The Film Director and Sound Designer can try a long silence before the bell. For a playable scene, the Gameplay Designer can make the bell a response to a choice. Let the creator watch or play the alternatives, hear why the timing matters and direct the next change. Show who owns the work, what they handed over and which approval or test comes next. The creator should be able to learn by directing the team without first learning every tool.

### Writing, film and play

The author can outline, brainstorm, write alone, invite feedback or ask for a draft. A suggestion can become a book passage, a shot, a scene the player controls or all three. A finished book, a standalone film and a game each need their own production and release paths. The author decides which version is true for each medium.

**What to reuse.** Manuscript stores earlier versions alongside the version approved for adaptation. The chapter map follows a selected passage into a film and a playable scene. Story lab has a character interview, an author review and a local test for the clue, the moment of control, two actions and their consequences. The story bible supports scoped facts. Crew discussions, independent proposals, handoffs, revisions and selected context already exist in Studio. Director retains its board, camera and timing tools under the [combined studio plan](https://github.com/TheCrypDough/GameBrain/issues/341).

**Implementation order** · Updated December 30, 2026

1. **Compare alternatives.** Start with two of six saved alternatives, find changes, combine passages and edit freely. Reopen the two originals and the result after a restart. Keep the writer’s reasoning private and the approved source stable. The [manual comparison](first-release.md#compare-and-combine-drafts) is the first step.
2. **Trace a decision.** Change a motive. Follow what the viewpoint character knows, their voice, the clue, the response, the later payoff and what the player can still discover after Skip. [Story lab](first-release.md#story-lab) now traces these links into explicit continuations and saved playable editions. Continue into dependencies across chapters, including unresolved questions and consequences without explicit links.
3. **Ask the right people.** The [writing room](first-release.md#invite-the-writing-room) now supports one or two excerpts, one optional whole-project rule, a planner, two to four independent writers, a continuity critic and an editor. The author can rearrange the proposed lines and save a new draft. Extend this to longer work and multiple named references. Keep exact source versions, reference scope and model assignments visible before sending. Keep each input and output available, including disagreements. Only the author can adopt the result.
4. **Maintain the writing record.** Keep an evolving outline, character interviews and voice examples, point of view and knowledge limits, relationships, world rules, chronology, emotional turns, themes and open setups with intended payoffs. Show which source supports each proposal. A confirmed change should update affected working documents together with a reviewable history, conflicts and recovery. Keep inferred changes pending. Keep search indexes rebuildable from the originals.
5. **Move from scene to production.** [Director rehearsals](first-release.md#connect-a-director-frame-to-a-playable-choice) connect an exact passage and approved take to one imported frame. Watching the timed directions or skipping returns control at the same choice. Give the creator one progress view for prose, screenplay, boards, game choices and release. From the approved beat, prepare dialogue, action, timed shots, lens, movement, lighting, design, image and video directions, effects, sound and score. Let the creator choose which project guides and tool instructions apply. Track revised shots back to their exact source. Test the standalone cut, the playable cut and return to control before retiring a separate interface.

These checks describe the work still to prove as well as existing pieces. They do not authorize automatic rewriting of approved material, access to a private library, paid generation or publication. A series-specific guide belongs only to its own project.

## Equal production paths

On December 13, 2026 the founder reaffirmed that GameBrain is both a game studio and a video studio. A film, series, Short or other standalone video is a finished work in its own right. Interactive films combine the two paths by choice.

The next integration checks use existing tools and projects. These are proposed acceptance checks, not claims of completed production.

- **Game** — Start with a private idea, brief the team, play a build, reproduce an issue, review a fix, export the tested revision and prepare its listing and launch materials.
- **Film or video** — Start with a private treatment or existing footage, direct a sequence, edit picture and sound, review and revise the cut, check captions, export a watchable master and prepare its listing and launch materials. This must work without a game project, engine or branching choices.
- **Both** — Bring marketing into the first brief. Follow a single project from the opening conversation through audience feedback and a new revision. Use the same team, Canvas, Library and review history across devices. Keep access, spending and external publishing under the owner's controls.

## How the owner works with the studio

- The main agent orchestrates a project. The owner has a shared group chat with that agent, the Project Lead, Producer, Creative Director and department heads. The group sees proposals, decisions, work in progress and issues that need the owner's attention. The owner can also open a specialist's own conversation.
- Projects are persistent. A project's Canvas holds the active brief, references and work under review. The Library makes skills, tools, assets, previous work and reusable decisions available to the right specialists. Keep the current preview, the revision that produced it and the related conversation together in the workspace.
- Department leads assign and review their team's work. Specialists proactively find appropriate tools, propose creative options, explain their reasoning, teach the owner as he works and execute approved or ready scoped missions. Persistent project context includes rejected approaches as well as accepted decisions. The [specialist roster](specialist-roster.md) is the department and role directory.
- Each project can run with explicit mission approval or scoped YOLO. When playtest evidence suggests changing an approved creative direction, test the alternatives and bring the decision to the owner. Keep decisions, stop controls, checkpoints and evidence visible. Spending, access changes and external publication follow their existing authorization boundaries. [Execution modes](adr/0001-project-execution-modes.md)

## Start with what the creator imagines

The founder reaffirmed on December 20 that an idea can start at any scale. A first-time creator might describe a two-button platformer, a photorealistic persistent online role-playing world, an augmented reality adventure in a real street, a feature film or a six-second ad. Their idea should survive intact when the team chooses where to start. A project can produce a game, episodes, a playable film, trailers and platform-specific campaigns that share characters, locations and rights.

Ask what the audience should experience before choosing an engine or a device. Keep any requested engine, store or platform visible. The production plan should distinguish the engine from the build target and the release destination. Windows is a target and Steam is a distribution channel. A missing adapter is work for the integration team. Record the handoff format, native tools required, evidence the creator needs, and what can be done now.

For an open world, prove a location, a social interaction and one compelling mechanic before extending the map. Separately test streaming, simulation, persistence, server authority, accessibility and recovery under realistic load. For a film, test a performance, the cut and a sound cue before expanding coverage. For an ad, test whether the message lands in each destination's framing. Keep the final production goal intact through these smaller experiments. Real hardware, native builds, rights, capacity and creator approval determine what is ready to release.

## What the studio can make

- Take games from inspiration and a playable first build through production, independent QA, revision, packaging, publishing and live improvement. The quality target is the founder's AAAA ambition, including cinematic games and playable movies. Preserve the full engine and platform scope as individual engine versions and release destinations are qualified.
- Take films and other content from inspiration and script through casting, world design, storyboards, shots, performance, music and sound, visual effects, editing, final cut and distribution. Give each medium the tools and evidence it needs to finish. Support both original production and existing footage or assets.
- Make each named craft a callable specialist under its lead. Agent definitions can start from shared role templates while project context, tools, responsibilities and deliverables stay explicit. NPC behavior, dialogue and worldbuilding are distinct production responsibilities. Some games will also use live AI characters as a project capability.
- Qualify GameBrain connections to Google Flow, Google's music generation, Higgsfield, Tripo, ElevenLabs and Blender. Use the founder's existing tools and skills as the starting collection. Record provider, version and supported operations before labeling an integration ready.
- The founder also named Kimodo, MotionBricks, Google Earth, and Google image generation, and asked to qualify Unreal 5.9 and the newest Unity and Godot releases. The [production connections table](production-connections.md) records each target and its acceptance evidence.
- On December 6, the founder added NeDO for clothing and other deformable physics, as well as high-fidelity water, weather, wind and foliage. GameBrain should bring whole editable landscapes and cities into projects and generate original terrain and urban layouts. Google Earth is part of the location and camera workflow. The [environment production evidence](production-connections.md#environments-and-simulation) tracks the editable data sources and the engine and film checks.

## Where the studio runs and releases

- Native x86-64 Omarchy 4.6.0 on thekitchen is the primary self-hosted platform for all of GameBrain, based on the official stable installer available on December 5, 2026. Keep 4.5.0 as a compatibility target. Run project state, agent orchestration, Library, previews, discovery, and supported editing and rendering tools directly on Linux. The phone and laptops should be able to resume the same project over a private network. Other computers can also run builds that require their platform SDKs. Windows development and hosted studios remain supported directions. [Omarchy 4.6.0 announcement and installers](https://omarchy.org/news/2026/12/omarchy-4-6/) · [Native host acceptance](https://github.com/TheCrypDough/GameBrain/issues/20)
- GameBrain has one discovery site for games, films and other releases, with platform-specific play, watch, store or download destinations. Creators can export and share their work to people, social channels and distribution platforms.
- Marketing is a department from day one. Its agents work on audience research, positioning, campaign plans, trailers and Shorts, social and store materials, launch execution within scope, audience feedback, performance and iteration. The founder's ambition of a billion views or sales sets the scale of the vision. Track actual results against the project's goals.

## OpenBot and Marker ADE

GameBrain is intended to extend OpenBot source and carry over the workflows the founder likes in Marker ADE. The reference work identifies the project library, chat and playable preview, team roles, reviewable versions, autonomous loops, Workbench, Content Studio and public release handoff. GameBrain's interface will carry those workflows in its own visual design, with orchestration and specialist teams as first-class parts of each project. [Reference study](reference-study.md)

GameBrain reuses the Codex stdio transport from Apache-2.0 OpenBot v0.1.11. Studio uses it for approved source review and can route its local text specialists through the same transport, preserving the role, ordered handoff and model fingerprint for each turn. Studio also has a separately verified connection to the v0.84.0 Local scripts interface. OpenBot v0.84.0's license limits permitted use to noncommercial purposes and identifies a separate commercial license. [Reused source and license](../third_party/openbot-v0.1.11/README.md) · [OpenBot v0.84.0 license](https://github.com/nightly-labs/openbot/blob/v0.84.0/LICENSE) · [Wayfinder source decision](https://github.com/TheCrypDough/GameBrain/issues/19) · [Embedded specialist evidence](first-release.md#embedded-openbot-specialist-teams)

The next interface prototype should make the founder workflow tangible in a single project. The owner can brief the leads in the group chat, review proposed missions on the Canvas, see delegates build and test a version, and move a reviewed result toward release and marketing. The same project workspace must make sense from a desktop or a phone. [Studio interaction decision](https://github.com/TheCrypDough/GameBrain/issues/8)
