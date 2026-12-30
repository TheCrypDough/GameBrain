// Only read explicit wording constraints from the creator's own request.
// A line in a quoted proposal cannot specify a new word target.
const split=new Intl.Segmenter('und',{granularity:'word'});
const counts='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const countPattern=/\b(?:(under|fewer than|less than|at most|no more than|up to|at least|exactly|in|maximum of|minimum of)\s+)?([a-z]+|\d{1,3})([-‐‑]|\s+)words?\b/giu;
const countRequests=text=>[...text.matchAll(countPattern)].filter(row=>counts.includes(row[2].toLowerCase())||/^\d/u.test(row[2]));
const removal=/\b(?:drop|remove|ignore|forget|discard|lift|waive|skip|avoid|without|instead of|no longer|do not|don['’]t)\s+(?:(?:the|a|an|my|that|this|old|original|previous|earlier|strict|use|require|write|want|need)\s+){0,5}$/iu;
function rule(text){
  const matches=countRequests(text.toLowerCase());
  if(matches.length!==1)return;
  const [{0:phrase,1:prefix,2:amount,3:space,index}]=matches;
  const before=text.slice(0,index),after=text.slice(index+phrase.length);
  if(removal.test(before)||/^\s+(?:limit|cap|minimum|maximum)\s+(?:is |was )?(?:removed|dropped|waived|no longer)\b/iu.test(after))return;
  const n=/^\d/u.test(amount)?Number(amount):counts.indexOf(amount);
  if(n<1||n>380||/[\d.–—-]\s*$|\b(?:about|approximately|around|between|or|than|not|roughly)\s*$/iu.test(before)||
     (!prefix&&/\bto\s*$/iu.test(before)&&!/\bkeep (?:it|this) to\s*$/iu.test(before))||
     /^\s+(?:each|per|apiece|or\s+(?:so|more))\b/iu.test(after))return;
  const ceiling=/^\s+(?:limit|or fewer|or less|max(?:imum)?)\b/iu.test(after);
  if(!prefix&&!space.trim()&&!ceiling&&!/\b(?:use|return|write|give me|keep (?:it|this) to)\s*$/iu.test(before))return;
  if(prefix==='at least'||prefix==='minimum of')return {min:n};
  if(prefix==='under'||prefix==='fewer than'||prefix==='less than')return n>1?{max:n-1}:undefined;
  if(ceiling||['no more than','up to','at most','maximum of'].includes(prefix))return {max:n};
  return {min:n,max:n};
}

export function draftLimits(request,correction=''){
  // An unparsed replacement (including a range or a request to drop
  // the limit) must never reinstate a superseded target.
  const revised=countRequests(correction).length||
    /\b(?:(?:word|length)[ -](?:limits?|targets?|count|range|cap|restriction)|any length|as (?:long|short) as|(?:ignore|drop|remove|lift|no) (?:the )?(?:limit|length|maximum|minimum))\b/iu.test(correction);
  const bounds=rule(revised?correction:request);
  const spoken=/\b(?:(?:spoken (?:line|words|dialogue)|dialogue|dialog) only|only (?:the )?(?:spoken words|line of dialogue|dialogue))\b/iu;
  const extras=/\b(?:include|allow|add|use|show|with)\s+(?:(?:the|a|an|some)\s+)?(?:stage directions?|narration|speaker (?:labels?|names?|tags?))\b/giu;
  const allowsExtras=text=>[...text.matchAll(extras)].some(({index})=>{
    const prefix=text.slice(0,index);
    return !removal.test(prefix)&&!/\b(?:not|never|[a-z]+n['’]t)\s+(?:ever\s+)?$/iu.test(prefix);
  });
  const spokenChange=spoken.test(correction)||allowsExtras(correction)||/\b(?:not|no longer) (?:just )?(?:dialogue|dialog)\b/iu.test(correction);
  const instructions=spokenChange?correction:request;
  const dialogue=spoken.test(instructions)&&!allowsExtras(instructions)&&
    !/\b(?:not|no longer|drop|remove|ignore)\s+(?:(?:the|just)\s+)?(?:dialogue|dialog|only)\b/iu.test(instructions);
  const {min,max}=bounds??{};
  const target=min&&max?'exactly '+min:min?'at least '+min:max?'at most '+max:'';
  return {dialogue,...bounds,target:target?target+(min===1&&max===1||!min&&max===1?' word':' words'):''};
}

export function checkDraft(text,limits){
  const count=[...split.segment(text)].filter(unit=>unit.isWordLike).length;
  const lengthProblem=count<(limits.min??0)||count>(limits.max??Infinity);
  const label=limits.dialogue&&(/^(?:[^\n:]{1,48}:\s|[[(])/u.test(text.trimStart())||
    /(?:^|\s)(?:whispers?|says?|shouts?|yells?|asks?|murmurs?|replies|replied|said|cries|mutters?)\b[^.!?\n]{0,48}\s["'“‘]/iu.test(text));
  return {count,lengthProblem,label};
}

export function guideDraft(packet,type){
  if(!packet.creatorBrief||!['choice','make'].includes(type))return;
  const {target,dialogue}=draftLimits(packet.creatorBrief,packet.creatorCorrection);
  if(!target&&!dialogue)return;
  const length=target?' Use '+target+' for the draft itself. Count the words and revise the draft to fit.':'';
  if(type==='choice'){
    if(!packet.fields.pick)return;
    packet.stage+=' Review the received draft against the stated meaning first.'+
      (dialogue?' Check what the speaker should state, imply or withhold against what the draft actually says.':'')+
      (target?' The draft should contain '+target+'. This limit applies to the draft, not your notes.':'');
    packet.fields.pick+=' Explain how to fix one mismatch. Give instructions to the writer without writing the replacement. Omit quotations and sample text.';
  }else if(packet.fields.material){
    const words=dialogue?' Speak in character TO the other person. Use only words they say aloud. A description of someone acting or speaking is not dialogue. Omit speaker labels, narration, stage directions, delivery notes and quotation marks. Follow the requested degree of disclosure. Say what the creator wants revealed, hint at what they want implied and withhold only what they explicitly want concealed.':'';
    packet.fields.material=words.trim()+length+' '+packet.fields.material;
    packet.stage+=words+length;
  }
}
