import {offerLineup} from './team-matches.mjs';
import {startingTeams} from './starting-teams.mjs';

// Filtering and browsing examples never change a request or the crew.
export function results({el,catalog,entries,element,filter,clean,kind,use,targets}){
  const picker=el('results'),search=el('find'),select=el('result');
  const matches=el('matches'),example=el('example'),apply=el('apply');
  const teams=new Map();
  for(const plan of startingTeams(catalog.workflows)){
    const steps=plan.steps.map(key=>entries.get(key));
    if(steps.some(step=>!step))continue;
    const names=steps.map(step=>step.name);
    const roles=steps.flatMap(step=>step.roles);
    const terms=clean([plan.title,plan.group,plan.ask,plan.check,plan.key,...plan.terms,...names,...roles].join(' '));
    const core=clean([plan.title,plan.key,...names].join(' '));
    const summary=plan.steps.length+' steps · '+new Set(roles).size+' people · '+roles.length+' assignments';
    const choice={...plan,names,summary,terms,core,aliases:plan.terms.map(clean)};
    teams.set(plan.key,choice);
  }
  function show(){
    const plan=teams.get(select.value);
    example.hidden=!plan;
    if(!plan)return;
    el('size').textContent=plan.summary;
    el('preview').replaceChildren(...plan.names.map(name=>element('li',name)));
    el('outcome').textContent=plan.check;
    apply.textContent='Use these '+plan.steps.length+' steps';
  }
  function list(){
    const accepts=filter(search.value);
    const rows=[...teams.values()].filter(t=>accepts(t.terms));
    const prior=select.value;
    const groups=new Map();
    for(const plan of rows){
      if(!groups.has(plan.group)){
        const group=document.createElement('optgroup');
        group.label=plan.group;
        groups.set(plan.group,group);
      }
      groups.get(plan.group).append(new Option(plan.title,plan.key));
    }
    select.replaceChildren(...groups.values());
    select.disabled=!rows.length;
    matches.textContent=rows.length?
      rows.length+(rows.length===1?' starting team':' starting teams'):
      'No match. Try a shorter word or search for one person in Order of work.';
    if(rows.length){
      const selected=search.value.trim()?
        rows.find(t=>t.aliases.includes(clean(search.value)))||rows.find(t=>accepts(t.core)):
        rows.find(t=>t.key===prior)||rows.find(t=>t.kind===kind.value);
      select.value=(selected||rows[0]).key;
    }
    show();
  }
  search.oninput=list;
  search.onkeydown=event=>{
    if(event.key==='Enter'&&!event.isComposing){
      event.preventDefault();
      if(!select.disabled)select.focus();
    }
  };
  select.onchange=show;
  apply.onclick=()=>{
    const choice=teams.get(select.value);
    if(choice){picker.open=false;use(choice);}
  };
  picker.ontoggle=()=>{if(picker.open)list();};
  list();
  const match=offerLineup({el,element,entries,teams,targets,use,catalog,kind});
  el('brief').addEventListener('input',match);
  return key=>{
    match();
    const selected=typeof key==='object'&&key?key:teams.get(key);
    const box=el('picked');
    box.hidden=!selected;
    if(selected){
      el('goal').textContent=selected.title;
      el('ask').textContent=selected.ask;
      el('check-team').textContent=selected.check;
      if(selected.key&&!picker.open&&!search.value){
        select.value=selected.key;
        show();
      }
    }
    return selected;
  };
}
