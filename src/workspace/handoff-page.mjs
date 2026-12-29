import {approvalNotice} from './claims.mjs';
import {protectedInput,checkTopics} from './brief-check.mjs';
import {findSpecialist,specialistTeams,studioLeadership} from '../specialist-roster.mjs';
import {sourceKey,passage} from './handoff.mjs';

export function recipientOptions(e,priority=[]){
  const first=[...new Set(priority)].map(findSpecialist).filter(Boolean);
  const groups=[['On this assignment',first],['Project leadership',studioLeadership],
    ...specialistTeams.map(t=>[t.name,[t.lead,...t.specialists]])];
  return groups.map(([name,people])=>{
    const shown=people===first?first:people.filter(r=>!first.includes(r));
    return !shown.length?'':`<optgroup label="${e(name)}">
      ${shown.map(r=>`<option value="${e(r.id)}">${e(r.name)}</option>`).join('')}</optgroup>`;
  }).join('');
}

export function choosePerson(base,id,e){
  return `<form class="ws-send-one" method="get" action="${base}/workspace">
    <input type="hidden" name="from" value="${id}">
    <label>Or work with one person
      <select name="solo" required>
        <option value="">Choose a specialist or lead</option>
        ${recipientOptions(e)}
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

export function chooseParts({parts,copy,previous,picked,relay},base,e){
  if(!parts?.length)return '';
  const saved=new Set(picked??(copy?previous.plan.inputs?.map(sourceKey):[]));
  const groups=Map.groupBy(parts,row=>row.sheet?row.sheet.id+'.'+row.author:row.task);
  return `<section data-ws-parts class="ws-parts" aria-label="Earlier proposals">
    ${picked?'<p class="ws-check-brief" data-mt-review>Check the selected proposals below. Edit your question or remove any fields before saving. The meeting made no creator decisions.</p>':''}
    <details${relay?' open':''}>
      <summary>${relay?'Choose fields from '+e(parts[0].author):`Bring work forward · ${groups.size} draft${groups.size===1?'':'s'}`}</summary>
      <p class="ws-caption">Choose up to six fields to include in the shared message. The text may quote the earlier request. Your private decisions stay behind.</p>
      ${[...groups.values()].map(rows=>`<details${relay?' open':''}>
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

export function showParts(plan,base,e,id,revised){
  if(!plan.inputs)return '';
  const text=[plan.brief,plan.correction?.text,...(plan.locks??[]).map(f=>f.value),...(plan.directions??[]).map(d=>d.direction)].join('\n');
  const topics=plan.inputs.map(part=>checkTopics(part,text));
  const flags=[...new Set(topics.flat())];
  const editable=id&&!revised&&plan.inputs.some(part=>!protectedInput(part));
  const rows=plan.inputs.map((part,i)=>{
    const title=part.author+' · '+part.label+origin(part)+(part.sheet?' · v'+part.sheet.version:'');
    return `<article>
      ${part.source?.position?`<a href="${base}/workspace/${part.source.workflow}">Step ${part.source.position}</a> · `:''}${sourceLink(part,base,e,title)}
      ${part.replaces?`<small>Revised answer · <a href="${base}/workspace/${part.replaces.workflow}">v${part.replaces.version}</a> ·
        <a href="${base}/workspace/${part.replaces.original}">Original step ${part.replaces.position}</a></small>`:''}
      <p class="ws-pre" dir="auto">${e(part.value)}</p>
      ${topics[i].length?`<small>Check ${topics[i].join(', ')} against your brief</small>`:''}
      ${!editable?'':protectedInput(part)?'<span class="ws-caption">Your direction stays with the assignment.</span>':
      `<label><input type="checkbox" value="${e(sourceKey(part))}" data-brief-drop aria-label="Leave out ${e(title)}">Leave out of the next version</label>`}
    </article>`;
  }).join('');
  return `<details class="ws-shared" data-ws-shared>
    <summary>${plan.inputs.some(p=>p.sheet)?'Shared details':'Shared proposals'} · ${plan.inputs.length}${flags.length?` <small>Check ${flags.join(', ')}</small>`:''}</summary>
    ${editable?`<form data-brief-check="${e(id)}" autocomplete="off">
      <h3>Compare to your brief</h3>
      <p class="ws-caption">Save a separate version with the same assignments. The lineup and existing missions stay as they are. Nothing is sent.</p>
      ${flags.length?'<p class="ws-caption">Hints point to English words about input, time, spending or approval. Read the full suggestions before deciding.</p>':''}
      ${rows}
      ${plan.correction?`<p dir="auto">Keep your correction · ${e(plan.correction.text)}</p>`:
        `<label>What must stay true? <span class="ws-caption">Optional · shared with the team</span>
          <input type="text" data-brief-direction maxlength="280" dir="auto"></label>`}
      <p data-brief-state role="status"></p>
      <div class="ws-line"><button class="ws-main" data-brief-save disabled>Save new version</button>
        <button type="button" data-brief-undo hidden>Reset choices</button></div>
    </form>`:rows}
  </details>`;
}
