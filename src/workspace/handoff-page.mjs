import {specialistTeams,studioLeadership} from '../specialist-roster.mjs';
import {sourceKey,passage} from './handoff.mjs';

export function choosePerson(base,id,e){
  const groups=[['Project leadership',studioLeadership],...specialistTeams.map(t=>[t.name,[t.lead,...t.specialists]])];
  return `<form class="ws-send-one" method="get" action="${base}/workspace">
    <input type="hidden" name="from" value="${id}">
    <label>Or work with one person
      <select name="solo" required>
        <option value="">Choose a specialist or lead</option>
        ${groups.map(([name,people])=>`<optgroup label="${e(name)}">
          ${people.map(r=>`<option value="${e(r.id)}">${e(r.name)}</option>`).join('')}</optgroup>`).join('')}
      </select>
    </label>
    <button>Prepare follow-up →</button>
  </form>`;
}

export function chooseParts({parts,copy,previous},base,e){
  if(!parts?.length)return '';
  const saved=new Set(copy?previous.plan.inputs?.map(sourceKey):[]);
  const groups=Map.groupBy(parts,row=>row.task);
  return `<section data-ws-parts class="ws-parts" aria-label="Earlier proposals">
    <details>
      <summary>Bring work forward · ${groups.size} draft${groups.size===1?'':'s'}</summary>
      <p class="ws-caption">Choose up to six fields to include in the shared message. The text may quote the earlier request. Your private decisions stay behind.</p>
      ${[...groups.values()].map(rows=>`<details>
        <summary>${e(rows[0].author)} · ${rows[0].label&&e(rows[0].label)} <span data-ws-using></span></summary>
        <a href="${base}/missions/${rows[0].mission}#task-${rows[0].task}" target="_blank" rel="noopener">Original reply ↗</a>
        ${rows.map(row=>`<label><input type="checkbox" value="${sourceKey(row)}" data-ws-line="${e(passage(row))}"${saved.has(sourceKey(row))?' checked':''}>
          <span class="ws-pre" dir="auto"><strong>${e(row.label)}${row.fixed?' · Creator wording':''}</strong>${e(row.value)}</span>
        </label>`).join('')}
      </details>`).join('')}
    </details>
    <div class="ws-line"><span class="ws-caption" data-ws-selection role="status"></span>
      <button type="button" data-ws-clear-parts hidden>Clear</button></div>
    <ul data-ws-included></ul>
  </section>`;
}

export function showParts(plan,base,e){
  if(!plan.inputs)return '';
  return `<details class="ws-shared" data-ws-shared>
    <summary>Shared proposals · ${plan.inputs.length}</summary>
    ${plan.inputs.map(part=>`<p class="ws-pre" dir="auto">${part.source?`<a href="${base}/workspace/${part.source.workflow}">Step ${part.source.position}</a> · `:''}<a href="${base}/missions/${part.mission}#task-${part.task}">${e(part.author)} · ${e(part.label)}${part.fixed?' · Creator wording':''}</a>
${e(part.value)}</p>`).join('')}
  </details>`;
}
