import {responseNames} from './order-file.mjs';
import {incoming} from './sequence.mjs';
import {patternLink,keepPattern} from './pattern-page.mjs';
import {passage} from './handoff.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {tripPanel} from '../landscape/trip-page.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {matchBrief} from '../crew-vocabulary.mjs';
import {localDefaultName,specialistModelName} from '../subscriptions/page.mjs';

function member(person,base,e,job,lead=false){
  const {role,name,model,defaultModel,online,missing}=person;
  const label=model?specialistModelName(model):missing?'Choose a model':localDefaultName(defaultModel);
  return `<li ${lead?'data-pr-lead':''} ${online?'data-pr-online':''} tabindex="-1"
      data-pr-role="${e(role)}" data-pr-name="${e(name)}" data-pr-job="${e(job)}">
    <a href="${base}/team/${role}">${e(name)}${lead?' · Lead':''}</a>
    <span>${e(label)}${missing?' · unavailable':''}</span></li>`;
}

function people(row,base,e){
  const {lead,crew,position}=row;
  const jobs=new Map(row.plan.jobs);
  const together=[lead,...crew].filter(Boolean);
  // Only group a shared local default. Two explicit choices can have
  // identical names and still be distinct pinned accounts.
  const shared=together.length>1&&together.every(r=>!r.model&&!r.missing);
  return `<div class="pr-members">
    ${shared?`<p class="ws-caption">All · ${e(localDefaultName(together[0].defaultModel))}</p>`:''}
    <ul aria-label="Assignments for step ${position}" ${shared?'class="pr-shared"':''}>
      ${lead?member(lead,base,e,'Lead this step. '+row.plan.goal,true):''}
      ${crew.map(m=>member(m,base,e,jobs.get(m.role))).join('')}</ul>
  </div>`;
}

function passOptions(row,e){
  const cost=item=>1+passage({...item,fixed:true,value:'x'.repeat(item.max)}).length;
  return `<div data-pr-exports="${e(JSON.stringify(row.options.map(({role,field,author,label,max})=>({role,field,author,label,cost:cost({author,label,max})}))))}" hidden></div>
    ${!row.receive||row.position===1?'':`<div class="pr-after" data-pr-connect data-pr-space="${specialistMessageLimit-row.message.question.length}" hidden>
      <label>Start step ${row.position}
        <select data-pr-after><option value="">Independently</option></select>
      </label>
      <div data-pr-pass hidden>
        <p>${row.plan.locks?'A new version will keep your assignments and fixed choices. ':row.work?'A new version will keep your assignments. ':''}Share these answers with everyone in this step. Choose up to three per source, six in total. They stay proposals unless already fixed by you.</p>
        <div data-pr-fields></div>
        <label class="ho-check"><input type="checkbox" data-pr-review>
          <span>Let me review these answers before step ${row.position}
            <small>Pause this handoff even in automatic mode. Other ready steps can continue.</small>
          </span></label>
        <p data-pr-problem role="alert"></p>
      </div>
    </div>`}`;
}


function preview({advice,rows},e){
  if(!advice?.links)return '';
  const number=n=>String(n).padStart(2,'0');
  const levels=[0];
  const pieces=rows.map(({title,crew,lead,position,response},index)=>{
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
        <small>${lead?e(lead.name)+' · '+crew.length+' contributors':responseNames[response]??'Individual assignment'}</small></div>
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

function comparisons({advice,rows,configured,allowed},e){
  const steps=advice.compare;
  const active=allowed&&configured&&rows.every(row=>row.crew.every(person=>!person.missing));
  const links=steps.map(({position,sources})=>({position,after:{sources}}));
  return `<section class="pr-advice" data-pr-comparison>
    <h2>Compare recommendations</h2>
    <p>Each review starts separately. The following assignments can wait for their named sources.</p>
    ${steps.map(step=>`<details><summary>${step.position} · ${e(step.recipient)} · ${step.sources.length} answers</summary>
      <p class="ws-pre">${e(step.reads.join('\n'))}</p></details>`).join('')}
    ${active?`<button type="button" data-pr-recommend="${e(JSON.stringify(links))}" data-pr-combine>Connect all reviews</button>
      <button type="button" data-pr-clear hidden>Clear selections</button>
      <p class="ws-caption">Check the selected handoffs before sending. Starting a review alone leaves it out of this connected run.</p>`:
      '<p class="ws-caption">Check planning permissions and each model before connecting these steps.</p>'}
  </section>`;
}

function together({lineup,combined,rows,configured,allowed},e){
  if(!combined)return '';
  const {steps,joins,why,links,needsSpace,limit,bottleneck}=combined;
  const ready=allowed&&configured&&rows.every(r=>!r.crew.some(m=>m.missing)&&!(r.plan.sequence&&r.lead.missing));
  const label=n=>String(n).padStart(2,'0');
  const render=({title,position,groups})=>{
    const step='<a href="#assignment-'+position+'">'+label(position)+' · '+e(title)+'</a>';
    const incoming=groups.map(g=>`<li><a href="#assignment-${g.position}">${label(g.position)} · ${e(g.fields[0].author)}</a>
      <span>${g.fields.map(f=>e(f.label)).join(' · ')}</span></li>`).join('');
    return `<li class="pr-weave-step" data-pr-together="${position}">
      <div>${step}<small>${!groups.length?'Can start immediately':groups.length===1?'Waits for one step':'Combines '+groups.length+' steps'}</small></div>
      ${incoming?`<ul>${incoming}</ul>`:'<span>Starts with your brief</span>'}</li>`;
  };
  return `<details class="pr-weave" data-pr-weave${combined.pair?' open data-pr-round':''}>
      <summary>${combined.pair?'Draft, review, revise':'Bring the teams together'} <span>${needsSpace?'Needs a shorter brief':joins+(joins===1?' step combines':' steps combine')+' earlier answers'}</span></summary>
      ${needsSpace?`<p data-pr-shorter>Step ${bottleneck} needs room for every answer. Try a request of at most ${limit} characters.
        <a href="?copy=${lineup.id}">Shorten a fresh copy</a> or pick fewer fields below. Your original stays here.</p>`:''}
      <p>${e(why)}</p>
      <p class="ws-caption">Each step receives your brief and the fields listed here. It waits for every source. You can change the selections before sending.</p>
      <ol>${steps.map(render).join('')}</ol>
      ${needsSpace?'':ready?`<button class="ws-main" type="button" data-pr-join="${e(JSON.stringify(links))}">Use these handoffs</button>
        <small data-pr-already hidden>To try this plan, clear the current selections first.</small>`:
        '<p class="ws-caption">Review permissions and models to use this plan.</p>'}
    </details>`;
}

function recommendation(desk,e){
  const {advice,rows,allowed,configured}=desk;
  if(!advice)return '';
  if(advice.compare)return comparisons(desk,e);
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

function inside(row,e){
  const saved=row.plan.sequence;
  const seats=saved??row.connected?.sequence;
  if(!seats)return '';
  const count=seats.reduce((n,r)=>n+r.read.length,0);
  const label=saved?'Who receives what inside this team':'Preview specialist handoffs';
  return `<details data-pr-handoffs data-pr-fields-total="${count}">
    <summary><span data-pr-flow>${label}</span> · ${count} fields</summary>
    <p class="ws-caption">The lead sees all assignments. These specialists get the shared brief and anything sent from an earlier step. A reply can quote an earlier answer.</p>
    <dl>${seats.map((seat,i)=>{
      const reason=row.connected?.why[i-1];
      return `<dt>${e(findSpecialist(seat.id).name)}</dt>
        <dd>${seat.read.length?e(incoming(seat)):'Starts with the brief and the lead’s direction'}
          ${reason?`<small>${e(reason)}</small>`:''}
        </dd>`;
    }).join('')}</dl>
  </details>`;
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
  return `<li class="pr-item" id="assignment-${position}" data-pr-stage="${position}" data-pr-stamp="${stamp}"${row.connected?` data-pr-alternate="${row.connected.stamp}"`:''}>
    <label class="pr-choose">
      <input type="checkbox" data-pr-pick ${available?'':'disabled'}>
      <span class="ws-counter">${tag}</span><strong>${e(title)}</strong>
    </label>
    <p>${e(lead?plan.goal:plan.jobs[0][1])}</p>
    ${row.direction&&!work?`<p class="ws-pre" dir="auto" data-lb-current><strong>For this step</strong> · ${e(row.direction)}</p>`:''}
    <div class="ws-line ws-between">
      ${lead&&!plan.sequence?`<select aria-label="How to ask team ${position}" data-pr-method>
        <option value="ordered"${lead.missing?' disabled':''}>Lead the team in order</option>
        ${row.connected?`<option value="connected"${lead.missing?' disabled':''}>Pass named fields between specialists</option>`:''}
        <option value="separate"${separate?' selected':''}>Ask separately without a lead</option>
      </select>`:`<span class="pr-tag">${lead?'Connected handoff':responseNames[row.response]??'Individual assignment'}</span>`}
      ${detail}
    </div>
    ${people(row,base,e)}
    ${inside(row,e)}
    ${passOptions(row,e)}
    ${blocked?`<a href="${base}/providers">Check missing models →</a>`:''}
    <details><summary>Read the request and sharing details</summary>
      <p class="ws-pre" dir="auto">${e(row.message.question)}</p>
      ${lead?`<p data-pr-ordered>${plan.sequence?'The lead sees all assignments. Each person gets the shared brief and the connected fields you chose. A reply can repeat an earlier detail.':
        'The lead sees all assignments. Each specialist can build on the previous reply.'}</p>`:''}
      ${row.connected?'<p data-pr-specific hidden>The lead sees all assignments. See the named fields above for exactly which answers each specialist receives.</p>':''}
      <p data-pr-separate>Each person gets the shared instructions and their assignment. The other replies stay separate.</p>
      <p class="ws-caption">${work?'Uses the assignments in workflow '+work.version+'. A linked step adds your selected answers.':'Creates a private workflow with your lineup request, standard assignments and any answers you select above.'}
        Your decision notes stay private.</p>
    </details>
  </li>`;
}

function sceneOptions(desk,base,e){
  const entries=desk.rows.filter(row=>row.key==='characters'||row.key==='companion'&&
    desk.rows.some(earlier=>earlier.key==='characters'&&earlier.position<row.position));
  if(!entries.length)return '';
  const choices=[...entries].sort((a,b)=>Number(b.key==='companion')-Number(a.key==='companion'));
  return `<section class="pr-cast" data-cast-run="${base}" aria-label="Try the character replies">
    <h2>Play the crew’s scene</h2>
    <p>After the character team finishes, try the conversation on the starter island. For crew-directed behavior, pass the same choice and return line to the companion team.</p>
    <div class="ws-line">
      <label>Rehearse
        <select data-cr-source>${choices.map(row=>`<option value="${desk.lineup.id}.${row.position}">Step ${row.position} · ${row.key==='characters'?'Conversation with standard behavior':'Conversation and companion team'}</option>`).join('')}</select>
      </label>
      <button type="button" data-cr-try class="ws-run">Try scene</button>
    </div>
    <p role="status" data-cr-report></p>
    <div data-cr-review hidden>
      <h3 dir="auto" data-cr-heading></h3>
      <p data-cr-credit></p>
      <details><summary>Character and private notes</summary><div data-cr-card></div></details>
      <details><summary>Behavior in play</summary><div data-cr-rules></div></details>
      <p>Save these replies as a private character card and visit. The island opens for editing. No landscape version or release is created.</p>
      <button type="button" class="ws-main" data-cr-save disabled>Save visit and open Landscape →</button>
    </div>
    ${tripPanel(e,null,true)}
  </section>`;
}

export function producerContent(desk,base,e){
  const {lineup,rows,allowed,configured,mode,dispatch,pulse}=desk;
  const left=rows.filter(entry=>entry.stamp).length;
  const active=rows.filter(entry=>entry.progress);
  const review=mode==='mission';
  return `<section class="ln-view">
    <a href="${base}/workspace/lineups?open=${lineup.id}">← ${e(lineup.title)}</a>
    ${desk.parent?`<div class="ws-line"><a href="?crew=${desk.parent.id}">All departments · ${e(desk.parent.title)}</a>
        <a href="?desk=${desk.parent.id}">Crew desk</a><a href="?leads=${desk.parent.id}">Lead reviews</a></div>`:''}
    <div class="ws-line ws-between">
      <h1>Producer room</h1>
      <div class="ws-line"><a href="${base}/providers">Models</a>
        ${active.length?`<a class="ws-main" data-pr-replies href="?replies=${lineup.id}">Crew replies →</a>`:''}
        <a href="?patterns=1">My workflows</a>
        <a class="ws-run" data-ln-editors href="?editors=${lineup.id}">Open editors</a>
        <a href="${base}/missions">Missions</a><a data-pr-refresh href="?room=${lineup.id}">Refresh</a></div>
    </div>
    <p class="ws-pre" dir="auto">${e(lineup.brief)}</p>
    <details class="pr-person" data-pr-person hidden>
      <summary>Follow a specialist through open assignments</summary>
      <label>Team member<select><option value="">Choose a person</option></select></label>
      <p class="ws-caption" role="status"></p>
      <ol></ol>
      <p class="ws-caption">These links show the current plan. Select a whole step below to include its team.</p>
    </details>
    ${(desk.parent?.reviews??matchBrief(lineup.brief).reviews).length?`<p class="ws-caption" data-pr-council>Two independent judges and the Improvement Council can compare selected replies.
      ${active.length?`<a href="?replies=${lineup.id}">Choose what to review →</a>`:'Open Crew replies when your first draft arrives.'}</p>`:''}
    ${sceneOptions(desk,base,e)}
    ${preview(desk,e)}
    ${patternLink(desk,e)}
    <form method="post" id="pattern-save"></form>
    <form method="post" data-pr-form="${lineup.id}" class="pr-room">
      ${together(desk,e)}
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
        ${desk.combined&&!desk.advice?.links?'<button type="button" data-pr-clear hidden>Clear selections</button>':''}
        <p class="ws-kicker"><span data-pr-missions>${active.length} ${active.length===1?'mission':'missions'}</span> · ${left} to prepare</p>
        ${!left?`<div data-pr-waiting${desk.batches.length?'':' hidden'}>
          <h2>Follow the handoffs</h2><p>Each team gets only the answers you chose from earlier missions. Check for new drafts below.</p></div>
          <div data-pr-results${desk.batches.length?' hidden':''}>
          <h2>Check the work</h2><p>Open a finished step in its editor. Check the proposals before saving.</p></div>`:
        !allowed?`<h2>Set permissions</h2><p>Enable Plan for Local specialist conversations to start missions.</p>
          <a href="${base}/missions?agents=1#scope">Review crew permissions →</a>`:
        !configured?`<h2>Connect a text model</h2><a href="${base}/providers">Check your providers →</a>`:
        `<h2>Who should start?</h2>
          <p>Run steps independently or wait for selected answers. Choose two earlier steps to combine their work in a later request.</p>
          <div class="pr-action">
            <p class="pr-tag">${review?'Mission approval':'Scoped YOLO'}</p>
            <p>${review?'Review and approve each mission before the team runs.':
              'Selected teams can start automatically. Check the recipients and requests before sending.'}</p>
            ${!dispatch?'<p>Dispatch is off on this host. Missions wait for a worker.</p>':''}
            <strong data-pr-count role="status">No steps selected</strong>
            ${rows.some(r=>r.connected)?`<div data-pr-inner hidden>
              <p data-pr-inventory></p>
              <button type="button" data-pr-apply>Use specialist handoffs</button>
              <button type="button" data-pr-revert hidden>Restore team order</button>
            </div>`:''}
            <div data-pr-picks class="pr-picks"></div>
            <p data-pr-dest></p>
            <div data-pr-linked aria-live="polite"></div>
            ${keepPattern()}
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
