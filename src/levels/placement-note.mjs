import {StudioError} from '../studio-fields.mjs';

const check=(ok,note='Reopen this comparison before asking the film and game crew.',status=409)=>{
  if(!ok)throw new StudioError(note,status);
};

const names={both:'A and B',first:'the saved game and A',second:'the saved game and B'};
export function placementQuestion(mode,pair){
  const verdict={baseline:mode==='both'?'Prefer A':'Prefer the saved game',
    candidate:mode==='first'?'Prefer A':'Prefer B',equivalent:'Equivalent',inconclusive:'Inconclusive'};
  return 'Creator compared '+names[mode]+' · '+verdict[pair.verdict];
}

// Only a deliberately selected passage can cross from a private verdict
// into the briefing. Never use the rest of the note as model context.
export function playbackNote(entry,pairs,input){
  const {comparison,start,end,question}=input;
  check(!entry.plan.playback);
  const found=Object.entries(pairs).find(([,pair])=>pair.id===comparison);
  check(found&&found[1].verdict);
  const [mode,pair]=found;
  const words=pair.observations.replace(/\r\n?/gu,'\n');
  check(typeof question==='string'&&question.trim()&&question.length<=120&&question.isWellFormed()&&!/\p{Cc}/u.test(question),
    'Ask one question in up to 120 characters.',400);
  check(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end<=words.length&&
    (start===0&&end===0||end>start&&end-start<=240),'Choose up to 240 characters from your note.',400);
  const quote=words.slice(start,end).trim();
  check(!end||quote&&quote.isWellFormed()&&!/[\p{Cc}]/u.test(quote.replace(/[\t\n]/gu,'')),
    'Choose a complete passage of plain text.',400);
  return {workflow:entry.id,comparison,decision:placementQuestion(mode,pair),quote,question:question.trim()};
}

export function playbackLine(note){
  return ['The same scene can play after either action. Skip is the button that ends playback.',note.decision,note.quote&&'Creator observed · '+note.quote.replace(/\s+/gu,' '),
    'Reconsider your recommendation · '+note.question].filter(Boolean).join('\n');
}
