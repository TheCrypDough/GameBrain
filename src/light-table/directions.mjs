import {paceLine} from './held-pace.mjs';
import {compareDesk} from './compare.mjs';
import {fitPictures} from './spacing.mjs';
import {get} from './view.mjs';

export function proposals(change,getState,pause){
  const node=get('shoot');
  if(!node)return ()=>{};
  const plans=JSON.parse(node.dataset.shoot);
  const selected=()=>plans[Number(get('offer').value)];
  compareDesk(getState,selected,pause);
  let current,credit;
  const line=(tag,value)=>{
    const el=document.createElement(tag);el.textContent=value;return el;
  };
  const draw=()=>{
    const {poses,fps,frames,crew,pace}=selected(),{exposures}=current;
    const notes=[...(pace?['Your direction · '+paceLine(pace)]:[]),...selected().notes];
    get('registration').hidden=!notes.length;
    get('registration').textContent=notes.join(' ');
    const count=exposures.length,fit=fitPictures(selected(),count);
    const ready=fit&&fit.every((p,i)=>p.hold===exposures[i].hold)&&fps===current.fps;
    get('compare').disabled=!fit;
    get('accept').disabled=!fit||ready&&credit?.mission===selected().mission;
    get('next-picture').textContent=pace&&!fit?`Use exactly ${pace.count} pictures for this fixed hold.`:count<poses.length?
      `Next picture · ${count+1} of ${poses.length} · ${poses[count].note}`:
      count>frames?`${count} pictures need at least ${count} frames. Try a longer proposal.`:
      ready?'Your timing matches the Animator.':`${count} pictures · ${poses.length} planned actions`;
    const original=`${current.frames} frames at ${current.fps} FPS`;
    const offer=`${frames} frames at ${fps} FPS`;
    get('difference').textContent=pace&&!fit?'Restore the original step count to compare.':count<poses.length?`Add ${poses.length-count} more to try ${offer}.`:
      ready?offer:`Current · ${original}   /   Proposed · ${offer}`+(count>poses.length&&fit?' · Extra pictures divide the longest holds.':'');
    let frame=0;
    get('call-sheet').replaceChildren(...(fit??poses).map(({hold,note,count,part})=>{
      const range=hold===1?String(frame):frame+'–'+(frame+hold-1);
      frame+=hold;
      return line('li',`${note}${count>1?' ('+part+'/'+count+')':''} · ${hold}f · frame ${range}`);
    }));
    get('who').replaceChildren(...crew.map(({name,label,fields})=>{
      const area=document.createElement('div');
      area.append(line('h3',label+' · '+name));
      for(const {value,fixed} of fields)area.append(line('p',(fixed?'Creator · ':'')+value));
      return area;
    }));
  };
  get('offer').onchange=draw;
  get('accept').onclick=()=>{
    const offer=selected();
    change(plan=>{
      const fit=fitPictures(offer,plan.rows.length);
      if(!fit)throw new Error('Check the picture count first.');
      plan.fps=offer.fps;
      plan.rows.forEach((row,i)=>row.hold=fit[i].hold);
      return 0;
    },'Trying the crew timing · Play to review, Undo to go back, Save take to keep a copy.',
    {workflow:get('shoot').dataset.workflow,mission:offer.mission});
  };
  let restored=false;
  return (t,saved)=>{
    if(!restored&&saved){
      const index=plans.findIndex(p=>p.mission===saved.mission);
      if(index>=0)get('offer').value=String(index);
      restored=true;
    }
    current=t;credit=saved;draw();
  };
}
