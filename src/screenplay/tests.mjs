import {options} from '../skill-choices.mjs';

// Readers select a specific point and a craft test. Studio owns the
// original words and offsets. No model-generated quotation can move them.
const probes={
  'dialogue-specialist':{
    stress:'Read with the marked words stressed, then soften them. When does the speaker sound most distinct?',
    cover:'Cover the speaker’s name. Ask a listener who they heard and which word gave them away.',
    breath:'Take one breath here, then try the line in one breath. Which reading reveals more than it says?'
  },
  'narrative-continuity-specialist':{
    evidence:'Stop here. Ask what the viewpoint character has actually seen. Point to the line that establishes it.',
    knowledge:'List what the viewer knows at this point. Which facts have reached the character too?',
    assumption:'Cover the next sentence. Ask what a reader is assuming, then find out whether the page supports it.'
  },
  screenwriter:{
    gesture:'Play this moment without dialogue. Can an observer describe what the character wants from the gesture alone?',
    tactic:'Play this as a request, then as a last resort. Which reading makes the character’s immediate need clearer?',
    obstacle:'Stop here. Name what the character wants and what stands in the way. Is the obstacle visible?'
  },
  'character-development-specialist':{
    turn:'Read up to here, then past it. Ask where the feeling changed and what caused the shift.',
    stillness:'Hold still here, then try one small movement. Which performance makes the emotion easier to read?',
    contrast:'Try concealing the feeling and then letting it show. Can the audience still follow the same intention?'
  },
  editor:{
    breath:'Pause here for a breath. Read through without the pause. Which version makes the next thought easier to follow?',
    silence:'Leave a beat of silence after this moment. Ask when a listener expects the next sound.',
    pace:'Record two reads at different speeds. Does a listener remember the same detail at both speeds?'
  },
  'film-director':{
    framing:'Compare a wide shot with a close view here. Which detail changes what the audience thinks the scene is about?',
    reaction:'Hold the reaction instead of the speaker. Ask what question the image leaves open.',
    mute:'Play it silently. Ask what the image suggests before the audience hears the words.'
  },
  'storyline-specialist':{
    recall:'After the next scene, ask which detail a viewer remembers without prompting. Was this one of them?',
    promise:'Ask what this moment promises. Check where that expectation is met, changed or deliberately left open.',
    return:'Compare this with the intended payoff. Can a reader point back here without an explanation?'
  }
};

// Keep a bounded choice of complete words. Segment indices remain in
// the same UTF-16 coordinates as the editor, including repeated words.
export function focusChoices(text){
  const words=[...new Intl.Segmenter('und',{granularity:'word'}).segment(text)]
    .filter(s=>s.isWordLike&&s.segment.length<=36);
  const choices={whole:{text:'Whole passage',start:0,end:text.length}};
  const n=Math.min(24,words.length);
  for(let i=0;i<n;i++){
    const word=words[n===1?0:Math.round(i*(words.length-1)/(n-1))];
    choices['w'+(i+1)]={text:word.segment,start:word.index,end:word.index+word.segment.length};
  }
  return choices;
}

export function readAt(word,test){
  return (word.text==='Whole passage'?'Whole passage':'“'+word.text+'” · '+(word.start+1)+'–'+word.end)+'\n'+test;
}

// Alternative wording is a separate, explicit request. A proposal has
// no power to apply itself or turn speech into screenplay instructions.
export function replacementReview(spoken){
  const failure=spoken?'Keep the same spoken intention in a single line of dialogue.':'Return only proposed screenplay text.';
  return {
    guidance:failure+' Preserve exactly what is requested and every stated action. Keep the original language. Return one JSON object with a single replacement string.',
    format:{type:'object',additionalProperties:false,required:['replacement'],properties:{replacement:{type:'string'}}},
    failure,
    check:()=>undefined,
    read(raw){
      let answer;
      try{answer=JSON.parse(raw)}catch{return}
      const text=typeof answer?.replacement==='string'?answer.replacement.trim():'';
      if(!text||!text.isWellFormed()||text.length>1800||Object.keys(answer).length!==1||
        /[\x00-\x08\x0b-\x1f\x7f]/u.test(text))return;
      if(spoken&&(/[\n\r]/u.test(text)||/^[@!>]|^\(.*\)$/u.test(text)))return;
      return text;
    }
  };
}

export function scriptExercise(role,text,choices){
  if(!text||!choices||!Object.hasOwn(probes,role))return;
  const tests=probes[role];
  return options({focus:Object.keys(choices),test:Object.keys(tests)},
    'Keep the original words unchanged. Pick a focus from focusChoices in the screenplay excerpt, then a single test that serves your assignment.\n'+
    Object.entries(tests).map(([id,instruction])=>id+' · '+instruction).join('\n'),
    ({focus,test})=>readAt(choices[focus],tests[test]));
}

export function matchingExercise(text,role,reply){
  if(!Object.hasOwn(probes,role))return;
  for(const spot of Object.values(focusChoices(text)))for(const test of Object.values(probes[role])){
    if(readAt(spot,test)===reply)return {...spot,test};
  }
}
