import { crewWalk } from './crew-walk.mjs';
import { roleSearch } from './crew-search.mjs';
import { lineupFiles } from './crew-file.mjs';

const byId=id=>document.getElementById(id);
const room=byId('studio-team');
const search=byId('team-search');
const query=byId('team-query');
const lead=byId('team-lead');
const order=byId('team-order');
const load=byId('team-load');
const preset=byId('team-preset');
const engine=byId('team-engine');
const platform=byId('team-platform');
const study=byId('team-study');
const status=byId('team-alert');
const jump=byId('team-jump');
const limit=Number(room.dataset.limit);

export function buildTeam(groups,{canEdit=()=>true,updated=()=>{}}={}) {
  const members=new Map([...groups.querySelectorAll('[data-person]')].map(li=>[li.dataset.person,li]));
  const name=id=>members.get(id).querySelector('[data-name]').textContent;
  const sections=[...groups.querySelectorAll('details.tr-dept')];
  const heads=groups.querySelector('.tr-heads');
  const councils=groups.querySelector('.tr-councils');
  const researchRoles=[...members.keys()].filter(id=>members.get(id).hasAttribute('data-research'))
    .sort((a,b)=>name(a).localeCompare(name(b)));
  const walk=crewWalk(members,name);
  let starter;
  let researchSeat;
  let previous=lead.value;
  let chosen=[];
  let wasSearching=false;
  let open=[];
  const fileCount=lineupFiles({
    people:members, leaders:new Set([...lead.options].map(option=>option.value)), name, limit,
    current:()=>canEdit()?{lead:lead.value,members:chosen}:null,
    use:lineup=>{
      lead.value=lineup.lead;
      chosen=lineup.members;
      preset.value='';
      starter=undefined;
      byId('team-example').hidden=true;
      byId('team-sample').textContent='';
      updatePreset();
      paint(name(lead.value)+' will lead '+chosen.length+' people.');
    }
  });

  function filter() {
    const value=query.value.trim();
    const matches=roleSearch(value);
    if(value && !wasSearching) open=sections.filter(group=>group.open);
    const show=row=>matches(row.dataset.terms);
    let total=0;
    for (const row of members.values()) row.hidden=!show(row);
    heads.hidden=!heads.querySelector('li:not([hidden])');
    councils.hidden=!show(councils);
    for (const group of sections) {
      const shown=group.querySelectorAll('li:not([hidden])').length;
      group.hidden=shown===0;
      if (shown) group.querySelector('li').hidden=false;
      group.querySelector('.tr-count').textContent=group.querySelectorAll('li:not([hidden])').length;
      if (value) group.open=shown>0;
      else if(wasSearching) group.open=open.includes(group);
    }
    wasSearching=Boolean(value);
    groups.querySelector('.tr-groups-title').hidden=sections.every(group=>group.hidden);
    for (const row of members.values()) if(!row.hidden) total++;
    byId('team-count').textContent=value && total ? total+(total===1?' role shown':' roles incl. leads') : '';
    byId('team-empty').hidden=total>0 || !councils.hidden;
    byId('team-clear').hidden=!value;
    for(const a of search.querySelectorAll('[data-filter]')) {
      if(a.dataset.filter===value && value) a.setAttribute('aria-current','true');
      else a.removeAttribute('aria-current');
    }
  }

  function action(text,label,move,disabled) {
    const button=document.createElement('button');
    button.type='button';
    button.textContent=text;
    button.setAttribute('aria-label',label);
    button.title=label;
    button.dataset.move=move;
    button.disabled=disabled;
    return button;
  }

  function paint(message='') {
    status.textContent=message;
    status.classList.remove('tr-error');
    const count=chosen.length;
    byId('team-size').textContent=count+' of '+limit;
    jump.textContent=count?'Review crew · '+count:'Choose a starting team';
    for (const [id,row] of members) {
      const included=chosen.includes(id);
      const leading=id===lead.value;
      const add=row.querySelector('[data-add]');
      const make=row.querySelector('[data-lead]');
      if(make) {
        make.setAttribute('aria-pressed',String(leading));
        make.textContent=leading?'Leading':'Lead';
      }
      add.hidden=leading;
      add.textContent=included?'Added':'Add';
      add.setAttribute('aria-label',(included?'Remove ':'Add ')+name(id));
      add.setAttribute('aria-pressed',String(included));
      add.disabled=!included && count>=limit;
    }
    order.replaceChildren();
    const fields=byId('team-people');
    fields.replaceChildren();
    chosen.forEach((id,i)=>{
      const li=document.createElement('li');
      const who=document.createElement('span');
      who.textContent=name(id);
      li.dataset.chosen=id;
      li.append(who,action('↑','Move '+name(id)+' earlier','up',!i),
        action('↓','Move '+name(id)+' later','down',i===count-1),
        action('×','Remove '+name(id)+' from crew','remove',false));
      order.append(li);
      const field=document.createElement('input');
      field.type='hidden';
      field.name='role-'+id;
      field.value='yes';
      fields.append(field);
    });
    byId('team-guide').textContent=count>=2?
      'The lead assigns the work. Each person builds on the previous reply. The last proposes a test.':
      count===1?'Add at least one more person.':'Add two to six people in the order they should work.';
    fileCount(count);
    walk(lead.value,chosen,starter);
    updated(count);
    previous=lead.value;
  }

  function promote(id) {
    if (!canEdit()) { lead.value=previous; return; }
    const slot=chosen.indexOf(id);
    if(slot!==-1) chosen[slot]=previous;
    const note=name(id)+' now leads.'+(slot!==-1?' '+name(previous)+' took their place in the order.':'');
    lead.value=id;
    paint(note);
  }

  groups.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button || !canEdit()) return;
    const id=button.closest('[data-person]').dataset.person;
    if(button.hasAttribute('data-lead')) return promote(id);
    if(chosen.includes(id)) {
      chosen=chosen.filter(value=>value!==id);
      paint('Removed '+name(id)+'.');
    } else if (chosen.length<limit && id!==lead.value) {
      chosen.push(id);
      paint(name(id)+' will go '+(chosen.length===1?'first':'next')+'.');
    }
  });
  lead.onchange=()=>promote(lead.value);
  function updatePreset() {
    const ids=preset.selectedOptions[0]?.dataset.ids?.split(',') ?? [];
    const next=preset.value.startsWith('idea-') && ids.find(id=>id==='custom-engine-specialist'||id==='steam-release-specialist');
    if(next!==researchSeat) {
      researchSeat=next;
      platform.options.length=1;
      if(next) for(const id of researchRoles) {
        if(members.get(id).dataset.research===members.get(next).dataset.research) platform.add(new Option(name(id),id));
      }
    }
    engine.hidden=!researchSeat;
    load.disabled=!ids.length || (!engine.hidden && !platform.value);
    if (!study) return;
    study.hidden=!platform.value;
    if(platform.value) {
      study.href=members.get(platform.value).querySelector('a').href+'#research';
      study.textContent='Review sources with the '+name(platform.value)+' ↗';
    }
  }
  preset.onchange=platform.onchange=updatePreset;
  updatePreset();
  load.onclick=()=>{
    if (!canEdit()) return;
    const [id,...ids]=preset.selectedOptions[0].dataset.ids.split(',');
    lead.value=id;
    const example=preset.selectedOptions[0].dataset.example;
    starter=example?preset.selectedOptions[0].textContent:undefined;
    byId('team-example').hidden=!example;
    byId('team-sample').textContent=example??'';
    chosen=ids.map(person=>!engine.hidden && person===researchSeat?platform.value:person);
    paint(name(id)+' will lead '+ids.length+' people. You can edit the order.');
  };

  order.onclick=event=>{
    const button=event.target.closest('[data-move]');
    if(!button || !canEdit()) return;
    const id=button.closest('li').dataset.chosen;
    const from=chosen.indexOf(id);
    const what=button.dataset.move;
    const remove=what==='remove';
    const index=remove?from:from+(what==='up'?-1:1);
    chosen.splice(from,1);
    if(!remove) chosen.splice(index,0,id);
    paint(remove?'Removed '+name(id)+'.':name(id)+' is now number '+(index+1)+'.');
    const row=order.children[Math.min(index,chosen.length-1)];
    const target=row?.querySelector('[data-move="'+what+'"]:not(:disabled)') ??
      row?.querySelector('button:not(:disabled)') ?? lead;
    target.focus();
  };

  search.onsubmit=event=>{event.preventDefault();filter();};
  query.oninput=filter;
  search.onclick=event=>{
    const filterLink=event.target.closest('[data-filter]');
    if(!filterLink || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    query.value=filterLink.dataset.filter;
    filter();
    if(!query.value) query.focus();
  };
  for(const node of room.querySelectorAll('[data-js]')) node.hidden=false;
  filter();
  paint();
  return { paint, count:()=>chosen.length };
}
