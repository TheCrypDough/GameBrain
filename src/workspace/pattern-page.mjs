import {responseNames} from './order-file.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {workflows} from './workflows.mjs';

const title=key=>key.startsWith('@')?person(key.slice(1)):workflows.get(key)?.title??'Earlier team';
const person=role=>findSpecialist(role)?.name??'Earlier specialist';
const methodLabel={ordered:'Lead in order',connected:'Pass named fields',separate:'Ask separately'};

export function keepPattern(){
  return `<details class="wp-keep" data-wp-panel>
    <summary>Save as a reusable workflow</summary>
    <p class="ws-caption" data-wp-count>Choose the steps and handoffs below first.</p>
    <p class="ws-caption">Keeps regular assignments, team order and handoffs in this project. Leaves out briefs, answers, models and approvals.</p>
    <label>Workflow name
      <input type="text" form="pattern-save" data-wp-name required maxlength="80" placeholder="e.g. Fight scene review">
    </label>
    <button type="submit" form="pattern-save" data-wp-save disabled>Save workflow</button>
    <p role="alert" data-wp-error></p>
    <p role="status" data-wp-saved></p>
  </details>`;
}

export function patternLink(desk,e){
  const {pattern,rows,configured,allowed}=desk;
  if(!pattern)return '';
  const ready=!!pattern.seats&&configured&&allowed&&pattern.seats.every(({position,method})=>{
    const row=rows[position-1];
    return row.stamp&&!row.crew.some(m=>m.missing)&&(method==='separate'||!row.lead?.missing);
  });
  return `<section class="wp-origin" data-wp-origin>
    <div class="ws-line"><span>Saved workflow</span><a href="?pattern=${pattern.id}">${e(pattern.name)}</a></div>
    ${ready?`<p>Restore all ${pattern.seats.length} steps and their handoffs. Review your choices before sending.</p>
      <div class="ws-line">
        <button type="button" disabled data-wp-use="${e(JSON.stringify(pattern.seats))}">Use saved handoffs</button>
        <button type="button" data-wp-clear hidden>Clear selections</button>
      </div>
      <p data-wp-status role="status" class="ws-caption"></p>`:
    `<p class="ws-caption">${e(pattern.issue??(pattern.seats?'Check permissions and missing models before selecting the saved plan.':
      'This lineup already has work. Open the saved workflow to start a fresh run.'))}</p>`}
  </section>`;
}

function card({key,roles,lead,method,sources,review,response},index,e){
  const withLead=lead&&method!=='separate';
  return `<li class="wp-step"><div>
    <strong>${index+1} · ${e(title(key))}</strong>
    <p>${lead?e(methodLabel[method])+(withLead?' · '+e(person(lead)):''):responseNames[response]??'Individual assignment'}</p>
    ${lead?`<p class="ws-caption">${roles.map(role=>e(person(role))).join(' · ')}</p>`:''}
  </div>
  <div>${sources.length?`<strong>${review?'Review before receiving':'Waits for'}</strong><ul>${sources.map(({position,author,label})=>
    `<li>Step ${position} · ${e(author)} · ${e(label)}</li>`).join('')}</ul>`:'Starts from the new brief'}</div></li>`;
}

export function patternPage({saved,items,latest},e){
  const home='<a href="?patterns=1">My workflows</a>';
  const nav=`<nav class="ws-line"><a href="?">← Team lineups</a>${saved?home:''}</nav>`;
  if(!saved)return `<section class="ln-view wp-view">${nav}<h1>My workflows</h1>
    <p>Reuse a production team, its working order and the exact fields each specialist needs.</p>
    ${items.length?`<ul class="wp-list">${items.slice(0,20).map(item=>`<li><a href="?pattern=${item.id}">
      <strong>${e(item.name)}</strong> · ${item.count} ${item.count===1?'step':'steps'} · ${item.created.slice(0,10)}
      </a></li>`).join('')}</ul>
      ${items.length>20?`<a href="?patterns=1&amp;before=${items[19].id}">More workflows →</a>`:''}`:''}
    <p>Choose steps in the Producer room, connect the answers you need and use <strong>Save as a reusable workflow</strong> before sending.</p>
    <a href="?">Choose a lineup →</a>
  </section>`;
  return `<section class="ln-view wp-view">${nav}<h1>${e(saved.name)}</h1>
    <p>${saved.steps.length} ${saved.steps.length===1?'step':'steps'} · <a href="?open=${saved.source}">Original lineup</a></p>
    <p class="wp-skip"><a href="#new-workflow-run">Jump to the new brief ↓</a></p>
    <div class="wp-review" data-wp-labels="${e(JSON.stringify(saved.steps.map(step=>title(step.key))))}">
      <div><h2>Who does what</h2>
        <ol class="wp-list">${saved.steps.map((step,i)=>card(step,i,e)).join('')}</ol>
      </div>
      <div>
        <form method="post" id="new-workflow-run" tabindex="-1" data-wp-start="${saved.id}">
          <h2>Start a new run</h2>
          <label>Lineup title<input type="text" data-wp-title maxlength="100" required></label>
          <label>New brief<textarea data-wp-brief required rows="5" maxlength="420"></textarea></label>
          <details class="lb-set" data-wp-directions>
            <summary>Direct individual steps</summary>
            <p class="ws-caption">Optional. Give each pass a different job while keeping the shared brief.</p>
            <div data-wp-notes></div>
          </details>
          <p class="ws-caption">Review this brief, any step directions, models and handoffs in the Producer room before starting work.</p>
          <p role="alert" data-wp-error></p>
          <button type="submit" class="ws-run" disabled data-wp-create>Create private lineup →</button>
        </form>
        ${latest.length?`<h2>Recent runs</h2>${latest.map(run=>`<p><a href="?room=${run.id}">${e(run.title)} · Lineup ${run.version}</a></p>`).join('')}`:''}
      </div>
    </div>
  </section>`;
}
