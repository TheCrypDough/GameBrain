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

function status({done,total,state,held,retired}){
  if(done===total)return 'Replies ready';
  if(held)return 'Needs attention';
  if(state==='draft')return 'Awaiting approval';
  if(state==='paused')return 'Paused';
  if(retired)return 'Review changed permissions';
  return 'In queue';
}

function team(row,desk,base,e){
  const {lead,crew,title,position,work,plan,stamp,progress,issue,finished}=row;
  const link=base+'/workspace'+(work?'/'+work.id:'?stage='+desk.lineup.id+'.'+position);
  const tag=String(position).padStart(2,'0');
  const detail=`<a href="${link}">${work?'Open saved workflow':'Customize this step'}</a>`;
  const heading=`<div><span class="ws-counter">${tag}</span><h3>${e(title)}</h3></div>`;
  if(progress||finished||issue)return `<li class="pr-item" data-pr-stage="${position}">
    ${heading}
    <p>${issue?e(issue):finished?'Completed':`${status(progress)} · ${progress.done} of ${progress.total} tasks finished`}</p>
    <div class="ws-line">${progress?`<a class="ws-run" href="${base}/missions/${progress.id}">${progress.state==='draft'?'Review and approve':'View mission'} →</a>`:''}
      ${detail}
      ${progress?.done?`<a href="${link}#team-work">Read replies</a>`:''}</div>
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
    ${blocked?`<a href="${base}/providers">Check missing models →</a>`:''}
    <details><summary>Read the request and sharing details</summary>
      <p class="ws-pre" dir="auto">${e(row.message.question)}</p>
      ${lead?`<p data-pr-ordered>${plan.sequence?'The lead sees all assignments. Each person gets the shared brief and the connected fields you chose. A reply can repeat an earlier detail.':
        'The lead sees all assignments. Each specialist can build on the previous reply.'}</p>`:''}
      <p data-pr-separate>Each person gets the shared instructions and their assignment. The other replies stay separate.</p>
      <p class="ws-caption">${work?'Uses saved workflow '+work.version+'.':'Creates a private workflow using only the lineup request and standard assignments.'}
        Your decision notes stay private.</p>
    </details>
  </li>`;
}

export function producerContent(desk,base,e){
  const {lineup,rows,allowed,configured,mode,dispatch}=desk;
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
    <form method="post" data-pr-form="${lineup.id}" class="pr-room">
      <aside>
        <p class="ws-kicker">${active.length} with missions · ${left} to prepare</p>
        ${!left?`<h2>Check the results</h2><p>Read replies in each workflow. Record your decision or prepare another version from the lineup.</p>`:
        !allowed?`<h2>Set permissions</h2><p>Enable Plan for Local specialist conversations to start missions.</p>
          <a href="${base}/missions?agents=1#scope">Review crew permissions →</a>`:
        !configured?`<h2>Connect a text model</h2><a href="${base}/providers">Check your providers →</a>`:
        `<h2>Who should start?</h2>
          <p>Each selection gets its own mission. Teams work independently. Choose a later step after a reply if it needs a handoff.</p>
          <div class="pr-action">
            <p class="pr-tag">${review?'Mission approval':'Scoped YOLO'}</p>
            <p>${review?'Review and approve each mission before the team runs.':
              'Selected teams can start automatically. Check the recipients and requests before sending.'}</p>
            ${!dispatch?'<p>Dispatch is off on this host. Missions wait for a worker.</p>':''}
            <strong data-pr-count role="status">No steps selected</strong>
            <div data-pr-picks class="pr-picks"></div>
            <p data-pr-dest></p>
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
