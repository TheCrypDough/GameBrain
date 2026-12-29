import {submit} from './study-crew-client.mjs';

function note(text,version){
  const line=document.createElement('span');
  line.dir='auto';
  line.textContent=version?'Sheet v'+version+' · '+text:text;
  return line;
}

// Fetch only the step the creator opens. Nothing is checked by default.
// Keep the exact selection visible outside the picker, even when collapsed.
export function referencePicker(at,perform,changed){
  const box=at('references'),from=at('from'),load=at('load');
  const area=at('fields'),message=at('progress'),chosen=at('shared');
  const selected=new Map();
  function render(){
    chosen.replaceChildren();
    if(selected.size)chosen.append(note('Shared with every invited specialist · '+selected.size+' of 6'));
    const buttons=[];
    for(const [ref,item] of selected){
      const row=document.createElement('div'),remove=document.createElement('button');
      remove.type='button';
      remove.textContent='Remove';
      remove.ariaLabel='Remove '+item.text;
      row.append(note(item.text,item.version),remove);
      chosen.append(row);
      buttons.push(remove);
      remove.onclick=()=>{
        const i=buttons.indexOf(remove);
        selected.delete(ref);
        render();
        changed();
        const remaining=chosen.querySelectorAll('button');
        (remaining[i]??remaining[i-1]??box.querySelector('summary')).focus();
      };
    }
    chosen.hidden=!selected.size;
    for(const input of area.querySelectorAll('input')){
      input.checked=selected.has(input.value);
      input.disabled=!input.checked&&selected.size>=6;
    }
    if(area.childElementCount)message.textContent=selected.size>=6?'Six selected. Remove a field to choose another.':
      area.childElementCount+' available · '+selected.size+' selected';
  }
  function clear(){
    area.replaceChildren();
    message.textContent='';
  }
  from.onchange=clear;
  load.onclick=()=>perform(load,'Opening the saved details…',async()=>{
    clear();
    const id=from.value;
    const result=await submit({kind:'edit-fields',from:id});
    if(result.id!==from.value)throw new Error('Reopen the source to see these details.');
    for(const {ref,text,version} of result.fields){
      const row=document.createElement('label'),input=document.createElement('input');
      row.className='rl-check';
      input.type='checkbox';
      input.value=ref;
      input.onchange=()=>{
        if(input.checked&&selected.size<6)selected.set(ref,{id,text,version});
        else selected.delete(ref);
        render();
        changed();
      };
      row.append(input,note(text,version));
      area.append(row);
    }
    if(!result.fields.length)message.textContent='No completed fields here yet. Try another step or write your own goal.';
    render();
    return area.querySelector('input:not(:disabled)')??load;
  });
  function start(sources){
    from.replaceChildren(...sources.map(({id,title,position,version})=>
      new Option((position?'Step '+position+' · ':'')+title+(version?' · Sheet v'+version:''),id)));
    clear();
    box.hidden=!sources.length;
    render();
  }
  return {start,values:()=>Array.from(selected,([ref,{id}])=>[id,ref])};
}
