# GameBrain studio direction

Recorded from the founder interview on 2026-12-05. The founder is the first user. GameBrain should take him from an idea he cannot yet build to running a studio that can finish his own ambitious games, films, playable movies and other creative projects.

## How the owner works with the studio

- The main agent orchestrates a project. The owner has a shared group chat with that agent, the Project Lead, Producer, Creative Director and department heads. The group sees proposals, decisions, work in progress and issues that need the owner's attention. The owner can also open a specialist's own conversation.
- Projects are persistent. A project's Canvas holds the active brief, references and work under review. The Library makes skills, tools, assets, previous work and reusable decisions available to the right specialists. Keep the current preview, the revision that produced it and the related conversation together in the workspace.
- Department leads assign and review their team's work. Specialists proactively find appropriate tools, propose creative options, explain their reasoning, teach the owner as he works and execute approved or ready scoped missions. Persistent project context includes rejected approaches as well as accepted decisions. The [specialist roster](specialist-roster.md) is the department and role directory.
- Each project can run with explicit mission approval or scoped YOLO. When playtest evidence suggests changing an approved creative direction, test the alternatives and bring the decision to the owner. Keep decisions, stop controls, checkpoints and evidence visible. Spending, access changes and external publication follow their existing authorization boundaries. [Execution modes](adr/0001-project-execution-modes.md)

## What the studio can make

- Take games from inspiration and a playable first build through production, independent QA, revision, packaging, publishing and live improvement. The quality target is the founder's AAAA ambition, including cinematic games and playable movies. Preserve the full engine and platform scope as individual engine versions and release destinations are qualified.
- Take films and other content from inspiration and script through casting, world design, storyboards, shots, performance, music and sound, visual effects, editing, final cut and distribution. Give each medium the tools and evidence it needs to finish. Support both original production and existing footage or assets.
- Make each named craft a callable specialist under its lead. Agent definitions can start from shared role templates while project context, tools, responsibilities and deliverables stay explicit. NPC behavior, dialogue and worldbuilding are distinct production responsibilities. Some games will also use live AI characters as a project capability.
- Qualify GameBrain connections to Google Flow, Google's music generation, Higgsfield, Tripo, ElevenLabs and Blender. Use the founder's existing tools and skills as the starting collection. Record provider, version and supported operations before labeling an integration ready.

## Where the studio runs and releases

- Native Omarchy is the intended home for the entire GameBrain platform. Design for a Linux Studio host running project state, agent orchestration, the library, previews and supported editors and render tools. Use Omarchy 4.6 as the target for the next host acceptance run. A phone and laptop should be able to resume the same project over a private network, with other computers available as clients or build workers. Windows remains a supported development and build environment, and a hosted studio remains a supported direction. [Omarchy 4.6](https://omarchy.org/news/2026/12/omarchy-4-6/)
- GameBrain has one discovery site for games, films and other releases, with platform-specific play, watch, store or download destinations. Creators can export and share their work to people, social channels and distribution platforms.
- Marketing is a department from day one. Its agents work on audience research, positioning, campaign plans, trailers and Shorts, social and store materials, launch execution within scope, audience feedback, performance and iteration. The founder's ambition of a billion views or sales sets the scale of the vision. Track actual results against the project's goals.

## OpenBot and Marker ADE

GameBrain is intended to extend OpenBot source and carry over the workflows the founder likes in Marker ADE. The reference work identifies the project library, chat and playable preview, team roles, reviewable versions, autonomous loops, Workbench, Content Studio and public release handoff. GameBrain's interface will carry those workflows in its own visual design, with orchestration and specialist teams as first-class parts of each project. [Reference study](reference-study.md)

OpenBot's v0.84.0 source is a candidate for the runtime, with specific areas to examine in its agent host, shared channels, provider controls, skills, and browser and mobile clients. Its license limits permitted use to noncommercial purposes and identifies a separate commercial license. OpenBot v0.1.11 is an earlier Apache-2.0 candidate whose missing modern capabilities need to be assessed. The source choice and applicable rights remain an open Wayfinder decision. The existing Studio already has a separately verified OpenBot Local scripts connection. [Current architecture](https://github.com/nightly-labs/openbot/blob/v0.84.0/docs/ARCHITECTURE.md) · [Current license](https://github.com/nightly-labs/openbot/blob/v0.84.0/LICENSE) · [Earlier license](https://github.com/nightly-labs/openbot/blob/v0.1.11/LICENSE) · [First-release evidence](first-release.md)

The next interface prototype should make the founder workflow tangible in a single project. The owner can brief the leads in the group chat, review proposed missions on the Canvas, see delegates build and test a version, and move a reviewed result toward release and marketing. The same project workspace must make sense from a desktop or a phone. [Studio interaction decision](https://github.com/TheCrypDough/GameBrain/issues/8)
