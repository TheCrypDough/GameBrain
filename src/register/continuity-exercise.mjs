import {options} from '../skill-choices.mjs';
import {crafts} from '../screenplay/breakdown-exercise.mjs';

export const continuityGuide='Choose one offered comparison and one check for your job. Explain how the creator can isolate the change. No footage, audio, notes or tools are available.';

const tests={
  'continuity-editor':{
    trace:'Pick one detail and follow it in story order. Mark the first unexplained change, even across a cutaway.',
    turn:'Trace the side of the body or set that carries the detail. Does a reverse angle explain the change?',
    variant:'Compare the two registered states against the intended moment of change. Keep a deliberate reveal.'
  },
  'film-director':{
    block:'Try shifting the blocking just enough to clear the detail. Keep the gesture and its timing.',
    camera:'Rehearse the same action from a slightly higher angle. Can the viewer see the detail without losing the reaction?',
    pickup:'Sketch one short insert that explains the change. Compare with and without it before ordering another take.'
  },
  editor:{
    trim:'Find the last readable pose and the first matching reaction. Try a shorter join in a separate cut.',
    insert:'Trace what the audience knows at each appearance. Would a cutaway hide a mistake or hide a clue?',
    order:'Compare the order of the two states with the action. Check whether the reveal comes too soon.'
  },
  'asset-librarian':{
    version:'Check the version on each placed take against the selected set. Flag any disagreement before replacing a file.',
    reuse:'Look for a matching variant in the register. Verify its credit and permitted use before asking for another render.',
    proxy:'Check both plans for a proxy. Match the original file and trim before spending time on a pickup.'
  },
  'playability-specialist':{
    skip:'Watch and then skip. Check whether the same detail is present when control returns.',
    clue:'Skip the scene. Can a player still identify the clue they need for the next decision?',
    state:'Compare the objective and inventory on both paths. Check for a reward or state change applied twice.'
  }
};

export function continuityExercise(role,plan){
  if(!plan)return;
  const [specialist,one,two,three]=crafts[plan.code];
  const checks=role===specialist?{one,two,three}:tests[role];
  if(!checks)return;
  const list=Object.entries(checks).map(([id,line])=>id+' — '+line).join(' ');
  return options({side:Object.keys(plan.cues),test:Object.keys(checks)},
    'Choose a comparison from the question and a check for your own job. '+list,
    ({side,test})=>'Try · '+side+'\nWhy · '+plan.cues[side]+'\nCheck · '+checks[test]);
}
