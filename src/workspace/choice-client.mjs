import {menuHints} from './menu-hints.mjs';

function make(tag,value,style){
  const node=document.createElement(tag);
  if(value!==undefined)node.textContent=value;
  if(style)node.className=style;
  return node;
}
function button(label){
  const node=make('button',label);
  node.type='button';
  return node;
}

// The browser holds edits until the workflow is saved. These controls
// never create missions or send the brief to an external model.
export function choiceEditor(root,changed){
  const get=k=>root.querySelector('[data-keep-'+k+']');
  let editors=[],limit,prior='';
  function mount(settings,max,values=[]){
    limit=max;prior='';editors=[];
    const roles=get('roles');
    roles.replaceChildren();
    const groups=new Map();
    for(const field of settings){
      const {role,key,name,label,options,limit:size}=field;
      let group=groups.get(role);
      if(!group){
        group=make('details');
        group.append(make('summary',name));
        groups.set(role,group);roles.append(group);
      }
      const row=make('label',label);
      const input=make(options?'select':'input');
      if(options){
        input.append(new Option('Let the specialist choose',''));
        for(const title of options)input.append(new Option(title,title));
      }else{
        input.type='text';input.autocomplete='off';input.maxLength=size;
        input.placeholder='Leave open or set exact words';
      }
      input.setAttribute('aria-label',name+' · '+label);
      input.dataset.keepValue=role+'.'+key;
      input.value=values.find(([id,k])=>role===id&&key===k)?.[2]??'';
      row.append(input);group.append(row);
      editors.push({...field,input,group,row});
    }
  }
  const read=field=>field.input.value.trim().replace(/\s+/gu,' ');
  const chosen=()=>editors.filter(row=>read(row));
  function selection(){
    const keep=chosen().map(row=>[row.role,row.key,read(row)]);
    return keep.length?{keep}:{};
  }
  function lines(){
    return chosen().map(row=>'Keep · '+row.name+' · '+row.label+' · '+read(row));
  }
  function refresh(brief,jobs){
    const used=chosen(),left=limit-used.length;
    const visible=[];
    let mismatch=false;
    const groups=new Map();
    for(const field of editors){
      const active=jobs.some(([id,job])=>id===field.role&&job===field.job);
      const held=!!read(field);
      if(!active&&held)mismatch=true;
      if(active)visible.push(field);
      field.row.hidden=!active&&!held;
      if(!field.row.hidden)groups.set(field.group,(groups.get(field.group)??0)+Number(held));
    }
    for(const {group,name} of editors){
      group.hidden=!groups.has(group);
      const count=groups.get(group);
      group.firstElementChild.textContent=name+(count?' · '+count+' fixed':'');
    }
    root.hidden=!groups.size;
    get('summary').textContent=used.length?'Edit fixed choices · '+used.length+' of '+limit:'Set exact details before anyone starts';
    // Keep controls outside the hint list stable while typing or tabbing.
    const state=JSON.stringify([brief,visible.map(f=>f.input.dataset.keepValue)]);
    if(prior!==state){
      prior=state;
      const hints=get('hints');
      hints.replaceChildren();
      const picks=menuHints(brief,visible);
      if(picks.length){
        hints.append(make('h3','From your request'));
        hints.append(make('p','These are possible matches. Choose any to keep them exactly.','ws-caption'));
        const bar=make('div',undefined,'ws-line');
        for(const pick of picks){
          const control=button(pick.label+' · '+pick.value);
          control.dataset.keepPick=pick.role+'.'+pick.key;
          control.title=pick.name;
          control.onclick=()=>{
            pick.input.value=read(pick)===pick.value?'':pick.value;
            changed();
          };
          bar.append(control);
        }
        if(picks.length>1){
          const all=button('Keep all matches');
          all.dataset.keepAll='';
          all.onclick=()=>{
            const unclaimed=picks.filter(pick=>!read(pick));
            if(chosen().length+unclaimed.length>limit)return;
            for(const pick of unclaimed)pick.input.value=pick.value;
            changed();
          };
          bar.append(all);
        }
        hints.append(bar);
      }
    }
    const pressed=new Set();
    let unclaimed=0;
    for(const control of get('hints').querySelectorAll('[data-keep-pick]')){
      const field=editors.find(row=>row.input.dataset.keepValue===control.dataset.keepPick);
      const value=read(field);
      const on=value!==''&&control.textContent===field.label+' · '+value;
      control.setAttribute('aria-pressed',String(on));
      control.disabled=!on&&(!!value||left<=0);
      if(on)pressed.add(field);
      if(!value)unclaimed++;
    }
    const all=get('all');
    if(all)all.disabled=!unclaimed||unclaimed>left;
    get('selected').replaceChildren(...used.filter(f=>!pressed.has(f)).map(f=>{
      const clear=button(f.name+' · '+f.label+' · '+read(f)+' ×');
      clear.setAttribute('aria-label','Remove fixed choice · '+clear.textContent.slice(0,-2));
      clear.onclick=()=>{f.input.value='';changed();get('summary').focus();};
      return clear;
    }));
    if(mismatch)return 'A fixed choice belongs to a changed assignment. Restore that assignment or remove the choice.';
    if(left<0)return 'Keep up to '+limit+' fixed choices.';
    return '';
  }
  return {mount,selection,lines,refresh};
}
