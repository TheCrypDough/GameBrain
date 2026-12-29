import {optionSummary} from './precise-page.mjs';
import {localDefaultName,specialistModelName} from '../subscriptions/page.mjs';
import {promised} from './deliverable.mjs';
import {craftId} from './crafts/index.mjs';
import {comparisonPractice} from './contribution.mjs';
import {findSpecialist} from '../specialist-roster.mjs';

function status(job,base,e){
  const {progress:p,workflow,issue}=job;
  if(p){
    const state=p.retired?'Prior permissions':p.held?'Needs attention':
      p.done===p.total?'Reply ready':p.state==='draft'?'Review draft':p.state;
    return `<a data-dc-mission href="${base}/missions/${p.id}">${e(state)} →</a>`;
  }
  if(workflow)return `<a href="${base}/workspace/${workflow}">${e(issue)} →</a>`;
  return issue?`<span>${e(issue)}</span>`:'';
}

function assignment(job,enabled,base,e,compare){
  const {index,name,person,role,stamp,lead,question,duty}=job;
  const online=person?.online;
  const model=person?.model?specialistModelName(person.model):person&&!person.missing?localDefaultName(person.defaultModel):'';
  const selectable=enabled&&stamp;
  const practice=compare&&comparisonPractice(findSpecialist(role));
  return `<li data-dc-job="${index}" data-dc-step="${job.position}" data-dc-name="${e(name)}" data-dc-model="${e(model)}"
      ${lead?'data-dc-lead':''} ${online?'data-dc-online':''} ${job.progress?'data-dc-started':''}>
    <div class="dc-top">
      <label>
        <input type="checkbox" data-dc-pick value="${stamp??''}" ${selectable?'':'disabled'}>
        <span><strong>${e(name)}</strong>${lead?' <small>Lead</small>':''}</span>
      </label>
      <div>${model?`<span class="${online?'dc-cloud':'dc-local'}">${e(model)}</span>`:''}${status(job,base,e)}</div>
    </div>
    <p>${practice?e(practice.areas.join(' · ')):e(promised(craftId(role)))}</p>
    ${question?`<details><summary>Assignment &amp; request</summary>
      ${practice?`<p data-dc-practice><strong>Specialty</strong> ${e(practice.practice)}</p>
        <p><strong>Example check</strong> ${e(practice.example)}</p>`:''}
      <p>${e(duty)}</p><p class="ws-pre" dir="auto">${e(question)}</p>
      <a href="${base}/team/${role}" target="_blank" rel="noopener">View ${e(name)} skills in a new tab ↗</a>
    </details>`:''}
  </li>`;
}

export function callContent(desk,base,e){
  const {crew,groups,configured,allowed,mode,dispatch}=desk;
  const jobs=groups.flatMap(g=>g.jobs);
  const remaining=jobs.filter(j=>j.stamp).length;
  const active=jobs.filter(j=>j.progress).length;
  const ready=allowed&&configured&&remaining>0;
  const review=mode==='mission';
  return `<form method="post" autocomplete="off" class="sc-desk dc-call" data-dc="${crew.id}" data-dc-mode="${e(mode??'')}">
    <nav class="ws-line ws-between"><a href="?crew=${crew.id}">← ${e(crew.title)}</a>
      <div class="ws-line"><a href="${base}/providers" target="_blank" rel="noopener" aria-label="Open models in a new tab">Models ↗</a>
        <a href="?call=${crew.id}">Refresh</a><a href="?desk=${crew.id}">Crew desk →</a></div>
    </nav>
    <div><p class="ws-kicker">${jobs.length} assignments · ${groups.length} ${groups.length===1?'group':'groups'}</p>
      <h1>Studio call</h1>
      <p>${crew.options?'Each specialist weighs the same alternatives independently. Read their reasons together in Crew desk.':'Ask across departments. Each specialist gets the same brief and returns their own proposal.'}</p></div>
    <p class="sc-brief" data-dc-brief dir="auto">${e(crew.brief)}</p>
    ${optionSummary(crew.options,e)}
    <p role="status" data-dc-restored hidden></p>
    <div class="dc-layout">
      <aside tabindex="-1" data-dc-review>
        ${active?`<div class="dc-follow"><b>${active} of ${jobs.length} have missions</b>
          <p>${jobs.filter(j=>j.progress?.state==='draft').length} drafts · ${jobs.filter(j=>j.progress&&j.progress.done===j.progress.total).length} replies</p>
          <a href="?desk=${crew.id}">Compare answers and choose a handoff →</a>
          <a href="?leads=${crew.id}">Review with department leads →</a></div>`:''}
        ${!allowed?`<p>Allow specialists to plan in this project.</p><a href="${base}/missions?agents=1#scope">Review permissions →</a>`:
          !configured?`<p>Choose a text model for this project.</p><a href="${base}/providers">Set up a provider →</a>`:
          !remaining?`<p>No fresh assignments left. Check existing work or ask a new question.</p>
            <a href="?staff=${crew.id}">Restaff a copy →</a>`:
          `<div class="ws-line ws-between"><h2 tabindex="-1" data-dc-count>0 selected</h2>
            <button type="button" data-dc-clear disabled>Clear</button></div>
          <p role="status" data-dc-totals>Choose a person or a department.</p>
          <ul class="dc-selected" data-dc-list aria-label="Everyone selected"></ul>
          <b>${review?'Mission approval':'Scoped YOLO'}</b>
          <p>${review?'Review and approve each draft before it runs.':'Selected specialists can start automatically. Check each model and request first.'}</p>
          ${dispatch?'':'<p>Dispatch is off here. Work waits for a worker.</p>'}
          <label class="dc-check" data-dc-consent hidden><input type="checkbox" data-dc-accept>
            Allow these requests to reach the selected subscription services. Account limits and any enabled extra usage apply.</label>
          <button type="submit" class="ws-main" data-dc-send disabled>${review?'Create draft missions':'Queue selected missions'} →</button>
          <p role="alert" data-dc-error></p>`}
        <p>Only untouched assignments start here. Use a Producer room for edits or <a href="?connect=${crew.id}">plan a collaboration</a> for specialists who need each other’s replies.</p>
      </aside>
      <div>
        <div class="dc-filters">
          <label>Find a specialist<input type="search" data-dc-find autocomplete="off" placeholder="Role, skill or department"></label>
          <label>Show<select data-dc-view>
            <option value="all">Everyone</option><option value="ready">Available</option>
            <option value="leads">Leads</option><option value="local">Local models</option>
            <option value="online">Subscriptions</option><option value="active">With missions</option>
            <option value="selected">Selected</option>
          </select></label>
        </div>
        <div class="ws-line ws-between dc-tools">
          <span data-dc-results role="status"></span>
          ${ready?`<button type="button" data-dc-add>Choose visible</button>
            <button type="button" class="dc-jump" data-dc-jump>Review</button>`:''}
        </div>
        ${groups.map(({id,department,jobs})=>`<section data-dc-group="${e(department)}" data-dc-lineup="${id}">
          <div class="ws-line ws-between">
            <h2>${e(department)}</h2>
            <div class="ws-line"><a href="?room=${id}">Producer room</a>
              ${ready&&jobs.length>1&&jobs.some(j=>j.stamp)?`<button type="button" data-dc-select aria-label="Select visible roles in ${e(department)}">Select</button>`:''}</div>
          </div>
          <ul>${jobs.map(job=>assignment(job,ready,base,e,!!crew.options)).join('')}</ul>
        </section>`).join('')}
        <p hidden data-dc-none>No matching assignments. Change the filter or clear the search.</p>
      </div>
    </div>
  </form>`;
}
