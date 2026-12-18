import { asksForSounds, sceneForm } from './skill-scenes.mjs';
import { replyWords, requestedWords } from './short-replies.mjs';

// Keep hand-checkable constraints local to a creative draft. Never turn a
// failed draft into instructions. Free-form advice goes through unchanged.
const counts = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const lines = /\b(?:write|give|draft|exactly|in)\s+(\w+)\s+(?:(?:spoken|short|brief|dialogue)\s+){0,2}lines?\b/iu;
const noText = /\b(?:no|without|avoid|omit)\b[^.!?\n]{0,28}\b(?:written (?:words|text|labels)|labels|on[- ]screen text|lettering|written tags?)\b/iu;
const writing = /\b(?:tags?|labels?|captions?|initials?|monograms?|signatures?|inscriptions?|lettering|written|handwrit\w+|engraved (?:name|letters)|text (?:reads?|says?)|(?:his|her|their|a) name)\b/iu;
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

// For a single private invitation, keep the offer separate from the
// original viewer question. The chosen line can only use a stated day.
// More complex requests stay with the regular copywriter.
const silentFilm = /\bsilent (?:film|movie|short|video)\b/iu;
const privateShowing = /\b(?:private|invite[- ]only)\s+(?:preview|viewing|screening|invit(?:e|ation)|showing)\b/iu;
const unknownDate = /\b(?:undated|(?:no|without|omit|leave out|avoid|skip|don['’]t mention)\b[^.!?\n]{0,42}\b(?:date|dates|time|schedule)|(?:date|time)\s+(?:(?:is|still) )?(?:unknown|open|undecided|not set|tbd))\b/iu;
const weekday = /\bon ((?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/iu;
const calendar = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|(?:this|next|last)\s+(?:week|month|year|weekend|holiday)|(?:at|around|by)\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)|o['’]clock)\b/iu;
const clock = /\b(?:today|tonight|tomorrow|noon|midnight|this (?:afternoon|evening|morning)|at (?:dusk|dawn|sunset|sunrise)|next (?:week|weekend|month|year)|(?:mon|tues|wednes|thurs|fri|satur|sun)day|tbd|tba|\d{1,2}(?::\d\d|\s*[ap]\.?m\.?|\s+o['’]clock))\b/iu;

function invitationReview(question,limit) {
  if (!privateShowing.test(question) || calendar.test(question) ||
      /\b(?:not|without|avoid|no) (?:a |the )?private\b/iu.test(question) ||
      /\b(?:two|three|several|multiple|variants?|options?|alternatives?|strategy|explain|include|link to|venue|title|project name|our name|project description|(?:do not|don['’]t) invite|translate|translation|write in)\b/iu.test(question)) return;
  const open=unknownDate.test(question);
  const day=weekday.exec(question);
  if ((!open && !day) || (day && (open || /\b(?:not|except|exclude|skip|instead|avoid)\b/iu.test(question))) ||
      clock.test(question.replace(weekday,''))) return;
  const when=day?' on '+day[1]:'';
  const invites=['Join us for a private preview of our silent film',
    'You’re invited to a private preview of our silent film',
    'Come to a private screening of our silent film',
    'We’d love to have you at a private viewing of our silent film'].map(s=>s+when+'.');
  const oneLine=(limit && limit<19) || /\b(?:(?:a )?(?:single|one|1) (?:short )?(?:line|sentence)|without (?:a )?question|no questions?|do not ask)\b/iu.test(question);
  const properties={invitation:{type:'string',enum:invites}};
  if (!oneLine) properties.viewerQuestion={type:'string'};
  const fields=Object.keys(properties);
  const format={type:'object',additionalProperties:false,required:fields,properties};
  const guidance='Return JSON for one private post. Pick one listed invitation.'+(oneLine?' That is the whole post.':
    ' Write a question for the viewer in at most twelve words. Ask which image or feeling stays with them. Use any feeling they were asked to consider. Address them as you. Stay open-ended. Do not introduce an object, place, name, title or time.');
  const failure='Keep the invitation private. Omit new dates, times, links and story details.';
  const check=answer=>{
    if (oneLine) return invites.includes(answer)?undefined:failure;
    const prefix=invites.find(line=>answer.startsWith(line+' '));
    const ask=prefix && answer.slice(prefix.length+1);
    if (!ask || !/^(?:after|once|what|which|how|when|where|did|does|is|can|could|do|would)\b[^?!.;:\n\r"“”()]*\?$/iu.test(ask) ||
        calendar.test(ask) || clock.test(ask) || /[\p{N}@#\[\]{}<>/\\]|\b(?:my|mine|audio|sound\w*|hear\w*|listen\w*|voices?|music\w*|score|whisper\w*|noise\w*|echo\w*|rsvp|register|tickets?|free|premiere|stream|online|public|link|bio|click|download|hours?|minutes?)\b/iu.test(ask) ||
        ask.length>82 || ask.split(/\s+/u).length>12) return failure;
    // A question about an image can be open-ended. A specific subject
    // should come from the brief, never from the project title.
    const detail=/\b(?:the|a|an|this|that)\s+([\p{L}’-]+)/giu;
    const general=/^(?:image|picture|shot|frame|scene|moment|feeling|detail|emotion|memory|screen|film|film’s|lights|end|story|opening|ending|first|last|final|most|one)$/iu;
    const supplied=new Set(question.toLowerCase().match(/[\p{L}’-]+/gu));
    for(const [,word] of ask.matchAll(detail)) {
      if (!general.test(word) && !supplied.has(word.toLowerCase())) return failure;
    }
  };
  const read=raw=>{
    let obj;
    try {obj=JSON.parse(raw);} catch {return;}
    if (!obj || typeof obj!=='object' || Object.keys(obj).length!==fields.length || !invites.includes(obj.invitation)) return;
    if (oneLine) return obj.invitation;
    if (typeof obj.viewerQuestion!=='string'||!obj.viewerQuestion.trim().endsWith('?')) return;
    return obj.invitation+' '+obj.viewerQuestion.trim();
  };
  return {format,guidance,read,check,failure,omitProject:true,
    fallback:'Studio starter\n\n'+invites[0]+(oneLine?'':' Which image stays with you after the screen goes dark?')};
}

export function draftReview(role,question,limit,context={}) {
  let form=sceneForm(role.id,question,{...context,limit});
  // A self-contained preview offer supplies its own terms. A working
  // title and a private synopsis do not belong in that invitation.
  const offer = role.id==='creator-relations-specialist' &&
    /\b(?:offer|invite|invit\w*)\b/iu.test(question) &&
    /\bprivate(?: [\p{L}\d-]+){0,3} (?:preview|viewing|screening|demo|showing)\b/iu.test(question) &&
    !/\b(?:our|my|this|the) (?:project|game|story|film|title|movie|pitch)|\b(?:include|history|name|title|synopsis|guide|description|earlier|above|previous|prior)\b/iu.test(question) &&
    !context.guides?.length&&!context.decisions?.length&&!context.history?.length&&!context.brief;
  const rules=[];
  const rule = (guidance,accept)=>rules.push({guidance,accept});
  if (['screenwriter','film-director','storyboard-artist'].includes(role.id) &&
      (drafts.test(question) || form || /\b(?:stage|show|direct|block)\b/iu.test(question))) {
    if (noText.test(question)) {
      rule('Make every clue visible through physical contact alone. Prove it with a gesture someone could perform in total darkness. Use only unlettered surfaces.', a=>!writing.test(a));
    } else if (/\b(?:no|without|avoid|omit) (?:any )?captions?\b/iu.test(question)) {
      rule('Omit captions.',a=>!/\bcaptions?\b/iu.test(a));
    }
  }
  if (role.id==='social-media-specialist' && drafts.test(question) && silentFilm.test(question)) {
    const invitation=invitationReview(question,limit);
    if (invitation) return invitation;
  }
  if(asksForSounds(role.id,question)&&!context.guides?.length&&!context.decisions?.length&&
    !context.history?.length&&!context.brief){
    const tail=/\bin (?:one|a single) sentence,\s*((?:under|no more than|at most|fewer than) [a-z\d -]+ words?)(?: total)?[.!]?$/iu.exec(question);
    const cap=tail&&requestedWords(tail[1]);
    if(cap)rule('Write one complete sentence with the requested sounds in at most '+cap+' words total. No labels or list.',
      a=>!a.includes('\n')&&[...sentence.segment(a)].length===1&&replyWords(a)<=cap);
  }
  if (role.id==='dialogue-specialist') {
    const raw = lines.exec(question)?.[1].toLowerCase();
    const count = Number(raw) || counts.indexOf(raw);
    if (Number.isInteger(count) && count>=1 && count<=12) {
      rule('Write exactly '+count+' spoken lines. Put each on its own line. Omit labels outside the dialogue, stage notes and analysis.',
        a=>a.trim().split(/\r?\n/u).filter(line=>line.trim()).length===count);
    }
    if (/\b(?:without|no|avoid)\s+(?:a )?(?:direct |explicit )?apolog\w*|\b(?:neither (?:speaker )?may use|(?:do not|don't) use|without(?: using)?) (?:the )?word (?:sorry|apologies)\b/iu.test(question)) {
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
  if (['narrator','store-copywriter','community-lead'].includes(role.id) && drafts.test(question) &&
      /\b(?:one|1|a single)\s+(?:(?:short|brief|warm|welcoming|friendly|concise)\s+){0,2}sentence\b/iu.test(question)) {
    rule('Return just one sentence. Omit any header, explanation or next step.',
      a=>!a.includes('\n') && [...sentence.segment(a)].length===1);
  }
  if (role.id==='social-media-specialist' && drafts.test(question) && silentFilm.test(question)) {
    rule('Invite someone to a viewing with one concise visual idea and no auditory language. Keep the invitation within the stated audience.',
      a=>!/\b(?:hear (?:a|the|only)|listen (?:for|to)|whisper\w* (?:of|in|through|to)|sound of|creak\w*|music plays)\b/iu.test(a));
  }
  if (['social-media-specialist','community-lead','creator-relations-specialist','launch-producer'].includes(role.id)) {
    if(offer)rule('Offer only what the question states. No names, titles, links, signatures or claims about the project. Include the recipient’s interest, keep the preview optional and ask for permission before sharing access.',
      a=>!/https?:\/\/|www\.|[\w.+-]+@[\w.-]+|\[[^\]]*(?:link|name|date|title|url)[^\]]*\]/iu.test(a));
    const deadline=/\b(?:tonight|tomorrow|next (?:week|month)|within (?:the next )?(?:\d+|a few|one|two|three) (?:hours?|days?|weeks?)|(?:this|next|on|by) (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/giu;
    const supplied=new Set(question.toLowerCase().match(deadline)??[]);
    rule('Use only timing commitments in the request. Keep unknown dates open.',
      a=>(a.toLowerCase().match(deadline)??[]).every(t=>supplied.has(t)));
  }
  if (!rules.length) return form;
  return {
    ...form,
    ...(offer && {omitProject:true}),
    allowFirstCheck:role.id==='launch-producer',
    guidance:[...rules.map(r=>r.guidance), form?.guidance].filter(Boolean).join(' '),
    check:answer=>rules.find(r=>!r.accept(answer))?.guidance
  };
}
