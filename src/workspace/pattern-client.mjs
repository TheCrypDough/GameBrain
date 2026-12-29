import {directionData} from './step-brief.mjs';
import {directionControl} from './step-brief-client.mjs';

const pick=(box,name)=>box.querySelector('[data-wp-'+name+']');
function confirmed(receipt,request,key,value){
  if(receipt?.request!==request||receipt[key]!==value||typeof receipt.id!=='string'||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(receipt.id)){
    throw new Error('Studio could not confirm the save. Keep the entries unchanged and retry.');
  }
  return receipt.id;
}

export function newPatternRun(root,path,send,issue){
  const box=pick(root,'start');
  if(!box)return;
  const field=name=>pick(box,name);
  const request=root.dataset.wsId,pattern=box.dataset.wpStart;
  const labels=JSON.parse(pick(root,'labels').dataset.wpLabels);
  const directions=labels.map(()=>'');
  const notes=labels.map((name,index)=>directionControl(field('brief'),index,name,'',value=>{
    directions[index]=value;
  }));
  field('notes').append(...notes.map(n=>n.detail));
  field('brief').addEventListener('input',()=>{for(const note of notes)note.refresh();});
  field('notes').addEventListener('invalid',()=>{field('directions').open=true;},true);
  let saved=false;
  window.addEventListener('beforeunload',event=>{
    if(!saved&&(field('title').value||field('brief').value||directions.some(Boolean))){
      event.preventDefault();
      event.returnValue=true;
    }
  });
  window.addEventListener('pageshow',event=>{if(saved&&event.persisted)location.reload();});
  field('create').disabled=false;
  box.onsubmit=async event=>{
    event.preventDefault();
    if(box.inert||saved)return;
    box.inert=true;
    field('error').textContent='';
    try{
      const receipt=await send(path+'/lineups',{kind:'pattern-start',pattern,request,
        title:field('title').value,brief:field('brief').value,...directionData(directions)});
      const id=confirmed(receipt,request,'pattern',pattern);
      saved=true;
      location.assign('?room='+id);
    }catch(error){
      box.inert=false;
      issue(field('error'),error);
    }
  };
}

// Selecting a saved arrangement is separate from submitting missions.
// Re-read each rendered control after populating it. Stop on any mismatch.
export function patternControls({root,form,path,send,issue,pending,selected,passes,mode,choice,el,draw}){
  const field=name=>pick(root,name);
  const use=field('use'),clear=field('clear'),status=field('status');
  const save=field('save'),name=field('name'),problem=field('error');
  const lineup=form.dataset.prForm,request=root.dataset.wsId;
  const teams=()=>selected().map(row=>({position:Number(row.dataset.prStage),method:mode(row),stamp:choice(row),
    ...(passes(row)&&{after:passes(row)}),...(passes(row)&&el('review',row).checked&&{review:true})}));
  const snapshot=()=>JSON.stringify([teams(),name?.value]);
  let busy=false,kept;
  function refresh(){
    const count=selected().length;
    if(use){
      use.disabled=!!count;
      clear.hidden=!count;
      status.textContent=count?'The steps below are editable. Clear selections to reload the saved plan.':'';
    }
    if(save){
      const invalid=el('send').disabled;
      save.disabled=invalid||busy||!!kept;
      field('count').textContent=kept?(snapshot()===kept?'Saved in My workflows.':'Your selections have changed since saving. Reopen this room to save another workflow.'):
        !count?'Select steps below first.':invalid?'Complete the handoffs below.':
        'Keep '+count+' selected '+(count===1?'step':'steps')+' and the current handoffs.';
    }
  }
  if(save){
    save.form.onsubmit=async event=>{
      event.preventDefault();
      if(save.disabled||busy||kept)return;
      const state=snapshot();
      form.inert=true;
      problem.textContent='';
      busy=true;
      try{
        const receipt=await send(path+'/lineups',{kind:'pattern-save',request,lineup,name:name.value,teams:teams()});
        const id=confirmed(receipt,request,'lineup',lineup);
        kept=state;
        const link=document.createElement('a');
        link.href='?pattern='+id;
        link.target='_blank';
        link.rel='noopener';
        link.textContent='Open '+name.value.trim()+' ↗';
        name.readOnly=true;
        field('saved').replaceChildren(link);
      }catch(error){
        issue(problem,error);
      }finally{
        busy=false;
        form.inert=false;
        refresh();
      }
    };
  }
  if(use){
    const reset=()=>{
      for(const row of pending){
        el('pick',row).checked=false;
        if(el('after',row))el('after',row).value='';
      }
      draw();
    };
    clear.onclick=()=>{reset();use.focus();};
    use.onclick=()=>{
      if(selected().length)return;
      try{
        const seats=JSON.parse(use.dataset.wpUse);
        if(seats.length!==pending.length)throw new Error();
        seats.forEach(({position,method,review},index)=>{
          const row=pending[index];
          if(Number(row.dataset.prStage)!==position||el('pick',row).disabled)throw new Error();
          if(el('review',row))el('review',row).checked=!!review;
          else if(review)throw new Error();
          const select=el('method',row);
          if(select){
            select.value=method;
            if(select.selectedOptions[0]?.disabled!==false)throw new Error();
          }
          if(mode(row)!==method)throw new Error();
          el('pick',row).checked=true;
          if(el('after',row))el('after',row).value='';
        });
        draw();
        seats.forEach(({after},index)=>{
          if(after)el('after',pending[index]).value=after.sources?'several':after.position;
        });
        draw();
        seats.forEach(({after},index)=>{
          if(!after)return;
          const fields=pending[index].querySelectorAll('[data-pr-field]');
          for(const f of fields)f.value='';
          (after.sources??after.fields).forEach((item,i)=>{fields[i].value=JSON.stringify(item);});
        });
        draw();
        if(el('send').disabled||seats.some(({after,method,review},i)=>
          !!el('review',pending[i])?.checked!==!!review||
          mode(pending[i])!==method||JSON.stringify(passes(pending[i])??null)!==JSON.stringify(after)))throw new Error();
        status.textContent='Saved handoffs selected. Check the recipients and models below. Nothing was sent.';
        clear.focus();
      }catch{
        reset();
        status.textContent='The saved handoffs could not be restored. Check the assignments again.';
      }
    };
  }
  return refresh;
}
