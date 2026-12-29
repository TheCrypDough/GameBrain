import {incoming} from './sequence.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {localDefaultName,specialistModelName} from '../subscriptions/page.mjs';

function member(person,base,e,lead=false){
  const {role,name,model,defaultModel,online,missing}=person;
  const label=model?specialistModelName(model):missing?'Choose a model':localDefaultName(defaultModel);
  return `<li ${lead?'data-pr-lead':''} ${online?'data-pr-online':''}>
    <a href="${base}/team/${role}">${e(name)}${lead?' · Lead':''}</a>
    <span>${e(label)}${missing?' · unavailable':''}</span></li>`;
}

function people(row,base,e){
  const {lead,crew,position}=row;
  const together=[lead,...crew].filter(Boolean);
  // Only group a shared local default. Two explicit choices can have
  // identical names and still be distinct pinned accounts.
  const shared=together.length>1&&together.every(r=>!r.model&&!r.missing);
  return `<div class="pr-members">
    ${shared?`<p class="ws-caption">All · ${e(localDefaultName(together[0].defaultModel))}</p>`:''}
    <ul aria-label="Assignments for step ${position}" ${shared?'class="pr-shared"':''}>${lead?member(lead,base,e,true):''}${crew.map(m=>member(m,base,e)).join('')}</ul>
  </div>`;
}

function passOptions(row,e){
  return `<div data-pr-exports="${e(JSON.stringify(row.options.map(({role,field,author,label})=>({role,field,author,label}))))}" hidden></div>
    ${!row.receive||row.position===1?'':`<div class="pr-after" data-pr-connect hidden>
      <label>Start step ${row.position}
        <select data-pr-after><option value="">Independently</option></select>
      </label>
      <div data-pr-pass hidden>
        <p>${row.plan.locks?'A new version will keep your assignments and fixed choices. ':row.work?'A new version will keep your assignments. ':''}Share these answers with everyone in this step. Choose up to three. They stay proposals unless already fixed by you.</p>
        <div data-pr-fields></div>
        <p data-pr-problem role="alert"></p>
      </div>
    </div>`}`;
}


function preview({advice,rows},e){
  if(!advice?.links)return '';
  const number=n=>String(n).padStart(2,'0');
  const levels=[0];
  const pieces=rows.map(({title,crew,lead,position},index)=>{
    const pass=advice.links[index-1];
    const from=pass&&rows[pass.position-1];
    if(from)levels.push(levels[from.position-1]+1);
    const fields=pass?.fields.map(({role,field})=>from.options.find(o=>o.role===role&&o.field===field));
    const incoming=fields?`<div class="pr-source">
      <span>After <a href="#assignment-${from.position}">${number(from.position)} · ${e(from.title)}</a></span>
      <b>${e(fields[0].author)}</b>
      <span>${fields.map(o=>e(o.label)).join(' · ')}</span>
    </div>`:`<div class="pr-source"><b>Begin here</b><span>The shared request</span></div>`;
    return `<li data-pr-edge="${position}">
      <div class="pr-recipient"><a href="#assignment-${position}"><span>${number(position)}</span>${e(title)}</a>
        <small>${lead?e(lead.name)+' · '+crew.length+' contributors':'Individual assignment'}</small></div>
      ${incoming}
    </li>`;
  });
  const width=Math.max(...levels)+1;
  const total=advice.links.reduce((n,r)=>n+r.fields.length,0);
  return `<details class="pr-trace" data-pr-trace>
    <summary>Proposed handoffs <span>${rows.length} steps · ${total} answers</span></summary>
    <p>Each team gets the brief and the answers listed below.${width<rows.length?' Teams waiting on the same step can work in parallel.':''}
      Select a step to see everyone involved. These suggestions stay here until you choose what to send.</p>
    <ol>${pieces.join('')}</ol>
  </details>`;
}

function recommendation(desk,e){
  const {advice,rows,allowed,configured}=desk;
  if(!advice)return '';
  const ready=allowed&&configured&&advice.links&&rows.every(r=>!r.crew.some(m=>m.missing)&&!(r.plan.sequence&&r.lead.missing));
  const editable=rows.every(r=>r.stamp);
  return `<section class="pr-advice">
    <h2>${editable?'What to watch for':'Check the result'}</h2>
    <p>${e(advice.why)}</p>
    ${ready?`<button type="button" data-pr-recommend="${e(JSON.stringify(advice.links))}">Suggest handoffs</button>
      <button type="button" data-pr-clear hidden>Clear selections</button>`:
      editable&&!advice.links?'<p class="ws-caption">Your edited assignments need a custom choice. Check the space and available answers in each step.</p>':''}
  </section>`;
}

function team(row,desk,base,e){
  const {lead,crew,title,position,work,plan,stamp,progress,issue,finished}=row;
  const link=base+'/workspace'+(work?'/'+work.id:'?stage='+desk.lineup.id+'.'+position);
  const tag=String(position).padStart(2,'0');
  const detail=`<a href="${link}">${work?'Open saved workflow':'Customize this step'}</a>`;
  const heading=`<div><span class="ws-counter">${tag}</span><h3>${e(title)}</h3></div>`;
  if(progress||row.transfer)return `<li class="pr-item" data-pr-stage="${position}">
    ${heading}<div data-pr-activity>
      ${progress?`<a href="${base}/missions/${progress.id}">View mission →</a>`:'<p>Pending handoff</p>'}
      ${detail}
    </div>
  </li>`;
  if(finished||issue)return `<li class="pr-item" data-pr-stage="${position}">
    ${heading}<p>${issue?e(issue):'Completed'}</p>${detail}
  </li>`;
  const separate=!lead||lead.missing&&!plan.sequence;
  const blocked=crew.some(m=>m.missing)||lead?.missing&&plan.sequence;
  const available=desk.allowed&&desk.configured&&!blocked;
  return `<li class="pr-item" id="assignment-${position}" data-pr-stage="${position}" data-pr-stamp="${stamp}">
    <label class="pr-choose">
      <input type="checkbox" data-pr-pick ${available?'':'disabled'}>
      <span class="ws-counter">${tag}</span><strong>${e(title)}</strong>
    </label>
    <p>${e(lead?plan.goal:plan.jobs[0][1])}</p>
    <div class="ws-line ws-between">
      ${lead&&!plan.sequence?`<select aria-label="How to ask team ${position}" data-pr-method>
        <option value="ordered"${lead.missing?' disabled':''}>Lead the team in order</option>
        <option value="separate"${separate?' selected':''}>Ask separately without a lead</option>
      </select>`:`<span class="pr-tag">${lead?'Connected handoff':'Individual assignment'}</span>`}
      ${detail}
    </div>
    ${people(row,base,e)}
    ${plan.sequence?`<details data-pr-handoffs>
      <summary>Who receives what inside this team</summary>
      <dl>${plan.sequence.map(seat=>`<dt>${e(findSpecialist(seat.id).name)}</dt><dd>${e(incoming(seat))}</dd>`).join('')}</dl>
      <p class="ws-caption">Everyone gets the brief and any answers shared from the previous step. Inside this team, only the fields shown above pass between contributors.</p>
    </details>`:''}
    ${passOptions(row,e)}
    ${blocked?`<a href="${base}/providers">Check missing models →</a>`:''}
    <details><summary>Read the request and sharing details</summary>
      <p class="ws-pre" dir="auto">${e(row.message.question)}</p>
      ${lead?`<p data-pr-ordered>${plan.sequence?'The lead sees all assignments. Each person gets the shared brief and the connected fields you chose. A reply can repeat an earlier detail.':
        'The lead sees all assignments. Each specialist can build on the previous reply.'}</p>`:''}
      <p data-pr-separate>Each person gets the shared instructions and their assignment. The other replies stay separate.</p>
      <p class="ws-caption">${work?'Uses the assignments in workflow '+work.version+'. A linked step adds your selected answers.':'Creates a private workflow with your lineup request, standard assignments and any answers you select above.'}
        Your decision notes stay private.</p>
    </details>
  </li>`;
}

export function producerContent(desk,base,e){
  const {lineup,rows,allowed,configured,mode,dispatch,pulse}=desk;
  const left=rows.filter(entry=>entry.stamp).length;
  const active=rows.filter(entry=>entry.progress);
  const review=mode==='mission';
  return `<section class="ln-view">
    <a href="${base}/workspace/lineups?open=${lineup.id}">← ${e(lineup.title)}</a>
    <div class="ws-line ws-between">
      <h1>Producer room</h1>
      <div class="ws-line"><a href="${base}/providers">Models</a>
        ${active.length?`<a class="ws-main" data-pr-replies href="?replies=${lineup.id}">Crew replies →</a>`:''}
        <a href="${base}/missions">Missions</a><a data-pr-refresh href="?room=${lineup.id}">Refresh</a></div>
    </div>
    <p class="ws-pre" dir="auto">${e(lineup.brief)}</p>
    ${preview(desk,e)}
    <form method="post" data-pr-form="${lineup.id}" class="pr-room">
      <aside>
        <p data-pr-alert role="alert"></p>
        ${pulse.steps.length?`<section data-pr-watch="${e(JSON.stringify(pulse))}" ${dispatch?'data-pr-worker':''} aria-label="Mission progress">
          <h2 data-pr-now role="status"></h2>
          <p class="ws-caption" data-pr-connection></p>
          <div class="ws-line">
            <button type="button" data-pr-follow>Pause updates</button>
            <button type="button" data-pr-update>Check now</button>
          </div>
        </section>`:''}
        <div data-pr-groups></div>
        ${recommendation(desk,e)}
        <p class="ws-kicker"><span data-pr-missions>${active.length} ${active.length===1?'mission':'missions'}</span> · ${left} to prepare</p>
        ${!left?`<div data-pr-waiting${desk.batches.length?'':' hidden'}>
          <h2>Follow the handoffs</h2><p>Each team gets only the answers you chose from the earlier mission. Check for new drafts below.</p></div>
          <div data-pr-results${desk.batches.length?' hidden':''}>
          <h2>Check the work</h2><p>Open a finished step in its editor. Check the proposals before saving.</p></div>`:
        !allowed?`<h2>Set permissions</h2><p>Enable Plan for Local specialist conversations to start missions.</p>
          <a href="${base}/missions?agents=1#scope">Review crew permissions →</a>`:
        !configured?`<h2>Connect a text model</h2><a href="${base}/providers">Check your providers →</a>`:
        `<h2>Who should start?</h2>
          <p>Run steps independently or wait for selected answers from an earlier step.</p>
          <div class="pr-action">
            <p class="pr-tag">${review?'Mission approval':'Scoped YOLO'}</p>
            <p>${review?'Review and approve each mission before the team runs.':
              'Selected teams can start automatically. Check the recipients and requests before sending.'}</p>
            ${!dispatch?'<p>Dispatch is off on this host. Missions wait for a worker.</p>':''}
            <strong data-pr-count role="status">No steps selected</strong>
            <div data-pr-picks class="pr-picks"></div>
            <p data-pr-dest></p>
            <div data-pr-linked aria-live="polite"></div>
            <button class="ws-main" disabled data-pr-send>${review?'Create draft missions':'Queue selected missions'} →</button>
            <p role="alert" data-pr-error></p>
          </div>`}
        <p class="ws-caption">These are planning requests. You decide which proposals to keep and when to release.</p>
        <button type="button" data-pr-jump>Go to steps ↓</button>
      </aside>
      <div>
        <h2 data-pr-heading tabindex="-1">Assignments</h2>
        <ol>${rows.map(row=>team(row,desk,base,e)).join('')}</ol>
        ${allowed&&configured&&left?'<button type="button" data-pr-return>Review selections ↑</button>':''}
      </div>
    </form>
  </section>`;
}
