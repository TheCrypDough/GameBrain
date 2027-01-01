import {alternatives,memoryLabel} from './branch-rules.mjs';

const line=(tag,text)=>{
  const n=document.createElement(tag);
  n.textContent=text;
  return n;
};
const key=rule=>rule.from+'/'+rule.side;

// A card owns its current input while the editor keeps plain values in
// the draft. Redrawing the graph never overwrites a line being typed.
export function callbacks({list,rows,file,memories,writing,edited}){
  const choices=(graph,i)=>graph?alternatives(graph,i,n=>file.get(rows[n].id).settings).map(({from,side})=>({from:rows[from].id,side})):[];
  function setCondition(box,i,options){
    const target=rows[i].id;
    let draft=memories.find(current=>current.target===target);
    box.hidden=!draft&&!options.length;
    if(box.hidden)return;
    const open=box.open;
    box.replaceChildren();
    box.open=open||!!draft;
    const summary=line('summary',draft?'Remembers a choice':'Remember a choice');
    const why=line('p','Change the later question or result. A conversation counts even if the player skipped the opening. Only events that could have gone either way appear.');
    const label=line('label','If the player did this earlier');
    const select=document.createElement('select');
    select.append(new Option('Use the original lines',''));
    for(const option of options){
      const source=file.get(option.from).settings;
      const n=rows.findIndex(r=>r.id===option.from)+1;
      select.append(new Option(n+' · '+source.name+' → '+memoryLabel(source,option.side),key(option)));
    }
    if(draft&&!options.some(option=>key(option)===key(draft)))
      select.append(new Option('Needs a new path',key(draft)));
    select.value=draft?key(draft):'';
    label.append(select);
    const fields=document.createElement('div');
    const settings=file.get(target).settings;
    const render=()=>{
      fields.replaceChildren();
      summary.textContent=draft?'Remembers a choice':'Remember a choice';
      if(!draft)return;
      for(const prop of ['question','left','right']){
        const ask=prop==='question';
        const control=line('label',ask?'Ask instead':'After “'+settings[prop].label+'”');
        const input=document.createElement('input');
        input.dir='auto';input.maxLength=ask?100:200;
        input.dataset.bfLine=prop;
        input.placeholder=ask?settings.question:settings[prop].reply;
        input.value=draft[prop];
        input.oninput=()=>{
          draft[prop]=input.value;
          edited();
        };
        control.append(input);
        fields.append(control);
      }
      fields.append(line('p','Leave a line empty to keep its original wording. The actor, shots and destination stay the same.'));
      writing.paint(fields,draft);
    };
    select.onchange=()=>{
      const option=options.find(r=>key(r)===select.value);
      if(option){
        if(!draft){
          draft={target,...option,question:'',left:'',right:''};
          memories.push(draft);
        }else{
          if(writing.notes().some(row=>row.target===draft.target)&&
              !confirm('Keep your direction note with the new choice?')){select.value=key(draft);return;}
          writing.moveNote(draft,{...draft,...option});
          Object.assign(draft,option);
        }
      }else if(draft){
        if(select.value||!confirm('Remove these alternate lines and their direction note from your draft?')){
          select.value=key(draft);return;
        }
        writing.moveNote(draft,null);
        memories.splice(memories.indexOf(draft),1);draft=null;
      }
      render();edited();
    };
    box.append(summary,why,label,fields);render();
  }
  function refresh(graph){
    rows.forEach((_,i)=>setCondition(list.children[i].querySelector('[data-bf-memory]'),i,choices(graph,i)));
  }
  function revise(id,other){
    const affected=memories.filter(item=>item.target===id||item.from===id);
    if(!affected.length)return true;
    if(!confirm(other?'Move the alternate lines, direction and conditions to the replacement? Check their meaning after the swap.':
      'Remove alternate lines and direction notes that depend on this scene, too?'))return false;
    for(const item of affected){
      writing.moveNote(item,other?{target:item.target===id?other:item.target,from:item.from===id?other:item.from,side:item.side}:null);
      if(!other)memories.splice(memories.indexOf(item),1);
      else for(const key of ['target','from'])if(item[key]===id)item[key]=other;
    }
    return true;
  }
  return {refresh,revise};
}
