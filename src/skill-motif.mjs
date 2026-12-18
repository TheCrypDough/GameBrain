import { options } from './skill-choices.mjs';
import { instruments, pitchName, scoreComposerId } from './score-sketch.mjs';

// One bar in 3/4 at 120 bpm. Durations are in frames at the Studio's
// 24 fps. Both instruments play the same events. The next bar has no
// new attacks so the director can extend the silence through the line.
const rhythms={
  2:{even:[18,18],lean:[12,24],hold:[24,12]},
  3:{even:[12,12,12],lean:[6,6,24],hold:[18,6,12]},
  4:{even:[9,9,9,9],lean:[6,6,6,18],hold:[12,6,12,6]},
  5:{even:[6,6,6,6,12],lean:[3,3,6,6,18],hold:[12,6,9,3,6]}
};
const palette=Array.from({length:20},(_,i)=>pitchName(55+i));
const names=['first','second','third','fourth','fifth'];
const timbres=Object.keys(instruments);
const changes=new Map(timbres.flatMap(a=>timbres.filter(b=>b!==a).map(b=>[
  instruments[a].title+' to '+instruments[b].title,[a,b]
])));
const count=/\b(two|three|four|five|[2-5])[- ](?:sounded )?notes?\b/giu;
const exceptions=/[<>{};:/@"“”\n]|\b(?:pitch(?:es)? (?:are|must|should)|chord\w*|harmony|bass|bpm|meter|key of|major|minor|interval\w*|scale|tempo|quarter|eighth|dotted|octave\w*|staccato|legato|midi|wav|mp3|record\w*|import\w*|licen[cs]\w*|copy|imitat\w*|original recording|reference|song|lyrics|sing\w*|vocals?|solo|rests? of|beats?|instruments?|bells?|piano|harp|string\w*|clarinet|woodwind\w*|orchestra\w*|flute|brass|horns?|guitar|drums?|violin|synth\w*|percussion|dynamics|louder|quieter|rhythm\w*|seconds?|bars?|frames?|minutes?|only|without|except|must|cannot|don.t|never|not|no|one take|instead|humm\w*|syncop\w*|acciaccatura|timbre|tuning|tune to|longer|shorter|double speed|change (?:the )?(?:pace|speed|pitch|key|melody|length)|faster|slower|crescendo|diminuendo|swing|waltz|duet|samples?|tabs?|sheet music|staves?|notation|ABC|xml|code|templates?|use my|title|previous|above|guide|compare|explain|sentences?|words?|line count|bullets?|layers?|write code|json|translate|in (?:french|spanish|german|japanese)|[a-g][#♯♭b]?[0-8])\b/iu;

function size(q) {
  if(q.length>370 || exceptions.test(q) ||
     !/\b(?:compose|create|sketch|write|make|give me|invent)\b/iu.test(q) ||
     !/\b(?:melody|motif|idea|theme|figure|phrase|tune|cue|pattern)\b/iu.test(q) ||
     !/\b(?:then|return\w*|repeat\w*|reprise|again|transform\w*|change\w*|second time)\b/iu.test(q)||
     !/\b(?:speech|dialogue|speaking|voice|talk\w*|spoken|narration)\b/iu.test(q))return;
  const matches=[...q.matchAll(count)];
  if(matches.length!==1)return;
  const n=matches[0][1].toLowerCase();
  return Number(n)||{two:2,three:3,four:4,five:5}[n];
}

const beats=duration=>duration===12?'1 beat':(duration/12)+' beats';
function arrangement(n,params) {
  const {sound,rhythm}=params;
  const [a,b]=changes.get(sound);
  let start=0;
  const events=rhythms[n][rhythm].map((duration,i)=>{
    const pitch=55+palette.indexOf(params[names[i]]);
    const end=start+duration;
    const note={part:'tune',pitch,start,end,velocity:76};
    start=end;
    return note;
  });
  const melody=events.map(event=>pitchName(event.pitch)+' for '+beats(event.end-event.start)).join(' · ');
  const describe=(label,id)=>label+' · '+instruments[id].title+'\n'+melody;
  return {
    answer:'Motif · 3/4 at 120 bpm\n\n'+describe('First',a)+'\n\n'+describe('Return',b)+
      '\n\nChange only the instrument at the story turn. Leave the next bar empty each time. Hold that rest until the speaker finishes.'+
      ' Try humming the same shape after both versions. Which sound changes how you read the scene?',
    A:{instrument:a,events},B:{instrument:b,events}
  };
}

function selection(n,render) {
  const fields={sound:[...changes.keys()],rhythm:Object.keys(rhythms[n])};
  for(const name of names.slice(0,n))fields[name]=palette;
  return options(fields,
    'Compose '+n+' sounded notes in order. Choose a pair of instruments to express the shift. Keep the contour recognizable. '+
    'Use even for a regular pulse, lean for a longer last note or hold to linger at the start. Studio repeats the notes and leaves space for speech.',
    params=>render(arrangement(n,params),params));
}

export function motifRequest(role,q,{limit,brief,guides,decisions,history}={}) {
  if(role!==scoreComposerId||limit||brief||guides?.length||decisions?.length||history?.length)return;
  const n=size(q);
  if(!n)return;
  const {format,guidance,read}=selection(n,({answer},params)=>({
    status:'completed',answer,data:{skillInputs:{motif:1,params}}
  }));
  return {format,guidance,read(raw) {
    const result=read(raw);
    if(!result)throw new Error('Use the requested number of notes and one change of instrument.');
    return result;
  }};
}

// Read only the choices on a completed local job. Never parse notation,
// pitches, filenames or markup out of message text.
export function motifPlayback(question,answer,encoded) {
  if(typeof encoded!=='string'||encoded.length>1024||typeof question!=='string')return;
  const n=size(question);
  if(!n)return;
  let saved;
  try {saved=JSON.parse(encoded);} catch {return;}
  if(saved?.motif!==1||Object.keys(saved).length!==2||!saved.params)return;
  const music=selection(n,score=>score).read(JSON.stringify(saved.params));
  if(music && music.answer===answer)return music;
}
