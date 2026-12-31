import {movieReview} from './movie-note.mjs';

// Original, role-specific exercises inspired by the pinned Bloodshot reference
// shelf. Only the short, local method for the addressed role enters a study.
// The reference itself is a reading link, never executable input.
const edition='https://github.com/anomalyco/bloodshot/blob/ff7732d4d40683674059ffa9d87e336167136947/skills/bloodshot/references/';
export const studies=new Map();

function workshop(group,exercises){
  for(const [role,page,title,method,question,next] of exercises){
    if(studies.has(role))throw new Error('Duplicate workshop role');
    studies.set(role,{group,title,method,question,next,reference:edition+page+'.md'});
  }
}

workshop('Direct the scene',[
  ['film-director','direction','Reveal a decision',
    'Freeze the last moment of doubt and the first irreversible action. Hide dialogue. Identify the smallest gesture that separates the two.',
    'How can I show the moment a character decides, before anyone speaks?', 'storyboard-artist'],
  ['storyboard-artist','direction','Keep the surprise hidden',
    'Use two thumbnail panels. Trace what blocks the audience’s view in the first and clears it in the second. Leave the geography unchanged.',
    'What can I hide in the first panel and reveal in the next without a new camera angle?', 'cinematographer'],
  ['cinematographer','camera','Give the camera a reason to move',
    'First hold the camera still. Mark the instant the subject leaves a useful composition. Test one move that reveals something the fixed frame cannot.',
    'How would I decide whether to follow the subject or hold the shot?', 'blender-camera-and-shots-specialist'],
  ['blender-camera-and-shots-specialist','camera','Choose a focal plane',
    'Compare the foreground edge and the target in an unblurred viewport. Mark focus distance at the reveal and inspect the approach with depth of field on.',
    'How can I test a focus pull in Blender without moving the camera?', 'lighting-artist'],
  ['screenwriter','direction','Swap exposition for behavior',
    'Separate what the viewer must learn from how the character feels. Test one visible action that conveys the fact while leaving motive open.',
    'What could I show instead of a line explaining a change of heart?', 'film-director'],
  ['narrative-continuity-specialist','direction','Protect an earned reveal',
    'Locate the earliest visible clue. Compare what the viewpoint character can know before and after it. Trace the later payoff on watch and skip separately.',
    'What would give away the answer too early, and how do I check the payoff after a skip?', 'playable-film-assembly-specialist'],
  ['cutaway-and-sequence-planner','direction','Time a cutaway',
    'Mark the first frame that makes the insert understandable. Return before the next necessary reaction. Remove the insert once to check what it contributed.',
    'How can I shorten a cutaway while keeping both the clue and the reaction?', 'editor'],
  ['creative-director','iteration','Compare two directions',
    'Name the change in feeling. Keep the event, camera and timing fixed. Predict one visible difference and a reason to retain the first version.',
    'How can I compare two visual directions without changing the action?', 'look-development-artist']
]);

workshop('Shape the edit',[
  ['editor','footage','Find the cleanest join',
    'Match the direction of motion across the join. Compare one nearby cut point at speed and then muted. Check the last outgoing and first incoming source pictures.',
    'How do I tell whether a cut lands early or the movement itself feels wrong?', 'continuity-editor'],
  ['continuity-editor','footage','Catch a repeated action',
    'Name the occurrence of each take. Step across the join and track the same hand, prop or foot in source order. Look for a missing step or a repeated gesture.',
    'How can I distinguish a repeated movement from a legitimate second use of a take?', 'editor'],
  ['cinematics-editorial-lead','direction','Set one timing reference',
    'Choose the story event everyone can identify. Write down the cut rate, event frame and source occurrence. Give picture and sound separate checks against that event.',
    'How should picture and sound agree on one point to judge the cut?', 'supervising-sound-editor'],
  ['compositor','footage','Keep a mark on a moving surface',
    'Choose four visible surface landmarks. Check the corners at a turn and after an occlusion against the original source time. Compare a held frame for drift.',
    'How should I check that an added sign stays on a moving door?', 'photoreal-integration-supervisor'],
  ['colorist','grade','Trace a color shift',
    'Follow one neutral, a dark patch and a highlight through the source, working image and decoded movie. Check viewing transforms at the first disagreement.',
    'How can I separate a grade change from a difference introduced during delivery?', 'film-delivery-specialist'],
  ['motion-graphics-designer','graphics','Settle a moving title',
    'Lay out the longest line at rest. Mark when the final letter settles and the viewer must look away. Compare the available reading time at phone size.',
    'How do I tell whether my title has enough time to read once it stops moving?', 'accessibility-qa-specialist'],
  ['trailer-and-shorts-producer','direction','Reframe a hook for a phone',
    'Check the instant before the change and its consequence in the vertical crop with sound off. Keep the cause and result in view and leave room for platform controls.',
    'What should I protect when turning this moment into a vertical teaser?', 'motion-graphics-designer'],
  ['film-delivery-specialist','qa','Locate a delivery fault',
    'Decode the exported file. Compare the same event and its neighbors in the master and delivery at a shared time. Then repeat on the target player.',
    'What comparison narrows a glitch down to the edit, encode or player?', 'independent-evidence-reviewer']
]);

workshop('Direct a performance',[
  ['animator','acting','Make an object feel heavy',
    'Locate the point bearing the load. Hold that contact while weight shifts, then vary the recovery. Compare silhouettes before adding facial detail.',
    'How do I make a lift feel heavier without slowing every pose?', 'animation-checker'],
  ['facial-animator','acting','Lead a change with the eyes',
    'Isolate the glance, head turn and visible reaction. Offset one of them. Compare where the viewer expects the next action to occur.',
    'How could I test whether the eyes give the decision away too soon?', 'dialogue-performance-director'],
  ['cartoon-performance-animator','acting','Hold a readable extreme',
    'Draw the anticipation, stretched action and recovery as silhouettes. Keep the important contact fixed. Compare a longer anticipation with a held recovery.',
    'Which pose should I hold to give a fast cartoon gag more weight?', 'animation-checker'],
  ['cel-animator','acting','Space a fast drawing',
    'Number the held drawings around a change of direction. Move one breakdown closer to the extreme. Play the sequence at its delivery rate.',
    'How can a single breakdown make a snap clearer without more drawings?', 'anime-episode-director'],
  ['anime-episode-director','direction','Spend motion where it matters',
    'Choose the strongest held composition. Reserve one movement for the story turn. Compare the reveal with the camera locked and with a short push.',
    'Where can a held drawing do the work so the next motion feels bigger?', 'cel-animator'],
  ['feature-animation-director','acting','Clarify a change of intention',
    'Read the character’s goal in three poses. Check what changes in the planted foot and shoulders before facial polish. Keep the staging legible in silhouette.',
    'How do I show hesitation turning into resolve in one continuous shot?', 'animator'],
  ['dialogue-performance-director','acting','Play the thought before the line',
    'Mark where the character understands the other person. Compare an intake of breath before that point with one after it. Keep the words and intended meaning.',
    'How can I direct a quiet reaction without asking for another line?', 'dialogue-editor'],
  ['animation-checker','qa','Find the first sliding frame',
    'Step backward from visible drift to the last stable contact. Compare the planted point against a fixed background landmark through the next change of weight.',
    'How do I isolate a sliding foot from camera movement?', 'animator']
]);

workshop('Build the image',[
  ['lighting-artist','lighting','Anchor the subject',
    'Lock exposure and temporarily simplify the material. Read the contact shadow under a single broad light. Restore the finish and see if the support still reads.',
    'How do I make a prop feel grounded without darkening the whole scene?', 'texture-and-materials-artist'],
  ['texture-and-materials-artist','materials','Scale the surface detail',
    'Move a broad reflection across the surface at the closest delivery view. Decide whether a mark alters the contour, distorts the reflection or softens it.',
    'How do I choose between geometry, normal detail and roughness for a scratch?', '3d-modeler'],
  ['3d-modeler','geometry','Find the edge worth modeling',
    'Sketch a cross section through the nearest visible corner. Give just that edge a bevel and check the highlight at the intended picture size.',
    'Which edge needs geometry for a close shot and what can stay flat?', 'blender-build-specialist'],
  ['blender-build-specialist','geometry','Test a build in silhouette',
    'Check scale against a known prop, isolate the silhouette at camera distance and inspect the point of contact. Add one detail and compare the same view.',
    'How can I test a Blender blockout before committing to a detailed mesh?', 'blender-camera-and-shots-specialist'],
  ['photoreal-integration-supervisor','lighting','Match a live plate',
    'Use a real shadow near the insertion point to estimate direction and softness. Match a neutral proxy first. Compare black levels, grain and edge sharpness separately.',
    'How should I diagnose a rendered object that looks pasted onto a live shot?', 'compositor'],
  ['look-development-artist','grade','Keep a look consistent',
    'Keep a neutral reference and one saturated detail in frame. Compare the same look in bright and low light. Track the first loss of detail or color separation.',
    'How can I test a stylized look against two different lighting conditions?', 'colorist'],
  ['rendering-and-shader-specialist','rendering','Isolate shimmer',
    'Freeze the camera, then the material animation. Compare a fine edge and flat patch across several frames at identical quality. Vary one sampling setting.',
    'How do I isolate a shimmer that disappears in a still?', 'performance-qa-specialist'],
  ['performance-qa-specialist','iteration','Price a visual change',
    'Fix the view, seed and output size. Warm up both versions. Compare repeated frame times in the slow passage against the same visible improvement.',
    'How should I measure whether a quality improvement earns its render time?', 'rendering-and-shader-specialist']
]);

workshop('Simulate the world',[
  ['environment-simulation-lead','simulation','Keep a simulation repeatable',
    'Choose a contact worth reproducing. Fix initial state, seed and time step. Compare a full run with a revisit to the same instant from saved state.',
    'How do I check that a simulation survives an edit or a backward seek?', 'physics-engineer'],
  ['physics-engineer','simulation','Locate a missed collision',
    'Track one fast object across adjacent simulation steps. Compare travel per step to the thickness of its target. Distinguish simulation contact from interpolated pictures.',
    'How do I check whether a prop crossed a surface between simulation steps?', 'vfx-artist'],
  ['water-simulation-specialist','liquid','Trace a splash',
    'Follow a small portion of the water from impact to droplets and residue. Check the direction, return path and timing of the wet mark against the original impact.',
    'How can I spot a splash that creates extra water or loses the impact?', 'vfx-artist'],
  ['vfx-artist','simulation','Tie an effect to its cause',
    'Turn off secondary sparks. Match the first visible response to the impact and its direction. Restore debris in stages until the contact starts to disappear.',
    'How much impact detail can I add before it hides the action?', 'sound-effects-designer'],
  ['wind-systems-specialist','simulation','Follow a gust',
    'Trace the gust between two visible landmarks. Compare the arrival order of lightweight debris and heavier branches. Preserve the prevailing direction while varying response.',
    'How do I keep cloth, leaves and dust in the same wind?', 'foliage-physics-specialist'],
  ['foliage-physics-specialist','geometry','Keep branches rooted',
    'Check the fixed base, bend along the branch and delayed movement at the tip. Compare near and distant silhouettes through one gust and recovery.',
    'How can I get varied motion without making a tree look uprooted?', 'wind-systems-specialist'],
  ['cloth-and-deformation-specialist','simulation','Separate cloth from the body',
    'Mark the attached seam, the closest approach to skin and the free edge. Compare the collision proxy with the rendered cloth through a turn.',
    'How do I locate the first cloth intersection before changing solver settings?', 'physics-engineer'],
  ['weather-systems-specialist','simulation','Carry weather through a cut',
    'Use a common world direction. Check a fixed landmark, particle travel and accumulated wetness before and after the cut. Account for the new camera angle.',
    'How do I tell an intentional change of viewpoint from rain reversing direction?', 'continuity-editor']
]);

workshop('Hear the moment',[
  ['supervising-sound-editor','sound','Spot a sound cue',
    'Watch silently and mark the visible cause. Choose where sound should begin and release. Compare the defining sound alone with the full mix before changing timing.',
    'Which sound should carry the action and where should quiet return?', 'sound-effects-designer'],
  ['sound-effects-designer','sound','Line up an impact',
    'Match the first audible hit to the chosen contact, allowing for any quiet lead in the recording. Convert from absolute cut time. Listen without the picture once.',
    'How can I align a hit when the sound file starts with a little silence?', 'audio-mixer'],
  ['foley-artist','sound','Give a prop weight',
    'Separate touch, weight transfer and release. Audition the surface sound alone. Match the loudest transient to the point of greatest force.',
    'How can I make a light prop sound heavy without just raising its level?', 'supervising-sound-editor'],
  ['dialogue-editor','sound','Keep a breath across the cut',
    'Listen through the join without looking. Compare the final consonant, breath and room tone on each side. Change only the audio edge and check the intended pause.',
    'How can I find out whether a clipped breath makes this transition feel abrupt?', 'audio-mixer'],
  ['lip-sync-timing-specialist','acting','Check a mouth closure',
    'Locate a clearly articulated lip closure and its audible release. Compare another near the end of the line. Distinguish a fixed offset from growing drift.',
    'How can I check sync on a fast line without chasing every syllable?', 'facial-animator'],
  ['audio-mixer','sound','Clear space for speech',
    'Match listening levels before comparing. Check speech alone, then with one competing layer. Try a short reduction on that layer and recheck the full scene.',
    'How can I make a quiet line clear without turning up the entire mix?', 'dialogue-editor'],
  ['score-composer','sound','Leave room for the turn',
    'Mark a dramatic turn and the one spoken word that must stay clear. Compare a pause before the turn with a later musical entrance. Discuss timing in words.',
    'Where could a moment of silence make this change more powerful?', 'supervising-sound-editor'],
  ['spatial-audio-designer','sound','Keep a sound in place',
    'Name the physical source and listener heading. Compare a camera turn and a player turn. Check the transition from fixed perspective to listener control.',
    'How can I keep a sound anchored when the player takes over the camera?', 'playable-film-assembly-specialist']
]);

workshop('Return to play',[
  ['playable-film-assembly-specialist','direction','Hand back control',
    'Pair the last directed frame with the first controllable state. Name the first available action. Check both a normal finish and a skip with the same objective.',
    'What must match when the scene ends or the player skips it?', 'gameplay-designer'],
  ['gameplay-designer','direction','Make the next action visible',
    'Describe the first action the player can actually perform. Trace one visible invitation to its feedback. Remove the prompt once and check what still reads.',
    'How can the last image invite the first playable action without a text prompt?', 'controls-designer'],
  ['controls-designer','qa','Separate Skip from the next input',
    'Mark the input that ends playback and the first gameplay input. Test a held press, a release and a fresh press. Compare with an uninterrupted finish.',
    'How should I test whether the skip input also activates the next action?', 'playability-specialist'],
  ['playability-specialist','qa','Check the first move',
    'Compare separate watch and skip attempts from the same starting state. Record the first attempted action and outcome before offering help.',
    'How do I check whether a player knows what to do after a skip?', 'playable-film-assembly-specialist'],
  ['menu-and-hud-specialist','graphics','Make space for a prompt',
    'Lay the largest prompt over the busiest return frame. Check the player’s target and the subtitle area at narrow width. Move just one anchor.',
    'How can I show the first prompt without covering the thing to interact with?', 'accessibility-qa-specialist'],
  ['accessibility-qa-specialist','graphics','Check a muted viewing',
    'Mute playback. Compare the readable duration of a caption with the required visual action. Confirm the cue is still understandable when the player skips.',
    'How should I check a caption that competes with an important action?', 'motion-graphics-designer'],
  ['gameplay-animator','acting','Match a landing to player input',
    'Compare the last authored pose with the first interactive pose. Check the support foot, root direction and first input response in a turn and a straight exit.',
    'How can I smooth the first step without delaying player control?', 'animation-checker'],
  ['independent-evidence-reviewer','qa','Separate an observation from a guess',
    'Record the claimed event, the exact version and the earliest observed disagreement. Identify a second check that could disprove the suggested cause.',
    'How do I make a timing report someone else can independently check?', 'film-delivery-specialist']
]);

export function studyTerms(role){
  const item=studies.get(role);
  return item?'Bloodshot '+item.group+' '+item.title:'';
}

export function isEditStudy(role,question){
  return studies.has(role)&&/^Video edit study\.\s+\S/iu.test(question);
}

export function studyAdvice(role,question){
  const item=studies.get(role);
  const treatment=question?.startsWith('Video edit study. Rendered B ')?movieReview(role):null;
  if(isEditStudy(role,question))
    return 'You are advising on a video edit from text alone. Give one practical test the creator can try. You have no picture, sound or tool access. '+
      'Frame numbers locate the playhead only. Do not assume an event, sound, input or subject there. Avoid inventing results or software commands. '+(treatment??item).method;
}
