import {options} from '../skill-choices.mjs';

const tests={
  'continuity-editor':{
    motion:'Pause just before and after the beat. Does the movement continue in the same direction?',
    wardrobe:'Compare a cuff, seam or other fixed detail on both sides of the beat. Does it stay on the same side?',
    gaze:'Look from the performer to their target across the cut. Do both eye lines meet?',
    reach:'Follow the hand into contact. Does the object move before it is touched?'
  },
  'asset-librarian':{
    variant:'Open the asset code from the original reference set. Compare its exact variant with the one needed in the following shot.',
    revision:'Open the original reference set. Compare its pinned version with the current Library file before choosing any replacement.',
    reuse:'Search the register for one distinctive detail. Check the earlier uses before requesting a new asset.',
    credit:'Read the source credit and use terms in the Library. Check whether this cut and its destination are covered.'
  },
  'film-director':{
    blocking:'Rehearse the gesture with the hand clear of the silhouette. Can you read the action with the sound off?',
    reverse:'Hold the performance fixed and move the camera to the other shoulder. Which angle hides less of the action?',
    timing:'Pause just before the reaction. Hold that pose longer in rehearsal. Is the intention clearer?',
    crop:'Try a closer crop on a still from this take. Does the gesture remain visible without losing its cause?'
  },
  'gameplay-designer':{
    input:'Watch once and skip once. Release the skip button, then tap move. Does each path give you exactly one response?',
    control:'Finish normally, then skip. Try the same first action. Does the player regain control at the same place facing the same way?',
    state:'Play through once and skip once. Is the objective available in both, with each reward granted just once?',
    camera:'After both watching and skipping, turn the camera. Does it start from the same view and respond to the first input?'
  }
};

const clockAt=mark=>mark===null?'Whole take':(mark/1000).toFixed(3)+' s into the take';

// Only a known specialist check gets controls. Ordinary answers and edited
// questions remain readable without turning generated text into commands.
export function takeCheck(role,mark,body){
  if(!Object.hasOwn(tests,role))return;
  const key=Object.keys(tests[role]).find(id=>body.split('\n',1)[0]===clockAt(mark)+' · '+tests[role][id]);
  if(!key)return;
  if(role==='asset-librarian')return {tool:key==='reuse'?'register':key==='credit'?'library':'references'};
  if(role==='gameplay-designer')return {tool:'return'};
  if(role==='continuity-editor')return {tool:key==='wardrobe'?'flicker':'compare',radius:key==='reach'?90:key==='gaze'?250:160};
  return {tool:'compare',radius:key==='timing'?125:300};
}

// A model chooses the comparison and proposes the reason for running it.
// The source, trim clock and wording of each comparison stay with Studio.
export function takeExercise(role,review){
  if(!review||!Object.hasOwn(tests,role))return;
  const menu=tests[role];
  const clock=clockAt(review.mark);
  return options({test:Object.keys(menu),reason:null},
    'Pick the most useful test for your assignment. Explain in one short sentence what risk this check could catch. '+
    'No numbers, timecodes, verdicts or claims that you watched the clip. No footage is attached. '+
    Object.entries(menu).map(([id,description])=>id+' — '+description).join(' '),
    ({test,reason})=>{
      const text=reason.trim();
      if(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(text))return;
      return clock+' · '+menu[test]+(/\d/u.test(text)?'':'\nWhy try it · '+text);
    },160);
}
