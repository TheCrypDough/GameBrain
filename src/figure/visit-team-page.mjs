import {visitOptions} from './visit-rules.mjs';

export function visitDesk(team,base,work,e){
  if(!team)return '';
  const {rows,bound}=team;
  const links=rows.map(({id,output,version,workflow,title})=>
    `<a class="ws-run" data-visit-review href="${base}/workspace/${workflow}/output/${output}/meet?version=${id}&amp;crew=${work}">${bound?'Try NPC choices':e(title)} · v${version} →</a>`);
  return `<section class="ws-next" id="npc-team">
    <strong>${bound?'Return to the original visit':'Try the team’s choices in 3D'}</strong>
    <p>${rows.length?'After the team replies, try each suggestion or combine them. You can edit everything before saving.':
      'Start a character team. Save a choice and its return line, open Meet in 3D, then save a visit.'}</p>
    <div class="ws-line">${links.join('')}${!rows.length?`<a href="${base}/workspace?job=characters">Start a character →</a>`:''}</div>
  </section>`;
}

export function askVisitor(visitor,e){
  const {saved,team,path,request}=visitor;
  if(!saved||team?.work||!saved.spec.graph.nodes.some(n=>n.memory))return '';
  const decisions=Object.entries(visitOptions).map(([key,[label,options]])=>`<label>${e(label)}
    <select name="keep-${key}">
      <option value="">Ask the team</option>
      ${Object.entries(options).map(([id,name])=>`<option value="${id}">${e(name)}${id===saved.selection[key]?' · Current':''}</option>`).join('')}
    </select></label>`).join('');
  return `<details class="ag-ask" data-visit-ask>
    <summary>Ask the NPC team</summary>
    <p>Five specialists can suggest movement, gestures and memory rules. They get your direction, fixed settings and the fact that this visit has a promise. Dialogue and actor details stay here.</p>
    <form action="${path}/meet-team?version=${saved.id}" method="post">
      <input type="hidden" name="request" value="${request}">
      <label>What should change?<input name="note" maxlength="240" placeholder="Make the welcome cautious"></label>
      <details data-vt-locks><summary>Fix choices before asking</summary>
        <p>Keep a setting or choose a new one. The team must use it in their proposals.</p>
        ${decisions}
      </details>
      <button type="submit">Prepare the team for v${saved.version}</button>
    </form>
    <p>Review the handoffs and model choices before starting work.</p>
  </details>`;
}

function offer(person,e){
  const hints=person.differences.map(d=>`<p class="ac-hint">You asked for ${e(d.request)}. Compare with ${e(d.proposal)}.</p>`).join('');
  return `<div class="ag-suggestion" data-vt-person>
    <b>${e(person.name)}</b>
    ${person.settings.map(v=>`<button type="button" data-vt-choice data-control="${v.control}" data-token="${v.token}"
      data-option="${v.value}" aria-pressed="false">
      <small>${e(v.label)}${['gap','pace'].includes(v.control)?' · If following':''}${v.held?' · Your direction':''}</small><span>${e(v.text)}</span>
    </button>`).join('')}
    ${hints}
    <details><summary>Read the draft check</summary>
      <p>${e(person.check)}</p><p>Next · ${e(person.handoff)}</p>
    </details>
  </div>`;
}

export function visitSuggestions({visitor:{team,path},project},e){
  if(!team)return '';
  const {base,work,runs,credits}=team;
  const original=path+'/meet?version='+base;
  const source={base,work,keys:credits.map(v=>v.token)};
  const all=[...credits,...runs.flatMap(r=>r.people.flatMap(p=>p.settings))];
  const unique=[...new Map(all.map(o=>[o.token,o])).values()];
  return `<section class="ag-suggestions" data-vt>
    <input type="hidden" name="advice" data-vt-source value="${e(JSON.stringify(source))}">
    ${work?`<div class="ac-links"><a href="/studio/projects/${project.id}/workspace/${work}">NPC team ↗</a>
      <a href="${original}">Original visit</a></div>`:''}
    ${work&&!runs.length?'<p class="ac-hint">No choices yet. Open the team, finish a run and return here.</p>':''}
    ${runs.length&&credits.length?'<button type="submit">Try choices</button>':''}
    ${runs.map((run,i)=>`<details data-vt-run${i||credits.length?'':' open'}>
      <summary>${i?'Earlier choices':'Try crew choices'} · ${run.people.length} specialists</summary>
      <div class="ag-team">
        <button type="button" data-vt-all>Use this set</button>
        ${run.people.map(person=>offer(person,e)).join('')}
      </div>
    </details>`).join('')}
    <p role="status" data-vt-count></p>
    <details data-vt-credits${credits.length?'':' hidden'}>
      <summary>Contributors</summary>
      ${unique.map(v=>`<p data-vt-credit="${v.token}" data-control="${v.control}"><b>${v.held?'Your direction · ':''}${e(v.name)}</b><br>${e(v.label)} · ${e(v.text)}</p>`).join('')}
    </details>
    ${all.length?'<div class="ag-save"><button type="button" data-vt-clear>Clear credits</button><button type="submit" data-vt-try>Try choices</button></div>':''}
    ${work?'<p class="ac-hint">Try choices restarts the visit. Save &amp; play below keeps it in the project. Changing a setting removes only its credit.</p>':''}
  </section>`;
}
