import {approvalNotice} from './claims.mjs';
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

export function sourceLink(part,base,e,text='',newTab=false){
  const {sheet}=part;
  const url=sheet?`${base}/workspace/${sheet.workflow}/output/${sheet.id}`:`${base}/missions/${part.mission}#task-${part.task}`;
  const label=text||(sheet?'Saved sheet · v'+sheet.version:'Original reply');
  return `<a href="${url}"${newTab?' target="_blank" rel="noopener"':''}>${e(label)}${newTab?' ↗':''}</a>`;
}
const origin=part=>part.sheet?(part.direction?' · Creator direction':' · Sheet reference'):part.fixed?' · Creator wording':'';

export function chooseParts({parts,copy,previous,picked},base,e){
  if(!parts?.length)return '';
  const saved=new Set(picked??(copy?previous.plan.inputs?.map(sourceKey):[]));
  const groups=Map.groupBy(parts,row=>row.sheet?row.sheet.id+'.'+row.author:row.task);
  return `<section data-ws-parts class="ws-parts" aria-label="Earlier proposals">
    ${picked?'<p class="ws-check-brief" data-mt-review>Check the selected proposals below. Edit your question or remove any fields before saving. The meeting made no creator decisions.</p>':''}
    <details>
      <summary>Bring work forward · ${groups.size} draft${groups.size===1?'':'s'}</summary>
      <p class="ws-caption">Choose up to six fields to include in the shared message. The text may quote the earlier request. Your private decisions stay behind.</p>
      ${[...groups.values()].map(rows=>`<details>
        <summary>${e(rows[0].author)} · ${rows[0].label&&e(rows[0].label)} <span data-ws-using></span></summary>
        ${sourceLink(rows[0],base,e,'',true)}
        ${rows.map(row=>`<label><input type="checkbox" value="${sourceKey(row)}" data-ws-line="${e(passage(row))}"${saved.has(sourceKey(row))?' checked':''}>
          <span class="ws-pre" dir="auto"><strong>${e(row.label)}${origin(row)}</strong>${e(row.value)}${row.fixed||row.sheet?'':approvalNotice(row.value)}</span>
        </label>`).join('')}
      </details>`).join('')}
    </details>
    <div class="ws-line"><span class="ws-caption" data-ws-selection role="status"></span>
      <button type="button" data-ws-clear-parts hidden>Clear</button></div>
    <ul data-ws-included>${parts.filter(row=>saved.has(sourceKey(row))).map(row=>
      `<li class="ws-pre">${e(passage(row))}</li>`).join('')}</ul>
  </section>`;
}

export function showParts(plan,base,e){
  if(!plan.inputs)return '';
  return `<details class="ws-shared" data-ws-shared>
    <summary>${plan.inputs.some(p=>p.sheet)?'Shared details':'Shared proposals'} · ${plan.inputs.length}</summary>
    ${plan.inputs.map(part=>`<p class="ws-pre" dir="auto">${part.source?.position?`<a href="${base}/workspace/${part.source.workflow}">Step ${part.source.position}</a> · `:''}${sourceLink(part,base,e,part.author+' · '+part.label+origin(part)+(part.sheet?' · v'+part.sheet.version:''))}
${e(part.value)}</p>`).join('')}
  </details>`;
}
