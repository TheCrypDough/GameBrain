import {styleTeams} from '../workspace/style-teams.mjs';

// Each pass starts with a concrete creative decision and ends in a check.
// The creator can change recipients and handoff order in Canvas before sending.
function pass(title,lead,goal,test,jobs){
  return {title,lead,goal,test,jobs};
}

function treatment(key,lead,goal,prompt,jobs){
  const {title,role,check}=styleTeams.find(row=>row.key===key);
  return pass(title,lead,goal,check,[[role,prompt],...jobs]);
}

export const productions={
  schedule:pass('Plan a production handoff','producer-coordinator',
    'Get from the visual decision to one deliverable two departments can use.',
    'Open the agreed version on the receiving desk before calling the task done.',
    [
      ['project-lead','Name the next decision, its dependencies and the smallest useful deliverable.'],
      ['art-assets-lead','Specify the version that can be shared and one limitation on its use.'],
      ['technical-art-lead','Propose an import or render check that would accept that version.'],
      ['production-coordinator','Build the call sheet with owners, receipt checks, timing and one fallback.']
    ]),
  adaptation:pass('Adapt a passage into play','narrative-worlds-lead',
    'Preserve the point of view while changing how a discovery is made.',
    'Trace the discovery into the next scene after watching, skipping and loading a save.',
    [
      ['prose-writer','Draft a short beat. Separate author decisions from proposed details.'],
      ['screenwriter','Replace the inner thought with one visible action.'],
      ['cinematographer','Choose a perspective and the moment to reveal the key detail.'],
      ['narrative-systems-designer','Map the player action to the state change and delayed payoff.'],
      ['narrative-continuity-specialist','Check the knowledge of each character across paths.']
    ]),
  cel:pass('Plan hand-drawn animation','cinematics-editorial-lead',
    'Take a held pose into a short expressive animated action.',
    'Count the exposures and replay the outline at the delivery frame rate.',
    [
      ['animation-layout-artist','Mark the horizon, acting space and extreme framing on two background planes.'],
      ['2d-artist','Set model landmarks and a cleanup rule for line weight.'],
      ['cel-animator','Match the requested number of drawings, show the contact and choose a hold length for each pose.'],
      ['compositor','Separate the character, foreground and background. Test edge quality during parallax.'],
      ['editor','Test the hold through the next cut and name the first frame that could go.']
    ]),
  portrait:pass('Light a digital actor','technical-art-lead',
    'Keep a subtle expression recognizable in close-up and at gameplay distance.',
    'Compare the same expression on the two cameras with matching light direction.',
    [
      ['character-modeler','Give the facial landmarks and topology test for one expression.'],
      ['rigging-specialist','Check lid contact, mouth closure and cheek volume.'],
      ['cinematographer','Choose the camera distance, perspective and focus mark.'],
      ['lighting-artist','Preserve the important expression with motivated fill.'],
      ['colorist','Match the reference tone through the cut and decoded output.']
    ]),
  spatial:pass('Stage a scene in AR or VR','ui-ux-accessibility-lead',
    'Turn a dramatic beat into a spatial action that remains reachable.',
    'Pause tracking before confirmation and recover without committing a second action.',
    [
      ['xr-interaction-designer','Place the action in space with a seated reach alternative.'],
      ['controls-designer','Specify direct and indirect selection, confirmation and cancel.'],
      ['world-streaming-engineer','Identify the first required surface and its readiness deadline.'],
      ['accessibility-qa-specialist','Test a lost anchor, recenter and an alternate input.']
    ]),
  ongoing:pass('Plan an online world event','game-systems-lead',
    'Introduce a timed change in a persistent world without losing existing progress.',
    'Reconnect after the event ends. Check both the saved state and the visible reward.',
    [
      ['mmorpg-specialist','Choose a shared objective and the difference between solo and group progress.'],
      ['game-economy-designer','Balance repeatable rewards against costs and check conversion loops.'],
      ['multiplayer-engineer','Define authoritative participation and late arrival behavior.'],
      ['database-engineer','Specify durable progress and how repeated claims resolve.'],
      ['live-operations-engineer','Rehearse closure, reconnect and rollback on synthetic accounts.']
    ]),
  languages:pass('Localize a scene and its interface','release-distribution-lead',
    'Preserve the timing of a reveal in dialogue, subtitles and the first prompt.',
    'Watch muted and switch language before the first input. Check the reveal stays in order.',
    [
      ['dialogue-specialist','Mark which word carries the reveal and what the speaker wants.'],
      ['localization-specialist','Carry intent, variables and timing into long and right-to-left text.'],
      ['menu-and-hud-specialist','Lay out subtitle and prompt without covering the action.'],
      ['accessibility-specialist','Check reading time and focus order with expanded text.']
    ]),
  direction:pass('Find a visual language','creative-direction-lead',
    'Make the same moment readable in two genuinely different ways.',
    'Cover the dialogue. Ask what the subject is doing in each version.',
    [
      ['dreamer','Pitch one unexpected image and a quieter alternative.'],
      ['concept-artist','Describe both frames with the same subject and different silhouettes.'],
      ['color-direction-specialist','Place the brightest contrast where the eye should land.'],
      ['overall-design-specialist','Recommend one approach and the compromise it entails.']
    ]),
  draw:pass('Draw a character in motion','art-assets-lead',
    'Block a readable action in three drawings before adding in-betweens.',
    'Play only preparation, contact and recovery. Check feet and eye line.',
    [
      ['2d-artist','Plan line weight, volume guides and shapes at each extreme.'],
      ['animator','Choose held drawings, spacing and one accent on a single frame.'],
      ['vfx-artist','Separate the impact effect from the actor. Keep the pose readable without it.'],
      ['continuity-editor','Find the riskiest cut and specify a match across it.']
    ]),
  creature:pass('Rig a 3D performance','technical-art-lead',
    'Move from a sculpted silhouette to a believable change of weight.',
    'Check the planted foot, cloth contact and facial silhouette in the same pose.',
    [
      ['3d-modeler','Set volume landmarks and deformation loops at the main bend.'],
      ['rigging-specialist','Name the controls, limits and corrective shapes needed for contact.'],
      ['animator','Block the thought, the action and the settle in distinct beats.'],
      ['cloth-and-deformation-specialist','Identify a likely intersection and a collision test.'],
      ['lighting-artist','Use a rim or bounce to preserve the acting silhouette.']
    ]),
  miniature:pass('Animate a miniature','cinematics-editorial-lead',
    'Make a handmade set hold together through a single action.',
    'Compare the first and last pose against a locked camera and lighting reference.',
    [
      ['styling-specialist','Choose a model scale, one visible handmade mark and a finish.'],
      ['blender-build-specialist','Split rigid pieces at pivot points and set a scale reference.'],
      ['animator','Time a miniature move picture by picture and mark a fixed edge.'],
      ['blender-camera-and-shots-specialist','Plan focus and clearance for the miniature lens.']
    ]),
  pixel:pass('Build sprites and tiles','game-systems-lead',
    'Keep a playable silhouette and tile edges stable on a small screen.',
    'Walk across two tiles and change direction at native resolution.',
    [
      ['2d-artist','Set a pixel grid, palette budget and animation anchor.'],
      ['level-designer','Repeat one tile with a readable change in collision.'],
      ['gameplay-systems-engineer','Separate visual frame timing from input and collision.'],
      ['input-and-readability-specialist','Test telegraph visibility and camera motion at integer scale.']
    ]),
  realism:pass('Match a photographed world','technical-art-lead',
    'Make one surface and one performer belong in the same light.',
    'Compare contact, reflections and shadow direction against a measured reference.',
    [
      ['world-model-and-backdrop-specialist','Define a size reference, horizon and source of parallax.'],
      ['texture-and-materials-artist','Separate base color, roughness response and small-scale relief.'],
      ['lighting-artist','Infer the key, fill and bounce. Name what cannot be inferred.'],
      ['blender-camera-and-shots-specialist','Specify perspective, exposure and a move that exposes drift.'],
      ['rendering-and-shader-specialist','Diagnose one way the materials could break under motion.']
    ]),
  wardrobe:pass('Cast and dress the character','creative-director',
    'Reveal the character’s current objective before anyone speaks.',
    'Compare a close-up and full figure with the background replaced by gray.',
    [
      ['character-development-specialist','Choose an observable motive and the gesture that betrays it.'],
      ['casting-director','Set a performance test and two contrasting directions for it.'],
      ['fashion-and-costume-designer','Adapt line, fabric and wear to that gesture.'],
      ['makeup-designer','Keep the face readable under the chosen light and costume.']
    ]),
  narrative:pass('Connect a page, shot and choice','narrative-worlds-lead',
    'Carry one intention through prose, camera and player control.',
    'Skip the film. Check whether the player can still understand the consequence.',
    [
      ['storyline-specialist','State the cause, the decision and its later payoff. Mark proposals.'],
      ['screenwriter','Convey the beat through action and one optional line.'],
      ['storyboard-artist','Choose an entrance frame, a reveal and a way out.'],
      ['gameplay-designer','Give the player a meaningful verb that carries the beat.'],
      ['narrative-continuity-specialist','Check that skipped and watched paths preserve the same facts.']
    ]),
  world:pass('Build a living landscape','environment-simulation-lead',
    'Make an exterior convincing from a high view and on foot.',
    'Trace one gust through water, clothing and foliage at walking speed.',
    [
      ['terrain-generation-specialist','Lay out height, drainage, footing and the horizon.'],
      ['weather-systems-specialist','Choose a weather change and specify its effect on visibility.'],
      ['wind-systems-specialist','Give the wind a speed, direction and pocket of shelter.'],
      ['water-simulation-specialist','Describe the response on the surface and at the bank.'],
      ['foliage-physics-specialist','Stage delayed reactions by plant height and distance.']
    ]),
  city:pass('Turn a location into a playable set','environment-simulation-lead',
    'Connect an exterior to an interior through a doorway at the correct scale.',
    'Walk the threshold in both directions. Verify contact and an off-axis view.',
    [
      ['geospatial-mapping-specialist','List evidence, rights and scale checks for the proposed location.'],
      ['city-generation-specialist','Separate measured facades from inferred geometry and interiors.'],
      ['world-model-and-backdrop-specialist','Identify where a splat needs extra views or a mesh replacement.'],
      ['physics-engineer','Plan collision proxies for the doorway, stairs and floor.'],
      ['map-designer','Keep a landmark legible from the entry and the return route.']
    ]),
  camera:pass('Stage a cinematic sequence','cinematics-editorial-lead',
    'Stage an action, a reaction and a cutaway with motivated camera movement.',
    'Play the cut without sound and trace where the eye moves at each cut.',
    [
      ['film-director','Describe what changes for the performer and the viewer.'],
      ['storyboard-artist','Set a wide frame and the smallest insert that changes its meaning.'],
      ['blender-camera-and-shots-specialist','Specify the lens, camera path and start and end marks.'],
      ['cutaway-and-sequence-planner','Choose the frame to leave the action and the reveal on return.'],
      ['editor','Suggest durations and a tighter alternate assembly.']
    ]),
  sound:pass('Direct voice, sync and sound','audio-performance-lead',
    'Design a performance and sound cue that fit the visual pace.',
    'Listen without picture, then watch muted. Identify the missing cue each time.',
    [
      ['dialogue-performance-director','Set the intention, pause and change of energy.'],
      ['voice-specialist','Suggest two vocal treatments with a consent and recording check.'],
      ['lip-sync-timing-specialist','Name a visible mouth closure and how to time it against the line.'],
      ['sound-effects-designer','Place a sound that supports the action without masking speech.'],
      ['audio-mixer','Balance dialogue, effects and ambience on both speakers and phones.']
    ]),
  play:pass('Return control to the player','game-systems-lead',
    'Make the first decision legible as soon as the camera releases control.',
    'Try the same input just before and just after control returns.',
    [
      ['gameplay-designer','Define the first verb, consequence and visible feedback.'],
      ['controls-designer','Map the input and specify what happens to early presses.'],
      ['playable-film-assembly-specialist','Link the final film cue to a safe player state on each path.'],
      ['playability-specialist','Give a test for a late, missed or repeated input.']
    ]),
  interface:pass('Design menus and readable signals','ui-ux-accessibility-lead',
    'Translate the picture palette into an interface that remains readable in motion.',
    'Use grayscale, a small display and keyboard navigation on the busiest frame.',
    [
      ['ui-ux-designer','Set the information order for one task and a visible focus state.'],
      ['icon-artist','Sketch the positive and negative shapes for a distinct action icon.'],
      ['menu-and-hud-specialist','Reserve caption and touch space over a moving image.'],
      ['accessibility-specialist','Supply a second cue for every color-only signal and a reduced-motion path.']
    ]),
  engine:pass('Match a real-time renderer','engineering-lead',
    'Translate the intended look into a repeatable engine setup.',
    'Compare an unlit reference, a lit frame and a moving build on target hardware.',
    [
      ['rendering-and-shader-specialist','Separate material response, light, tone curve and screen effects.'],
      ['texture-and-materials-artist','Specify color spaces, channel packing and a scale reference.'],
      ['asset-import-and-performance-specialist','Plan a low-cost import and reproducible frame budget.'],
      ['performance-qa-specialist','Design a test for frame time, memory and shader hitches.']
    ]),
  proof:pass('Review the finished treatment','qa-playtest-lead',
    'Challenge the look at delivery size before asking for a final render.',
    'Keep the same camera and action. Change one variable and record the difference.',
    [
      ['color-gradients-specialist','Look for clipped highlights, banding and lost shadow detail.'],
      ['accessibility-qa-specialist','Specify a readability test in motion and at small sizes.'],
      ['performance-qa-specialist','Choose an expensive frame and a repeatable timing comparison.'],
      ['independent-evidence-reviewer','Separate checks still needed from observed results.']
    ]),
  deliver:pass('Prepare screen and store versions','release-distribution-lead',
    'Carry the same focal signal through a film master and a playable build.',
    'Compare delivery files with the same reference on a second display.',
    [
      ['film-delivery-specialist','Propose a color, range and caption check for the target master.'],
      ['platform-integration-specialist','Flag differences in display modes and preview surfaces.'],
      ['packaging-specialist','Separate permitted assets, private production notes and reproducible settings.'],
      ['publishing-coordinator','Identify the evidence and creator decisions needed before release.']
    ]),
  campaign:pass('Cut a trailer and ad','marketing-audience-lead',
    'Turn the visual promise into a short trailer and a vertical ad.',
    'Check the first frame on a phone, then compare its promise to the actual work.',
    [
      ['audience-researcher','Name one target viewer and the need to test.'],
      ['positioning-strategist','Distill the promise into a concrete visual hook.'],
      ['trailer-and-shorts-producer','Outline the reveal, proof and end frame for two aspect ratios.'],
      ['store-copywriter','Pair the image with a truthful short line and one action.'],
      ['campaign-analyst','Define a fair comparison and the signal that would change the cut.']
    ]),
  toonacting:treatment('toonacting','technical-art-lead',
    'Make a visual joke land with readable extremes and a held reaction.',
    'Set the windup, most distorted shape and held reaction.',
    [
      ['cel-animator','Assign the keys and frame counts around the accent.'],
      ['inbetween-artist','Draw a path from the planted pose through the stretch.'],
      ['2d-effects-animator','Give the accent an optional trail that clears the expression.'],
      ['animation-checker','Catch lost frames or a smear that covers the stare.']
    ]),
  animecut:treatment('animecut','cinematics-editorial-lead',
    'Carry one emotional turn across a short layered cut on a drawing budget.',
    'Choose the held layout, layer exposures and one moving accent.',
    [
      ['animation-layout-artist','Stage the eye line, moving layer and safe camera border.'],
      ['cel-animator','Map held and changing drawings onto the exposure sheet.'],
      ['2d-effects-animator','Time one foreground effect and its exit from the face.'],
      ['editor','Set the out point and an alternate cut that keeps the accent.']
    ]),
  featurepose:treatment('featurepose','cinematics-editorial-lead',
    'Stage one decision through gaze, support and a staggered settle.',
    'Choose a silent pose change, weight transfer and delayed settle.',
    [
      ['rigging-specialist','Set the support controls and the safe range for the breakdown.'],
      ['animator','Block the main poses and offset the recovery.'],
      ['facial-animator','Make the gaze lead the body and soften into the final pose.'],
      ['cinematographer','Check the eyes and silhouette through the camera move.']
    ]),
  platefit:treatment('platefit','technical-art-lead',
    'Match a rendered object to a real shot through a camera move.',
    'Choose camera evidence, ground contact and an image comparison.',
    [
      ['blender-camera-and-shots-specialist','Derive a candidate lens and move from the plate markers.'],
      ['lighting-artist','Match the nearest real shadow, bounce and highlight.'],
      ['compositor','Plan matte edges, depth and motion softness at the crossing.'],
      ['colorist','Compare the insert with a photographed surface across the cut.']
    ]),
  futurekit:treatment('futurekit','art-assets-lead',
    'Build one design rule into a prop, a room and a distant landmark.',
    'Trace a daily habit into a repeated form and one visible exception.',
    [
      ['prop-artist','Show which piece someone would grasp, replace or repair.'],
      ['texture-and-materials-artist','Choose the repeated finish and its worn state.'],
      ['environment-artist','Repeat the part in a room and on the skyline.'],
      ['lighting-artist','Make one landmark read with its lights off.']
    ]),
  claytake:treatment('claytake','technical-art-lead',
    'Prepare a miniature gesture that another animator could resume.',
    'Record the stage, pose increments and a safe place to restart.',
    [
      ['rigging-specialist','Plan support, travel limits and removable parts.'],
      ['cinematographer','Frame the swaps and a static reference outside the action.'],
      ['lighting-artist','Choose a constant lighting reference for the restart.'],
      ['animation-checker','Count holds, identify a bad pickup and name the frame to retake.']
    ]),
  vstage:treatment('vstage','cinematics-editorial-lead',
    'Rehearse a camera move across a practical foreground and a virtual extension.',
    'Bound the seam, lens, tracked move and fallback plate.',
    [
      ['world-model-and-backdrop-specialist','Place the virtual extension and cover both camera extremes.'],
      ['lighting-artist','Match the practical light and flag unwanted screen spill.'],
      ['rendering-and-shader-specialist','Identify the timing and display checks for the reversal.'],
      ['compositor','Specify the offline replacement and its alignment check.']
    ]),
  spritegrid:treatment('spritegrid','art-assets-lead',
    'Hold a readable sprite silhouette and pivot through a moving loop.',
    'Set the cell, protected cluster and motion offsets.',
    [
      ['2d-artist','Construct a sprite and backdrop at the native size.'],
      ['gameplay-animator','Choose the action frame and a return to idle with no slide.'],
      ['color-direction-specialist','Separate the action from light and dark backgrounds.'],
      ['rendering-and-shader-specialist','Specify sampling, scaling and a scroll comparison.']
    ]),
  lowmesh:treatment('lowmesh','art-assets-lead',
    'Keep an object recognizable when the lighting, angle or detail level changes.',
    'Choose outline breaks, flat planes and the first distant simplification.',
    [
      ['3d-modeler','Place the edges that preserve the profile at two distances.'],
      ['texture-and-materials-artist','Align material boundaries with the facets.'],
      ['rendering-and-shader-specialist','Set shading boundaries and test the model under side light.'],
      ['asset-import-and-performance-specialist','Check the exported model at both detail levels.']
    ]),
  paperjoint:treatment('paperjoint','technical-art-lead',
    'Build a hinged gesture that can play forward and back without a gap.',
    'Set a part hierarchy, hidden joint coverage and the crossing frame.',
    [
      ['2d-artist','Separate pieces and extend hidden material behind each hinge.'],
      ['rigging-specialist','Place pivots, parent links and rotation stops.'],
      ['animator','Block a hand crossing and the return to the neutral pose.'],
      ['compositor','Check seams and layer order at each crossing.']
    ]),
  titlemove:treatment('titlemove','cinematics-editorial-lead',
    'Leave room to read a title in a wide frame and a vertical cut.',
    'Set line breaks, readable hold and a reduced-motion layout.',
    [
      ['ui-ux-designer','Reserve caption space and the area used by controls.'],
      ['color-direction-specialist','Choose a contrast treatment for two background extremes.'],
      ['compositor','Set entry and exit motion around a steady reading interval.'],
      ['film-delivery-specialist','Compare wide, portrait and reduced-motion versions.']
    ])
};

export function suggestedPass(look){
  if(look.world==='neon')return 'city';
  if(look.world==='wild')return 'world';
  return ({cartoon:'cel',anime:'cel',feature:'creature',realism:'realism',cinema:'camera',
    gouache:'direction',ink:'draw',clay:'miniature',pixel:'pixel',lowpoly:'engine',
    cutout:'miniature',custom:'direction'})[look.primary];
}
