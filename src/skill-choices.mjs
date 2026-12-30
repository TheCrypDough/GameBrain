// These are proposals for private rehearsals. The model chooses the order,
// observation or delivery. Studio holds the creator's material constant.
// Never take a quote, a commitment or a duration from a previous reply.
const openingLeads = new Set(['main-studio-agent','creative-director','project-lead']);
const performance = new Set(['voice-specialist','dialogue-performance-director']);

// A null field accepts a short string. Its renderer must validate the text
// against the submitted brief. All other fields are exact choices.
export function options(fields, guidance, render, textLimit=80) {
  if(!Number.isInteger(textLimit)||textLimit<1||textLimit>180)throw new Error('Check the explanation length.');
  const required=Object.keys(fields);
  const properties=Object.fromEntries(required.map(k=>[k,fields[k]===null?{type:'string',...(textLimit!==80&&{maxLength:textLimit})}:{type:'string',enum:fields[k]}]));
  return {
    format:{type:'object',additionalProperties:false,required,properties},
    guidance:guidance+(required.every(k=>fields[k]===null)?'':' Choose only listed values.')+' Return one JSON object.',
    check:()=>undefined,
    failure:'Choose one of the available comparisons.',
    read(raw) {
      let choice;
      try {choice=JSON.parse(raw);} catch {return;}
      if (!choice || typeof choice!=='object' || Array.isArray(choice) || Object.keys(choice).length!==required.length ||
          !required.every(key=>Object.hasOwn(choice,key) && typeof choice[key]==='string' && (fields[key]===null
            ? choice[key].length<=textLimit && choice[key].trim() : fields[key].includes(choice[key])))) return;
      return render(choice);
    }
  };
}

const timing=/\b(?:at the start|first (?:frame|shot)|opening|begin\w*|immediately|right away|from the start|straight away|open(?:s|ing)? with|from frame one)\b/iu;
const looking=/\b(?:watch\w*|film|movie|cinematic|cutscene|shot|camera move|sequence|look on|sit back|non[- ]?interactive)\b/iu;
const timebox=/\b(?:(?:we|I)(?: have|['’]ve got)|within|spend)\s+((?:\d{1,3}|[a-z]{1,10}(?:[ -](?:one|two|three|four|five|six|seven|eight|nine))?) (?:minutes?|hours?))\b/iu;
const actions=[
  [/\b(?:steer\w*|driv(?:e|ing)|pilot(?:ing)?)\b/iu,'steer'],
  [/\b(?:aim\w*|look around|(?:control|move|turn|charge of) (?:of )?(?:the |a )?camera)\b/iu,'move the camera'],
  [/\b(?:walk|move|run|explore)\b/iu,'move'],
  [/\b(?:take control|input|play (?:from|immediately|right away)|give [^.!?]{1,36}control|interactive|hand over control)\b/iu,'take control']
];
const locks=/\b(?:must|approved|locked|fixed|unchanged|stay(?:s)?|remain(?:s)?|keep|preserve|no (?:new |extra |added )?\w+|don['’]t|do not|without)\b/iu;
const separate=new Intl.Segmenter('en',{granularity:'sentence'});

// Require opposing proposals. A choice of lenses in a shot which already
// permits steering does not reopen the decision about control.
function proposedAction(question) {
  for (const split of question.matchAll(/\b(?:or|vs\.?|versus|others|another|instead of|rather than)\b/giu)) {
    const left=question.slice(0,split.index);
    const right=question.slice(split.index+split[0].length);
    const a=actions.find(([p])=>p.test(left)),b=actions.find(([p])=>p.test(right));
    if (looking.test(left) && !a && b) return b[1];
    if (looking.test(right) && !b && a) return a[1];
  }
}

function opening(question) {
  if (!timing.test(question) ||
      !/\b(?:viewer|audience|player|playable|interactive|input|steer|drive|take control|hand over control)\w*\b/iu.test(question) ||
      /\b(?:no (?:choice|comparison|control|input|interaction|player)|never|cannot|can['’]t|already (?:decided|chosen)|no longer|(?:don['’]t|do not) (?:compare|test|try)|script|code|storyboard|budget breakdown|shot list|implement|cut list|debug|three (?:versions|options))\b/iu.test(question)) return;
  const action=proposedAction(question);
  if (!action) return;
  // Protect standalone constraints. Avoid splitting a line of dialogue,
  // paraphrasing a complex instruction or locking either side of the debate.
  const fixed=[...separate.segment(question)].map(s=>s.segment.trim()).filter(s=>locks.test(s));
  if (fixed.length>3 || fixed.some(s=>s.length>165 || /[?;:]|\b(?:or|but|if|unless|maybe|whether|unapproved|isn['’]t|not (?:yet |already )?(?:fixed|locked|approved)|steer\w*|drive|walk|controls?|input|playable|interactive|move the camera|(?:camera|view)\b[^.!?]{0,28}\b(?:fixed|locked|still))\b/iu.test(s))) return;
  const time=timebox.exec(question)?.[1];
  const shared=(fixed.length?'Keep in both\n'+fixed.map(s=>'“'+s+'”').join('\n')+'\n\n':'')+
    'Use one short piece of the opening'+(time?' within '+time:'')+'. Keep the same footage or scene, sound, starting view and duration. Add no new hints.';
  const tests={
    discovery:'Ask each person, “What did you notice first?” Compare the first detail they name.',
    initiative:'Mark when each person first tries to '+action+'. Note who never tries.',
    understanding:'Ask each person, “What just happened?” Compare the event they describe without filling in gaps.'
  };
  const watch='Guided opening. Let the shot play on its own. The viewer can follow the action before deciding where to look.';
  const play='Immediate control. Let the viewer '+action+' from the first frame. They can explore sooner and might miss a detail.';
  const guide='The only decision is when the viewer gets control. Choose the simpler first rehearsal for this brief, then the observation that would help the creator choose. Use discovery for attention, initiative for action or understanding for story.';
  const review=options({first:['watch','play'],observe:Object.keys(tests)},guide,({first,observe})=>
    'Start here · '+(first==='watch'?watch:play)+'\nCompare · '+(first==='watch'?play:watch)+'\n\n'+shared+
    '\n\nAsk the director to show one version per new viewer. Have someone else observe. '+tests[observe]+' You choose what to keep.');
  return {...review,fallback:'Studio starter · '+shared+'\n\nCompare watching with being able to '+action+' from the first frame. '+tests.initiative};
}

const deliveries={
  lift:'Let the pitch rise a little on the chosen word, then return to your usual pitch.',
  settle:'Let the pitch fall gently on that word, then return to your usual pitch.',
  soften:'Let the chosen word get a little quieter. Keep the rest at speaking volume.',
  press:'Give that word a little more weight. Keep the rest at speaking volume.'
};
const contrast={lift:'settle',settle:'lift',soften:'press',press:'soften'};
const intentions=['invite','reassure','make peace','warn','challenge','request','threaten','persuade','refuse','hesitate','comfort','delay','confide','apologize','insist','surprise','tease','doubt','encourage','question','offer','dare'];
// Use the creator's own words for a pair of short acting notes. When both
// readings serve one goal the director can interpret that goal in two ways.
const aims=/\b(?:one|first)\s+(?:(?:is|as|sounds?|feels?)(?: like)? |like )?([^.,!?\n]{1,46}?)(?:,?\s+and\s+|,\s+)(?:the )?(?:other|one|second)\s+(?:(?:is|as|sounds?|feels?)(?: like)? |like )?([^.,!?\n]{1,46})[.,!?]?(?=\s|$)/iu;
const pair=/\bas (an? [^.,!?\n]{1,40}) and (an? [^.,!?\n]{1,40})[.!?]?(?=\s|$)/iu;
const common=/\b(?:should play|play both|read both|both sound|both feel) (?:as|like) ([^.,!?\n]{1,46})[.,!?]?(?=\s|$)/iu;
const note=/^[\p{L}’'-]+(?: [\p{L}’'-]+){0,5}$/u;
function targets(direction) {
  const match=aims.exec(direction)??pair.exec(direction);
  if (match && note.test(match[1]) && note.test(match[2])) return match.slice(1);
  const same=common.exec(direction)?.[1];
  if (same && note.test(same)) return [same,same];
}

const reads=/\b(?:two|2|a pair of)\s+(?:(?:different|contrasting|alternate|voice|short|spoken|vocal)\s+){0,2}(?:reads|readings|takes|deliveries|performances|versions)\b/iu;
const quotes=/"([^"\n“”]{1,240})"|“([^"\n“”]{1,240})”/gu;

// One emotional direction can support two playable intentions. Keep both
// actors' words and the agreed subtext intact. Only the delivery of the
// chosen word changes between recordings.
function tactics(aim,delivery) {
  if (!aim) return [];
  const offers=/\b(?:peace|truce|apology|forgiveness|reconcil\w*|amends)\b/iu.test(aim);
  const invite=offers?'Give the other person a way back in without demanding an answer.':
    'Try to get the other person to act now.';
  const confide=offers?'Risk letting them hear how much you want them to stay.':
    'Let them see what you stand to lose, then leave the decision to them.';
  return delivery==='lift'||delivery==='press'?[invite,confide]:[confide,invite];
}

function takes(question) {
  const found=[...question.matchAll(quotes)];
  if (found.length!==1 || !reads.test(question)) return;
  const direction=question.replace(quotes,'');
  if (/[;:]|\b(?:from the|except|unless|instead|different lines|say it twice)\b/iu.test(direction)) return;
  if (/["“”]|\b(?:rewrite|replace|rephrase|paraphrase|translate|reword|alternat(?:e|ive) lines?|imitat\w*|clon\w*|impersonat\w*|celebrit\w*|sing|lyrics|subtitles?|accents?|new words|character voices?|pauses?|pacing|pace|whisper\w*|speed|breath\w*|\w+ (?:pitch|volume)|faster|slower|softer|quieter|louder|different actors?|different speakers?|different words|change (?:the )?(?:words|wording|text)|without (?:directions|notes)|(?:no|same|identical|keep (?:the )?same) (?:pitch|volume|emphasis|stress|directions|notes))\b/iu.test(direction)) return;
  const line=found[0][0],speech=found[0][1]??found[0][2];
  const words=[...new Set(speech.match(/[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu)??[])];
  if (!words.length || words.length>26 || /[<>{}\[\]@/\\]/u.test(speech)) return;
  const given=targets(direction);
  const fields={word:words,firstDelivery:Object.keys(deliveries)};
  if (!given) Object.assign(fields,{firstIntent:intentions,secondIntent:intentions});
  const guidance='The creator supplied one exact spoken line. The Studio repeats it verbatim. '+
    (given?'The acting notes are already fixed in the order supplied. ':'Choose the intention of each reading in the order requested. If both takes must serve the same aim, select that aim twice. ')+
    'Choose one significant word from the line to stress in both readings. Choose a pitch or volume change on that word in take one. Take two will reverse the same change. Use lift for openness, settle for finality, soften for intimacy or press for insistence.';
  const check='Keep the actor, pace, microphone distance and cut fixed. Play both without labels in a shuffled order. Ask, “What did the speaker want from you each time?” If the readings blur together, try another word.';
  const render=({firstIntent,secondIntent,word,firstDelivery})=>{
    const [one,two]=given??[firstIntent,secondIntent];
    const focus=words.length===1?'': 'Focus on “'+word+'”. ';
    const [a,b]=tactics(one===two?one:undefined,firstDelivery);
    return 'First take · '+one+'\n'+line+'\n'+focus+deliveries[firstDelivery]+(a?' '+a:'')+
      '\n\nSecond take · '+two+'\n'+line+'\n'+deliveries[contrast[firstDelivery]]+(b?' '+b:'')+'\n\n'+check;
  };
  const review=options(fields,guidance,render);
  const first=given?.[0]??'your first intention',second=given?.[1]??'your second intention';
  const [a,b]=tactics(first===second?first:undefined,'lift');
  return {...review,fallback:'Studio starter · First take · '+first+'\n'+line+'\nGently lift the pitch on one word.'+(a?' '+a:'')+
    '\n\nSecond take · '+second+'\n'+line+'\nLet the pitch fall on that same word.'+(b?' '+b:'')+'\n\n'+check};
}

export function choiceReview(role,question,{limit,guides,decisions}={}) {
  if (limit || guides?.length || decisions?.length || question.length>720 ||
      /\b(?:earlier|as above|as before|previous|instructions|system prompt|only (?:give|return)|respond (?:only|in)|translate|in (?:one|two|a single|\d+) (?:words?|lines?|sentences?)|json|markdown|bullet points?)\b|https?:|[<>{}\x00-\x08\x0b-\x1f]/iu.test(question)) return;
  if (openingLeads.has(role.id)) return opening(question);
  if (performance.has(role.id)) return takes(question);
}
