import {changesResult} from './branch-rules.mjs';

// Fetch the audience track only when the director asks to read it.
// A picker belongs to an immutable revision, even if scene order changes.
export function trackDesk({el,node,rows,file,name,number,edited}){
  const selected=new Map();
  const controls=new Map();
  const picks=el('picks'),notice=el('caption-status');
  const ids=()=>rows.flatMap(({id})=>selected.has(id)?[id]:[]);
  function option(id){
    const container=node('details'),title=node('summary'),preview=node('div');
    const label=node('label',undefined,'bf-permit'),check=node('input');
    const help=node('p',undefined,'bf-fine'),description=node('span','Include these captions');
    check.type='checkbox';
    check.autocomplete='off';
    check.dataset.bfTrack=id;
    label.append(check,description);
    label.hidden=true;
    container.append(title,preview,label,help);
    let track,loading=false,locked=false,index;
    function display(){
      title.textContent=number(index)+' · '+name(id)+(selected.has(id)?' · Included':'');
      check.checked=selected.has(id);
      check.disabled=locked&&!check.checked;
      help.textContent=locked?'A remembered result changes this scene. Use the original results or leave these captions out.':'';
      help.hidden=!locked;
    }
    check.onchange=()=>{
      if(check.checked&&track&&!locked)selected.set(id,track);
      else selected.delete(id);
      display();
      edited();
    };
    container.ontoggle=async()=>{
      if(!container.open||track||loading)return;
      loading=true;
      preview.textContent='Reading the saved scene…';
      try{
        const res=await fetch(location.pathname+'?captions='+id,{redirect:'error',cache:'no-store',headers:{accept:'application/json'}});
        const data=await res.json();
        if(!res.ok)throw Error(data.error??'Reopen this scene to check its captions.');
        if(!container.isConnected)return;
        track=data;
        const list=node('dl');
        for(const [heading,line] of [['Opening',data.opening],['Spoken line',data.line],['Clue',data.clue],
          ['After skip',data.reminder],['Returning detail',data.echo],[data.left,data.leftLater],[data.right,data.rightLater]]){
          const term=node('dt',heading),value=node('dd',line);
          term.dir=value.dir='auto';
          list.append(term,value);
        }
        preview.replaceChildren(list);
        label.hidden=false;
        display();
      }catch(error){
        preview.textContent=error.message+' Close and reopen to check again.';
      }finally{loading=false;}
    };
    return {container,show(i,blocked){index=i;locked=blocked;display();}};
  }
  let previous;
  function sync(compiled){
    const active=new Set(rows.filter(r=>file.get(r.id).hasStory).map(r=>r.id));
    el('tracks').hidden=!active.size;
    for(const id of controls.keys())if(!active.has(id)){controls.delete(id);selected.delete(id);}
    const conflict=[];
    for(const [i,{id}] of rows.entries()){
      if(!active.has(id))continue;
      if(!controls.has(id))controls.set(id,option(id));
      const blocked=changesResult(file.get(id).settings,compiled[i]);
      controls.get(id).show(i,blocked);
      if(blocked&&selected.has(id))conflict.push(i+1);
    }
    const key=[...active].join('.');
    if(previous!==key)picks.replaceChildren(...[...active].map(id=>controls.get(id).container));
    previous=key;
    notice.textContent=conflict.length?'Resolve changed results or uncheck captions in scene '+conflict.join(', ')+'.':
      selected.size?selected.size+' of '+active.size+' caption tracks selected.':'';
    return !conflict.length;
  }
  return {ids,sync,at:index=>selected.get(rows[index].id)};
}
