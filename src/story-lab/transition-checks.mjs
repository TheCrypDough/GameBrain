import {options} from '../skill-choices.mjs';

// These choices are observations a creator can actually make in the private
// player. Only Studio supplies the frame numbers, cues and control names.
function exercise(checks,lines,anchors){
  const choices=Object.keys(checks);
  const sources=lines&&anchors?Object.keys(anchors):null;
  return options({check:choices,...(sources&&{focus:sources})},
    'Pick the most informative check for the supplied transition. You have not watched it.\n'+
    choices.map(k=>k+' · '+checks[k]).join('\n')+
    (sources?'\nChoose a supplied line for the reader to check first. '+sources.map(key=>key+' = '+anchors[key]).join(', '):''),
    ({check,focus})=>'My pick from the transition checks · '+checks[check]+
      (sources?'\n\n'+anchors[focus]+' · “'+lines[focus]+'”':''));
}

function quantities(text){
  return (text.normalize('NFKC').toLowerCase().match(/\p{Number}+(?:[.,:]\p{Number}+)*|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|dozen|both|half|twice)\b/gu)??[]).sort();
}
function openingReview(){
  const failure='The writer could not return a short new opening with the same numbers. Try a line of your own or ask the writer again.';
  return {
    format:{type:'object',additionalProperties:false,required:['opening'],properties:{opening:{type:'string',maxLength:130}}},
    guidance:'Use only the supplied End and Opening. Rewrite just the Opening in a different way. Preserve every quantity in the Opening exactly as written. '+
      'Never introduce a new number, object, person or event. Keep the same point of view. Do not borrow from a later clue. '+
      'Return one JSON object with an opening string of at most 130 characters. No title, analysis or explanation.',
    failure,
    read(raw){
      let draft;
      try{draft=JSON.parse(raw)}catch{return}
      if(typeof draft?.opening!=='string'||Object.keys(draft).length!==1)return;
      const value=draft.opening.trim();
      if(value&&value.length<=130&&value.isWellFormed()&&!/[\u0000-\u001f\u007f]/u.test(value))return value;
    }
  };
}

export function transitionCheck(role,settings){
  if(!settings)return;
  const {lastFrame,skipFrame,lines}=settings;
  const cut='Use Last line at F'+lastFrame+' and Opening at F0.';
  if(role==='gameplay-designer')return exercise({
    knowledge:'Choose After Skip in scene two at F'+skipFrame+'. Can you explain the first choice from the clue and reminder alone?',
    cost:'Read the consequence above the player. Choose After Skip. Ask which cost of the first decision is still visible in the new clue.',
    both:'Open “What if I skip both openings?” Compare the two reminders. Ask what changed between them before you show the opening.'
  },lines,{result:'Result',reminder:'Skip 2',clue:'Clue 2'});
  if(role==='film-director')return exercise({
    match:cut+' Find a shape or object that could connect the two images. If the script gives you no match, try a deliberate contrast.',
    time:'Choose Play cut. Read the last line aloud. Are you still speaking when the opening appears?',
    reaction:cut+' Try the cut once in silence. Does the new picture reveal the consequence before the words do?'
  },lines,{last:'End',opening:'Opening'});
  if(role==='narrative-continuity-specialist')return exercise({
    objects:'Read the last line beside the next opening. Circle one object in each. Does the first decision explain where it went?',
    number:'Compare the quantities and names in the last line and the next opening. Can you account for each one?',
    cause:'Read the action and its result. Hide the last line. Does the opening still follow from that result? Reveal the line to find the missing link.'
  },lines,{last:'End',opening:'Opening',result:'Result'});
  if(role==='screenwriter'&&lines){
    const review=openingReview();
    const target=quantities(lines.opening).join(' ');
    return {...review,check(value){
      if(value===lines.opening)return 'Try a different wording of the same opening.';
      if(quantities(value).join(' ')!==target)return 'Use the same number words and digits as the original Opening. Add no new quantity.';
    }};
  }
  if(role==='screenwriter')return exercise({
    echo:'Pick a concrete detail from the last line. Write an opening that shows how that detail has changed. Compare Approved with My line.',
    silence:'Read the opening aloud without the last line. Remove the first explanation you no longer need. Play the cut again.',
    verb:'Keep the facts fixed. Try replacing only the first verb of the opening. Ask whether you can feel the consequence sooner.'
  });
}
