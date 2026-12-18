import { options } from './skill-choices.mjs';

// Keep short original writing in the specialist's own words. These are blank
// slots for beats, actions and lines, never a library of story details.
// Any direction attached to a project or a previous take stays on its
// normal path, including a comparison with a saved shot.
const custom=/[<>{}\x00-\x1f]|\b(?:source|above|as before|history|previous|already|earlier|our project|this project|canvas|bible|my script|guide|rewrite|continue|same as|use my|reuse|verbatim|explain|evaluate|critique|justify|rhyme\w*|format|markdown|json|tables?|headings?|labels required|speaker names|bullet\w*|translate\w*|outline\w*|plan only|analysis|alternatives?|versions? of|throughout|unchanged|templates?|numbered|voice-?over|on screen (?:clock|timecode)|timecodes?|avoid changing|another language|deliverables?|also give|also write|include a|as (?:a |an )?(?:list|table|poem|haiku|song|rap)|subtitles?|sentences?|paragraphs?|words?|page|in (?:spanish|french|german|japanese|chinese|italian)|code)\b/iu;
const silent=/\b(?:silent\w*|wordless|no dialogue|without (?:speaking|dialogue)|without a speech)\b/iu;
const audible=/["“”]|\b(?:says?|whisper\w*|shouts?|yells?|speech|voice[- ]?over|speaks?|tells?)\b/iu;
const invisible=/\b(?:realizes?|knows?|understands?|recognizes?|remembers?|thinks?|decides?|wonders?|imagines?|feels?|reveals? that)\b/iu;
const field=key=>({[key]:null});
function write(keys,guide,render,accept=()=>true) {
  const layout=Object.assign({},...keys.map(field));
  const guidance=guide+' Write fresh material using just the question. Exactly one clause in each field. Aim for 6 words. Stop at 70 characters. Use complete punctuation. Preserve the facts. No labels, lists, analysis or stage names outside the actual draft.';
  return {
    ...options(layout,guidance,values=>{
      const parts=keys.map(k=>values[k].trim());
      if(parts.some(line=>/[\n\r<>{}]/u.test(line)) || new Set(parts.map(s=>s.toLowerCase())).size!==keys.length)return;
      if(!accept(parts))return;
      return render(parts);
    }),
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
    'In gesture write one tiny visible action. In landmark give a different movement by the other actor that has a clear end. The same gesture will happen before or after that movement. Choose earlier or later in recommendation and name an emotional risk. No timecodes.',
    ([cue,mark,why])=>'One continuous shot\nGesture · '+cue+'\nTiming cue · '+mark+
      '\n\nEarlier · Start the gesture just before the cue begins.\nLater · Start it just after the cue ends. Hold everything else fixed.'+
      '\n\n'+why+'\nAsk a fresh viewer when the feeling changed.',
    parts=>!parts.some(line=>audible.test(line)||/\d+:\d+|\b(?:cut to|cuts? away|close-up|reverse shot)\b/iu.test(line)));
}

function pitch(q) {
  if(!/\b(?:pitch|give|invent|suggest)\b/iu.test(q)||
    !/\b(?:two|2) (?:different |distinct )?playable (?:ideas|ways|pitches|versions)\b/iu.test(q)||
    /\b(?:same rule|both must|no (?:game|trade|exchange|competition|contest)|without (?:competing|trading))\b/iu.test(q)||
    !/\b(?:one breath|a breath|brief|short|tiny)\b/iu.test(q))return;
  const ban=/\bno ([\p{L}]+) (?:on screen|in (?:the )?view|visible|in frame)\b/iu.exec(q)?.[1]?.toLowerCase().replace(/s$/u,'');
  return write(['first','second'],
    'Two original playable rules, each a single breath. Start with a player action. End with the exact transfer the brief calls for. The first is an exchange. The second is a contest won through skill. Name the beneficiary. Retain the specified stakes, location and exclusions.',
    parts=>parts.join('\n\n'),
    parts=>parts.every(s=>!ban||!(s.toLowerCase().match(/[\p{L}]+/gu)??[]).some(w=>w.replace(/s$/u,'')===ban)));
}

function silentScene(q) {
  if(!silent.test(q)||!/\b(?:write|stage|draft)\b/iu.test(q)||
    !/\b(?:[5-9]|10|11|12|five|six|seven|eight|nine|ten|eleven|twelve)[ -]seconds?\b/iu.test(q)||
    !/\b(?:recogniz\w*|recognis\w*|belongs?|realiz\w*|recognition|own)\b/iu.test(q))return;
  return write(['setup','physicalProof','response'],
    'Three visible actions using the same object. First, start a routine job. Next, show muscle memory. Fingers work a tricky mechanism by touch alone in a way only the owner would know. Finally, interrupt the routine to claim the object. One short action per beat.',
    beats=>beats.join('\n'),
    parts=>parts.every(line=>!audible.test(line)&&!invisible.test(line)&&line.split(/\s+/u).length<=10));
}

function block(q) {
  if(!silent.test(q)||!/\b(?:direct|stage|block)\b/iu.test(q)||
    !/\b(?:hide|conceal\w*|secret|unnoticed|without (?:revealing|letting))\b/iu.test(q)||
    /\b(?:multiple|two|three|several|\d+) (?:different )?(?:cameras?|angles?|shots?|versions?|scenes?|options?)\b/iu.test(q)||
    !/\b(?:camera|angle|shot|framing)\b/iu.test(q))return;
  return write(['camera','witness','tell','cover'],
    'Block a single silent shot. Frame the clue and actor together. Name the witness in witness and turn their back with a task. In tell name a visible unusual detail that stops the actor mid-action. In cover have the actor hide the pause as routine work. Write full sentences.',
    ([camera,other,tell,action])=>'One shot · '+camera+'\n\n'+other+' '+tell+' '+action+
      '\n\nRehearse from the witness’s position. Both the clue and the reaction should be out of view.',
    parts=>!parts.some(line=>audible.test(line)||invisible.test(line)));
}

function arc(q) {
  if(!silent.test(q)||!/\b(?:change|growth|arc|grow\w*)\b/iu.test(q)||
    !/\b(?:show\w*|build|write|stage|give|dramatiz\w*)\b/iu.test(q))return;
  return write(['samePressure','differentAction','personalCost'],
    'Repeat the earlier dilemma using a visible token of responsibility. Show who stands to lose. Show the protagonist give up an easy advantage for that same person. Make a visible loss of status, opportunity or property follow immediately. Let actions alone carry the scene.',
    parts=>parts.join('\n'),
    parts=>!parts.some(line=>audible.test(line)||invisible.test(line)));
}

function causal(q) {
  if(/\b(?:compare|either|both|explain|multiple|two (?:different |possible )?(?:beats?|bridges?|ways|links?|events?)|timeline|chronology|flashback)\b/iu.test(q)||
    !/\b(?:one|a single) (?:earned |plausible |causal |short )?(?:bridge|link|beat|solution)\b/iu.test(q)||
    !/\b(?:act|scene|ending|payoff|later)\b/iu.test(q))return;
  return write(['choice','cost','payoff'],
    'Name what the ending requires. Give the protagonist one costly action that obtains exactly that, even if it was lost earlier. Show this action in the middle. In cost name what they give up to do it. In payoff use the very thing acquired to make the ending happen. No luck or magic.',
    ([choice,cost,result])=>choice+' '+cost+'\n\nLater · '+result);
}

function exchange(q) {
  const count=/\b(?:write|give|draft) (?:exactly )?(two|four|six|2|4|6) (?:(?:brief|short|spoken|dialogue) ){0,2}lines\b/iu.exec(q)?.[1]?.toLowerCase();
  if(!count||!/\bone wants\b/iu.test(q)||!/\b(?:the )?other wants\b/iu.test(q)||
    /\b(?:names|labels|stage directions|narrat\w*|monologue|three speakers|translated)\b/iu.test(q))return;
  const n=Number(count)||{two:2,four:4,six:6}[count];
  return write(Array.from({length:n},(_,i)=>(i%2?'B':'A')+(i+1)),
    'Only words spoken aloud. A wants the first thing, B wants the second. Let B keep asking for that same thing by name, dodging A’s attempt each time. '+
    (/\bone wants (?:forgiveness|a second chance)\b/iu.test(q)?'A offers help as an olive branch and tries to repair the relationship. Say this indirectly.':'Each response changes the tactic. Show what A and B want through their words alone.'),
    parts=>parts.join('\n'),
    parts=>!parts.some(line=>/[:()[\]]/u.test(line)));
}

const sceneForms=new Map([['creative-director',directions],['dreamer',pitch],['screenwriter',silentScene],
  ['film-director',block],['character-development-specialist',arc],['storyline-specialist',causal],['dialogue-specialist',exchange]]);

export function sceneForm(role,q,{limit,brief,guides,history,decisions}={}) {
  if(!sceneForms.has(role)||limit||brief||guides?.length||history?.length||decisions?.length||
      q.length<65||q.length>420||custom.test(q))return;
  return sceneForms.get(role)(q);
}
