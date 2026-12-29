import {editions} from './play.mjs';
import {letter} from './boards.mjs';

const list=items=>items.length?items.join(','):'none';
const describe={
  puzzle:(s,t)=>['Start '+s.initial+' toward '+s.target+'. Switches flip '+s.wiring.split(' ').map((mask,n)=>letter(n)+' '+mask).join(' '),
    'Now '+t.value+' toward '+s.target],
  tactics:(s,t)=>[s.width+'×'+s.height+' from '+s.start+' to '+s.route+' or '+s.other+'. Budget '+s.budget+
      '. Storm at '+s.warning+' on turn end. Blocked '+(s.blocked||'none'),
    'At '+t.at+(t.preview?', previewing '+t.preview:'')+', '+t.measure+'. '+t.heading],
  squad:(s,t)=>[s.units+' units, '+s.lanes+' lanes. Recall '+s.recall+' when '+s.crossed+' reach the far side. Hold '+s.delay+' ticks if still queued',
    'Across '+list(t.past)+'. Home '+list(t.home)+'. Waiting '+list(t.waiting)+'. '+t.trace],
  survival:(s,t)=>['Stock '+s.stock+'. Leg costs '+s.costs+'. Optional purchase '+s.price+' after '+s.stop+' legs',
    'Leg '+t.leg+', '+(t.paid?'purchase attempted':t.chosen?'saved stock':'purchase pending')+'. '+t.measure+'. '+t.line],
  runmap:(s,t)=>['Seed '+s.seed+', '+s.rooms+' rooms. Opening the lock earns a lasting reward',
    'Room '+t.at+'. Carrying '+list(t.pack)+'. '+t.line],
  racing:(s,t)=>['Gates A to '+letter(s.gates-1)+'. Count forward in order. Reset before the next gate. Clock continues',
    'Counted '+(t.progress.laps?s.gates:t.progress.index)+' of '+s.gates+'. Laps '+t.progress.laps+', ignored '+t.progress.ignored+', resets '+t.progress.resets+
      (t.progress.laps?'':'. Next '+letter(t.progress.index)+'. '+(t.reverse?'Reverse':'Forward')+(t.miss?', off course':''))]
};
function sentence(text){
  return /[.!?]$/u.test(text)?text:text+'.';
}
export function summary(game,state,events,note,limit){
  if(typeof note!=='string'||!note.isWellFormed()||note.length>110||/[\p{Cc}\p{Cf}]/u.test(note))
    throw new Error('Use one short line of up to 110 characters for your question.');
  const [context,observed]=describe[game.key](game.settings,state);
  const title=editions[game.key][2]+' · '+(state.signal??'in progress')+'.';
  const question=note.trim().replace(/\s+/gu,' ');
  const comments=question?['Creator asks · '+question]:[];
  const words=events.map(x=>x==='gear'?'shift':x);
  const before=events.at(-1)==='undo'?'Before undo, '+sentence(state.history.at(-2)):'';
  const line=(a,b)=>[title,a,b,before,sentence(observed),...comments].filter(Boolean).join(' ');
  // Never cut through a move, quote or observation. Short messages
  // explicitly identify any omitted moves or setup. The signed-in
  // creator can step through the precise sequence on the assignment.
  for(const setup of [sentence(context),'Setup omitted.']){
    for(let i=0;i<=Math.max(0,words.length-1);i++){
      const moves=!words.length?'Before play.':
        (i?'Last '+(words.length-i)+' of '+words.length:'Moves')+' · '+words.slice(i).join(' → ')+'.';
      const brief=line(setup,moves);
      if(brief.length<=limit)return {brief,omitted:i,shorter:setup==='Setup omitted.'};
    }
  }
  throw new Error('Shorten the question to keep the final move and result.');
}
