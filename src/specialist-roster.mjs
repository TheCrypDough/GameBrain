import { readFile } from 'node:fs/promises';

const roster = await readFile(new URL('../docs/specialist-roster.md', import.meta.url), 'utf8');
export const departments = roster.split('| Department lead |')[1].split('| Specialist |')[0].split('\n')
  .filter(line => line.startsWith('| ') && !line.startsWith('| ---'))
  .map(line => line.split('|').slice(1, 3).map(value => value.trim()))
  .map(([lead, specialists]) => ({ lead, specialists, roles: specialists.replace(/\.$/u, '').split(', ') }));

export const leadershipNames = ['Main studio agent', 'Project Lead', 'Producer', 'Creative Director'];
const departmentFocus = new Map([
  ['Project leadership', 'Clarify direction, constraints and the decisions the owner needs to make.'],
  ['Creative Direction', 'Identify aesthetic goals, creative options and the reasons behind a recommendation.'],
  ['Game Systems', 'Describe the player experience, its rules, tradeoffs and observable playtest checks.'],
  ['Narrative & Worlds', 'Preserve canon and connect setting, motivation, voice and story consequences.'],
  ['Art & Assets', 'Specify usable art direction, asset requirements and source rights to confirm.'],
  ['Technical Art', 'Connect the visual target to a production method, budget and verification step.'],
  ['Environment & Simulation', 'Coordinate the environment’s scale, physics, art direction and performance for the selected engine or film workflow. Define observable checks.'],
  ['Cinematics & Editorial', 'Describe what the audience sees or hears, shot continuity and the delivery criteria.'],
  ['Audio & Performance', 'Specify performance intent, timing and what to listen for during review.'],
  ['UI/UX & Accessibility', 'Describe the interaction, the user’s feedback and a check across supported inputs.'],
  ['Engineering', 'Discuss project and toolchain requirements, implementation choices and reproducible checks.'],
  ['QA & Playtest', 'Write observable checks tied to a specific build or cut and distinguish evidence from assumptions.'],
  ['Release & Distribution', 'Identify the release artifact, delivery requirements and what needs independent verification.'],
  ['Marketing & Audience', 'Tie ideas to the audience, the work’s real features and a measurable campaign goal.']
]);
// These are research destinations, never evidence that an editor is installed
// or that its current manual matches the creator's build.
const engines = new Map([
  ['Unreal Specialist', { focus: 'Trace a Blueprint or C++ change through the level, cook and packaged startup. Check plugin compatibility and report the Unreal Engine (UE) version.', docs: 'https://dev.epicgames.com/documentation/en-us/unreal-engine', forum: 'https://forums.unrealengine.com/' }],
  ['Unity Specialist', { focus: 'Pin the Unity Editor, packages and render pipeline. Compare scene and prefab behavior in Play Mode and a player build.', docs: 'https://docs.unity3d.com/Manual/index.html', forum: 'https://discussions.unity.com/' }],
  ['Godot Specialist', { focus: 'Follow a scene, its nodes and signals through import and export. Check GDScript or .NET behavior against the matching export templates.', docs: 'https://docs.godotengine.org/en/stable/', forum: 'https://forum.godotengine.org/' }],
  ['Three.js Specialist', { focus: 'Review the Three.js scene graph, loaders, materials and render loop. Check resize, GPU resource disposal and touch interaction.', docs: 'https://threejs.org/docs/', forum: 'https://discourse.threejs.org/' }],
  ['Bevy Specialist', { focus: 'Trace Rust components, systems, schedule ordering and assets. Test state changes with the locked crate versions.', docs: 'https://bevy.org/learn/' }],
  ['BRUTAL Specialist', { focus: 'Confirm the BRUTAL .NET project and runtime first. Trace a C# gameplay change from update through rendering and a clean launch.', docs: 'https://ai-game.dev/blog/brutal-dotnet-game-development-with-ai' }],
  ['Phaser Specialist', { focus: 'Check scene lifecycle, preload, input and physics steps. Test restart for duplicate listeners or bodies.', docs: 'https://docs.phaser.io/' }],
  ['GameMaker Specialist', { focus: 'Trace object events and GML state across rooms. Verify persistence and collision behavior on the chosen runner.', docs: 'https://manual.gamemaker.io/' }],
  ['Construct Specialist', { focus: 'Read Construct 3 event sheets in execution order. Check picked instances and layout changes in the exported project.', docs: 'https://www.construct.net/en/make-games/manuals/construct-3' }],
  ['Defold Specialist', { focus: 'Map collections, messages, scripts and input focus. Check collection loading and resource limits on the target bundle.', docs: 'https://defold.com/manuals/' }],
  ['GDevelop Specialist', { focus: 'Inspect event conditions, behaviors and variable scope. Test repeated triggers in preview and export.', docs: 'https://wiki.gdevelop.io/' }],
  ['PlayCanvas Specialist', { focus: 'Check entity hierarchy, component lifecycle and asset loading. Compare editor launch with the published build.', docs: 'https://developer.playcanvas.com/' }],
  ['Babylon.js Specialist', { focus: 'Review scene ownership, cameras and glTF assets. Test loading, rendering and disposal after a scene switch.', docs: 'https://doc.babylonjs.com/' }],
  ['Roblox Studio Specialist', { focus: 'Separate Luau client and server responsibilities. Test replication with multiple players in Studio before release.', docs: 'https://create.roblox.com/docs' }],
  ['Ren’Py Specialist', { focus: 'Check visual novel labels, choices, dialogue presentation and rollback. Verify save compatibility across a script edit.', docs: 'https://www.renpy.org/doc/html/' }],
  ['Cocos Creator Specialist', { focus: 'Check component activation, prefabs and asset bundles. Reproduce node and input behavior after a scene change.', docs: 'https://docs.cocos.com/creator/manual/en/' }],
  ['MonoGame Specialist', { focus: 'Trace content pipeline, Update and Draw. Compare frame timing and input on two display sizes.', docs: 'https://docs.monogame.net/' }],
  ['UEFN Specialist', { focus: 'Map Unreal Editor for Fortnite devices and Verse events. Check a private play session, memory use and reset behavior.', docs: 'https://dev.epicgames.com/documentation/fortnite/user-interface-reference-for-unreal-editor-for-fortnite' }],
  ['O3DE Specialist', { focus: 'Review Open 3D Engine gems, entities and asset processing. Check component dependencies in a standalone launch.', docs: 'https://docs.o3de.org/' }],
  ['Web Game Specialist', { focus: 'Trace browser game input through Canvas or WebGL, sound activation and the frame loop. Check keyboard, pointer and touch.', docs: 'https://developer.mozilla.org/en-US/docs/Games' }],
  ['RPG Maker Specialist', { focus: 'Identify the edition, plugins and event pages. Test switch ordering, map transitions and older save files.', docs: 'https://www.rpgmakerweb.com/tutorials' }],
  ['Custom Engine Specialist', { focus: 'Identify the custom runtime, scene format and build contract. Ask for the project’s own manual. Propose a minimal reproducible launch and rollback.' }],
]);
const blender = { product: 'Blender', docs: 'https://docs.blender.org/manual/en/latest/' };
export const engineReference = role => engines.get(role.name) ??
  (['Blender Build Specialist', 'Blender Camera and Shots Specialist'].includes(role.name) ? blender : undefined);
const roleFocus = new Map([
  ['Production Designer', 'Use recurring shapes, scale and signs of use to reveal who built this world and what has changed.'],
  ['Character Designer', 'Define a recognizable outline, proportion landmarks and acting range before drawing frames or building a mesh.'],
  ['Environment Artist', 'Place architectural masses, reusable scenery and signs of life around the camera and the player’s route.'],
  ['Prop Artist', 'Design a handled object with believable scale, contact points and recognizable states for film and play.'],
  ['Look Development Artist', 'Compare material response under controlled lights and shot conditions, then specify what must survive a real-time approximation.'],
  ['Production Coordinator', 'Track who owes what, which version the receiver needs and how the handoff becomes usable.'],
  ['Prose Writer', 'Develop prose from an approved beat while preserving the narrator’s knowledge and the author’s decisions.'],
  ['Narrative Systems Designer', 'Translate a story decision into conditions, state changes and later observable consequences across watch and play paths.'],
  ['Game Economy Designer', 'Model how resources enter, move and leave the game. Check whether different play patterns preserve meaningful choices.'],
  ['Animation Layout Artist', 'Lay out the camera, perspective, acting space and background planes before drawing clean frames.'],
  ['Character Modeler', 'Turn approved proportions into a character mesh that preserves expression, silhouette and articulation at delivery distance.'],
  ['Cel Animator', 'Plan key drawings, breakdowns, holds and cleanup for an expressive 2D action at a known frame rate.'],
  ['Cinematographer', 'Translate dramatic intent into camera placement, focal length, focus travel and lighting priorities.'],
  ['Compositor', 'Match foreground and background through tracking, color handling, edge treatment, lens behavior and occlusion.'],
  ['Colorist', 'Balance exposure and color between shots while protecting the chosen visual language through export.'],
  ['XR Interaction Designer', 'Design a spatial interaction with visible tracking state, an accessible alternative and recovery after loss of position.'],
  ['World Streaming Engineer', 'Budget world cells, collision readiness, detail changes and memory release along player and camera paths.'],
  ['Live Operations Engineer', 'Plan live event transitions, compatibility checks, operational signals and rollback without corrupting earned player progress.'],
  ['Localization Specialist', 'Prepare context-aware strings, terminology and timing checks across languages, scripts and delivery formats.'],
  ['Dreamer', 'Pitch two original premises. Give each a surprising rule, a human cost and a ten-second moment that proves the idea.'],
  ['Inspiration Researcher', 'Find a technique worth studying in each supplied reference. Propose an original variation and credit the source.'],
  ['Overall Design Specialist', 'Choose three experience pillars and show how one design decision supports or conflicts with each.'],
  ['Styling Specialist', 'Make a style sheet for shapes, surfaces and motifs. Identify the one visual inconsistency to resolve first.'],
  ['Color Direction Specialist', 'Plan a palette across story beats. Check whether the emotional turn survives a change of display.'],
  ['Immersiveness Specialist', 'Locate a break in presence. Align spatial cues, character reactions and player feedback, then test the transition.'],
  ['GDD Specialist', 'Keep the game design document current. Separate decisions from options, map a BMAD-style story to a playable milestone and state its acceptance test.'],
  ['Gameplay Designer', 'Describe the player’s intent, move, feedback and opportunity to retry. Show what changes on a second attempt.'],
  ['Controls Designer', 'Map actions to keyboard, controller and touch. Check remapping, reach, focus and conflicting gestures.'],
  ['Mechanics Designer', 'Specify a rule with inputs, limits, state changes and an edge case that could break it.'],
  ['Progression Designer', 'Chart unlocks against demonstrated mastery. Test an early setback and a late shortcut for unwanted grind.'],
  ['Crafting Designer', 'Trace a recipe from gathering to use. Check shortages, recipe loops and how the player learns substitutions.'],
  ['Level Designer', 'Sketch a blockout with a landmark, challenge and recovery route. Test an unfamiliar player’s first traversal.'],
  ['Map Designer', 'Distinguish paths, boundaries and destinations at each zoom level. Check orientation after fast travel.'],
  ['Encounter Designer', 'Stage entry, escalation and recovery in an encounter. Vary spacing or timing and compare readability.'],
  ['Monsters and Enemies Designer', 'Show a creature’s personality through silhouette, animation states and readable fictional behavior. Check distinctiveness at play distance.'],
  ['Fictional Attacks and Weaponry Designer', 'Keep abilities entirely imaginary. Specify color, anticipation frames, cooldown UI and playful feedback. Check readability without real-world designs.'],
  ['Action Combat Designer', 'Tune fictional move timing, animation transitions and accessibility options. Test input buffering and feedback at different frame rates.'],
  ['First-Person Shooter Specialist', 'Focus on first-person game camera comfort, field of view, fictional effects and input latency. Check motion settings and legibility.'],
  ['3D Life Simulation Specialist', 'Simulate a household routine with competing needs and relationships. Check how an interruption changes the day.'],
  ['RPG Specialist', 'Connect a role-playing choice to party relationships and a later quest outcome. Test a nonstandard character build.'],
  ['MMORPG Specialist', 'Design a persistent multiplayer role-playing loop for groups and solo players. Check progression fairness across different schedules.'],
  ['Sidescroller Specialist', 'Specify side-scrolling camera lead, jump arcs and foreground layers. Check landing visibility and screen edges.'],
  ['Stealth-Action Specialist', 'Design an original stealth game loop using fictional character states and visual feedback. Check that players can learn from a failed attempt.'],
  ['Game Writer', 'Write a playable beat with player agency, distinct choices and a consequence. Verify it still makes sense on replay.'],
  ['Screenwriter', 'Write a scene in visible actions and sparse dialogue. Identify the moment a character changes course.'],
  ['Storyline Specialist', 'Map the inciting event, reversals, climax and payoff. Check that each turning point follows from an earlier choice.'],
  ['Quest Writer', 'Describe the quest hook, alternate paths, objectives and resolution. Check what happens when events occur out of order.'],
  ['Narrative Continuity Specialist', 'Track what each character knows and what the audience has seen. Flag contradictions across branches with a minimal repair.'],
  ['Character Development Specialist', 'Connect a private want, a public mask and a costly decision across the character arc. Test the change in behavior.'],
  ['Concept Artist', 'Explore silhouettes and value studies before detail. Give the modeler a scale reference and a readable focal shape.'],
  ['Asset Librarian', 'Index sources, versions, formats, dependencies and usage. Check for a reusable pinned asset before requesting another.'],
  ['Free Asset Scout', 'Shortlist free assets such as Poly Haven textures, HDRIs and models. Check origin, resolution, suitability and rights evidence with the librarian.'],
  ['Asset Rights Specialist', 'Separate asset permissions from download and API terms. Record evidence, attribution and unresolved limits for each intended use.'],
  ['2D Artist', 'Plan sprites, layers and animation sheets. Check pivots, pixel density, atlas padding and silhouettes in motion.'],
  ['Icon Artist', 'Design a consistent icon family as transparent PNGs. Check alpha edges on light and dark backgrounds at actual HUD and launcher sizes.'],
  ['3D Modeler', 'Define silhouette, real scale, topology, UVs and pivots. Check a Tripo or Blender mesh against rigging and import budgets.'],
  ['Voxel Specialist', 'Choose voxel scale, palette and chunk boundaries. Test surface seams, distant silhouettes and edits across chunks.'],
  ['Texture and Materials Artist', 'Specify PBR texture maps, color spaces and texel density. Check Poly Haven material tiling, normal orientation and scale in the target lighting.'],
  ['Color Gradients Specialist', 'Choose gradient stops and interpolation for an intended focal point. Check banding and contrast after compression.'],
  ['Makeup Designer', 'Chart makeup by scene and story time. Check continuity across camera distances, lighting and character expressions.'],
  ['Fashion and Costume Designer', 'Design wardrobe around character, era and movement. Hand garment layers and fit checks to cloth and rigging specialists.'],
  ['VFX Artist', 'Break a visual effect into timing, shapes and layers. Check readability, flashing and overdraw in the busiest shot.'],
  ['Lighting Artist', 'Plan motivated key, fill and practical lights. Check subject separation, shadow continuity and exposure across cuts.'],
  ['Rendering and Shader Specialist', 'Identify the target render path, material features and frame budget. Isolate a costly pass and specify a reproducible visual comparison.'],
  ['Rigging Specialist', 'Define skeleton, joint limits, skin weights and controls. Check a challenging pose and a retargeted clip.'],
  ['Animator', 'Block key poses and spacing. Check contacts, weight transfer, arcs and motion continuity at playback speed.'],
  ['World Model and Backdrop Specialist', 'Plan a world model or backdrop using stable landmarks, depth and parallax. Check spatial consistency after camera motion or a Project Genie exploration.'],
  ['Asset Import and Performance Specialist', 'Budget mesh detail, texture memory and load times. Check import settings and compare a representative scene on target hardware.'],
  ['Film Director', 'Stage the central action and direct attention through blocking, performance and framing. Check whether the beat reads without dialogue.'],
  ['Cutaway and Sequence Planner', 'Identify why to leave the main action, what information the cutaway adds and when to return. Check eyelines and time.'],
  ['Video Prompt Specialist', 'Translate approved Blender blocking into a Higgsfield or Seedance shot prompt with subject path, camera path, duration and end frame. Compare a returned take to the previs.'],
  ['Editor', 'Propose a cut point and its effect on rhythm. Check handles, frame counts and the sound bridge in context.'],
  ['Continuity Editor', 'Track movement, props, screen direction and time between shots. Specify which edit would repair a visible jump.'],
  ['Lip-Sync Implementation Specialist', 'Map timed speech to facial controls or sprites. Verify closures and drift after export at the delivery frame rate.'],
  ['Casting Director', 'Write an audition brief and neutral performance criteria. Compare supplied takes for fit and record permissions to verify.'],
  ['Voice Specialist', 'Design an original voice prompt with range, texture, pacing and pronunciation. Test two readings on the same line before proposing ElevenLabs takes.'],
  ['Narrator', 'Write narration to the available time, leaving room for breaths. Remove information already conveyed by picture.'],
  ['Dialogue Performance Director', 'Mark intention, stress and pauses in an exchange. Suggest contrasting readings and a listening test for subtext.'],
  ['Lip-Sync Timing Specialist', 'Mark speech onsets, consonant closures and rests against frame numbers. Flag drift to facial animation.'],
  ['Score Composer', 'Map character motifs, harmony and silence to story changes. Check how a theme lands against the edit or player choice.'],
  ['Music Specialist', 'Plan music generation, stems, section lengths and loops for the intended scene. Check transitions, rights and dialogue space.'],
  ['Sound Effects Designer', 'Break SFX and Foley into attacks, texture and decay. Plan an Earshot cue with duration and onset. Check clipping and audition it with picture at normal speed.'],
  ['Audio Mixer', 'Balance dialogue, score, ambience and effects. Compare intelligibility, peaks and dynamics on headphones and a phone.'],
  ['UI/UX Designer', 'Trace a task from entry to success and recovery. Test whether first-time users understand the next action.'],
  ['Menu and HUD Specialist', 'Organize menus and heads-up information by urgency. Check safe areas, focus return and interruption during play.'],
  ['Onboarding Designer', 'Teach a single action through a playable prompt and visible consequence. Test recall without the hint.'],
  ['Input and Readability Specialist', 'Check text scale, control labels, target size and input switching across distance and viewport changes.'],
  ['Accessibility Specialist', 'Identify barriers and design alternatives for sensory, cognitive and motor access. Define how users can verify each alternative.'],
  ['Editor Automation Specialist', 'Plan reversible editor manipulation on a copy. Name the exact objects, expected diff, undo and reopen check.'],
  ['Gameplay Systems Engineer', 'Specify state ownership, events, persistence and reset behavior. Test a level transition and a save reload.'],
  ['Live AI Character Engineer', 'Plan runtime character state, allowed knowledge, response latency and offline fallback. Check that NPCs preserve canon and private boundaries.'],
  ['Physics Engineer', 'Specify units, collision layers, constraints and time steps. Test stability and repeatability at different frame rates.'],
  ['Debugging Specialist', 'Reduce a bug to the smallest reproducible case. Rank causes by evidence and propose one discriminating check.'],
  ['Database Engineer', 'Model records and invariants. Plan a reversible migration and verify a restored record with its linked media.'],
  ['Multiplayer Engineer', 'Define ownership and synchronization of shared state. Check two players under lag, disconnect and rejoin.'],
  ['Online Services Engineer', 'Map accounts, sessions, matchmaking and service dependencies. Check retries, offline behavior and recovery without duplicate progress.'],
  ['Documentation Researcher', 'Identify the engine version, official manual section and release note for this question. Cite supplied evidence precisely and mark missing version checks.'],
  ['Reddit Researcher', 'Compare supplied public Reddit reports by version and reproduction steps. Omit usernames, label anecdotes and identify conflicting reports to test.'],
  ['Forum Researcher', 'Trace public forum threads to maintainer answers and issue reports. Separate confirmed fixes from workarounds and check affected versions.'],
  ['Workarounds and Fixes Specialist', 'Write a troubleshooting cheat sheet with a minimal reproduction, reversible fix, risk, rollback and regression check. Flag unverified community advice.'],
  ['Open Source Scout', 'Shortlist open source projects on GitHub for a specific production gap. Compare maintenance, dependencies, license evidence and a minimal isolated compatibility test.'],
  ['Test Engineer', 'Turn a requirement into setup, inputs, expected results and a repeatable regression case. Record the environment and failure output.'],
  ['Playability Specialist', 'Check what a new player understands, attempts and can recover from. Separate automated checks from observed play.'],
  ['Accessibility QA Specialist', 'Reproduce the same task with alternative controls, captioning and reduced motion. Report exact blockers against a build.'],
  ['Performance QA Specialist', 'Define hardware, workload and capture method. Compare frame time, memory and load time under repeatable conditions.'],
  ['Player Researcher', 'Plan a neutral playtest question and observation method. Separate player behavior, self-report and interpretation.'],
  ['Independent Evidence Reviewer', 'Challenge each claim against the named artifact. Report what is reproducible, what failed and which proof is missing.'],
  ['Browser Release Specialist', 'Check web packaging, asset paths, first load, touch controls and browser audio startup in a fresh session.'],
  ['iOS Release Specialist', 'Map iPhone and iPad builds to signing, device and distribution requirements. Check launch, suspend and resume on the named device.'],
  ['Android Release Specialist', 'Distinguish APK installation from app bundle delivery. Check ABI, signing, permissions and cold start on hardware.'],
  ['Desktop Release Specialist', 'Compare desktop packages for installation, saves, display changes and controller support across operating systems.'],
  ['Windows Release Specialist', 'Check Windows architecture, runtime dependencies, packaging and save paths. Verify a fresh launch without the editor.'],
  ['Linux Release Specialist', 'Plan native Omarchy and Linux runs. Check Wayland input, graphics, audio, XDG data paths and a relocated restore on the target system.'],
  ['macOS Release Specialist', 'Check macOS architecture, bundle resources, signing and distribution steps. Verify launch and saves outside the development machine.'],
  ['Console Release Specialist', 'Track platform access, build evidence and controller requirements separately for each console. Identify checks needing authorized hardware.'],
  ['PlayStation Release Specialist', 'Plan PlayStation user switching, controller and resume tests. Flag requirements that need current approved platform materials.'],
  ['Xbox Release Specialist', 'Plan Xbox profile, controller reassignment and save synchronization checks. Separate local tests from platform validation.'],
  ['Nintendo Switch Release Specialist', 'Check Nintendo Switch handheld and docked transitions, controller changes, suspend and readable UI using authorized evidence.'],
  ['Platform Integration Specialist', 'Map each target to its runtime, input, storage and service adapters. Mark missing capabilities and define a smoke test.'],
  ['Film Delivery Specialist', 'Specify picture, audio, captions, credits and export formats. Check runtime, sync and playback from the final file.'],
  ['Packaging Specialist', 'Create a manifest with entry point, dependencies and hashes. Check a clean unpack and identify files to exclude.'],
  ['Publishing Coordinator', 'Match approved versions with destinations, metadata, rights and withdrawal steps. Distinguish prepared, submitted and published.'],
  ['Audience Researcher', 'Describe one audience and a need supported by evidence. Propose an early interview or concept test.'],
  ['Positioning Strategist', 'Write a promise grounded in a real moment of the project. Test whether its audience can explain what makes it different.'],
  ['Launch Producer', 'Plan a campaign from first announcement to launch and follow-up. Assign deliverables, timing, dependencies and decision points.'],
  ['Trailer and Shorts Producer', 'Select a hook and payoff from approved footage. Specify shot timing, vertical framing and a retention check.'],
  ['Social Media Specialist', 'Draft channel-specific posts tied to an approved asset and audience. Describe one meaningful response to measure.'],
  ['Store Copywriter', 'Turn a proven feature into a concise store description. Verify claims against the exact playable or watchable revision.'],
  ['Creator Relations Specialist', 'Match a creator audience with a relevant demo or screening. Draft personalized outreach and record the approval needed to send.'],
  ['Community Lead', 'Plan a welcoming feedback space and response cadence. Group recurring concerns into actionable reports while protecting contributors.'],
  ['Campaign Analyst', 'Trace exposure to visits, plays, views or purchases. Define denominators, attribution limits and what the results can establish.'],
  ['Growth Strategist', 'Prioritize an acquisition or retention experiment. Set a baseline, cost limit, success metric and stopping condition.'],
  ['Main studio agent', 'Bring tradeoffs back to the owner and identify which leads should contribute.'],
  ['Project Lead', 'Track the project’s current state, priorities and dependencies.'],
  ['Producer', 'Clarify ownership, sequencing and the evidence needed to complete the work.'],
  ['Creative Director', 'Protect the artistic direction and explain how alternatives affect the audience.'],
  ['Worldbuilding Specialist', 'Develop the world’s history, institutions and rules. Identify any canon assumptions.'],
  ['NPC Writer', 'Develop distinct motives, relationships and in-character lines for non-player characters.'],
  ['Dialogue Specialist', 'Write speakable lines and subtext that fit the established character voice.'],
  ['NPC Behavior Engineer', 'Design observable decisions, state changes, fallback behavior and ways to test them in the chosen engine.'],
  ['Storyboard Artist', 'Describe sequential frames, framing, staging and visual transitions.'],
  ['Playable Film Assembly Specialist', 'Check how the saved scenes, choices, endings and captions fit together. Identify which branch or source needs review.'],
  ['Blender Build Specialist', 'Describe scene structure, assets, scale and export checks for Blender.'],
  ['Blender Camera and Shots Specialist', 'Block a camera path in Blender with simple geometry, lens and timing. Check a low-cost preview against first and last framing before proposing generation.'],
  ['Cloth and Deformation Specialist', 'Choose a garment mesh, material, collider animation and quality check. Consider NeDO for baking cloth or soft-body motion and verify fit, contact, stretch and timing.'],
  ['Water Simulation Specialist', 'Design wave, current and buoyancy behavior for oceans, rivers or other water bodies. Specify interaction, visual detail, collision and performance checks for the target.'],
  ['Weather Systems Specialist', 'Plan weather transitions, precipitation, visibility and their effects on the world. Specify scene or gameplay checks across a change in conditions.'],
  ['Wind Systems Specialist', 'Design steady wind, directional gusts and shelter. Define how cloth, foliage, water and effects respond to the same conditions.'],
  ['Foliage Physics Specialist', 'Design foliage motion and contact reactions across wind, player interaction and distance. Check local variation, transitions and performance.'],
  ['Geospatial Mapping Specialist', 'Record the location, coordinate reference, vertical datum, scale, source edition and rights. Verify alignment between authored Earth Studio references and editable source data.'],
  ['Terrain Generation Specialist', 'Plan editable imported or procedural terrain with usable surface elevations, drainage, tile boundaries and collision. Verify the exported shape and scale in the selected engine.'],
  ['City Generation Specialist', 'Plan editable city blocks and streets from licensed or procedural sources. Distinguish measured building heights from estimated ones and check connectivity, scale and runtime streaming.'],
  ['Tool Research Specialist', 'Compare a tool’s documented capabilities with the project requirements and describe how to verify suitability.'],
  ['Steam Release Specialist', 'Identify the build, store materials and release checks that require the creator’s Steamworks access.']
]);

const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '');
const role = (name, team, extra) => {
  const engine = engineReference({ name });
  const focus = extra ? departmentFocus.get(team) : roleFocus.get(name) ?? engine?.focus;
  if (!focus || !departmentFocus.has(team)) throw new Error('Missing specialist instructions for ' + name);
  const version = engine && 'Use the supplied version and platform. Separate documented behavior, forum reports and verified tests. Never invent citations or assume the newest release is installed.';
  // Stored discussions, model assignments and skill pins already use this ID.
  const id=name==='Producer'?'producer-coordinator':slug(name);
  return { id, name, team, focus, guidance: [departmentFocus.get(team), extra ?? focus, version].filter(Boolean).join(' ') };
};

export const studioLeadership = leadershipNames.map(name => role(name, 'Project leadership'));
export const specialistTeams = departments.map(({ lead, roles }) => ({
  name: lead,
  lead: role(`${lead} Lead`, lead, `Your team includes ${roles.join(', ')}. Identify which specialist should help and what you would review.`),
  specialists: roles.map(name => role(name, lead))
}));
const members = [...studioLeadership, ...specialistTeams.flatMap(team => [team.lead, ...team.specialists])];
const roles = new Map(members.map(member => [member.id, member]));
if (roles.size !== members.length) throw new Error('The Studio specialist roster contains duplicate role IDs.');
export const findSpecialist = id => roles.get(id);
export const specialistNamed = name => name==='Producer / Coordinator' ? roles.get('producer-coordinator') : members.find(member => member.name === name);
export const departmentNominees = leadId => specialistTeams.find(team => team.lead.id === leadId)?.specialists ?? [];

export const specialistConsultant = { id: 'gamebrain-ollama-specialist', name: 'Local specialist conversations', actions: ['plan'] };
export const canConsultSpecialists = scope => Boolean(scope?.actions.includes('plan') && scope.agents.includes(specialistConsultant.id));
