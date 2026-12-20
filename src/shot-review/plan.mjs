import {clipAt,rates} from '../edits/timeline.mjs';
import {StudioError} from '../studio-fields.mjs';

export const maxShots=48;
export function limits(plan,first,last){
  const frame=s=>typeof s==='string'&&/^(0|[1-9]\d{0,5})$/.test(s)?Number(s):NaN;
  const from=frame(first),to=frame(last),fps=plan.fps;
  if(!rates.includes(fps)||!(from>=plan.from&&to>from&&to<=plan.to&&to-from<=60*fps))
    throw new StudioError('Choose up to 60 seconds inside the saved source range. Use whole frame numbers.');
  return {from,to,fps};
}

export function manualMarks(text,{from,to}){
  if(typeof text!=='string'||text.length>900)throw new StudioError('Enter the first frame of each new shot.');
  if(!text.trim())return [];
  const numbers=text.trim().split(/[, \r\n\t]+/u);
  if(numbers.length>=maxShots)throw new StudioError('Use up to 47 changes in one review.');
  let prior=from;
  return numbers.map(s=>{
    const frame=Number(s);
    if(!/^[1-9]\d{0,5}$/.test(s)||frame<=prior||frame>=to)
      throw new StudioError('Enter increasing whole frames inside the window. Leave out its start and end.');
    prior=frame;
    return {frame,basis:'Creator'};
  });
}

// Tighten only a join that survives on the primary picture. Both neighboring
// frames must remain. The copy inherits captions, audio settings and every
// existing decision outside the removed interval.
export function cutProposal(edit,report,frame,side,count){
  const {plan}=edit;
  const i=report.rows.findIndex(row=>row.from===frame);
  if(i<=0||!['tail','head'].includes(side)||!Number.isSafeInteger(count)||count<1||count>plan.fps)
    throw new StudioError('Choose a join, a side and up to one second of frames.');
  const from=side==='tail'?frame-count:frame,to=from+count;
  if(from<=report.rows[i-1].from||to>=report.rows[i].to)
    throw new StudioError('Keep at least one frame on each side.');
  for(let k=from-1;k<=to;k++)if(clipAt(edit,k)?.source!=='main')
    throw new StudioError('This join includes an earlier cut or another picture. Try a continuous section of the primary track.',409);
  if(plan.ranges.length>=1200)throw new StudioError('No room for another range. Start a simpler edit.');
  const why='Shot review · '+(side==='tail'?'End earlier':'Start later')+' at source frame '+frame;
  const ranges=[...plan.ranges,{from,to,kind:'cut',why}];
  const title=Array.from(plan.title).slice(0,38).join('')+' · Join '+frame;
  return {from,to,wordCount:plan.words.filter(w=>w.to>from&&w.from<to).length,bed:!!plan.bed,mic:!!plan.mic,
    plan:{...plan,title,ranges}};
}
