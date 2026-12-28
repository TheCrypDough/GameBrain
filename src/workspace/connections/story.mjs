import {insideLinks} from '../../figure/inside-roles.mjs';
import {payoffPasses} from '../../figure/payoff-roles.mjs';
import {intercutPasses} from '../../levels/intercut-roles.mjs';
import {connected} from './connected.mjs';

export const story={
  meeting:{
    'narrative-worlds-lead':['Find a story beat that makes the creative intent visible.',
      ['creative-director','north']],
    'art-assets-lead':['Choose a visible subject that carries the beat.',
      ['creative-director','north'],['narrative-worlds-lead','beat']],
    'producer-coordinator':['Size a first test around the people and assets it needs.',
      ['creative-director','testFrame'],['narrative-worlds-lead','owners'],['art-assets-lead','breakdown']],
    'main-studio-agent':['Reconcile the creative direction with the first feasible step.',
      ['creative-director','north'],['narrative-worlds-lead','beat'],['producer-coordinator','path']]
  },
  spark:{
    'inspiration-researcher':['Find useful influences for both ideas without merging them.',
      ['dreamer','premise','second']],
    'creative-director':['Choose a direction and explain what makes it distinct.',
      ['dreamer','premise','second'],['inspiration-researcher','transform']],
    'producer-coordinator':['Estimate a test that can separate the two ideas.',
      ['dreamer','proof'],['creative-director','testFrame']],
    'project-lead':['Make the smallest convincing result the first milestone.',
      ['creative-director','north'],['producer-coordinator','scope','reserve']]
  },
  fiction:{
    'storyline-specialist':['Make the turn follow from a motive under pressure.',
      ['character-development-specialist','drive','pressure']],
    'prose-writer':['Write the turning point and plant a detail that pays off.',
      ['character-development-specialist','drive'],['storyline-specialist','causality','seed']],
    'narrative-continuity-specialist':['Check that the final image follows from the choice.',
      ['character-development-specialist','change'],['prose-writer','turn','image']]
  },
  lore:{
    'game-writer':['Make a world rule matter by forcing a decision.',
      ['worldbuilding-specialist','law','pressure']],
    'immersiveness-specialist':['Show the rule in a detail the audience can notice.',
      ['worldbuilding-specialist','evidence'],['game-writer','moment']],
    'narrative-continuity-specialist':['Track whether the changed world still follows its rule.',
      ['worldbuilding-specialist','law'],['game-writer','state'],['immersiveness-specialist','continuity']]
  },
  payoff:connected(payoffPasses,{
    'character-development-specialist':'Give the earlier thread a personal cost.',
    'narrative-systems-designer':'Turn the seed and motive into two possible later states.',
    'game-writer':'Ask the later question in a way that reflects the earlier choice.',
    'screenwriter':'Write two answers that express the cost of the change.',
    'narrative-continuity-specialist':'Check both answers after watching and after skipping.'
  }),
  takeover:connected(insideLinks,{
    'narrative-systems-designer':'Turn the change of control into a decision with stakes.',
    'gameplay-designer':'Give the player two actions that answer the question.',
    'animator':'Distinguish the two actions before dialogue confirms them.',
    'screenwriter':'Match both response lines to what the actor shows.',
    'editor':'Match the cut back to the result of each action.'
  }),
  intercut:connected(intercutPasses,{
    'cutaway-and-sequence-planner':'Find a reveal that helps the player decide.',
    'editor':'Place the cut exactly when the reveal becomes legible.',
    'narrative-continuity-specialist':'Track what the player knows on each side of the cut.',
    'playable-film-assembly-specialist':'Return control with the intended action and remembered facts intact.',
    'playability-specialist':'Compare playing through with skipping straight to the return.'
  }),
  board:{
    'film-director':['Choose a viewpoint across the whole change.',
      ['screenwriter','setup','turn','payoff']],
    'storyboard-artist':['Show the turn from the chosen point of view.',
      ['screenwriter','turn'],['film-director','viewpoint','reveal']],
    'cutaway-and-sequence-planner':['Find a useful insert and a natural place to come back.',
      ['storyboard-artist','setup','turn','payoff']],
    'editor':['Keep the change readable across the cutaway.',
      ['storyboard-artist','turn'],['cutaway-and-sequence-planner','insert','return']]
  },
  take:{
    'cinematographer':['Place camera movement around what the actor must do.',
      ['film-director','intent','blocking']],
    'video-prompt-specialist':['Describe one shot the camera can actually make.',
      ['film-director','choice'],['cinematographer','composition','move']],
    'continuity-editor':['Compare screen direction and visible details across takes.',
      ['film-director','blocking'],['cinematographer','match'],['video-prompt-specialist','continuity']]
  },
  adaptation:{
    'screenwriter':['Stage the change without losing the voice of the passage.',
      ['prose-writer','passage','turn','voice']],
    'cinematographer':['Compose the picture that hands off to the next medium.',
      ['screenwriter','scene','out']],
    'narrative-systems-designer':['Let a player make the decision implied by the last image.',
      ['prose-writer','turn'],['screenwriter','out'],['cinematographer','composition']],
    'narrative-continuity-specialist':['Check that the same story fact holds across prose, film and play.',
      ['prose-writer','turn'],['screenwriter','scene'],['narrative-systems-designer','paths']]
  },
  narrative:{
    'screenwriter':['Put the cause and an early clue into a scene.',
      ['storyline-specialist','causality','seed']],
    'storyboard-artist':['Choose the images the viewer needs before control returns.',
      ['screenwriter','scene','out']],
    'gameplay-designer':['Make the first playable action follow from the last image.',
      ['storyline-specialist','seed'],['screenwriter','out'],['storyboard-artist','exit']],
    'narrative-continuity-specialist':['Check what the player knows after skipping or retrying.',
      ['storyline-specialist','causality'],['storyboard-artist','turn'],['gameplay-designer','retry']]
  },
  camera:{
    'storyboard-artist':['Break the movement into clear changes of attention.',
      ['film-director','intent','blocking']],
    'blender-camera-and-shots-specialist':['Keyframe the camera around the three planned images.',
      ['storyboard-artist','first','turn','exit']],
    'cutaway-and-sequence-planner':['Choose a cutaway that returns to the same action.',
      ['storyboard-artist','turn'],['blender-camera-and-shots-specialist','keys','clearance']],
    'editor':['Find the shortest cut that preserves the intended reveal.',
      ['storyboard-artist','exit'],['blender-camera-and-shots-specialist','keys'],['cutaway-and-sequence-planner','return']]
  },
  play:{
    'controls-designer':['Choose a first input the player can recognize immediately.',
      ['gameplay-designer','beat','pressure']],
    'playable-film-assembly-specialist':['Make control consistent after watching, skipping or retrying.',
      ['gameplay-designer','retry'],['controls-designer','binding','cancel']],
    'playability-specialist':['Test the same first action on both routes into the scene.',
      ['gameplay-designer','beat'],['playable-film-assembly-specialist','skip','rejoin']]
  }
};
