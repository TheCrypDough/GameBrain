import {options} from '../skill-choices.mjs';
import {findSpecialist} from '../specialist-roster.mjs';

// The assignment and the exercise are chosen for the audience of this
// decision. Any proposed wording still needs a separate author decision.
const team={
  'narrative-continuity-specialist':{
    ask:'Check what the audience knows at each moment.',
    checks:{
      knowledge:'List one fact known before the reveal and one learned afterward. Which earlier detail makes the change possible?',
      timing:'Swap the two moments on paper. Does the second one still change your reading of the first?'
    }
  },
  'character-development-specialist':{
    ask:'Test who wants the answer and what it costs them.',
    checks:{
      motive:'Say what the character wants before and after the new information. Name the action that changes.',
      cost:'Remove the consequence. Would the character make exactly the same choice?'
    }
  },
  'prose-writer':{
    format:'book',ask:'Test the point of view and what the reader can infer.',
    checks:{
      viewpoint:'Underline what the viewpoint character can actually perceive. Circle anything only the narrator knows.',
      rhythm:'Read both passages aloud without the intervening explanation. Which detail still connects them?'
    }
  },
  'film-director':{
    format:'film',ask:'Test what the viewer can see without explanation.',
    checks:{
      picture:'Watch without dialogue. Pause where the viewer can first recognize the connection.',
      reaction:'Hold on the reaction instead of the object. Ask a viewer what changed and what proved it.'
    }
  },
  'gameplay-designer':{
    format:'game',ask:'Test which player action makes the consequence discoverable.',
    checks:{
      choice:'Choose the other action. Check whether the same information still makes sense on that path.',
      agency:'Stop at the reveal. Which action can the player take now that was impossible before?'
    }
  },
  'playability-specialist':{
    format:'game',ask:'Test discovery after skipping the cinematic.',
    checks:{
      skip:'Skip the entire movie. Before touching a control, point to the clue still available to the player.',
      return:'Return to control and try the least obvious route first. Look for a second opportunity to notice the clue.'
    }
  }
};

export function challengeQuestions(medium){
  return Object.fromEntries(Object.entries(team).filter(([,x])=>!x.format||medium==='all'||medium===x.format)
    .map(([role,x])=>[role,findSpecialist(role).name+' · '+x.ask]));
}
const line=value=>value.replace(/[\p{Cc}\u2028\u2029]+/gu,' ').trim();

// Free-form reasoning stays on the discussion. For a draft, the person
// chooses between craft directions grounded in the author's own words.
const treatments={
  'narrative-continuity-specialist':[
    'Start from # Check who could know this and when.',
    'Try a later reveal for this beat and check when it becomes clear. Focus on #'
  ],
  'character-development-specialist':[
    'Use the reaction to show what is at stake in this moment. Focus on #',
    'Compare what the character wants before and after this beat. Start from #'
  ],
  'prose-writer':[
    'Try ending the paragraph on this beat. Read the last line aloud. Focus on #',
    'Stay inside the viewpoint character’s immediate experience for this beat. Focus on #'
  ],
  'film-director':[
    'Stay on the visible reaction for one beat before cutting away. Start from #',
    'Frame the reveal from the observer’s point of view. Try it in silence. Focus on #'
  ],
  'gameplay-designer':[
    'Let the player investigate a detail before choosing a response. Start from #',
    'Try the other action. What does it change about the player’s reading of this beat? Start from #'
  ],
  'playability-specialist':[
    'After Skip, leave a clue the player can notice before the next required input. Start from #',
    'Make this beat legible during play without relying on the movie. Focus on #'
  ]
};

const segmenter=new Intl.Segmenter('und',{granularity:'sentence'});
const words=new Intl.Segmenter('und',{granularity:'word'});

// Keep the action and its object together. For long sentences take short
// spans on real word boundaries, without generating text between them.
function* excerpts(line){
  for(const {segment:sentence} of segmenter.segment(line)){
    for(const phrase of sentence.split(/[\n;；\u2028\u2029]+/u)){
      const value=phrase.trim();
      if(!value)continue;
      if(value.length<=68){yield value;continue;}
      let first=-1,end=0;
      for(const {segment,index,isWordLike} of words.segment(value)){
        if(!isWordLike)continue;
        if(first>=0&&index+segment.length-first>68){
          yield value.slice(first,end);
          first=-1;
        }
        if(segment.length>68)continue;
        if(first<0)first=index;
        end=index+segment.length;
      }
      if(first>=0)yield value.slice(first,end);
    }
  }
}

export function storyDetails({first,second}){
  const notes={};
  for(const [label,text] of [['outcome',second],['setup',first]]){
    const known=new Set();
    for(const phrase of excerpts(text)){
      if(known.has(phrase)||!/[\p{L}\p{N}]/u.test(phrase)||/[\p{Cc}\p{Cf}]/u.test(phrase))continue;
      known.add(phrase);
      notes[label+known.size]='“'+phrase+'”';
      if(known.size===12)break;
    }
  }
  return Object.keys(notes).length?notes:{whole:'This moment'};
}
const describe=map=>Object.entries(map).map(([key,value])=>key+' · '+value).join('\n');
function directions(role){
  const [one,two]=treatments[role];
  return {one,two};
}
const shape=(action,phrase)=>action.replace('#',()=>phrase);

const views={keep:'Keep the suggestion',adjust:'Try a different emphasis',test:'Test before changing'};
export function challengeExercise(role,request){
  if(!request||!Object.hasOwn(team,role))return;
  const {checks}=team[role],ideas=directions(role);
  const details=request.shared&&storyDetails(request.text);
  const direction=request.open?'Leave the answer open.':'Test what links the outcome to the clue.';
  return options({check:Object.keys(checks),reason:null,...(request.peer&&{view:Object.keys(views)}),...(details&&{direction:Object.keys(ideas),detail:Object.keys(details)})},
    'Choose a check from your role. In reason, identify one possible risk for this audience in under 120 characters. '+
    'Use may or might. No invented people, objects, events, motives or facts. '+direction+' '+
    (request.peer?'Read previousSuggestion. In reason respond directly to that suggestion. Decide whether to keep it, adjust it or test it first. Give an alternative to compare even when you agree. '+describe(views)+'\n':'')+
    (details?'Choose a detail from the two original lines and a matching direction. # will be the exact detail you choose. '+
      'Pick the passage most relevant to your concern. Return only the key for each choice.\nDetails\n'+describe(details)+'\nDirections\n'+describe(ideas):
      'No story text included. Offer a general exercise.')+
    '\nChecks\n'+describe(checks),
    response=>{
      const reason=line(response.reason);
      if(!reason||!reason.isWellFormed())return;
      const cue=details&&shape(ideas[response.direction],details[response.detail]);
      const position=request.peer?views[response.view]+'\n\n':'';
      return position+checks[response.check]+'\n\nRisk to check · '+reason+(cue?'\n\nSuggested direction · '+cue:'');
    },180);
}

// Restrict a one-click change to a known direction with a detail found
// in this exact brief. Ordinary replies are always readable as messages.
export function challengeReply({testRole,body},text,second=false){
  if(!Object.hasOwn(team,testRole))return;
  const parts=body.split('\n\n'),a='Risk to check · ',b='Suggested direction · ';
  const stance=second?parts.shift():null;
  if(second&&!Object.values(views).includes(stance))return;
  if(parts.length!==(text?3:2)||!Object.values(team[testRole].checks).includes(parts[0])||
    !parts[1].startsWith(a)||text&&!parts[2].startsWith(b))return;
  const reason=parts[1].slice(a.length),proposal=text?parts[2].slice(b.length):'';
  if(!reason||reason.length>180||line(reason)!==reason||!reason.isWellFormed())return;
  if(text){
    const details=Object.values(storyDetails(text));
    if(!treatments[testRole].some(action=>details.some(word=>proposal===shape(action,word))))return;
  }
  return {check:parts[0],reason,proposal,...(stance&&{stance})};
}
