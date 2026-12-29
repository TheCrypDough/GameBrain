import {earlierQuest} from '../quest/roles.mjs';
import {workflows} from './workflows.mjs';
import {findSpecialist} from '../specialist-roster.mjs';

// Each route connects an individual assignment, a working crew and a
// receiver. Specify fields by role and field ID, never by display position.
function via(start,field,owner,answers,end,why){
  return {start,field,owner,answers:answers.split(' '),end,why};
}

const plans={
  meeting:via('dreamer','premise','main-studio-agent','route','production-coordinator',
    'Turn an imagined moment into one small handoff with a named recipient and a check.'),
  spark:via('dreamer','premise','creative-director','north testFrame','independent-evidence-reviewer',
    'Test the most surprising promise before you invest in a bigger production.'),
  design:via('main-studio-agent','intent','gameplay-designer','loop','playability-specialist',
    'Ask a new player what they expect to happen when they repeat the main action.'),
  fiction:via('character-development-specialist','drive','prose-writer','opening turn','continuity-editor',
    'Check whether a change of mind makes sense from what the character already knows.'),
  lore:via('storyline-specialist','seed','worldbuilding-specialist','law evidence','narrative-continuity-specialist',
    'Carry one rule of the world into a later scene. Look for the earliest moment someone can learn it.'),
  quest:via('game-writer','moment','quest-writer','first second','progression-designer',
    'Reward each route through the quest and test what happens when the objectives arrive out of order.'),
  companion:via('npc-writer','motive','npc-behavior-engineer','after gap','playability-specialist',
    'Play one return with the promise kept and one with it forgotten. What tells you the difference?'),
  characters:via('npc-writer','motive','dialogue-specialist','choice return','test-engineer',
    'Compare the return line after choosing each reply. The character should only remember what they witnessed.'),
  systems:via('gameplay-designer','beat','game-economy-designer','trade','playability-specialist',
    'Check whether a player can explain the cost before spending their last resource.'),
  combat:via('encounter-designer','beats','fictional-attacks-and-weaponry-designer','warning impact timing','playability-specialist',
    'Look for a readable warning and enough time to react with the sound off.'),
  shooter:via('level-designer','route','first-person-shooter-specialist','sight camera','accessibility-qa-specialist',
    'Follow a moving target with reduced camera motion. Can the player still read the direction of danger?'),
  life:via('character-development-specialist','drive','3d-life-simulation-specialist','routine recovery','database-engineer',
    'Restart the simulation in the middle of a routine and check who owns the occupied space.'),
  scroll:via('animator','poses','sidescroller-specialist','path forgiveness','playability-specialist',
    'Compare a late jump with an early landing. Check whether both feel fair at the edge of a platform.'),
  stealth:via('level-designer','route','stealth-action-specialist','alert recovery','playability-specialist',
    'Identify the first visible warning and a way to recover after losing cover.'),
  online:via('multiplayer-engineer','event','database-engineer','record write','test-engineer',
    'Reconnect two players after a simultaneous claim and check that both see one owner.'),
  voxel:via('level-designer','route','voxel-specialist','grid chunks','test-engineer',
    'Test an edit across a chunk boundary, then return after a reload.'),
  sourcing:via('art-assets-lead','hero','free-asset-scout','search rights','asset-rights-specialist',
    'Verify the original license and intended use of each candidate before adding it to the Library.'),
  board:via('screenwriter','scene','storyboard-artist','setup turn','cinematographer',
    'Plan the camera change between the first image and the reveal. Can you understand it on mute?'),
  take:via('storyboard-artist','first','cinematographer','composition move','editor',
    'Mark the first frame where the camera move has told the audience enough to cut.'),
  scouting:via('film-director','intent','geospatial-mapping-specialist','point risk','continuity-editor',
    'Check whether the background carries across the cut without hiding the gesture.'),
  soundpost:via('film-director','intent','spatial-audio-designer','source fallback','playability-specialist',
    'Check the same cue on both sides of the turn. Confirm the event still makes sense with sound off.'),
  soundscape:via('film-director','intent','sound-effects-designer','noise reason','audio-mixer',
    'Play the cut twice and check the quietest word against the proposed effect.'),
  dubbing:via('dialogue-specialist','exchange','audio-mixer','duet headroom','editor',
    'Compare both readings across the cut. Can you hear the reply clearly and tell who starts speaking?'),
  sync:via('dialogue-specialist','exchange','lip-sync-timing-specialist','cue timing','animator',
    'Look for the mouth closure just before a strong consonant and the release after it.'),
  score:via('film-director','intent','score-composer','cue transition','audio-mixer',
    'Check where the score should leave room for a line, an effect or a moment of silence.'),
  teach:via('gameplay-designer','beat','onboarding-designer','lesson fade','player-researcher',
    'Watch the next attempt after the hint disappears. Can someone act without a reminder?'),
  research:via('engineering-lead','interface','workarounds-and-fixes-specialist','fix undo','independent-evidence-reviewer',
    'Distinguish a forum suggestion from a verified fix and check how to reverse it.'),
  debug:via('qa-playtest-lead','risk','debugging-specialist','repro patch','test-engineer',
    'Repeat the same input before and after the proposed change. Keep both observations.'),
  automate:via('technical-art-lead','target','editor-automation-specialist','operation restore','test-engineer',
    'Try the editor operation on a disposable copy first and compare the restored scene.'),
  trailer:via('cinematographer','composition','store-copywriter','hook','campaign-analyst',
    'Hold the footage and invitation constant. Which opening sets up the right expectation?'),
  launch:via('audience-researcher','segment','launch-producer','calendar gate','campaign-analyst',
    'Tie the launch schedule to a measurable signal from the intended audience.'),
  input:via('xr-interaction-designer','gesture','controls-designer','binding remap','playability-specialist',
    'Try the same action with an alternate binding and check that the on-screen prompt follows.'),
  layout:via('storyline-specialist','causality','level-designer','route checkpoint','map-designer',
    'Check that a player returning at the checkpoint can see where to go and why.'),
  simulation:via('gameplay-designer','beat','physics-engineer','model failure','performance-qa-specialist',
    'Repeat a collision at a slower frame rate. Look for tunneling or a different outcome.'),
  model:via('art-assets-lead','hero','blender-build-specialist','build export','rigging-specialist',
    'Check scale, pivots and deformation on the exported mesh before refining the surface.'),
  staging:via('cinematographer','composition','colorist','finish mix reason','film-director',
    'Review the proposed treatment against the gesture that carries the scene in both wide and close framing.'),
  coverage:via('film-director','intent','cinematographer','lens move path','editor',
    'Compare the proposed lens and camera movement against the instant the audience needs to see the reaction.'),
  posecrew:via('film-director','intent','rigging-specialist','curlLeft curlRight clearance','gameplay-animator',
    'Try the pose in a moving action and keep both elbows clear at interruption.'),
  finishcel:via('cel-animator','timing','animation-checker','clock retake','editor',
    'Keep the approved hold and check the frame on either side of the cut.'),
  framecamera:via('animation-layout-artist','layout','compositor','focus blur edge','editor',
    'Watch the approach and the cut. Keep the same visual target readable in both.'),
  multiplane:via('film-director','intent','playable-film-assembly-specialist','skip rejoin','controls-designer',
    'Compare the first valid movement after watching the shot and skipping it.'),
  acting:via('film-director','intent','gameplay-animator','marker resume','playability-specialist',
    'Try the first input on each side of the pose. Check a skip and an interruption.'),
  creaturemotion:via('monsters-and-enemies-designer','identity','creature-animator','gait signal','animator',
    'Check support and warning on an uninterrupted walk, a stop and a turn.'),
  animate:via('rigging-specialist','limits','animator','motion tempo timingNote','cinematographer',
    'Frame the key gesture so the planted foot and the change of weight both read.'),
  designsheet:via('concept-artist','frame','character-designer','outline turn','character-modeler',
    'Carry a distinctive shape from the concept through a turnaround and check the model from both sides.'),
  lookdev:via('concept-artist','frame','styling-specialist','primary world shape','cinematographer',
    'Keep the silhouette and focal accent legible from a wide shot to a close-up.'),
  grade:via('cinematographer','composition','color-direction-specialist','palette shift','colorist',
    'Check skin, readable silhouettes and highlight detail across the transition.'),
  cut:via('film-director','intent','editor','sequence timing','continuity-editor',
    'Look at the last pose before the cut and the first pose after it. Check screen direction and eyelines.'),
  schedule:via('producer-coordinator','scope','production-coordinator','board exception','project-lead',
    'Pick one deliverable that can move ahead even when another team is blocked.'),
  adaptation:via('narrative-worlds-lead','beat','screenwriter','scene out','playable-film-assembly-specialist',
    'Keep the same dramatic turn in the text, the shot and the first moment of player control.'),
  sprites:via('character-development-specialist','drive','sidescroller-specialist','stride takeoff','playability-specialist',
    'Test a short hop and a long jump. Watch where the character changes from rising to falling.'),
  duet:via('animation-layout-artist','layout','cel-animator','keys timing','continuity-editor',
    'Open Direct poses. Watch the reaction once in a two shot, then try a close-up.'),
  cel:via('animation-layout-artist','layout','cel-animator','keys timing','editor',
    'Watch the poses at speed. Give the audience time to read the intention before the movement.'),
  portrait:via('casting-director','brief','character-modeler','forms deform','makeup-designer',
    'Check how facial structure, light and surface detail survive a change of expression.'),
  spatial:via('xr-interaction-designer','gesture','controls-designer','binding cancel','accessibility-qa-specialist',
    'Try a seated reach and an interrupted placement. Keep a clear way back.'),
  ongoing:via('community-lead','welcome','live-operations-engineer','rollout rollback','database-engineer',
    'Restore an earlier event state and verify that an earned reward cannot be granted twice.'),
  languages:via('dialogue-specialist','subtext','localization-specialist','adaptation fit','menu-and-hud-specialist',
    'Read the longest version in context and check the controls after the text wraps.'),
  direction:via('creative-director','north','concept-artist','frame variant','styling-specialist',
    'Keep the subject recognizable across two visual treatments and name the detail that makes the difference.'),
  draw:via('animation-layout-artist','layout','2d-artist','construction layers','cel-animator',
    'Identify what stays painted in the background and what needs new drawings as the figure moves.'),
  creature:via('monsters-and-enemies-designer','identity','rigging-specialist','skeleton limits','animator',
    'Read the action from the silhouette and check extreme poses for impossible joints.'),
  miniature:via('concept-artist','frame','blender-build-specialist','build stack','blender-camera-and-shots-specialist',
    'Set the camera close to the miniature and check which edges reveal its scale.'),
  pixel:via('level-designer','route','2d-artist','construction scale','input-and-readability-specialist',
    'View the sprite at its actual display size and check the pose against the busiest background.'),
  realism:via('cinematographer','composition','lighting-artist','light response','compositor',
    'Compare the direction and softness of contact shadows between the subject and its surroundings.'),
  drape:via('film-director','intent','cloth-and-deformation-specialist','weight bend clearance','blender-build-specialist',
    'Bring the weight, bend and contact check to the same pose in Blender. Check clearance before a close shot.'),
  wardrobe:via('character-development-specialist','drive','fashion-and-costume-designer','costume motion','cloth-and-deformation-specialist',
    'Test a turn, a reach and a seated pose for clipping while preserving the silhouette.'),
  narrative:via('storyline-specialist','causality','storyboard-artist','turn exit','playable-film-assembly-specialist',
    'Try both watching and skipping the scene. Which clue must survive the transition?'),
  flyover:via('concept-artist','frame','blender-camera-and-shots-specialist','travel speed clearance','continuity-editor',
    'Watch the move without sound. Which visual cue makes the next action or cut clear?'),
  habitat:via('concept-artist','frame','terrain-generation-specialist','landform footing','cinematographer',
    'Place one camera above the route and one close to the waterline. Which view carries the idea?'),
  world:via('worldbuilding-specialist','law','wind-systems-specialist','field coupling','environment-simulation-lead',
    'Follow one gust across water, foliage, cloth and particles and check for contradictory motion.'),
  city:via('geospatial-mapping-specialist','extent','city-generation-specialist','block interior','world-streaming-engineer',
    'Walk through a doorway and back. Check scale, the change in detail and where evidence for the interior ends.'),
  camera:via('film-director','intent','blender-camera-and-shots-specialist','camera keys','editor',
    'Check the camera path against the action and choose a cut that preserves the subject’s direction.'),
  sound:via('narrator','copy','voice-specialist','line read','audio-mixer',
    'Check whether the key words remain clear over the loudest sound effect.'),
  payoff:via('storyline-specialist','seed','screenwriter','left right','playability-specialist',
    'Try the same later decision by both routes. Can you tell what you did earlier without an explanation?'),
  takeover:via('film-director','intent','gameplay-designer','left right','playability-specialist',
    'Watch and skip the opening. Does each choice reveal a different consequence and give the audience time to see it?'),
  intercut:via('film-director','intent','playable-film-assembly-specialist','moment rejoin','playability-specialist',
    'Compare the next input at two possible cuts. Watch once and skip once.'),
  play:via('narrative-systems-designer','decision','playable-film-assembly-specialist','skip rejoin','playability-specialist',
    'Compare the first available action after watching, skipping and retrying the same scene.'),
  interface:via('onboarding-designer','lesson','ui-ux-designer','flow states','accessibility-specialist',
    'Try the main action with a keyboard and check where focus returns after cancelling.'),
  engine:via('technical-art-lead','target','rendering-and-shader-specialist','shading profile','performance-qa-specialist',
    'Compare an identical camera move on the slowest target before and after the render change.'),
  proof:via('project-lead','milestone','independent-evidence-reviewer','claim missing','qa-playtest-lead',
    'Turn the largest gap between the claim and the evidence into a repeatable check.'),
  deliver:via('release-distribution-lead','destinations','packaging-specialist','manifest install','independent-evidence-reviewer',
    'Open the package on a clean target. Verify its contents before proposing release.'),
  campaign:via('editor','sequence','trailer-and-shorts-producer','hook cut','asset-rights-specialist',
    'Trace each advertised moment back to the work and to a cleared source.')
};

// Alternate lineups suggested by the three-step starts for these formats.
const variants=[
  ['quest',via('game-writer','moment','quest-writer','first second','playability-specialist',
    'Ask a player to predict what each choice does before they leave town.')],
  ['board',via('narrative-systems-designer','decision','storyboard-artist','turn payoff','gameplay-designer',
    'Give the film’s turning point to the Gameplay Designer so the player can reach the consequence independently.')],
  ['systems',via('crafting-designer','recipe','crafting-designer','prize cost needed','game-economy-designer',
    'Check the total cost to craft a reward and whether recycling could create free items.')],
  ['board',via('audience-researcher','segment','storyboard-artist','setup payoff','store-copywriter',
    'Check what a viewer can understand about the benefit before a headline appears.')],
  ['board',via('film-director','intent','storyboard-artist','turn payoff','editor',
    'Try removing the middle shot. Can you still tell why the final image matters?')],
  ['board',via('prose-writer','turn','storyboard-artist','turn payoff','play',
    'Can the reader, viewer and player all find the same clue even if they skip the scene?')]
];

export function productionRoute(key){
  const template=workflows.get(key);
  if(!template)return;
  if(template.group==='Engines')return via('documentation-researcher','question',key,'build version','test-engineer',
    'Pin the engine version before comparing the proposed build steps with a clean project.');
  if(template.group==='Platforms')return via('release-distribution-lead','destinations',key,'package gate','independent-evidence-reviewer',
    'Check package identity and target evidence before a release decision. This plan cannot publish anything.');
  return plans[key];
}

export const routeSteps=(key,plan)=>['@'+plan.start,key,plan.end==='play'?plan.end:'@'+plan.end];

export function describeRoute(key){
  const plan=productionRoute(key);
  if(!plan)return;
  return {before:findSpecialist(plan.start).name,after:findSpecialist(plan.end).name,why:plan.why};
}

export function roomRoute(rows){
  if(rows.length!==3)return;
  const key=rows[1].key;
  const candidates=[productionRoute(key),...variants.filter(([k])=>key===k).map(([,r])=>r)];
  const chosen=candidates.find(plan=>plan&&routeSteps(key,plan).every((step,i)=>step===rows[i].key));
  if(key==='quest'&&chosen&&rows[1].plan?.jobs.some(([role,job])=>role==='quest-writer'&&job===earlierQuest[role]))
    return {...chosen,answers:['paths','completion']};
  return chosen;
}
