import {clipAt} from './timeline.mjs';

// A gap between timed phrases might hold a breath, music, or a game cue.
// Offer comparisons only inside one uninterrupted piece of the saved mix.
export function findPauses(edit){
  const {words,fps,ranges}=edit.plan,pauses=[];
  if(ranges.length>=1200)return pauses;
  for(let i=1;i<words.length;i++){
    const a=words[i-1],b=words[i],frames=b.from-a.to;
    if(frames<fps*.75||frames>fps*8)continue;
    const clip=clipAt(edit,a.from);
    if(!clip||clip.muted||b.to>clip.end)continue;
    pauses.push({from:a.to,to:b.from,previous:a.text,next:b.text});
  }
  return pauses;
}

const handles={quick:1/8,natural:1/4,roomy:1/2};
export function trimPause(edit,gap,pace){
  if(!Object.hasOwn(handles,pace)||!findPauses(edit).some(p=>p.from===gap.from&&p.to===gap.to))
    throw Error('Review a pause in this edit.');
  const {fps}=edit.plan,n=Math.ceil(fps*handles[pace]);
  const from=gap.from+n,to=gap.to-n;
  if(to-from<Math.ceil(fps/8))throw Error('Try a shorter hold or keep this pause.');
  return {kind:'cut',from,to,why:'Shorten a pause. Keep '+n+' frames on each side.'};
}

export function previewRange(edit,at){
  const pause=findPauses(edit).find(p=>p.from===at);
  if(!pause)throw Error('Select a pause from this saved edit.');
  const clip=clipAt(edit,at),{fps}=edit.plan;
  return {from:Math.max(clip.start,pause.from-fps),to:Math.min(clip.end,pause.to+fps),pause};
}

export function pauseWords(edit,{from,to,pause}){
  const text=items=>items.map(w=>w.text).join(' ').replace(/ +([.,!?’。，！？])/gu,'$1');
  const words=edit.plan.words.filter(w=>w.to>from&&w.from<to);
  const left=text(words.filter(w=>w.to<=pause.from).slice(-5));
  const right=text(words.filter(w=>w.from>=pause.to).slice(0,5));
  return [left.length>64?'…'+left.slice(-63):left,right.length>64?right.slice(0,63)+'…':right];
}
