import { situations } from './crew-situations.mjs';
import { jobPicker } from './crew-jobs.mjs';
import { crewWalk } from './crew-walk.mjs';
import { roleSearch, indexedSearch, normalized } from './crew-search.mjs';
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

// Compare the same role cards whether or not a search currently shows them.
// Seats can be studied here but cannot be added to the crew.
function compareRoles(groups, members, name, include) {
  const choices = new Map([...members].map(([id, row]) => [id,
    { name:name(id), card:row.querySelector('.tr-method') }]));
  for (const card of groups.querySelectorAll('[data-seat]')) {
    const label = card.querySelector('summary').textContent.split(' · ')[0];
    choices.set(card.dataset.seat, { name:label + ' (review only)', card });
  }
  const roles = [...choices].sort((a,b) => a[1].name.localeCompare(b[1].name));
  const compare = byId('team-compare');
  const selects = [...compare.querySelectorAll('.tr-pair select')];
  const problem = byId('team-problem');
  const examples = new Map(situations.map(row => [row[1] + '+' + row[2], row]));
  for (const [key, [label]] of examples) problem.add(new Option(label, key));
  const syncAction = select => {
    const button = select.closest('section').querySelector('button');
    const action = members.get(select.value)?.querySelector('[data-add]');
    button.hidden = !action;
    if (!action) return;
    const added = action.getAttribute('aria-pressed') === 'true';
    button.textContent = action.hidden ? 'Leading' : added ? 'In crew' : action.disabled ? 'Crew full' : 'Add to crew';
    button.disabled = action.hidden || action.disabled || added;
    button.setAttribute('aria-label', button.textContent + ' · ' + name(select.value));
  };
  const render = select => {
    const {card, name:label} = choices.get(select.value);
    const out = select.closest('section').querySelector('.tr-reference');
    out.parentElement.querySelector('summary').setAttribute('aria-label', 'Handoff and practice · ' + label);
    const handoff = document.createElement('p');
    handoff.textContent = card.querySelector('dd:last-child').textContent;
    const practice = card.querySelector('.skill-practice').cloneNode(true);
    for (const el of [practice,...practice.querySelectorAll('details')]) el.open = false;
    out.replaceChildren(card.querySelector(':scope > p').cloneNode(true), handoff, practice);
    syncAction(select);
  };
  const distinguish = () => {
    const [a,b] = selects.map(s => s.value);
    const key = examples.has(a+'+'+b) ? a+'+'+b : b+'+'+a;
    const pair = examples.get(key);
    problem.value = pair ? key : '';
    for (const select of selects) {
      const other = selects.find(s => s !== select);
      for (const option of select.options) option.disabled = option.value === other.value;
      const task = select.closest('section').querySelector('.tr-task');
      select.closest('section').querySelector('.tr-work').open = !pair;
      task.hidden = !pair;
      task.textContent = pair ? pair[select.value === pair[1] ? 3 : 4] : '';
    }
  };
  for (const [index,select] of selects.entries()) {
    for (const [id,role] of roles) select.add(new Option(role.name, id));
    select.value = index ? 'player-researcher' : 'audience-researcher';
    const add = select.closest('section').querySelector('button');
    add.onclick = () => {
      if (!members.has(select.value) || add.disabled) return;
      include(select.value);
      if (add.disabled) select.focus({preventScroll:true});
    };
    select.onchange = () => { distinguish(); render(select); };
    render(select);
  }
  const pick = key => {
    const [,a,b] = examples.get(key);
    selects[0].value = a;
    selects[1].value = b;
    distinguish();
    selects.forEach(render);
  };
  problem.onchange = () => pick(problem.value);
  distinguish();
  // Only a published pair can be opened by a link. Never edit the lineup.
  const fromLink = () => {
    const key = location.hash.slice('#compare-'.length);
    if (!location.hash.startsWith('#compare-') || !examples.has(key)) return;
    pick(key);
    compare.open = true;
    compare.scrollIntoView({ block:'start' });
  };
  window.addEventListener('hashchange', fromLink);
  return {sync:()=>selects.forEach(syncAction),fromLink};
}

export function buildTeam(groups,{canEdit=()=>true,updated=()=>{},orders}={}) {
  const members=new Map([...groups.querySelectorAll('[data-person]')].map(li=>[li.dataset.person,li]));
  const name=id=>members.get(id).querySelector(':scope > div > :is([data-name], b)').textContent;
  const sections=[...groups.querySelectorAll('details.tr-dept')];
  const heads=groups.querySelector('.tr-heads');
  const councils=groups.querySelector('.tr-councils');
  const leaders = new Set([...lead.options].map(option => option.value));
  // List items inside the worked examples are not directory members.
  for (const [id,row] of members) {
    const controls = document.createElement('div');
    controls.className = 'tr-select';
    if (leaders.has(id)) {
      const promote = document.createElement('button');
      promote.type = 'button';
      promote.dataset.lead = '';
      promote.setAttribute('aria-label', 'Make ' + name(id) + ' the lead');
      controls.append(promote);
    }
    const add = document.createElement('button');
    add.type = 'button';
    add.dataset.add = '';
    controls.append(add);
    row.append(controls);
    const titles = ['.tr-method > summary','.skill-practice > summary']
      .map(s=>row.querySelector(s).textContent.split(' · ').slice(1).join(' '));
    const department = row.closest('.tr-dept')?.querySelector('summary span') ?? heads.querySelector('h2');
    row.dataset.terms = (row.dataset.terms ?? '') + ' ' + [name(id), department.textContent, row.querySelector('p').textContent, ...titles].join(' ');
  }
  const comparison = compareRoles(groups, members, name, id => {
    if (canEdit() && !chosen.includes(id)) toggleRole(id);
  });
  const researchRoles=[...members.keys()].filter(id=>members.get(id).hasAttribute('data-research'))
    .sort((a,b)=>name(a).localeCompare(name(b)));
  const walk=crewWalk(members,name);
  let starter;
  let researchSeat;
  let previous=lead.value;
  let chosen=[];
  let wasSearching=false;
  let open=[];
  jobPicker(members,name,job=>{
    if(!canEdit())return;
    lead.value=job.lead;
    chosen=job.tasks.map(([id])=>id);
    preset.value='';
    updatePreset();
    starter={key:job.key,lead:job.lead,goal:job.goal,checks:job.test,tasks:new Map(job.tasks)};
    byId('team-example').hidden=false;
    byId('team-sample').textContent=job.goal+' '+job.test;
    paint(name(job.lead)+' will lead '+chosen.length+' people. Change the order or follow the handoff.');
    byId('team-tour').open=true;
    byId('team-brief').scrollIntoView({block:'start'});
    lead.focus({preventScroll:true});
  },orders);
  const fileCount=lineupFiles({
    people:members, leaders, name, limit,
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

  // Match public methods only, never the activity, provider or project
  // information that also appears on a live team profile.
  const deep=byId('team-deep'),index=new Map();
  let focused;
  function findLesson(row,matches){
    if(!index.has(row)){
      const terms=normalized(row.dataset.terms);
      const passages=[];
      for(const lesson of row.querySelectorAll('.tr-method')){
        const seat=lesson.querySelector('summary').textContent;
        const intro=terms+normalized(seat);
        for(const node of lesson.querySelectorAll('p,ol>li,dd,ul>li')){
          const text=node.firstElementChild?.tagName==='UL'||node.firstElementChild?.tagName==='P'
            ? node.firstChild.textContent : node.textContent;
          passages.push({node,lesson,text:text.trim().replace(/\s+/gu,' '),search:intro+normalized(text)});
        }
      }
      index.set(row,passages);
    }
    const match=index.get(row).find(part=>matches(part.search));
    if(!match)return false;
    const {lesson}=match;
    let button=row.querySelector('.tr-hit');
    if(!button){
      button=document.createElement('button');
      button.className='tr-hit';button.type='button';
    }
    lesson.before(button);
    button.hidden=false;
    button.textContent='Read match · '+(match.text.length>124?match.text.slice(0,120)+'…':match.text);
    button.onclick=()=>{
      focused?.removeAttribute('data-hit');
      focused=match.node;
      for(let node=focused.closest('details');node&&lesson.contains(node);node=node.parentElement.closest('details'))
        node.open=true;
      focused.dataset.hit='';
      focused.tabIndex=-1;
      focused.focus({preventScroll:true});
      focused.scrollIntoView({block:'center'});
    };
    return true;
  }
  deep.onchange=filter;
  function filter() {
    const value=query.value.trim();
    const matches=roleSearch(value);
    if(value && !wasSearching) open=sections.filter(group=>group.open);
    const show=row=>matches(row.dataset.terms);
    let total=0;
    focused?.removeAttribute('data-hit');
    for(const button of groups.querySelectorAll('.tr-hit'))button.hidden=true;
    const searchMethods=value&&deep.checked&&indexedSearch(value);
    const hidden=row=>!show(row)&&!(searchMethods&&findLesson(row,searchMethods));
    for(const row of members.values())row.hidden=hidden(row);
    heads.hidden=!heads.querySelector('[data-person]:not([hidden])');
    councils.hidden=hidden(councils);
    for (const group of sections) {
      const shown=group.querySelectorAll('[data-person]:not([hidden])').length;
      group.hidden=shown===0;
      if (shown) group.querySelector('[data-person]').hidden=false;
      group.querySelector('.tr-count').textContent=group.querySelectorAll('[data-person]:not([hidden])').length;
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
    comparison.sync();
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
    const button=event.target.closest('button[data-lead],button[data-add]');
    if(!button || !canEdit()) return;
    const id=button.closest('[data-person]').dataset.person;
    if(button.hasAttribute('data-lead')) return promote(id);
    toggleRole(id);
  });

  function toggleRole(id) {
    if(chosen.includes(id)) {
      chosen=chosen.filter(value=>value!==id);
      paint('Removed '+name(id)+'.');
    } else if (chosen.length<limit && id!==lead.value) {
      chosen.push(id);
      paint(name(id)+' will go '+(chosen.length===1?'first':'next')+'.');
    }
  }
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
  comparison.fromLink();
  return { paint, count:()=>chosen.length };
}
