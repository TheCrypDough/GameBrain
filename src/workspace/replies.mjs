import {draftStamp} from './critique-store.mjs';
import {fieldList} from './contribution.mjs';

function card(task,base,id,e){
  const path=base+'/missions/'+id+'#task-'+task.id;
  const open=`<a href="${path}">${e(task.specialist)} <span>${e(task.state??'Not started')}</span></a>`;
  if(!task.contribution){
    return `<li data-task="${task.id}">${open}${task.state==='completed'&&task.answer?`<details>
      <summary>Read reply</summary><p dir="auto" class="ws-pre">${e(task.answer)}</p></details>`:''}</li>`;
  }
  const {shape,fields}=task.contribution;
  return `<li data-task="${task.id}" data-delivery="${task.id}">${open}
    <label class="ws-select"><input type="checkbox" data-piece="${e(JSON.stringify({role:task.specialist,shape,fields}))}" data-stamp="${draftStamp(task)}"> Select draft</label>
    <dl>${fieldList(shape).map(([key,name])=>`<div>
      <dt>${e(name)}</dt><dd dir="auto">${e(fields[key])}</dd>
    </div>`).join('')}</dl>
    <div class="ws-line">
      <button type="button" data-append>Use draft in my note</button>
      <a href="${base}/team/${e(task.role)}" target="_blank" rel="noopener">Open specialist ↗</a>
    </div></li>`;
}

export function discussions(details,base,e){
  const {entry,threads}=details;
  const ready=threads.flatMap(t=>t.tasks).filter(t=>t.contribution);
  const title=entry.plan.title;
  return `<section class="ws-replies" id="team-work" data-replies="${e(title)}" data-number="${entry.version}">
    <div class="ws-line ws-between"><h2>Work in Canvas</h2><a data-reload href="#team-work">Refresh</a></div>
    <p role="status" data-notice></p>
    ${ready.length?`<div class="ws-deliveries">
      <h3>${ready.length} draft${ready.length===1?'':'s'} from the crew</h3>
      <p>Review each proposal against the work. Select drafts to compare or export. Your request, decisions, files and account details are excluded. The text may quote your brief.</p>
      <div class="ws-line"><button type="button" data-request-review disabled>Review selected</button>
        <button type="button" data-export="text" disabled>Save text</button>
        <button type="button" data-export="json" disabled>Save JSON</button>
        <span data-selected role="status">None selected</span></div>
      <p role="alert" data-export-error></p>
    </div>`:''}
    ${threads.length?`<p>Up to 12 recent notes and missions linked to this workflow</p>
      ${threads.map(t=>t.mission?`<details data-thread="${t.mission}" open>
        <summary>${e(t.title)} · ${e(t.state==='ready'?'Approved':t.state)}</summary>
        <a href="${base}/missions/${t.mission}">Open mission →</a>
        <ol>${t.tasks.map(j=>card(j,base,t.mission,e)).join('')}</ol>
      </details>`:`<a href="${base}/canvas?note=${t.brief}#lc-chat">Open direction note →</a>`).join('')}`:
      '<p>No Canvas note or mission is linked yet. Start a draft above when you’re ready.</p>'}
  </section>`;
}
