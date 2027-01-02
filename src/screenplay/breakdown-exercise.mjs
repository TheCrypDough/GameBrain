import {kinds} from '../references/codes.mjs';
import {options} from '../skill-choices.mjs';

// The creator supplied codes, not footage. Each choice is a check the
// creator can run, never a claim that someone examined a private asset.
export const crafts={
  CH:['casting-director','Compare the two most different expressions.','Match the silhouette before checking the close-up.','Check that each role has a distinct performer.'],
  WD:['fashion-and-costume-designer','Follow the seams through the change of pose.','Match the fastenings before and after each cut.','Check how the fabric moves when the performer turns.'],
  LO:['environment-artist','Pick a landmark that remains visible in both directions.','Trace how the performer enters and leaves each space.','Check horizon height against the return angle.'],
  PR:['prop-artist','Match the grip just before and after contact.','Track what is full, empty or damaged across the cut.','Check scale in a hand and at rest.'],
  VO:['voice-specialist','Compare the stress on a repeated word.','Match the breath at the join between takes.','Check pronunciation against the approved guide.'],
  ST:['production-designer','Compare the largest light and dark shapes.','Check that a recurring detail keeps the same visual meaning.','Test recognition in silhouette.'],
  LT:['lighting-artist','Trace which side casts a shadow.','Check the key direction on a reverse angle.','Compare the brightest point before and after a cut.'],
  TX:['texture-and-materials-artist','Check the texture scale next to a familiar object.','Compare surface wear under a new light.','Look for seams on a moving edge.'],
  MD:['3d-modeler','Check height and pivot against the intended floor.','Test the silhouette at viewing distance.','Check the collision shape around a moving joint.'],
  BL:['blender-build-specialist','Check scene scale against the camera height.','Reopen the linked scene and look for missing dependencies.','Verify the active camera and frame range before a test render.'],
  MV:['animator','Check the planted foot at the handoff.','Compare the direction of travel across the change.','Check the pose at first contact.'],
  PL:['editor','Match eyelines across the proposed join.','Check the source trim against the reaction.','Compare a still on either side of the edit.'],
  FX:['sound-effects-designer','Align the attack with first contact.','Check the tail in the following scene.','Listen once without the picture to test distance.'],
  MU:['score-composer','Check the space left for dialogue.','Compare the cue exit with the next scene’s opening.','Try the transition with the cue muted.'],
  SC:['screenwriter','Match the selected beat to the intended revision.','Check what the next scene assumes the audience knows.','Identify the last action that must survive a trim.']
};
const checks={
  'asset-librarian':{
    attention:'Check the register for missing versions or pins before ordering new work.',
    latest:'Confirm which references can follow the latest file. Mark a version before a reshoot.',
    ready:'Trace a pinned file to its credit and permitted uses before reuse.'
  },
  'continuity-editor':{
    changes:'Compare variants and revisions in story order. Mark the moment the change should occur.',
    reuse:'Follow the same revision across scenes. Record one detail to carry into the next shot.',
    all:'Check the state of the first visible item against the last scene where it appears.'
  }
};
const labels={attention:'Needs attention',latest:'Follows latest',ready:'Pinned',changes:'Different variants or revisions',
  reuse:'In several scenes',all:'All mentions'};
const types=new Map(Object.values(kinds));
function actions(role,plan){
  if(Object.hasOwn(checks,role)){
    const available={latest:plan.follows,changes:plan.changes,reuse:plan.repeated};
    const items=Object.entries(checks[role]).filter(([name])=>!Object.hasOwn(available,name)||available[name]);
    if(items.length===1)items.push(['all','Record the story moment that first requires each marked item.']);
    return items.map(([show,line])=>({label:labels[show],show,line}));
  }
  const prefix=plan.crafts.find(key=>crafts[key]?.[0]===role);
  if(!prefix)return [];
  const type=types.get(prefix);
  return crafts[prefix].slice(1).map(line=>({label:type,show:'all',type,line}));
}
function answer(plan,item){
  return 'Script v'+plan.version+' · '+item.label+'\n'+item.line;
}
export function breakdownExercise(role,plan){
  if(!plan)return;
  const tasks=actions(role,plan);
  if(!tasks.length)return;
  const tests=Object.fromEntries(tasks.map((t,i)=>['option'+(i+1),t]));
  return options({test:Object.keys(tests)},'Choose one useful check for the assignment and counts. '+
    Object.entries(tests).map(([id,item])=>id+' — '+item.line).join(' '),({test})=>answer(plan,tests[test]));
}

// The only executable suggestion is a filter over the current local list.
// An edited or free-form reply is always displayed as text.
export function breakdownAction(role,plan,body){
  return actions(role,plan).find(item=>answer(plan,item)===body);
}
