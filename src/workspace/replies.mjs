import {draftChecks,draftComparison} from './draft-comparison.mjs';
import {poseQuestions} from './pose-questions.mjs';
import {roleSkill} from '../role-skills.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {timingRef} from './timing-page.mjs';
import {approvalNotice} from './claims.mjs';
import {draftStamp} from './critique-store.mjs';
import {choiceFields} from './decisions.mjs';
import {menuHints} from './menu-hints.mjs';
import {fieldList} from './contribution.mjs';

import {carryover} from './reply-comparison.mjs';

function changed(task,base,e){
  const {revision,contribution}=task;
  if(!revision)return '';
  const {shape,fields}=contribution;
  const changes=fieldList(shape).filter(([k])=>Object.hasOwn(revision.old,k)&&revision.old[k]!==fields[k]);
  return `<details class="ws-recompare">
    <summary>Compare drafts · ${changes.length} field${changes.length===1?'':'s'} changed</summary>
    <a href="${base}/missions/${revision.mission}#task-${revision.source}">Original contribution ↗</a>
    <p dir="auto">Proposed change · ${e(revision.change)}</p>
    ${changes.length?changes.map(([k,label])=>`<h4>${e(label)}</h4>
      <div><p><b>Earlier</b></p><p class="ws-pre" dir="auto">${e(revision.old[k])}</p>
        <p><b>Revision</b></p><p class="ws-pre" dir="auto">${e(fields[k])}</p>
        ${carryover(revision.old[k],fields[k]).map(line=>
          `<p class="ws-kicker">Still in this field · ${e(line)} Does it fit the proposed change?</p>`).join('')}</div>`).join(''):
      '<p>The draft fields match the earlier version.</p>'}
  </details>`;
}

// Keep incoming text outside the selectable and exportable reply fields.
function received(task,e){
  if(!task.sources)return '';
  const pinned=task.sources.filter(s=>s.fixed),drafts=task.sources.filter(s=>!s.fixed);
  const line=r=>`<div>
    <strong>${e(r.author)} · ${e(r.label)}${r.fixed&&!r.marked?' · sent as a draft':''}</strong>
    <p dir="auto">${e(r.value)}</p>
  </div>`;
  return `<div data-receipts>
    ${pinned.length?`<aside aria-label="Creator choices received"><b>Fixed by you</b>
      ${pinned.map(line).join('')}
      <small>Check the reply against your exact wording.</small></aside>`:''}
    ${drafts.length?`<details data-received><summary>Drafts received · ${drafts.length}</summary>
      ${drafts.map(line).join('')}</details>`:''}
  </div>`;
}

function card(task,base,id,e,hints,canCorrect,workflow,plan){
  const ref=timingRef(id,task);
  const path=base+'/missions/'+id+'#task-'+task.id;
  const open=`<a href="${path}">${e(task.specialist)} <span>${e(task.state??'Not started')}</span></a>`;
  if(!task.contribution){
    return `<li data-task="${task.id}">${open}${task.state==='completed'&&task.answer?`<details>
      <summary>Read reply</summary><p dir="auto" class="ws-pre">${e(task.answer)}</p></details>`:''}</li>`;
  }
  const {shape,fields,held}=task.contribution;
  const questions=poseQuestions(task);
  const peer=findSpecialist(task.role)&&findSpecialist(roleSkill(task.role).peerId);
  const compare=hints.filter(row=>row.role===task.role&&Object.hasOwn(fields,row.key)&&
    !held?.includes(row.key)&&fields[row.key]!==row.value);
  return `<li data-task="${task.id}" data-delivery="${task.id}">${open}
    ${changed(task,base,e)}
    ${received(task,e)}
    ${questions.map(({key,note,source})=>`<p class="ws-check-brief" data-check-pose>
      <strong>${e(fieldList(shape).find(([id])=>id===key)?.[1]??key)} · ${e(note)}</strong>
      Compare with ${e(source.author)} · ${e(source.label)} above.</p>`).join('')}
    ${compare.map(row=>`<p class="ws-check-brief" data-check-brief><strong>Compare ${e(row.label)}</strong> · Request mentions ${e(row.value)} · Proposed ${e(fields[row.key])}</p>`).join('')}
    <label class="ws-select"><input type="checkbox" data-piece="${e(JSON.stringify({role:task.specialist,shape,fields,held}))}" data-stamp="${draftStamp(task)}"> Select draft</label>
    <dl>${fieldList(shape).map(([key,name])=>`<div${shape==='draftRequest'&&['material','assumption'].includes(key)?
      ' class="'+(key==='material'?'ws-written':'ws-assumption')+'"':''}>
      <dt>${e(name)}${held?.includes(key)?' · Fixed by creator':''}</dt><dd dir="auto">${e(fields[key])}${held?.includes(key)?'':approvalNotice(fields[key])}</dd>
      ${shape==='draftRequest'&&key==='material'?draftChecks(fields.material,plan,canCorrect&&!held?.includes(key),e):''}
      ${shape==='draftRequest'&&key==='material'?`<dd class="ws-line"><button type="button" data-sc-source="${task.id}">Try on screen</button><button type="button" data-material>Download draft text</button><button type="button" data-append>Use draft in my note</button></dd>`:''}
      ${shape==='draftRequest'&&key==='material'?draftComparison(fields.material,plan.brief,canCorrect&&!held?.includes(key),e,plan.inputs):''}
    </div>`).join('')}</dl>
    <div class="ws-line">
      ${ref?`<a href="${base}/workspace/${workflow}?timing=${ref}" class="ws-run" data-qt-link>Rehearse this frame →</a>`:''}
      ${shape==='draftRequest'?'':'<button type="button" data-append>Use draft in my note</button>'}
      ${canCorrect?`<button type="button" data-correct-task="${task.id}" data-correct-stamp="${draftStamp(task)}"
        data-correct-author="${e(task.specialist)}" data-correct-quote="${e(Object.values(fields).join(' · '))}">Correct an assumption</button>`:''}
      ${peer?`<a data-review-peer href="${base}/workspace?from=${workflow}&amp;solo=${e(peer.id)}&amp;reply=${id}.${task.id}.${draftStamp(task)}">Choose details for ${e(peer.name)} →</a>`:''}
      <a href="${base}/team/${e(task.role)}" target="_blank" rel="noopener">Open specialist ↗</a>
    </div></li>`;
}

export function discussions(details,base,e){
  const {entry,threads}=details;
  const ready=threads.flatMap(t=>t.tasks).filter(t=>t.contribution);
  const title=entry.plan.title;
  const hints=menuHints(entry.plan.brief,choiceFields(entry.plan));
  return `<section class="ws-replies" id="team-work" data-replies="${e(title)}" data-number="${entry.version}">
    <div class="ws-line ws-between"><h2>Work in Canvas</h2><a data-reload href="#team-work">Refresh</a></div>
    <p role="status" data-notice></p>
    ${ready.length?`<div class="ws-deliveries">
      <h3>${ready.length} draft${ready.length===1?'':'s'} from the crew</h3>
      <p>Review each proposal against the work. Select drafts to compare or export. Selected drafts include their own fixed fields. Incoming notes stay out of the export unless the reply quotes them.</p>
      <div class="ws-line"><button type="button" data-request-review disabled>Review selected</button>
        <button type="button" data-export="text" disabled>Save text</button>
        <button type="button" data-export="json" disabled>Save JSON</button>
        <span data-selected role="status">None selected</span></div>
      <p role="alert" data-export-error></p>
    </div>`:''}
    ${threads.length?`<p>Up to 12 recent notes and missions linked to this workflow</p>
      ${threads.map(t=>t.mission?`<details data-thread="${t.mission}" open>
        <summary>${e(t.title)} · ${e(t.state==='ready'?'Approved to run':t.state)}</summary>
        <a href="${base}/missions/${t.mission}">Open mission →</a>
        ${t.connected?`<a href="${base}/workspace/${entry.id}?room=${t.mission}">Open this conversation →</a>`:''}
        ${t.revision?`<a href="${base}/missions/${t.revision}">Earlier review →</a>`:''}
        <ol>${t.tasks.map(j=>card(j,base,t.mission,e,hints,!entry.revised&&details.correctable?.space>0,entry.id,entry.plan)).join('')}</ol>
      </details>`:`<a href="${base}/canvas?note=${t.brief}#lc-chat">Open direction note →</a>`).join('')}`:
      '<p>No Canvas note or mission is linked yet. Start a draft above when you’re ready.</p>'}
  </section>`;
}
