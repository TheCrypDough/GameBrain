import {compareOptions} from './collect-page.mjs';
import {currentPicks} from './crew-desk.mjs';
import {optionSummary,preciseOptions,timingBox} from './precise-page.mjs';
import {specialistTeams,studioLeadership,findSpecialist} from '../specialist-roster.mjs';
import {approvalWording} from './claims.mjs';
import {sourceKey} from './handoff.mjs';
import {workflows} from './workflows.mjs';
import {briefLimit} from './suggest.mjs';

const stateNames={unstarted:'Not started',planned:'Plan ready',draft:'Needs approval',pending:'Queued or working',
  changed:'Decision changed',stopped:'Check mission',complete:'Finished',paused:'Paused',cancelled:'Cancelled'};
const departmentHeads=new Map(specialistTeams.flatMap(team=>[team.lead,...team.specialists].map(r=>[r.id,team.lead.id])));
const stuck=new Set(['draft','changed','stopped','paused']);
const answerCount=task=>task.answers.length;
const filter=tasks=>tasks.filter(t=>stuck.has(t.state)).length;
const label=id=>findSpecialist(id).name;

function answers({role,parts,mission},base,e){
  return `<div class="bd-answer">
    <div class="ws-line ws-between"><strong>${e(label(role))}</strong>
      <a href="${base}/missions/${mission}#task-${parts[0].task}">Source mission ↗</a></div>
    ${parts.map(part=>`<label>
      <input type="checkbox" value="${sourceKey(part)}" data-bd-pick="${e(part.author+' · '+part.label)}" data-bd-by="${departmentHeads.get(role)??''}">
      <span><b>${e(part.label)}${part.fixed?' · Fixed by you':''}</b><span dir="auto">${e(part.value)}</span>
      ${approvalWording(part.value)?'<small class="ws-claim">Check the approval wording in this proposal.</small>':''}</span>
    </label>`).join('')}
  </div>`;
}
function slot(t,base,e){
  const {source,mission,connected}=t;
  const path=source.workflow?base+'/workspace/'+source.workflow:
    '?open='+source.lineup+'#team-step-'+source.position;
  const people=t.answers.map(a=>label(a.role));
  return `<div class="bd-task" data-bd-task="${e([t.label,...people].join(' '))}" data-state="${t.state}"${stuck.has(t.state)?' data-alert':''}>
    <div class="ws-line ws-between"><a href="${path}">${e(t.label)}</a>
      <span>${e(stateNames[t.state]??'Open workflow')}</span></div>
    ${mission?`<div class="ws-line">
      <a href="${base}/missions/${mission}">Latest mission</a>
      ${connected?`<a href="${path}?room=${mission}">Team conversation →</a>`:''}
    </div>`:''}
    ${t.answers.some(a=>a.correction)?'<span class="ws-caption">Earlier answer questioned</span>':''}
    ${t.answers.length?`<details><summary>Read ${t.answers.length===1?'reply':t.answers.length+' replies'}<span data-bd-mark></span></summary>
      ${t.answers.map(a=>answers(a,base,e)).join('')}</details>`:''}
  </div>`;
}
function section({name,lineup,tasks},base,e){
  const replies=tasks.reduce((n,t)=>n+answerCount(t),0);
  const attention=filter(tasks);
  return `<details class="bd-dept" data-bd-group="${e(name)}">
    <summary>${e(name)} <span>${replies} ${replies===1?'reply':'replies'}${attention?' · '+attention+' to check':''}</span></summary>
    ${lineup?`<div class="ws-line"><a href="?room=${lineup}">Producer room →</a>
      <a href="?replies=${lineup}">Crew replies</a></div>`:''}
    ${tasks.map(t=>slot(t,base,e)).join('')}
  </details>`;
}

export function briefingDesk({crew,groups,study,unavailable},base,e){
  const people=crew.parts.flatMap(group=>group.steps.map(key=>key.slice(1)));
  const all=groups.flatMap(g=>g.tasks),attention=filter(all);
  const count=all.reduce((n,t)=>n+answerCount(t),0);
  const matching=currentPicks({crew,groups});
  const editor=study?base+'/workspace/'+study.source+'/'+study.editor+'?pair='+crew.id:'';
  const options=roles=>roles.map(id=>`<option value="${id}">${e(label(id))}</option>`).join('');
  const others=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])]
    .map(r=>r.id).filter(id=>!people.includes(id));
  return `<section class="sc-desk bd-desk" data-bd="${crew.id}">
    <div class="ws-line ws-between"><a href="?crew=${crew.id}">← ${e(crew.title)}</a>
      <a href="?call=${crew.id}">Studio call →</a>
      <a href="?leads=${crew.id}">Lead reviews →</a>
      <a href="?connect=${crew.id}">Plan a collaboration →</a></div>
    <h1>Crew desk</h1>
    <p>${people.length} people · ${count} specialist ${count===1?'reply':'replies'} · ${attention} to check</p>
    ${unavailable?'<p class="ws-caption">The original comparison needs review. Editor links are paused.</p>':''}
    ${editor?`<div class="ws-line"><a href="${editor}">Open both versions in the editor →</a>
      <span class="ws-caption">Crew members see text only. Check visual and gameplay claims in the editor.</span></div>`:''}
    ${all.flatMap(t=>t.answers).filter(a=>a.correction).map(a=>`<div class="ws-line">
      <span>${e(label(a.role))} · Earlier answer questioned</span>
      <a href="${base}/workspace/${a.correction}">Open correction →</a></div>`).join('')}
    ${matching.length?compareOptions(matching,base,e,editor,study?.proof):optionSummary(crew.options,e)}
    <div class="bd-grid">
      <div class="bd-main">
        <div class="sc-find">
          <label>Search teams and replies<input type="search" data-bd-search placeholder="Camera, costume, testing…" autocomplete="off"></label>
          <label>Show<select data-bd-filter><option value="all">All work</option>
            <option value="replies">With replies</option><option value="check">To check</option>
            <option value="fresh">Not started</option></select></label>
        </div>
        <p class="ws-caption">Latest structured response per person in each current assignment, plus eight recent collaborations. Earlier versions stay in Workspace.</p>
        <a data-bd-jump href="#brief-crew">Review selection ↓</a>
        <p data-bd-empty hidden>No matching work. Clear the search or show all work.</p>
        ${groups.map(g=>section(g,base,e)).join('')}
      </div>
      <form id="brief-crew" data-bd-form>
        <h2>Bring the work together</h2>
        <p role="status" data-bd-count>Choose up to six details from different speakers.</p>
        <div data-bd-lines></div>
        <label>Ask<select data-bd-to>
          <option value="meeting">Studio leadership</option>
          <optgroup label="On your crew">${options(people)}</optgroup>
          <optgroup label="Invite another specialist">${options(others)}</optgroup>
        </select></label>
        <label data-bd-kind hidden>Response<select data-bd-wish>
          <option value="work">Make a proposal</option>${preciseOptions()}
        </select></label>
        ${timingBox()}
        <details data-bd-invite>
          <summary>Choose departments and a next step</summary>
          <label class="bd-check"><input type="checkbox" data-bd-all> All department heads</label>
          <p class="ws-caption">Or choose one to three. The Project Lead, Creative Director, Producer and Main studio agent join every meeting.</p>
          ${specialistTeams.map(team=>`<label class="bd-check"><input type="checkbox" data-bd-head="${team.lead.id}">${e(team.name)}</label>`).join('')}
          <label>Next step<select data-bd-target><option value="">Suggest from my question</option>
            ${[...workflows.values()].filter(w=>w.key!=='meeting').map(w=>`<option value="${w.key}">${e(w.title)}</option>`).join('')}
          </select></label>
        </details>
        <p data-bd-heads class="ws-caption"></p>
        <label>Question<textarea rows="4" maxlength="${briefLimit}" data-bd-question required placeholder="What should change, who should do it and how will we check it?"></textarea></label>
        <button type="submit" data-bd-preview disabled>Preview brief →</button>
        <div class="bd-confirm" data-bd-result hidden>
          <strong data-bd-title></strong><p data-bd-recipients></p>
          <p class="ws-caption">Everyone listed can receive these details. Check for private material.</p>
          <pre class="ws-pre" data-bd-message></pre><p data-bd-size></p>
          <label class="bd-check"><input type="checkbox" data-bd-add> Include guests for this request only</label>
          <button type="button" class="ws-main" data-bd-save disabled>Save for review</button>
        </div>
        <p role="alert" data-bd-error></p>
        <p class="ws-caption">Saving opens a private workflow. Review models and mission settings there before sending.</p>
      </form>
    </div>
  </section>`;
}
