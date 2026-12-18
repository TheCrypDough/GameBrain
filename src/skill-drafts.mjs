// Keep hand-checkable constraints local to a creative draft. Never turn a
// failed draft into instructions. Free-form advice goes through unchanged.
const counts = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const lines = /\b(?:write|give|draft|exactly|in)\s+(\w+)\s+(?:(?:spoken|short|brief|dialogue)\s+){0,2}lines?\b/iu;
const noText = /\b(?:no|without|avoid|omit)\b[^.!?\n]{0,28}\b(?:written (?:words|text|labels)|labels|on[- ]screen text|lettering)\b/iu;
const writing = /\b(?:tags?|labels?|initials?|monograms?|signatures?|inscriptions?|lettering|written|handwrit\w+|engraved (?:name|letters)|text (?:reads?|says?)|(?:his|her|their|a) name)\b/iu;
const drafts = /\b(?:write|rewrite|draft|give|compose|script)\b/iu;
const sentence = new Intl.Segmenter('en',{granularity:'sentence'});

// In an explicit three-beat handback, the same speaker owns all the lines.
// Keep the refusal, acknowledged receipt and later memory separate.
function handback(owner,nextDay) {
  const phases=['iStillNeedIt','iJustGotItBack','iRememberTheReturn'];
  const properties=Object.fromEntries(phases.map(p=>[p,{type:'string'}]));
  const format={type:'object',additionalProperties:false,properties,required:phases};
  const guidance='Write just one short spoken line for each field in the JSON. First I ask for my property again after being refused. Then I thank the other person for giving it back to me. Later I remember the return. I am the original owner in all three lines. No labels or narration.'+
    (nextDay?' The last line comes a day later. The handback was yesterday.':'');
  const read = raw => {
    let value;
    try {value=JSON.parse(raw);} catch {return;}
    if (!value || typeof value!=='object' || Object.keys(value).length!==phases.length) return;
    const phrases=phases.map(p=>value[p]);
    if (phrases.some(p=>typeof p!=='string'|| !p.trim() || /[\n\r]/u.test(p) || p.length>240)) return;
    const [first,received,later]=phrases.map(p=>p.trim());
    if (phrases.some(p=>p.startsWith(owner+' ') || p.includes('—'+owner+' ') || p.includes(owner+':'))) return;
    if (nextDay && /\b(?:got|gave|give|return\w*|hand\w*)\b.{0,48}\btoday\b/iu.test(later)) return;
    if (new Set([first,received,later]).size!==3 ||
        !/\b(?:I|me|mine|my|thanks?|thank you|appreciate|grateful)\b/iu.test(received) ||
        /\b(?:give it back|you can keep|where is|still (?:lost|missing|waiting)|no sign of|to (?:him|her|them))\b/iu.test(received+' '+later)) return;
    return [first,received,later].join('\n');
  };
  return {format,guidance,read};
}

export function draftReview(role,question) {
  let form;
  const rules=[];
  const rule = (guidance,accept)=>rules.push({guidance,accept});
  if (['screenwriter','film-director','storyboard-artist'].includes(role.id) && noText.test(question) && drafts.test(question)) {
    rule('Use only physical action and gesture. For recognition try a fit, a familiar movement or a matching shape. A viewer must understand from motion alone.', a=>!writing.test(a));
  }
  if (role.id==='dialogue-specialist') {
    const raw = lines.exec(question)?.[1].toLowerCase();
    const count = Number(raw) || counts.indexOf(raw);
    if (Number.isInteger(count) && count>=1 && count<=12) {
      rule('Write exactly '+count+' spoken lines. Put each on its own line. Omit labels outside the dialogue, stage notes and analysis.',
        a=>a.trim().split(/\r?\n/u).filter(line=>line.trim()).length===count);
    }
    if (/\b(?:without|no|avoid)\s+(?:a )?(?:direct |explicit )?apolog\w*/iu.test(question)) {
      rule('Imply regret indirectly. Keep explicit apologies out of the spoken words.',a=>!/\b(?:sorry|apologize|apologise|apologies)\b/iu.test(a));
    }
  }
  if (role.id==='npc-writer') {
    const owner=/\b([\p{L}’-]+)\s+(?:asks for|wants)\s+(?:his|her|their)\b/iu.exec(question)?.[1];
    const speaker=/\b(?:write|give)\s+([\p{L}’-]+?)(?:['’]s)?\s+(?:one|two|three|a|some|lines?|short|brief)\b/iu.exec(question)?.[1];
    const named = owner && speaker?.toLowerCase()===owner.toLowerCase();
    const pronoun = owner && /^(?:his|her|their)$/iu.test(speaker??'') && /\b(?:observed|witnessed) return\b/iu.test(question);
    if ((named||pronoun) && /\b(?:return\w*|hand\w* (?:it )?back)\b/iu.test(question)) {
      if (/\brefus\w*\b/iu.test(question) && /\b(?:later|next day|repeated visit|next visit)\b/iu.test(question) &&
          !/\b(?:lost again|gives? away|instead|unwitnessed|without seeing)\b/iu.test(question)) form=handback(owner,/\b(?:day later|next day|following day)\b/iu.test(question));
      rule('Speak only as the original owner who wants the item back. On a witnessed return this speaker receives the item and keeps it. Acknowledge receipt in first person.',
        a=>!/\b(?:here(?: you (?:go|are))?[.,! —-]+take|take (?:it|this) back|you (?:can['’]t|cannot) have|give (?:it|this) to you|it['’]s yours)\b/iu.test(a));
    }
  }
  if (['narrator','store-copywriter'].includes(role.id) && drafts.test(question) &&
      /\b(?:one|1|a single)\s+(?:short |brief )?sentence\b/iu.test(question)) {
    rule('Return just one sentence. Omit any header, explanation or next step.',
      a=>!a.includes('\n') && [...sentence.segment(a)].length===1);
  }
  if (role.id==='social-media-specialist' && drafts.test(question) && /\bsilent (?:film|movie|short|video)\b/iu.test(question)) {
    rule('Invite someone to a viewing with one concise visual idea and no auditory language. Keep the invitation within the stated audience.',
      a=>!/\b(?:hear (?:a|the|only)|listen (?:for|to)|whisper\w* (?:of|in|through|to)|sound of|creak\w*|music plays)\b/iu.test(a));
  }
  if (['social-media-specialist','community-lead','creator-relations-specialist','launch-producer'].includes(role.id)) {
    const deadline=/\b(?:tonight|tomorrow|next (?:week|month)|within (?:the next )?(?:\d+|a few|one|two|three) (?:hours?|days?|weeks?)|(?:this|next|on|by) (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/giu;
    const supplied=new Set(question.toLowerCase().match(deadline)??[]);
    rule('Use only timing commitments in the request. Keep unknown dates open.',
      a=>(a.toLowerCase().match(deadline)??[]).every(t=>supplied.has(t)));
  }
  if (!rules.length) return;
  return {
    ...form,
    guidance:[...rules.map(r=>r.guidance), form?.guidance].filter(Boolean).join(' '),
    check:answer=>rules.find(r=>!r.accept(answer))?.guidance
  };
}
