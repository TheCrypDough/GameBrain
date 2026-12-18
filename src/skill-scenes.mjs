import { options } from './skill-choices.mjs';

// Keep short original writing in the specialist's own words. These are blank
// slots for beats, actions and lines, never a library of story details.
// Any direction attached to a project or a previous take stays on its
// normal path, including a comparison with a saved shot.
const custom=/[<>{}\x00-\x1f]|\b(?:source|above|as before|history|previous|already|earlier|our project|this project|canvas|bible|my script|guide|rewrite|continue|same as|use my|reuse|verbatim|explain|evaluate|critique|justify|rhyme\w*|format|markdown|json|tables?|headings?|labels required|speaker names|bullet\w*|translate\w*|outline\w*|plan only|analysis|alternatives?|versions? of|throughout|unchanged|templates?|numbered|voice-?over|on screen (?:clock|timecode)|timecodes?|avoid changing|another language|deliverables?|also give|also write|include a|as (?:a |an )?(?:list|table|poem|haiku|song|rap)|subtitles?|sentences?|paragraphs?|words?|page|in (?:spanish|french|german|japanese|chinese|italian)|code)\b/iu;
const silent=/\b(?:silent\w*|wordless|no dialogue|without (?:speaking|dialogue|words)|without a speech)\b/iu;
const audible=/["“”]|\b(?:says?|whisper\w*|shouts?|yells?|speech|voice[- ]?over|speaks?|tells?)\b/iu;
const invisible=/\b(?:realizes?|knows?|understands?|recognizes?|remembers?|thinks?|decides?|wonders?|imagines?|feels?|reveals? that)\b/iu;
const field=key=>({[key]:null});
function write(keys,guide,render,accept=()=>true) {
  const guidance=guide+' Use just the question. Aim for 4 to 7 words per field. Each field is ONE short sentence, under 60 characters. End with punctuation. Preserve the facts. Return only the draft.';
  return shortFields(keys,guidance,parts=>{
    if(new Set(parts.map(s=>s.toLowerCase())).size!==keys.length || !accept(parts))return;
    return render(parts);
  });
}

// A scene needs different beats. Different sounds may share a location.
function shortFields(keys,guidance,render) {
  const layout=Object.assign({},...keys.map(field));
  const form=options(layout,guidance,values=>{
    const parts=keys.map(k=>values[k].trim());
    if(parts.some(line=>/[\x00-\x1f\u2028\u2029<>{}]/u.test(line)||/[,;:–—-]$/u.test(line)||
        line.length>=74&&!/[.!?…]["'”’]?$/u.test(line)))return;
    return render(parts);
  });
  // A provider that follows field lengths can stop before the reader
  // rejects an overlong draft. The same local check applies either way.
  for(const slot of Object.values(form.format.properties)){
    slot.minLength=1;
    slot.maxLength=80;
  }
  return {
    ...form,
    omitProject:true,
    failure:'The draft changed a constraint or left an incomplete beat. Try specifying one action at a time.'
  };
}

function directions(q) {
  if(!/\b(?:compare|comparison|contrast|two versions)\b/iu.test(q)||
     !/\b(?:cue|gesture|moment|beat)\b/iu.test(q)||
     !/\b(?:without cutting|single shot|one shot|continuous|uncut|no cuts?)\b/iu.test(q)||
     /\b(?:three|four|five|[3-9]) (?:versions|cues|variations|times|options|gestures|takes)\b/iu.test(q)||
     !/\b(?:no (?:new )?dialogue|without (?:adding )?(?:words|dialogue)|or adding dialogue|silent)\b/iu.test(q))return;
  return write(['gesture','landmark','recommendation'],
    'Give the protagonist one small visible gesture. Choose a separate movement already possible in the scene as the fixed timing cue. Write a recommendation like Earlier because ... or Later because ... with a specific audience risk. No cuts or timecodes.',
    ([cue,mark,why])=>'One continuous shot\nGesture · '+cue+'\nTiming cue · '+mark+
      '\n\nEarlier · Start the gesture just before the cue begins.\nLater · Start it just after the cue ends. Hold everything else fixed.'+
      '\n\n'+why+'\nAsk a fresh viewer when the feeling changed.',
    parts=>parts[2].split(/\s+/u).length>=4 && !parts.some(line=>audible.test(line)||/\d+:\d+|\b(?:cut to|cuts? away|close-up|reverse shot)\b/iu.test(line)));
}

function pitch(q) {
  if(!/\b(?:pitch|give|invent|suggest)\b/iu.test(q))return;
  if(/\b(?:same rule|both must|no (?:game|trade|exchange|competition|contest)|without (?:competing|trading))\b/iu.test(q))return;
  if(/\b(?:two|2) one[- ]sentence (?:rules|pitches|ideas)\b/iu.test(q)&&
    /\b(?:each|every)\b[^.!?]+\b(?:cost\w*|trade\w*|price|los\w*)\b/iu.test(q)){
    return write(['first','second'],
      'Begin each rule with a different physical command the player performs to cause the effect. In each sentence give that effect and its concrete price. Keep the same players and setting.',
      parts=>parts.join('\n\n'), parts=>parts.every(s=>!/[.!?].+\S/u.test(s)));
  }
  if(!/\b(?:two|2) (?:(?:different|distinct|short|brief|tiny) )?playable (?:ideas|ways|pitches|versions)\b/iu.test(q)||
    !/\b(?:one breath|a breath|brief|short|tiny)\b/iu.test(q))return;
  const ban=/\bno ([\p{L}]+) (?:on screen|in (?:the )?view|visible|in frame)\b/iu.exec(q)?.[1]?.toLowerCase().replace(/s$/u,'');
  return write(['first','second'],
    'Start each with a different physical action by the player. State the transfer in the same direction each time. Keep the requested units, exact amount and recipient. Omit forbidden objects.',
    parts=>parts.join('\n\n'),
    parts=>parts.every(s=>!ban||!(s.toLowerCase().match(/[\p{L}]+/gu)??[]).some(w=>w.replace(/s$/u,'')===ban)));
}

function silentScene(q) {
  if(!silent.test(q)||!/\b(?:write|stage|draft|show)\b/iu.test(q)||
    !/\b(?:[5-9]|10|11|12|five|six|seven|eight|nine|ten|eleven|twelve)[ -](?:silent[ -])?seconds?\b/iu.test(q))return;
  if (/\b(?:use|using|read\w*|show\w*|via|through|from|by|because of) (?:a |an |the |their |his |her )?(?:signature|monogram|inscription|label|written|word|tag|name|initials?)\b/iu.test(q))return;
  const damage=/\b(?:broken|damag\w*|crack\w*|torn|bent|stain\w*|rip(?:s|ped)?|dent\w*)\b/iu.test(q) &&
    /\b(?:hid(?:e|es|ing)|cover\w*|conceal\w*)\b/iu.test(q);
  const owner=/\b(?:belongs? to|(?:my|their|his|her|our) own|recogni[sz]\w*\s+(?:my|his|her|their|our)\s+(?:own|old|lost|missing|childhood))\b/iu.test(q);
  if(damage&&(owner||/\b(?:repair\w*|mend\w*|fix\w*|prevent\w*|discover\w* that)\b/iu.test(q)))return;
  if(!damage&&(!owner||/\b(?:sibling|brother|sister|mother|father|family|son|daughter|friend|child|voice|image|face|reflection|teacher|partner|relative|parent|coach|boss|clue|mistake|error|past|shadow|memory|victim)\b/iu.test(q)))return;
  const task=damage
    ? 'Show the ordinary use of the prop. At physicalProof turn its damaged part toward the viewer. At response conceal that very defect at once. Leave the damage intact. Keep the same prop and setting.'
    : 'Show familiarity through touch. Start with an ordinary movement. Without looking, the owner works a concealed catch only the owner could find. End with a visible reaction. Three very short actions. No names or markings.';
  return write(['setup','physicalProof','response'],task,
    beats=>beats.join('\n'),
    // A long setup can borrow a few words from a short response. All
    // three beats still share the same small scene and per-field cap.
    parts=>parts.every(line=>!audible.test(line)&&!invisible.test(line))&&parts.join(' ').split(/\s+/u).length<=36);
}

function block(q) {
  if(!silent.test(q)||!/\b(?:direct|stage|block|give (?:me|both|each))\b/iu.test(q)||
    !/\b(?:hide|conceal\w*|secret|unnoticed|must miss|should miss|without (?:revealing|letting))\b/iu.test(q)||
    /\b(?:multiple|two|three|several|\d+) (?:different )?(?:cameras?|angles?|shots?|versions?|scenes?|options?)\b/iu.test(q)||
    !/\b(?:camera|angle|shot|framing)\b/iu.test(q))return;
  // Use explicit subjects only. Keep the story words in the question and
  // outside the instructions sent to the model.
  const witness=/\b(?:a|an|the) (\p{L}+) (?:must|should) miss\b/iu.exec(q)?.[1]??
    /\b(?:hide\w*|conceal\w*) [^.!?]{0,45}\bfrom (?:a|an|the|his|her|their) (\p{L}+)(?=[.,?!]|$)/iu.exec(q)?.[1];
  const lead=/^(?:a|an|the) (?:\p{L}+ )?(\p{L}+) (?:realizes?|finds?|discovers?|sees?|notices?|recogni[sz]es?)\b/iu.exec(q)?.[1];
  const subject=(line,actor)=>actor&&line.replace(/^(?:the|an?) /iu,'').split(/\s+/u)[0].toLowerCase()===actor.toLowerCase();
  return write(['camera','witness','tell','cover'],
    'Frame the exact evidence and the person reacting to it. In witness give the other performer a task facing away. In tell the first actor pauses on the clue. In cover that same actor continues as if nothing happened. State who does each action. No new writing.',
    ([camera,other,tell,action])=>'One shot · '+camera+'\n\nWitness · '+other+'\nReaction · '+tell+'\nCover · '+action+
      '\n\nRehearse from the witness’s position. Both the clue and the reaction should be out of view.',
    parts=>!parts.some(line=>audible.test(line)||invisible.test(line))&&
      !(lead&&witness&&lead.toLowerCase()!==witness.toLowerCase()&&
        (subject(parts[1],lead)||subject(parts[2],witness)||subject(parts[3],witness))));
}

function arc(q) {
  if(!silent.test(q)||!/\b(?:change|growth|arc|grow\w*)\b/iu.test(q)||
    !/\b(?:show\w*|build|write|stage|give|dramatiz\w*)\b/iu.test(q))return;
  const credit=/\b(?:took|takes?|taking|claim\w*|steal\w*|stole) credit\b/iu.test(q);
  return write(['samePressure','differentAction','personalCost'],
    credit?'First show an award coming to the protagonist. Show the protagonist pass that award to the person who earned it. Finish with the protagonist empty-handed. Use physical actions only.':
    'Repeat the old temptation. Show one concrete action that puts the same person ahead of personal advantage. Finish on the loss of that advantage in one visible image. Omit speech.',
    parts=>parts.join('\n'),
    parts=>!parts.some(line=>audible.test(line)||invisible.test(line)));
}

function causal(q) {
  if(/\b(?:compare|either|both|explain|multiple|two (?:different |possible )?(?:beats?|bridges?|ways|links?|events?)|timeline|chronology|flashback)\b/iu.test(q)||
    !/\b(?:one|a single) (?:earned |plausible |causal |short |costly |intervening )?(?:bridge|link|beat|solution|choice)\b/iu.test(q)||
    !/\b(?:act|scene|ending|end|payoff|later)\b/iu.test(q))return;
  // Finding the original is different from introducing a replacement.
  const lost=/\b(?:without (?:adding|using|finding) (?:a new|another)|no replacement) (\p{L}+)\b/iu.exec(q)?.[1]?.toLowerCase();
  const substitutes=/\b(?:spare|second|new|other|another|extra|replacement|duplicate|fresh|(?:builds?|makes?|creates?|prints?|fashions?) (?:a|an)) (\p{L}+)\b/giu;
  return write(['choice','cost','payoff'],
    'Begin after the setback. Keep the same cast and exact ending. Show the protagonist do one physical job in the middle that will enable the ending. Show what they give up to do it. At the payoff show how the result of the job achieves the ending. No replacement for lost objects.',
    ([choice,cost,result])=>choice+' '+cost+'\n\nLater · '+result,
    parts=>!lost||parts.every(line=>![...line.matchAll(substitutes)].some(m=>m[1].toLowerCase()===lost)));
}

function boards(q) {
  if(!/\b(?:give|write|draw up|draft|describe|plan)\b/iu.test(q)||
     !/\b(?:three|3) (?:quick |short |small )?(?:panels?|frames?|thumbnails?)\b/iu.test(q)||
     !/\boff[- ]?screen\b/iu.test(q)||!/\b(?:hear\w*|sound\w*|noise\w*|audible)\b/iu.test(q)||
     !/\b(?:end\w*|finish\w*|last|finally)\b/iu.test(q)||
     /\b(?:before we hear|start with sound|first sound|voice|music|cue sheet|duration|seconds?|also|four|five|six|[4-9])\b/iu.test(q))return;
  return write(['opening','soundAndTurn','lastView'],
    'One visible composition per thumbnail in the same place and light. Establish the requested view. Let the named offscreen sound pull the eye left or right in the middle panel. Follow that direction to the specified final image. No captions or extra events.',
    ([a,b,c])=>'1 · '+a+'\n2 · '+b+'\n3 · '+c);
}

function pivot(q) {
  if(!/\b(?:music\w*|compos\w*|score)\b/iu.test(q)||!/\b(?:light\w*|colou?r\w*)\b/iu.test(q)||
    !/\b(?:until|only (?:at|when))\b/iu.test(q)||
    !/\b(?:set|direct|stage|brief|align|reconcile|direction)\b/iu.test(q)||
    /\b(?:other|three|both sides|also|sound effects|dialogue|alternative\w*|options?|lyrics|beats per minute)\b/iu.test(q))return;
  return write(['musicBefore','lightBefore','turn','musicFromTurn','lightFromTurn'],
    'Keep both music and light fully inside the initial mood until the exact requested cue. Name that cue in turn. Show one concrete musical and one lighting decision for each side of it. Leave any warning out of both opening choices.',
    ([a,b,mark,c,d])=>'Hold until the cue\nMusic · '+a+'\nLight · '+b+
      '\n\nCue · '+mark+'\nMusic · '+c+'\nLight · '+d+
      '\n\nPlay the opening alone. Ask what a new viewer expects. Then play through and ask when that expectation changed.');
}

function exchange(q) {
  const count=/\b(?:write|give|draft) (?:exactly )?(two|four|six|2|4|6) (?:(?:brief|short|spoken|dialogue) ){0,2}lines\b/iu.exec(q)?.[1]?.toLowerCase();
  const directions=q.replace(/\b(?:no|without|omit) (?:any )?stage directions\b/giu,'');
  const aims=q.match(/\b(?:one|other) wants\b/giu);
  if(!count||aims?.length!==2||!/^one /iu.test(aims[0])||
    /\b(?:names|labels|stage directions|narrat\w*|monologue|three speakers|translated)\b/iu.test(directions))return;
  const n=Number(count)||{two:2,four:4,six:6}[count];
  const finalTrip=/\b(?:last|only|final) (train|boat|bus|plane|ferry|flight|tram|shuttle|departure|ride)\b/iu.exec(q)?.[1].toLowerCase();
  const nextTrip=/\b(?:catch|wait for|take|ride|board) the next (\p{L}+)\b/giu;
  return write(Array.from({length:n},(_,i)=>(i%2?'B':'A')+(i+1)),
    'Write alternating lines of speech. A pursues the first goal. B wants only the second thing. Make B mention that thing by name in every B line. '+
    (/\bone wants (?:forgiveness|a second chance)\b/iu.test(q)?'A1 admits a wrong in the first person. A wants to repair the relationship. B2 requests only the object. If there is another exchange, A3 offers to make amends now, using only what is still available. B4 insists on the same object. Keep the motives distinct.':'Each response changes the tactic. Show what A and B want through their words alone.'),
    parts=>parts.join('\n'),
    parts=>!parts.some(line=>/[:()[\]]/u.test(line)||finalTrip&&
      [...line.matchAll(nextTrip)].some(m=>[finalTrip,'one'].includes(m[1].toLowerCase()))));
}

// For a short, self-contained sound brief, keep the event attached to its
// original emitter. The question sets the location and the cue. All three
// fields are original writing. A request for a test or a mix stays open.
const soundBrief=/(?:^|[.?!,]\s+)(?:(?:can|could|would|will) you )?(?:please )?(?:give|suggest|offer|pitch|propose|invent) (?:me |us )?(?:exactly )?(two|three|four|[234]) (?:(?:different|distinct|possible|short|ambient|background) ){0,3}(?:sounds|sound (?:effects|ideas)|ideas for ambi[ea]nce)\b/iu;
const soundContext=/\b(?:project|titles?|my|our|those|these|current|guides?|references?|attached|provided|previous|earlier)\b/iu;
const soundProduction=/\b(?:record\w*|library|samples?|test\w*|compar\w*|choose|rank|measure|verify|review|diagnos\w*|fix|implement\w*|mix\w*|render|download|install|tools?|engine|plugins?|presets?|files?|bpm|hz|db)\b/iu;
const otherSoundWork=/\b(?:names?|free[- ]?form|separate answer|answer separately|also|list|lines?|characters?|only|instead|rather than|no more than|at least|up to|or more|more than|per (?:scene|shot)|layer\w*|blend\w*|same sound|same (?:spot|place|position)|replace\w*|transition to|turn into|morph\w*|seconds? each)\b|["“”=]/iu;
export function asksForSounds(role,q) {
  return ['film-director','sound-effects-designer','audio-mixer','level-designer'].includes(role)&&soundBrief.test(q);
}

function ambience(q) {
  const match=soundBrief.exec(q);
  if(!match||soundContext.test(q)||soundProduction.test(q)||otherSoundWork.test(q)||
     /\b(?:another|extra|additional|third|fourth|fifth) (?:sound|idea|cue|option)\b/iu.test(q)||
     !/\b(?:in|inside|near|along|through|up|down|on|at|outside|where|place|position|comes? from|starts?|changes?|as|when|path|room)\b/iu.test(q)||
     /\b(?:two|three|four|five|six|\d+)\b/iu.test(q.replace(soundBrief,'')))return;
  const cues=[...q.matchAll(/\b(?:when|as|while|once) (?:the|we|you|I|he|she|they) [^,;:.?!]{2,70}(?=[,;:.?!]|$)/giu)];
  if(cues.length>1)return;
  const cue=cues[0]?.[0].trim();
  const n=Number(match[1])||{two:2,three:3,four:4}[match[1].toLowerCase()];
  const ids=Array.from({length:n},(_,i)=>i+1);
  // A single named space belongs to the creator. Keep it verbatim in
  // the draft and have the model locate sounds relative to that space.
  const space=/^ (?:in|inside|within|along) ((?:a|an|the) [\p{L}-]+(?: [\p{L}-]+){0,3})(?=[.?!,]|$)/iu.exec(q.slice(match.index+match[0].length))?.[1];
  const shared=space&&!/\b(?:and|or|if|for|on|to|with|as|at|from|when|while|after|before|where|that)\b/iu.test(space);
  const guide='Compose '+n+' different sounds in the named scene. Each field needs 2 to 5 words, under 45 characters. '+
    'Sound is one audible source. '+
    (shared?'All sounds occupy one shared space named in the question. For place give just a position relative to the listener inside it. No other sites or room names. ':'Place is one precise spot inside this scene. ')+
    'Change is what the listener hears that SAME source do'+
    (cue?' at the event in the question. Studio prints the cue for you.':'.')+
    ' Keep place and change out of sound. Use no timestamps or extra sources. Preserve exclusions. Return only these short phrases.';
  const keys=ids.flatMap(i=>['sound'+i,'place'+i,'change'+i]);
  const form=shortFields(keys,guide,parts=>{
    const names=ids.map((_,i)=>parts[3*i].toLowerCase().replace(/^(?:a|the|an) /u,'').replace(/[^\p{L}\p{N}]/gu,''));
    if(!names.every(Boolean)||new Set(names).size!==n)return;
    const lines=ids.map((id,i)=>id+'. '+parts[3*i]+'\nPlace · '+parts[3*i+1]+'\nChange · '+parts[3*i+2]);
    if(cue)lines.unshift('Cue · '+cue);
    if(shared)lines.unshift('Setting · '+space);
    return lines.join('\n\n');
  });
  return {...form,failure:'The sound draft needs '+n+' distinct sounds, each with a place and a change. Try one scene and one cue.'};
}

function requestedFormat(role,q) {
  if(role==='creative-direction-lead')return q.replace(/\b(?:lighting|music|score) throughout\b/giu,'one sustained layer');
  if(role==='dreamer')return q.replace(/\bone[- ]sentence (rules|pitches|ideas)\b/giu,'short $1').replace(/\bno magic words\b/giu,'no incantations');
  if(role==='dialogue-specialist')return q.replace(/\b(?:neither (?:speaker )?may use|(?:do not|don't) use|without(?: using)?) (?:the )?word (?:sorry|apologies)\b/giu,'no apology');
  return q.replace(/\bwithout words\b/giu,'silent');
}

const sceneForms=new Map([['storyboard-artist',boards],['creative-direction-lead',pivot],
  ['creative-director',directions],['dreamer',pitch],['screenwriter',silentScene],
  ['sound-effects-designer',ambience],['audio-mixer',ambience],['level-designer',ambience],
  ['film-director',q=>ambience(q)??block(q)],['character-development-specialist',arc],['storyline-specialist',causal],['dialogue-specialist',exchange]]);

export function sceneForm(role,q,{limit,brief,guides,history,decisions}={}) {
  if(!sceneForms.has(role)||limit||brief||guides?.length||history?.length||decisions?.length||
      q.length<65||q.length>420||custom.test(requestedFormat(role,q)))return;
  return sceneForms.get(role)(q);
}
