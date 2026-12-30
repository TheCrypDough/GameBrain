import {reviewForm} from './stage-invite-client.mjs';
import {actingLabel} from './stage-acting.mjs';

export function rehearseLine({el,all,setup,state,lines,change,tab,hear,ready}){
  const {base,id,rehearsal}=setup;
  const launch=el('rehearse');
  function canStudy(){
    const {partner,plan}=state(),key=lines.selected()[0];
    return !plan[key].avatar||!!partner&&!plan[key==='a'?'b':'a'].avatar;
  }
  if(launch)launch.onclick=()=>{
    const {plan,frame,lead}=state(),slot=lines.selected(),{changed,busy}=ready();
    if(!id||changed||busy||!canStudy()||!plan.sound?.[slot])return;
    const key=['acting',lead.id,id,slot,frame,el('intention').value].join('.');
    location.assign('?acting='+key+'#acting-team');
  };
  let compare;
  if(rehearsal){
    const {frame,slot}=rehearsal,source=setup.plan.sound[slot];
    const invite=reviewForm(el,base,'acting',rehearsal,ready);
    const settings=plan=>{
      if(!plan.sound?.[slot])return;
      const line={...plan.sound[slot]};
      delete line.beat;
      return JSON.stringify({...plan,sound:{...plan.sound,[slot]:line}});
    };
    const snapshot=settings(setup.plan);
    function sameScene(){
      const {plan,lead,partner}=state();
      return setup.lead.id===lead.id&&setup.partner?.id===partner?.id&&snapshot===settings(plan);
    }
    const actions=all('apply-role');
    const choices=new Map([...actions].map(b=>[b,JSON.parse(b.closest('[data-fs-acting-pick]').dataset.fsActingPick)]));
    function focus(){
      lines.selectLine(slot);
      tab('voices');
      el('acting').open=true;
    }
    function audition(pick,part){
      const {busy}=ready();
      if(busy||!sameScene())return;
      focus();
      change(next=>{
        const line=next.plan.sound[slot];
        const beat=pick?{...pick,offset:frame-source.at}:source.beat;
        if(!beat)delete line.beat;
        else if(!part)line.beat={...beat};
        else if(part==='both')line.beat={...line.beat,...beat};
        else{
          const {lag,power,span,offset}=beat;
          const old=line.beat??{lag,power,span,offset,speaker:'none',listener:'none'};
          if(part==='faces'){
            line.beat={...old,...(beat.speakerFace&&{speakerFace:beat.speakerFace}),
              ...(beat.listenerFace&&{listenerFace:beat.listenerFace})};
          }else{
            const face=part+'Face';
            line.beat={...old,[part]:beat[part],...(beat[face]&&{[face]:beat[face]})};
          }
        }
        next.frame=frame;
      });
      const {clock,plan}=state();
      const b=plan.sound?.[slot]?.beat;
      const peak=b?source.at+b.offset:frame;
      const first=Math.max(0,Math.min(peak,frame)-20);
      const last=Math.min(clock.frames,Math.max(frame+24,peak+(b?.lag??0)+Math.ceil((b?.span??24)/2)+6));
      hear(first,last);
    }
    for(const b of actions)b.onclick=()=>{
      const pick=choices.get(b);
      audition(pick,b.dataset.fsApplyRole);
    };
    el('original-acting').onclick=()=>audition();
    el('undo-acting').onclick=()=>el('undo').click();
    el('edit-acting').onclick=()=>{
      focus();
      el('acting').querySelector('summary').focus();
      el('acting').scrollIntoView({block:'nearest'});
    };
    compare=()=>{
      const {busy,changed,canUndo}=ready();
      const other=!sameScene();
      const beat=other?null:state().plan.sound[slot].beat;
      const first=slot[0].toUpperCase(),second=first==='A'?'B':'A';
      const actual=[];
      if(beat){
        const speaker=actingLabel(beat,'speaker'),listener=actingLabel(beat,'listener');
        if(speaker)actual.push(first+' · '+speaker);
        if(listener)actual.push(second+' · '+listener+(beat.lag?' +'+beat.lag+'f':''));
      }
      const live=el('acting-live');
      live.hidden=!beat;
      live.textContent=actual.join(' → ')+(beat?' · '+beat.power+'% · '+beat.span+'f':'');
      for(const [button,pick] of choices){
        const part=button.dataset.fsApplyRole;
        const active=beat&&(part==='both'?Object.keys(pick).every(k=>pick[k]===beat[k])&&
          beat.offset===frame-source.at:part==='faces'?
            ['speakerFace','listenerFace'].every(key=>!pick[key]||pick[key]===beat[key]):
            beat[part]===pick[part]&&(!pick[part+'Face']||beat[part+'Face']===pick[part+'Face']));
        button.disabled=other||!!busy;
        button.setAttribute('aria-pressed',String(!!active));
      }
      el('original-acting').disabled=el('edit-acting').disabled=other||!!busy;
      el('undo-acting').disabled=!canUndo||!!busy;
      el('acting-status').textContent=other?'This scene has other changes. Save a new version or undo before using these directions.':
        changed?'Rehearsing. Try another version or choose Save as new to keep your changes.':'The saved performance is on screen. Each trial is reversible.';
      invite();
    };
  }
  return ()=>{
    if(launch){
      const {changed,busy}=ready();
      launch.disabled=!!busy||changed||!id||!canStudy();
      el('rehearse-help').textContent=changed||!id?'Save a version first to rehearse this line with the team.':
        !canStudy()?'Cast at least one Studio performer to try directions.':
        'Mark a word or a pause with the playhead. Try three ideas or ask the acting team.';
    }
    compare?.();
  };
}
