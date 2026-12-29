import {recipientOptions} from './handoff-page.mjs';
import {fieldList} from './contribution.mjs';
import {approvalNotice} from './claims.mjs';

function edges(title,items,base,mission,e){
  if(!items.length)return '';
  const count=items.filter(row=>row.passed).length;
  return `<details class="cw-links">
    <summary>${title} · ${count} of ${items.length} confirmed</summary>
    <ul>${items.map(row=>`<li data-crew-edge="${row.passed?'confirmed':'planned'}">
      <a href="${base}/team/${e(row.role)}#crew-work">${e(row.name)}</a> ·
      <a href="${base}/missions/${e(mission)}#task-${e(row.task)}">${e(row.label)} ↗</a>
      ${row.fixed?`<strong>Fixed by creator${row.marked?'':' · sent as a draft'}</strong>`:''}
      ${row.passed?`<p dir="auto">${e(row.proposal)}${row.fixed?'':approvalNotice(row.proposal)}</p>`:'<small>Requested · receipt unconfirmed</small>'}
    </li>`).join('')}</ul>
  </details>`;
}

function proposal(item,e){
  if(!item)return '';
  return `<details class="cw-fields"><summary>Inspect proposal</summary>
    <dl>${fieldList(item.shape).map(([key,name])=>`<dt>${e(name)}${item.held?.includes(key)?' · Fixed by you':''}</dt>
      <dd dir="auto">${e(item.fields[key])}${item.held?.includes(key)?'':approvalNotice(item.fields[key])}</dd>`).join('')}</dl>
  </details>`;
}

function relay(row,base,e){
  if(!row.stamp)return '';
  const priority=[...row.outgoing,...row.incoming].map(item=>item.role).concat(row.role);
  return `<details class="cw-relay">
    <summary>Work from this reply</summary>
    <form method="get" action="${base}/workspace">
      <input type="hidden" name="from" value="${e(row.workflow)}">
      <input type="hidden" name="reply" value="${e([row.mission,row.task,row.stamp].join('.'))}">
      <label>Who should take the next step?
        <select name="solo" required><option value="">Choose a specialist or lead</option>${recipientOptions(e,priority)}</select>
      </label>
      <p>Choose what to share on the next screen. Ask for a proposal or a lesson.</p>
      <button>Choose fields →</button>
    </form>
  </details>`;
}

function stateLabel(row){
  if(row.draft)return 'Proposal ready';
  if(row.state==='completed')return 'Reply ready';
  if(row.state==='draft')return 'Awaiting approval';
  if(row.state==='ready')return 'Approved to run';
  return row.state;
}

export function assignmentHistory(work,base,path,e){
  if(!work?.items.length&&!work?.earlier)return '';
  const {items,next,earlier}=work;
  return `<section class="panel cw" id="crew-work" aria-label="Project assignments">
    <header><h2>Project assignments</h2>
      <a href="${path}#crew-work">${earlier?'Latest assignments':'Refresh'}</a></header>
    <p class="muted">A confirmed handoff matches the exact field saved with a recipient’s completed job. Proposals stay open for your review.</p>
    <ol>${items.map(row=>`<li data-crew-job="${e(row.task)}">
      <div class="cw-title"><a href="${base}/workspace/${e(row.workflow)}">${e(row.title)}</a>
        <span>${e(stateLabel(row))}</span></div>
      <div class="cw-meta">v${row.version} · ${e(row.created.slice(0,10))}${row.revision?' · Revision':''}
        <a href="${base}/missions/${e(row.mission)}#task-${e(row.task)}">Open assignment ↗</a>
      </div>
      ${proposal(row.draft,e)}
      ${relay(row,base,e)}
      ${edges('Inputs',row.incoming,base,row.mission,e)}
      ${edges('Passed on',row.outgoing,base,row.mission,e)}
    </li>`).join('')}</ol>
    ${next?`<a href="${path}?workBefore=${e(next)}#crew-work">Earlier assignments →</a>`:''}
  </section>`;
}
