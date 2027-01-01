import {options} from '../skill-choices.mjs';

const checks={
  'film-director':{
    silhouette:'Rehearse the gesture against a plain background. Hold the clearest outline for the editor.',
    shoulder:'Keep the performance and try the other shoulder. Mark where the hand first clears the face.',
    reveal:'Try starting wide enough to show the cause. Cut closer on the first visible response.'
  },
  'continuity-editor':{
    gaze:'Trace the eye line to its target. Ask the director to keep the target on the same side.',
    contact:'Pause at the first touch. Record the hand position and check the next pose against it.',
    wardrobe:'Compare one seam or fastening with the original costume reference. Track the change across the cut.',
    direction:'Trace the direction of travel into and out of the frame. Check for a jump in screen direction.'
  },
  'asset-librarian':{
    variant:'Look up the asset code and compare variants. Reuse the exact state needed here.',
    angle:'Check the nearest saved reference from this angle. Try a crop before asking for a new image.',
    source:'Trace the reference to its pinned version. Read the credit and allowed uses before reusing it.'
  },
  'supervising-sound-editor':{
    tail:'Listen with the picture hidden. Let the room tone continue across the edit and compare the join.',
    lead:'Try the incoming sound slightly before the picture. Check whether it gives the reveal away.',
    focus:'Mute the busiest layer. Can you hear the action that motivates the edit?'
  },
  'gameplay-designer':{
    input:'Watch, then skip on a second run. Release skip and tap move once. Check for one response on each path.',
    state:'Compare the objective and reward after watching and skipping. Verify the same result without a second grant.',
    facing:'Watch once and skip once. Check the return view and the direction of the first movement after each.'
  }
};

export function shootExercise(role,plan){
  if(!plan||!Object.hasOwn(checks,role))return;
  const choices=checks[role];
  return options({test:Object.keys(choices),reason:null},
    'Choose a rehearsal for this assignment. Give a short reason tied to the proposed action or the risk at this cut. '+
    'No numbers, verdicts or claims you saw the footage. '+
    Object.entries(choices).map(([id,line])=>id+' — '+line).join(' '),
    ({test,reason})=>{
      if(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(reason))return;
      return 'Shot '+plan.number+' · Board v'+plan.version+' · '+choices[test]+
        (/\d/u.test(reason)?'':'\nWhy try it · '+reason.trim());
    },160);
}
