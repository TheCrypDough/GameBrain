import { roleSearch } from './crew-search.mjs';

const byId=id=>document.getElementById(id);
const room=byId('studio-team');
const search=byId('team-search');
const query=byId('team-query');
const form=byId('team-compose');
const lead=byId('team-lead');
const order=byId('team-order');
const load=byId('team-load');
const preset=byId('team-preset');
const engine=byId('team-engine');
const platform=byId('team-platform');
const study=byId('team-study');
const brief=byId('team-question');
const split=byId('team-split');
const cues=byId('team-cues');
let send=byId('team-send');
const check=byId('team-check');
const permission=byId('team-setup');
const status=byId('team-alert');
const jump=byId('team-jump');
const limit=Number(room.dataset.limit);

async function currentTeam() {
  const res=await fetch(search.action,{redirect:'error',cache:'no-store'});
  if(!res.ok) throw new Error();
  const doc=new DOMParser().parseFromString(await res.text(),'text/html');
  if(doc.getElementById('team-compose')?.getAttribute('action')!==form.getAttribute('action')) throw new Error();
  return doc;
}

// A direct link with a search term has a filtered, script-free response.
// Load the rest of this project's names once for cross-department picking.
async function directory() {
  const slice=byId('team-groups');
  if(slice.dataset.filtered!=='true') return slice;
  const doc=await currentTeam();
  const full=doc.getElementById('team-groups');
  if(full?.dataset.filtered!=='false') throw new Error();
  slice.replaceWith(full);
  return full;
}

function setup(groups) {
  const members=new Map([...groups.querySelectorAll('[data-person]')].map(li=>[li.dataset.person,li]));
  const name=id=>members.get(id).querySelector('a').textContent;
  const sections=[...groups.querySelectorAll('details.tr-dept')];
  const heads=groups.querySelector('.tr-heads');
  const councils=groups.querySelector('.tr-councils');
  const researchRoles=[...members.keys()].filter(id=>members.get(id).hasAttribute('data-research'))
    .sort((a,b)=>name(a).localeCompare(name(b)));
  let researchSeat;
  let previous=lead.value;
  let chosen=[];
  let wasSearching=false;
  let open=[];
  let busy=false;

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
    if(send) send.disabled=busy || count<2;
    previous=lead.value;
  }

  function promote(id) {
    const slot=chosen.indexOf(id);
    if(slot!==-1) chosen[slot]=previous;
    const note=name(id)+' now leads.'+(slot!==-1?' '+name(previous)+' took their place in the order.':'');
    lead.value=id;
    paint(note);
  }

  groups.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button || busy) return;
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
    study.hidden=!platform.value;
    if(platform.value) {
      study.href=members.get(platform.value).querySelector('a').href+'#research';
      study.textContent='Review sources with the '+name(platform.value)+' ↗';
    }
  }
  preset.onchange=platform.onchange=updatePreset;
  updatePreset();
  load.onclick=()=>{
    const [id,...ids]=preset.selectedOptions[0].dataset.ids.split(',');
    lead.value=id;
    chosen=ids.map(person=>!engine.hidden && person===researchSeat?platform.value:person);
    paint(name(id)+' will lead '+ids.length+' people. You can edit the order.');
  };

  order.onclick=event=>{
    const button=event.target.closest('[data-move]');
    if(!button || busy) return;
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
  split.onchange=()=>{cues.hidden=cues.disabled=!split.checked;};
  split.onchange();

  // Read the current project policy, never resubmit during a refresh.
  // A switch from draft to automatic work needs a separate, named action.
  check.onclick=async()=>{
    if(busy) return;
    busy=true;
    check.disabled=true;
    try {
      const doc=await currentTeam();
      const scope=doc.querySelector('#team-compose [name=scopeId]').value;
      const controls=doc.getElementById('team-permission');
      if(!scope || !controls.querySelector('#team-send')) {
        status.textContent='Planning needs a local text model and permission to consult specialists.';
        return;
      }
      form.elements.namedItem('scopeId').value=scope;
      byId('team-permission').replaceWith(controls);
      send=byId('team-send');
      permission.hidden=true;
      busy=false;
      paint('Settings refreshed. Review the action above. Nothing has been sent.');
    } catch {
      status.textContent='Could not check permissions. Sign in to this project and try again.';
    } finally {
      check.disabled=busy=false;
      status.scrollIntoView({block:'nearest'});
    }
  };

  form.onsubmit=async event=>{
    event.preventDefault();
    if (!send || busy || chosen.length<2) return;
    if(!brief.value.trim() || (split.checked && [...cues.querySelectorAll('input')].some(i=>!i.value.trim()))) {
      status.classList.add('tr-error');
      status.textContent='Write a brief and complete both cues if selected.';
      status.scrollIntoView({block:'nearest'});
      return;
    }
    const body=new URLSearchParams(new FormData(form));
    busy=true;
    form.inert=true;
    status.textContent='Sending the brief…';
    try {
      const res=await fetch(form.action,{method:'POST',body,redirect:'error',headers:{Accept:'application/json'}});
      const data=await res.json();
      if(!res.ok || !/^[a-f0-9-]{36}$/.test(data.id)) {
        status.textContent=data.error || 'Could not confirm the handoff. Check Missions before trying again.';
        if(res.status===409) permission.hidden=false;
      } else {
        location.assign(new URL('missions/'+data.id,form.action));
        return;
      }
    } catch {
      status.textContent='Could not confirm the handoff. Check Missions before trying again.';
    }
    busy=false;
    form.inert=false;
    status.classList.add('tr-error');
    send.focus();
    status.scrollIntoView({block:'nearest'});
  };

  for(const node of room.querySelectorAll('[data-js]')) node.hidden=false;
  filter();
  paint();
}

directory().then(setup).catch(()=>{
  byId('team-count').textContent='Open a specialist by name or reload to build a crew.';
});
