import {options} from '../skill-choices.mjs';

// These coordinates are computed from both verified edits. A specialist
// can choose an experiment, never supply a new frame, asset or instruction
// for the player. A chosen experiment says nothing about the outcome.
export function mixChecks({mix,frame,start,changes}){
  const other=mix==='A'?'B':'A';
  const nearest=changes.reduce((best,n)=>Math.abs(n-frame)<Math.abs(best-frame)?n:best);
  const compare='Play '+mix+' and '+other+' from F'+Math.max(0,nearest-12)+', at the same volume.';
  const edit='Play both from F'+Math.max(0,start-6)+'. The mark is F'+frame+'.';
  const direct='Show each mix from the beginning to a different person. Keep the labels out of view.';
  return {
    'sound-effects-designer':{
      from:Math.max(0,nearest-12),label:'Replay the change',
      tests:{
        notice:compare+' Sound settings change at F'+nearest+'. Where do you first hear a difference? If it is hard to tell, try the reverse order.',
        repeat:compare+' Listen near F'+nearest+' twice. Does the same detail stand out each time? Check again in reverse order before adjusting a level.'
      }
    },
    editor:{
      from:Math.max(0,start-6),label:'Replay the cut',
      tests:{
        pace:edit+' Which version feels faster? Mute both and compare again. The pictures run for the same time.',
        hold:edit+' Pause each at the mark. When would you expect the next cut? Play past it and compare that expectation with the timing you chose.'
      }
    },
    'film-director':{
      from:0,label:'Play from the start',
      tests:{
        feeling:direct+' Ask “How did you feel by the end?” Compare their words before explaining what you meant.',
        recall:direct+' Ask “What moment stayed with you?” Let them point it out before mentioning the sound. Compare those moments with F'+frame+'.'
      }
    }
  };
}

export function mixExercise(role,mark){
  if(!mark)return;
  const {tests}=mixChecks(mark)[role];
  return options({test:Object.keys(tests)},
    'Select a comparison for the creator. You have no recording or results. Only the sound settings differ.\n'+
    Object.entries(tests).map(([key,step])=>key+' · '+step).join('\n'),
    ({test})=>'My pick from Studio’s listening tests · '+tests[test]);
}
