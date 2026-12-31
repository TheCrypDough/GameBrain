import {styleTeams} from './style-teams.mjs';
import {assignments as shotAssignments} from '../bloodshot/shot-roles.mjs';
import {genreTeams} from './genre-teams.mjs';
import {paintedCameraJobs} from './crafts/finish.mjs';
import {postMix} from './crafts/performance.mjs';
import {payoffJobs} from '../figure/payoff-roles.mjs';
import {insideJobs} from '../figure/inside-roles.mjs';
import {intercutJobs} from '../levels/intercut-roles.mjs';
import {meeting} from './meeting-roles.mjs';
import {productions} from '../look/passes.mjs';
import {fittingJobs} from '../figure/wardrobe.mjs';
import {engineReference,findSpecialist,specialistTeams} from '../specialist-roster.mjs';

// Jobs are deliberately short. Together they must fit one inspectable Canvas
// message. Every handoff has a receiver and a way to challenge the result.
export const workflows=new Map();
function add(key,group,tool,terms,{title,lead,goal,test,jobs}){
  if(workflows.has(key))throw new Error('Duplicate workflow '+key);
  workflows.set(key,{key,group,tool,terms,title,lead,goal,test,jobs});
}

function job(key,group,tool,terms,title,lead,goal,test,jobs){
  add(key,group,tool,terms,{title,lead,goal,test,jobs});
}

add('meeting','Start','canvas','department heads leadership conference roundtable',meeting);

job('spark','Start','story-lab/moment','idea brainstorm inspiration dreamer beginner start concept direction',
  'Explore an idea','main-studio-agent',
  'Find two directions for the idea and a small first experiment that can distinguish them.',
  'Can the creator choose by watching or trying something, even without final art?',
  [
    ['dreamer','Pitch two different audience experiences in one sentence each.'],
    ['inspiration-researcher','Choose a principle to study for each. Separate known sources from research leads.'],
    ['creative-director','Name the promise of each choice and a detail that would make it unmistakable.'],
    ['producer-coordinator','Compare the effort and dependencies of the two smallest trials.'],
    ['project-lead','Offer the next decision, a concrete first task and the reason to try it.']
  ]);

job('design','Start','game-design','gdd bmad game design document core loop gameplay rules game mechanic mechanics prototype',
  'Write the first game design document','game-systems-lead',
  'Make the core loop concrete enough to play on paper.',
  'Trace an attempt, a failure, a retry and a change in strategy without adding a rule.',
  [
    ['gameplay-designer','Give the player an objective, an action and visible feedback.'],
    ['mechanics-designer','Specify the rules, starting values and one edge case.'],
    ['controls-designer','Map the action to an input and specify how to undo or retry.'],
    ['gdd-specialist','Write a mini GDD with assumptions, open decisions and an acceptance check.'],
    ['playability-specialist','Play through the written rules and report the first ambiguous move.']
  ]);

job('fiction','Write','manuscript','novel writing prose author narrator book chapter character development arc',
  'Develop a chapter','narrative-worlds-lead',
  'Make a character want something specific and leave the scene changed.',
  'Read only the first and last paragraphs. Is the change earned and within the viewpoint?',
  [
    ['character-development-specialist','Give the character a contradiction, an immediate want and a cost.'],
    ['storyline-specialist','Offer two turns that expose the contradiction. Mark each as a proposal.'],
    ['prose-writer','Try the opening, turning point and closing image from one point of view.'],
    ['narrative-continuity-specialist','List new facts for the author to decide, separate from approved facts.']
  ]);

job('lore','Write','bible','worldbuilding lore history story bible cultures world rules factions society',
  'Build the rules of a world','narrative-worlds-lead',
  'Connect a physical constraint to a custom, a conflict and a choice.',
  'Test the rule on a stranger and a resident. Flag contradictions before adding lore.',
  [
    ['worldbuilding-specialist','Offer one rule, two customs that follow and someone who benefits.'],
    ['game-writer','Reveal the rule through something the player does or discovers.'],
    ['immersiveness-specialist','Convey the custom in a repeated behavior, object or sound.'],
    ['narrative-continuity-specialist','Track what each character can know. Separate proposals from decisions.']
  ]);

job('npcreply','Play','levels','npc dialogue roleplaying game character face replies expression ally keeper after refusing recruitment',
  'Direct a quest conversation','narrative-worlds-lead',
  'Write and act nine replies for the keeper and ally in a playable quest.',
  'Refuse, reconsider and recruit. Compare the keeper’s expression on both returns.',
  [
    ['npc-writer','Write the offer, refusal, acceptance and return with the relic.'],
    ['dialogue-specialist','Give the ally a voice before and after joining.'],
    ['narrative-systems-designer','Write a different keeper reply for each outcome.'],
    ['facial-animator','Direct the keeper’s face from offer to decision.'],
    ['character-development-specialist','Let the ally’s face reveal a change of heart.'],
    ['film-director','Choose the two return expressions. Explain their subtext.']
  ]);

job('quest','Play','levels','role playing roleplaying rpg quest mission npc branching choices companions party',
  'Write a branching RPG quest','narrative-worlds-lead',
  'Connect a character’s demand to a decision with a delayed cost.',
  'Try refusal, early completion and a return visit. Check the reward and the next line.',
  [
    ['rpg-specialist','Set the tool price and ally cost. Compare the two classes.'],
    ['quest-writer','Write the keeper’s offer, response to refusal and two playable choices.'],
    ['npc-writer','Write the keeper’s response on return from each outcome.'],
    ['narrative-systems-designer','Choose the visible change. Show the later effect of each outcome at the exit.'],
    ['progression-designer','Set each reward and the exit requirement. Check a repeat visit.']
  ]);

job('companion','Cast','characters','companion follow return npc promise behavior meeting errand character visit',
  'Direct a playable NPC','narrative-worlds-lead',
  'Turn a choice into a visible response and a rule the player can learn.',
  'Try a refusal, interruption and second visit. Can you tell what changed?',
  [
    ['gameplay-designer','Decide what the player must do to keep a promise.'],
    ['npc-behavior-engineer','Choose the visible response on return and room to walk together.'],
    ['live-ai-character-engineer','Choose when to forget a promise. Do not retain personal information.'],
    ['animator','Give the greeting and the refusal a physical contrast.'],
    ['controls-designer','Decide who starts talking and how a companion catches up.']
  ]);

job('characters','Cast','characters','npc npcs live ai character dialogue conversation behavior behaviour memory companion',
  'Give an NPC a voice and memory','narrative-worlds-lead',
  'Create a character who can react to the player and stay inside the rules of the world.',
  'Ask for a secret, interrupt an answer, then reconnect offline. Inspect which facts survive.',
  [
    ['npc-writer','Define what the character wants, knows, conceals and cannot know.'],
    ['dialogue-specialist','Write a greeting, a refusal and a changed response after a promise.'],
    ['npc-behavior-engineer','Map goals and observations to behavior states and interrupt rules.'],
    ['live-ai-character-engineer','Define allowed memories, a deterministic fallback and a private-data boundary.'],
    ['test-engineer','Challenge the boundary and compare the offline and live outcomes.']
  ]);

job('systems','Play','systems','crafting gathering recipes loot crafting progression resources crafting economy inventory',
  'Balance crafting and progression','game-systems-lead',
  'Make a playable upgrade loop with a reason to choose between recycling and finishing.',
  'Check storage, recovery after recycling and the XP earned along the shortest route.',
  [
    ['crafting-designer','Name the material, part and final item. Choose the cost of refining and finishing each one.'],
    ['game-economy-designer','Set starting material, gathering yield, capacity and the return for recycling a part.'],
    ['progression-designer','Award XP for refining a part. Choose when finishing unlocks and how many finished items win.'],
    ['gameplay-systems-engineer','Name this playtest. Choose starting parts and storage. Specify an inventory edge case.']
  ]);

job('combat','Play','game-design','monsters enemies enemy attacks weaponry weapons action combat melee boss encounter',
  'Design a readable combat encounter','game-systems-lead',
  // Leave space for a full creator brief and the designer's encounter beats.
  'Teach the guard timing.',
  'Can a beginner block on mute?',
  [
    ['monsters-and-enemies-designer','Choose a creature and signal color. Describe its warning behavior in the playable encounter.'],
    ['fictional-attacks-and-weaponry-designer','Set the warning and active frames for a fictional lane attack at 60 frames per second.'],
    ['action-combat-designer','Set a guard window and a counter recovery at 60 frames per second. Explain the cost of a miss.'],
    ['animator','Choose an anticipation pose for the creature and direct the release at contact.'],
    ['encounter-designer','Choose the lane pattern and counters to win. Teach a safe introduction before the variation.'],
    ['sound-effects-designer','Choose a sound for the first frame a guard can work. Explain how a player can learn it with and without sound.']
  ]);

const genre=key=>genreTeams.find(row=>row.key===key);

job('squad','Play','game-design',genre('squad').terms.join(' '),
  genre('squad').title,'game-systems-lead',
  'Carry an order from selection to arrival, including a blocked route and a change of mind.',
  genre('squad').check,
  [
    ['real-time-strategy-specialist','Assign arrival slots, order priority and a way to regroup after a detour.'],
    ['controls-designer','Set selection, queue, cancel and redirect inputs for this order.'],
    ['npc-behavior-engineer','Specify waiting, rerouting and arrival for one straggler.'],
    ['menu-and-hud-specialist','Show selection, target and blocked state without relying on color alone.'],
    ['playability-specialist','Plan a trial that distinguishes a stalled unit from an unclear command.']
  ]);

job('tactics','Play','game-design',genre('tactics').terms.join(' '),
  genre('tactics').title,'game-systems-lead',
  'Make one turn readable before the player commits to movement or an action.',
  genre('tactics').check,
  [
    ['turn-based-tactics-specialist','Mark the turn budget, a safe and a risky move, and an enemy warning.'],
    ['encounter-designer','Sequence the objective, warning, commitment and enemy response.'],
    ['mechanics-designer','Resolve a blocked square, an exact spend and a wait.'],
    ['menu-and-hud-specialist','Show reach, danger, remaining points and cancel before confirmation.'],
    ['test-engineer','Trace legal and illegal moves, including the last action of a turn.']
  ]);

job('puzzle','Play','game-design',genre('puzzle').terms.join(' '),
  genre('puzzle').title,'game-systems-lead',
  'Show how the player learns a rule, recovers from a mistake and reaches a verifiable goal.',
  genre('puzzle').check,
  [
    ['puzzle-designer','Supply the rule, a valid solution trace and one reversible mistake.'],
    ['gameplay-systems-engineer','Describe the board state, legal transitions and atomic undo.'],
    ['onboarding-designer','Teach the first relationship with two hints. Keep the solution private.'],
    ['level-designer','Stage the start, teach one rule and reserve a reset path.'],
    ['test-engineer','Test the solution, an illegal move, undo and a fresh reset.']
  ]);

job('survival','Play','systems',genre('survival').terms.join(' '),
  genre('survival').title,'game-systems-lead',
  'Give the player time to act on a shortage and a way back after a missed pickup.',
  genre('survival').check,
  [
    ['survival-game-specialist','Set the warning, stock ledger and last viable route to safety.'],
    ['crafting-designer','Choose a recipe for recovery and a fallback when one ingredient is absent.'],
    ['game-economy-designer','Tally sources and sinks through the two spending choices.'],
    ['gameplay-systems-engineer','Order a loss, recovery and reload without a double charge.'],
    ['test-engineer','Plan one save before a loss and another immediately after.']
  ]);

job('runmap','Play','game-design',genre('runmap').terms.join(' '),
  genre('runmap').title,'game-systems-lead',
  'Generate a viable route and keep run rewards distinct from permanent changes.',
  genre('runmap').check,
  [
    ['roguelike-specialist','Name a reproducible run, protect a required route and separate restart from resume.'],
    ['level-designer','Place a guaranteed route, an optional reward and a bounded fallback.'],
    ['progression-designer','Choose one run reward and one persistent unlock. Cap repeat farming.'],
    ['database-engineer','Separate run state, checkpoint position and durable rewards.'],
    ['gameplay-systems-engineer','Reproduce the next decision across a reload or defeat.']
  ]);

job('racing','Play','game-design',genre('racing').terms.join(' '),
  genre('racing').title,'game-systems-lead',
  'Connect handling, steering, a camera cue and a reliable checkpoint decision.',
  genre('racing').check,
  [
    ['racing-game-specialist','Give the racing line, a one-variable comparison and a safe checkpoint reset.'],
    ['physics-engineer','Specify the test vehicle, surface and one controlled handling change.'],
    ['controls-designer','Map steering, brake and reset. Handle a held input at respawn.'],
    ['cinematographer','Place the camera where the braking cue and exit remain legible.'],
    ['gameplay-systems-engineer','Implement one-way gates, timer behavior and a last-valid reset pose.']
  ]);

job('shooter','Play','levels','fps first person shooter shooting aim camera recoil crosshair controller',
  'Build a first-person beacon course','game-systems-lead',
  'Connect player input to aim, movement and readable game feedback.',
  'Repeat a moving-target drill with pointer and stick, with camera shake disabled.',
  [
    ['first-person-shooter-specialist','Set movement, viewing angle and beacon drift. Teach the player how to line up a light pulse.'],
    ['controls-designer','Set turn speed and stick response for a moving target drill.'],
    ['fictional-attacks-and-weaponry-designer','Choose the light projector recharge and explain what to do after missing.'],
    ['menu-and-hud-specialist','Choose an aim mark and indicators. Check readiness without relying on color.'],
    ['accessibility-specialist','Choose a camera comfort setting and an alternative control setup.']
  ]);

job('life','Play','levels','3d sims life simulation life sim relationships schedule household daily routines social needs',
  'Simulate everyday lives','game-systems-lead',
  'Let a relationship and a daily need compete for the same hour.',
  'Advance time through a missed meeting, save and reload. Check both people’s schedules.',
  [
    ['3d-life-simulation-specialist','Select two routines and a meeting hour. Explain the conflict and recovery.'],
    ['npc-behavior-engineer','Choose a room reservation rule, a delay after missing a meeting and an interruption.'],
    ['character-development-specialist','Choose how A and B each respond when they miss an appointment.'],
    ['database-engineer','Set the rewind interval and give a specific check for replayed occupancy after loading.']
  ]);

job('duet','Visuals','cels','duet two drawn actors animated pair handoff prop partner reaction close-up',
  'Animate two performers','cinematics-editorial-lead',
  'Show a change between two characters without words. Pass the actual gestures to the editor.',
  'Watch the hand, then the other face. Does the cut reveal the response at the right time?',
  [
    ['film-director','Stage the change. Decide when the action turns and who holds any object.'],
    ['casting-director','Assign the two roles in order.'],
    ['color-gradients-specialist','Separate the figures from the background.'],
    ['cel-animator','Time the first performance with a short exposure sheet.'],
    ['animator','Answer the first performer with a timed reaction.'],
    ['editor','Choose who is on screen before, during and after the turn.']
  ]);
job('sprites','Play','levels','playable drawing hero player sprites run cycle takeoff landing',
  'Draw a playable character','art-assets-lead',
  'Make an original player readable at game size. Direct four actions for the same character.',
  'Watch the feet when leaving a ledge. Can you tell rising from falling at a glance?',
  [
    ['character-development-specialist','Choose the expression and state what drives this player.'],
    ['concept-artist','Give the character a recognizable silhouette.'],
    ['color-gradients-specialist','Choose a palette that separates the actor from the level.'],
    ['cel-animator','Show the character waiting for input.'],
    ['sidescroller-specialist','Set the run rhythm and the shape of takeoff.'],
    ['playability-specialist','Choose a readable falling pose and specify a landing test.']
  ]);

job('scroll','Play','levels','platformer sidescroller side scrolling side scroller jumps 2d platform game',
  'Build a side-scrolling level','game-systems-lead',
  'Teach a movement rule with a safe landing before testing it under pressure.',
  'Try the shortest and longest jumps, miss a moving platform and resume from a checkpoint.',
  [
    ['sidescroller-specialist','Choose running speed and camera lead. Teach a landing and recovery.'],
    ['physics-engineer','Choose jump height and time to the peak. Propose a collision check.'],
    ['level-designer','Choose the route, checkpoint density and landscape. Give a navigation cue.'],
    ['controls-designer','Choose late and buffered jump windows. Give a two-thumb test.']
  ]);

job('stealth','Play','levels','stealth action infiltration sneak patrol detection alert cover line of sight',
  'Build a stealth infiltration','game-systems-lead',
  'Make a patrol route that supports a quiet crossing and a recoverable mistake.',
  'Cross unseen, trigger suspicion, break sight and repeat. Check that every change has a cue.',
  [
    ['stealth-action-specialist','Set the time to spot the courier and how long to search. Explain the warning and recovery.'],
    ['map-designer','Choose a floor plan and patrol count. Describe a quiet route through cover to the exit.'],
    ['npc-behavior-engineer','Choose patrol speed, sight distance and cone width. Propose a false alarm test.'],
    ['sound-effects-designer','Set the audible radius of running and a warning sound. Explain the visual equivalent.']
  ]);

job('online','Play','workbench','mmorpg multiplayer online co op coop multiplayer servers network database persistent world party',
  'Keep a shared world consistent','engineering-lead',
  'Follow a party through a shared event and a disconnect without losing or duplicating progress.',
  'Replay the last action after reconnect. Compare both clients, the server and the stored reward.',
  [
    ['mmorpg-specialist','Choose how many people play, what each hero carries and what late arrivals see.'],
    ['multiplayer-engineer','Set the trading distance and tie-break rule. Explain how to correct conflicting choices.'],
    ['online-services-engineer','Choose how long to hold a disconnected seat and give a safe way back.'],
    ['database-engineer','Set the visible journal length. Define a durable event identity, commit boundary and safe retry.'],
    ['test-engineer','Choose a rehearsal and compare what two players see after it.']
  ]);

job('flyover','Film','landscape','camera move flight aerial flyover framing establish terrain landscape film reveal drone camera',
  'Film a landscape','cinematics-editorial-lead',
  'Propose one editable camera move for a stop in a playable world.',
  'Preview the opening, middle and final frame. Is the subject readable and the exit clear?',
  [
    ['film-director','Name the dramatic beat and choose the stop that anchors it.'],
    ['storyboard-artist','Stage the target against the horizon and choose a viewing direction.'],
    ['cinematographer','Frame the first and last image with a motivated lens choice.'],
    ['blender-camera-and-shots-specialist','Choose one move and its timing curve. Flag a clearance check.'],
    ['editor','Choose the shot length and a moment to cut or return control.']
  ]);

job('habitat','Worlds','landscape','3d landscape coast mountain ridge storm wind trees sea foliage terrain tide hills',
  'Direct a 3D landscape','environment-simulation-lead',
  'Shape a 512 m exterior, its light and a 16-second weather change.',
  'Compare Above and Low. Can you still read the route at the worst moment?',
  [
    ['terrain-generation-specialist','Choose the landform, spacing and elevation range.'],
    ['weather-systems-specialist','Direct light and visibility through the take.'],
    ['wind-systems-specialist','Give the air a force and a heading.'],
    ['water-simulation-specialist','Stage the shoreline, surface and current.'],
    ['foliage-physics-specialist','Protect the view with open ground or a moving canopy.']
  ]);

job('voxel','Worlds','levels','voxel blocks procedural terrain destructible chunks meshing island trail',
  'Make an editable voxel world','environment-simulation-lead',
  'Change a block on a boundary and preserve the edit across travel and reload.',
  'Edit the corner of four chunks, leave, then return. Check seams, collision and persistence.',
  [
    ['voxel-specialist','Choose the trail and arch materials, then test a block edit at a chunk corner.'],
    ['terrain-generation-specialist','Choose a seed, season, relief and tree density. Identify a sight line from the trail.'],
    ['world-streaming-engineer','Choose a follow distance and mesh budget. Check loaded chunks when doubling back.'],
    ['physics-engineer','Set jump height and maximum drop. Check both an open and a blocked landing.']
  ]);

job('sourcing','Visuals','content/materials','assets free assets poly haven textures materials licensing stock rights library',
  'Source reusable assets','art-assets-lead',
  'Find a usable asset and keep a record of where it came from and what it permits.',
  'Open the source, verify the exact license and import a copy. Hold anything uncertain.',
  [
    ['concept-artist','State the silhouette, dimensions and surface cues that matter.'],
    ['free-asset-scout','Offer search terms and candidate sources. Identify anything still unverified.'],
    ['asset-rights-specialist','List required license evidence, attribution and restrictions for this use.'],
    ['asset-librarian','Specify a source record, version and a link to the working copy.'],
    ['asset-import-and-performance-specialist','Check scale, orientation, texture sizes and runtime cost on import.']
  ]);

job('payoff','Write','branching-film','branching film earlier decision payoff memory consequences narrative callback reunion returning paths motivation',
  'Bring an earlier choice back','narrative-worlds-lead',
  'Make an earlier action matter when two paths meet. Keep the question and results playable.',
  'Watch and skip both openings. Can you tell which choice mattered from what the character experiences?',payoffJobs);
job('takeover','Film','film-stage','playable film interactive cinema decision choice choose your own adventure acting handover control branching shot',
  'Direct a playable scene','cinematics-editorial-lead',
  'Give the audience two distinct actions and put the consequence of each on screen.',
  'Try both actions after watching the opening and after skipping it. Can you tell what changed?',insideJobs);
job('intercut','Film','levels','cutscene interactive cutaway trigger cutscenes scene interruption',
  'Choose when to cut from play to film','cinematics-editorial-lead',
  'A and B are player actions that could trigger the same scene. Name the action in your reasoning.',
  'Skip is a playback button. Can the player act after watching or skipping?',intercutJobs);

job('board','Film','content/storyboards','movie short film storyboard storyboarding animatic video cutaways editing directing shot list film director',
  'Storyboard a short film','cinematics-editorial-lead',
  'Turn a dramatic change into a shootable sequence with an edit that works in silence.',
  'Read the frames without the script. Can the viewer tell what changed and where to look?',
  [
    ['screenwriter','Distill the action to a setup, a turn and a consequence.'],
    ['film-director','Choose whose experience governs the sequence and the moment to reveal new information.'],
    ['storyboard-artist','Describe opening and closing frames, action and duration for each shot.'],
    ['cutaway-and-sequence-planner','Provide one insert that can bridge a change in timing.'],
    ['editor','Give a cut order and total frame count. Check the eyelines across the insert.']
  ]);

job('take','Film','content/higgsfield','video prompt ai video higgsfield google flow take continuity camera prompts clip',
  'Direct a generated video take','cinematics-editorial-lead',
  'Write a controllable take with a clean entrance and exit for the editor.',
  'Compare first and last frames to adjacent shots. Flag missing rights or changed identity.',
  [
    ['film-director','Name the subject’s action and the one beat that cannot change.'],
    ['cinematographer','Define viewpoint, light and one motivated camera move.'],
    ['video-prompt-specialist','Write the take with explicit start, motion, duration and stop conditions.'],
    ['continuity-editor','List the details to compare across takes and an edit if one drifts.']
  ]);

job('scouting','Film','film-stage','location scouting exterior landscape outdoor actors coast blocking view',
  'Scout a location for the cast','cinematics-editorial-lead',
  'Put the cast at one route stop. Use the survey if present. Frame the selected shot.',
  'Compare the same frame, then watch the next cut. Can you read the performance against the horizon?',
  [
    ['geospatial-mapping-specialist','Pick a route stop with space for the performance.'],
    ['world-model-and-backdrop-specialist','Turn the set to place the horizon behind the cast.'],
    ['lighting-artist','Separate the cast from the sky throughout the scene.'],
    ['animation-layout-artist','Compose the shot around a readable gesture.'],
    ['cinematographer','Decide how much of the environment stays in focus.'],
    ['blender-camera-and-shots-specialist','Keep the subject clear as the camera moves.']
  ]);
job('soundpost','Sound','content/sounds/edit','sound editorial supervise spot dialogue cleanup room tone adr foley footsteps props spatial audio positional occlusion mono mix',
  'Edit dialogue, Foley and spatial sound','audio-performance-lead',
  'Protect the performance while the listener moves from a cut into play.',
  'Listen at the cut, through a player turn and in mono. Then mute. Can you still identify the event?',
  [
    ['supervising-sound-editor','Spot the sound that tells the story. Reserve space for a line or silence.'],
    ['dialogue-editor','Keep the original performance and repair one risky join.'],
    ['adr-supervisor','Prepare a pickup only if the original cannot carry the intended words.'],
    ['foley-artist','Perform a contact and a release. Keep them distinct from speech.'],
    ['spatial-audio-designer','Place that action for a camera cut and a turn in play. Include a silent cue.'],
    ['audio-mixer',postMix]
  ]);

job('soundscape','Sound','film-stage','sound effect soundscape foley step wind weather rain latch footsteps impact ambience mix sound cue',
  'Place a sound cue in the scene','audio-performance-lead',
  'Give one moment a new effect. Use only timing and the brief. Never claim to hear the scene.',
  'Compare with and without the cue. Is the action clearer and every line still audible?',
  [
    ['sound-effects-designer','Choose one effect that reveals the action or location and explain the choice.'],
    ['editor','Place the sound against the cut. It may lead the image or follow the action.'],
    ['immersiveness-specialist','Give the cue enough time to convey distance without masking the next beat.'],
    ['score-composer','Shape the entrance and exit. Leave room for a score and a moment of silence.'],
    ['audio-mixer','Choose a level and decide whether the cue should yield to speech.']
  ]);
job('dubbing','Sound','film-stage','voice dialogue dubbing actor voice timing mix lip sync recording scene WAV MP3',
  'Direct voices on Film stage','audio-performance-lead',
  'Shape a spoken exchange across camera cuts. Use measurements only. Never claim to hear audio.',
  'Play both versions from the same frame. Check mouth closure, the pause and line clarity.',
  [
    ['dialogue-performance-director','Place the lines around a performance beat without changing the camera cuts.'],
    ['voice-specialist','Choose a level for each voice and give direction for another reading.'],
    ['lip-sync-timing-specialist','Propose an offset for the lips and a way to check the onset.'],
    ['lip-sync-implementation-specialist','Adjust automatic mouth motion around the protected hand-set shapes.'],
    ['audio-mixer','Decide whether a voice needs extra space during overlap and explain the listening check.']
  ]);

job('sync','Sound','content/voice','lip sync lipsync voice narration narrator monologue facial animation dubbing phonemes',
  'Sync narration and facial animation','audio-performance-lead',
  'Place the voice, breath and mouth shapes against one locked action.',
  'Scrub the close, release and rest positions. Check an alternate take without moving the cut.',
  [
    ['narrator','Mark emphasis, pace and a breath for a short original line.'],
    ['voice-specialist','Give a take direction and a permission check for any selected voice.'],
    ['lip-sync-timing-specialist','Mark audible closures and stressed vowels in frames at the chosen rate.'],
    ['lip-sync-implementation-specialist','Translate marks into jaw and mouth curves with a return to rest.'],
    ['animator','Check that the eyes and head support the phrase without distracting from the mouth.']
  ]);

job('score','Sound','content/score','music score soundtrack composer sfx sound effects ambience foley mix',
  'Spot a score and sound effects','audio-performance-lead',
  'Decide where sound carries the action and where silence is stronger.',
  'Compare the moment with the score muted and on a small speaker. Preserve the crucial cue.',
  [
    ['music-specialist','Map the emotional turns and choose where music enters and leaves.'],
    ['score-composer','Propose original instrumentation, texture and changes at those turns.'],
    ['sound-effects-designer','Mark action sounds, ambient perspective and one intentional gap.'],
    ['audio-mixer','Prioritize dialogue and action cues where layers compete. Plan a mono check.']
  ]);

job('teach','Play','workbench/browser-qa','onboarding tutorial player research playtest testing qa playability accessibility usability',
  'Teach the first minute of play','qa-playtest-lead',
  'Observe a newcomer learning the first action, making a mistake and trying again.',
  'Compare an unaided first attempt with a second attempt. Record behavior separately from guesses.',
  [
    ['onboarding-designer','Reveal the next action through a cue that can be dismissed or replayed.'],
    ['playability-specialist','Define the first sign of understanding and one recoverable mistake.'],
    ['player-researcher','Write a neutral observation prompt and a follow-up that avoids suggesting the answer.'],
    ['accessibility-qa-specialist','Repeat without sound or precise pointer motion. Specify a comparable success check.']
  ]);

job('research','Build','tools','docs documentation reddit forums cheats fixes tools research open source opensource plugins workarounds',
  'Research a tool or a fix','engineering-lead',
  'Separate documented behavior, community reports and reproducible evidence for one exact setup.',
  'Check versions and permissions, then test on a copy. Keep unverified links and claims marked.',
  [
    ['tool-research-specialist','Define the missing capability, target platform and a way to compare options.'],
    ['documentation-researcher','Identify the authoritative manual and version. Flag claims without a source.'],
    ['reddit-researcher','Look for public user reports with the same symptoms and version. Mark anecdotes.'],
    ['forum-researcher','Distinguish maintainer replies from guesses and note any later correction.'],
    ['open-source-scout','Compare a candidate project’s license, dependencies, activity and removal path.'],
    ['workarounds-and-fixes-specialist','Turn the strongest lead into a reversible trial with a stop condition.']
  ]);

job('debug','Build','workbench/source-review','debugging bug crash regression failing broken qa fix tests debugging performance profiling',
  'Isolate a bug and prove the fix','qa-playtest-lead',
  'Reduce the failure to the smallest repeatable case and protect the neighboring behavior.',
  'Record a failing run, the same run after the change and a clean run of an adjacent case.',
  [
    ['debugging-specialist','Distinguish the symptom from the likely cause and offer a discriminating test.'],
    ['workarounds-and-fixes-specialist','Suggest the smallest reversible change and specify when to undo it.'],
    ['test-engineer','Turn the reproduction into a regression test with a clear failure signal.'],
    ['independent-evidence-reviewer','Challenge the comparison for changed inputs, versions or missing evidence.']
  ]);

job('automate','Build','workbench/editor-checks','editor manipulation automation macro batch import rename scene hierarchy prefab',
  'Automate an editor task','engineering-lead',
  'Repeat a routine change on a disposable copy while preserving unrelated work.',
  'Compare before and after, run twice, then undo. Verify that untouched objects stayed untouched.',
  [
    ['documentation-researcher','Check the supported editor API for the requested version and identify limits.'],
    ['editor-automation-specialist','Define an exact selection, a dry run, an undo group and a cancellation point.'],
    ['asset-librarian','Identify dependent files and references that must remain stable.'],
    ['test-engineer','List fixtures for an empty selection, mixed selection and interrupted change.']
  ]);

job('trailer','Release','marketing','trailer cards shorts teaser openings hooks call to action framing',
  'Compare two trailer openings','marketing-audience-lead',
  'Write two hooks for one shot and one honest invitation.',
  'Read each opening once at phone size. Does the same shot prove both?',
  [
    ['audience-researcher','Describe one likely viewer and their question.'],
    ['positioning-strategist','Find the moment that earns the promise.'],
    ['store-copywriter','Write a concrete opening line.'],
    ['social-media-specialist','Ask a different question about the same moment.'],
    ['trailer-and-shorts-producer','Invite one action and choose the first screen.'],
    ['editor','Choose the accent, framing and crop position.']
  ]);

job('launch','Release','marketing/launch','marketing campaign social media launch creators community audience growth sales sharing promotion',
  'Plan a launch and learn from it','marketing-audience-lead',
  'Show what the audience can do or feel, then learn which invitation works.',
  'Follow one invitation to its destination. Verify the promise, permissions and success measure.',
  [
    ['growth-strategist','Select a reachable audience, one hypothesis and an outcome that matters.'],
    ['launch-producer','Sequence the reveal, preview, release and a fallback if a build slips.'],
    ['social-media-specialist','Draft two channel-specific openings with one honest invitation.'],
    ['creator-relations-specialist','Prepare an outreach brief with disclosure and reuse limits. Leave it unsent.'],
    ['community-lead','Prepare a welcome, a feedback question and a path to report a problem.'],
    ['campaign-analyst','Describe how to compare results against a baseline before expanding the launch.']
  ]);

job('input','Play','workbench/browser-qa','controls input remap mapping keyboard gamepad mouse touch controller rebinding',
  'Map one action across devices','game-systems-lead',
  'Make an action feel predictable on a phone, keyboard and controller.',
  'Start on one device, switch during a hold, cancel and resume. Check for a stuck action.',
  [
    ['gameplay-designer','Describe the player’s intention and the start, hold and cancel states.'],
    ['controls-designer','Map the action, sensitivity and dead zones. Allow a one-handed alternative.'],
    ['input-and-readability-specialist','Show the right prompt when the active device changes.'],
    ['accessibility-qa-specialist','Repeat with remapped input and a toggle instead of a hold.']
  ]);

job('layout','Play','game-design','levels maps map level layout navigation blockout dungeon route geometry',
  'Block out a playable level','game-systems-lead',
  'Make a route that teaches its own geography and rewards a second visit.',
  'Enter from both ends. Find the destination without a marker and spot the optional detour.',
  [
    ['map-designer','Sketch entrances, landmarks, sight lines, scale and travel times.'],
    ['level-designer','Lay out thresholds, safe areas and a return path using those measurements.'],
    ['encounter-designer','Place pressure and relief along the route. Preserve a retreat.'],
    ['lighting-artist','Lead the eye between landmarks at walking speed.'],
    ['playability-specialist','Identify the first potential wrong turn and a useful recovery cue.']
  ]);

job('simulation','Worlds','content/environment','physics forces movement collision cloth simulation dynamics performance frame rate',
  'Tune a physical interaction','engineering-lead',
  'Make movement predictable at different frame rates and preserve the feel of contact.',
  'Measure the same interaction at two frame rates. Check rest, impact and recovery.',
  [
    ['physics-engineer','State units, collision shapes, forces, timing and a measurable expected result.'],
    ['gameplay-systems-engineer','Separate simulation events from rendering and define the reset behavior.'],
    ['animator','Mark contact poses and specify where animation gives way to physics.'],
    ['performance-qa-specialist','Compare timing and drift under load against a baseline.']
  ]);

job('model','Visuals','content/models','blender builds 3d model mesh sculpt uv texture prop object topology materials shading',
  'Build a model in Blender','art-assets-lead',
  'Make a production asset that keeps its silhouette, scale and material response on export.',
  'Open the exported file in a clean scene. Compare dimensions, shading, origin and face orientation.',
  [
    ['concept-artist','Choose the views and measurements that define the silhouette.'],
    ['3d-modeler','Plan the mesh, topology and detail budget at the intended distance.'],
    ['blender-build-specialist','Set units, origins, object names, modifiers and a reversible export path.'],
    ['texture-and-materials-artist','Choose UV density and material channels. Identify a seam to inspect.'],
    ['asset-import-and-performance-specialist','Check import scale and cost in the destination.']
  ]);

job('staging','Film','film-stage','scene design staging actor blocking spacing facing cues timing animation cadence pose rate film look lighting color treatment texture compositor',
  'Design the whole scene','art-assets-lead',
  'Unify staging, light, motion and color without losing the action.',
  'Replay the design through every cut. Check silhouettes, response timing and screen direction.',
  [
    ['blender-camera-and-shots-specialist','Set the angle between the actors and the distance between their marks.'],
    ['animation-layout-artist','Time each start against the visible cause and reaction.'],
    ['lighting-artist','Choose one lighting setup that holds through the scene.'],
    ['colorist','Choose a color treatment and strength that preserve material detail.'],
    ['compositor','Keep the focal point readable through surface effects.'],
    ['animator','Set pose timing while the camera runs at 24 fps.']
  ]);

job('coverage','Film','actors','film stage camera setup two actors close up lens reaction eyeline',
  'Direct one shot with the film crew','cinematics-editorial-lead',
  'Stage a readable action and cut on the performance.',
  'Compare the saved camera and the proposal through the next cut.',
  [
    ['film-director','Choose the subject, framing and decisive beat.'],
    ['animation-layout-artist','Choose camera height and offset for the eyeline.'],
    ['cinematographer','Motivate one lens and camera movement.'],
    ['lighting-artist','Set the scene light and shot focus. Check separation.'],
    ['editor','Set the length in frames. Check the outgoing cut.']
  ]);

job('facekey','Film','actors','facial expression reaction key close-up brow smile frown eyes gaze thought subtext',
  'Direct a change of expression','technical-art-lead',
  'Show what a character feels through their eyes, brows and mouth.',
  'Watch in close-up, first silent and then with dialogue. Check what the eyes reveal and whether a smile hides a word.',
  [
    ['animation-supervisor','Set the thought, blink and transition out of this frame.'],
    ['character-development-specialist','Choose what the eyes reveal and where the actor looks.'],
    ['facial-animator','Shape both brows to support or contradict the gaze.'],
    ['lip-sync-implementation-specialist','Set the mouth corners. Protect speech and suggest a release.']
  ]);

job('posecrew','Film','actors','pose keyframe key pose 3D acting posture blink gaze elbow gesture arm reach',
  'Direct one 3D pose','technical-art-lead',
  'Shape a single pose with independent face, body and arm choices.',
  'Compare the eyes and hand contact from the front and side. Scrub into and out of the pose.',
  [
    ['animation-supervisor','Direct one readable thought, transition and blink.'],
    ['movement-director','Set the chest, lean and head tilt while preserving support.'],
    ['facial-animator','Choose a direction for the eyes, head and chin.'],
    ['animator','Set each upper arm and protect one clear gesture.'],
    ['rigging-specialist','Bend each elbow. Identify a possible overlap and a view to check.']
  ]);

job('finishcel','Visuals','cels','animation cleanup inbetweens spacing hand drawn ink and paint 2d effects retake animation checker',
  'Finish hand-drawn animation','technical-art-lead',
  'Carry approved poses through the last drawing, color and effects passes without shifting a held beat.',
  'Check the contact, the drawing just before it and the one after. Is it clear at normal speed?',
  [
    ['inbetween-artist','Keep the contact and choose the breakdown and spacing inside the held duration.'],
    ['animation-cleanup-artist','Protect the silhouette and correct one edge without flattening the acting.'],
    ['ink-and-paint-artist','Preserve transparent gaps and keep colors stable over both backgrounds.'],
    ['2d-effects-animator','Time a drawn effect to its cause and keep the next gesture clear.'],
    ['animation-checker','Locate the earliest exposure worth checking and direct a retake only if confirmed.']
  ]);

job('framecamera','Film','multiplane','camera key move lens focus dolly truck lift shot parallax frame cinematography',
  'Direct a camera key','cinematics-editorial-lead',
  'Aim one camera key at a chosen subject and compare the move into and out of it.',
  'Preview with the original settings. Can you follow the subject without losing the edges?',
  [
    ['film-director','Choose the eye trace, transition out of this key and cut cue.'],
    ['cinematographer','Choose a lens and a change of camera distance to frame the subject.'],
    ['blender-camera-and-shots-specialist','Move the camera sideways and up or down. Check the travel path.'],
    ['compositor','Pick the focus plane and blur. Choose one edge to inspect.']
  ]);

job('multiplane','Film','multiplane','multiplane parallax layers background painter camera animation layout focus painted world move playable handoff',
  'Move the camera through artwork','cinematics-editorial-lead',
  'Separate the drawing into planes and choose a place where the player can take control.',
  'Run the shot and try the handoff early. Does the performer appear in the same place?',
  paintedCameraJobs);


job('acting','Film','content/motion','animation supervisor movement direction character acting body language face facial animation mocap motion capture gameplay animation handback',
  'Direct body language and facial acting','technical-art-lead',
  'Let a change of mind read in a close view and a playable wide view.',
  'Can someone see the thought with no dialogue, then interrupt the action without a jump in position?',
  [
    ['animation-supervisor','Choose the intention and the pose to protect before adding detail.'],
    ['movement-director','Make the change visible in body language. Show what carries the weight.'],
    ['motion-capture-specialist','Plan the keyed fallback and how to compare any authorized take with the new rig.'],
    ['facial-animator','Carry the thought through the eyes. Save the mouth for the performance.'],
    ['gameplay-animator','Choose the point where the player takes control. Include a skip and an interrupted action.']
  ]);

job('creaturemotion','Visuals','encounters','creature motion animal locomotion creature animator quadruped warning gait creature performance monster movement',
  'Animate a creature that gives a warning','technical-art-lead',
  'Give a nonhuman performer a distinctive gait, an unmistakable signal and a recovery.',
  'Read the approach with no sound. Interrupt the warning. Do the body and sound recover together?',
  [
    ['animation-supervisor','Keep the first sign of intent in view. Protect the original anatomy.'],
    ['creature-animator','Direct the supports, gait, first sign of intent and recovery.'],
    ['rigging-specialist','Choose controls for the support change and name a transfer risk.'],
    ['foley-artist','Time a physical texture to the gait without covering up the warning.'],
    ['gameplay-animator','Keep the visible signal legible on approach, contact, interruption and return.']
  ]);

job('animate','Film','content/motion','animation animations character performance expressive feature stylized 3d acting body movement',
  'Direct an animated performance','cinematics-editorial-lead',
  'Convey a change of mind through expression, timing and weight before adding speech.',
  'Watch in silhouette, then in close-up. Check if the change reads at the same instant.',
  [
    ['film-director','Choose the moment of realization, held expression and head gesture.'],
    ['character-modeler','Protect an identifying silhouette with a body proportion and a practical costume.'],
    ['rigging-specialist','Choose movement intensity and a travel mode. Flag one contact risk.'],
    ['animator','Choose a full-body gesture and its speed. Time the main pose and settle at 24 fps.'],
    ['lighting-artist','Choose a stage light. Separate the face and hands from the set throughout the motion.']
  ]);

job('drape','Cast','actors','cloth drape wind physics garment hem fabric movement crosswind scarf cloak mantle coat cape twill silk wool deformation',
  'Direct fabric in motion','technical-art-lead',
  'Reveal the force and direction of an action in the trailing edge of a garment.',
  'Compare still air and crosswind on the same pose. Check clearance in the silhouette and in profile.',
  [
    ['fashion-and-costume-designer','Choose a moving garment. Establish the anchor and free edge without changing the actor’s palette.'],
    ['cloth-and-deformation-specialist','Choose fabric weight and identify the bend and clearance check for the moving edge.'],
    ['wind-systems-specialist','Direct the crosswind relative to a front view. Separate it from movement caused by the actor.'],
    ['rigging-specialist','Choose the movement intensity and travel mode. Identify a contact point to inspect.'],
    ['animator','Choose the action and speed. Mark the pose where follow-through should be clearest at 24 fps.']
  ]);

job('designsheet','Visuals','look/sheets','visual development production design model sheet turnaround set dressing prop material study',
  'Design a character, set and prop','art-assets-lead',
  'Make a world recognizable from an establishing shot down to the object in a hand.',
  'Hide the color. Can you recognize the person, the way forward and what changed on the object?',
  [
    ['production-designer','Repeat one visual rule at three scales. Break it once for the story.'],
    ['character-designer','Draw the same character from front, side and back. Protect a telling gesture.'],
    ['environment-artist','Stage the destination from the camera and the reverse approach.'],
    ['prop-artist','Fit a moving prop to the hand and show its change of state.'],
    ['look-development-artist','Compare the surface under two lights, then protect one cue at player distance.']
  ]);

job('lookdev','Visuals','look','project look style transfer swatches palette art team visual treatment',
  'Build a project look','art-assets-lead',
  'Create a reusable visual direction for films and games.',
  'Compare the same frame at phone size. Check the focal color, silhouette and highlight detail.',
  [
    ['styling-specialist','Choose a style, world and pixel size for one readable silhouette.'],
    ['color-direction-specialist','Pick five colors and a temperature to draw the eye.'],
    ['color-gradients-specialist','Set the palette strength, shading and grain.'],
    ['colorist','Balance exposure, saturation and highlight glow.'],
    ['input-and-readability-specialist','Set contrast and outlines for the smallest screen.']
  ]);

job('grade','Visuals','look','color gradients palette grading look art direction styling grade contrast saturation tones colorist',
  'Design a color script','creative-direction-lead',
  'Let a shift in color signal a change of feeling while keeping the action easy to read.',
  'Compare the before and after frames in grayscale and at phone size. Keep the focal point intact.',
  [
    ['styling-specialist','Give the two moments a consistent shape language and a deliberate difference.'],
    ['color-direction-specialist','Set the palette, dominant light and emotional turn.'],
    ['color-gradients-specialist','Define shadow, midtone, highlight and accent transitions.'],
    ['colorist','Check exposure, clipping and shot matching before proposing a grade.'],
    ['input-and-readability-specialist','Verify that the contrast protects text and interactive cues.']
  ]);

job('printmark','Film','content/details/new?artwork=1','bloodshot surface tracking pin artwork logo print cloth costume fabric clothing crest moving patch decal emblem interactive',
  'Pin artwork to moving fabric','technical-art-lead',
  'Design a mark that moves with a surface and doubles as a player choice.',
  'Compare the grid to the stitches. Watch the clean shot, then try the action and let it pass.',
  shotAssignments('printmark'));

job('capturemove','Film','content/motion/perform','bloodshot motion capture mocap performance video pose gesture animation trace full body actor',
  'Capture a performance from video','technical-art-lead',
  'Coach one physical gesture from a private video through a body fit and into a playable scene.',
  'Compare the lead hand and planted foot. Play the gesture on the game actor after watching and after skipping.',
  shotAssignments('capturemove'));

job('reframe','Film','content/reframe','bloodshot reframe reframing crop vertical square portrait follow moving subject motion tracking camera footage video shorts',
  'Reframe a shot with Bloodshot','cinematics-editorial-lead',
  'Keep the intended reveal in a moving crop. Give the creator a camera setup to try on their own footage.',
  'Check the first and last image, a turn and the closest approach to an edge. Try the crop on its intended screen.',
  shotAssignments('reframe'));

job('clue','Play','content/details','bloodshot playable detail clue moving ring tap target tracked interactive video film footage choice endings',
  'Turn a filmed detail into a playable choice','game-systems-lead',
  'Make one detail in the shot worth noticing. Give the player a real chance to act and two distinct consequences.',
  'Try tapping the clue, passing, pausing and using the keyboard. Check where the action stops making sense.',
  shotAssignments('clue'));

job('cut','Film','content','editor edit editing movie film footage timeline vfx cut continuity montage post production bloodshot',
  'Edit a scene from available footage','cinematics-editorial-lead',
  'Choose a cut that preserves the performance and works with the available picture and sound.',
  'Play the cut with and without sound, then inspect both sides of the edit one frame at a time.',
  [
    ['editor','Choose the incoming and outgoing action, trim point and an alternate timing.'],
    ['continuity-editor','Check gaze, screen direction and hand positions across the cut.'],
    ['vfx-artist','Identify practical fixes and any clean plate or tracking data still needed.'],
    ['compositor','Check edges, grain, perspective and light through the transition.'],
    ['audio-mixer','Bridge the room tone and protect the most important sound.']
  ]);

const passes={
  schedule:['Start','production','producer coordinator dependencies schedule handoff production planning'],
  adaptation:['Write','story-lab','adapt chapter book novel playable movie interactive film game'],
  cel:['Visuals','cels','cel hand drawn anime cartoon animation keyframes exposures'],
  portrait:['Visuals','casting','portrait face digital actor skin character modeler expressions'],
  spatial:['Play','workbench','ar vr xr augmented virtual reality spatial interaction'],
  ongoing:['Play','harbor','live operations mmo event seasonal persistent world'],
  languages:['Release','content','localization translation subtitles captions language'],
  direction:['Visuals','look','art style styles concept art color gradients futurism futuristic stylized overall design'],
  draw:['Visuals','art-direction','drawing pose sketch illustration 2d animation motion'],
  creature:['Visuals','content/motion','rigging rig skeleton creature animation motion capture 3d modeling blender build'],
  miniature:['Film','content/frames/animate','stop motion miniature clay animation puppet'],
  pixel:['Visuals','content/frames','pixel art sprites sheet atlas 2d tiles'],
  realism:['Visuals','look','photorealistic live action hyperrealism hyperreal vfx compositing rendering lighting'],
  wardrobe:['Cast','casting','fashion costume makeup wardrobe casting styling cloth'],
  narrative:['Write','story-lab','narrative storyline cutscenes playable film watch play interactive movie'],
  world:['Worlds','content/environment','landscape environment weather water wind foliage simulation physics maps'],
  city:['Worlds','scout','terrain location mapping google earth interiors buildings cities city scan splats street view'],
  camera:['Film','content/shots','blender shots camera cutaway cinematography framing sequence staging'],
  sound:['Sound','content/sounds','voice performance acting casting original character audio'],
  play:['Play','content/playable-film','playable movie hand control gameplay return skip film interactive cutscene'],
  interface:['Play','art-direction/icons','ui ux menus menu hud interface controls icons readability'],
  engine:['Build','workbench','renderer shaders rendering materials textures engine performance realtime'],
  proof:['Visuals','art-direction','visual qa quality art review image test'],
  deliver:['Release','content','release export video distribution film delivery master store'],
  campaign:['Release','marketing','ad trailer cut marketing short social clip commercial promo teaser']
};
for(const {key,terms} of styleTeams)passes[key]=['Visuals','look',terms.join(' ')];
for(const [key,details] of Object.entries(passes)){
  const source=productions[key];
  add(key,...details,key==='wardrobe'?{...source,jobs:fittingJobs}:source);
}

// Use each engine's own review instructions. A crew can plan a target even
// when no native editor, build runner or platform account is connected.
for(const {specialists} of specialistTeams){
  for(const role of specialists){
    const engine=engineReference(role);
    if(!engine?.focus)continue;
    const name=role.name.replace(/ Specialist$/u,'');
    job(role.id,'Engines','workbench',name+' engine editor build',
      'Build a test scene in '+name,'engineering-lead',
      'Choose the smallest scene that proves the intended behavior in '+name+'.',
      'Reopen the scene and compare editor and target behavior. Name any step still unverified.',
      [
        [role.id,engine.focus],
        ['documentation-researcher','Identify the exact version and the source for the feature being used.'],
        ['editor-automation-specialist','Describe a reversible setup on a copy and a way to inspect the change.'],
        ['test-engineer','Specify a repeatable check in the editor and on the chosen target.']
      ]);
  }
}

const platforms={
  browser:'Check fresh load, focus, touch input, sound activation and cache after an update.',
  steam:'Map build, depot and branch. Check clean install, controller and saved progress on a private build.',
  ios:'Compare safe areas, permissions, interruption and resume on the intended iPhone or iPad.',
  android:'Check packaging, device variation, back navigation and process recovery on the target phone.',
  desktop:'Verify install, input selection, window changes, saved state and removal on each desktop target.',
  windows:'Check a clean Windows profile, runtime prerequisites, display scaling and save permissions.',
  linux:'Test portable paths and permissions, Wayland input and audio on the target Linux installation.',
  macos:'Identify bundle and signing requirements. Test launch, display changes and saves on the target Mac.',
  console:'Identify platform access, controller ownership, suspend and return on the approved test device.',
  playstation:'Plan checks for signed-in user changes, controller reassignment, save ownership and resume.',
  xbox:'Check profile transitions, controller loss, save synchronization and resume on the selected target.',
  'nintendo-switch':'Compare handheld and docked readability, input reassignment and return from sleep.'
};
for(const [platform,check] of Object.entries(platforms)){
  const id=platform+'-release-specialist';
  const name=findSpecialist(id).name.replace(/ Release Specialist$/u,'');
  job(id,'Platforms',platform==='steam'?'marketing/steam':'workbench',
    name+' platform port release target publish '+(platform==='linux'?'Omarchy Wayland':''),
    'Prepare for '+name,'release-distribution-lead',
    'Identify the exact '+name+' build, its audience and what blocks a private trial.',
    'Open the intended package on the actual target and verify rollback. Keep publication separate.',
    [
      [id,check],
      ['platform-integration-specialist','List the required services, permissions and degraded behavior if unavailable.'],
      ['packaging-specialist','Identify the package, dependencies and clean install procedure.'],
      ['performance-qa-specialist','Specify device, frame budget and a repeatable performance check.'],
      ['publishing-coordinator','Record missing evidence and the decision still needed before release.']
    ]);
}
